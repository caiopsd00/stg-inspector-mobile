import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Entry } from '@/contracts/domain';
import { createId } from '@/shared/utils/id';
import { ApiError, isRecordVersionConflict, onApiSuccess, request } from './api/client';
import { publishWithAcknowledgment, RejectedRecordVersion, type SaveIntent } from './api/records';
import { syncCatalog } from './api/catalogSync';
import { hasLocalInspectionPhoto } from './api/media';
import { useOperations } from './state';
import { assertCurrentSession, getSessionScope, type SessionScope } from './session-scope';
import { canSeeServerRecord, ownTechnicianId } from './mobileVisibility';

type Job = { id: string; entry: Entry<unknown>; saveIntent?: SaveIntent; blocked?: string; retriedLegacyPhotos?: boolean; retriedOverwrite?: boolean };
const versionConflictNotice = 'Há uma versão mais recente. Sua cópia está guardada neste aparelho.';
type RecordRef = Pick<Entry<unknown>, 'kind' | 'id'>;
export function isServerRecordRevision(entry: Pick<Entry<unknown>, 'kind' | 'id' | 'version' | 'updatedAt'>) {
  const state = useOperations.getState();
  const meta = entry.kind === 'reports' ? state.reports.find((item) => item.id === entry.id) : state.inspectionMeta[entry.id];
  return entry.version > 0 && meta?.version === entry.version && meta.syncedAt === entry.updatedAt;
}
export type ConflictReview = { token: string; remote: Entry<unknown>; scope: SessionScope };
// Older app versions parked this draft permanently on a rule the API no
// longer applies to drafts. Retry it once, without touching conflict jobs.
const legacyKmBlock = (job: Job) => job.saveIntent !== 'draft' &&
  job.saveIntent !== 'finalize' &&
  job.entry.status === 'draft' &&
  (job.blocked === 'O KM não pode retroceder em relação à leitura anterior do cronograma.' ||
    job.blocked === 'Dados inválidos: confira os campos numéricos, datas e vínculos obrigatórios.');
const legacyInspectionPhotoBlock = (job: Job) => job.entry.kind === 'inspections' &&
  !job.retriedLegacyPhotos && job.blocked === 'Imagem não disponível para este usuário.' &&
  hasLocalInspectionPhoto(job.entry.payload);
const recordKey = (entry: RecordRef) => `${entry.kind}:${entry.id}`;
const currentScope = () => {
  const { user, databaseId } = useOperations.getState();
  return user?.id && databaseId ? `brlift-db:${databaseId}:saves:${user.id}` : null;
};
const keyFor = (scope: string, entry: RecordRef) => `${scope}:${recordKey(entry)}`;
let storageLane: Promise<unknown> = Promise.resolve();
function changeStorage<T>(fn: () => Promise<T>) {
  const next = storageLane.then(fn);
  storageLane = next.catch(() => undefined);
  return next;
}
const read = async (key: string): Promise<Job | null> => {
  const value = await AsyncStorage.getItem(key);
  return value ? JSON.parse(value) as Job : null;
};

export async function hasRecordConflict(entry: RecordRef) {
  const scope = currentScope();
  const job = scope ? await read(keyFor(scope, entry)) : null;
  return scope === currentScope() && job?.blocked === versionConflictNotice;
}

// Opening a review is read-only. It never changes the local copy, the queue,
// the mutation ID, or the version used for the next server write.
export async function loadConflictReview(entry: RecordRef): Promise<ConflictReview> {
  const scope = getSessionScope();
  const prefix = currentScope();
  const job = prefix ? await read(keyFor(prefix, entry)) : null;
  if (!job || job.blocked !== versionConflictNotice) throw Error("Não há outra versão para revisar.");
  assertCurrentSession(scope);
  const { item: remote } = await request<{ item: Entry<unknown> }>(`/${entry.kind}/${entry.id}`);
  assertCurrentSession(scope);
  const { user, catalog } = useOperations.getState();
  if (remote.id !== entry.id || remote.kind !== entry.kind ||
      !canSeeServerRecord(remote, user, ownTechnicianId(catalog, user)))
    throw Error("A versão do servidor não está disponível para esta conta.");
  return { token: job.id, remote, scope };
}

type Delivery = { sent: true } | { sent: false; reason?: string };
let sending: Promise<unknown> = Promise.resolve();
const activeSends = new Map<string, Promise<Delivery>>();
function sendQueued(scope: string, key: string, jobId: string): Promise<Delivery> {
  const attemptKey = JSON.stringify([key, jobId]);
  const active = activeSends.get(attemptKey);
  if (active) return active;
  const next = sending.then(() => deliver(scope, key, jobId)).finally(() => activeSends.delete(attemptKey));
  activeSends.set(attemptKey, next);
  sending = next.catch(() => undefined);
  return next;
}

async function deliver(scope: string, key: string, jobId: string): Promise<Delivery> {
  if (currentScope() !== scope) return { sent: false };
  const job = await changeStorage(async () => {
    const queued = await read(key);
    if (!queued || queued.id !== jobId || currentScope() !== scope) return queued;
    if (queued.blocked === versionConflictNotice && !queued.retriedOverwrite) {
      const next: Job = { ...queued, blocked: undefined, retriedOverwrite: true };
      await AsyncStorage.setItem(key, JSON.stringify(next));
      return next;
    }
    if (legacyInspectionPhotoBlock(queued)) {
      const next: Job = { ...queued, blocked: undefined, retriedLegacyPhotos: true };
      await AsyncStorage.setItem(key, JSON.stringify(next));
      return next;
    }
    if (
        queued.entry.status !== 'draft' || queued.saveIntent === 'draft' || queued.saveIntent === 'finalize' ||
        (queued.blocked && !legacyKmBlock(queued))) return queued;
    const next: Job = { ...queued, saveIntent: 'draft', blocked: undefined };
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  if (!job) return { sent: true };
  if (job.id !== jobId) return { sent: false };
  if (job.blocked) return { sent: false, reason: job.blocked };
  if (currentScope() !== scope) return { sent: false };
  let version = job.entry.version;
  try {
    // A previous attempt can have reached the server before the connection fell.
    // publish replays that same mutation first, then we send the newer saved copy.
    const before = job.entry.updatedAt;
    let result;
    try {
      result = await publishWithAcknowledgment(job.entry, true, job.saveIntent);
    } catch (error) {
      // An older snapshot was definitively rejected; the newer saved snapshot
      // may already contain the correction and does not need another button tap.
      if (!(error instanceof RejectedRecordVersion) ||
        (error.submittedAt === before && error.submittedIntent === job.saveIntent) ||
        currentScope() !== scope) throw error;
      result = await publishWithAcknowledgment(job.entry, true, job.saveIntent);
    }
    let saved = result.item;
    const state = useOperations.getState();
    const local = job.entry.kind === 'reports' ? state.reports.find((item) => item.id === job.entry.id) : state.inspectionMeta[job.entry.id];
    version = saved.version;
    if (result.savedAt !== before || result.savedIntent !== job.saveIntent) {
      if (local?.accessRevoked || currentScope() !== scope)
        throw new ApiError('Não foi possível enviar esta versão para a equipe.', 403);
      await changeStorage(async () => {
        const latest = await read(key);
        if (latest?.entry.version === job.entry.version)
          await AsyncStorage.setItem(key, JSON.stringify({ ...latest, entry: { ...latest.entry, version } }));
      });
      await result.acknowledge();
      result = await publishWithAcknowledgment({ ...job.entry, version }, true, job.saveIntent);
      saved = result.item;
    }
    await changeStorage(async () => {
      const latest = await read(key);
      if (latest?.id === job.id) await AsyncStorage.removeItem(key);
      else if (latest?.entry.version === job.entry.version)
        await AsyncStorage.setItem(key, JSON.stringify({ ...latest, entry: { ...latest.entry, version: saved.version } }));
    });
    await result.acknowledge();
    return { sent: true };
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 409, 422].includes(error.status || 0)) {
      const reason = isRecordVersionConflict(error) ? versionConflictNotice : error.message;
      await changeStorage(async () => {
        const latest = await read(key);
        if (latest?.id === job.id)
          await AsyncStorage.setItem(key, JSON.stringify({ ...latest, entry: { ...latest.entry, version }, blocked: reason }));
      });
      return { sent: false, reason };
    }
    return { sent: false };
  }
}

export async function saveAndSendRecord(
  entry: Entry<unknown>,
  { reusePending = false, saveIntent = entry.status === 'draft' ? 'draft' : 'save' }: { reusePending?: boolean; saveIntent?: SaveIntent } = {},
): Promise<Delivery> {
  const scope = currentScope();
  if (!scope) return { sent: false };
  const key = keyFor(scope, entry);
  const job = await changeStorage(async () => {
    if (currentScope() !== scope) return null;
    const previous = await read(key);
    // Keep a blocked or in-flight job for the same revision. A newer edit
    // can replace it, but simply opening and leaving a form must not.
    if (reusePending && previous && previous.entry.updatedAt >= entry.updatedAt)
      return previous;
    const next = { id: createId('save'), entry, saveIntent } satisfies Job;
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  if (!job) return { sent: false };
  return sendQueued(scope, key, job.id);
}

let flushing = false;
let retryScope: string | null = null;
export async function flushSavedRecords() {
  const scope = currentScope();
  if (!scope || flushing) return;
  flushing = true;
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(scope + ':'));
    for (const key of keys) {
      if (currentScope() !== scope) return;
      const job = await read(key);
      if (job && (!job.blocked || (job.blocked === versionConflictNotice && !job.retriedOverwrite) || legacyKmBlock(job) || legacyInspectionPhotoBlock(job))) await sendQueued(scope, key, job.id);
    }
    // Catalog edits have their own durable queue and don't depend on a record save.
    if (currentScope() === scope && useOperations.getState().catalog.some((entry) => entry.pending && !entry.syncError))
      await syncCatalog();
  } finally {
    flushing = false;
    const retry = retryScope;
    retryScope = null;
    if (retry !== null && retry === currentScope()) requestPendingSync();
  }
}

// Navigation and app foregrounding do not need a separate API call to
// discover connectivity: a queued write itself is already the attempt.
export function requestPendingSync() {
  const scope = currentScope();
  if (!scope) return;
  if (flushing) {
    retryScope = scope;
    return;
  }
  return flushSavedRecords().catch(() => undefined);
}

export function enableRecordSync() {
  onApiSuccess(() => { void flushSavedRecords().catch(() => undefined); });
}

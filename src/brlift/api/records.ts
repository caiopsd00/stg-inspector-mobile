import AsyncStorage from "@react-native-async-storage/async-storage";

import { catalogKinds, localDate, type CatalogKind, type Entry, type Report } from "@/contracts/domain";
import type { Inspection } from "@/features/inspections/domain/types";
import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";
import { createId } from "@/shared/utils/id";
import { flushWrites } from "@/shared/storage/batched-writes";
import { useOperations, type LocalCatalog, type LocalEntry, type SessionUser } from "../state";
import { workspaceKey } from "../workspace";
import { syncCatalog } from "./catalogSync";
import { ApiError, isAlreadyRegistered, isRecordVersionConflict, request } from "./client";
import { hasLegacyInspectionPhotoReference, localizeMedia, publishPayload } from "./media";
import { canSeeServerRecord, ownTechnicianId, serverRecordAccess } from "../mobileVisibility";
import { currentInspectionIdentity } from "../current-identity";
import { assertCurrentSession, getSessionScope, type SessionScope } from "../session-scope";
import { mobileUpdateBlocks } from "../mobile-update-state";

type PendingRecordMutation = {
  entry: Entry<unknown>;
  mutationId: string;
  actorId?: string;
  saveIntent?: SaveIntent;
};

export type SaveIntent = "save" | "draft" | "finalize";

function preparedKeys(entry: Pick<Entry, "kind" | "id">, scope: SessionScope) {
  if (!scope.actorId) throw Error("Entre novamente para sincronizar o registro.");
  const legacy = workspaceKey(`pending:${entry.kind}:${entry.id}`);
  return { key: legacy + ":actor:" + scope.actorId, legacy };
}

async function ownedLegacyAttempt(key: string, scope: SessionScope) {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  // Old prepared mutations are replayable only by their recorded actor.
  try {
    const saved = JSON.parse(raw) as PendingRecordMutation;
    return saved.actorId && saved.actorId === scope.actorId ? raw : null;
  } catch {
    return null;
  }
}

export function inspectionEntry(id: string): Entry<Inspection> {
  const inspection = useInspectionStore
    .getState()
    .inspections.find((candidate) => candidate.id === id);
  if (!inspection) throw Error("Inspeção não encontrada.");
  const metadata = useOperations.getState().inspectionMeta[id] || {};
  return {
    id,
    kind: "inspections",
    number: inspection.documentFields["000"] || "",
    clientId: metadata.clientId || null,
    technicianId: metadata.technicianId || null,
    equipmentId: metadata.equipmentId || null,
    vehicleId: metadata.vehicleId || null,
    date: metadata.date || localDate(new Date(inspection.createdAt)),
    status: inspection.finalizedAt ? "finalized" : "draft",
    payload: currentInspectionIdentity(inspection, metadata, useOperations.getState().catalog),
    version: metadata.version || 0,
    createdAt: inspection.createdAt,
    updatedAt: inspection.updatedAt,
  };
}

let publishing = false;
function confirmedSignatures<T extends object>(local: T, remote: unknown): T {
  const next = { ...local } as Record<string, unknown>;
  const values = remote as Record<string, unknown>;
  for (const role of ["technicianSignature", "clientSignature"] as const) {
    const original = next[role] as Record<string, unknown> | undefined;
    const confirmed = values?.[role] as Record<string, unknown> | undefined;
    if (original?.uri && confirmed?.captureId)
      next[role] = { ...original, ...confirmed, uri: original.uri };
  }
  return next as T;
}
export class RejectedRecordVersion extends ApiError {
  constructor(error: ApiError, readonly submittedAt: string, readonly submittedIntent?: SaveIntent) {
    super(error.message, error.status, error.code);
  }
}

function refersToUnsentCatalog(value: unknown, ids: ReadonlySet<string>): boolean {
  if (typeof value === "string") return ids.has(value);
  return value !== null && typeof value === "object" &&
    Object.values(value).some((item) => refersToUnsentCatalog(item, ids));
}

export async function publishWithAcknowledgment(entry: Entry<unknown>, retainAttempt = false, saveIntent?: SaveIntent) {
  if (publishing) throw Error("Aguarde o envio atual terminar.");
  const scope = getSessionScope();
  const { key, legacy } = preparedKeys(entry, scope);
  const actor = useOperations.getState().user;
  const checkSession = () => assertCurrentSession(scope);
  publishing = true;
  try {
    await syncCatalog();
    checkSession();
    const ownAttempt = await AsyncStorage.getItem(key);
    const previous = ownAttempt ? null : await ownedLegacyAttempt(legacy, scope);
    let existing = ownAttempt || previous;
    const queueKey = previous ? legacy : key;
    if (entry.kind === "inspections" && existing &&
        hasLegacyInspectionPhotoReference((JSON.parse(existing) as PendingRecordMutation).entry.payload)) {
      // This snapshot could never have been accepted: a local image ID is not a
      // media ID. Rebuild it from the saved draft and give it a new mutation ID.
      checkSession();
      await AsyncStorage.removeItem(queueKey);
      existing = null;
    }
    const snapshot: PendingRecordMutation = existing
      ? JSON.parse(existing)
      : {
          entry: JSON.parse(JSON.stringify(entry)),
          mutationId: createId("mutation"),
          actorId: scope.actorId,
          saveIntent,
        };
    if (mobileUpdateBlocks("registrations")) {
      const unsent = new Set(useOperations.getState().catalog
        .filter((item) => item.pending && !item.version).map((item) => item.id));
      if (unsent.size && refersToUnsentCatalog(snapshot.entry, unsent))
        throw new ApiError("Este registro depende de um cadastro neste aparelho. Atualize para enviar.", 426, "MOBILE_UPDATE_REQUIRED");
    }
    if (snapshot.actorId && snapshot.actorId !== actor?.id)
      throw new ApiError("Há uma versão local de outra conta.", 403);
    if (!existing) {
      snapshot.entry.payload = await publishPayload(snapshot.entry.payload, { kind: entry.kind, recordId: entry.id, requireCapture: (snapshot.entry.payload as { formRevision?: number }).formRevision === 2, checkSession });
      checkSession();
      await AsyncStorage.setItem(queueKey, JSON.stringify(snapshot));
    }

    checkSession();
    const result = await request<{ item: Entry<unknown> }>(
      `/${entry.kind}/${entry.id}`,
      { ...snapshot.entry, baseVersion: snapshot.entry.version, overwrite: true, mutationId: snapshot.mutationId, saveIntent: snapshot.saveIntent },
      "PUT",
    ).catch(async (error) => {
      if (error instanceof ApiError && ([400, 422].includes(error.status || 0) || isRecordVersionConflict(error) || isAlreadyRegistered(error))) {
        await AsyncStorage.removeItem(queueKey);
        throw new RejectedRecordVersion(error, snapshot.entry.updatedAt, snapshot.saveIntent);
      }
      throw error;
    });
    checkSession();
    const ownId = ownTechnicianId(useOperations.getState().catalog, actor);
    const access = serverRecordAccess(result.item);
    const revoked = actor?.role === "technician" && !canSeeServerRecord(result.item, actor, ownId);
    if (entry.kind === "reports") {
      const latest = useOperations
        .getState()
        .reports.find((report) => report.id === entry.id);
      if (latest && latest.version <= result.item.version) {
        const sameRevision = latest.updatedAt === snapshot.entry.updatedAt;
        useOperations.getState().putReport({
          ...latest,
          status: sameRevision ? result.item.status : latest.status,
          payload: sameRevision ? confirmedSignatures(latest.payload, result.item.payload) : latest.payload,
          version: result.item.version,
          syncedAt: snapshot.entry.updatedAt,
          accessRevoked: revoked,
          ...access,
        });
      }
    } else if ((useOperations.getState().inspectionMeta[entry.id]?.version || 0) <= result.item.version) {
      const latest = useInspectionStore.getState().inspections.find((item) => item.id === entry.id);
      if (latest && latest.updatedAt === snapshot.entry.updatedAt) {
        const savedPayload = result.item.payload as Inspection;
        useInspectionStore.getState().replaceInspection({
          ...confirmedSignatures(latest, savedPayload),
          finalizedAt: result.item.status === "finalized"
            ? savedPayload.finalizedAt || latest.finalizedAt || result.item.updatedAt
            : undefined,
        });
      }
      useOperations.getState().meta(entry.id, {
        version: result.item.version,
        syncedAt: snapshot.entry.updatedAt,
        accessRevoked: revoked,
        ...access,
      });
    }
    // The queue entry can only go once the confirmation is stored.
    await flushWrites();
    const acknowledge = async () => {
      const current = await AsyncStorage.getItem(queueKey);
      if (current && (JSON.parse(current) as PendingRecordMutation).mutationId === snapshot.mutationId)
        await AsyncStorage.removeItem(queueKey);
    };
    if (!retainAttempt) await acknowledge();
    return { item: result.item, savedAt: snapshot.entry.updatedAt, savedIntent: snapshot.saveIntent, acknowledge };
  } finally {
    publishing = false;
  }
}

export async function publish(entry: Entry<unknown>) {
  return (await publishWithAcknowledgment(entry)).item;
}

export async function clearRejectedAttempt(entry: Entry<unknown>) {
  await AsyncStorage.removeItem(
    workspaceKey(`pending:${entry.kind}:${entry.id}`),
  );
}

// Every store write redraws the list and saves to disk. Most refreshes bring back
// exactly what the device already has, so those writes are skipped.
const sameContent = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function refreshCatalogKind(kind: CatalogKind, scope = getSessionScope()) {
  assertCurrentSession(scope);
  // Pending items may reach the server while this older list is on its way: they
  // are neither removed for not being in it nor replaced by its older version.
  const published = new Set(useOperations.getState().catalog.filter((item) => !item.pending).map((item) => item.id));
  const { items } = await request<{ items: LocalCatalog[] }>(
    `/catalog/${kind}`,
  );
  assertCurrentSession(scope);
  // Same result as one putCatalog per item (each moved to the front, in order),
  // written once: every store write persists the whole local database.
  let catalog = useOperations.getState().catalog;
  const moveToFront = (updates: LocalCatalog[]) => {
    const ids = new Set(updates.map((item) => item.id));
    catalog = [...updates.reverse(), ...catalog.filter((item) => !ids.has(item.id))];
  };
  const known = new Map(catalog.map((item) => [item.id, item]));
  const byId = new Map(known);
  const refreshed: LocalCatalog[] = [];
  for (const item of items) {
    const previous = byId.get(item.id);
    const next: LocalCatalog = previous && !previous.pending && previous.version > item.version
      ? previous
      : !previous?.pending
      ? { ...previous, ...item, permissionUserId: scope.actorId }
      : { ...previous, permissions: item.permissions, lastReports: item.lastReports, permissionUserId: scope.actorId };
    byId.set(item.id, next);
    const index = refreshed.findIndex((current) => current.id === item.id);
    if (index >= 0) refreshed.splice(index, 1);
    refreshed.push(next);
  }
  const remoteIds = new Set(items.map((remote) => remote.id));
  const removed = catalog.filter((item) => item.kind === kind && !item.pending && published.has(item.id) && !remoteIds.has(item.id));
  if (removed.every((item) => item.active === false) &&
      refreshed.every((item) => sameContent(item, known.get(item.id)))) return;
  moveToFront(refreshed);
  moveToFront(removed.map((old) => ({ ...old, active: false })));
  useOperations.setState({ catalog });
}

function sameAccess(
  known: Partial<LocalEntry>,
  access: ReturnType<typeof serverRecordAccess> & { accessRevoked: boolean },
) {
  return known.accessRevoked === access.accessRevoked &&
    known.draftAuthorId === access.draftAuthorId &&
    JSON.stringify(known.serverTechnicianIds) === JSON.stringify(access.serverTechnicianIds);
}

let refreshing: { scope: SessionScope; task: Promise<number> } | undefined;
export function refresh() {
  const scope = getSessionScope();
  if (refreshing && refreshing.scope.actorId === scope.actorId && refreshing.scope.databaseId === scope.databaseId) return refreshing.task;
  const task = refreshAll(scope).finally(() => { if (refreshing?.task === task) refreshing = undefined; });
  refreshing = { scope, task };
  return task;
}

const PAGE_SIZE = 100;
// Oldest first: a record edited while the pages are read moves to a page still
// to come, so it is never missing from the complete list.
async function allRecords(kind: Entry["kind"], scope: SessionScope) {
  const byId = new Map<string, Entry<unknown>>();
  let cursor: string | null | undefined;
  do {
    const page = await request<{ items: Entry<unknown>[]; nextCursor?: string | null }>(
      `/${kind}?limit=${PAGE_SIZE}&sort=oldest${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`,
    );
    assertCurrentSession(scope);
    for (const item of page.items) byId.set(item.id, item);
    cursor = page.nextCursor;
  } while (cursor);
  return [...byId.values()];
}

async function refreshAll(scope: SessionScope) {
  const session = await request<{ user?: SessionUser; databaseId?: string; contractVersion?: number }>("/auth/me");
  if (session.databaseId && session.databaseId !== useOperations.getState().databaseId)
    throw Error("O banco mudou. Entre novamente para revisar o espaço local, sem apagar seus dados.");
  if (session.user) {
    if (session.user.id !== scope.actorId)
      throw Error("A sessão mudou. Entre novamente para atualizar os dados.");
    useOperations.getState().setUser(session.user);
  }
  // Pending saves are sent separately; reads must not overwrite local edits.
  const before = useOperations.getState();
  // The server is far from the phones: asking for everything at once waits for
  // one round trip instead of one per list.
  const [reports, inspections] = await Promise.all([
    allRecords("reports", scope),
    allRecords("inspections", scope),
    ...catalogKinds.map((kind) => refreshCatalogKind(kind, scope)),
  ]);

  let skipped = 0;
  for (const kind of ["reports", "inspections"] as const) {
    assertCurrentSession(scope);
    const observedVersions = kind === "reports"
      ? new Map(before.reports.map((entry) => [entry.id, entry.version]))
      : new Map(Object.entries(before.inspectionMeta).map(([id, meta]) => [id, meta.version]));
    const items = kind === "reports" ? reports : inspections;
    // A successful unfiltered list is authoritative for access. Preserve local
    // edits/files, but do not keep showing records removed from this user's team.
    const allowed = new Set(items.map((item) => item.id));
    if (kind === "reports") {
      for (const report of useOperations.getState().reports) {
        if (report.version > 0 && observedVersions.get(report.id) === report.version && !allowed.has(report.id) && !report.accessRevoked)
          useOperations.getState().putReport({ ...report, accessRevoked: true });
      }
    } else {
      for (const [id, meta] of Object.entries(useOperations.getState().inspectionMeta)) {
        if ((meta.version || 0) > 0 && observedVersions.get(id) === meta.version && !allowed.has(id) && !meta.accessRevoked)
          useOperations.getState().meta(id, { accessRevoked: true });
      }
    }
    for (const item of items) {
      const operations = useOperations.getState();
      const localReport =
        kind === "reports"
          ? operations.reports.find((report) => report.id === item.id)
          : undefined;
      const localInspection =
        kind === "inspections"
          ? useInspectionStore
              .getState()
              .inspections.find((inspection) => inspection.id === item.id)
          : undefined;
      const local = localReport || localInspection;
      if ((localReport?.version || operations.inspectionMeta[item.id]?.version || 0) > item.version) continue;
      // Membership comes from the server, not from a team edited offline.
      const access = { ...serverRecordAccess(item), accessRevoked: false };
      // Each store write persists the whole local database; skip no-op updates.
      const known = localReport ?? operations.inspectionMeta[item.id];
      if (!known || !sameAccess(known, access)) {
        if (localReport) operations.putReport({ ...localReport, ...access });
        else if (localInspection) operations.meta(item.id, access);
      }
      const syncedAt =
        kind === "reports"
          ? localReport?.syncedAt
          : operations.inspectionMeta[item.id]?.syncedAt;
      if (local && local.updatedAt !== syncedAt) {
        skipped++;
        continue;
      }
      // A repaired identity/CPF may change without a record version bump.
      // Refresh clean copies from the authoritative DTO even at the same version.

      // A broken or missing attachment must not hide otherwise readable records.
      let payload: unknown;
      try {
        payload = await localizeMedia(item.payload, item.id, scope);
      } catch {
        assertCurrentSession(scope);
        if (local && item.version === (localReport?.version ?? operations.inspectionMeta[item.id]?.version)) {
          skipped++;
          continue;
        }
        payload = item.payload;
      }
      assertCurrentSession(scope);
      const latest = useOperations.getState();
      if (kind === "reports") {
        const now = latest.reports.find((report) => report.id === item.id);
        if (now && (now.updatedAt !== now.syncedAt || now.version > item.version)) continue;
      } else {
        const now = useInspectionStore.getState().inspections.find((inspection) => inspection.id === item.id);
        const meta = latest.inspectionMeta[item.id];
        if (now && (now.updatedAt !== meta?.syncedAt || (meta?.version || 0) > item.version)) continue;
      }
      if (kind === "reports") {
        const next = { ...item, payload: payload as Report, syncedAt: item.updatedAt, ...access };
        if (!sameContent(next, latest.reports.find((report) => report.id === item.id))) operations.putReport(next);
      } else {
        const remoteInspection = payload as Inspection & {
          signature?: { uri?: string };
        };
        const inspection: Inspection = {
          ...remoteInspection,
          id: item.id,
          documentFields: { ...remoteInspection.documentFields, "000": item.number },
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          finalizedAt:
            item.status === "finalized" ? remoteInspection.finalizedAt || item.updatedAt : undefined,
        };
        if (remoteInspection.signature?.uri && remoteInspection.clientSignature !== null) {
          inspection.signatureUri = remoteInspection.signature.uri;
        }
        const store = useInspectionStore.getState();
        if (!sameContent(inspection, store.inspections.find((current) => current.id === item.id))) store.replaceInspection(inspection);
        const meta = { ...item, payload: undefined, syncedAt: item.updatedAt, ...access };
        const knownMeta = latest.inspectionMeta[item.id];
        if (!knownMeta || !sameContent({ ...knownMeta, ...meta }, knownMeta)) operations.meta(item.id, meta);
      }
    }
  }

  return skipped;
}

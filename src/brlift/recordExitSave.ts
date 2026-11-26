import { create } from 'zustand';
import type { Kind } from '@/contracts/domain';
import { authorizedLocalRecord, saveLocalRecord } from './localRecordActions';
import { saveAndSendRecord } from './recordSync';
import { useOperations } from './state';

type Location = { kind: Kind; id: string };
export type SessionLocation = { pathname: string; userId?: string; databaseId: string | null };
export const useExitSaves = create<Record<string, string>>(() => ({}));

export function exitSaveKey(userId: string | undefined, databaseId: string | null, kind: Kind, id: string) {
  return JSON.stringify([databaseId, userId, kind, id]);
}

function recordLocation(pathname: string): Location | undefined {
  const [kind, id] = pathname.split('/').filter(Boolean);
  if ((kind === 'reports' || kind === 'inspections') && id) return { kind, id };
}

function sameSession(previous: SessionLocation) {
  const state = useOperations.getState();
  return !!previous.userId && state.user?.id === previous.userId && state.databaseId === previous.databaseId;
}

export async function saveRecordWhenLeaving(previous: SessionLocation, destination: string) {
  const from = recordLocation(previous.pathname);
  const to = recordLocation(destination);
  if (!from || (from.kind === to?.kind && from.id === to.id) || !sameSession(previous)) return;
  const { kind, id } = from;
  const state = useOperations.getState();
  const stored = kind === 'reports' ? state.reports.find((item) => item.id === id) : state.inspectionMeta[id];
  if (stored?.accessRevoked) return;
  const entry = authorizedLocalRecord(kind, id);
  if (entry.version > 0 && stored?.syncedAt === entry.updatedAt) return;
  const key = exitSaveKey(previous.userId, previous.databaseId, kind, id);
  const revision = entry.updatedAt;
  if (useExitSaves.getState()[key] === revision) return;
  useExitSaves.setState({ [key]: revision });
  try {
    await saveLocalRecord(kind, id);
    if (sameSession(previous)) return await saveAndSendRecord(entry, { reusePending: true });
  } finally {
    useExitSaves.setState((s) => {
      if (s[key] !== revision) return s;
      const next = { ...s };
      delete next[key];
      return next;
    }, true);
  }
}

import type { Kind } from '@/contracts/domain';
import { useInspectionStore } from '@/features/inspections/storage/useInspectionStore';
import { persistInspectionAsync } from '@/features/inspections/storage/inspectionPersistence';
import { inspectionEntry } from './api';
import { canSeeInspection, canSeeReport, ownTechnicianId } from './mobileVisibility';
import { useOperations } from './state';

export function authorizedLocalRecord(kind: Kind, id: string) {
  const state = useOperations.getState();
  const technicianId = ownTechnicianId(state.catalog, state.user);
  if (kind === 'reports') {
    const entry = state.reports.find((item) => item.id === id);
    if (!entry || !canSeeReport(entry, state.user, technicianId)) throw Error('Atendimento indisponível para esta conta.');
    return entry;
  }
  const inspection = useInspectionStore.getState().inspections.find((item) => item.id === id);
  if (!inspection || !canSeeInspection(inspection, state.inspectionMeta[id], state.user, technicianId)) throw Error('Inspeção indisponível para esta conta.');
  return inspectionEntry(id);
}

// An explicit save confirms persistence, not publication or finalization. Keep
// the existing storage format, status, timestamps and durable evidence intact.
export async function saveLocalRecord(kind: Kind, id: string) {
  authorizedLocalRecord(kind, id);
  if (kind === 'inspections') {
    const state = useInspectionStore.getState();
    const inspection = state.inspections.find((item) => item.id === id)!;
    try {
      await persistInspectionAsync(inspection, state.inspections.map((item) => item.id), state.pendingOnlyByInspection);
      useInspectionStore.setState({ storageError: null });
    } catch (error) {
      useInspectionStore.setState({ storageError: error instanceof Error ? error.message : 'Não foi possível salvar os dados locais.' });
      throw error;
    }
  }
  const options = useOperations.persist.getOptions();
  if (!options.storage || !options.name) throw Error('Armazenamento local indisponível.');
  const state = useOperations.getState();
  await options.storage.setItem(options.name, { state: options.partialize ? options.partialize(state) : state, version: options.version ?? 0 });
}

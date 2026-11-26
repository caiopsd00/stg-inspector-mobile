import { useOperations, type LocalEntry } from "./state";

export function updateInspectionMeta(
  inspectionId: string,
  patch: Partial<LocalEntry>,
) {
  useOperations.getState().meta(inspectionId, patch);
}

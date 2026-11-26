import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";
import { canSeeInspection, ownTechnicianId } from "./mobileVisibility";
import { useOperations } from "./state";
import { currentInspectionIdentity } from "./current-identity";

export function useVisibleInspection(id?: string) {
  const inspection = useInspectionStore((state) => state.inspections.find((candidate) => candidate.id === id));
  const user = useOperations((state) => state.user);
  const catalog = useOperations((state) => state.catalog);
  const meta = useOperations((state) => state.inspectionMeta[id || ""]);
  return inspection && canSeeInspection(inspection, meta, user, ownTechnicianId(catalog, user)) ? currentInspectionIdentity(inspection, meta || {}, catalog) : undefined;
}

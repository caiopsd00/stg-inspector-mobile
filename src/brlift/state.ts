import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createId } from "@/shared/utils/id";
import { createOperationsStorage, LEGACY_OPERATIONS_KEY } from "./operations-storage";
import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";
import {
  newReport,
  localDate,
  type Entry,
  type Catalog,
  type UserRole,
  isTechnician,
} from "@/contracts/domain";
export type LocalEntry = Entry & {
  syncedAt?: string;
  ownerUserId?: string;
  accessRevoked?: boolean;
  serverTechnicianIds?: string[];
  draftAuthorId?: string;
};
export type LocalCatalog = Catalog & {
  pending?: boolean;
  deleted?: boolean;
  ownerUserId?: string;
  permissionUserId?: string;
  creationOrder?: number;
  syncError?: string;
};
export type SessionUser = {
  id?: string;
  name?: string;
  email?: string;
  role?: UserRole;
};
type State = {
  databaseId: string | null;
  reports: LocalEntry[];
  catalog: LocalCatalog[];
  catalogSequence: number;
  inspectionMeta: Record<string, Partial<LocalEntry>>;
  user: SessionUser | null;
  hydrated: boolean;
  setUser: (v: SessionUser | null) => void;
  createReport: () => string;
  putReport: (v: LocalEntry) => void;
  putCatalog: (v: LocalCatalog) => void;
  meta: (id: string, v: Partial<LocalEntry>) => void;
  setHydrated: (v: boolean) => void;
};
type StoredState = Pick<State, "databaseId" | "reports" | "catalog" | "catalogSequence" | "inspectionMeta" | "user">;
export const useOperations = create<State>()(
  persist(
    (set, get) => ({
      databaseId: null,
      reports: [],
      catalog: [],
      catalogSequence: 0,
      inspectionMeta: {},
      user: null,
      hydrated: false,
      setHydrated: (v) => set({ hydrated: v }),
      setUser: (user) => set({ user }),
      createReport: () => {
        const id = createId("report"),
          now = new Date().toISOString();
        set({
          reports: [
            {
              id,
              kind: "reports",
              number: "",
              clientId: null,
              technicianId: isTechnician(get().user?.role)
                ? get().catalog.find((item) => item.kind === "technicians" && item.data.userId === get().user?.id)?.id || null
                : null,
              equipmentId: null,
              date: localDate(),
              status: "draft",
              payload: { ...newReport(), formRevision: 2 },
              version: 0,
              ownerUserId: get().user?.id,
              createdAt: now,
              updatedAt: now,
            },
            ...get().reports,
          ],
        });
        return id;
      },
      putReport: (v) =>
        set({ reports: [v, ...get().reports.filter((r) => r.id !== v.id)] }),
      putCatalog: (v) => {
        const previous = get().catalog.find((r) => r.id === v.id);
        const created = !previous && v.pending && !v.version;
        const sequence = created ? get().catalogSequence + 1 : get().catalogSequence;
        set({ catalogSequence: sequence, catalog: [{
          ...previous, ...v,
          ...(created ? { ownerUserId: get().user?.id, creationOrder: sequence } : {}),
        }, ...get().catalog.filter((r) => r.id !== v.id)] });
      },
      meta: (id, v) => {
        const previous = get().inspectionMeta[id] || {};
        let patch = v;
        if (!("syncedAt" in patch) && "clientId" in patch && patch.clientId !== previous.clientId)
          patch = { ...patch, equipmentId: null };
        if (!("syncedAt" in patch) && ["clientId", "technicianId", "equipmentId", "vehicleId", "date"].some((key) => key in patch)) {
          const inspectionStore = useInspectionStore.getState();
          const inspection = inspectionStore.inspections.find((item) => item.id === id);
          if (inspection) {
            const documentFields = { ...inspection.documentFields };
            if ("equipmentId" in patch) {
              const equipment = get().catalog.find((item) => item.kind === "equipment" && item.id === patch.equipmentId);
              Object.assign(documentFields, {
                "001": equipment?.data.type || "",
                "002": equipment?.data.model || "",
                "003": equipment?.data.serial || "",
                "004": equipment?.data.nominalCapacity || "",
                "005": equipment?.data.year || "",
                "008": equipment?.data.plate || equipment?.data.fleet || "",
                equipmentBrand: equipment?.data.brand || "",
                equipmentPlate: equipment?.data.plate || "",
                equipmentFleet: equipment?.data.fleet || "",
                hourmeterUpper: patch.equipmentId === previous.equipmentId ? documentFields.hourmeterUpper || "" : "",
                "006": patch.equipmentId === previous.equipmentId ? documentFields["006"] || "" : "",
                "007": patch.equipmentId === previous.equipmentId ? documentFields["007"] || "" : "",
              });
            }
            if ("technicianId" in patch) {
              const technician = get().catalog.find((item) => item.kind === "technicians" && item.id === patch.technicianId);
              documentFields["009"] = documentFields["164"] = technician?.name || "";
            }
            inspectionStore.replaceInspection({ ...inspection, documentFields, updatedAt: new Date().toISOString() });
          }
        }
        set({
          inspectionMeta: {
            ...get().inspectionMeta,
            [id]: { ...previous, ...patch },
          },
        });
      },
    }),
    {
      name: LEGACY_OPERATIONS_KEY,
      storage: createOperationsStorage<StoredState>(),
      partialize: ({ reports, catalog, catalogSequence, inspectionMeta, user, databaseId }) => ({
        databaseId,
        reports,
        catalog,
        catalogSequence,
        inspectionMeta,
        user,
      }),
      onRehydrateStorage: () => (s) => s?.setHydrated(true),
    },
  ),
);

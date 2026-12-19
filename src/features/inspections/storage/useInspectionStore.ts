import { create } from "zustand";

import { createId } from "@/shared/utils/id";
import { batchWrite } from "@/shared/storage/batched-writes";
import {
  withInitialDocumentFields,
  createInspection,
} from "../domain/inspectionFactory";
import { createTemplateSections } from "../domain/templateDefinitions";
import type {
  Inspection,
  InspectionImage,
  InspectionItem,
  ItemSituation,
} from "../domain/types";
import {
  loadPersistedInspectionsAsync,
  persistInspectionAsync,
  persistInspectionCollectionAsync,
  persistInspectionIndexAsync,
} from "./inspectionPersistence";

type ItemPatch = {
  situation?: ItemSituation;
  observation?: string;
  images?: InspectionImage[];
};

type InspectionStore = {
  inspections: Inspection[];
  pendingOnlyByInspection: Record<string, boolean>;
  hasHydrated: boolean;
  storageError: string | null;
  createInspection: (name?: string) => string;
  replaceInspection: (inspection: Inspection) => void;
  updateDocumentField: (
    inspectionId: string,
    key: string,
    value: string,
  ) => void;
  addDocumentImage: (
    inspectionId: string,
    slotKey: string,
    image: Omit<InspectionImage, "id" | "createdAt">,
  ) => void;
  removeDocumentImage: (
    inspectionId: string,
    slotKey: string,
    imageId: string,
  ) => void;
  updateItem: (
    inspectionId: string,
    sectionId: string,
    itemId: string,
    patch: ItemPatch,
  ) => void;
  addImageToItem: (
    inspectionId: string,
    sectionId: string,
    itemId: string,
    image: Omit<InspectionImage, "id" | "createdAt">,
  ) => void;
  removeImageFromItem: (
    inspectionId: string,
    sectionId: string,
    itemId: string,
    imageId: string,
  ) => void;
  setPendingOnly: (inspectionId: string, value: boolean) => void;
  saveSignature: (inspectionId: string, signatureUri: string, role?: "technician" | "client", signerName?: string) => void;
  clearSignature: (inspectionId: string, role?: "technician" | "client") => void;
  markFinalized: (
    inspectionId: string,
    finalizedAt: string,
    finalJsonUri: string,
  ) => void;
  normalizeInspections: () => void;
  setHasHydrated: (value: boolean) => void;
  retryHydration: () => void;
};

function normalizeInspection(inspection: Inspection): Inspection {
  const persistedInspection = inspection as Inspection & {
    documentFields?: Record<string, string>;
    documentImages?: Record<string, InspectionImage[]>;
  };
  const alreadyUsesTemplate =
    persistedInspection.sections?.[0]?.items?.[0]?.code === "015";
  return {
    ...persistedInspection,
    documentFields: withInitialDocumentFields(persistedInspection.documentFields),
    documentImages: persistedInspection.documentImages || {},
    signatureDataUrl: undefined,
    sections: alreadyUsesTemplate
      ? persistedInspection.sections
      : createTemplateSections(),
  };
}

function updateInspectionItem(
  inspections: Inspection[],
  inspectionId: string,
  sectionId: string,
  itemId: string,
  updater: (item: InspectionItem) => InspectionItem,
) {
  const updatedAt = new Date().toISOString();
  return inspections.map((inspection) => {
    if (inspection.id !== inspectionId) return inspection;
    return {
      ...inspection,
      updatedAt,
      sections: inspection.sections.map((section) => {
        if (section.id !== sectionId) return section;
        return {
          ...section,
          items: section.items.map((item) =>
            item.id === itemId ? updater(item) : item,
          ),
        };
      }),
    };
  });
}

function describeStorageError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível salvar os dados locais.";
}

function handlePersistenceError(error: unknown) {
  useInspectionStore.setState({ storageError: describeStorageError(error) });
}

function persistInspection({ id }: Inspection) {
  batchWrite("inspection:" + id, async () => {
    const state = useInspectionStore.getState();
    const inspection = state.inspections.find((item) => item.id === id);
    if (!inspection) return;
    try {
      await persistInspectionAsync(
        inspection,
        state.inspections.map((item) => item.id),
        state.pendingOnlyByInspection,
      );
      useInspectionStore.setState({ storageError: null });
    } catch (error) {
      handlePersistenceError(error);
      throw error;
    }
  });
}

function persistInspectionCollection(inspections: Inspection[]) {
  const state = useInspectionStore.getState();
  void persistInspectionCollectionAsync(
    inspections,
    state.pendingOnlyByInspection,
  )
    .then(() => useInspectionStore.setState({ storageError: null }))
    .catch(handlePersistenceError);
}

function hydrateInspectionStore() {
  void loadPersistedInspectionsAsync()
    .then((persisted) => {
      const store = useInspectionStore.getState();
      if (store.hasHydrated) return;
      const inspections = persisted.inspections.map(normalizeInspection);
      useInspectionStore.setState({
        inspections,
        pendingOnlyByInspection: persisted.pendingOnlyByInspection,
        hasHydrated: true,
        storageError: null,
      });
      if (JSON.stringify(inspections) !== JSON.stringify(persisted.inspections)) {
        persistInspectionCollection(inspections);
      }
    })
    .catch(handlePersistenceError);
}

export const useInspectionStore = create<InspectionStore>()((set, get) => ({
  inspections: [],
  pendingOnlyByInspection: {},
  hasHydrated: false,
  storageError: null,
  createInspection: (name) => {
    const state = get();
    const inspection = createInspection(name);
    const inspections = [inspection, ...state.inspections];
    set({ inspections });
    persistInspection(inspection);
    return inspection.id;
  },
  replaceInspection: (inspection) => {
    const state = get();
    const inspections = [
      inspection,
      ...state.inspections.filter((item) => item.id !== inspection.id),
    ];
    set({ inspections });
    persistInspection(inspection);
  },
  updateDocumentField: (inspectionId, key, value) => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      documentFields: { ...inspection.documentFields, [key]: value },
      updatedAt: new Date().toISOString(),
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  addDocumentImage: (inspectionId, slotKey, image) => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      documentImages: {
        ...inspection.documentImages,
        [slotKey]: [
          ...(inspection.documentImages[slotKey] || []),
          {
            ...image,
            id: createId("image"),
            createdAt: new Date().toISOString(),
          },
        ],
      },
      updatedAt: new Date().toISOString(),
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  removeDocumentImage: (inspectionId, slotKey, imageId) => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      documentImages: {
        ...inspection.documentImages,
        [slotKey]: (inspection.documentImages[slotKey] || []).filter(
          (image) => image.id !== imageId,
        ),
      },
      updatedAt: new Date().toISOString(),
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  updateItem: (inspectionId, sectionId, itemId, patch) => {
    const inspections = updateInspectionItem(
      get().inspections,
      inspectionId,
      sectionId,
      itemId,
      (item) => ({
        ...item,
        ...patch,
        updatedAt: new Date().toISOString(),
      }),
    );
    set({ inspections });
    const updated = inspections.find((item) => item.id === inspectionId);
    if (updated) persistInspection(updated);
  },
  addImageToItem: (inspectionId, sectionId, itemId, image) => {
    const inspections = updateInspectionItem(
      get().inspections,
      inspectionId,
      sectionId,
      itemId,
      (item) => ({
        ...item,
        images: [
          ...item.images,
          {
            ...image,
            id: createId("image"),
            createdAt: new Date().toISOString(),
          },
        ],
        updatedAt: new Date().toISOString(),
      }),
    );
    set({ inspections });
    const updated = inspections.find((item) => item.id === inspectionId);
    if (updated) persistInspection(updated);
  },
  removeImageFromItem: (inspectionId, sectionId, itemId, imageId) => {
    const inspections = updateInspectionItem(
      get().inspections,
      inspectionId,
      sectionId,
      itemId,
      (item) => ({
        ...item,
        images: item.images.filter((image) => image.id !== imageId),
        updatedAt: new Date().toISOString(),
      }),
    );
    set({ inspections });
    const updated = inspections.find((item) => item.id === inspectionId);
    if (updated) persistInspection(updated);
  },
  setPendingOnly: (inspectionId, value) => {
    const state = get();
    const pendingOnlyByInspection = {
      ...state.pendingOnlyByInspection,
      [inspectionId]: value,
    };
    set({ pendingOnlyByInspection });
    void persistInspectionIndexAsync(
      state.inspections.map((item) => item.id),
      pendingOnlyByInspection,
    )
      .then(() => set({ storageError: null }))
      .catch(handlePersistenceError);
  },
  saveSignature: (inspectionId, signatureUri, role = "client", signerName = "") => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      ...(role === "technician"
        ? { technicianSignature: { uri: signatureUri, name: "assinatura-tecnico.png", signerName, createdAt: new Date().toISOString() } }
        : { signature: undefined, signatureUri, signatureDataUrl: undefined, clientSignature: { uri: signatureUri, name: "assinatura-cliente.png", signerName, createdAt: new Date().toISOString() } }),
      updatedAt: new Date().toISOString(),
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  clearSignature: (inspectionId, role = "client") => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      ...(role === "technician"
        ? { technicianSignature: null }
        : { signature: undefined, signatureUri: undefined, signatureDataUrl: undefined, clientSignature: null }),
      updatedAt: new Date().toISOString(),
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  markFinalized: (inspectionId, finalizedAt, finalJsonUri) => {
    const inspection = get().inspections.find((item) => item.id === inspectionId);
    if (!inspection) return;
    const updated = {
      ...inspection,
      finalizedAt,
      finalJsonUri,
      updatedAt: finalizedAt,
    };
    set({
      inspections: get().inspections.map((item) =>
        item.id === inspectionId ? updated : item,
      ),
    });
    persistInspection(updated);
  },
  normalizeInspections: () => {
    const inspections = get().inspections.map(normalizeInspection);
    set({ inspections });
    persistInspectionCollection(inspections);
  },
  setHasHydrated: (value) => set({ hasHydrated: value }),
  retryHydration: () => {
    set({ storageError: null });
    hydrateInspectionStore();
  },
}));

hydrateInspectionStore();

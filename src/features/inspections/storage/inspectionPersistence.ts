import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Inspection } from "../domain/types";

const LEGACY_STORAGE_KEY = "stg-inspector-inspections-v1";
const INDEX_STORAGE_KEY = "stg-inspector-inspections-index-v2";
const RECORD_KEY_PREFIX = "stg-inspector-inspection-v2:";

export type PersistedInspectionState = {
  inspections: Inspection[];
  pendingOnlyByInspection: Record<string, boolean>;
};

type InspectionIndex = {
  inspectionIds: string[];
  pendingOnlyByInspection: Record<string, boolean>;
};

let writes = Promise.resolve();

function enqueueWrite(operation: () => Promise<void>) {
  const next = writes.then(operation, operation);
  writes = next.catch(() => undefined);
  return next;
}

function inspectionKey(id: string) {
  return RECORD_KEY_PREFIX + id;
}

function parseJson<T>(value: string | null): T | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

function storedInspection(inspection: Inspection) {
  return JSON.stringify({ ...inspection, signatureDataUrl: undefined });
}

export async function persistInspectionCollectionAsync(
  inspections: Inspection[],
  pendingOnlyByInspection: Record<string, boolean>,
) {
  return enqueueWrite(async () => {
    await Promise.all(
      inspections.map((inspection) =>
        AsyncStorage.setItem(
          inspectionKey(inspection.id),
          storedInspection(inspection),
        ),
      ),
    );
    const index: InspectionIndex = {
      inspectionIds: inspections.map((inspection) => inspection.id),
      pendingOnlyByInspection,
    };
    await AsyncStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
  });
}

export function persistInspectionAsync(
  inspection: Inspection,
  inspectionIds: string[],
  pendingOnlyByInspection: Record<string, boolean>,
) {
  return enqueueWrite(async () => {
    await AsyncStorage.setItem(
      inspectionKey(inspection.id),
      storedInspection(inspection),
    );
    const index: InspectionIndex = {
      inspectionIds,
      pendingOnlyByInspection,
    };
    await AsyncStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
  });
}

export function persistInspectionIndexAsync(
  inspectionIds: string[],
  pendingOnlyByInspection: Record<string, boolean>,
) {
  return enqueueWrite(async () => {
    const index: InspectionIndex = {
      inspectionIds,
      pendingOnlyByInspection,
    };
    await AsyncStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
  });
}

export async function loadPersistedInspectionsAsync(): Promise<PersistedInspectionState> {
  const indexRaw = await AsyncStorage.getItem(INDEX_STORAGE_KEY);
  const index = parseJson<InspectionIndex>(indexRaw);
  if (
    indexRaw &&
    (!index ||
      !Array.isArray(index.inspectionIds) ||
      !index.inspectionIds.every((id) => typeof id === "string"))
  ) {
    throw Error("O índice das inspeções locais está inválido.");
  }
  if (index) {
    const records = await Promise.all(
      index.inspectionIds.map(async (id) => {
        const raw = await AsyncStorage.getItem(inspectionKey(id));
        const inspection = parseJson<Inspection>(raw);
        if (!inspection) {
          throw Error("Uma inspeção local está incompleta: " + id);
        }
        return inspection;
      }),
    );
    return {
      inspections: records,
      pendingOnlyByInspection: index.pendingOnlyByInspection || {},
    };
  }

  const legacyRaw = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
  const legacy = parseJson<{
    state?: Partial<PersistedInspectionState>;
  }>(legacyRaw);
  if (
    legacyRaw &&
    (!legacy?.state || !Array.isArray(legacy.state.inspections))
  ) {
    throw Error("O arquivo de inspeções locais está inválido.");
  }
  const legacyState = legacy?.state;
  const inspections = Array.isArray(legacyState?.inspections)
    ? legacyState.inspections
    : [];
  const pendingOnlyByInspection = legacyState?.pendingOnlyByInspection || {};

  if (inspections.length) {
    await persistInspectionCollectionAsync(inspections, pendingOnlyByInspection);
  } else {
    await persistInspectionIndexAsync([], pendingOnlyByInspection);
  }
  await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
  return { inspections, pendingOnlyByInspection };
}

export function resetInspectionPersistenceAsync(inspectionIds: string[]) {
  return enqueueWrite(async () => {
    const storedIndex = parseJson<InspectionIndex>(
      await AsyncStorage.getItem(INDEX_STORAGE_KEY),
    );
    const ids = new Set([
      ...inspectionIds,
      ...(storedIndex?.inspectionIds || []),
    ]);
    await Promise.all([
      ...[...ids].map((id) => AsyncStorage.removeItem(inspectionKey(id))),
      AsyncStorage.removeItem(INDEX_STORAGE_KEY),
      AsyncStorage.removeItem(LEGACY_STORAGE_KEY),
    ]);
  });
}

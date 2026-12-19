import AsyncStorage from "@react-native-async-storage/async-storage";

import { readFile, removeFile, writeFile } from "@/shared/storage/file-store";
import type { Inspection } from "../domain/types";

// Inspections are stored in files. Earlier versions used these AsyncStorage
// keys: a single value (v1), then one value per inspection plus an index (v2).
const LEGACY_STORAGE_KEY = "stg-inspector-inspections-v1";
const INDEX_STORAGE_KEY = "stg-inspector-inspections-index-v2";
const RECORD_KEY_PREFIX = "stg-inspector-inspection-v2:";
const INDEX_FILE = "inspections-index";
const RECORD_FILE_PREFIX = "inspection:";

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

function inspectionFile(id: string) {
  return RECORD_FILE_PREFIX + id;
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
        writeFile(inspectionFile(inspection.id), storedInspection(inspection)),
      ),
    );
    const index: InspectionIndex = {
      inspectionIds: inspections.map((inspection) => inspection.id),
      pendingOnlyByInspection,
    };
    await writeFile(INDEX_FILE, JSON.stringify(index));
  });
}

export function persistInspectionAsync(
  inspection: Inspection,
  inspectionIds: string[],
  pendingOnlyByInspection: Record<string, boolean>,
) {
  return enqueueWrite(async () => {
    await writeFile(inspectionFile(inspection.id), storedInspection(inspection));
    const index: InspectionIndex = {
      inspectionIds,
      pendingOnlyByInspection,
    };
    await writeFile(INDEX_FILE, JSON.stringify(index));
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
    await writeFile(INDEX_FILE, JSON.stringify(index));
  });
}

function parseIndex(raw: string | null) {
  const index = parseJson<InspectionIndex>(raw);
  if (
    raw &&
    (!index ||
      !Array.isArray(index.inspectionIds) ||
      !index.inspectionIds.every((id) => typeof id === "string"))
  ) {
    throw Error("O índice das inspeções locais está inválido.");
  }
  return index;
}

async function readInspections(
  ids: string[],
  read: (id: string) => Promise<string | null>,
) {
  return Promise.all(
    ids.map(async (id) => {
      const inspection = parseJson<Inspection>(await read(id));
      if (!inspection) {
        throw Error("Uma inspeção local está incompleta: " + id);
      }
      return inspection;
    }),
  );
}

// Copies the inspections kept by an earlier version to files. The old keys are
// removed only once the files and their index are written; if the app closes
// halfway, the next start copies them again.
async function moveToFiles(
  state: PersistedInspectionState,
  oldKeys: string[],
): Promise<PersistedInspectionState> {
  await persistInspectionCollectionAsync(
    state.inspections,
    state.pendingOnlyByInspection,
  );
  await Promise.all(oldKeys.map((key) => AsyncStorage.removeItem(key)));
  return state;
}

export async function loadPersistedInspectionsAsync(): Promise<PersistedInspectionState> {
  const index = parseIndex(await readFile(INDEX_FILE));
  if (index) {
    return {
      inspections: await readInspections(index.inspectionIds, (id) =>
        readFile(inspectionFile(id)),
      ),
      pendingOnlyByInspection: index.pendingOnlyByInspection || {},
    };
  }

  const storedIndex = parseIndex(await AsyncStorage.getItem(INDEX_STORAGE_KEY));
  if (storedIndex) {
    const inspections = await readInspections(storedIndex.inspectionIds, (id) =>
      AsyncStorage.getItem(RECORD_KEY_PREFIX + id),
    );
    return moveToFiles(
      {
        inspections,
        pendingOnlyByInspection: storedIndex.pendingOnlyByInspection || {},
      },
      [
        ...storedIndex.inspectionIds.map((id) => RECORD_KEY_PREFIX + id),
        INDEX_STORAGE_KEY,
        LEGACY_STORAGE_KEY,
      ],
    );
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
  return moveToFiles(
    {
      inspections: Array.isArray(legacyState?.inspections)
        ? legacyState.inspections
        : [],
      pendingOnlyByInspection: legacyState?.pendingOnlyByInspection || {},
    },
    [LEGACY_STORAGE_KEY],
  );
}

export function resetInspectionPersistenceAsync(inspectionIds: string[]) {
  return enqueueWrite(async () => {
    const storedIndex = parseJson<InspectionIndex>(await readFile(INDEX_FILE));
    const ids = new Set([
      ...inspectionIds,
      ...(storedIndex?.inspectionIds || []),
    ]);
    await Promise.all([
      ...[...ids].map((id) => removeFile(inspectionFile(id))),
      removeFile(INDEX_FILE),
    ]);
  });
}

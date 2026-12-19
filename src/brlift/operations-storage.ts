import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PersistStorage, StorageValue } from "zustand/middleware";
import { batchWrite } from "@/shared/storage/batched-writes";
import { listFiles, readFile, removeFile, writeFile } from "@/shared/storage/file-store";

// Earlier versions kept the whole local database in this AsyncStorage value.
export const LEGACY_OPERATIONS_KEY = "brlift-operations-v1";
export const OPERATIONS_FILE = "operations";
export const REPORT_FILE = "report:";
const PARALLEL_WRITES = 16;

type Stored = { reports: { id: string }[] };
type MainFile = { version?: number; state: Record<string, unknown>; reportIds: string[] };

// Two 32-bit hashes and the length: enough to tell whether a report's file
// already holds this exact text, without keeping every report's text in memory.
function signature(text: string) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return `${text.length}:${a >>> 0}:${b >>> 0}`;
}

async function inGroups<T>(items: T[], run: (item: T) => Promise<unknown>) {
  for (let start = 0; start < items.length; start += PARALLEL_WRITES)
    await Promise.all(items.slice(start, start + PARALLEL_WRITES).map(run));
}

// Each report has its own file and is written only when its content changed.
// The store replaces a report's object on every change, but a refresh also
// rebuilds unchanged reports, so a new object is compared by its text too.
// The other data goes in one file, written last, which lists the reports: it is
// the point where a write counts.
export function createOperationsStorage<S extends Stored>(): PersistStorage<S> {
  const written = new Map<string, { report: object; signature: string }>();
  let legacyLeft = false;

  async function writeAll({ state, version }: StorageValue<S>) {
    const { reports, ...rest } = state;
    await inGroups(reports.filter((report) => written.get(report.id)?.report !== report), async (report) => {
      const text = JSON.stringify(report);
      const sig = signature(text);
      if (written.get(report.id)?.signature !== sig) await writeFile(REPORT_FILE + report.id, text);
      written.set(report.id, { report, signature: sig });
    });
    const reportIds = reports.map((report) => report.id);
    const main: MainFile = { version, state: rest, reportIds };
    await writeFile(OPERATIONS_FILE, JSON.stringify(main));
    const kept = new Set(reportIds);
    await inGroups([...written.keys()].filter((id) => !kept.has(id)), async (id) => {
      await removeFile(REPORT_FILE + id);
      written.delete(id);
    });
    if (legacyLeft) {
      await AsyncStorage.removeItem(LEGACY_OPERATIONS_KEY);
      legacyLeft = false;
    }
  }

  async function readAll(raw: string): Promise<StorageValue<S>> {
    const main = JSON.parse(raw) as MainFile;
    const files = await Promise.all(main.reportIds.map(async (id) => {
      const text = await readFile(REPORT_FILE + id);
      if (!text) throw Error("Um atendimento local está incompleto: " + id);
      return { report: JSON.parse(text) as S["reports"][number], signature: signature(text) };
    }));
    written.clear();
    files.forEach((file) => written.set(file.report.id, file));
    const reports = files.map((file) => file.report);
    // Files of reports no longer listed, left by a write the app did not finish.
    const listed = new Set(main.reportIds);
    void listFiles(REPORT_FILE)
      .then((keys) => inGroups(keys.filter((key) => !listed.has(key.slice(REPORT_FILE.length))), removeFile))
      .catch(() => undefined);
    return { version: main.version, state: { ...main.state, reports } as unknown as S };
  }

  return {
    async getItem() {
      const raw = await readFile(OPERATIONS_FILE);
      if (raw) return readAll(raw);
      const legacy = await AsyncStorage.getItem(LEGACY_OPERATIONS_KEY);
      if (!legacy) return null;
      const value = JSON.parse(legacy) as StorageValue<S>;
      // Move it to files once. If that fails, keep the old value: the next
      // successful write stores everything in files and only then removes it.
      legacyLeft = true;
      await writeAll(value).catch(() => undefined);
      return value;
    },
    setItem: (name, value) => batchWrite(name, () => writeAll(value)),
    async removeItem() {
      await AsyncStorage.removeItem(LEGACY_OPERATIONS_KEY);
      await removeFile(OPERATIONS_FILE);
      await inGroups(await listFiles(REPORT_FILE), removeFile);
      written.clear();
    },
  };
}

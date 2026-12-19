import * as FileSystem from "expo-file-system/legacy";

// Local records live in files: AsyncStorage on Android stops writing once its
// database reaches 6 MB, and a large inspection list gets there quickly.
//
// A write goes to "<name>.tmp" first; the old file is removed only after that
// copy is complete. Reading prefers the final file and falls back to the copy,
// so a write cut short by the app closing never leaves a half-written value.
const TEMP = ".tmp";

function root() {
  const base = FileSystem.documentDirectory;
  if (!base) throw Error("O armazenamento do aparelho não está disponível.");
  return base + "brlift-data/";
}

let directory: Promise<void> | undefined;
function ensureDirectory() {
  directory ??= FileSystem.makeDirectoryAsync(root(), { intermediates: true })
    .catch((error: unknown) => {
      if (error instanceof Error && error.message.includes("already exists")) return;
      directory = undefined;
      throw error;
    });
  return directory;
}

// Keys become file names with only letters, digits, ".", "_" and "-".
const fileName = (key: string) =>
  key.replace(/[^A-Za-z0-9._-]/g, (char) => "~" + char.charCodeAt(0).toString(16).padStart(4, "0"));
const keyOf = (name: string) =>
  name.replace(/~([0-9a-f]{4})/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
const uriOf = (key: string) => root() + fileName(key);

// Writes and removals of the same key run in order.
const lanes = new Map<string, Promise<unknown>>();
function inLane<T>(key: string, run: () => Promise<T>) {
  const next = (lanes.get(key) || Promise.resolve()).then(run, run);
  const settled = next.catch(() => undefined);
  lanes.set(key, settled);
  void settled.then(() => {
    if (lanes.get(key) === settled) lanes.delete(key);
  });
  return next;
}

// One native call per file on the usual path: opening the app reads them all.
async function readIfPresent(uri: string) {
  try {
    return await FileSystem.readAsStringAsync(uri);
  } catch (error) {
    if ((await FileSystem.getInfoAsync(uri)).exists) throw error;
    return null;
  }
}

export async function readFile(key: string): Promise<string | null> {
  await ensureDirectory();
  const uri = uriOf(key);
  return inLane(key, async () => (await readIfPresent(uri)) ?? readIfPresent(uri + TEMP));
}

export async function writeFile(key: string, value: string) {
  await ensureDirectory();
  const uri = uriOf(key);
  return inLane(key, async () => {
    await FileSystem.writeAsStringAsync(uri + TEMP, value);
    await FileSystem.deleteAsync(uri, { idempotent: true });
    await FileSystem.moveAsync({ from: uri + TEMP, to: uri });
  });
}

export async function removeFile(key: string) {
  await ensureDirectory();
  const uri = uriOf(key);
  return inLane(key, async () => {
    await FileSystem.deleteAsync(uri, { idempotent: true });
    await FileSystem.deleteAsync(uri + TEMP, { idempotent: true });
  });
}

export async function listFiles(prefix: string): Promise<string[]> {
  await ensureDirectory();
  const keys = (await FileSystem.readDirectoryAsync(root()))
    .map((name) => keyOf(name.endsWith(TEMP) ? name.slice(0, -TEMP.length) : name));
  return [...new Set(keys)].filter((key) => key.startsWith(prefix));
}

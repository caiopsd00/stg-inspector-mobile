import { vi } from "vitest";

// In-memory stand-in for src/shared/storage/file-store, used by every test.
export const files = new Map<string, string>();
export const readFile = vi.fn(async (key: string) => files.get(key) ?? null);
export const writeFile = vi.fn(async (key: string, value: string) => {
  files.set(key, value);
});
export const removeFile = vi.fn(async (key: string) => {
  files.delete(key);
});
export const listFiles = vi.fn(async (prefix: string) =>
  [...files.keys()].filter((key) => key.startsWith(prefix)),
);

// The local database as the app would read it back.
export function storedOperations() {
  const main = JSON.parse(files.get("operations")!);
  const reports = main.reportIds.map((id: string) => JSON.parse(files.get("report:" + id)!));
  return { version: main.version, state: { ...main.state, reports } };
}

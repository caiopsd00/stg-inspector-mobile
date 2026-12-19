import { vi } from "vitest";

vi.mock("@/shared/storage/file-store", () => import("./support/memory-file-store"));

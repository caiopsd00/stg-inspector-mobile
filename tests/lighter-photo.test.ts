import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ manipulate: vi.fn(), save: vi.fn(), release: vi.fn() }));
vi.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: { manipulate: mock.manipulate },
}));
import { lighterPhotoAsync } from "../src/features/inspections/services/lighterPhoto";

const photo = { uri: "file:///cache/foto.jpeg", width: 4000, height: 3000 };
beforeEach(() => {
  vi.clearAllMocks();
  mock.manipulate.mockReturnValue({
    renderAsync: async () => ({ saveAsync: mock.save, release: mock.release }),
    release: mock.release,
  });
  mock.save.mockResolvedValue({ uri: "file:///cache/leve.jpg", width: 3200, height: 2400 });
});
describe("foto antes de guardar no aparelho", () => {
  it("foto grande fica no limite da API, na mesma proporção, e libera a memória", async () => {
    expect(await lighterPhotoAsync(photo)).toEqual({ uri: "file:///cache/leve.jpg", width: 3200, height: 2400 });
    expect(mock.manipulate).toHaveBeenCalledWith(photo.uri, { maxWidth: 3200, maxHeight: 3200 });
    expect(mock.release).toHaveBeenCalledTimes(2);
  });
  it("foto que já cabe e imagem PNG seguem intactas", async () => {
    const small = { ...photo, width: 3200, height: 2400 };
    const png = { ...photo, uri: "file:///cache/print.PNG" };
    expect(await lighterPhotoAsync(small)).toBe(small);
    expect(await lighterPhotoAsync(png)).toBe(png);
    expect(mock.manipulate).not.toHaveBeenCalled();
  });
  it("se o aparelho não conseguir reduzir, guarda a foto original", async () => {
    mock.save.mockRejectedValue(Error("sem memória"));
    expect(await lighterPhotoAsync(photo)).toBe(photo);
    expect(mock.release).toHaveBeenCalledTimes(2);
  });
});

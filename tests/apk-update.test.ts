import { beforeEach, describe, expect, it, vi } from "vitest";
import { downloadApk, sameApkRelease } from "../src/brlift/apk-update";

const mock = vi.hoisted(() => ({
  native: vi.fn(),
  validate: vi.fn(),
  download: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  mkdir: vi.fn(),
  move: vi.fn(),
}));

vi.mock("expo", () => ({ requireOptionalNativeModule: mock.native }));
vi.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  createDownloadResumable: mock.create,
  deleteAsync: mock.remove,
  makeDirectoryAsync: mock.mkdir,
  moveAsync: mock.move,
}));

const release = { latest: 6, downloadUrl: "https://admin.brlift.com.br/updates/brlift-1.2.3-b6.apk" };
const dir = "file:///cache/brlift-apk-update/";

beforeEach(() => {
  vi.resetAllMocks();
  mock.native.mockReturnValue({ validateApkAsync: mock.validate });
  mock.remove.mockResolvedValue(undefined);
  mock.download.mockResolvedValue({ status: 200 });
  mock.create.mockReturnValue({ downloadAsync: mock.download });
});

describe("APK de atualização", () => {
  it("baixa no cache privado, publica apenas o arquivo inteiro e verifica a versão", async () => {
    const progress = vi.fn();
    mock.create.mockImplementation((_url, _path, _options, notify) => {
      notify({ totalBytesWritten: 100, totalBytesExpectedToWrite: -1 });
      notify({ totalBytesWritten: 500, totalBytesExpectedToWrite: 2000 });
      return { downloadAsync: mock.download };
    });
    await downloadApk(release, progress);
    expect(mock.create).toHaveBeenCalledWith(release.downloadUrl, dir + "build-6.apk.part", {}, expect.any(Function));
    expect(mock.move).toHaveBeenCalledWith({ from: dir + "build-6.apk.part", to: dir + "build-6.apk" });
    expect(mock.validate).toHaveBeenCalledWith(6);
    expect(mock.move.mock.invocationCallOrder[0]).toBeLessThan(mock.validate.mock.invocationCallOrder[0]);
    expect(progress.mock.calls).toEqual([[null], [25]]);
  });

  it.each([undefined, { status: 206 }, { status: 404 }])("limpa falha de download sem validar APK: %j", async (result) => {
    mock.download.mockResolvedValue(result);
    await expect(downloadApk(release, vi.fn())).rejects.toThrow("Não foi possível baixar");
    expect(mock.remove.mock.calls).toEqual([[dir, { idempotent: true }], [dir, { idempotent: true }]]);
    expect(mock.move).not.toHaveBeenCalled();
    expect(mock.validate).not.toHaveBeenCalled();
  });

  it("remove o conteúdo se a validação nativa falhar, inclusive num HTTP 200", async () => {
    mock.validate.mockRejectedValue(new Error("APK inválido"));
    await expect(downloadApk(release, vi.fn())).rejects.toThrow("APK inválido");
    expect(mock.remove).toHaveBeenCalledTimes(2);
  });

  it.each(["http://admin.brlift.com.br/updates/app.apk", "https://outro.test/updates/app.apk"])("não inicia download em URL não autorizada: %s", async (downloadUrl) => {
    await expect(downloadApk({ ...release, downloadUrl }, vi.fn())).rejects.toThrow("indisponível");
    expect(mock.create).not.toHaveBeenCalled();
    expect(mock.remove).not.toHaveBeenCalled();
  });

  it("não reaproveita um APK se o build ou o link mudarem", () => {
    expect(sameApkRelease(release, { ...release })).toBe(true);
    expect(sameApkRelease(release, null)).toBe(false);
    expect(sameApkRelease(release, { ...release, latest: 7 })).toBe(false);
    expect(sameApkRelease(release, { ...release, downloadUrl: release.downloadUrl + "?r=2" })).toBe(false);
  });
});

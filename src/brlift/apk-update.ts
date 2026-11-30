import { requireOptionalNativeModule } from "expo";
import * as FileSystem from "expo-file-system/legacy";
import { isAndroidBuild, isUpdateDownload, type UpdatePolicy } from "./mobile-update-policy";

type ApkInstaller = {
  validateApkAsync(build: number): Promise<void>;
  openInstallerAsync(build: number): Promise<"permission" | "opened">;
  openInstallSettingsAsync(): Promise<void>;
};

export type ApkRelease = Pick<UpdatePolicy, "latest" | "downloadUrl">;

export function androidApkInstaller() {
  return requireOptionalNativeModule<ApkInstaller>("BrliftApkUpdate");
}

export function sameApkRelease(left: ApkRelease | null, right: ApkRelease | null) {
  return !!left && !!right && left.latest === right.latest && left.downloadUrl === right.downloadUrl;
}

export async function downloadApk(release: ApkRelease, onProgress: (percent: number | null) => void) {
  const installer = androidApkInstaller();
  if (!installer || !FileSystem.cacheDirectory || !isAndroidBuild(release.latest) || !isUpdateDownload(release.downloadUrl)) {
    throw Error("Atualização indisponível neste aparelho.");
  }

  const dir = FileSystem.cacheDirectory + "brlift-apk-update/";
  const path = dir + "build-" + release.latest + ".apk";
  const partial = path + ".part";
  const clear = () => FileSystem.deleteAsync(dir, { idempotent: true });
  try {
    await clear();
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const request = FileSystem.createDownloadResumable(release.downloadUrl, partial, {}, (event) => {
      const expected = event.totalBytesExpectedToWrite;
      onProgress(expected > 0
        ? Math.max(0, Math.min(99, Math.floor(event.totalBytesWritten * 100 / expected)))
        : null);
    });
    const result = await request.downloadAsync();
    if (result?.status !== 200) throw Error("Não foi possível baixar a atualização. Confira sua conexão e tente novamente.");
    await FileSystem.moveAsync({ from: partial, to: path });
    // Verify the package, version and signer before handing the file to Android.
    await installer.validateApkAsync(release.latest);
  } catch (error) {
    await clear().catch(() => undefined);
    throw error;
  }
}

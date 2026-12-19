import type { ConfigContext, ExpoConfig } from "expo/config";
import { withGradleProperties } from "expo/config-plugins";

// Processor types per APK. Emulators on Apple Silicon run arm64-v8a, so no
// APK needs x86 or x86_64.
const architectures: Record<string, string> = {
  // Test APK: the Mac's emulator and current phones.
  test: "arm64-v8a",
  // Technicians' APK: also older 32-bit phones.
  devices: "arm64-v8a,armeabi-v7a",
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const app = config as ExpoConfig;
  const target = process.env.BRLIFT_ANDROID_TARGET;
  if (!target) return app;
  const abis = architectures[target];
  if (!abis) throw Error(`BRLIFT_ANDROID_TARGET inválido: ${target}. Use test ou devices.`);

  return withGradleProperties(app, (mod) => {
    const overrides: Record<string, string> = {
      reactNativeArchitectures: abis,
      // Reuses compiled tasks from earlier builds on this Mac.
      "org.gradle.caching": "true",
      // Compressed native libraries: about half the download size; Android
      // extracts them when installing.
      "expo.useLegacyPackaging": "true",
    };
    mod.modResults = [
      ...mod.modResults.filter((item) => item.type !== "property" || !Object.hasOwn(overrides, item.key)),
      ...Object.entries(overrides).map(([key, value]) => ({ type: "property" as const, key, value })),
    ];
    return mod;
  });
};

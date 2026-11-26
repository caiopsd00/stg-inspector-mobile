import { createRequire } from "node:module";
import path from "node:path";
import { expect, test } from "vitest";
import fs from "node:fs/promises";

const require = createRequire(import.meta.url);
test("Metro carrega PNG por caminho com image-size seguro", async () => {
  const { getAssetData } = require("metro/private/Assets");
  const asset = await getAssetData(
    path.resolve("node_modules/expo-router/assets/file.png"),
    ".",
    [],
    "android",
    "/assets",
  );
  expect(asset.type).toBe("png");
  expect(asset.width).toBeGreaterThan(0);
  expect(asset.height).toBeGreaterThan(0);
});

test("ícones BR LIFT são locais, têm dimensão nativa e mantêm o símbolo sem fontes externas", async () => {
  const config = JSON.parse(await fs.readFile("app.json", "utf8")).expo;
  expect(config.icon).toBe("./assets/brand/app-icon.png");
  for (const file of [
    config.icon,
    config.android.adaptiveIcon.foregroundImage,
    config.android.adaptiveIcon.monochromeImage,
  ]) {
    const bytes = await fs.readFile(file);
    expect(bytes.readUInt32BE(16)).toBe(1024);
    expect(bytes.readUInt32BE(20)).toBe(1024);
  }
  const svg = await fs.readFile("assets/brand/brlift-ink.svg", "utf8");
  expect(svg).toContain('viewBox="12 34 199 157"');
  expect(svg).not.toContain("<text");
});

test("compatibilidade import.meta é restrita ao preview web do Expo", () => {
  const configure = require("../babel.config.js");
  const config = configure({ cache: () => undefined });
  expect(config.presets[0][1].web.unstable_transformImportMeta).toBe(true);
  expect(config.presets[0][1].native).toBeUndefined();
});

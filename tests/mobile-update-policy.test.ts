import { expect, test } from "vitest";
import { decideUpdate, parseUpdatePolicy } from "../src/brlift/mobile-update-policy";
import { androidUpdateHeaders, closeFeatureUpdate, configureMobileUpdates, mobileUpdateBlocks, permitMobileFeature, mobileUpdateSnapshot, setMobileUpdatePolicy } from "../src/brlift/mobile-update-state";

const release = { latest: 3, version: "1.2.0", downloadUrl: "https://expo.dev/artifacts/eas/app.apk" };

test("sugere a atualização, exige só as funções escolhidas ou bloqueia o aplicativo inteiro", () => {
  expect(decideUpdate(parseUpdatePolicy(release), 2)).toBe("suggested");
  const scope = parseUpdatePolicy({ ...release, features: { pdf: 3 } });
  expect(decideUpdate(scope, 2, "pdf")).toBe("restricted");
  expect(decideUpdate(scope, 2, "finalize")).toBe("suggested");
  expect(decideUpdate(parseUpdatePolicy({ ...release, minimum: 3 }), 2, "pdf")).toBe("required");
  expect(decideUpdate(scope, 3, "pdf")).toBe("current");
  expect(decideUpdate(scope, null, "pdf")).toBe("current");
});

test("rejeita URL insegura, código impossível e recursos desconhecidos", () => {
  expect(parseUpdatePolicy({ ...release, downloadUrl: "http://expo.dev/artifacts/eas/app.apk" })).toBeNull();
  expect(parseUpdatePolicy({ ...release, downloadUrl: "https://expo.dev@example.test/artifacts/eas/app.apk" })).toBeNull();
  expect(parseUpdatePolicy({ ...release, features: { pdf: 5 } })).toBeNull();
  expect(parseUpdatePolicy({ ...release, features: { unknown: 2 } })).toBeNull();
});

test("APK informa a versão nativa e bloqueio parcial não impede outros fluxos ou envio geral", () => {
  configureMobileUpdates(2, async () => undefined);
  try {
    expect(androidUpdateHeaders()).toEqual({ "X-BRLIFT-Android-Build": "2" });
    setMobileUpdatePolicy(parseUpdatePolicy({ ...release, features: { pdf: 3 } }));
    expect(permitMobileFeature("pdf")).toBe(false);
    expect(mobileUpdateSnapshot().requested).toBe("pdf");
    expect(permitMobileFeature("finalize")).toBe(true);
    expect(mobileUpdateBlocks()).toBe(false);
    closeFeatureUpdate();
    expect(mobileUpdateSnapshot().requested).toBeUndefined();
    setMobileUpdatePolicy(parseUpdatePolicy({ ...release, minimum: 3 }));
    expect(mobileUpdateBlocks()).toBe(true);
  } finally {
    configureMobileUpdates(null, async () => undefined);
    setMobileUpdatePolicy(null);
  }
});

import { expect, test } from "vitest";
import { decideUpdate, decideUpdatePrompt, parseUpdatePolicy } from "../src/brlift/mobile-update-policy";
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

test("rejeita URL insegura e um limite inválido de uma função conhecida", () => {
  expect(parseUpdatePolicy({ ...release, downloadUrl: "http://expo.dev/artifacts/eas/app.apk" })).toBeNull();
  expect(parseUpdatePolicy({ ...release, downloadUrl: "https://expo.dev@example.test/artifacts/eas/app.apk" })).toBeNull();
  expect(parseUpdatePolicy({ ...release, features: { pdf: 5 } })).toBeNull();
});

test("regra futura não elimina sugestão, mínimo ou bloqueios conhecidos", () => {
  const policy = parseUpdatePolicy({
    ...release, latest: 5, minimum: 3, features: { pdf: 4, exportarExcel: 999 },
  });
  expect(policy?.features).toEqual({ pdf: 4 });
  expect(decideUpdatePrompt(policy, 3)).toBe("suggested");
  expect(decideUpdatePrompt(policy, 3, undefined, 5)).toBe("current");
  expect(decideUpdatePrompt(policy, 3, "pdf", 5)).toBe("restricted");
  expect(decideUpdatePrompt(policy, 3, "finalize", 5)).toBe("current");
  expect(decideUpdatePrompt(policy, 2, undefined, 5)).toBe("required");
  expect(decideUpdatePrompt(policy, 2, "pdf", 5)).toBe("required");
  expect(decideUpdatePrompt(policy, 5, "pdf")).toBe("current");
  expect(decideUpdatePrompt({ ...policy!, latest: 6 }, 3, undefined, 5)).toBe("suggested");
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

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Keyboard, Linking, Modal, Platform, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/shared/components/AppButton";
import { Brand } from "@/shared/components/Brand";
import { FormPanel } from "@/shared/components/FormHeader";
import { useAppTheme } from "@/shared/theme/theme";
import { API, LOCAL_DEVELOPMENT } from "./api/environment";
import { decideUpdate, isAndroidBuild, isUpdateDownload, parseUpdatePolicy } from "./mobile-update-policy";
import { closeFeatureUpdate, configureMobileUpdates, mobileUpdateSnapshot, setMobileUpdatePolicy, subscribeMobileUpdates } from "./mobile-update-state";

const nativeBuild = Number(Application.nativeBuildVersion);
const installed = Platform.OS === "android" && !LOCAL_DEVELOPMENT && isAndroidBuild(nativeBuild) ? nativeBuild : null;
const cacheKey = "brlift-android-update-policy:" + API;
let checking: Promise<void> | undefined;

function refreshPolicy() {
  if (installed === null || !API) return Promise.resolve();
  if (!checking) checking = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(API + "/mobile/update", { signal: controller.signal });
      if (!res.ok) return;
      const value: unknown = (await res.json())?.policy;
      const policy = value === null ? null : parseUpdatePolicy(value);
      if (value !== null && !policy) return;
      setMobileUpdatePolicy(policy);
      await AsyncStorage.setItem(cacheKey, JSON.stringify(policy));
    } catch {
      // Preserve the last known policy and never discard offline work.
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => { checking = undefined; });
  return checking;
}

configureMobileUpdates(installed, refreshPolicy);
const labels = { pdf: "Gerar PDF", finalize: "Finalizar registro", registrations: "Cadastros" };

export function MobileUpdateGate() {
  const { policy, requested } = useSyncExternalStore(subscribeMobileUpdates, mobileUpdateSnapshot, mobileUpdateSnapshot);
  const theme = useAppTheme();
  const [ready, setReady] = useState(installed === null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const decision = decideUpdate(policy, installed, requested);
  const required = decision === "required";
  const restricted = decision === "restricted";
  const hasRestrictions = installed !== null && Object.values(policy?.features ?? {}).some((min) => min > installed);
  const optional = decision === "suggested" && !hasRestrictions && policy?.latest !== dismissed;

  useEffect(() => {
    if (installed === null) return;
    let active = true;
    void (async () => {
      const cached = await AsyncStorage.getItem(cacheKey).then((value) => parseUpdatePolicy(JSON.parse(value ?? "null")), () => null).catch(() => null);
      if (active && cached && !mobileUpdateSnapshot().policy && !checking) setMobileUpdatePolicy(cached);
      await refreshPolicy();
      if (active) setReady(true);
    })();
    const foreground = AppState.addEventListener("change", (status) => { if (status === "active") void refreshPolicy(); });
    const interval = setInterval(() => { if (AppState.currentState === "active") void refreshPolicy(); }, 180_000);
    return () => { active = false; foreground.remove(); clearInterval(interval); };
  }, []);

  const visible = !ready || required || restricted || optional;
  useEffect(() => { if (visible) Keyboard.dismiss(); }, [visible]);
  if (!visible) return null;

  const dismiss = () => {
    if (required || !ready) return;
    setError("");
    if (optional && policy) setDismissed(policy.latest);
    closeFeatureUpdate();
  };
  const download = async () => {
    setError("");
    if (!isUpdateDownload(policy?.downloadUrl)) return;
    try { await Linking.openURL(policy.downloadUrl); }
    catch { setError("Não foi possível abrir o download. Tente novamente com internet."); }
  };
  const retry = async () => {
    setRetrying(true);
    setError("");
    try { await refreshPolicy(); } finally { setRetrying(false); }
  };

  return (
    <Modal visible onRequestClose={dismiss} animationType="fade">
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <ScrollView centerContent contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 22, gap: 22 }}>
          <Brand compact />
          <FormPanel title={!ready ? "Verificando versão do app" : required || restricted ? "Atualização necessária" : "Nova versão disponível"}>
            {ready && policy && <>
              <Text style={{ color: theme.text, fontSize: 16, lineHeight: 23 }}>
                {restricted && requested
                  ? `Atualize para usar ${labels[requested]}. As outras funções continuam disponíveis.`
                  : required ? "Baixe a nova versão para continuar usando o BR LIFT." : "Você pode atualizar agora ou continuar usando o app."}
              </Text>
              {!!policy.message && <Text style={{ color: theme.textMuted, lineHeight: 21 }}>{policy.message}</Text>}
              <Text style={{ color: theme.textMuted, lineHeight: 21 }}>
                Versão {policy.version}. Abra o APK baixado e instale por cima do app para manter seus rascunhos.
              </Text>
              {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
              <AppButton onPress={() => void download()}>Baixar atualização</AppButton>
              {required
                ? <AppButton variant="secondary" loading={retrying} onPress={() => void retry()}>Verificar novamente</AppButton>
                : <AppButton variant="secondary" onPress={dismiss}>{restricted ? "Voltar" : "Agora não"}</AppButton>}
            </>}
          </FormPanel>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

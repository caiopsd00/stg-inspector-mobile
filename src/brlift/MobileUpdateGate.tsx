import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Keyboard, Linking, Modal, Platform, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/shared/components/AppButton";
import { Brand } from "@/shared/components/Brand";
import { FormPanel } from "@/shared/components/FormHeader";
import { useAppTheme } from "@/shared/theme/theme";
import { API, LOCAL_DEVELOPMENT } from "./api/environment";
import { androidApkInstaller, downloadApk, sameApkRelease, type ApkRelease } from "./apk-update";
import { decideUpdatePrompt, isAndroidBuild, isUpdateDownload, parseUpdatePolicy } from "./mobile-update-policy";
import { closeFeatureUpdate, configureMobileUpdates, mobileUpdateSnapshot, setMobileUpdatePolicy, subscribeMobileUpdates } from "./mobile-update-state";

const nativeBuild = Number(Application.nativeBuildVersion);
const installed = Platform.OS === "android" && !LOCAL_DEVELOPMENT && isAndroidBuild(nativeBuild) ? nativeBuild : null;
const installer = installed === null ? null : androidApkInstaller();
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
  const [stage, setStage] = useState<"idle" | "downloading" | "opening" | "ready" | "permission">("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const busy = useRef(false);
  const prepared = useRef<ApkRelease | null>(null);
  const waitingForSettings = useRef<ApkRelease | null>(null);
  const decision = decideUpdatePrompt(policy, installed, requested, dismissed);
  const required = decision === "required";
  const restricted = decision === "restricted";
  const optional = decision === "suggested";
  const updating = stage === "downloading" || stage === "opening";

  const openApk = useCallback(async (release: ApkRelease) => {
    // The download can outlive the policy that started it. Never open a superseded release.
    if (!installer || !sameApkRelease(release, mobileUpdateSnapshot().policy)) {
      setStage("idle");
      return;
    }
    if (AppState.currentState !== "active") {
      setStage("ready");
      return;
    }
    setStage("opening");
    const result = await installer.openInstallerAsync(release.latest);
    setStage(result === "permission" ? "permission" : "ready");
  }, []);

  useEffect(() => {
    if (!installer) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || busy.current || !waitingForSettings.current) return;
      const release = waitingForSettings.current;
      waitingForSettings.current = null;
      busy.current = true;
      void openApk(release).catch(() => {
        prepared.current = null;
        setStage("idle");
        setError("Não foi possível abrir o instalador. Tente atualizar novamente.");
      }).finally(() => { busy.current = false; });
    });
    return () => subscription.remove();
  }, [openApk]);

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
    if (required || !ready || busy.current) return;
    waitingForSettings.current = null;
    setStage("idle");
    setError("");
    if (optional && policy) setDismissed(policy.latest);
    closeFeatureUpdate();
  };
  const download = async () => {
    if (busy.current || !policy || !isUpdateDownload(policy.downloadUrl)) return;
    setError("");
    busy.current = true;
    try {
      if (!installer) {
        await Linking.openURL(policy.downloadUrl);
        return;
      }
      if (!sameApkRelease(prepared.current, policy)) {
        prepared.current = null;
        setStage("downloading");
        setProgress(null);
        await downloadApk(policy, setProgress);
        prepared.current = policy;
      }
      await openApk(policy);
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code;
      const hadDownload = prepared.current !== null;
      prepared.current = null;
      setStage("idle");
      setError(code === "ERR_INVALID_UPDATE"
        ? "O arquivo baixado não é a versão correta do BR LIFT. Avise o responsável pelo app."
        : hadDownload
          ? "Não foi possível abrir o instalador do Android. Tente atualizar novamente."
          : "Não foi possível baixar a atualização. Confira a internet e tente novamente.");
    } finally { busy.current = false; }
  };
  const allowInstallation = async () => {
    const release = prepared.current;
    if (!installer || !release || !sameApkRelease(release, policy)) {
      await download();
      return;
    }
    if (waitingForSettings.current || busy.current) return;
    waitingForSettings.current = release;
    setError("");
    try {
      await installer.openInstallSettingsAsync();
    } catch {
      waitingForSettings.current = null;
      setError("Não foi possível abrir a autorização do Android. Tente novamente.");
    }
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
                  : required ? "Atualize o BR LIFT para continuar." : "Você pode atualizar agora ou continuar usando o app."}
              </Text>
              {!!policy.message && <Text style={{ color: theme.textMuted, lineHeight: 21 }}>{policy.message}</Text>}
              <Text style={{ color: theme.textMuted, lineHeight: 21 }}>
                Versão {policy.version}. {installer
                  ? "A atualização mantém os rascunhos salvos neste aparelho."
                  : "Abra o APK baixado e instale por cima do app para manter seus rascunhos."}
              </Text>
              {stage === "downloading" && <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>
                Baixando atualização{progress === null ? "…" : `… ${progress}%`}
              </Text>}
              {stage === "permission" && <Text style={{ color: theme.text, lineHeight: 21 }}>
                O Android precisa autorizar o BR LIFT a instalar a atualização. Toque em Permitir instalação, autorize e volte ao app.
              </Text>}
              {(stage === "opening" || stage === "ready") && <Text accessibilityLiveRegion="polite" style={{ color: theme.text, lineHeight: 21 }}>
                Atualização baixada. Confirme a instalação quando o Android perguntar.
              </Text>}
              {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>}
              <AppButton loading={updating} disabled={retrying}
                onPress={() => void (stage === "permission" ? allowInstallation() : download())}>
                {stage === "permission" ? "Permitir instalação" : stage === "ready" ? "Instalar atualização"
                  : installer ? "Atualizar agora" : "Baixar atualização"}
              </AppButton>
              {required
                ? <AppButton variant="secondary" disabled={updating} loading={retrying} onPress={() => void retry()}>Verificar novamente</AppButton>
                : <AppButton variant="secondary" disabled={updating} onPress={dismiss}>{restricted ? "Voltar" : "Agora não"}</AppButton>}
            </>}
          </FormPanel>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

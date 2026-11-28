import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { alert } from "@/shared/components/app-dialog";
import { BackHandler, Text } from "react-native";
import type { Kind } from "@/contracts/domain";
import { canAdminister, isTechnician } from "@/contracts/domain";
import { Screen } from "@/shared/components/Screen";
import { AppButton } from "@/shared/components/AppButton";
import { BrandPanel } from "@/shared/components/Brand";
import { useAppTheme } from "@/shared/theme/theme";
import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";
import { useOperations } from "./state";
import { login, logout, refresh, ApiError } from "./api";
import { API_ENVIRONMENT_LABEL } from "./api/environment";
import { permitMobileFeature } from "./mobile-update-state";
import { Field, Title } from "./Fields";
import { canSeeInspection, canSeeReport, ownTechnicianId as technicianIdForUser } from "./mobileVisibility";
import { ProfileScreen } from "./ProfileScreen";
import { WorkDashboard } from "./home/WorkDashboard";
import { inspectionListItems, reportListItems, type RecordListItem } from "./home/record-list";
import { requestPendingSync } from "./recordSync";

export function HomeScreen() {
  const state = useOperations();
  const inspections = useInspectionStore((s) => s.inspections);
  const hydrated = useInspectionStore((s) => s.hasHydrated);
  const storageError = useInspectionStore((s) => s.storageError);
  const retryHydration = useInspectionStore((s) => s.retryHydration);
  const theme = useAppTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activityLabel, setActivityLabel] = useState("");
  const [tab, setTab] = useState<Kind>("reports");
  const [profileOpen, setProfileOpen] = useState(false);
  const visibleScreen = profileOpen ? "profile" : tab;
  const lastScreen = useRef(visibleScreen);
  useEffect(() => {
    if (lastScreen.current === visibleScreen) return;
    lastScreen.current = visibleScreen;
    requestPendingSync();
  }, [visibleScreen]);
  const [notice, setNotice] = useState("");
  const operationPending = useRef(false);
  const navigationPending = useRef(false);
  useFocusEffect(useCallback(() => { navigationPending.current = false; }, []));
  useEffect(() => {
    if (!profileOpen) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      setProfileOpen(false);
      return true;
    });
    return () => listener.remove();
  }, [profileOpen]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  const ownTechnicianId = technicianIdForUser(state.catalog, state.user);
  const visibleReports = useMemo(() => state.reports.filter((report) => canSeeReport(report, state.user, ownTechnicianId)), [state.reports, state.user, ownTechnicianId]);
  const visibleInspections = useMemo(() => inspections.filter((inspection) => canSeeInspection(inspection, state.inspectionMeta[inspection.id], state.user, ownTechnicianId)), [inspections, state.inspectionMeta, state.user, ownTechnicianId]);
  const reports = useMemo(() => reportListItems(visibleReports, state.catalog), [visibleReports, state.catalog]);
  const inspectionRows = useMemo(() => inspectionListItems(visibleInspections, state.inspectionMeta, state.catalog), [visibleInspections, state.inspectionMeta, state.catalog]);

  async function task(fn: () => Promise<unknown>, message?: string, activity = "Processando...") {
    if (operationPending.current) return;
    operationPending.current = true;
    setBusy(true);
    setActivityLabel(activity);
    setNotice("");
    try {
      await fn();
      if (message) setNotice(message);
    } catch (error) {
      alert("BR LIFT", (error as Error).message);
    } finally {
      operationPending.current = false;
      setBusy(false);
      setActivityLabel("");
    }
  }
  async function signIn(archive = false) {
    try {
      await login(email, password, archive);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : error && typeof error === "object" && "code" in error ? error.code : undefined;
      if (code !== "DATABASE_CHANGED") throw error;
      alert("Banco reinicializado", (error as Error).message, [
        { text: "Cancelar", style: "cancel" },
        { text: "Arquivar e começar", onPress: () => task(() => signIn(true)) },
      ]);
      return;
    }
    setPassword("");
    await refresh();
  }
  async function updateFromServer() {
    if (operationPending.current) return;
    setRefreshing(true);
    try {
      await task(async () => {
        const skipped = await refresh();
        setNotice(skipped ? "Dados atualizados. " + skipped + " registro(s) com edição local preservados." : "Dados atualizados. Seus arquivos locais foram preservados.");
      });
    } finally { setRefreshing(false); }
  }
  function openRecord(item: RecordListItem) {
    if (navigationPending.current) return;
    navigationPending.current = true;
    if (item.kind === "reports") router.push({ pathname: "/reports/[id]", params: { id: item.id } });
    else router.push({ pathname: "/inspections/[inspectionId]/sections", params: { inspectionId: item.id } });
  }
  function createRecord() {
    if (operationPending.current || navigationPending.current) return;
    navigationPending.current = true;
    if (tab === "reports") router.push({ pathname: "/reports/[id]", params: { id: state.createReport() } });
    else {
      const id = useInspectionStore.getState().createInspection();
      state.meta(id, { ownerUserId: state.user?.id, ...(isTechnician(state.user?.role) && ownTechnicianId ? { technicianId: ownTechnicianId } : {}) });
      router.push({ pathname: "/inspections/[inspectionId]/sections", params: { inspectionId: id } });
    }
  }

  if (storageError && !hydrated) return <Screen>
    <Title>Não foi possível carregar as inspeções locais</Title>
    <Text style={{ color: theme.textMuted }}>{storageError}</Text>
    <AppButton onPress={retryHydration}>Tentar novamente</AppButton>
  </Screen>;
  if (!state.hydrated || !hydrated) return <Screen><Title>Carregando dados locais...</Title></Screen>;
  if (!state.user) return <Screen keyboardAware>
    <BrandPanel login />
    <Text style={{ color: theme.textMuted }}>{API_ENVIRONMENT_LABEL}</Text>
    <Text style={{ color: theme.text }}>Atendimento técnico e inspeções</Text>
    <Field label="E-mail" value={email} onChange={setEmail} />
    <Field label="Senha" value={password} secure onChange={setPassword} />
    <AppButton loading={busy} onPress={() => task(() => signIn())}>Entrar</AppButton>
    <Text style={{ color: theme.textMuted }}>O primeiro acesso precisa de internet. Depois, o preenchimento pode continuar offline.</Text>
  </Screen>;
  if (profileOpen) return <ProfileScreen onClose={() => setProfileOpen(false)} />;
  return <WorkDashboard
    user={state.user} tab={tab} items={tab === "reports" ? reports : inspectionRows}
    counts={{ reports: reports.length, inspections: inspectionRows.length }} busy={busy} refreshing={refreshing}
    notice={notice} activityLabel={activityLabel} storageError={storageError} onDismissNotice={() => setNotice("")}
    onTab={setTab} onRefresh={() => void updateFromServer()} onProfile={() => setProfileOpen(true)} onLogout={() => void task(logout)}
    onCatalog={() => {
      if (navigationPending.current || !canAdminister(useOperations.getState().user?.role)) return;
      if (!permitMobileFeature("registrations")) return;
      navigationPending.current = true;
      router.push("/cadastros");
    }}
    onCreate={createRecord} onOpen={openRecord}
  />;
}

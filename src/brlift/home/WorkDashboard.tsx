import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { canAdminister, type Kind } from "@/contracts/domain";
import { Brand } from "@/shared/components/Brand";
import { useAppTheme } from "@/shared/theme/theme";
import type { SessionUser } from "../state";
import { AppDrawer } from "./AppDrawer";
import { Icon, IconButton } from "./controls";
import { activeListFilterCount, emptyListFilters, filterRecords, type RecordListItem } from "./record-list";
import { DashboardFilters } from "./DashboardFilters";
import { RecordCard } from "./RecordCard";

type Props = {
  user: SessionUser; tab: Kind; items: RecordListItem[]; counts: Record<Kind, number>; busy: boolean; refreshing: boolean;
  notice: string; activityLabel: string; storageError: string | null; onDismissNotice: () => void; onTab: (tab: Kind) => void; onRefresh: () => void; onFilterActivity: () => void;
  onCatalog: () => void; onProfile: () => void; onLogout: () => void; onCreate: () => void; onOpen: (item: RecordListItem) => void;
};

export function WorkDashboard({ user, tab, items, counts, busy, refreshing, notice, activityLabel, storageError, onDismissNotice, onTab, onRefresh, onFilterActivity, onCatalog, onProfile, onLogout, onCreate, onOpen }: Props) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(emptyListFilters);
  const showTechnician = canAdminister(user.role);
  const effectiveFilter = useMemo(() => showTechnician ? filter : { ...filter, technicianId: "" }, [filter, showTechnician]);
  const filtered = useMemo(() => filterRecords(items, query, effectiveFilter), [items, query, effectiveFilter]);
  const isFiltered = !!query.trim() || activeListFilterCount(effectiveFilter) > 0;
  useEffect(() => {
    const timer = setTimeout(onFilterActivity, 450);
    return () => clearTimeout(timer);
  }, [query, filter, tab, onFilterActivity]);
  const gutter = width < 360 ? 12 : 20;
  const chooseTab = (next: Kind) => { if (next !== tab) { setQuery(""); setFilter(emptyListFilters()); } onTab(next); };
  return <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <View style={[styles.appBar, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={styles.appBarInner}>
        <IconButton icon="menu-outline" label="Abrir menu de navegação" onPress={() => { Keyboard.dismiss(); setDrawerOpen(true); }} />
        <View style={styles.brand}><Brand compact /><Text style={{ color: theme.text, fontSize: 17, fontWeight: "900", letterSpacing: 1.5 }}>BR LIFT</Text></View>
        <IconButton icon="refresh-outline" label="Atualizar do servidor" loading={refreshing} disabled={busy} onPress={onRefresh} />
      </View>
    </View>
    {busy && !refreshing && <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 10, paddingHorizontal: 20, backgroundColor: theme.surface }}><ActivityIndicator size="small" color={theme.textMuted} /><Text style={{ color: theme.textMuted, fontSize: 12 }}>{activityLabel}</Text></View>}
    <FlatList
      style={styles.list} data={filtered} keyExtractor={(item) => `${item.kind}:${item.id}`} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "web" ? "none" : "on-drag"}
      contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 110 + insets.bottom, flexGrow: 1 }}
      initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { if (!busy) onRefresh(); }} tintColor={theme.brandText} colors={[theme.primaryText]} progressBackgroundColor={theme.primary} />}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      ListHeaderComponent={<View style={styles.listHeader}>
        <View style={{ gap: 7 }}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{tab === "reports" ? "Relatório técnico" : "Inspeções"}</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted, fontSize: 12, lineHeight: 18 }}>{isFiltered ? `${filtered.length} de ${items.length} registros` : `${items.length} ${items.length === 1 ? "registro" : "registros"}`}</Text>
        </View>
        {!!storageError && <View accessibilityRole="alert" style={[styles.feedback, { backgroundColor: theme.danger + "16" }]}><Icon name="alert-circle-outline" size={18} color={theme.danger} /><Text style={{ color: theme.danger, fontSize: 12, flex: 1 }}>Falha ao salvar no aparelho: {storageError}</Text></View>}
        {!!notice && <View accessibilityLiveRegion="polite" style={[styles.feedback, { backgroundColor: theme.success + "16" }]}><Icon name="checkmark-circle-outline" size={18} color={theme.success} /><Text style={{ color: theme.text, fontSize: 12, lineHeight: 17, flex: 1 }}>{notice}</Text><IconButton icon="close" label="Dispensar aviso" onPress={onDismissNotice} /></View>}
        <DashboardFilters key={tab} query={query} onQuery={setQuery} filters={effectiveFilter} onChange={setFilter} showTechnician={showTechnician} />
      </View>}

      renderItem={({ item }) => <RecordCard item={item} onPress={() => { Keyboard.dismiss(); onOpen(item); }} />}
      ListEmptyComponent={<View style={styles.empty}>
        <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceAlt }]}><Icon name={isFiltered ? "search-outline" : "documents-outline"} size={30} color={theme.textMuted} /></View>
        <Text style={{ color: theme.text, fontWeight: "800", fontSize: 17, textAlign: "center" }}>{isFiltered ? "Nenhum resultado por aqui" : tab === "reports" ? "Seu próximo atendimento começa aqui" : "Tudo pronto para a próxima inspeção"}</Text>
        <Text style={{ color: theme.textMuted, fontSize: 13, lineHeight: 20, textAlign: "center", maxWidth: 270 }}>{isFiltered ? "Tente outro termo ou remova os filtros." : "Toque em Novo para começar. Você pode preencher mesmo sem conexão."}</Text>
        {isFiltered && <Pressable accessibilityRole="button" onPress={() => { setQuery(""); setFilter(emptyListFilters()); }} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 16 }}><Text style={{ color: theme.text, fontWeight: "700" }}>Limpar busca e filtros</Text></Pressable>}
      </View>}
    />
    <View pointerEvents="box-none" style={[styles.fabArea, { bottom: Math.max(insets.bottom, 16), paddingHorizontal: gutter }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={tab === "reports" ? "Novo atendimento" : "Nova inspeção"} disabled={busy} onPress={onCreate}
        style={({ pressed }) => [styles.fab, { backgroundColor: theme.primary, opacity: busy ? 0.5 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <Icon name="add" color={theme.primaryText} size={24} /><Text style={{ color: theme.primaryText, fontWeight: "800", fontSize: 14 }}>{tab === "reports" ? "Novo atendimento" : "Nova inspeção"}</Text>
      </Pressable>
    </View>
    <AppDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} tab={tab} user={user} counts={counts} busy={busy} onTab={chooseTab} onCatalog={onCatalog} onProfile={onProfile} onLogout={onLogout} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  appBar: { borderBottomWidth: StyleSheet.hairlineWidth }, appBarInner: { width: "100%", maxWidth: 760, alignSelf: "center", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 6 }, brand: { flexDirection: "row", gap: 10, alignItems: "center" },
  list: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" }, listHeader: { width: "100%", maxWidth: 760, alignSelf: "center", paddingTop: 25, paddingBottom: 16, gap: 18 },
  title: { fontSize: 30, letterSpacing: -1, lineHeight: 38, fontWeight: "800" },
  feedback: { borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 4, minHeight: 48 },
  empty: { alignItems: "center", justifyContent: "center", gap: 12, padding: 28, paddingTop: 45 }, emptyIcon: { width: 68, height: 68, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  fabArea: { position: "absolute", width: "100%", maxWidth: 760, alignSelf: "center", alignItems: "flex-end" }, fab: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 21, paddingVertical: 15, borderRadius: 18, elevation: 6, shadowColor: "#000000", shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
});

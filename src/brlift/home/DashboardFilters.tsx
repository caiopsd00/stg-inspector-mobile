import { useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import type { CatalogKind } from "@/contracts/domain";
import { useAppTheme } from "@/shared/theme/theme";
import { AppButton } from "@/shared/components/AppButton";
import { DateField } from "../DateField";
import { Choice } from "../Fields";
import { useOperations } from "../state";
import { activeListFilterCount, emptyListFilters, type ListFilters } from "./record-list";
import { Icon, IconButton } from "./controls";

const statusOptions = [
  { value: "", label: "Todos" },
  { value: "draft", label: "Em preenchimento" },
  { value: "finalized", label: "Finalizado" },
];

export function DashboardFilters({ query, onQuery, filters, onChange, showTechnician }: {
  query: string;
  onQuery: (value: string) => void;
  filters: ListFilters;
  onChange: (value: ListFilters) => void;
  showTechnician: boolean;
}) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const catalog = useOperations((state) => state.catalog);
  const count = activeListFilterCount(filters);
  const highlighted = expanded || count > 0;
  const color = highlighted ? theme.brandText : theme.textMuted;
  const update = (patch: Partial<ListFilters>) => onChange({ ...filters, ...patch });
  const options = (kind: CatalogKind, selected: string) => [
    { value: "", label: "Todos" },
    ...catalog.filter((item) => item.kind === kind && ((item.active && !item.deleted) || item.id === selected))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((item) => ({ value: item.id, label: item.name })),
  ];

  return <View style={{ gap: 12 }}>
    <View style={styles.row}>
      <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Icon name="search-outline" size={19} color={theme.textMuted} />
        <TextInput accessibilityLabel="Buscar registros" placeholder="Número, cliente ou técnico"
          placeholderTextColor={theme.textMuted} value={query} onChangeText={onQuery} autoCapitalize="none"
          autoCorrect={false} returnKeyType="search" onSubmitEditing={Keyboard.dismiss}
          style={{ color: theme.text, flex: 1, minWidth: 0, fontSize: 14, paddingVertical: 14 }} />
        {!!query && <IconButton icon="close-circle" label="Limpar busca" onPress={() => onQuery("")} />}
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={count ? `Filtros (${count} ${count === 1 ? "ativo" : "ativos"})` : "Filtros"}
        onPress={() => { Keyboard.dismiss(); setExpanded((open) => !open); }}
        style={({ pressed }) => [styles.toggle, { backgroundColor: highlighted ? theme.brandTint : theme.surface,
          borderColor: highlighted ? theme.brandText : theme.border, opacity: pressed ? 0.75 : 1 }]}>
        <Icon name="options-outline" color={color} size={21} />
        {width >= 500 && <Text style={{ color, fontSize: 13, fontWeight: "700" }}>Filtros</Text>}
        {count > 0 && <Text accessible={false} style={[styles.badge, { backgroundColor: theme.primary, color: theme.primaryText }]}>{count}</Text>}
      </Pressable>
    </View>
    {expanded && <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={{ flexDirection: width >= 540 ? "row" : "column", gap: width >= 540 ? 12 : 0 }}>
        <View style={{ flex: 1 }}><DateField label="De" value={filters.from} onChange={(from) => update({ from })} /></View>
        <View style={{ flex: 1 }}><DateField label="Até" value={filters.to} onChange={(to) => update({ to })} /></View>
      </View>
      <Choice label="Cliente" searchable options={options("clients", filters.clientId)} value={filters.clientId} onChange={(clientId) => update({ clientId })} />
      {showTechnician && <Choice label="Técnico" searchable options={options("technicians", filters.technicianId)} value={filters.technicianId} onChange={(technicianId) => update({ technicianId })} />}
      <Choice label="Status" options={statusOptions} value={filters.status} onChange={(status) => update({ status: status as ListFilters["status"] })} />
      {count > 0 && <AppButton style={{ alignSelf: "flex-start" }} variant="ghost" onPress={() => onChange(emptyListFilters())}>Limpar filtros</AppButton>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: 10 },
  search: { flex: 1, minWidth: 0, minHeight: 50, flexDirection: "row", gap: 10, alignItems: "center",
    borderRadius: 14, borderWidth: 1, paddingLeft: 14, paddingRight: 4 },
  toggle: { minWidth: 50, minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1 },
  badge: { minWidth: 19, borderRadius: 10, paddingHorizontal: 3, paddingVertical: 2, fontSize: 11, fontWeight: "800", textAlign: "center" },
  panel: { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1 },
});

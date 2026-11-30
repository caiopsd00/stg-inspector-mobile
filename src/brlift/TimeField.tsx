import { useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";
import { AppButton } from "@/shared/components/AppButton";
import { ErrorText, useFieldError, useFormValidation } from "./FormValidation";
import { useFormScrollTarget } from "@/shared/components/AlignedScrollView";

const row = 44;
const hours = Array.from({ length: 12 }, (_, index) => index + 1);
const minutes = Array.from({ length: 60 }, (_, index) => index);

function Wheel({ label, values, selected, onChange }: {
  label: string; values: number[]; selected: number; onChange: (value: number) => void;
}) {
  const theme = useAppTheme();
  const offset = useRef({ x: 0, y: values.indexOf(selected) * row });
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const select = (offset: number) => {
    const index = Math.min(values.length - 1, Math.max(0, Math.round(offset / row)));
    onChange(values[index]);
  };
  return <View style={{ flex: 1 }}>
    <Text style={{ color: theme.textMuted, textAlign: "center", marginBottom: 6 }}>{label}</Text>
    <View style={{ height: row * 3 }}>
      <View pointerEvents="none" style={[styles.selection, { backgroundColor: theme.brandTint }]} />
      <ScrollView ref={scroll} accessible accessibilityLabel={label} accessibilityRole="adjustable"
        accessibilityValue={{ text: String(selected).padStart(2, "0") }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const index = values.indexOf(selected) + (nativeEvent.actionName === "increment" ? 1 : -1);
          if (index < 0 || index >= values.length) return;
          scroll.current?.scrollTo({ y: index * row, animated: true });
        }} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingVertical: row }} contentOffset={offset.current}
        snapToInterval={row} decelerationRate="fast" scrollEventThrottle={16}
        onScroll={(event) => select(event.nativeEvent.contentOffset.y)}>
        {values.map((number) => <View key={number} style={styles.row}>
          <Text style={{ color: number === selected ? theme.brandText : theme.textMuted, fontSize: 24, fontVariant: ["tabular-nums"] }}>
            {String(number).padStart(2, "0")}
          </Text>
        </View>)}
      </ScrollView>
    </View>
  </View>;
}

export function TimeField({ label, value, onChange, errorKey }: {
  label: string; value: string; onChange: (value: string) => void; errorKey?: string;
}) {
  const theme = useAppTheme();
  const target = useFormScrollTarget();
  const error = useFieldError(errorKey);
  const { onFieldFinished } = useFormValidation();
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(12);
  const [minute, setMinute] = useState(0);
  const [pm, setPm] = useState(false);
  const finish = (next: string) => {
    onChange(next);
    setOpen(false);
    onFieldFinished();
  };
  const time = () => String(hour % 12 + (pm ? 12 : 0)).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  return <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 6, marginVertical: 7 }}>
    <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Selecionar horário: ${label}`} onPress={() => {
      target.align();
      const [h, m] = value.split(":").map(Number);
      const validHour = Number.isInteger(h) && h >= 0 && h < 24 ? h : 0;
      setHour(validHour % 12 || 12);
      setPm(validHour >= 12);
      setMinute(Number.isInteger(m) && m >= 0 && m < 60 ? m : 0);
      setOpen(true);
    }} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, backgroundColor: theme.input, borderWidth: 1, borderColor: error ? theme.danger : theme.border, borderRadius: 12, paddingHorizontal: 12 }}>
      <Text style={{ color: value ? theme.text : theme.textMuted, fontSize: 17 }}>{value || "HH:MM"}</Text>
      <Text style={{ color: theme.text }}>◷</Text>
    </Pressable>
    <ErrorText fieldKey={errorKey} />
    {open && <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={{ width: "100%", maxWidth: 420, backgroundColor: theme.surface, padding: 16, borderRadius: 16, gap: 12 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700" }}>{label}</Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Wheel label="Hora" values={hours} selected={hour} onChange={setHour} />
            <Wheel label="Minuto" values={minutes} selected={minute} onChange={setMinute} />
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <AppButton style={{ flex: 1 }} variant={pm ? "secondary" : "primary"} onPress={() => setPm(false)}>AM</AppButton>
            <AppButton style={{ flex: 1 }} variant={pm ? "primary" : "secondary"} onPress={() => setPm(true)}>PM</AppButton>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <AppButton style={{ flex: 1 }} variant="secondary" onPress={() => finish("")}>Limpar</AppButton>
            <AppButton style={{ flex: 1 }} onPress={() => finish(time())}>Fechar</AppButton>
          </View>
        </View>
      </View>
    </Modal>}
  </View>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 18, backgroundColor: "#0008" },
  selection: { position: "absolute", top: row, height: row, width: "100%", borderRadius: 8 },
  row: { height: row, alignItems: "center", justifyContent: "center" },
});

import { useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";
import { ErrorText, useFieldError, useFormValidation } from "./FormValidation";
import { useFormScrollTarget } from "@/shared/components/AlignedScrollView";

export function TimeField({ label, value, onChange, errorKey }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  errorKey?: string;
}) {
  const theme = useAppTheme();
  const target = useFormScrollTarget();
  const error = useFieldError(errorKey);
  const { onFieldFinished } = useFormValidation();
  const [open, setOpen] = useState(false);
  const minuteRef = useRef<TextInputInstance>(null);
  const [hour = "", minute = ""] = value.split(":");
  const setTime = (nextHour: string, nextMinute: string) => onChange(`${nextHour}:${nextMinute}`);
  const pick = (part: "hour" | "minute", next: string) => {
    setTime(part === "hour" ? next : hour, part === "minute" ? next : minute);
    if (part === "minute") {
      setOpen(false);
      setTimeout(onFieldFinished, 0);
    }
  };
  return <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 6, marginVertical: 7 }}>
    <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
    <Pressable accessibilityLabel={`Selecionar horário: ${label}`} onPress={() => { target.align(); setOpen(true); }} style={{ flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: theme.input, borderWidth: 1, borderColor: error ? theme.danger : theme.border, borderRadius: 12, paddingHorizontal: 12 }}>
      <TextInput accessibilityLabel={`${label}: hora`} value={hour} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder="HH" placeholderTextColor={theme.textMuted} onPressIn={target.align} onPointerDown={target.align} onFocus={() => { target.align(); setOpen(true); }} onBlur={onFieldFinished} onChangeText={(text) => { const next = text.replace(/\D/g, ""); setTime(next, minute); if (next.length === 2) minuteRef.current?.focus(); }} style={{ color: theme.text, fontSize: 17, minHeight: 48, width: 40, textAlign: "center" }} />
      <Text style={{ color: theme.text }}>:</Text>
      <TextInput ref={minuteRef} accessibilityLabel={`${label}: minuto`} value={minute} keyboardType="number-pad" selectTextOnFocus maxLength={2} placeholder="MM" placeholderTextColor={theme.textMuted} onPressIn={target.align} onPointerDown={target.align} onFocus={() => { target.align(); setOpen(true); }} onBlur={onFieldFinished} onChangeText={(text) => setTime(hour, text.replace(/\D/g, ""))} style={{ color: theme.text, fontSize: 17, minHeight: 48, width: 40, textAlign: "center" }} />
      <Text style={{ color: theme.text, marginLeft: "auto" }}>◷</Text>
    </Pressable>
    <ErrorText fieldKey={errorKey} />
    {open && <View style={{ gap: 8, backgroundColor: theme.surfaceAlt, borderRadius: 8, padding: 10 }}>
      <Text style={{ color: theme.text, fontWeight: "700" }}>Hora</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        {Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0")).map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => pick("hour", option)} style={{ borderRadius: 5, padding: 8, minWidth: 43, alignItems: "center", backgroundColor: hour === option ? theme.primary : theme.surface }}><Text style={{ color: hour === option ? theme.primaryText : theme.text }}>{option}</Text></Pressable>)}
      </View>
      <Text style={{ color: theme.text, fontWeight: "700" }}>Minuto (ou digite acima)</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        {Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")).map((option) => <Pressable key={option} accessibilityRole="button" onPress={() => pick("minute", option)} style={{ borderRadius: 5, padding: 8, minWidth: 43, alignItems: "center", backgroundColor: minute === option ? theme.primary : theme.surface }}><Text style={{ color: minute === option ? theme.primaryText : theme.text }}>{option}</Text></Pressable>)}
      </View>
      <Pressable accessibilityRole="button" onPress={() => { setOpen(false); onFieldFinished(); }} style={{ padding: 8, alignItems: "center" }}><Text style={{ color: theme.text }}>Fechar seletor</Text></Pressable>
    </View>}
  </View>;
}

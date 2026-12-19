import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";
import { dateISO, dateParts, type DateParts } from "@/contracts/shared/date-parts";
import { ErrorText, useFieldError, useFormValidation } from "./FormValidation";
import { useFormScrollTarget } from "@/shared/components/AlignedScrollView";

// Inline calendar keeps the numeric keyboard and the selected date segment usable.
export function DateField({
  label,
  value,
  onChange,
  displayFormat = "iso",
  errorKey,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  displayFormat?: "iso" | "br";
  errorKey?: string;
}) {
  const theme = useAppTheme();
  const target = useFormScrollTarget();
  const error = useFieldError(errorKey);
  const { onFieldFinished } = useFormValidation();
  const [parts, setParts] = useState<DateParts>(() => dateParts(value));
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(
    () =>
      new Date(
        (dateISO(dateParts(value)) || new Date().toISOString().slice(0, 10)) +
          "T12:00:00",
      ),
  );
  const inputs = useRef<(TextInputInstance | null)[]>([]),
    echo = useRef(value);
  useEffect(() => {
    if (value !== echo.current) {
      setParts(dateParts(value));
      echo.current = value;
    }
  }, [value]);
  const commit = (next: DateParts) => {
    setParts(next);
    const iso = dateISO(next);
    const result =
      displayFormat === "br" && iso ? iso.split("-").reverse().join("/") : iso;
    echo.current = result;
    onChange(result);
    if (iso) setMonth(new Date(iso + "T12:00:00"));
  };
  const choose = (day: number) => {
    commit([
      String(day).padStart(2, "0"),
      String(month.getMonth() + 1).padStart(2, "0"),
      String(month.getFullYear()),
    ]);
    setOpen(false);
    inputs.current.forEach((i) => i?.blur());
    setTimeout(onFieldFinished, 0);
  };
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const count = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const selected = dateISO(parts);
  return (
    <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 8, marginVertical: 8 }}>
      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
      <Pressable
        accessibilityLabel={`Abrir calendário: ${label}`}
        onPress={() => { target.align(); setOpen(true); }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderWidth: 1,
          borderColor: error ? theme.danger : theme.border,
          borderRadius: 12,
          padding: 6,
          backgroundColor: theme.input,
        }}
      >
        {(["dia", "mês", "ano"] as const).map((segment, index) => (
          <View
            key={segment}
            style={{ flexDirection: "row", alignItems: "center" }}
          >
            {index > 0 && <Text style={{ color: theme.text }}>/</Text>}
            <TextInput
              ref={(input) => {
                inputs.current[index] = input;
              }}
              accessibilityLabel={`${label}: ${segment}`}
              keyboardType="number-pad"
              selectTextOnFocus
              maxLength={index === 2 ? 4 : 2}
              placeholder={["DD", "MM", "AAAA"][index]}
              placeholderTextColor={theme.textMuted}
              value={parts[index]}
              onPressIn={target.align}
              onPointerDown={target.align}
              onFocus={() => { target.align(); setOpen(true); }}
              onBlur={onFieldFinished}
              onChangeText={(text) => {
                const next = [...parts] as DateParts;
                next[index] = text.replace(/\D/g, "");
                commit(next);
                if (index < 2 && next[index].length === 2)
                  inputs.current[index + 1]?.focus();
              }}
              style={{
                color: theme.text,
                textAlign: "center",
                width: index === 2 ? 74 : 48,
                minHeight: 44,
                fontSize: 17,
              }}
            />
          </View>
        ))}
        <Text style={{ color: theme.text, marginLeft: "auto", padding: 8 }}>
          ▦
        </Text>
      </Pressable>
      {parts.some(Boolean) && !selected && (
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>
          Complete uma data válida (dia/mês/ano).
        </Text>
      )}
      <ErrorText fieldKey={errorKey} />
      {open && (
        <View
          accessibilityLabel={`Calendário: ${label}`}
          style={{
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border,
            padding: 8,
            borderRadius: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Pressable
              accessibilityLabel="Mês anterior"
              onPress={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
              style={{ padding: 12 }}
            >
              <Text style={{ color: theme.text }}>‹</Text>
            </Pressable>
            <Text style={{ color: theme.text }}>
              {month.toLocaleDateString("pt-BR", {
                month: "long",
                year: "numeric",
              })}
            </Text>
            <Pressable
              accessibilityLabel="Próximo mês"
              onPress={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
              style={{ padding: 12 }}
            >
              <Text style={{ color: theme.text }}>›</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
              <Text
                key={`header-${i}`}
                style={{
                  width: "14.28%",
                  textAlign: "center",
                  color: theme.textMuted,
                  paddingVertical: 8,
                }}
              >
                {d}
              </Text>
            ))}
            {Array.from({ length: offset + count }, (_, i) =>
              i < offset ? (
                <View key={i} style={{ width: "14.28%" }} />
              ) : (
                <Pressable
                  key={i}
                  accessibilityLabel={`${i - offset + 1}/${month.getMonth() + 1}/${month.getFullYear()}`}
                  onPress={() => choose(i - offset + 1)}
                  style={{
                    width: "14.28%",
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 5,
                    backgroundColor:
                      selected ===
                      dateISO([
                        String(i - offset + 1),
                        String(month.getMonth() + 1),
                        String(month.getFullYear()),
                      ])
                        ? theme.primary
                        : "transparent",
                  }}
                >
                  <Text style={{ color: theme.text }}>{i - offset + 1}</Text>
                </Pressable>
              ),
            )}
          </View>
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <Pressable
              onPress={() => {
                const now = new Date();
                commit([
                  String(now.getDate()),
                  String(now.getMonth() + 1),
                  String(now.getFullYear()),
                ]);
                setOpen(false);
              }}
              style={{ padding: 12 }}
            >
              <Text style={{ color: theme.text }}>Hoje</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                commit(["", "", ""]);
                setOpen(false);
              }}
              style={{ padding: 12 }}
            >
              <Text style={{ color: theme.text }}>Limpar</Text>
            </Pressable>
            <Pressable onPress={() => setOpen(false)} style={{ padding: 12 }}>
              <Text style={{ color: theme.text }}>Fechar</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

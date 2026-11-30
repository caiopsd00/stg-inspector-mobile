import { formatInput, formatForLabel } from "./input-format";
import { signatureDateTime } from "@/contracts/domain";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from "react";
import { alert } from "@/shared/components/app-dialog";
import { AppDialogHost } from "@/shared/components/AppDialogHost";
import {
  Text,
  TextInput,
  View,
  Image,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import SignatureCanvas, {
  type SignatureViewRef,
} from "react-native-signature-canvas";
import * as FileSystem from "expo-file-system/legacy";
import { useAppTheme } from "@/shared/theme/theme";
import { AppButton } from "@/shared/components/AppButton";
import { pickAndPersistInspectionImagesAsync } from "@/features/inspections/services/imageService";
import { PhotoViewer } from "@/shared/components/PhotoViewer";
import { saveSignatureImageAsync } from "@/features/inspections/storage/inspectionStorage";
import type { Media } from "@/contracts/domain";
import * as ScreenOrientation from "expo-screen-orientation";
import { ErrorText, useFieldError, useFormValidation } from "./FormValidation";
import { Icon } from "./home/controls";
import { ScrollAlignmentBoundary, useFormScrollTarget } from "@/shared/components/AlignedScrollView";
export function Title({ children }: PropsWithChildren) {
  const t = useAppTheme();
  return (
    <Text
      style={{
        color: t.text,
        fontSize: 18,
        fontWeight: "800",
        marginTop: 10,
        marginBottom: 4,
      }}
    >
      {children}
    </Text>
  );
}
export function Field({
  label,
  value,
  onChange,
  multiline = false,
  secure = false,
  numeric = false,
  digitsOnly = false,
  onBlur,
  readOnly = false,
  errorKey,
  rightAccessory,
  preserveCase = false,
}: {
  label: string;
  value: string | number | null | undefined;
  onChange: (v: string) => void;
  multiline?: boolean;
  secure?: boolean;
  numeric?: boolean;
  digitsOnly?: boolean;
  onBlur?: () => void;
  readOnly?: boolean;
  errorKey?: string;
  rightAccessory?: ReactNode;
  preserveCase?: boolean;
}) {
  const t = useAppTheme();
  const error = useFieldError(errorKey);
  const [focused, setFocused] = useState(false);
  const format = formatForLabel(label);
  const target = useFormScrollTarget();
  const { onFieldFinished } = useFormValidation();
  return (
    <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 8, marginVertical: 5 }}>
      <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "stretch", gap: 8 }}>
      <TextInput
        accessibilityLabel={label}
        value={format ? formatInput(String(value ?? ""), format) : String(value ?? "")}
        onChangeText={(value) => onChange(format ? formatInput(value, format) : preserveCase || numeric || secure || /e-mail|buscar/i.test(label) ? value : value.toUpperCase())}
        onPressIn={target.align}
        onPointerDown={target.align}
        onFocus={() => { setFocused(true); target.align(); }}
        onBlur={() => { setFocused(false); target.release(); onBlur?.(); onFieldFinished(); }}
        editable={!readOnly}
        selectTextOnFocus={!readOnly}
        multiline={multiline}
        secureTextEntry={secure}
        autoCapitalize="none"
        keyboardType={digitsOnly || /\bCPF\b/.test(label) ? "number-pad" : numeric ? "decimal-pad" : "default"}
        style={{
          flex: 1,
          minWidth: 0,
          backgroundColor: readOnly ? t.surfaceAlt : t.input,
          borderColor: error ? t.danger : focused ? t.brandText : t.border,
          borderWidth: 1,
          borderRadius: 12,
          color: readOnly ? t.textMuted : t.text,
          padding: 14,
          fontSize: 15,
          textAlignVertical: multiline ? "top" : "center",
          minHeight: multiline ? 112 : 52,
        }}
      />
      {rightAccessory}
      </View>
      <ErrorText fieldKey={errorKey} />
    </View>
  );
}
export function Choice({
  label,
  value,
  options,
  onChange,
  errorKey,
  inline = false,
  searchable = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  errorKey?: string;
  inline?: boolean;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("");
  const t = useAppTheme();
  const { onFieldFinished } = useFormValidation();
  const error = useFieldError(errorKey);
  const target = useFormScrollTarget();
  const normalizeOption = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");
  const normalizedQuery = normalizeOption(query);
  const visibleOptions = options.filter((option) => !searchable || normalizeOption(option.label).includes(normalizedQuery));
  const closeOptions = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  const { registerDisclosure } = target;
  useEffect(() => {
    if (open && !inline) return registerDisclosure(closeOptions);
  }, [open, inline, closeOptions, registerDisclosure]);
  const toggleOptions = () => {
    if (open) {
      closeOptions();
    } else {
      target.align();
      setOpen(true);
    }
  };
  if (inline) return <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 8, marginVertical: 7 }}>
    <Text style={{ color: t.text, fontWeight: "700" }}>{label}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((option) => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected: value === option.value }} onPress={() => { target.align(); onChange(option.value); setTimeout(onFieldFinished, 0); }} style={{ flex: 1, minWidth: 72, minHeight: 52, padding: 12, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: value === option.value ? t.brandText : error ? t.danger : t.border, backgroundColor: value === option.value ? t.brandTint : t.input, borderRadius: 12 }}>
        <Text style={{ color: value === option.value ? t.brandText : t.text, fontWeight: "800", fontSize: 13, textAlign: "center" }}>{option.label}</Text>
      </Pressable>)}
    </View>
    <ErrorText fieldKey={errorKey} />
  </View>;
  return (
    <View ref={target.ref} collapsable={false} testID={`scroll-field-${label}`} style={{ gap: 6, marginVertical: 7 }}>
      <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={searchable ? "Mostra uma lista pesquisável abaixo do campo" : "Mostra as opções abaixo do campo"}
        accessibilityState={{ expanded: open }}
        onPress={toggleOptions}
        style={({ pressed }) => ({ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 52, borderWidth: 1, borderColor: error ? t.danger : open ? t.brandText : t.border, backgroundColor: t.input, borderRadius: 12, padding: 14, opacity: pressed ? 0.7 : 1 })}
      >
        <Text style={{ flex: 1, color: value ? t.text : t.textMuted, fontSize: 14 }}>{options.find((v) => v.value === value)?.label || (searchable ? "Selecione ou pesquise" : "Selecione")}</Text>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} color={open ? t.brandText : t.textMuted} />
      </Pressable>
      {open && (
        <View testID={`choice-menu-${label}`} style={{ borderRadius: 14, padding: 8, backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, gap: 6 }}>
          {searchable && (
            <TextInput
              accessibilityLabel={`Buscar ${label}`}
              autoCorrect={false}
              value={query}
              onChangeText={setQuery}
              onFocus={target.align}
              placeholder="Selecione ou pesquise"
              placeholderTextColor={t.textMuted}
              style={{ minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.input, color: t.text, paddingHorizontal: 12, fontSize: 15 }}
            />
          )}
          <ScrollView style={{ maxHeight: 224 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {visibleOptions.map((option, index) => (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: value === option.value }}
                onPress={() => {
                  closeOptions();
                  onChange(option.value);
                  setTimeout(onFieldFinished, 0);
                }}
                style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", paddingHorizontal: 12, backgroundColor: value === option.value ? t.brandTint : "transparent", borderBottomWidth: index < visibleOptions.length - 1 ? 1 : 0, borderColor: t.border, opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ color: value === option.value ? t.brandText : t.text, fontWeight: value === option.value ? "800" : "500" }}>{option.label}</Text>
              </Pressable>
            ))}
            {!visibleOptions.length && <Text style={{ color: t.textMuted, textAlign: "center", paddingVertical: 20 }}>Nenhuma opção encontrada.</Text>}
          </ScrollView>
        </View>
      )}
      <ErrorText fieldKey={errorKey} />
    </View>
  );
}
export function ApplicableField({
  label,
  value = "",
  onChange,
  numeric = false,
  errorKey,
}: {
  label: string;
  value?: string;
  onChange: (v: string) => void;
  numeric?: boolean;
  errorKey?: string;
}) {
  const previous = useRef("");
  const theme = useAppTheme();
  const { onFieldFinished } = useFormValidation();
  const toggleApplicable = () => {
    if (value === "N/A") onChange(previous.current);
    else { previous.current = value; onChange("N/A"); }
    setTimeout(onFieldFinished, 0);
  };
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={label}
        value={value}
        onChange={onChange}
        numeric={numeric && value !== "N/A"}
        readOnly={value === "N/A"}
        errorKey={errorKey}
        rightAccessory={<Pressable accessibilityRole="button" accessibilityLabel={`N/A — ${label}`} accessibilityHint={value === "N/A" ? "Toque para informar um valor" : "Toque para marcar como não aplicável"} accessibilityState={{ selected: value === "N/A" }} onPress={toggleApplicable} style={({ pressed }) => ({ width: 52, minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: value === "N/A" ? theme.brandText : theme.border, backgroundColor: value === "N/A" ? theme.brandTint : theme.surfaceAlt, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}><Text style={{ color: value === "N/A" ? theme.brandText : theme.text, fontWeight: "900", fontSize: 13 }}>N/A</Text></Pressable>}
      />
    </View>
  );
}
export function Photos({
  recordId,
  items,
  onChange,
}: {
  recordId: string;
  items: Media[];
  onChange: (v: Media[]) => void;
}) {
  const latest = useRef({ items, onChange });
  latest.current = { items, onChange };
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <View style={{ gap: 12 }}>
      {items.map((p, i) => (
        <View key={p.id || p.uri}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Abrir foto ${i + 1}`} onPress={() => setSelected(i)}>
            <Image
              source={{ uri: p.uri }}
              style={{ width: "100%", height: 180 }}
              resizeMode="contain"
            />
          </Pressable>
          <AppButton
            variant="ghost"
            onPress={() => onChange(items.filter((_, j) => i !== j))}
          >
            Remover foto {i + 1}
          </AppButton>
        </View>
      ))}
      {selected !== null && selected < items.length && <PhotoViewer photos={items} start={selected} title="Fotos do serviço" onClose={() => setSelected(null)} />}
      <AppButton
        variant="secondary"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            const images = await pickAndPersistInspectionImagesAsync(
              recordId,
              "service",
            );
            if (images.length) latest.current.onChange([...latest.current.items, ...images]);
          } catch (e) {
            alert("Foto", (e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Adicionar fotos
      </AppButton>
    </View>
  );
}
export function Signature({
  recordId,
  label,
  value,
  onChange,
  errorKey,
  defaultName,
}: {
  recordId: string;
  label: string;
  value?: Media;
  onChange: (v: Media | undefined) => void;
  errorKey?: string;
  defaultName?: string;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [loadingExisting, setLoadingExisting] = useState(false),
    [existingDataUrl, setExistingDataUrl] = useState<string | undefined>(),
    ref = useRef<SignatureViewRef>(null);
  const saveRequested = useRef(false);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const theme = useAppTheme();
  const latestChange = useRef(onChange);
  latestChange.current = onChange;
  useEffect(() => {
    if (!open) return;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);
    let cancelled = false;
    setExistingDataUrl(undefined);
    if (value?.uri) {
      setLoadingExisting(true);
      FileSystem.readAsStringAsync(value.uri, {
        encoding: FileSystem.EncodingType.Base64,
      })
        .then((base64) => {
          if (!cancelled) setExistingDataUrl(`data:image/png;base64,${base64}`);
        })
        .catch(() => {
          if (!cancelled)
            alert(
              "Assinatura",
              "Não foi possível carregar a assinatura atual. Você ainda pode desenhar uma nova.",
            );
        })
        .finally(() => {
          if (!cancelled) setLoadingExisting(false);
        });
    } else {
      setLoadingExisting(false);
    }
    return () => {
      cancelled = true;
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT).catch(() => undefined);
    };
  }, [open, value?.uri]);
  const [signerName, setSignerName] = useState("");
  const openSignature = () => {
    setSignerName((value?.signerName || defaultName || "").toUpperCase());
    setOpen(true);
  };
  const signerRole = label === "Assinatura do cliente" ? "Representante do cliente" :
    label === "Assinatura do auxiliar" ? "Auxiliar" : "Técnico";
  async function save(data: string) {
    if (!saveRequested.current) return;
    saveRequested.current = false;
    setBusy(true);
    try {
      const uri = await saveSignatureImageAsync(data, recordId);
      latestChange.current({ uri, name: label + ".png", signerName: signerName.trim(), createdAt: new Date().toISOString() });
      setOpen(false);
    } catch (e) {
      alert("Assinatura", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Title>{label}</Title>
      {value?.uri ? <>
        <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${label.toLowerCase()}`} onPress={openSignature}><Image
          source={{ uri: value.uri }}
          style={{ height: 90, backgroundColor: "white" }}
          resizeMode="contain"
        /></Pressable>
        <Text style={{ color: theme.textMuted }}>{value.signerName || defaultName || "Nome não registrado"} · {signerRole}{value.createdAt ? " · " + signatureDateTime(value.createdAt) : ""}</Text>
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          <AppButton variant="secondary" onPress={openSignature}>Assinar</AppButton>
          <AppButton
            variant="secondary"
            onPress={() => latestChange.current(undefined)}
          >
            Limpar
          </AppButton>
        </View>
      </> : <SignatureTile label={label} onPress={openSignature} />}
      <ErrorText fieldKey={errorKey} />
      <ScrollAlignmentBoundary><Modal
        visible={open}
        animationType="slide"
        onRequestClose={() => {
          if (!busy) setOpen(false);
        }}
      >
        <View
          style={{
            flex: 1,
            paddingTop: 35,
            paddingHorizontal: 14,
            paddingBottom: 20,
            backgroundColor: theme.background,
            gap: 8,
          }}
        >
          <Field label="Nome de quem assinou" value={signerName} onChange={setSignerName} />
          <View style={{ flex: 1, minHeight: landscape ? 96 : 240, borderRadius: 10, overflow: "hidden", backgroundColor: "white" }}>
          <SignatureCanvas
            ref={ref}
            onOK={save}
            onEmpty={() => {
              if (!saveRequested.current) return;
              saveRequested.current = false;
              alert(label, "Desenhe a assinatura antes de salvar.");
            }}
            backgroundColor="white"
            penColor="#111"
            dataURL={existingDataUrl}
            webStyle=".m-signature-pad--footer {display:none}"
          />
          </View>
          <View style={{ flexDirection: landscape ? "row" : "column", gap: 8 }}>
          <AppButton
            disabled={busy || loadingExisting}
            onPress={() => {
              if (!signerName.trim()) { alert(label, "Informe o nome de quem assinou."); return; }
              saveRequested.current = true;
              ref.current?.readSignature();
            }}
            style={landscape ? { flex: 1 } : undefined}
          >{busy ? "Salvando…" : loadingExisting ? "Carregando assinatura…" : "Salvar"}</AppButton>
          <AppButton
            disabled={busy}
            variant="secondary"
            onPress={() => ref.current?.clearSignature()}
            style={landscape ? { flex: 1 } : undefined}
          >
            Limpar
          </AppButton>
          <AppButton
            disabled={busy}
            variant="secondary"
            onPress={() => {
              saveRequested.current = false;
              setOpen(false);
            }}
            style={landscape ? { flex: 1 } : undefined}
          >
            Cancelar
          </AppButton>
          </View>
        </View>
        {open && <AppDialogHost scoped />}
      </Modal></ScrollAlignmentBoundary>
    </View>
  );
}

export function SignatureTile({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Capturar ${label.toLowerCase()}`} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 84, backgroundColor: pressed ? '#f0f2ed' : '#fff', borderWidth: 1, borderColor: '#d9ded6', borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 5, padding: 12 })}>
    <Icon name="create-outline" color="#485316" size={23} />
    <Text style={{ color: '#262a20', fontWeight: '700' }}>Toque para assinar</Text>
  </Pressable>;
}

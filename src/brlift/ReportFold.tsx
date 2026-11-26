import { useLayoutEffect, type ReactNode } from "react";
import { Keyboard, Pressable, Text, View } from "react-native";
import { Icon } from "./home/controls";
import { useAppTheme } from "@/shared/theme/theme";
import { AccordionParent, isAccordionPathOpen, toggleAccordionPath, useMobileAccordion, useMobileAccordionPath } from "./MobileAccordion";
import { useFormScrollAlignment, useFormScrollTarget } from "@/shared/components/AlignedScrollView";

export function ReportFold({ id, title, open: controlledOpen = false, onToggle, status, errors = 0, children, nested = false, hint }: {
  id?: string;
  title: string;
  open?: boolean;
  onToggle?: () => void;
  status?: "empty" | "pending" | "complete";
  errors?: number;
  children: ReactNode;
  nested?: boolean;
  hint?: string;
}) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion();
  const parent = useMobileAccordionPath();
  const path = [...parent, id ?? title];
  const open = accordion ? isAccordionPathOpen(accordion.active, path) : controlledOpen;
  const alignment = useFormScrollAlignment();
  const target = useFormScrollTarget(path.length);
  const alignOpening = target.align;
  const toggle = () => { alignment?.cancel(true); Keyboard.dismiss(); if (accordion) accordion.reveal(toggleAccordionPath(accordion.active, path)); else onToggle?.(); };
  useLayoutEffect(() => { if (open) alignOpening(); }, [open, alignOpening]);
  const badge = errors ? `${errors} erro${errors === 1 ? "" : "s"}` : status === "complete" ? "Completo" : status === "pending" ? "Pendente" : "";
  const letter = !nested ? title.match(/^([A-F])\.\s*/)?.[1] : undefined;
  const label = letter ? title.replace(/^[A-F]\.\s*/, "") : title;
  return <View ref={target.ref} collapsable={false} testID={`scroll-section-${id ?? title}`} style={{ borderWidth: 1, borderColor: errors ? theme.danger : open && !nested ? theme.brandText : theme.border, backgroundColor: nested ? theme.input : theme.surface, borderRadius: nested ? 14 : 18, overflow: "hidden" }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} aria-expanded={open} onPress={toggle} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: nested ? 58 : 76, padding: nested ? 12 : 16, opacity: pressed ? 0.7 : 1 })}>
      {!!letter && <View style={{ width: 36, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: open ? theme.primary : theme.brandTint }}><Text style={{ fontSize: 17, fontWeight: "900", color: open ? theme.primaryText : theme.brandText }}>{letter}</Text></View>}
      <View style={{ flex: 1, gap: 5 }}><Text style={{ color: theme.text, fontWeight: "800", fontSize: nested ? 13 : 15 }}>{label}</Text>{!!badge && <Text style={{ color: errors ? theme.danger : status === "complete" ? theme.success : theme.textMuted, fontSize: 11, fontWeight: "600" }}>{badge}</Text>}</View>
      <Icon name={open ? "chevron-up" : "chevron-down"} size={17} color={open ? theme.brandText : theme.textMuted} />
    </Pressable>
    <View style={{ gap: 14, padding: nested ? 12 : 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border, display: open ? "flex" : "none" }}>
      {errors > 0 && <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 12 }}>Revise os campos destacados desta seção.</Text>}
      {!errors && hint && <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>{hint}</Text>}
      <AccordionParent.Provider value={path}>{children}</AccordionParent.Provider>
    </View>
  </View>;
}

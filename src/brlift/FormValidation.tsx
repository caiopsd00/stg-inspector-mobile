import { createContext, useContext, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";
import type { FormIssue } from "./reportValidation";

const Context = createContext<{ issues: FormIssue[]; onFieldFinished: () => void }>({
  issues: [],
  onFieldFinished: () => undefined,
});

export function FormValidation({ issues, onFieldFinished, children }: {
  issues: FormIssue[];
  onFieldFinished: () => void;
  children: ReactNode;
}) {
  return <Context.Provider value={{ issues, onFieldFinished }}>{children}</Context.Provider>;
}

export const useFormValidation = () => useContext(Context);
export function useFieldError(key?: string) {
  const { issues } = useFormValidation();
  return key ? issues.find((issue) => issue.key === key)?.message : undefined;
}
export function ErrorText({ fieldKey, message }: { fieldKey?: string; message?: string }) {
  const theme = useAppTheme();
  const fieldError = useFieldError(fieldKey);
  const value = message || fieldError;
  return value ? (
    <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 13, fontWeight: "700", marginTop: 4 }}>
      {value}
    </Text>
  ) : null;
}
export function ErrorGroup({ children }: { children: ReactNode }) {
  return <View style={{ gap: 3 }}>{children}</View>;
}

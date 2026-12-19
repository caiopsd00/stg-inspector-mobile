import "react-native-gesture-handler";

import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "expo-router/react-navigation";
import { Stack, router, usePathname } from "expo-router";
import { useOperations } from "@/brlift/state";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import * as ScreenOrientation from "expo-screen-orientation";
import { useEffect, useMemo, useRef } from "react";
import { AppState, View } from "react-native";

import { AppColorSchemeContext, appThemes, useAppColorScheme } from "@/shared/theme/theme";
import { Brand } from "@/shared/components/Brand";
import { AppDialogHost } from "@/shared/components/AppDialogHost";
import { MobileUpdateGate } from "@/brlift/MobileUpdateGate";
import { enableRecordSync, requestPendingSync } from "@/brlift/recordSync";
import { saveRecordWhenLeaving, type SessionLocation } from "@/brlift/recordExitSave";
import { flushWrites } from "@/shared/storage/batched-writes";
import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";

enableRecordSync();

export default function RootLayout() {
  const user = useOperations((s) => s.user),
    hydrated = useOperations((s) => s.hydrated),
    databaseId = useOperations((s) => s.databaseId),
    pathname = usePathname();
  const userId = user?.id;
  const inspectionsHydrated = useInspectionStore((state) => state.hasHydrated);
  const syncReady = !!(hydrated && inspectionsHydrated && userId && databaseId);
  const lastRoute = useRef<SessionLocation>({ pathname, userId, databaseId });
  useEffect(() => {
    const previous = lastRoute.current;
    lastRoute.current = { pathname, userId, databaseId };
    if (previous.pathname !== pathname)
      void saveRecordWhenLeaving(previous, pathname).catch(() => undefined);
  }, [pathname, userId, databaseId]);
  useEffect(() => {
    if (syncReady) requestPendingSync();
  }, [pathname, syncReady, userId, databaseId]);
  useEffect(() => {
    // Timers stop in the background and the system may close the app there.
    const subscription = AppState.addEventListener("change", (status) => {
      if (status !== "active") void flushWrites().catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!syncReady) return;
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") requestPendingSync();
    });
    return () => subscription.remove();
  }, [syncReady]);
  useEffect(() => {
    if (hydrated && !user && pathname !== "/") router.replace("/");
  }, [hydrated, user, pathname]);
  const scheme = useAppColorScheme();
  const theme = appThemes[scheme === "dark" ? "dark" : "light"];

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background).catch(() => undefined);
  }, [theme.background]);

  useEffect(() => {
    ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT,
    ).catch(() => undefined);
  }, []);

  const navigationTheme = useMemo(() => {
    const baseTheme = scheme === "dark" ? DarkTheme : DefaultTheme;

    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        background: theme.background,
        border: theme.border,
        card: theme.surface,
        notification: theme.accent,
        primary: theme.primary,
        text: theme.text,
      },
    };
  }, [scheme, theme]);

  return (
    <AppColorSchemeContext.Provider value={scheme === "dark" ? "dark" : "light"}>
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          animation: "none",
          animationTypeForReplace: "pop",
          contentStyle: { backgroundColor: theme.background },
          gestureEnabled: true,
          headerBackTitle: "Voltar",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.text,
          headerTitleStyle: { fontSize: 20, fontWeight: "800" },
          headerRight: () => <View style={{ paddingRight: 16 }}><Brand compact /></View>,
        }}
      >
        <Stack.Screen name="index" options={{ title: "BR LIFT", headerShown: false }} />
        <Stack.Screen name="cadastros" options={{ title: "Cadastros" }} />
        <Stack.Screen
          name="reports/[id]"
          options={{ title: "Relatório técnico" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/details/index"
          options={{ title: "Inspeção técnica" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/sections/index"
          options={{ title: "Inspeção técnica" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/sections/[sectionId]/index"
          options={{ title: "Itens" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/sections/[sectionId]/items/[itemId]"
          options={{ title: "Item" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/signature/index"
          options={{ title: "Assinatura" }}
        />
        <Stack.Screen
          name="inspections/[inspectionId]/finish/index"
          options={{ title: "Finalizar" }}
        />
      </Stack>
      <AppDialogHost />
      <MobileUpdateGate />
    </ThemeProvider>
    </AppColorSchemeContext.Provider>
  );
}

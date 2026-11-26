import { createContext, useContext, useEffect, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';

export const appThemes = {
  light: {
    background: '#f3f5f2',
    surface: '#ffffff',
    surfaceAlt: '#e8ece5',
    text: '#17181a',
    textMuted: '#5c5e62',
    border: '#d9ded6',
    primary: '#cae211',
    primaryText: '#11120d',
    brandText: '#566308',
    brandTint: '#f2f6d4',
    accent: '#303135',
    success: '#16803c',
    warning: '#946214',
    danger: '#b42318',
    input: '#ffffff',
  },
  dark: {
    background: '#151719',
    surface: '#202327',
    surfaceAlt: '#2b3036',
    text: '#f2f2f3',
    textMuted: '#aeb6bf',
    border: '#363d44',
    primary: '#cae211',
    primaryText: '#11120d',
    brandText: '#cae211',
    brandTint: '#30371b',
    accent: '#f0f0f1',
    success: '#4ade80',
    warning: '#fbbf24',
    danger: '#fb7185',
    input: '#181b1e',
  },
} as const;

export type AppTheme = (typeof appThemes)['light'];
export const AppColorSchemeContext = createContext<'light' | 'dark' | null>(null);

export function useAppColorScheme() {
  const inherited = useContext(AppColorSchemeContext);
  const scheme = useColorScheme();
  // Expo's static HTML is rendered without the device's color preference.
  // Match that first render, then apply the actual scheme to every surface.
  // Native apps have no HTML hydration and keep their normal first render.
  const [mounted, setMounted] = useState(Platform.OS !== 'web');
  useEffect(() => setMounted(true), []);
  return inherited || (mounted ? scheme : 'light');
}

export function useAppTheme() {
  const scheme = useAppColorScheme();
  return appThemes[scheme === 'dark' ? 'dark' : 'light'];
}

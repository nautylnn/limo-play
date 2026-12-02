import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import {
  Appearance,
  DEFAULT_PREFERENCES,
  Language,
  normalizeServerUrl,
  OpenMode,
  parsePreferences,
  PREFERENCES_KEY,
  setRuntimeServerUrl,
} from './preferences';

const dark = {
  root: '#18191a', surface: '#242526', elevated: '#3a3b3c', overlay: 'rgba(0,0,0,.68)',
  thumb: '#24352d', board: '#141619', accent: '#c6f36c', accentIcon: '#c6f36c', accentLabel: '#c6f36c', accentText: '#102013',
  text: '#e4e6eb', body: '#d8dadf', muted: '#b0b3b8', border: '#3e4042', cardBorder: '#323436', inputBorder: '#4a4d50',
};
const light: typeof dark = {
  root: '#f0f2f5', surface: '#ffffff', elevated: '#f0f2f5', overlay: 'rgba(15,23,42,.45)',
  thumb: '#e5f3d0', board: '#e4e6eb', accent: '#c6f36c', accentIcon: '#538d00', accentLabel: '#477800', accentText: '#102013',
  text: '#050505', body: '#1c1e21', muted: '#65676b', border: '#dadde1', cardBorder: '#dddfe2', inputBorder: '#ccd0d5',
};
export type Palette = typeof dark;
type Ui = {
  colors: Palette;
  darkMode: boolean;
  appearance: Appearance;
  language: Language;
  openMode: OpenMode;
  serverUrl: string;
  prefsReady: boolean;
  setAppearance: (value: Appearance) => void;
  setLanguage: (value: Language) => void;
  setOpenMode: (value: OpenMode) => void;
  setServerUrl: (value: string) => void;
  t: (vi: string, en: string) => string;
  persistenceError: boolean;
};
const UiContext = createContext<Ui | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(DEFAULT_PREFERENCES);
  const [ready, setReady] = useState(false);
  const [persistenceError, setPersistenceError] = useState(false);
  const edited = useRef(false);
  const writes = useRef(Promise.resolve());
  const system = useColorScheme();
  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(PREFERENCES_KEY).then(raw => {
      if (alive && !edited.current) {
        const parsed = parsePreferences(raw);
        setRuntimeServerUrl(parsed.serverUrl);
        setPrefs(parsed);
      }
    }).catch(() => { if (alive) setPersistenceError(true); })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    setRuntimeServerUrl(prefs.serverUrl);
  }, [prefs.serverUrl]);
  useEffect(() => {
    if (!ready) return;
    // Serialize writes so quick changes cannot persist an older preference last.
    writes.current = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs)))
      .then(() => setPersistenceError(false), () => setPersistenceError(true));
  }, [prefs, ready]);
  const darkMode = prefs.appearance === 'system' ? system !== 'light' : prefs.appearance === 'dark';
  const value = useMemo<Ui>(() => ({
    ...prefs,
    darkMode,
    colors: darkMode ? dark : light,
    persistenceError,
    prefsReady: ready,
    setAppearance: appearance => { edited.current = true; setPrefs(old => ({ ...old, appearance })); },
    setLanguage: language => { edited.current = true; setPrefs(old => ({ ...old, language })); },
    setOpenMode: openMode => { edited.current = true; setPrefs(old => ({ ...old, openMode })); },
    setServerUrl: raw => {
      edited.current = true;
      const normalized = normalizeServerUrl(raw);
      setRuntimeServerUrl(normalized);
      setPrefs(old => ({ ...old, serverUrl: normalized }));
    },
    t: (vi, en) => prefs.language === 'vi' ? vi : en,
  }), [prefs, darkMode, persistenceError, ready]);
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi() {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('UiProvider is required');
  return ui;
}

// Adapt the existing native screens to the exported design's semantic palette.
export function usePaletteStyles<T extends Record<string, object>>(styles: T): T {
  const { colors: c } = useUi();
  return useMemo(() => {
    const map: Record<string, string> = {
      '#0b1119': c.root, '#121c28': c.surface, '#1d2b39': c.elevated, '#213243': c.elevated,
      '#101b27': c.board, '#24352d': c.thumb, '#101b15': c.accentText, '#102013': c.accentText,
      '#f1f5f9': c.text, '#eef3f9': c.text, '#e2e8f0': c.body, '#b7c7d6': c.muted,
      '#293848': c.border, '#526778': c.inputBorder, '#2b3b49': c.cardBorder, '#2c4053': c.cardBorder, '#314659': c.inputBorder,
      '#ebf9ce': c.accentLabel, '#ffcf8b': c.text,
    };
    return Object.fromEntries(Object.entries(styles).map(([name, rule]) => [name,
      Object.fromEntries(Object.entries(rule).map(([key, value]) => [key,
        typeof value === 'string' ? value === '#c6f36c' && key === 'color' ? c.accentLabel : map[value] ?? value : value])),
    ])) as T;
  }, [styles, c]);
}

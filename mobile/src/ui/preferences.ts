export type Appearance = 'dark' | 'light' | 'system';
export type Language = 'vi' | 'en';
export const PREFERENCES_KEY = 'limoplay.ui.v1';
export const DEFAULT_PREFERENCES = { appearance: 'dark' as Appearance, language: 'vi' as Language };

export function parsePreferences(raw: string | null) {
  try {
    const value = JSON.parse(raw ?? '{}');
    return {
      appearance: ['dark', 'light', 'system'].includes(value?.appearance) ? value.appearance as Appearance : DEFAULT_PREFERENCES.appearance,
      language: value?.language === 'en' ? 'en' as const : 'vi' as const,
    };
  } catch { return DEFAULT_PREFERENCES; }
}

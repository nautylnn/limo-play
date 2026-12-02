export type Appearance = 'dark' | 'light' | 'system';
export type Language = 'vi' | 'en';
export type OpenMode = 'in_app' | 'external';

export const PREFERENCES_KEY = 'limoplay.ui.v1';
export const DEFAULT_PREFERENCES = {
  appearance: 'dark' as Appearance,
  language: 'vi' as Language,
  openMode: 'in_app' as OpenMode,
  serverUrl: '',
};

export function normalizeServerUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const candidate = hasScheme
    ? trimmed
    : trimmed.includes(':')
      ? `http://${trimmed}`
      : `http://${trimmed}:8000`;
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function parsePreferences(raw: string | null) {
  try {
    const value = JSON.parse(raw ?? '{}');
    return {
      appearance: ['dark', 'light', 'system'].includes(value?.appearance)
        ? (value.appearance as Appearance)
        : DEFAULT_PREFERENCES.appearance,
      language: value?.language === 'en' ? ('en' as const) : ('vi' as const),
      openMode: value?.openMode === 'external' ? ('external' as const) : ('in_app' as const),
      serverUrl: normalizeServerUrl(typeof value?.serverUrl === 'string' ? value.serverUrl : ''),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

let runtimeServerUrl = '';

export function getRuntimeServerUrl(): string {
  return runtimeServerUrl;
}

export function setRuntimeServerUrl(raw: string): string {
  runtimeServerUrl = normalizeServerUrl(raw);
  return runtimeServerUrl;
}

import type { CatalogOptions } from './ui/catalogOptions';
import { getDefaultLocalBackend } from './local/backend';
import type {
  FeedResponse,
  LatestFeed,
  MediaType,
  MusicPlaylistResponse,
  SearchResponse,
  TopicCatalog,
  TopicContent,
} from './types';
import { getRuntimeServerUrl, normalizeServerUrl, setRuntimeServerUrl } from './ui/preferences';

const ENV_MODE = typeof process !== 'undefined' && process.env ? process.env.EXPO_PUBLIC_API_MODE : undefined;
const ENV_API_URL = typeof process !== 'undefined' && process.env ? process.env.EXPO_PUBLIC_API_URL : undefined;
const FALLBACK_API_URL = (ENV_API_URL ?? 'http://10.0.2.2:8000').replace(/\/+$/, '');
const TIMEOUT_MS = 11000;

export function setRuntimeApiUrl(raw: string): string {
  return setRuntimeServerUrl(raw);
}

export function getRuntimeApiUrl(): string {
  return getRuntimeServerUrl();
}

export function isLocalBackendEnabled(env?: Record<string, string | undefined>): boolean {
  if (!env && getRuntimeServerUrl()) {
    return false;
  }
  const mode = (env ? env.EXPO_PUBLIC_API_MODE : ENV_MODE)?.trim().toLowerCase();
  const apiUrl = (env ? env.EXPO_PUBLIC_API_URL : ENV_API_URL)?.trim();
  if (mode === 'local' || mode === 'standalone') return true;
  if (mode === 'remote') return false;
  return !apiUrl || apiUrl.toLowerCase() === 'local' || apiUrl.toLowerCase() === 'standalone';
}

export function activeBaseUrl(): string {
  return getRuntimeServerUrl() || FALLBACK_API_URL;
}

async function getJson<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${activeBaseUrl()}${path}`, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function testServerConnection(
  rawUrl: string,
): Promise<{ ok: boolean; url: string; service?: string; error?: string }> {
  const normalized = normalizeServerUrl(rawUrl);
  if (!normalized) {
    return { ok: false, url: '', error: 'Invalid server IP or URL' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${normalized}/health`, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) {
      return { ok: false, url: normalized, error: `HTTP ${response.status}` };
    }
    if (response.url && response.url !== normalized + '/health') {
      return { ok: false, url: normalized, error: 'Unexpected health-check redirect' };
    }
    const data = (await response.json()) as { status?: string; service?: string };
    return {
      ok: data?.status === 'ok',
      url: normalized,
      service: typeof data?.service === 'string' ? data.service : undefined,
    };
  } catch (error) {
    return {
      ok: false,
      url: normalized,
      error: error instanceof Error ? error.message : 'Connection failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function fetchFeed(refresh = false) {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().fetchFeed(refresh);
  return getJson<FeedResponse>(refresh ? '/api/v1/feed?refresh=true' : '/api/v1/feed');
}

export function fetchCatalogOptions() {
  return isLocalBackendEnabled() ? Promise.resolve(null) : getJson<CatalogOptions>('/api/v1/catalog');
}

export function fetchTopicCatalog() {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().fetchTopicCatalog();
  return getJson<TopicCatalog>('/api/v1/topics');
}

export function fetchTopicContent(id: string) {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().fetchTopicContent(id);
  return getJson<TopicContent>(`/api/v1/topics/${encodeURIComponent(id)}/content`);
}

export function fetchLatestFeed() {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().fetchLatestFeed();
  return getJson<LatestFeed>('/api/v1/latest');
}

export async function searchMedia(category: MediaType, query: string, signal: AbortSignal): Promise<SearchResponse> {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().searchMedia(category, query, signal);
  const response = await fetch(`${activeBaseUrl()}/api/v1/search?category=${category}&q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) throw new Error(`Search request failed: ${response.status}`);
  return await response.json() as SearchResponse;
}

export function fetchMusicPlaylist(playlistId: string): Promise<MusicPlaylistResponse> {
  if (isLocalBackendEnabled()) return getDefaultLocalBackend().fetchMusicPlaylist(playlistId);
  return getJson<MusicPlaylistResponse>(`/api/v1/music/playlist/${encodeURIComponent(playlistId)}`);
}

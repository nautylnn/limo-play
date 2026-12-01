import type { FeedResponse, LatestFeed, MediaType, SearchResponse, TopicCatalog, TopicContent } from './types';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000';
const TIMEOUT_MS = 11000;

async function getJson<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}${path}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
  }
}

export function fetchFeed() {
  return getJson<FeedResponse>('/api/v1/feed');
}

export function fetchTopicCatalog() {
  return getJson<TopicCatalog>('/api/v1/topics');
}

export function fetchTopicContent(id: string) {
  return getJson<TopicContent>(`/api/v1/topics/${encodeURIComponent(id)}/content`);
}

export function fetchLatestFeed() {
  return getJson<LatestFeed>('/api/v1/latest');
}

export async function searchMedia(category: MediaType, query: string, signal: AbortSignal): Promise<SearchResponse> {
  const response = await fetch(`${API_URL}/api/v1/search?category=${category}&q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) throw new Error(`Search request failed: ${response.status}`);
  return await response.json() as SearchResponse;
}

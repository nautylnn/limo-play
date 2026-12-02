import { foldSearchText } from '../content/searchText';
import type {
  FeedResponse,
  LatestFeed,
  MediaCard,
  MediaType,
  MusicPlaylistResponse,
  SearchResponse,
  TopicCatalog,
  TopicContent,
} from '../types';
import { readLocalConfig, type LocalBackendConfig } from './config';
import { LocalLatestService } from './latest';
import {
  PINNED_YTM_PLAYLISTS,
  directUrlCard,
  enrichYoutube,
  fetchSpotify,
  fetchVnExpress,
  fetchYoutube,
  fetchYtmPlaylistTracks,
  newsDemo,
  spotifyDemo,
  withTimeout,
  youtubeDemo,
} from './providers';
import { TOPIC_CATALOG, TOPICS_BY_ID } from './topicCatalog';

const RSS_LIMIT = 100;
const RESULT_LIMIT = 20;
const CACHE_LIMIT = 128;

const DEMO_SOURCES: Record<MediaType, () => MediaCard[]> = {
  article: newsDemo,
  spotify: spotifyDemo,
  youtube: youtubeDemo,
};

function matchCards(cards: MediaCard[], query: string): MediaCard[] {
  const terms = foldSearchText(query).trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const matches: MediaCard[] = [];
  for (const card of cards) {
    const text = foldSearchText(`${card.title} ${card.subtitle} ${card.description ?? ''}`);
    if (terms.every((term) => text.includes(term))) {
      matches.push(card);
    }
  }
  return matches.slice(0, RESULT_LIMIT);
}

export interface LocalBackend {
  config: LocalBackendConfig;
  latestService: LocalLatestService;
  fetchFeed: (refresh?: boolean) => Promise<FeedResponse>;
  searchMedia: (category: MediaType, query: string, signal?: AbortSignal) => Promise<SearchResponse>;
  fetchTopicCatalog: () => Promise<TopicCatalog>;
  fetchTopicContent: (id: string) => Promise<TopicContent>;
  fetchLatestFeed: () => Promise<LatestFeed>;
  fetchMusicPlaylist: (playlistId: string) => Promise<MusicPlaylistResponse>;
}

export function createLocalBackend(options?: {
  config?: Partial<LocalBackendConfig>;
  fetch?: typeof fetch;
  now?: () => number;
}): LocalBackend {
  const config = readLocalConfig(options?.config);
  const fetchFn = options?.fetch ?? fetch;
  const now = options?.now ?? (() => Date.now());
  const latestService = new LocalLatestService(config, fetchFn, now);

  let cachedFeed: FeedResponse | null = null;
  let cachedFeedAt = 0;
  let cachedMusic: { items: MediaCard[]; demo: boolean } | null = null;
  let cachedMusicAt = 0;
  let feedInFlight: Promise<FeedResponse> | null = null;

  const searchCache = new Map<string, { expiresAt: number; result: SearchResponse }>();
  const playlistCache = new Map<string, { expiresAt: number; result: MusicPlaylistResponse }>();

  async function fetchFeed(refresh = false): Promise<FeedResponse> {
    if (refresh) {
      cachedFeedAt = 0;
      cachedMusicAt = 0;
      searchCache.clear();
      playlistCache.clear();
    }
    const ts = now();
    const musicValid = cachedMusic !== null && ts - cachedMusicAt < config.musicCacheTtlMs;
    if (cachedFeed && ts - cachedFeedAt < config.cacheTtlMs && musicValid) {
      return cachedFeed;
    }
    if (feedInFlight) {
      return feedInFlight;
    }

    feedInFlight = (async () => {
      let youtube: { items: MediaCard[]; demo: boolean };
      let spotify: { items: MediaCard[]; demo: boolean };
      let news: { items: MediaCard[]; demo: boolean };
      if (musicValid && cachedMusic) {
        [youtube, news] = await Promise.all([
          fetchYoutube(config, fetchFn),
          fetchVnExpress(config, fetchFn),
        ]);
        spotify = cachedMusic;
      } else {
        [youtube, spotify, news] = await Promise.all([
          fetchYoutube(config, fetchFn),
          fetchSpotify(config, fetchFn),
          fetchVnExpress(config, fetchFn),
        ]);
        cachedMusic = spotify;
        cachedMusicAt = now();
      }
      const response: FeedResponse = {
        generatedAt: new Date(now()).toISOString(),
        demoMode: youtube.demo || spotify.demo || news.demo,
        refreshIntervalSeconds: Math.round(config.cacheTtlMs / 1000),
        sections: [
          {
            id: 'youtube',
            mediaType: 'youtube',
            eyebrow: 'XEM NGAY',
            title: 'Video mới · Tin tức, Esports & Thể thao',
            items: youtube.items,
          },
          {
            id: 'spotify',
            mediaType: 'spotify',
            eyebrow: 'NGHE NGAY',
            title: 'YouTube Music · Top 100 & Mới phát hành',
            items: spotify.items,
          },
          {
            id: 'vnexpress',
            mediaType: 'article',
            eyebrow: 'CẬP NHẬT',
            title: 'Tin nổi bật & Mới nhất · VnExpress, Thanh Niên, Tuổi Trẻ',
            items: news.items,
          },
        ],
      };
      cachedFeed = response;
      cachedFeedAt = now();
      return response;
    })();

    try {
      return await feedInFlight;
    } finally {
      feedInFlight = null;
    }
  }

  async function loadSearch(
    category: MediaType,
    query: string,
    signal: AbortSignal,
  ): Promise<SearchResponse> {
    if (category === 'article') {
      const { items, demo } = await fetchVnExpress(config, fetchFn, { limit: RSS_LIMIT, signal });
      return { items, scope: demo ? 'demo' : 'rss' };
    }
    const fetcher = category === 'youtube' ? fetchYoutube : fetchSpotify;
    const { items, demo } = await fetcher(config, fetchFn, { query, signal });
    return { items: items.slice(0, RESULT_LIMIT), scope: demo ? 'demo' : 'provider' };
  }

  async function searchMedia(
    category: MediaType,
    rawQuery: string,
    externalSignal?: AbortSignal,
  ): Promise<SearchResponse> {
    const query = rawQuery.trim().replace(/\s+/g, ' ');
    if (query.length < 2 || query.length > 100) {
      throw new Error('Enter between 2 and 100 characters.');
    }

    if (externalSignal?.aborted) {
      throw new Error('Aborted');
    }

    const directCard = directUrlCard(category, query);
    if (directCard) {
      if (category === 'youtube' && config.youtubeApiKey) {
        await enrichYoutube(config, fetchFn, [directCard], externalSignal);
      }
      return { items: [directCard], scope: 'provider' };
    }

    const cacheKey = `${category}:${category === 'article' ? '' : query}`;
    const existing = searchCache.get(cacheKey);
    let result: SearchResponse;

    if (existing && existing.expiresAt > now()) {
      searchCache.delete(cacheKey);
      searchCache.set(cacheKey, existing);
      result = existing.result;
    } else {
      const timeoutMs = Math.min(config.providerTimeoutMs, 6000);
      const { signal, cleanup } = withTimeout(timeoutMs, externalSignal);
      try {
        result = await loadSearch(category, query, signal);
        const ttl = result.scope === 'demo' ? 15_000 : config.cacheTtlMs;
        searchCache.delete(cacheKey);
        searchCache.set(cacheKey, { expiresAt: now() + ttl, result });
        if (searchCache.size > CACHE_LIMIT) {
          const oldestKey = searchCache.keys().next().value;
          if (oldestKey !== undefined) searchCache.delete(oldestKey);
        }
      } catch (error) {
        if (externalSignal?.aborted) throw error;
        return { items: matchCards(DEMO_SOURCES[category](), query), scope: 'demo' };
      } finally {
        cleanup();
      }
    }

    if (result.scope !== 'provider') {
      return { items: matchCards(result.items, query), scope: result.scope };
    }
    return result;
  }

  async function fetchTopicCatalog(): Promise<TopicCatalog> {
    return TOPIC_CATALOG;
  }

  async function fetchTopicContent(id: string): Promise<TopicContent> {
    const topic = TOPICS_BY_ID.get(id);
    if (!topic) {
      throw new Error('Unknown topic.');
    }
    const [article, youtube, spotify] = await Promise.all([
      searchMedia('article', topic.queries.article),
      searchMedia('youtube', topic.queries.youtube),
      searchMedia('spotify', topic.queries.spotify),
    ]);
    return {
      sources: { article, youtube, spotify },
    };
  }

  async function fetchLatestFeed(): Promise<LatestFeed> {
    return latestService.getLatest();
  }

  async function fetchMusicPlaylist(playlistId: string): Promise<MusicPlaylistResponse> {
    const pinned = PINNED_YTM_PLAYLISTS.find((entry) => entry.listId === playlistId);
    if (!pinned) {
      throw new Error('Unknown music playlist.');
    }
    const existing = playlistCache.get(playlistId);
    if (existing && existing.expiresAt > now()) {
      return existing.result;
    }
    const items = await fetchYtmPlaylistTracks(config, fetchFn, playlistId, { limit: 100 });
    const result: MusicPlaylistResponse = {
      id: playlistId,
      title: pinned.title,
      webUrl: `https://music.youtube.com/playlist?list=${playlistId}`,
      items,
    };
    if (items.length > 0) {
      playlistCache.set(playlistId, { expiresAt: now() + config.musicCacheTtlMs, result });
    }
    return result;
  }

  return {
    config,
    latestService,
    fetchFeed,
    searchMedia,
    fetchTopicCatalog,
    fetchTopicContent,
    fetchLatestFeed,
    fetchMusicPlaylist,
  };
}

let defaultBackend: LocalBackend | null = null;

export function getDefaultLocalBackend(): LocalBackend {
  if (!defaultBackend) {
    defaultBackend = createLocalBackend();
  }
  return defaultBackend;
}

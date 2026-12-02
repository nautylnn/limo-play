import type { LatestFeed, LatestSource, MediaCard, MediaType } from '../types';
import type { LocalBackendConfig } from './config';
import { enrichYoutube, fetchSpotifyToken, parseVnExpressRss, withTimeout } from './providers';
import {
  decodeHtmlEntities,
  extractElements,
  extractTagText,
  hasRootTag,
  parseAtomDate,
  parseRssDate,
  stripXmlComments,
} from './xml';

const MAX_ITEMS = 20;
const MEDIA_TYPES: readonly MediaType[] = ['article', 'youtube', 'spotify'];
const LINK_HREF_RE = /<link\b[^>]*\bhref=["']([^"']+)/i;

export type LatestEntry = { card: MediaCard; publishedAt: string | null };

export function parseYoutubeAtom(xml: string, mediaType: MediaType = 'youtube'): LatestEntry[] {
  const cleaned = stripXmlComments(xml);
  if (!hasRootTag(cleaned, 'feed')) {
    throw new Error('Unexpected YouTube Atom document');
  }
  const items: LatestEntry[] = [];
  for (const entryXml of extractElements(cleaned, 'entry')) {
    const videoId = (extractTagText(entryXml, 'yt:videoId') ?? '').trim();
    const rawTitle = extractTagText(entryXml, 'title');
    if (!rawTitle || !/^[\w-]{11}$/.test(videoId)) continue;
    const hrefMatch = LINK_HREF_RE.exec(entryXml);
    if (mediaType === 'spotify' && hrefMatch && hrefMatch[1].includes('/shorts/')) continue;

    const authorXml = extractElements(entryXml, 'author')[0] ?? '';
    const authorName = authorXml ? extractTagText(authorXml, 'name') : null;
    const published = extractTagText(entryXml, 'published');

    if (mediaType === 'spotify') {
      items.push({
        card: {
          id: `ytm-${videoId}`,
          mediaType: 'spotify',
          title: decodeHtmlEntities(rawTitle),
          subtitle: decodeHtmlEntities(authorName || 'YouTube Music'),
          imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          deepLink: `https://music.youtube.com/watch?v=${videoId}`,
          webUrl: `https://music.youtube.com/watch?v=${videoId}`,
          badge: 'YT MUSIC',
          actionLabel: 'NGHE NHẠC',
        },
        publishedAt: parseAtomDate(published),
      });
    } else {
      items.push({
        card: {
          id: `yt-${videoId}`,
          mediaType: 'youtube',
          title: decodeHtmlEntities(rawTitle),
          subtitle: decodeHtmlEntities(authorName || 'YouTube'),
          imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          deepLink: `vnd.youtube://watch?v=${videoId}`,
          webUrl: `https://www.youtube.com/watch?v=${videoId}`,
          badge: 'YOUTUBE',
          actionLabel: 'XEM VIDEO',
        },
        publishedAt: parseAtomDate(published),
      });
    }
  }
  return items;
}

interface SpotifyAlbumRelease {
  id?: string;
  name?: string;
  release_date?: string;
  images?: Array<{ url?: string }>;
  artists?: Array<{ name?: string }>;
}

export function parseSpotifyReleases(payload: { items?: SpotifyAlbumRelease[] }): LatestEntry[] {
  const items: LatestEntry[] = [];
  for (const album of payload.items ?? []) {
    const albumId = album.id ?? '';
    if (!/^[A-Za-z0-9]{22}$/.test(albumId) || !album.name) continue;
    const images = album.images ?? [];
    const artists = (album.artists ?? [])
      .map((artist) => artist.name)
      .filter((name): name is string => Boolean(name))
      .join(', ');
    const published = album.release_date ?? '';
    items.push({
      card: {
        id: `sp-album-${albumId}`,
        mediaType: 'spotify',
        title: album.name,
        subtitle: artists || 'Spotify',
        imageUrl: images[0]?.url ?? '',
        deepLink: `spotify:album:${albumId}`,
        webUrl: `https://open.spotify.com/album/${albumId}`,
        badge: 'SPOTIFY',
        actionLabel: 'MỞ SPOTIFY',
      },
      publishedAt: /^\d{4}(-\d{2}){0,2}$/.test(published) ? published : null,
    });
  }
  return items;
}

function parseIds(value: string, pattern: RegExp): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const raw of value.split(',')) {
    const item = raw.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    ids.push(item);
  }
  if (ids.length > 8 || ids.some((item) => !pattern.test(item))) {
    throw new Error('Configure up to eight valid IDs per latest-feed provider');
  }
  return ids;
}

class HttpStatusError extends Error {
  status: number;
  retryAfterHeader: string | null;

  constructor(status: number, retryAfterHeader: string | null = null) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryAfterHeader = retryAfterHeader;
  }
}

export class LocalLatestService {
  readonly config: LocalBackendConfig;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly targets: Record<MediaType, string[]>;
  private readonly useSpotifyApi: boolean;
  private readonly cache = new Map<string, { checkedAt: string; items: LatestEntry[] }>();
  private spotifyRetryAtMs = 0;
  private lastCheckedMs: number | null = null;
  private inFlight: Promise<LatestFeed> | null = null;
  snapshot: LatestFeed;

  constructor(
    config: LocalBackendConfig,
    fetchFn: typeof fetch = fetch,
    now: () => number = () => Date.now(),
  ) {
    this.config = config;
    this.fetchFn = fetchFn;
    this.now = now;

    const channels = parseIds(config.latestYoutubeChannels, /^UC[A-Za-z0-9_-]{22}$/);
    const hasSpotifyCreds = Boolean(config.spotifyClientId && config.spotifyClientSecret);
    this.useSpotifyApi = hasSpotifyCreds;
    const artists = hasSpotifyCreds ? parseIds(config.latestSpotifyArtists, /^[A-Za-z0-9]{22}$/) : [];
    const musicChannels = parseIds(config.latestYoutubeMusicChannels ?? '', /^UC[A-Za-z0-9_-]{22}$/);
    const articleTargets = config.vnexpressRssUrl
      ? Array.from(
          new Set(
            [config.vnexpressRssUrl, ...(config.newsRssUrls ?? '').split(',')]
              .map((u) => u.trim())
              .filter(Boolean),
          ),
        )
      : [];

    this.targets = {
      article: articleTargets,
      youtube: channels,
      spotify: hasSpotifyCreds ? artists : musicChannels,
    };

    this.snapshot = {
      pollSeconds: config.latestPollSeconds,
      checkedAt: null,
      sources: {
        article: {
          status: this.targets.article.length > 0 ? 'pending' : 'disabled',
          lastSuccessAt: null,
          items: [],
        },
        youtube: {
          status: this.targets.youtube.length > 0 ? 'pending' : 'disabled',
          lastSuccessAt: null,
          items: [],
        },
        spotify: {
          status: this.targets.spotify.length > 0 ? 'pending' : 'disabled',
          lastSuccessAt: null,
          items: [],
        },
      },
    };
  }

  async getLatest(): Promise<LatestFeed> {
    if (this.inFlight) return this.inFlight;
    const nowMs = this.now();
    const pollDue =
      this.lastCheckedMs === null || nowMs - this.lastCheckedMs >= this.config.latestPollSeconds * 1000;
    const hasDegradedSource = MEDIA_TYPES.some((kind) => {
      const status = this.snapshot.sources[kind].status;
      return status === 'error' || status === 'stale' || status === 'partial';
    });
    const retryDue =
      hasDegradedSource && this.lastCheckedMs !== null && nowMs - this.lastCheckedMs >= 10_000;

    if (pollDue || retryDue) {
      return this.refresh();
    }
    return this.snapshot;
  }

  async refresh(): Promise<LatestFeed> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = (async () => {
      const [article, youtube, spotify] = await Promise.all([
        this.refreshGroup('article'),
        this.refreshGroup('youtube'),
        this.refreshGroup('spotify'),
      ]);
      this.lastCheckedMs = this.now();
      this.snapshot = {
        pollSeconds: this.config.latestPollSeconds,
        checkedAt: new Date(this.lastCheckedMs).toISOString(),
        sources: { article, youtube, spotify },
      };
      return this.snapshot;
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  private async refreshGroup(kind: MediaType): Promise<LatestSource> {
    const ids = this.targets[kind];
    if (ids.length === 0) {
      return { status: 'disabled', lastSuccessAt: null, items: [] };
    }

    let successes = 0;
    if (kind === 'spotify' && this.useSpotifyApi) {
      if (this.now() >= this.spotifyRetryAtMs) {
        const { signal, cleanup } = withTimeout(this.config.providerTimeoutMs);
        try {
          const token = await fetchSpotifyToken(this.config, this.fetchFn, signal);
          cleanup();
          // Stop the batch on 429 so remaining artists respect Retry-After.
          for (const target of ids) {
            if (this.now() < this.spotifyRetryAtMs) break;
            if (await this.fetchTarget(kind, target, token)) successes += 1;
          }
        } catch (error) {
          cleanup();
          this.recordFailure(kind, error);
        }
      }
    } else {
      const results = await Promise.all(ids.map((target) => this.fetchTarget(kind, target, '')));
      successes = results.filter(Boolean).length;
    }

    const cachedBatches = ids
      .map((target) => this.cache.get(`${kind}:${target}`))
      .filter((entry): entry is { checkedAt: string; items: LatestEntry[] } => Boolean(entry));

    cachedBatches.sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
    const byId = new Map<string, LatestEntry>();
    for (const batch of cachedBatches) {
      for (const item of batch.items) {
        byId.set(item.card.id, item);
      }
    }

    const items = Array.from(byId.values())
      .sort((a, b) => {
        const left = a.publishedAt ?? '';
        const right = b.publishedAt ?? '';
        return right < left ? -1 : right > left ? 1 : 0;
      })
      .slice(0, MAX_ITEMS);

    const status: LatestSource['status'] =
      successes === ids.length
        ? 'ready'
        : successes > 0
          ? 'partial'
          : cachedBatches.length > 0
            ? 'stale'
            : 'error';

    const lastSuccessAt =
      cachedBatches.length > 0 ? cachedBatches[cachedBatches.length - 1].checkedAt : null;

    return { status, lastSuccessAt, items };
  }

  private async fetchTarget(kind: MediaType, target: string, token: string): Promise<boolean> {
    const { signal, cleanup } = withTimeout(this.config.providerTimeoutMs);
    try {
      let items: LatestEntry[];
      if (kind === 'article') {
        const response = await this.fetchFn(target, { signal });
        if (!response.ok) throw new HttpStatusError(response.status, response.headers?.get?.('Retry-After'));
        const xml = await response.text();
        items = parseVnExpressRss(xml, MAX_ITEMS).map(({ card, pubDate }) => ({
          card,
          publishedAt: parseRssDate(pubDate),
        }));
      } else if (kind === 'youtube') {
        const params = new URLSearchParams({ channel_id: target });
        const response = await this.fetchFn(`https://www.youtube.com/feeds/videos.xml?${params.toString()}`, {
          signal,
        });
        if (!response.ok) throw new HttpStatusError(response.status, response.headers?.get?.('Retry-After'));
        const xml = await response.text();
        items = parseYoutubeAtom(xml);
        await enrichYoutube(
          this.config,
          this.fetchFn,
          items.map((entry) => entry.card),
          signal,
        );
      } else if (!this.useSpotifyApi) {
        const params = new URLSearchParams({ channel_id: target });
        const response = await this.fetchFn(`https://www.youtube.com/feeds/videos.xml?${params.toString()}`, {
          signal,
        });
        if (!response.ok) throw new HttpStatusError(response.status, response.headers?.get?.('Retry-After'));
        const xml = await response.text();
        items = parseYoutubeAtom(xml, 'spotify').slice(0, 10);
      } else {
        const params = new URLSearchParams({
          include_groups: 'album,single',
          market: 'VN',
          limit: '10',
        });
        const response = await this.fetchFn(
          `https://api.spotify.com/v1/artists/${encodeURIComponent(target)}/albums?${params.toString()}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal,
          },
        );
        if (!response.ok) throw new HttpStatusError(response.status, response.headers?.get?.('Retry-After'));
        const payload = (await response.json()) as { items?: SpotifyAlbumRelease[] };
        items = parseSpotifyReleases(payload);
      }

      this.cache.set(`${kind}:${target}`, {
        checkedAt: new Date(this.now()).toISOString(),
        items,
      });
      return true;
    } catch (error) {
      this.recordFailure(kind, error);
      return false;
    } finally {
      cleanup();
    }
  }

  private recordFailure(kind: MediaType, error: unknown): void {
    const status =
      error instanceof HttpStatusError
        ? error.status
        : typeof (error as { status?: unknown })?.status === 'number'
          ? ((error as { status: number }).status)
          : null;
    if (kind === 'spotify' && status === 429) {
      const retryAfter = error instanceof HttpStatusError ? error.retryAfterHeader : null;
      const parsed = retryAfter && /^\d+$/.test(retryAfter.trim()) ? Number.parseInt(retryAfter.trim(), 10) : null;
      const delaySeconds = Math.max(parsed ?? this.config.latestPollSeconds, this.config.latestPollSeconds);
      this.spotifyRetryAtMs = this.now() + delaySeconds * 1000;
    }
  }
}

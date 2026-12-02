import { DEMO_FEED } from '../demoData';
import { newsArticleUrl, youtubeId } from '../content/router';
import type { MediaCard, MediaType } from '../types';
import type { LocalBackendConfig } from './config';
import {
  decodeHtmlEntities,
  extractElements,
  extractTagText,
  hashId,
  hasRootTag,
  parseRssDate,
  stripHtmlTags,
  stripXmlComments,
  toBase64,
} from './xml';

export const MUSIC_IMAGE =
  'https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80';
export const NEWS_IMAGE =
  'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=80';

const IMAGE_RE = /<img[^>]+src=["']([^"']+)/i;
const ENCLOSURE_RE = /<enclosure\b[^>]*\burl=["']([^"']+)/i;
const MEDIA_THUMB_RE = /<media:(?:content|thumbnail)\b[^>]*\burl=["']([^"']+)/i;
const LINK_HREF_RE = /<link\b[^>]*\bhref=["']([^"']+)/i;
const TOP_HEADLINE_RE = /<h[123][^>]*>\s*<a[^>]+href=["']([^"']+(?:\.html|\.htm))["'][^>]*>([\s\S]*?)<\/a>/gi;

const NEWS_HOMEPAGES: ReadonlyArray<{ homeUrl: string; name: string; badge: string }> = [
  { homeUrl: 'https://vnexpress.net', name: 'VnExpress', badge: 'VNEXPRESS' },
  { homeUrl: 'https://thanhnien.vn', name: 'Thanh Niên', badge: 'THANH NIÊN' },
  { homeUrl: 'https://tuoitre.vn', name: 'Tuổi Trẻ', badge: 'TUỔI TRẺ' },
];

export const PINNED_YTM_PLAYLISTS: ReadonlyArray<{ id: string; title: string; listId: string }> = [
  { id: 'ytm-pl-daily-global', title: 'Daily Top 100 Global', listId: 'PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0' },
  { id: 'ytm-pl-daily-vn', title: 'Daily Top 100 Vietnam', listId: 'PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ' },
];

function cloneSectionDemo(mediaType: MediaType): MediaCard[] {
  const section = DEMO_FEED.sections.find((entry) => entry.mediaType === mediaType);
  return section ? section.items.map((item) => ({ ...item })) : [];
}

export function youtubeDemo(): MediaCard[] {
  return cloneSectionDemo('youtube');
}

export function spotifyDemo(): MediaCard[] {
  return cloneSectionDemo('spotify');
}

export function newsDemo(): MediaCard[] {
  return cloneSectionDemo('article');
}

export function withTimeout(
  timeoutMs: number,
  external?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (external) {
    if (external.aborted) {
      controller.abort();
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  if (!controller.signal.aborted) {
    timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer);
      if (external) external.removeEventListener('abort', onExternalAbort);
    },
  };
}

export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

export function parseYoutubeDuration(value: string): number | null {
  const match = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!match) return null;
  const days = match[1] ? Number.parseInt(match[1], 10) : 0;
  const hours = match[2] ? Number.parseInt(match[2], 10) : 0;
  const minutes = match[3] ? Number.parseInt(match[3], 10) : 0;
  const seconds = match[4] ? Number.parseInt(match[4], 10) : 0;
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

export interface ParsedRssEntry {
  card: MediaCard;
  pubDate: string | null;
}

function detectNewsSource(link: string, defaultName = 'VnExpress', defaultBadge = 'VNEXPRESS'): { name: string; badge: string } {
  try {
    const host = new URL(link).hostname.toLowerCase();
    if (host === 'thanhnien.vn' || host.endsWith('.thanhnien.vn')) return { name: 'Thanh Niên', badge: 'THANH NIÊN' };
    if (host === 'tuoitre.vn' || host.endsWith('.tuoitre.vn')) return { name: 'Tuổi Trẻ', badge: 'TUỔI TRẺ' };
    if (host === 'vnexpress.net' || host.endsWith('.vnexpress.net')) return { name: 'VnExpress', badge: 'VNEXPRESS' };
  } catch {
    // fallback
  }
  return { name: defaultName, badge: defaultBadge };
}

function interleaveNews(batches: MediaCard[][], limit: number): MediaCard[] {
  const ordered: MediaCard[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(0, ...batches.map((b) => b.length));
  for (let i = 0; i < maxLen; i += 1) {
    for (const batch of batches) {
      if (i < batch.length) {
        const card = batch[i];
        if (!seen.has(card.id)) {
          seen.add(card.id);
          ordered.push(card);
          if (ordered.length >= limit) return ordered;
        }
      }
    }
  }
  return ordered;
}

export function parseVnExpressRss(
  xml: string,
  limit: number,
  options?: { sourceName?: string; badge?: string },
): ParsedRssEntry[] {
  const defaultName = options?.sourceName ?? 'VnExpress';
  const defaultBadge = options?.badge ?? 'VNEXPRESS';
  const cleaned = stripXmlComments(xml);
  const channels = extractElements(cleaned, 'channel');
  if (!hasRootTag(cleaned, 'rss') || channels.length === 0) {
    throw new Error('Unexpected RSS document');
  }
  const items = extractElements(channels[0], 'item').slice(0, Math.max(0, limit));
  const entries: ParsedRssEntry[] = [];

  for (const itemXml of items) {
    const rawLink = extractTagText(itemXml, 'link');
    const link = safeHttpUrl(rawLink ? decodeHtmlEntities(rawLink) : null);
    if (!link) continue;

    const { name: sourceName, badge } = detectNewsSource(link, defaultName, defaultBadge);
    const rawTitle = extractTagText(itemXml, 'title');
    const title = decodeHtmlEntities(rawTitle || `Tin mới ${sourceName}`).trim() || `Tin mới ${sourceName}`;
    const rawDescription = extractTagText(itemXml, 'description') ?? '';
    const descriptionHtml = decodeHtmlEntities(rawDescription);
    const imageMatch =
      IMAGE_RE.exec(descriptionHtml) ?? ENCLOSURE_RE.exec(itemXml) ?? MEDIA_THUMB_RE.exec(itemXml);
    const imageUrl = imageMatch ? safeHttpUrl(imageMatch[1]) : null;
    const description = stripHtmlTags(descriptionHtml).trim() || undefined;
    const pubDate = extractTagText(itemXml, 'pubDate');

    const card: MediaCard = {
      id: `news-${hashId(link)}`,
      mediaType: 'article',
      title,
      subtitle: sourceName,
      ...(description ? { description } : {}),
      imageUrl: imageUrl ?? NEWS_IMAGE,
      webUrl: link,
      badge,
      actionLabel: 'ĐỌC BÁO',
    };
    entries.push({ card, pubDate });
  }

  return entries;
}

async function fetchHomepageTopStories(
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<MediaCard[]> {
  const results = await Promise.all(
    NEWS_HOMEPAGES.map(async ({ homeUrl, name, badge }): Promise<MediaCard | null> => {
      try {
        const response = await fetchFn(homeUrl, {
          headers: { Accept: 'text/html,application/xhtml+xml,*/*' },
          signal,
        });
        if (!response.ok) return null;
        const body = await response.text();
        TOP_HEADLINE_RE.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = TOP_HEADLINE_RE.exec(body)) !== null) {
          const rawHref = decodeHtmlEntities(match[1]).trim();
          let resolved: string;
          try {
            resolved = new URL(rawHref, homeUrl).toString();
          } catch {
            continue;
          }
          const safeUrl = safeHttpUrl(resolved);
          const title = decodeHtmlEntities(stripHtmlTags(match[2])).trim();
          if (!safeUrl || title.length < 12) continue;
          return {
            id: `news-${hashId(safeUrl)}`,
            mediaType: 'article',
            title,
            subtitle: name,
            imageUrl: NEWS_IMAGE,
            webUrl: safeUrl,
            badge: `TOP · ${badge}`,
            category: 'top',
            actionLabel: 'ĐỌC BÁO',
          };
        }
        return null;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((item): item is MediaCard => item !== null);
}

export async function fetchVnExpress(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<{ items: MediaCard[]; demo: boolean }> {
  const rawUrls = (config.newsRssUrls ?? '')
    .split(',')
    .map((u) => safeHttpUrl(u))
    .filter((u): u is string => Boolean(u));
  const primary = safeHttpUrl(config.vnexpressRssUrl);
  if (primary && !rawUrls.includes(primary)) {
    rawUrls.unshift(primary);
  }
  if (rawUrls.length === 0) {
    return { items: newsDemo(), demo: true };
  }

  const targetLimit = options?.limit ?? config.newsItemsCount ?? 30;
  const perFeedLimit = Math.max(targetLimit, 25);
  const { signal, cleanup } = withTimeout(config.providerTimeoutMs, options?.signal);
  try {
    const feedPromise = Promise.all(
      rawUrls.slice(0, 6).map(async (rssUrl) => {
        try {
          const response = await fetchFn(rssUrl, {
            headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*' },
            signal,
          });
          if (!response.ok) return [] as ParsedRssEntry[];
          const xml = await response.text();
          const { name, badge } = detectNewsSource(rssUrl);
          return parseVnExpressRss(xml, perFeedLimit, { sourceName: name, badge });
        } catch {
          return [] as ParsedRssEntry[];
        }
      }),
    );
    const [rawBatches, topCards] = await Promise.all([
      feedPromise,
      options?.limit === undefined ? fetchHomepageTopStories(fetchFn, signal) : Promise.resolve([] as MediaCard[]),
    ]);
    if (options?.signal?.aborted) {
      throw new Error('Aborted');
    }
    const valid = rawBatches.filter((b) => b.length > 0);
    if (valid.length === 0 && topCards.length === 0) {
      return { items: newsDemo(), demo: true };
    }

    const seenUrls = new Set(topCards.map((c) => c.webUrl));
    const seenIds = new Set(topCards.map((c) => c.id));
    const perSourceBatches: MediaCard[][] = [];
    for (const batch of rawBatches) {
      const dated: Array<{ ts: number; idx: number; card: MediaCard }> = [];
      batch.forEach((entry, idx) => {
        if (seenUrls.has(entry.card.webUrl) || seenIds.has(entry.card.id)) return;
        seenUrls.add(entry.card.webUrl);
        seenIds.add(entry.card.id);
        const iso = parseRssDate(entry.pubDate);
        const ts = iso ? Date.parse(iso) || 0 : 0;
        dated.push({ ts, idx, card: { ...entry.card, category: 'latest' } });
      });
      dated.sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : a.idx - b.idx));
      if (dated.length > 0) {
        perSourceBatches.push(dated.map((row) => row.card));
      }
    }

    const remaining = Math.max(0, targetLimit - topCards.length);
    const cards = [...topCards, ...interleaveNews(perSourceBatches, remaining)];
    return cards.length > 0 ? { items: cards, demo: false } : { items: newsDemo(), demo: true };
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    return { items: newsDemo(), demo: true };
  } finally {
    cleanup();
  }
}

interface YouTubeVideoApiItem {
  id?: string;
  snippet?: { liveBroadcastContent?: string };
  contentDetails?: { duration?: string };
}

export async function enrichYoutube(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  cards: MediaCard[],
  externalSignal?: AbortSignal,
): Promise<void> {
  if (cards.length === 0 || !config.youtubeApiKey) return;

  const { signal, cleanup } = withTimeout(Math.min(1500, config.providerTimeoutMs), externalSignal);
  try {
    const params = new URLSearchParams({
      part: 'contentDetails,snippet',
      id: cards.map((card) => card.id.replace(/^yt-/, '')).join(','),
      key: config.youtubeApiKey,
    });
    const response = await fetchFn(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`, {
      signal,
    });
    if (!response.ok) return;
    const payload = (await response.json()) as { items?: YouTubeVideoApiItem[] };
    const byId = new Map<string, YouTubeVideoApiItem>();
    for (const item of payload.items ?? []) {
      if (item.id) byId.set(item.id, item);
    }
    for (const card of cards) {
      const item = byId.get(card.id.replace(/^yt-/, ''));
      if (!item) continue;
      const live = item.snippet?.liveBroadcastContent;
      if (live !== undefined) {
        card.isLive = live === 'live';
      }
      card.durationSeconds =
        card.isLive || live === 'upcoming'
          ? null
          : parseYoutubeDuration(item.contentDetails?.duration ?? '');
    }
  } catch (error) {
    if (externalSignal?.aborted) throw error;
    // Duration failure must not discard a usable search result.
  } finally {
    cleanup();
  }
}

interface YouTubeSearchApiItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    description?: string;
    liveBroadcastContent?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
    };
  };
}

export async function fetchYoutubeNewsRss(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<{ items: MediaCard[]; demo: boolean }> {
  const groups = [
    { category: 'news', badge: 'TIN TỨC', raw: config.youtubeNewsChannels },
    { category: 'esports', badge: 'ESPORTS', raw: config.youtubeEsportsChannels ?? '' },
    { category: 'sports', badge: 'THỂ THAO', raw: config.youtubeSportsChannels ?? '' },
  ]
    .map((group) => ({
      ...group,
      channelIds: group.raw
        .split(',')
        .map((item) => item.trim())
        .filter((item) => /^UC[A-Za-z0-9_-]{22}$/.test(item))
        .slice(0, 8),
    }))
    .filter((group) => group.channelIds.length > 0);

  if (groups.length === 0) {
    return { items: youtubeDemo(), demo: true };
  }

  const perCategory = config.youtubeItemsPerCategory ?? 10;
  const { signal, cleanup } = withTimeout(config.providerTimeoutMs, options?.signal);
  try {
    const groupLists = await Promise.all(
      groups.map(async (group) => {
        const batches = await Promise.all(
          group.channelIds.map(async (channelId) => {
            try {
              const params = new URLSearchParams({ channel_id: channelId });
              const response = await fetchFn(
                `https://www.youtube.com/feeds/videos.xml?${params.toString()}`,
                { signal },
              );
              if (!response.ok) return [] as Array<{ published: string; card: MediaCard }>;
              const xml = stripXmlComments(await response.text());
              if (!hasRootTag(xml, 'feed')) return [];
              const rows: Array<{ published: string; card: MediaCard }> = [];
              for (const entryXml of extractElements(xml, 'entry')) {
                const videoId = (extractTagText(entryXml, 'yt:videoId') ?? '').trim();
                const rawTitle = extractTagText(entryXml, 'title');
                if (!rawTitle || !/^[\w-]{11}$/.test(videoId)) continue;
                const authorXml = extractElements(entryXml, 'author')[0] ?? '';
                const authorName = authorXml ? extractTagText(authorXml, 'name') : null;
                const published = (extractTagText(entryXml, 'published') ?? '').trim();
                const rawDesc = extractTagText(entryXml, 'media:description');
                const description = rawDesc ? decodeHtmlEntities(rawDesc).trim().slice(0, 280) : undefined;
                rows.push({
                  published,
                  card: {
                    id: `yt-${videoId}`,
                    mediaType: 'youtube',
                    title: decodeHtmlEntities(rawTitle).trim(),
                    subtitle: decodeHtmlEntities(authorName || 'YouTube').trim(),
                    ...(description ? { description } : {}),
                    imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                    deepLink: `vnd.youtube://watch?v=${videoId}`,
                    webUrl: `https://www.youtube.com/watch?v=${videoId}`,
                    badge: group.badge,
                    category: group.category,
                    actionLabel: 'XEM VIDEO',
                  },
                });
              }
              return rows;
            } catch {
              return [] as Array<{ published: string; card: MediaCard }>;
            }
          }),
        );
        const merged = new Map<string, { published: string; card: MediaCard }>();
        for (const batch of batches) {
          for (const row of batch) {
            const existing = merged.get(row.card.id);
            if (!existing || row.published > existing.published) {
              merged.set(row.card.id, row);
            }
          }
        }
        return Array.from(merged.values())
          .sort((a, b) => (b.published < a.published ? -1 : b.published > a.published ? 1 : 0))
          .map((entry) => entry.card)
          .slice(0, perCategory);
      }),
    );

    if (options?.signal?.aborted) {
      throw new Error('Aborted');
    }

    const ordered = interleaveNews(groupLists, options?.limit ?? perCategory * 3);
    return ordered.length > 0 ? { items: ordered, demo: false } : { items: youtubeDemo(), demo: true };
  } finally {
    cleanup();
  }
}

export async function fetchYoutube(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  options?: { query?: string; signal?: AbortSignal },
): Promise<{ items: MediaCard[]; demo: boolean }> {
  const query = options?.query;
  if (!config.youtubeApiKey) {
    if (query === undefined) {
      return fetchYoutubeNewsRss(config, fetchFn, { signal: options?.signal });
    }
    return { items: youtubeDemo(), demo: true };
  }
  const { signal, cleanup } = withTimeout(config.providerTimeoutMs, options?.signal);
  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      maxResults: String(config.itemsPerProvider),
      q: query !== undefined ? query : config.youtubeQuery,
      regionCode: 'VN',
      relevanceLanguage: 'vi',
      ...(query !== undefined ? { videoEmbeddable: 'true' } : {}),
      safeSearch: 'moderate',
      key: config.youtubeApiKey,
    });
    const response = await fetchFn(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
      signal,
    });
    if (!response.ok) {
      throw new Error(`YouTube search failed: ${response.status}`);
    }
    const payload = (await response.json()) as { items?: YouTubeSearchApiItem[] };
    const cards: MediaCard[] = [];
    for (const item of payload.items ?? []) {
      const videoId = item.id?.videoId;
      if (!videoId) continue;
      const snippet = item.snippet ?? {};
      const thumbnail = snippet.thumbnails?.high ?? snippet.thumbnails?.medium ?? {};
      const description = snippet.description ? decodeHtmlEntities(snippet.description) : undefined;
      cards.push({
        id: `yt-${videoId}`,
        mediaType: 'youtube',
        title: decodeHtmlEntities(snippet.title ?? 'Video YouTube'),
        subtitle: decodeHtmlEntities(snippet.channelTitle ?? 'YouTube'),
        ...(description ? { description } : {}),
        isLive: snippet.liveBroadcastContent === 'live',
        imageUrl: thumbnail.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        deepLink: `vnd.youtube://watch?v=${videoId}`,
        webUrl: `https://www.youtube.com/watch?v=${videoId}`,
        badge: 'YOUTUBE',
        actionLabel: 'XEM VIDEO',
      });
    }
    await enrichYoutube(config, fetchFn, cards, options?.signal);
    if (cards.length > 0 || query !== undefined) {
      return { items: cards, demo: false };
    }
    return { items: youtubeDemo(), demo: true };
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    return { items: youtubeDemo(), demo: true };
  } finally {
    cleanup();
  }
}

export async function fetchSpotifyToken(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  signal?: AbortSignal,
): Promise<string> {
  const credentials = `${config.spotifyClientId ?? ''}:${config.spotifyClientSecret ?? ''}`;
  const response = await fetchFn('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${toBase64(credentials)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal,
  });
  if (!response.ok) {
    const error = new Error(`Spotify token failed: ${response.status}`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token) {
    throw new Error('Missing Spotify access token');
  }
  return payload.access_token;
}

interface SpotifyTrackApiItem {
  id?: string;
  name?: string;
  duration_ms?: number;
  artists?: Array<{ name?: string }>;
  album?: { images?: Array<{ url?: string }> };
}

interface SpotifyPlaylistApiItem {
  id?: string;
  name?: string;
  description?: string;
  images?: Array<{ url?: string }>;
  owner?: { display_name?: string };
  external_urls?: { spotify?: string };
}

async function fetchPinnedPlaylists(
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<{ cards: MediaCard[]; anyOk: boolean }> {
  let anyOk = false;
  const cards = await Promise.all(
    PINNED_YTM_PLAYLISTS.map(async (pl): Promise<MediaCard> => {
      let imageUrl = MUSIC_IMAGE;
      try {
        const resp = await fetchFn(
          `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(pl.listId)}`,
          { signal },
        );
        if (resp.ok) {
          const text = await resp.text();
          const thumbMatch = /<media:thumbnail\b[^>]*\burl=["']([^"']+)["']/i.exec(text);
          const safe = thumbMatch ? safeHttpUrl(thumbMatch[1]) : null;
          if (safe) {
            imageUrl = safe;
            anyOk = true;
          }
        }
      } catch {
        // fallback thumbnail
      }
      return {
        id: pl.id,
        mediaType: 'spotify',
        title: pl.title,
        subtitle: 'YouTube Music Charts',
        imageUrl,
        deepLink: `https://music.youtube.com/playlist?list=${pl.listId}`,
        webUrl: `https://music.youtube.com/playlist?list=${pl.listId}`,
        badge: 'TOP 100',
        category: 'playlist',
        actionLabel: 'NGHE NHẠC',
      };
    }),
  );
  return { cards, anyOk };
}

function parseYtmBrowsePayload(payload: unknown, limit = 20): MediaCard[] {
  const cards: MediaCard[] = [];
  const seen = new Set<string>();
  const runsText = (runs: unknown): string =>
    Array.isArray(runs) ? runs.map((x) => (typeof (x as { text?: unknown })?.text === 'string' ? (x as { text: string }).text : '')).join('').trim() : '';

  function walk(node: unknown): void {
    if (cards.length >= limit || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.musicTwoRowItemRenderer && typeof obj.musicTwoRowItemRenderer === 'object') {
      const r = obj.musicTwoRowItemRenderer as Record<string, unknown>;
      const nav = (r.navigationEndpoint as Record<string, unknown> | undefined) ?? {};
      const watch = (nav.watchEndpoint as Record<string, unknown> | undefined) ?? {};
      const vid = typeof watch.videoId === 'string' ? watch.videoId.trim() : '';
      const title = runsText((r.title as { runs?: unknown } | undefined)?.runs);
      const sub = runsText((r.subtitle as { runs?: unknown } | undefined)?.runs);
      const thumbs = (r.thumbnailRenderer as { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } } } | undefined)
        ?.musicThumbnailRenderer?.thumbnail?.thumbnails;
      const thumbUrl = thumbs?.length ? safeHttpUrl(thumbs[thumbs.length - 1]?.url) : null;
      if (title && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        cards.push({
          id: `ytm-${vid}`,
          mediaType: 'spotify',
          title: decodeHtmlEntities(title),
          subtitle: decodeHtmlEntities(sub) || 'YouTube Music',
          imageUrl: thumbUrl ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          deepLink: `https://music.youtube.com/watch?v=${vid}`,
          webUrl: `https://music.youtube.com/watch?v=${vid}`,
          badge: 'NEW RELEASE',
          category: 'new_release',
          actionLabel: 'NGHE NHẠC',
        });
      }
    } else if (obj.musicResponsiveListItemRenderer && typeof obj.musicResponsiveListItemRenderer === 'object') {
      const r = obj.musicResponsiveListItemRenderer as Record<string, unknown>;
      const cols = Array.isArray(r.flexColumns) ? (r.flexColumns as Array<{ musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: unknown } } }>) : [];
      const title = runsText(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs);
      const sub = runsText(cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs);
      const vid = typeof (r.playlistItemData as { videoId?: unknown } | undefined)?.videoId === 'string'
        ? (r.playlistItemData as { videoId: string }).videoId.trim()
        : '';
      const thumbs = (r.thumbnail as { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } } } | undefined)
        ?.musicThumbnailRenderer?.thumbnail?.thumbnails;
      const thumbUrl = thumbs?.length ? safeHttpUrl(thumbs[thumbs.length - 1]?.url) : null;
      if (title && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        cards.push({
          id: `ytm-${vid}`,
          mediaType: 'spotify',
          title: decodeHtmlEntities(title),
          subtitle: decodeHtmlEntities(sub) || 'YouTube Music',
          imageUrl: thumbUrl ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          deepLink: `https://music.youtube.com/watch?v=${vid}`,
          webUrl: `https://music.youtube.com/watch?v=${vid}`,
          badge: 'NEW RELEASE',
          category: 'new_release',
          actionLabel: 'NGHE NHẠC',
        });
      }
    }
    for (const val of Object.values(obj)) walk(val);
  }
  walk(payload);
  return cards;
}

export function parseClockDuration(text: string): number | undefined {
  const parts = text.trim().split(':').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) {
    return undefined;
  }
  const nums = parts.map((p) => Number.parseInt(p, 10));
  const total = nums.length === 2 ? nums[0] * 60 + nums[1] : nums[0] * 3600 + nums[1] * 60 + nums[2];
  return total > 0 ? total : undefined;
}

export function parseYtmPlaylistPayload(payload: unknown, limit = 100): MediaCard[] {
  const cards: MediaCard[] = [];
  const seen = new Set<string>();
  const runsText = (runs: unknown): string =>
    Array.isArray(runs)
      ? runs.map((x) => (typeof (x as { text?: unknown })?.text === 'string' ? (x as { text: string }).text : '')).join('').trim()
      : '';

  function walk(node: unknown): void {
    if (cards.length >= limit || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.musicResponsiveListItemRenderer && typeof obj.musicResponsiveListItemRenderer === 'object') {
      const r = obj.musicResponsiveListItemRenderer as Record<string, unknown>;
      const cols = Array.isArray(r.flexColumns)
        ? (r.flexColumns as Array<{ musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: unknown } } }>)
        : [];
      const fixedCols = Array.isArray(r.fixedColumns)
        ? (r.fixedColumns as Array<{ musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: unknown } } }>)
        : [];
      const title = runsText(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs);
      const sub = runsText(cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs);
      const durText = runsText(fixedCols[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs);
      const playWatch = (
        r.overlay as {
          musicItemThumbnailOverlayRenderer?: {
            content?: { musicPlayButtonRenderer?: { playNavigationEndpoint?: { watchEndpoint?: { videoId?: unknown } } } };
          };
        } | undefined
      )?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
      const vidRaw = (r.playlistItemData as { videoId?: unknown } | undefined)?.videoId ?? playWatch;
      const vid = typeof vidRaw === 'string' ? vidRaw.trim() : '';
      const thumbs = (r.thumbnail as { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } } } | undefined)
        ?.musicThumbnailRenderer?.thumbnail?.thumbnails;
      const thumbUrl = thumbs?.length ? safeHttpUrl(thumbs[thumbs.length - 1]?.url) : null;
      const durationSeconds = parseClockDuration(durText);
      if (title && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        const rank = cards.length + 1;
        cards.push({
          id: `ytm-${vid}`,
          mediaType: 'spotify',
          title: decodeHtmlEntities(title),
          subtitle: decodeHtmlEntities(sub) || 'YouTube Music',
          ...(durationSeconds ? { durationSeconds } : {}),
          imageUrl: thumbUrl ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          deepLink: `https://music.youtube.com/watch?v=${vid}`,
          webUrl: `https://music.youtube.com/watch?v=${vid}`,
          badge: `#${rank}`,
          category: 'playlist_track',
          actionLabel: 'NGHE NHẠC',
        });
      }
    }
    for (const val of Object.values(obj)) walk(val);
  }
  walk(payload);
  return cards;
}

export async function fetchYtmPlaylistTracks(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  playlistId: string,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<MediaCard[]> {
  const browseId = playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`;
  const timeoutMs = Math.max(config.providerTimeoutMs, 8000);
  const { signal, cleanup } = withTimeout(timeoutMs, options?.signal);
  try {
    const resp = await fetchFn('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241120.01.00', hl: 'vi', gl: 'VN' } },
        browseId,
      }),
      signal,
    });
    if (!resp.ok) return [];
    const payload = await resp.json();
    return parseYtmPlaylistPayload(payload, options?.limit ?? 100);
  } catch {
    return [];
  } finally {
    cleanup();
  }
}

async function fetchYtmNewReleases(fetchFn: typeof fetch, signal: AbortSignal, limit = 20): Promise<MediaCard[]> {
  try {
    const resp = await fetchFn('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241120.01.00', hl: 'vi', gl: 'VN' } },
        browseId: 'FEmusic_new_releases',
      }),
      signal,
    });
    if (!resp.ok) return [];
    const payload = await resp.json();
    return parseYtmBrowsePayload(payload, limit);
  } catch {
    return [];
  }
}

export async function fetchYoutubeMusicRss(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  options?: { limit?: number; signal?: AbortSignal },
): Promise<{ items: MediaCard[]; demo: boolean }> {
  const { signal, cleanup } = withTimeout(config.providerTimeoutMs, options?.signal);
  try {
    const [{ cards: pinned, anyOk: pinnedOk }, releases] = await Promise.all([
      fetchPinnedPlaylists(fetchFn, signal),
      fetchYtmNewReleases(fetchFn, signal, 20),
    ]);

    let tracks = releases;
    if (tracks.length === 0) {
      const channelIds = (config.youtubeMusicChannels ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter((item) => /^UC[A-Za-z0-9_-]{22}$/.test(item))
        .slice(0, 8);
      if (channelIds.length > 0) {
        const batches = await Promise.all(
          channelIds.map(async (channelId) => {
            try {
              const params = new URLSearchParams({ channel_id: channelId });
              const response = await fetchFn(
                `https://www.youtube.com/feeds/videos.xml?${params.toString()}`,
                { signal },
              );
              if (!response.ok) return [] as Array<{ published: string; card: MediaCard }>;
              const xml = stripXmlComments(await response.text());
              if (!hasRootTag(xml, 'feed')) return [];
              const rows: Array<{ published: string; card: MediaCard }> = [];
              for (const entryXml of extractElements(xml, 'entry')) {
                const videoId = (extractTagText(entryXml, 'yt:videoId') ?? '').trim();
                const rawTitle = extractTagText(entryXml, 'title');
                if (!rawTitle || !/^[\w-]{11}$/.test(videoId)) continue;
                const hrefMatch = LINK_HREF_RE.exec(entryXml);
                if (hrefMatch && hrefMatch[1].includes('/shorts/')) continue;
                const authorXml = extractElements(entryXml, 'author')[0] ?? '';
                const authorName = authorXml ? extractTagText(authorXml, 'name') : null;
                const published = (extractTagText(entryXml, 'published') ?? '').trim();
                const rawDesc = extractTagText(entryXml, 'media:description');
                const description = rawDesc ? decodeHtmlEntities(rawDesc).trim().slice(0, 280) : undefined;
                rows.push({
                  published,
                  card: {
                    id: `ytm-${videoId}`,
                    mediaType: 'spotify',
                    title: decodeHtmlEntities(rawTitle).trim(),
                    subtitle: decodeHtmlEntities(authorName || 'YouTube Music').trim(),
                    ...(description ? { description } : {}),
                    imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                    deepLink: `https://music.youtube.com/watch?v=${videoId}`,
                    webUrl: `https://music.youtube.com/watch?v=${videoId}`,
                    badge: 'NEW RELEASE',
                    category: 'new_release',
                    actionLabel: 'NGHE NHẠC',
                  },
                });
              }
              return rows;
            } catch {
              return [] as Array<{ published: string; card: MediaCard }>;
            }
          }),
        );
        const merged = new Map<string, { published: string; card: MediaCard }>();
        for (const batch of batches) {
          for (const row of batch) {
            const existing = merged.get(row.card.id);
            if (!existing || row.published > existing.published) {
              merged.set(row.card.id, row);
            }
          }
        }
        tracks = Array.from(merged.values())
          .sort((a, b) => (b.published < a.published ? -1 : b.published > a.published ? 1 : 0))
          .map((entry) => entry.card)
          .slice(0, 20);
      }
    }

    if (options?.signal?.aborted) {
      throw new Error('Aborted');
    }

    if (tracks.length === 0 && !pinnedOk) {
      return { items: spotifyDemo(), demo: true };
    }
    const combined = [...pinned, ...tracks].slice(0, options?.limit ?? Math.max(config.itemsPerProvider, 24));
    return { items: combined, demo: tracks.length === 0 };
  } finally {
    cleanup();
  }
}

export async function fetchSpotify(
  config: LocalBackendConfig,
  fetchFn: typeof fetch,
  options?: { query?: string; signal?: AbortSignal },
): Promise<{ items: MediaCard[]; demo: boolean }> {
  if (!config.spotifyClientId || !config.spotifyClientSecret) {
    const limit = options?.query !== undefined ? 30 : undefined;
    return fetchYoutubeMusicRss(config, fetchFn, { limit, signal: options?.signal });
  }

  const query = options?.query;
  const { signal, cleanup } = withTimeout(config.providerTimeoutMs, options?.signal);
  try {
    const token = await fetchSpotifyToken(config, fetchFn, signal);
    const params = new URLSearchParams({
      q: query !== undefined ? query : config.spotifyQuery,
      type: 'track,playlist',
      limit: String(Math.min(config.itemsPerProvider, 10)),
      market: 'VN',
    });
    const response = await fetchFn(`https://api.spotify.com/v1/search?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (!response.ok) {
      throw new Error(`Spotify search failed: ${response.status}`);
    }
    const payload = (await response.json()) as {
      tracks?: { items?: Array<SpotifyTrackApiItem | null> };
      playlists?: { items?: Array<SpotifyPlaylistApiItem | null> };
    };

    const cards: MediaCard[] = [];
    for (const item of payload.tracks?.items ?? []) {
      if (!item || !item.id) continue;
      const trackId = item.id;
      const artists = (item.artists ?? [])
        .map((artist) => artist.name)
        .filter((name): name is string => Boolean(name))
        .join(', ');
      const images = item.album?.images ?? [];
      const durationSeconds =
        typeof item.duration_ms === 'number' && Number.isFinite(item.duration_ms) && item.duration_ms > 0
          ? item.duration_ms / 1000
          : null;
      cards.push({
        id: `sp-track-${trackId}`,
        mediaType: 'spotify',
        title: item.name ?? 'Spotify track',
        subtitle: artists || 'Spotify',
        durationSeconds,
        imageUrl: images[0]?.url ?? '',
        deepLink: `spotify:track:${trackId}`,
        webUrl: `https://open.spotify.com/track/${trackId}`,
        badge: 'SPOTIFY',
        actionLabel: 'NGHE NHẠC',
      });
    }

    for (const item of payload.playlists?.items ?? []) {
      if (!item) continue;
      const spotifyId = item.id;
      const images = item.images ?? [];
      if (!spotifyId || (images.length === 0 && query === undefined)) continue;
      const owner = item.owner?.display_name || 'Spotify';
      const description = item.description ? stripHtmlTags(item.description) || undefined : undefined;
      cards.push({
        id: `sp-${spotifyId}`,
        mediaType: 'spotify',
        title: item.name ?? 'Spotify playlist',
        subtitle: owner,
        ...(description ? { description } : {}),
        imageUrl: images[0]?.url ?? '',
        deepLink: `spotify:playlist:${spotifyId}`,
        webUrl: item.external_urls?.spotify ?? `https://open.spotify.com/playlist/${spotifyId}`,
        badge: 'SPOTIFY',
        actionLabel: 'NGHE NHẠC',
      });
    }

    if (cards.length > 0 || query !== undefined) {
      return { items: cards, demo: false };
    }
    return { items: spotifyDemo(), demo: true };
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    return { items: spotifyDemo(), demo: true };
  } finally {
    cleanup();
  }
}

export function directUrlCard(kind: MediaType, rawQuery: string): MediaCard | null {
  const trimmed = rawQuery.trim();
  if (!trimmed.startsWith('https://')) return null;

  if (kind === 'youtube') {
    const videoId = youtubeId(trimmed);
    if (!videoId) return null;
    return {
      id: `yt-${videoId}`,
      mediaType: 'youtube',
      title: 'Video YouTube',
      subtitle: videoId,
      imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      deepLink: `vnd.youtube://watch?v=${videoId}`,
      webUrl: `https://www.youtube.com/watch?v=${videoId}`,
      badge: 'YOUTUBE',
      actionLabel: 'XEM VIDEO',
    };
  }

  if (kind === 'article') {
    const url = newsArticleUrl(trimmed);
    if (!url) return null;
    const { name, badge } = detectNewsSource(url);
    return {
      id: `news-${hashId(url)}`,
      mediaType: 'article',
      title: `Bài viết ${name}`,
      subtitle: name,
      imageUrl: NEWS_IMAGE,
      webUrl: url,
      badge,
      actionLabel: 'ĐỌC BÁO',
    };
  }

  try {
    const ytmId = youtubeId(trimmed);
    if (ytmId) {
      return {
        id: `ytm-${ytmId}`,
        mediaType: 'spotify',
        title: 'YouTube Music',
        subtitle: ytmId,
        imageUrl: `https://i.ytimg.com/vi/${ytmId}/hqdefault.jpg`,
        deepLink: `https://music.youtube.com/watch?v=${ytmId}`,
        webUrl: `https://music.youtube.com/watch?v=${ytmId}`,
        badge: 'YT MUSIC',
        actionLabel: 'NGHE NHẠC',
      };
    }
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (url.hostname !== 'open.spotify.com') return null;
    const match = /^\/(track|playlist|album|artist)\/([a-zA-Z0-9]{22})\/?$/.exec(url.pathname);
    if (!match) return null;
    const [, entityType, spotifyId] = match;
    return {
      id: `sp-${entityType}-${spotifyId}`,
      mediaType: 'spotify',
      title: `Spotify ${entityType}`,
      subtitle: 'Spotify',
      imageUrl: MUSIC_IMAGE,
      deepLink: `spotify:${entityType}:${spotifyId}`,
      webUrl: url.toString(),
      badge: 'SPOTIFY',
      actionLabel: 'NGHE NHẠC',
    };
  } catch {
    return null;
  }
}

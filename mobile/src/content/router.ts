import type { MediaCard } from '../types';
import type { StreamItem } from '../streaming/types';

// Routing is pure: it never opens a player, launches an app or sends a room command.
export type ContentRoute =
  | { kind: 'hls'; item: StreamItem }
  | { kind: 'youtube'; videoId: string; title: string }
  | { kind: 'kick'; channel: string; title: string }
  | { kind: 'article'; item: MediaCard }
  | { kind: 'external'; item: MediaCard };

const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

export function youtubeId(input: string): string | null {
  const value = input.trim();
  if (VIDEO_ID.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password || url.port) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    const id = url.hostname === 'youtu.be' && parts.length === 1 ? parts[0]
      : YOUTUBE_HOSTS.has(url.hostname) && url.pathname === '/watch' ? url.searchParams.get('v')
      : YOUTUBE_HOSTS.has(url.hostname) && ['embed', 'shorts', 'live'].includes(parts[0]) && parts.length === 2 ? parts[1]
      : null;
    return id && VIDEO_ID.test(id) ? id : null;
  } catch { return null; }
}

export function youtubeRoute(input: string, title = 'YouTube video'): ContentRoute {
  const videoId = youtubeId(input);
  if (!videoId) throw new Error('Paste a valid HTTPS YouTube video link or an 11-character video ID.');
  return { kind: 'youtube', videoId, title };
}

const NEWS_HOST_SUFFIXES = ['vnexpress.net', 'thanhnien.vn', 'tuoitre.vn'] as const;

export function newsArticleUrl(input: string): string | null {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    const trustedHost = NEWS_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
    return url.protocol === 'https:' && trustedHost && !url.username && !url.password && !url.port
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function vnexpressUrl(input: string): string | null {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    const trustedHost = host === 'vnexpress.net' || host.endsWith('.vnexpress.net');
    return url.protocol === 'https:' && trustedHost && !url.username && !url.password && !url.port
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function routeContent(item: StreamItem | MediaCard): ContentRoute {
  if ('mediaType' in item) {
    if (item.mediaType === 'youtube') return youtubeRoute(item.webUrl, item.title);
    if (item.mediaType === 'article') {
      const webUrl = newsArticleUrl(item.webUrl);
      if (!webUrl) throw new Error('This news source is not supported.');
      return { kind: 'article', item: { ...item, deepLink: null, webUrl } };
    }
    if (item.mediaType !== 'spotify') throw new Error('Unsupported provider.');
    const url = new URL(item.webUrl);
    if (url.protocol !== 'https:') throw new Error('Only HTTPS provider links are supported.');
    if (url.username || url.password || url.port) throw new Error('Invalid provider address.');
    if (url.hostname === 'open.spotify.com') {
      const spotifyPath = url.pathname.match(/\/(track|playlist|album|artist)\/([a-zA-Z0-9]{22})\/?$/);
      const deepLink = spotifyPath ? `spotify:${spotifyPath[1]}:${spotifyPath[2]}` : null;
      return { kind: 'external', item: { ...item, deepLink, webUrl: url.toString() } };
    }
    if (YOUTUBE_HOSTS.has(url.hostname) || url.hostname === 'youtu.be') {
      return { kind: 'external', item: { ...item, deepLink: url.toString(), webUrl: url.toString() } };
    }
    throw new Error('Invalid music provider link.');
  }
  if (!item.ready) throw new Error('This demo asset is missing on the backend.');
  return { kind: 'hls', item };
}

export function capabilities(route: ContentRoute) {
  return {
    inApp: route.kind !== 'external',
    canSeek: route.kind === 'hls' || route.kind === 'youtube',
    canJoinRoom: route.kind === 'hls',
    external: route.kind === 'external',
  };
}

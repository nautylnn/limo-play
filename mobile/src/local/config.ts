export const DEFAULT_YOUTUBE_NEWS_CHANNELS =
  'UCabsTV34JwALXKGMqHpvUiA,UCIW9cGgoRuGJnky3K3tbzNg,UC47WI-kZXFf0H_f7pvaNCEQ';

export const DEFAULT_YOUTUBE_ESPORTS_CHANNELS =
  'UCvqRdlKsE5Q8mf8YXbdIJLw,UCpnQwjzvDm1MOMtZV2zkVpA,UCA1d3HFGFUmkKr2JIUA5Vlw';

export const DEFAULT_YOUTUBE_SPORTS_CHANNELS =
  'UC9xeuekJd88ku9LDcmGdUOA,UCbxWTKqVmD_AMeOIcKFhQ3Q,UCbdlxg0t8O7WGPrFsVcz6Gg';

export const DEFAULT_YOUTUBE_MUSIC_CHANNELS =
  'UCWu91J5KWEj1bQhCBuGeJxw,UCZW5lIUz93q_aZIkJPAC0IQ,UC_aEa8K-EOJ3D6gOs7HcyNg,UCXIyz409s7bNWVcM-vjfdVA';

export const DEFAULT_NEWS_RSS_URLS =
  'https://vnexpress.net/rss/tin-moi-nhat.rss,https://thanhnien.vn/rss/home.rss,https://tuoitre.vn/rss/tin-moi-nhat.rss';

export interface LocalBackendConfig {
  youtubeApiKey: string | null;
  youtubeQuery: string;
  youtubeNewsChannels: string;
  youtubeEsportsChannels: string;
  youtubeSportsChannels: string;
  youtubeMusicChannels: string;
  spotifyClientId: string | null;
  spotifyClientSecret: string | null;
  spotifyQuery: string;
  vnexpressRssUrl: string;
  newsRssUrls: string;
  providerTimeoutMs: number;
  cacheTtlMs: number;
  musicCacheTtlMs: number;
  itemsPerProvider: number;
  newsItemsCount: number;
  youtubeItemsPerCategory: number;
  latestPollSeconds: number;
  latestYoutubeChannels: string;
  latestYoutubeMusicChannels: string;
  latestSpotifyArtists: string;
}

function cleanOptional(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function clampPollSeconds(raw: string | undefined): number {
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
  if (!Number.isFinite(parsed)) return 300;
  return Math.min(3600, Math.max(60, parsed));
}

export function readLocalConfig(overrides?: Partial<LocalBackendConfig>): LocalBackendConfig {
  const hasProcessEnv = typeof process !== 'undefined' && typeof process.env !== 'undefined';

  // Metro statically inlines literal process.env.EXPO_PUBLIC_* accesses at bundle time.
  const youtubeApiKey = cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_API_KEY : undefined);
  const youtubeQuery =
    cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_QUERY : undefined) ?? 'tin tức thời sự Việt Nam';
  const youtubeNewsChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_NEWS_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_NEWS_CHANNELS;
  const youtubeEsportsChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_ESPORTS_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_ESPORTS_CHANNELS;
  const youtubeSportsChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_SPORTS_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_SPORTS_CHANNELS;
  const youtubeMusicChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_YOUTUBE_MUSIC_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_MUSIC_CHANNELS;
  const spotifyClientId = cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_ID : undefined);
  const spotifyClientSecret = cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_SPOTIFY_CLIENT_SECRET : undefined);
  const spotifyQuery =
    cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_SPOTIFY_QUERY : undefined) ?? 'Top Hits Vietnam';
  const vnexpressRssUrl =
    cleanOptional(hasProcessEnv ? process.env.EXPO_PUBLIC_VNEXPRESS_RSS_URL : undefined) ??
    'https://vnexpress.net/rss/tin-moi-nhat.rss';
  const newsRssUrls =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_NEWS_RSS_URLS : undefined)?.trim() ??
    DEFAULT_NEWS_RSS_URLS;
  const latestPollSeconds = clampPollSeconds(
    hasProcessEnv ? process.env.EXPO_PUBLIC_LATEST_POLL_SECONDS : undefined,
  );
  const latestYoutubeChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_LATEST_YOUTUBE_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_NEWS_CHANNELS;
  const latestYoutubeMusicChannels =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_LATEST_YOUTUBE_MUSIC_CHANNELS : undefined)?.trim() ??
    DEFAULT_YOUTUBE_MUSIC_CHANNELS;
  const latestSpotifyArtists =
    (hasProcessEnv ? process.env.EXPO_PUBLIC_LATEST_SPOTIFY_ARTISTS : undefined)?.trim() ??
    '5dfZ5uSmzR7VQK0udbAVpf';

  const base: LocalBackendConfig = {
    youtubeApiKey,
    youtubeQuery,
    youtubeNewsChannels,
    youtubeEsportsChannels,
    youtubeSportsChannels,
    youtubeMusicChannels,
    spotifyClientId,
    spotifyClientSecret,
    spotifyQuery,
    vnexpressRssUrl,
    newsRssUrls,
    providerTimeoutMs: 8000,
    cacheTtlMs: 300_000,
    musicCacheTtlMs: 43_200_000,
    itemsPerProvider: 10,
    newsItemsCount: 30,
    youtubeItemsPerCategory: 10,
    latestPollSeconds,
    latestYoutubeChannels,
    latestYoutubeMusicChannels,
    latestSpotifyArtists,
  };

  if (!overrides) return base;
  return {
    ...base,
    ...overrides,
    latestPollSeconds:
      overrides.latestPollSeconds !== undefined
        ? Math.min(3600, Math.max(60, Math.trunc(overrides.latestPollSeconds)))
        : base.latestPollSeconds,
  };
}

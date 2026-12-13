export type MediaType = 'youtube' | 'spotify' | 'article';

export interface MediaCard {
  id: string;
  mediaType: MediaType;
  title: string;
  subtitle: string;
  description?: string;
  durationSeconds?: number | null;
  isLive?: boolean;
  imageUrl: string;
  deepLink?: string | null;
  webUrl: string;
  badge: string;
  category?: string | null;
  categoryId?: string | null;
  actionLabel: string;
}

export interface FeedSection {
  id: string;
  mediaType: MediaType;
  eyebrow: string;
  title: string;
  items: MediaCard[];
}

export interface FeedResponse {
  generatedAt: string;
  demoMode: boolean;
  refreshIntervalSeconds?: number;
  sections: FeedSection[];
}

export interface SearchResponse {
  items: MediaCard[];
  scope: 'provider' | 'rss' | 'demo';
}

export interface MusicPlaylistResponse {
  id: string;
  title: string;
  webUrl: string;
  items: MediaCard[];
}

export interface Topic {
  id: string;
  title: string;
  category: string;
  summary: string;
  queries: Record<MediaType, string>;
  musicContext: boolean;
  referenceLabel: string;
  referenceUrl: string;
}

export interface TopicCatalog {
  reviewedOn: string;
  topics: Topic[];
}

export interface TopicContent {
  sources: Record<MediaType, SearchResponse>;
}

export interface LatestSource {
  status: 'pending' | 'ready' | 'partial' | 'stale' | 'error' | 'disabled';
  lastSuccessAt: string | null;
  items: { card: MediaCard; publishedAt: string | null }[];
}

export interface LatestFeed {
  pollSeconds: number;
  checkedAt: string | null;
  sources: Record<MediaType, LatestSource>;
}

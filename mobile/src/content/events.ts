import type { ContentRoute } from './router';
import { youtubeRoute } from './router';

export interface EventSource {
  id: string; provider: 'youtube' | 'kick'; target: string; language: string; label: string;
  status: 'unverified' | 'live' | 'offline' | 'replay'; webUrl: string; checkedAt?: string | null;
}
export interface BrowseEvent {
  id: string; game: 'dota2' | 'lol'; title: string; tournament: string; teams: string[];
  kind: 'channel' | 'match' | 'highlights'; status: 'unknown' | 'live' | 'upcoming' | 'finished' | 'replay';
  startsAt?: string | null; checkedAt?: string | null; referenceUrl: string; note: string; sources: EventSource[];
}
export interface EventCatalog { schemaVersion: number; mode: string; automaticLiveDetection: boolean; generatedAt: string; events: BrowseEvent[] }

export function eventRoute(source: EventSource, title: string): ContentRoute {
  if (source.provider === 'youtube') return youtubeRoute(source.target, title);
  if (source.provider === 'kick' && /^[a-zA-Z0-9_-]{1,50}$/.test(source.target)) {
    return { kind: 'kick', channel: source.target, title };
  }
  throw new Error('Invalid or unsupported event source');
}
export function filteredEvents(events: BrowseEvent[], game: string, status: string, query: string) {
  return events.filter(item => (game === 'all' || item.game === game) && (status === 'all' || item.status === status)
    && `${item.title} ${item.tournament} ${item.teams.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()));
}
export function statusLabel(status: BrowseEvent['status']) {
  return { unknown: 'STATUS UNVERIFIED', live: 'LIVE · CURATED', upcoming: 'UPCOMING', finished: 'FINISHED', replay: 'REPLAY / HIGHLIGHTS' }[status];
}

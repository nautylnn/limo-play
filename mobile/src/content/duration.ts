import type { MediaCard } from '../types';

export type TimeBudget = 3 | 5 | 10 | null;
export function itemDuration(item: MediaCard): { seconds: number; estimated: boolean } | null {
  if (item.isLive) return null;
  if (typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0) {
    return { seconds: item.durationSeconds, estimated: false };
  }
  if (item.mediaType === 'article' && item.description?.trim()) {
    // RSS contains a summary, not the complete publisher article.
    return { seconds: Math.max(1, Math.ceil(item.description.trim().split(/\s+/).length / 200 * 60)), estimated: true };
  }
  return null;
}
export function matchesBudget(item: MediaCard, minutes: TimeBudget) {
  if (minutes === null) return true;
  const duration = itemDuration(item);
  return duration !== null && duration.seconds <= minutes * 60;
}
export function durationLabel(item: MediaCard, language: 'vi' | 'en') {
  if (item.isLive) return 'LIVE';
  const duration = itemDuration(item);
  if (!duration) return language === 'vi' ? 'Chưa rõ thời lượng' : 'Duration unknown';
  if (duration.estimated) return language === 'vi' ? `~${Math.max(1, Math.ceil(duration.seconds / 60))} phút · tóm tắt` : `~${Math.max(1, Math.ceil(duration.seconds / 60))} min · summary`;
  if (item.mediaType === 'article') {
    const mins = Math.max(1, Math.round(duration.seconds / 60));
    return language === 'vi' ? `~${mins} phút đọc` : `~${mins} min read`;
  }
  const total = Math.ceil(duration.seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

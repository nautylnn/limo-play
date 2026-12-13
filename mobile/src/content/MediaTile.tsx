import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaCard } from '../types';
import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useAccount, favoriteKey } from '../ui/AccountProvider';
import { durationLabel } from './duration';

type OpenContent = (item: MediaCard) => Promise<void>;

function compactBadge(item: MediaCard, language: 'vi' | 'en'): string {
  if (item.isLive) return 'LIVE';
  const raw = durationLabel(item, language);
  if (item.mediaType === 'article') {
    const isTop = item.category === 'top' || item.badge?.startsWith('TOP');
    const prefix = isTop ? '★ ' : '📖 ';
    const minsMatch = /(\d+)/.exec(raw);
    if (minsMatch) {
      return language === 'vi' ? `${prefix}${minsMatch[1]} phút đọc` : `${prefix}${minsMatch[1]} min read`;
    }
    return isTop ? '★ TOP' : (language === 'vi' ? '📖 Đọc nhanh' : '📖 Quick read');
  }
  if (item.mediaType === 'spotify') {
    if (item.badge === 'TOP 100') return '♫ TOP 100';
    if (item.category === 'playlist') return '♫ ' + (language === 'vi' ? 'Danh sách phát' : 'Playlist');
    return raw.includes(':') ? `♫ ${raw}` : '♫ YT Music';
  }
  const tag = item.category === 'esports' ? 'ESPORTS' : item.category === 'sports' ? 'THỂ THAO' : '';
  if (raw.includes(':')) return tag ? `▷ ${tag} · ${raw}` : `▷ ${raw}`;
  return tag ? `▷ ${tag}` : '▷ Video';
}

export function MediaTile({ item, onOpen, published, compactColumn = false }: { item: MediaCard; onOpen: OpenContent; published?: string; compactColumn?: boolean }) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const account = useAccount();
  const profile = account?.profile;
  const liked = profile?.favorites.some(saved => favoriteKey(saved) === favoriteKey(item)) ?? false;
  const [opening, setOpening] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const meta = {
    article: { source: item.subtitle || 'VnExpress', icon: '▤', action: t('Đọc tin', 'Read news') },
    spotify: { source: item.subtitle || 'YouTube Music', icon: '♫', action: t('Mở nhạc', 'Open music') },
    youtube: { source: item.subtitle || 'YouTube', icon: '▷', action: t('Xem video', 'Watch video') },
  }[item.mediaType];

  const handlePress = async () => {
    if (opening) return;
    setOpening(true);
    try { await onOpen(item); }
    finally { setOpening(false); }
  };

  const excerpt = item.mediaType === 'article' ? (item.description?.trim() || item.subtitle) : item.subtitle;

  return (
    <View style={[styles.cardWrap, compactColumn && styles.columnCard, profile && styles.withFavorite]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={meta.action + ': ' + item.title}
        accessibilityState={{ busy: opening, disabled: opening }}
        disabled={opening}
        onPress={handlePress}
        android_ripple={{ color: palette.border, borderless: false }}
        style={({ pressed }) => [styles.card, profile && styles.cardWithFavorite, pressed && styles.pressed]}
      >
        <View style={styles.thumb} accessible={false}>
          <Text style={styles.thumbIcon}>{meta.icon}</Text>
          {!!item.imageUrl && !imageFailed && (
            <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" onError={() => setImageFailed(true)} />
          )}
        </View>
        <View style={styles.copy}>
          <View style={styles.metadata}>
            <Text style={styles.source} numberOfLines={1}>{meta.source}</Text>
            <Text style={styles.duration}>{compactBadge(item, language)}</Text>
          </View>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          {!!excerpt && <Text style={styles.subtitle} numberOfLines={2}>{excerpt}</Text>}
          {!!published && <Text style={styles.subtitle} numberOfLines={1}>{published}</Text>}
        </View>
        {opening ? <ActivityIndicator color={palette.accentIcon} size="small" /> : <Text style={styles.arrow} accessible={false}>›</Text>}
      </Pressable>
      {profile && (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: liked, disabled: account?.busy }}
          accessibilityLabel={(liked ? t('Bỏ yêu thích', 'Remove favorite') : t('Yêu thích', 'Add favorite')) + ': ' + item.title}
          disabled={account?.busy} onPress={() => { void account?.toggleFavorite(item); }} style={styles.favorite}>
          <Text style={[styles.heart, liked && { color: palette.accentIcon }]}>{liked ? '♥' : '♡'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  subtitle: { fontSize: 12, color: '#b7c7d6', lineHeight: 17 },
  cardWrap: {
    width: '100%',
    maxWidth: '100%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2b3b49',
    backgroundColor: '#121c28',
    overflow: 'hidden',
  },
  columnCard: { width: '49%' },
  withFavorite: { flexDirection: 'row', alignItems: 'center' },
  cardWithFavorite: { width: undefined, flex: 1, minWidth: 0 },
  favorite: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  heart: { color: '#b7c7d6', fontSize: 24 },
  card: {
    width: '100%',
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
  },
  thumb: {
    width: 68,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#24352d',
    borderRadius: 10,
    overflow: 'hidden',
  },
  thumbIcon: { color: '#c6f36c', fontSize: 20 },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  metadata: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  duration: {
    maxWidth: '100%',
    fontSize: 11,
    fontWeight: '800',
    color: '#f1f5f9',
    backgroundColor: '#213243',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  source: { fontSize: 11, color: '#c6f36c', fontWeight: '700', flexShrink: 1 },
  title: { fontSize: 14, color: '#f1f5f9', fontWeight: '700', lineHeight: 19 },
  arrow: { color: '#b7c7d6', fontSize: 20, paddingLeft: 2 },
  pressed: { opacity: 0.68 },
});

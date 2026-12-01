import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaCard } from '../types';
import { useUi, usePaletteStyles } from '../ui/UiProvider';
import { durationLabel } from './duration';
type OpenContent = (item: MediaCard) => Promise<void>;
export function MediaTile({ item, onOpen, published }: { item: MediaCard; onOpen: OpenContent; published?: string }) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const [opening, setOpening] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const meta = { article: { source: 'VnExpress', icon: '▤', action: t('Đọc tin', 'Read news') }, spotify: { source: 'Spotify', icon: '♫', action: t('Mở nhạc', 'Open music') }, youtube: { source: 'YouTube', icon: '▷', action: t('Xem video', 'Watch video') } }[item.mediaType];

  const handlePress = async () => {
    if (opening) return;
    setOpening(true);
    try { await onOpen(item); }
    finally { setOpening(false); }
  };

  return <Pressable accessibilityRole="button" accessibilityLabel={meta.action + ': ' + item.title}
    accessibilityState={{ busy: opening, disabled: opening }} disabled={opening}
    onPress={handlePress} android_ripple={{ color: palette.border }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.thumb} accessible={false}>
      <Text style={styles.thumbIcon}>{meta.icon}</Text>
      {!!item.imageUrl && !imageFailed &&
        <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" onError={() => setImageFailed(true)} />}
    </View>
    <View style={styles.copy}>
      <View style={styles.metadata}><Text style={styles.source}>{meta.source}</Text><Text style={styles.duration}>{durationLabel(item, language)}</Text></View>
      <Text style={styles.title} numberOfLines={3}>{item.title}</Text>
      {!!item.subtitle && <Text style={styles.subtitle} numberOfLines={2}>{item.subtitle}</Text>}
      {!!published && <Text style={styles.subtitle}>{published}</Text>}
    </View>
    {opening ? <ActivityIndicator color={palette.accentIcon} size="small" /> : <Text style={styles.arrow} accessible={false}>›</Text>}
  </Pressable>;
}

const baseStyles = StyleSheet.create({
  subtitle: { fontSize: 13, color: '#b7c7d6' },
  card: { width: '100%', maxWidth: '100%', minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: '#2b3b49', backgroundColor: '#121c28' },
  thumb: { width: 66, height: 66, alignItems: 'center', justifyContent: 'center', backgroundColor: '#24352d', borderRadius: 10, overflow: 'hidden' },
  thumbIcon: { color: '#c6f36c', fontSize: 22 },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 3, alignItems: 'center' },
  duration: { fontSize: 10, fontWeight: '700', color: '#b7c7d6', backgroundColor: '#213243', paddingHorizontal: 5, paddingVertical: 3, borderRadius: 5 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  source: { fontSize: 11, color: '#c6f36c', fontWeight: '700' },
  title: { fontSize: 15, color: '#f1f5f9', fontWeight: '700' },
  arrow: { color: '#b7c7d6', fontSize: 22 },
  pressed: { opacity: 0.68 },
});

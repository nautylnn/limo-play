import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { Image, Pressable, ScrollView, ScrollViewProps, StyleSheet, Text, View } from 'react-native';
import type { MediaCard } from '../types';
import { MediaTile } from './MediaTile';
import { durationLabel } from './duration';

type Props = {
  item: MediaCard;
  onReadFull: () => void;
  onBack: () => void;
  onScroll?: ScrollViewProps['onScroll'];
  related?: MediaCard[];
  restoredOffset?: number;
  hasOriginalProgress?: boolean;
  onOpen?: (item: MediaCard) => Promise<void>;
};

export function ArticleReader({ item, onReadFull, onBack, related = [], onOpen, onScroll, restoredOffset, hasOriginalProgress }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, language } = useUi();
  const readerScroll = useRef<ScrollViewInstance>(null);
  const pendingOffset = useRef(restoredOffset ?? 0);
  const sourceName = item.subtitle?.trim() || 'VnExpress';
  const sourceBadge = (item.badge?.trim() || sourceName).toUpperCase();

  return (
    <View style={styles.reader}>
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.back, pressed && styles.pressed]} onPress={onBack}>
          <Text style={styles.accent}>‹ {t('Quay lại', 'Back')}</Text>
        </Pressable>
        <Text style={styles.kicker}>{sourceBadge}</Text>
      </View>
      <ScrollView ref={readerScroll}
        onContentSizeChange={(_width, height) => {
          if (pendingOffset.current > 0 && height > pendingOffset.current) {
            readerScroll.current?.scrollTo({ y: pendingOffset.current, animated: false });
            pendingOffset.current = 0;
          }
        }}
        onScroll={(event) => { if (!pendingOffset.current) onScroll?.(event); }}
        onScrollBeginDrag={() => { pendingOffset.current = 0; }} scrollEventThrottle={32} style={styles.reader} contentContainerStyle={styles.summary}>
        <View style={styles.articleCard}>
          <View style={styles.metaTop}>
            <Text style={styles.kicker}>{sourceName.toUpperCase()}</Text>
            <Text style={styles.durationBadge}>📖 {durationLabel(item, language)}</Text>
          </View>
          <Text accessibilityRole="header" style={styles.title}>{item.title}</Text>
          {!!item.imageUrl && (
            <Image source={{ uri: item.imageUrl }} resizeMode="cover" style={styles.hero} />
          )}
          <Text style={styles.source}>{t(`Tóm tắt từ RSS ${sourceName}`, `Summary from ${sourceName} RSS`)}</Text>
          <Text style={styles.paragraph}>
            {item.description?.trim() || t('Chưa có tóm tắt.', 'No summary available.')}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            onPress={onReadFull}
          >
            <Text style={styles.primaryText}>{hasOriginalProgress ? t('Đọc tiếp bài gốc', 'Continue original article') : t('Đọc bài gốc', 'Read original')}</Text>
          </Pressable>
        </View>
        {onOpen && related.length > 0 && (
          <View style={styles.dividerGroup}>
            <Text style={styles.sectionTitle}>{t('Tin tức nổi bật khác', 'More top stories')}</Text>
            {related.map((card) => (
              <MediaTile key={card.id} item={card} onOpen={onOpen} />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  reader: { flex: 1, minHeight: 0 },
  toolbar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#293848',
    backgroundColor: '#121c28',
  },
  back: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 10, overflow: 'hidden' },
  accent: { color: '#c6f36c', fontWeight: '800', fontSize: 14 },
  kicker: { color: '#c6f36c', fontWeight: '800', fontSize: 11, letterSpacing: 0.7 },
  source: { color: '#b7c7d6', fontWeight: '600', fontSize: 13 },
  summary: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 14, paddingBottom: 28, gap: 14 },
  articleCard: {
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderColor: '#2b3b49',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  metaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  durationBadge: {
    backgroundColor: '#213243',
    color: '#f1f5f9',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  hero: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#24352d' },
  title: { color: '#f1f5f9', fontWeight: '800', fontSize: 20, lineHeight: 27 },
  paragraph: { color: '#e2e8f0', fontSize: 14.5, lineHeight: 23 },
  primary: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#c6f36c',
    borderRadius: 10,
    overflow: 'hidden',
  },
  primaryText: { color: '#102013', fontWeight: '800', fontSize: 13.5 },
  dividerGroup: {
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#293848',
  },
  sectionTitle: { color: '#f1f5f9', fontWeight: '800', fontSize: 16.5 },
  pressed: { opacity: 0.7 },
});

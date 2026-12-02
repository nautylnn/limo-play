import type { ScrollViewProps } from 'react-native';
import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchLatestFeed } from '../api';
import type { LatestFeed, LatestSource, MediaCard, MediaType } from '../types';

const STATUS: Record<LatestSource['status'], string> = {
  pending: 'Đang đồng bộ lần đầu',
  ready: 'Đã đồng bộ',
  partial: 'Một số nguồn chưa cập nhật được',
  stale: 'Đang hiển thị dữ liệu lần tải trước',
  error: 'Chưa tải được dữ liệu từ nguồn',
  disabled: 'Nguồn chưa được cấu hình trên backend',
};
const SOURCES: ReadonlyArray<{ kind: MediaType; label: string }> = [
  { kind: 'article', label: 'Tin tức · VnExpress, Thanh Niên, Tuổi Trẻ' },
  { kind: 'youtube', label: 'Video · Kênh YouTube theo dõi' },
  { kind: 'spotify', label: 'Nhạc · YouTube Music phổ biến' },
];

function publishedLabel(value: string | null, language: string) {
  if (!value) return undefined;
  if (!value.includes('T')) return value.split('-').reverse().join('/');
  return new Date(value).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-GB');
}

type Props = { onScroll?: ScrollViewProps['onScroll'];  onBack: () => void; renderCard: (card: MediaCard, published?: string) => ReactNode };

export function LatestScreen({ onScroll, onBack, renderCard }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const [feed, setFeed] = useState<LatestFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    try {
      const next = await fetchLatestFeed();
      if (mounted.current) { setFeed(next); setFailed(false); }
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      pending.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    function schedule(state: string) {
      clearInterval(timer);
      if (state === 'active') {
        void refresh();
        timer = setInterval(refresh, 30_000);
      }
    }
    schedule(AppState.currentState ?? 'active');
    const listener = AppState.addEventListener('change', schedule);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [refresh]);

  return <ScrollView onScroll={onScroll} scrollEventThrottle={32} style={styles.scroll} contentContainerStyle={styles.page}
    refreshControl={<RefreshControl refreshing={refreshing && !!feed} onRefresh={refresh} colors={['#406b31']} />}>
    <Pressable accessibilityRole="button" style={styles.back} onPress={onBack}>
      <Text style={styles.link}>‹ Discover</Text>
    </Pressable>
    <Text accessibilityRole="header" style={styles.heading}>{t('Mới cập nhật', 'Latest updates')}</Text>
    <Text style={styles.muted}>
      {feed?.checkedAt ? `${t('Backend kiểm tra lúc', 'Backend checked at')} ${publishedLabel(feed.checkedAt, language)}` : t('Nội dung từ các nguồn đang theo dõi', 'Items from followed sources')}
    </Text>
    {feed && <Text style={styles.muted}>{t('Chu kỳ kiểm tra nguồn khoảng', 'Source polling interval: about')} {feed.pollSeconds} {t('giây.', 'seconds.')}</Text>}
    {failed && <Pressable accessibilityRole="button" style={styles.back} onPress={refresh}>
      <Text style={styles.link}>
        {feed ? t('Mất kết nối · Đang hiển thị lần tải trước. Thử lại', 'Connection lost · Showing previous snapshot. Retry') : t('Không kết nối được backend. Thử lại', 'Cannot reach backend. Retry')}
      </Text>
    </Pressable>}
    {!feed && !failed && <ActivityIndicator accessibilityLabel={t('Đang tải', 'Loading')} color={palette.accentIcon} />}
    {feed && SOURCES.map(({ kind, label }) => {
      const source = feed.sources[kind];
      return <View key={kind} style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{t(label, { article: 'News · VnExpress, Thanh Niên, Tuổi Trẻ', youtube: 'Video · Followed YouTube channels', spotify: 'Music · Popular YouTube Music' }[kind])}</Text>
        <Text style={styles.muted}>
          {t(STATUS[source.status], { pending: 'First sync pending', ready: 'Synced', partial: 'Some sources could not refresh', stale: 'Showing previous data', error: 'Could not load source', disabled: 'Source not configured on backend' }[source.status])}
          {source.lastSuccessAt ? ` · ${t('Lần thành công gần nhất', 'Last success')} ${publishedLabel(source.lastSuccessAt, language)}` : ''}
        </Text>
        {source.status === 'ready' && !source.items.length && <Text style={styles.muted}>{t('Nguồn chưa có mục để hiển thị.', 'No items available from this source.')}</Text>}
        <View style={styles.cards}>{source.items.map(({ card, publishedAt }) => renderCard(card, publishedLabel(publishedAt, language)))}</View>
      </View>;
    })}
  </ScrollView>;
}

const baseStyles = StyleSheet.create({
  scroll: { flex: 1 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 12 },
  back: { minHeight: 48, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { color: '#c6f36c', fontSize: 14, fontWeight: '700' },
  heading: { color: '#f1f5f9', fontSize: 24, fontWeight: '800' },
  muted: { color: '#b7c7d6', fontSize: 13 },
  section: { gap: 8, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#526778' },
  sectionTitle: { color: '#f1f5f9', fontSize: 16, fontWeight: '800' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});

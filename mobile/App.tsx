import { MediaTile } from './src/content/MediaTile';
import { matchesBudget, TimeBudget } from './src/content/duration';
import { UiProvider, usePaletteStyles, useUi } from './src/ui/UiProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { fetchFeed } from './src/api';
import { DEMO_FEED } from './src/demoData';
import { HubApp } from './src/content/HubApp';
import type { CatalogDestination, Destination } from './src/content/HubApp';
import { LatestScreen } from './src/content/LatestScreen';
import { TopicExplorer, useTopicExplorer } from './src/content/TopicExplorer';
import { useCategorySearch } from './src/content/useCategorySearch';
import type { MediaCard, MediaType } from './src/types';

const category: Record<MediaType, { title: string; source: string; action: string; icon: string }> = {
  article: { title: 'Tin tức', source: 'VnExpress', action: 'Đọc tin', icon: '▤' },
  spotify: { title: 'Nhạc', source: 'Spotify', action: 'Mở Spotify', icon: '♫' },
  youtube: { title: 'Video', source: 'YouTube', action: 'Xem video', icon: '▷' },
};

const mediaTypes: MediaType[] = ['article', 'spotify', 'youtube'];
const searchHints: Record<MediaType, string> = {
  article: 'Chủ đề hoặc tiêu đề bài báo',
  spotify: 'Tên bài hát, nghệ sĩ hoặc playlist',
  youtube: 'Tên video hoặc tên kênh',
};

const searchScope = {
  provider: 'Kết quả từ',
  rss: 'Tìm trong tin RSS gần đây từ',
  demo: 'Đang tìm trong dữ liệu mẫu của',
  catalog: 'Không kết nối được với dịch vụ tìm kiếm. Đang tìm trong danh mục hiện có của',
};

async function openProviderSearch(kind: 'youtube' | 'spotify', query: string) {
  const keyword = encodeURIComponent(query.trim().replace(/\s+/g, ' '));
  const url = kind === 'youtube'
    ? `https://www.youtube.com/results?search_query=${keyword}`
    : `https://open.spotify.com/search/${keyword}`;
  try {
    await openBrowserAsync(url);
  } catch {
    Alert.alert('Không thể mở tìm kiếm', 'Kiểm tra kết nối mạng và thử lại.');
  }
}

type OpenContent = (item: MediaCard) => Promise<void>;

function AppContent() {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const [feed, setFeed] = useState(DEMO_FEED);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const pending = useRef(false);
  const categoryTitle = (kind: MediaType) => ({ article: t('Tin tức', 'News'), spotify: t('Nhạc', 'Music'), youtube: 'Video' })[kind];
  const search = useCategorySearch();
  const topics = useTopicExplorer();
  const [latestOpen, setLatestOpen] = useState(false);
  const [budget, setBudget] = useState<TimeBudget>(null);

  function backFromDiscover() {
    if (!latestOpen) return topics.back();
    setLatestOpen(false);
    return true;
  }

  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    try {
      setFeed(await fetchFeed());
      setFetchFailed(false);
    } catch {
      setFetchFailed(true);
    } finally {
      pending.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const renderCatalog = ({ destination, onSelect, onOpen, onScroll }: {
    destination: CatalogDestination;
    onSelect: (destination: Destination) => void;
    onOpen: OpenContent;
    onScroll?: import('react-native').ScrollViewProps['onScroll'];
  }) => {
    const discover = destination === 'discover';
    if (discover && latestOpen) {
      return <LatestScreen onScroll={onScroll} onBack={backFromDiscover}
        renderCard={(item, published) => <MediaTile key={item.id} item={item} onOpen={onOpen} published={published} />} />;
    }
    if (discover && topics.open) {
      return <TopicExplorer onScroll={onScroll} explorer={topics} openProvider={openProviderSearch}
        renderCard={item => <MediaTile key={item.id} item={item} onOpen={onOpen} />} />;
    }
    const types = discover ? mediaTypes : [destination];
    const summary = fetchFailed
      ? (feed.demoMode ? t('Đang hiển thị nội dung mẫu. Kéo xuống để thử lại.', 'Showing sample content. Pull down to retry.') : t('Đang hiển thị nội dung đã tải. Kéo xuống để thử lại.', 'Showing previously loaded content. Pull down to retry.'))
      : feed.demoMode ? t('Có nội dung mẫu', 'Contains sample content') : t('Kéo xuống để cập nhật', 'Pull down to refresh');
    const draft = discover ? '' : search.drafts[destination] ?? '';
    const result = discover ? undefined : search.results[destination];
    const searchDisabled = draft.trim().length < 2 || result?.status === 'loading';
    const getCards = (type: MediaType) => feed.sections.filter(section => section.mediaType === type).flatMap(section => section.items);
    const submit = () => {
      if (discover || searchDisabled) return;
      Keyboard.dismiss();
      void search.submit(destination, draft, getCards(destination));
    };

    return <ScrollView key={destination} style={styles.scroll} contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={32}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#c6f36c" colors={['#406b31']} />}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.heading}>{discover ? t('Hôm nay bạn muốn gì?', 'What would you like today?') : categoryTitle(destination)}</Text>
        {!result && <Text accessibilityLiveRegion="polite" style={styles.subtitle}>{summary}</Text>}
      </View>

      <View style={styles.timeFilters}>
        {([3, 5, 10] as const).map(minutes => <Pressable key={minutes} accessibilityRole="button"
          accessibilityLabel={t(`${minutes} phút`, `${minutes} minutes`)} accessibilityHint={t('Chạm lần nữa để bỏ lọc', 'Tap again to clear the filter')}
          accessibilityState={{ selected: budget === minutes }} onPress={() => setBudget(old => old === minutes ? null : minutes)}
          android_ripple={{ color: palette.border }} style={[styles.timeChip, budget === minutes && { backgroundColor: palette.accent }]}>
          <Text style={{ color: budget === minutes ? palette.accentText : palette.text, fontWeight: '800' }}>{minutes} {t('phút', 'min')}</Text>
        </Pressable>)}
      </View>
      {budget !== null && <Text style={styles.subtitle}>{t('Thời lượng đã biết; bài báo tính theo tóm tắt RSS. Chạm lại để bỏ lọc.', 'Known durations only; news uses RSS summary estimates. Tap again to clear.')}</Text>}
      {fetchFailed && <Pressable accessibilityRole="button" onPress={refresh} style={styles.seeAll}><Text style={styles.seeAllText}>{t('↻ Thử lại', '↻ Retry')}</Text></Pressable>}

      {discover && <Pressable accessibilityRole="button" onPress={topics.show}
        style={({ pressed }) => [styles.topicEntry, pressed && styles.pressed]}>
        <Text style={styles.seeAllText}>{t('Chủ đề nổi bật ›', 'Featured topics ›')}</Text>
        <Text style={styles.subtitle}>{t('Tìm tin, video và nhạc theo cùng một chủ đề', 'Find news, video and music for one topic')}</Text>
      </Pressable>}
      {discover && <Pressable accessibilityRole="button" onPress={() => setLatestOpen(true)}
        style={({ pressed }) => [styles.topicEntry, pressed && styles.pressed]}>
        <Text style={styles.seeAllText}>{t('Mới cập nhật ›', 'Latest updates ›')}</Text>
        <Text style={styles.subtitle}>{t('Tin mới, video và nhạc từ các nguồn theo dõi', 'New items from followed sources')}</Text>
      </Pressable>}
      {discover && <Pressable accessibilityRole="button" onPress={() => onSelect('game')}
        style={({ pressed }) => [styles.topicEntry, pressed && styles.pressed]}>
        <Text style={styles.seeAllText}>{t('Game · Xếp khối nhanh ›', 'Game · Quick Blocks ›')}</Text>
        <Text style={styles.subtitle}>{t('Xem danh mục game chơi offline', 'Browse offline games')}</Text>
      </Pressable>}

      {!discover && <View style={styles.search}>
        <View style={styles.searchField}>
          <TextInput
            accessibilityLabel={t(`Tìm trong ${categoryTitle(destination)}`, `Search ${categoryTitle(destination)}`)}
            placeholder={t(searchHints[destination], { article: 'Topic or headline', spotify: 'Track, artist or playlist', youtube: 'Video or channel name' }[destination])}
            placeholderTextColor={palette.muted}
            style={styles.searchInput}
            value={draft}
            maxLength={100}
            autoCapitalize="none"
            returnKeyType="search"
            onChangeText={text => search.edit(destination, text)}
            onSubmitEditing={submit}
          />
          {!!draft && <Pressable accessibilityRole="button" accessibilityLabel={t('Xóa từ khóa', 'Clear search')}
            onPress={() => search.edit(destination, '')} style={styles.clearSearch}>
            <Text style={styles.clearSearchText}>×</Text>
          </Pressable>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Tìm kiếm', 'Search')}
          accessibilityState={{ disabled: searchDisabled, busy: result?.status === 'loading' }}
          disabled={searchDisabled} onPress={submit}
          style={({ pressed }) => [styles.searchButton, (pressed || searchDisabled) && styles.pressed]}>
          <Text style={styles.searchButtonText}>{t('Tìm', 'Search')}</Text>
        </Pressable>
      </View>}

      {!discover && result?.status === 'loading' && <View style={styles.searchStatus}>
        <ActivityIndicator color={palette.accentIcon} />
        <Text style={styles.subtitle} accessibilityLiveRegion="polite">{t('Đang tìm kiếm…', 'Searching…')}</Text>
      </View>}
      {!discover && result?.status === 'ready' && <View>
        <Text style={styles.subtitle} accessibilityLiveRegion="polite">
          {`${t(searchScope[result.scope], { provider: 'Results from', rss: 'Recent RSS results from', demo: 'Searching sample data for', catalog: 'Search unavailable; local catalogue results for' }[result.scope])} ${category[destination].source} · ${result.items.length} ${t('kết quả', 'results')}`}
        </Text>
        {destination !== 'article' && (result.scope !== 'provider' || !result.items.length) &&
          <Pressable accessibilityRole="button" style={styles.seeAll}
            onPress={() => { void openProviderSearch(destination, draft); }}>
            <Text style={styles.seeAllText}>{t('Tìm trên', 'Search on')} {category[destination].source} ↗</Text>
          </Pressable>}
      </View>}

      {types.map(type => {
        if (result?.status === 'loading') return null;
        const items = result?.status === 'ready' ? result.items : getCards(type);
        const eligible = items.filter(item => matchesBudget(item, budget));
        const visible = eligible.slice(0, discover ? 3 : 10);
        return <View key={type} style={styles.section}>
          {discover && <View style={styles.sectionHeading}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>{categoryTitle(type)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Xem tất cả ', 'See all ') + categoryTitle(type)}
              onPress={() => onSelect(type)} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
              <Text style={styles.seeAllText}>{t('Xem tất cả ›', 'See all ›')}</Text>
            </Pressable>
          </View>}
          {visible.length ? <View style={styles.cards}>
            {visible.map(item => <MediaTile key={item.id + item.imageUrl} item={item} onOpen={onOpen} />)}
          </View> : <Text style={styles.empty}>{result
            ? t('Không có kết quả trong nguồn này. Thử từ khóa khác.', 'No results in this source. Try another query or clear the time filter.')
            : refreshing ? t('Đang tải nội dung…', 'Loading content…') : t('Chưa có nội dung. Kéo xuống để cập nhật.', 'No eligible content. Clear the time filter or pull down to refresh.')}</Text>}
        </View>;
      })}
    </ScrollView>;
  };

  return <SafeAreaView style={styles.app}>
      <HubApp items={feed.sections.flatMap(section => section.items)} renderCatalog={renderCatalog} onDiscoverBack={backFromDiscover} />
    </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><UiProvider><AppContent /></UiProvider></SafeAreaProvider>;
}

const baseStyles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#0b1119' },
  scroll: { flex: 1 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 16 },
  timeFilters: { flexDirection: 'row', gap: 8 },
  timeChip: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#121c28', borderWidth: 1, borderColor: '#2b3b49', overflow: 'hidden' },
  intro: { gap: 5 },
  topicEntry: { minHeight: 56, justifyContent: 'center', gap: 4, padding: 12, backgroundColor: '#121c28', borderColor: '#526778', borderWidth: 1, borderRadius: 12 },
  heading: { fontSize: 24, fontWeight: '800', color: '#f1f5f9' },
  subtitle: { fontSize: 13, color: '#b7c7d6' },
  search: { flexDirection: 'row', gap: 8 },
  searchField: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#526778', backgroundColor: '#121c28', borderRadius: 12 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, color: '#f1f5f9', paddingHorizontal: 12, fontSize: 15 },
  clearSearch: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  clearSearchText: { color: '#f1f5f9', fontSize: 22 },
  searchButton: { minWidth: 48, minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#c6f36c' },
  searchButtonText: { color: '#102013', fontWeight: '800' },
  searchStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { gap: 8 },
  sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  sectionTitle: { color: '#f1f5f9', fontWeight: '800', fontSize: 18 },
  seeAll: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  seeAllText: { color: '#c6f36c', fontWeight: '700', fontSize: 13 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  empty: { padding: 16, borderRadius: 14, backgroundColor: '#121c28', color: '#b7c7d6' },
  pressed: { opacity: 0.68 },
});

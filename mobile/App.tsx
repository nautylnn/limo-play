import { MediaTile } from './src/content/MediaTile';
import { parsePairingLink } from './src/ui/pairing';
import { matchesBudget, TimeBudget } from './src/content/duration';
import { ServiceCategoryFooter, ServiceLauncherDock } from './src/content/ServiceLauncher';
import { AccountProvider, useAccount } from './src/ui/AccountProvider';
import { AccountPanel } from './src/ui/AccountPanel';
import { ALL_CATEGORY, DEFAULT_CATALOG, NEWS_CATEGORIES, defaultCategory, musicCategory } from './src/ui/catalogOptions';
import type { CatalogOptions } from './src/ui/catalogOptions';
import { UiProvider, usePaletteStyles, useUi } from './src/ui/UiProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { activeBaseUrl, fetchCatalogOptions, fetchFeed, isLocalBackendEnabled, testServerConnection } from './src/api';
import { DEMO_FEED } from './src/demoData';
import { HubApp } from './src/content/HubApp';
import type { CatalogDestination, Destination } from './src/content/HubApp';
import { LatestScreen } from './src/content/LatestScreen';
import { TopicExplorer, useTopicExplorer } from './src/content/TopicExplorer';
import { useCategorySearch } from './src/content/useCategorySearch';
import type { MediaCard, MediaType } from './src/types';

const category: Record<MediaType, { title: string; source: string; action: string; icon: string }> = {
  article: { title: 'Tin tức', source: 'Báo điện tử', action: 'Đọc tin', icon: '▤' },
  spotify: { title: 'Nhạc', source: 'YouTube Music', action: 'Mở YT Music', icon: '♫' },
  youtube: { title: 'Video', source: 'YouTube', action: 'Xem video', icon: '▷' },
};

const mediaTypes: MediaType[] = ['article', 'spotify', 'youtube'];
const searchHints: Record<MediaType, string> = {
  article: 'Chủ đề hoặc tiêu đề VnExpress, Thanh Niên, Tuổi Trẻ',
  spotify: 'Tên bài hát, nghệ sĩ hoặc MV trên YouTube Music',
  youtube: 'Tên video hoặc tên kênh YouTube',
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
    : `https://music.youtube.com/search?q=${keyword}`;
  try {
    await openBrowserAsync(url);
  } catch {
    Alert.alert('Không thể mở tìm kiếm', 'Kiểm tra kết nối mạng và thử lại.');
  }
}

type OpenContent = (item: MediaCard) => Promise<void>;


function buildWebsiteSearchUrl(kind: MediaType, query: string, newsSource: string = 'all'): { url: string; title: string } {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  if (/^https:\/\//i.test(trimmed)) {
    return { url: trimmed, title: trimmed };
  }
  const keyword = encodeURIComponent(trimmed);
  if (kind === 'youtube') {
    return { url: `https://m.youtube.com/results?search_query=${keyword}`, title: `YouTube: ${trimmed}` };
  }
  if (kind === 'spotify') {
    return { url: `https://music.youtube.com/search?q=${keyword}`, title: `YouTube Music: ${trimmed}` };
  }
  if (newsSource === 'thanhnien') {
    return { url: `https://thanhnien.vn/tim-kiem.htm?keywords=${keyword}`, title: `Thanh Niên: ${trimmed}` };
  }
  if (newsSource === 'tuoitre') {
    return { url: `https://tuoitre.vn/tim-kiem.htm?keywords=${keyword}`, title: `Tuổi Trẻ: ${trimmed}` };
  }
  return { url: `https://timkiem.vnexpress.net/?q=${keyword}`, title: `VnExpress: ${trimmed}` };
}

function matchesNewsSource(card: MediaCard, filter: string): boolean {
  if (filter === 'all') return true;
  const host = card.webUrl.toLowerCase();
  if (filter === 'vnexpress') return host.includes('vnexpress.net');
  if (filter === 'thanhnien') return host.includes('thanhnien.vn');
  return host.includes('tuoitre.vn');
}

function matchesVideoCategory(card: MediaCard, filter: string): boolean {
  if (filter === 'all') return true;
  if (card.category) return card.category === filter;
  return filter === 'news';
}

function AppContent() {
  const styles = usePaletteStyles(baseStyles);
  const { width, fontScale } = useWindowDimensions();
  const twoColumns = width >= 880 && fontScale <= 1.25;
  const { t, language, colors: palette, prefsReady, serverUrl, setServerUrl } = useUi();
  const profile = useAccount()?.profile;
  const [catalogue, setCatalogue] = useState<{ server: string; options: CatalogOptions } | null>(null);
  const activeServer = isLocalBackendEnabled() ? '' : activeBaseUrl();
  const options = catalogue?.server === activeServer ? catalogue.options : DEFAULT_CATALOG;
  const [feed, setFeed] = useState(DEMO_FEED);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const pending = useRef<{ server: string; id: number } | null>(null);
  const requestId = useRef(0);
  const catalogueOffsets = useRef<Partial<Record<CatalogDestination, number>>>({});
  const pairingOpen = useRef(false);
  const pairingInitialLinkHandled = useRef(false);
  const categoryTitle = (kind: MediaType) => ({ article: t('Tin tức', 'News'), spotify: t('Nhạc', 'Music'), youtube: 'Video' })[kind];
  const search = useCategorySearch();
  const topics = useTopicExplorer();
  const [latestOpen, setLatestOpen] = useState(false);
  const [budget, setBudget] = useState<TimeBudget>(null);
  const [selection, setSelection] = useState<{ kind: MediaType; id: string } | null>(null);
  const saved = profile?.preferences;
  const newsSource = defaultCategory(NEWS_CATEGORIES, selection?.kind === 'article' ? selection.id : saved?.news);
  const videoCategory = defaultCategory(options.videoCategories, selection?.kind === 'youtube' ? selection.id : saved?.video);
  const musicFilter = defaultCategory(options.musicCategories, selection?.kind === 'spotify' ? selection.id : saved?.music);
  const clearSelection = useCallback(() => setSelection(null), []);
  useEffect(clearSelection, [clearSelection, saved?.news, saved?.video, saved?.music]);

  function backFromDiscover() {
    if (!latestOpen) return topics.back();
    setLatestOpen(false);
    return true;
  }

  const refresh = useCallback(async (force = false) => {
    const server = isLocalBackendEnabled() ? '' : activeBaseUrl();
    if (pending.current?.server === server) return;
    const id = ++requestId.current;
    pending.current = { server, id };
    setRefreshing(true);
    try {
      const [next, nextOptions] = await Promise.all([
        fetchFeed(force), fetchCatalogOptions().catch(() => null),
      ]);
      if (pending.current?.id !== id) return;
      setFeed(next);
      if (nextOptions) setCatalogue({ server, options: nextOptions });
      setFetchFailed(false);
    } catch {
      if (pending.current?.id === id) setFetchFailed(true);
    } finally {
      if (pending.current?.id === id) {
        pending.current = null;
        setRefreshing(false);
        setInitialLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    void refresh();
  }, [prefsReady, refresh, serverUrl]);

  useEffect(() => {
    if (!prefsReady) return;
    let alive = true;
    function offerPairing(url: string) {
      if (!alive || pairingOpen.current || !url.startsWith('limoplay://pair')) return;
      const server = parsePairingLink(url);
      if (!server) {
        Alert.alert(t('Mã kết nối không hợp lệ', 'Invalid connection link'));
        return;
      }
      pairingOpen.current = true;
      Alert.alert(
        t('Kết nối máy chủ Limo Play?', 'Connect to Limo Play server?'),
        server + '\n\n' + (server.startsWith('http:')
          ? t('Kết nối HTTP trên Wi-Fi riêng. Chỉ xác nhận nếu bạn tạo mã này trên laptop của mình.',
              'HTTP on private Wi-Fi. Confirm only if you generated this code on your own laptop.')
          : t('Chỉ xác nhận máy chủ bạn tin cậy.', 'Confirm only a server you trust.')),
        [
          { text: t('Hủy', 'Cancel'), style: 'cancel', onPress: () => { pairingOpen.current = false; } },
          { text: t('Kết nối', 'Connect'), onPress: async () => {
            const result = await testServerConnection(server);
            pairingOpen.current = false;
            if (result.ok && result.service === 'Limo Play API') {
              setServerUrl(server);
              if (serverUrl === server) void refresh();
            } else {
              Alert.alert(t('Không kết nối được', 'Could not connect'),
                t('Kiểm tra Docker và Wi-Fi rồi mở lại mã kết nối.', 'Check Docker and Wi-Fi, then open the pairing link again.'));
            }
          } },
        ],
        { cancelable: true, onDismiss: () => { pairingOpen.current = false; } },
      );
    }

    const subscription = Linking.addEventListener('url', ({ url }) => offerPairing(url));
    if (!pairingInitialLinkHandled.current) {
      void Linking.getInitialURL().then((url) => {
        if (alive) {
          pairingInitialLinkHandled.current = true;
          if (url) offerPairing(url);
        }
      }).catch(() => {});
    }
    return () => { alive = false; subscription.remove(); };
  }, [prefsReady, refresh, serverUrl, setServerUrl, t]);

  useEffect(() => {
    if (!prefsReady) return;
    const intervalMs = Math.max(60, feed.refreshIntervalSeconds ?? 300) * 1000;
    let timer: ReturnType<typeof setInterval> | undefined;
    function schedule(state: string) {
      if (timer) clearInterval(timer);
      if (state === 'active') {
        timer = setInterval(() => { void refresh(true); }, intervalMs);
      }
    }
    schedule(AppState.currentState ?? 'active');
    const listener = AppState.addEventListener('change', (state) => {
      schedule(state);
      if (state === 'active') void refresh();
    });
    return () => {
      if (timer) clearInterval(timer);
      listener.remove();
    };
  }, [prefsReady, feed.refreshIntervalSeconds, refresh]);

  if (!prefsReady || (!initialLoaded && refreshing)) {
    return (
      <SafeAreaView style={styles.splashRoot}>
        <View style={styles.splashCenter}>
          <Image source={require('./assets/icon.png')} style={styles.splashBadge} contentFit="cover" accessible={false} />
          <Text style={styles.splashBrand}>Limo Play</Text>
          <ActivityIndicator size="large" color={palette.accentIcon} style={{ marginTop: 8 }} />
          <Text style={styles.splashText}>
            {serverUrl
              ? t('Đang kết nối máy chủ Docker…', 'Connecting to Docker server…')
              : t('Đang tải nội dung từ Internet…', 'Loading content from the internet…')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const renderCatalog = ({ destination, onSelect, onOpen, onOpenService, onScroll, resumeTitle, onResume }: {
    destination: CatalogDestination;
    onSelect: (destination: Destination) => void;
    onOpen: OpenContent;
    onOpenService: (service: MediaType, url?: string, title?: string) => void;
    onScroll?: import('react-native').ScrollViewProps['onScroll'];
    resumeTitle?: string;
    onResume?: () => void;
  }) => {
    const discover = destination === 'discover';
    if (discover && latestOpen) {
      return (
        <LatestScreen
          onScroll={onScroll}
          onBack={backFromDiscover}
          renderCard={(item, published) => <MediaTile key={item.id} item={item} onOpen={onOpen} published={published} />}
        />
      );
    }
    if (discover && topics.open) {
      return (
        <TopicExplorer
          onScroll={onScroll}
          explorer={topics}
          openProvider={openProviderSearch}
          renderCard={(item) => <MediaTile key={item.id} item={item} onOpen={onOpen} />}
        />
      );
    }
    const types = discover ? mediaTypes : [destination];
    const draft = discover ? '' : search.drafts[destination] ?? '';
    const result = discover ? undefined : search.results[destination];
    const searchDisabled = draft.trim().length < 2 || result?.status === 'loading';
    const getCards = (type: MediaType) => feed.sections.filter((section) => section.mediaType === type).flatMap((section) => section.items);
    const submit = () => {
      if (discover || searchDisabled) return;
      Keyboard.dismiss();
      const target = buildWebsiteSearchUrl(destination, draft, newsSource);
      onOpenService(destination, target.url, target.title);
    };

    return (
      <CatalogueScroll
        key={destination}
        initialOffset={catalogueOffsets.current[destination] ?? 0}
        style={styles.scroll}
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        onScroll={(event) => {
          catalogueOffsets.current[destination] = Math.max(0, event.nativeEvent.contentOffset.y);
          onScroll?.(event);
        }}
        scrollEventThrottle={32}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(true); }} tintColor={palette.accentIcon} colors={['#406b31']} />}
      >
        <View style={[styles.intro, discover && styles.discoverHero]}>
          <Text accessibilityRole="header" style={styles.heading}>
            {discover ? t('Bạn có bao nhiêu phút?', 'How much time do you have?') : categoryTitle(destination)}
          </Text>
          {discover && <Text style={styles.subtitle}>{t('Chọn thời lượng để tìm tin, nhạc và video phù hợp.', 'Choose a time limit for news, music and video.')}</Text>}
          <View style={styles.timeFilters}>
            {([3, 5, 10] as const).map((minutes) => (
              <View
                key={minutes}
                style={[
                  styles.timeChipWrap,
                  budget === minutes && { backgroundColor: palette.accent, borderColor: palette.accent },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(`${minutes} phút`, `${minutes} minutes`)}
                  accessibilityHint={t('Chạm lần nữa để bỏ lọc', 'Tap again to clear the filter')}
                  accessibilityState={{ selected: budget === minutes }}
                  onPress={() => setBudget((old) => (old === minutes ? null : minutes))}
                  android_ripple={{ color: palette.border, borderless: false }}
                  style={styles.timeChip}
                >
                  <Text style={{ color: budget === minutes ? palette.accentText : palette.text, fontWeight: '800', fontSize: 13 }}>
                    {minutes} {t('phút', 'min')}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
          {budget !== null && (
            <Text style={styles.subtitle}>
              {t('Thời lượng đã biết; bài báo tính theo tóm tắt RSS. Chạm lại để bỏ lọc.', 'Known durations only; news uses RSS summary estimates. Tap again to clear.')}
            </Text>
          )}
        </View>

        {fetchFailed && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>
              {serverUrl
                ? t('Không thể kết nối máy chủ Docker', 'Cannot connect to Docker server')
                : t('Không thể tải dữ liệu mới', 'Failed to refresh catalog')}
            </Text>
            <Text style={styles.errorDesc}>
              {serverUrl
                ? t(
                    `Máy chủ ${serverUrl} không phản hồi. Hãy kiểm tra Wi-Fi / Docker rồi thử lại, hoặc chuyển nhanh sang chế độ độc lập trên điện thoại.`,
                    `Docker server (${serverUrl}) is unreachable. Check Wi-Fi / Docker and retry, or switch back to standalone on-device mode.`,
                  )
                : t('Đang hiển thị nội dung hiện có. Kiểm tra mạng rồi thử lại.', 'Showing cached content. Check Wi-Fi and retry.')}
            </Text>
            <View style={styles.errorActions}>
              <View style={styles.retryBtnWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { void refresh(true); }}
                  android_ripple={{ color: palette.border, borderless: false }}
                  style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.retryText}>↻ {t('Thử lại', 'Retry')}</Text>
                </Pressable>
              </View>
              {Boolean(serverUrl) && (
                <View style={styles.standaloneBtnWrap}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setFetchFailed(false);
                      setServerUrl('');
                    }}
                    android_ripple={{ color: 'rgba(0,0,0,0.16)', borderless: false }}
                    style={({ pressed }) => [styles.standaloneBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.standaloneText}>{t('Dùng chế độ độc lập', 'Switch to standalone')}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        )}

        {onResume && resumeTitle && (
          <Pressable accessibilityRole="button" onPress={onResume} style={styles.topicEntry}>
            <Text style={styles.seeAllText}>{t('Tiếp tục ›', 'Continue ›')}</Text>
            <Text numberOfLines={2} style={styles.resumeTitle}>{resumeTitle}</Text>
          </Pressable>
        )}
        {discover && <ServiceLauncherDock onOpenService={onOpenService} />}
        {discover && (
          <View style={styles.discoverActions}>
            <Pressable accessibilityRole="button" onPress={topics.show} style={({ pressed }) => [styles.discoverAction, pressed && styles.pressed]}>
              <Text style={styles.seeAllText}>{t('Chủ đề nổi bật ›', 'Featured topics ›')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setLatestOpen(true)} style={({ pressed }) => [styles.discoverAction, pressed && styles.pressed]}>
              <Text style={styles.seeAllText}>{t('Mới cập nhật ›', 'Latest updates ›')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onSelect('game')} style={({ pressed }) => [styles.discoverAction, pressed && styles.pressed]}>
              <Text style={styles.seeAllText}>{t('Game · Xếp khối nhanh ›', 'Game · Quick Blocks ›')}</Text>
            </Pressable>
          </View>
        )}

        {!discover && (
          <View style={styles.search}>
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
                onChangeText={(text) => search.edit(destination, text)}
                onSubmitEditing={submit}
              />
              {!!draft && (
                <Pressable accessibilityRole="button" accessibilityLabel={t('Xóa từ khóa', 'Clear search')} onPress={() => search.edit(destination, '')} style={styles.clearSearch}>
                  <Text style={styles.clearSearchText}>×</Text>
                </Pressable>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Tìm kiếm', 'Search')}
              accessibilityState={{ disabled: searchDisabled, busy: result?.status === 'loading' }}
              disabled={searchDisabled}
              onPress={submit}
              style={({ pressed }) => [styles.searchButton, (pressed || searchDisabled) && styles.pressed]}
            >
              <Text style={styles.searchButtonText}>{t('Tìm', 'Search')}</Text>
            </Pressable>
          </View>
        )}

        {!discover && result?.status === 'loading' && (
          <View style={styles.searchStatus}>
            <ActivityIndicator color={palette.accentIcon} />
            <Text style={styles.subtitle} accessibilityLiveRegion="polite">{t('Đang tìm kiếm…', 'Searching…')}</Text>
          </View>
        )}
        {!discover && result?.status === 'ready' && (
          <View>
            <Text style={styles.subtitle} accessibilityLiveRegion="polite">
              {`${t(searchScope[result.scope], { provider: 'Results from', rss: 'Recent RSS results from', demo: 'Searching sample data for', catalog: 'Search unavailable; local catalogue results for' }[result.scope])} ${category[destination].source} · ${result.items.length} ${t('kết quả', 'results')}`}
            </Text>
            {destination !== 'article' && (result.scope !== 'provider' || !result.items.length) && (
              <Pressable accessibilityRole="button" style={styles.seeAll} onPress={() => { void openProviderSearch(destination, draft); }}>
                <Text style={styles.seeAllText}>{t('Tìm trên', 'Search on')} {category[destination].source} ↗</Text>
              </Pressable>
            )}
          </View>
        )}

        {!discover && (
          <View style={styles.filterRow}>
            {[ALL_CATEGORY, ...(destination === 'article' ? NEWS_CATEGORIES :
              destination === 'youtube' ? options.videoCategories : options.musicCategories)].map(choice => {
              const selected = choice.id === (destination === 'article' ? newsSource :
                destination === 'youtube' ? videoCategory : musicFilter);
              return (
                <View key={choice.id} style={[
                  styles.filterChipWrap,
                  selected && { backgroundColor: palette.accent, borderColor: palette.accent },
                ]}>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected }}
                    onPress={() => setSelection({ kind: destination, id: choice.id })}
                    android_ripple={{ color: palette.border, borderless: false }} style={styles.filterChip}>
                    <Text style={[styles.filterChipText, selected && { color: palette.accentText }]}>
                      {language === 'vi' ? choice.labelVi : choice.labelEn}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        {types.map((type) => {
          if (result?.status === 'loading') return null;
          const rawItems = result?.status === 'ready' ? result.items : getCards(type);
          const categoryFiltered = discover
            ? rawItems
            : type === 'youtube'
              ? rawItems.filter((item) => matchesVideoCategory(item, videoCategory))
              : type === 'article'
                ? rawItems.filter((item) => matchesNewsSource(item, newsSource))
                : rawItems.filter((item) => musicFilter === 'all' ||
                  musicCategory(item.categoryId, item.category, item.badge) === musicFilter);
          const eligible = categoryFiltered.filter((item) => matchesBudget(item, budget));
          const visible = eligible.slice(0, discover ? 3 : 30);
          const musicGroups = new Map<string, MediaCard[]>();
          if (!discover && type === 'spotify') {
            for (const item of visible) {
              const id = musicCategory(item.categoryId, item.category, item.badge);
              const group = musicGroups.get(id) ?? [];
              group.push(item);
              musicGroups.set(id, group);
            }
          }
          return (
            <View key={type} style={styles.section}>
              {discover && (
                <View style={styles.sectionHeading}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>{categoryTitle(type)}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('Xem tất cả ', 'See all ') + categoryTitle(type)} onPress={() => onSelect(type)} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
                    <Text style={styles.seeAllText}>{t('Xem tất cả ›', 'See all ›')}</Text>
                  </Pressable>
                </View>
              )}
              {visible.length ? (
                musicGroups.size > 0 ? (
                  <View style={{ gap: 12 }}>
                    {[...musicGroups].map(([id, cards]) => {
                      const group = options.musicCategories.find(item => item.id === id);
                      return (
                        <View key={id} style={styles.cards}>
                          {group && <Text style={styles.subGroupTitle}>{language === 'vi' ? group.labelVi : group.labelEn}</Text>}
                          {cards.map((item) => <MediaTile key={item.id + item.imageUrl} item={item} onOpen={onOpen} compactColumn={twoColumns} />)}
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.cards}>
                    {visible.map((item) => <MediaTile key={item.id + item.imageUrl} item={item} onOpen={onOpen} compactColumn={twoColumns} />)}
                  </View>
                )
              ) : (
                <Text style={styles.empty}>
                  {result
                    ? t('Không có kết quả trong nguồn này. Thử từ khóa khác.', 'No results in this source. Try another query or clear the time filter.')
                    : refreshing ? t('Đang tải nội dung…', 'Loading content…') : t('Chưa có nội dung. Kéo xuống để cập nhật.', 'No eligible content. Clear the time filter or pull down to refresh.')}
                </Text>
              )}
            </View>
          );
        })}

        {!discover && <ServiceCategoryFooter service={destination} onOpenService={(svc, url, title) => onOpenService(svc, url, title)} />}
      </CatalogueScroll>
    );
  };

  return (
    <SafeAreaView style={styles.app}>
      <HubApp
        items={feed.sections.flatMap((section) => section.items)}
        renderCatalog={renderCatalog}
        onDiscoverBack={backFromDiscover}
        onDestinationChange={clearSelection}
        renderAccountPanel={(onOpen) => <AccountPanel catalog={options} onOpen={onOpen} />}
      />
    </SafeAreaView>
  );
}

function CatalogueScroll({ initialOffset, ...props }: import('react-native').ScrollViewProps & { initialOffset: number }) {
  const offset = useRef({ x: 0, y: initialOffset });
  return <ScrollView {...props} contentOffset={offset.current} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <UiProvider>
        <AccountProvider>
          <AppContent />
        </AccountProvider>
      </UiProvider>
    </SafeAreaProvider>
  );
}

const baseStyles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#0b1119' },
  splashRoot: { flex: 1, backgroundColor: '#0b1119', justifyContent: 'center', alignItems: 'center', padding: 24 },
  splashCenter: { alignItems: 'center', gap: 12 },
  splashBadge: {
    width: 72,
    height: 72,
    borderRadius: 20,
    overflow: 'hidden',
  },
  splashBrand: { fontSize: 24, fontWeight: '800', color: '#f1f5f9' },
  splashText: { fontSize: 13, fontWeight: '600', color: '#b7c7d6', textAlign: 'center' },
  scroll: { flex: 1 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', padding: 14, paddingBottom: 28, gap: 14 },
  timeFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  timeChipWrap: { flex: 1, minWidth: 76, borderRadius: 11, backgroundColor: '#121c28', borderWidth: 1, borderColor: '#2b3b49', overflow: 'hidden' },
  timeChip: { minHeight: 48, paddingHorizontal: 8, paddingVertical: 6, justifyContent: 'center', alignItems: 'center', borderRadius: 11 },
  intro: { gap: 8 },
  discoverHero: { backgroundColor: "#24352d", padding: 18, borderRadius: 20, borderWidth: 1, borderColor: "#2b3b49" },
  discoverActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  discoverAction: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 48, justifyContent: "center", borderRadius: 12, borderWidth: 1, backgroundColor: "#121c28", borderColor: "#2b3b49" },
  resumeTitle: { fontSize: 15, fontWeight: "700", color: "#f1f5f9" },
  topicEntry: { minHeight: 52, justifyContent: 'center', gap: 3, padding: 12, backgroundColor: '#121c28', borderColor: '#2b3b49', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  heading: { fontSize: 25, letterSpacing: -0.4, fontWeight: '800', color: '#f1f5f9' },
  subtitle: { fontSize: 12.5, color: '#b7c7d6', lineHeight: 18 },
  errorBox: {
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#526778',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 14.5, fontWeight: '800', color: '#f1f5f9', textAlign: 'center' },
  errorDesc: { fontSize: 12.5, color: '#b7c7d6', textAlign: 'center', lineHeight: 18 },
  errorActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4 },
  retryBtnWrap: { borderRadius: 999, backgroundColor: '#1d2b39', borderWidth: 1, borderColor: '#293848', overflow: 'hidden' },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryText: { color: '#f1f5f9', fontSize: 13, fontWeight: '800' },
  standaloneBtnWrap: { borderRadius: 999, backgroundColor: '#c6f36c', overflow: 'hidden' },
  standaloneBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  standaloneText: { color: '#102013', fontSize: 13, fontWeight: '800' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChipWrap: { borderRadius: 999, backgroundColor: '#121c28', borderWidth: 1, borderColor: '#2b3b49', overflow: 'hidden' },
  filterChip: { minHeight: 36, paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center', borderRadius: 999 },
  filterChipText: { color: '#f1f5f9', fontSize: 12.5, fontWeight: '800' },
  subGroupTitle: { color: '#c6f36c', fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  search: { flexDirection: 'row', gap: 8 },
  searchField: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#526778', backgroundColor: '#121c28', borderRadius: 12 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 42, color: '#f1f5f9', paddingHorizontal: 12, fontSize: 13.5 },
  clearSearch: { minWidth: 42, minHeight: 42, justifyContent: 'center', alignItems: 'center' },
  clearSearchText: { color: '#f1f5f9', fontSize: 20 },
  searchButton: { minWidth: 54, minHeight: 42, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#c6f36c' },
  searchButtonText: { color: '#102013', fontWeight: '800', fontSize: 13 },
  searchStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { gap: 8 },
  sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  sectionTitle: { color: '#f1f5f9', fontWeight: '800', fontSize: 16.5 },
  seeAll: { minHeight: 36, minWidth: 48, justifyContent: 'center' },
  seeAllText: { color: '#c6f36c', fontWeight: '700', fontSize: 13 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  empty: { padding: 14, borderRadius: 14, backgroundColor: '#121c28', color: '#b7c7d6', fontSize: 13 },
  pressed: { opacity: 0.68 },
});

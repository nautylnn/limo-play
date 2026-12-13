import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AccessibilityInfo, Alert, Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ScrollViewInstance, ScrollViewProps } from 'react-native';
import { fetchMusicPlaylist } from '../api';
import { SettingsScreen } from '../ui/SettingsScreen';
import { MediaTile } from './MediaTile';
import { durationLabel } from './duration';
import type { MediaCard, MediaType } from '../types';
import { GameSection } from '../game/GameSection';
import { openMedia } from '../openMedia';
import { routeContent, youtubeId } from './router';
import type { ContentRoute } from './router';
import { ArticleReader } from './ArticleReader';
import { YouTubePlayer } from './YouTubePlayer';
import { InAppBrowser } from './InAppBrowser';
import { SERVICE_APP_LINKS, SERVICE_HOME_URLS } from './ServiceLauncher';

export type CatalogDestination = 'discover' | MediaType;
export type Destination = CatalogDestination | 'game';

const destinations: ReadonlyArray<{ id: Destination; label: string; icon: string }> = [
  { id: 'discover', label: 'Discover', icon: '✦' },
  { id: 'article', label: 'Tin tức', icon: '▤' },
  { id: 'spotify', label: 'Nhạc', icon: '♫' },
  { id: 'youtube', label: 'Video', icon: '▷' },
  { id: 'game', label: 'Game', icon: '▦' },
];

type CatalogProps = {
  destination: CatalogDestination;
  onSelect: (destination: Destination) => void;
  onOpen: (item: MediaCard) => Promise<void>;
  onOpenService: (service: MediaType, url?: string, title?: string) => void;
  onScroll?: ScrollViewProps['onScroll'];
  resumeTitle?: string;
  onResume?: () => void;
};

type Props = {
  renderCatalog: (props: CatalogProps) => ReactNode;
  onDiscoverBack?: () => boolean;
  onServerChange?: () => void;
  items?: MediaCard[];
  renderAccountPanel?: (onOpen: (item: MediaCard) => Promise<void>) => ReactNode;
  onDestinationChange?: (destination: Destination) => void;
};

type Selection = (Extract<ContentRoute, { kind: 'youtube' | 'article' }> | { kind: 'music'; item: MediaCard }) & {
  returnTo: Destination;
  card: MediaCard;
};

type BrowserTarget = { service: MediaType; url: string; title: string };
type PlaylistView = { card: MediaCard; listId: string; title: string };

function extractPlaylistId(card: MediaCard): string | null {
  if (card.mediaType !== 'spotify') return null;
  const match = /[?&]list=([A-Za-z0-9_-]+)/.exec(card.webUrl);
  if (match && (card.category === 'playlist' || match[1].startsWith('PL'))) {
    return match[1];
  }
  return null;
}

type Checkpoint = {
  selection: Selection | null;
  playlist: PlaylistView | null;
  tracks: MediaCard[];
};

const HIDE_THRESHOLD_PX = 56;
const SHOW_THRESHOLD_PX = 44;
const CHROME_COOLDOWN_MS = 280;
const EXIT_WINDOW_MS = 2000;

export function HubApp({ renderCatalog, onDiscoverBack, onServerChange, items = [], renderAccountPanel, onDestinationChange }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language, darkMode, openMode, serverUrl } = useUi();
  const effectiveOpenMode = openMode ?? 'in_app';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [browser, setBrowser] = useState<BrowserTarget | null>(null);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const lastServerUrl = useRef(serverUrl ?? '');
  const chrome = useRef(new Animated.Value(1)).current;
  const footerChrome = useRef(new Animated.Value(1)).current;
  const chromeVisible = useRef(true);
  const previousY = useRef(0);
  const scrollAnchorY = useRef(0);
  const scrollDir = useRef<'up' | 'down' | null>(null);
  const lastChromeToggleAt = useRef(0);
  const lastExitPressAt = useRef(0);
  const exitToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [navHeight, setNavHeight] = useState(84);
  const reduceMotion = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { reduceMotion.current = value; });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => { reduceMotion.current = value; });
    return () => subscription.remove();
  }, []);

  useEffect(() => () => {
    if (exitToastTimer.current) clearTimeout(exitToastTimer.current);
  }, []);

  useEffect(() => {
    const current = serverUrl ?? '';
    if (lastServerUrl.current !== current) {
      lastServerUrl.current = current;
      onServerChange?.();
    }
  }, [serverUrl, onServerChange]);

  const showChrome = useCallback((visible: boolean) => {
    if (chromeVisible.current === visible) return;
    chromeVisible.current = visible;
    Animated.timing(chrome, { toValue: visible ? 1 : 0, duration: reduceMotion.current ? 0 : 180, useNativeDriver: false }).start();
    Animated.timing(footerChrome, { toValue: visible ? 1 : 0, duration: reduceMotion.current ? 0 : 240, useNativeDriver: false }).start();
  }, [chrome, footerChrome]);

  const resetScrollTracker = useCallback((y = 0) => {
    previousY.current = y;
    scrollAnchorY.current = y;
    scrollDir.current = null;
  }, []);

  const onScroll: ScrollViewProps['onScroll'] = (event) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = Math.max(0, contentOffset.y);
    if (y <= 32 || contentSize.height <= layoutMeasurement.height + 80) {
      showChrome(true);
      resetScrollTracker(y);
      return;
    }
    const delta = y - previousY.current;
    if (Math.abs(delta) < 2) return;
    const dir: 'up' | 'down' = delta > 0 ? 'down' : 'up';
    if (dir !== scrollDir.current) {
      scrollDir.current = dir;
      scrollAnchorY.current = previousY.current;
    }
    const travel = Math.abs(y - scrollAnchorY.current);
    const now = Date.now();
    if (now - lastChromeToggleAt.current >= CHROME_COOLDOWN_MS) {
      if (dir === 'down' && chromeVisible.current && travel >= HIDE_THRESHOLD_PX) {
        lastChromeToggleAt.current = now;
        scrollAnchorY.current = y;
        showChrome(false);
      } else if (dir === 'up' && !chromeVisible.current && travel >= SHOW_THRESHOLD_PX) {
        lastChromeToggleAt.current = now;
        scrollAnchorY.current = y;
        showChrome(true);
      }
    }
    previousY.current = y;
  };

  const { width, height } = useWindowDimensions();
  const rail = width >= 840 || (width >= 600 && height < 480);
  const [destination, setDestination] = useState<Destination>('discover');
  useEffect(() => { onDestinationChange?.(destination); }, [destination, onDestinationChange]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistView | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<MediaCard[]>([]);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistError, setPlaylistError] = useState(false);
  const playlistReqId = useRef(0);
  const browserBackRef = useRef<(() => boolean) | null>(null);
  const video = selection?.kind === 'youtube' ? selection : null;
  const article = selection?.kind === 'article' ? selection : null;
  const music = selection?.kind === 'music' ? selection : null;
  const musicVideoId = music ? youtubeId(music.item.webUrl) : null;
  const musicQueue = activePlaylist && playlistTracks.length > 0 ? playlistTracks : [];
  const musicQueueIndex = music ? musicQueue.findIndex((entry) => entry.id === music.item.id) : -1;
  const prevMusicTrack = musicQueueIndex > 0 ? musicQueue[musicQueueIndex - 1] : null;
  const nextMusicTrack = musicQueueIndex >= 0 && musicQueueIndex < musicQueue.length - 1 ? musicQueue[musicQueueIndex + 1] : null;
  const related = selection ? items.filter((item) => item.mediaType === selection.card.mediaType && item.id !== selection.card.id).slice(0, 9) : [];
  const [gameOpen, setGameOpen] = useState(false);
  const playerScroll = useRef<ScrollViewInstance>(null);
  const checkpoints = useRef<Partial<Record<MediaType, Checkpoint>>>({});
  const articleOffsets = useRef(new Map<string, number>());
  const webOffsets = useRef(new Map<string, number>());
  const playbackPositions = useRef(new Map<string, number>());

  const loadPlaylistTracks = useCallback((listId: string) => {
    const reqId = ++playlistReqId.current;
    setPlaylistLoading(true);
    setPlaylistError(false);
    setPlaylistTracks([]);
    void fetchMusicPlaylist(listId)
      .then((res) => {
        if (playlistReqId.current !== reqId) return;
        setPlaylistTracks(res.items ?? []);
        setPlaylistError((res.items ?? []).length === 0);
      })
      .catch(() => {
        if (playlistReqId.current !== reqId) return;
        setPlaylistError(true);
      })
      .finally(() => {
        if (playlistReqId.current === reqId) {
          setPlaylistLoading(false);
        }
      });
  }, []);

  const mostRecentContent = useRef<Destination | null>(null);
  const remember = useCallback(() => {
    if (destination === 'discover' || destination === 'game') return;
    if (selection || activePlaylist) {
      checkpoints.current[destination] = { selection, playlist: activePlaylist, tracks: playlistTracks };
      mostRecentContent.current = destination;
    }
  }, [activePlaylist, destination, playlistTracks, selection]);

  const select = useCallback((next: Destination, forceResume = false) => {
    remember();
    const checkpoint = (next !== destination || forceResume) && next !== 'discover' && next !== 'game'
      ? checkpoints.current[next]
      : undefined;
    playlistReqId.current += 1;
    showChrome(true);
    resetScrollTracker(0);
    setBrowser(null);
    setSettingsOpen(false);
    setSelection(checkpoint?.selection ?? null);
    setActivePlaylist(checkpoint?.playlist ?? null);
    setPlaylistTracks(checkpoint?.tracks ?? []);
    setPlaylistLoading(false);
    setPlaylistError(false);
    if (checkpoint?.playlist && !checkpoint.tracks.length) loadPlaylistTracks(checkpoint.playlist.listId);
    setGameOpen(false);
    setDestination(next);
  }, [destination, loadPlaylistTracks, remember, resetScrollTracker, showChrome]);

  const back = useCallback(() => {
    if (browser) {
      if (browserBackRef.current) return browserBackRef.current();
      setBrowser(null);
      showChrome(true);
      return true;
    }
    if (settingsOpen) { setSettingsOpen(false); showChrome(true); return true; }
    if (selection) {
      remember();
      showChrome(true);
      resetScrollTracker(0);
      setSelection(null);
      return true;
    }
    if (activePlaylist) {
      if (!checkpoints.current.spotify?.selection) remember();
      playlistReqId.current += 1;
      showChrome(true);
      resetScrollTracker(0);
      setActivePlaylist(null);
      setPlaylistTracks([]);
      setPlaylistLoading(false);
      setPlaylistError(false);
      return true;
    }
    if (gameOpen) {
      setGameOpen(false);
      resetScrollTracker();
      showChrome(true);
      return true;
    }
    if (destination !== 'discover') { select('discover'); return true; }
    if (onDiscoverBack?.()) return true;

    const now = Date.now();
    if (now - lastExitPressAt.current < EXIT_WINDOW_MS) {
      setExitToastVisible(false);
      if (exitToastTimer.current) clearTimeout(exitToastTimer.current);
      BackHandler.exitApp?.();
      return true;
    }
    lastExitPressAt.current = now;
    setExitToastVisible(true);
    if (exitToastTimer.current) clearTimeout(exitToastTimer.current);
    exitToastTimer.current = setTimeout(() => setExitToastVisible(false), EXIT_WINDOW_MS);
    return true;
  }, [activePlaylist, browser, destination, gameOpen, onDiscoverBack, remember, resetScrollTracker, select, selection, settingsOpen, showChrome]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  const openService = useCallback((service: MediaType, customUrl?: string, customTitle?: string) => {
    const targetUrl = customUrl || SERVICE_HOME_URLS[service];
    const targetTitle = customTitle || { article: 'VnExpress', youtube: 'YouTube', spotify: 'YouTube Music' }[service];
    if (effectiveOpenMode === 'in_app') {
      setBrowser({ service, url: targetUrl, title: targetTitle });
      return;
    }
    void openMedia({
      id: `launcher-${service}`,
      mediaType: service,
      title: targetTitle,
      subtitle: targetTitle,
      imageUrl: '',
      deepLink: customUrl ? undefined : SERVICE_APP_LINKS[service],
      webUrl: targetUrl,
      badge: service.toUpperCase(),
      actionLabel: 'OPEN',
    });
  }, [effectiveOpenMode]);

  const open = useCallback(async (item: MediaCard) => {
    try {
      const playlistId = extractPlaylistId(item);
      if (playlistId) {
        showChrome(true);
        resetScrollTracker(0);
        setSelection(null);
        setActivePlaylist({ card: item, listId: playlistId, title: item.title });
        setDestination('spotify');
        playerScroll.current?.scrollTo({ y: 0, animated: false });
        loadPlaylistTracks(playlistId);
        return;
      }
      const route = routeContent(item);
      showChrome(true);
      resetScrollTracker(0);
      if (route.kind === 'external') {
        setSelection({ kind: 'music', item: route.item, card: item, returnTo: selection?.returnTo ?? destination });
        setDestination('spotify');
      }
      if (route.kind === 'youtube' || route.kind === 'article') {
        setSelection({ ...route, card: item, returnTo: selection?.returnTo ?? destination });
        setDestination(route.kind);
        playerScroll.current?.scrollTo({ y: 0, animated: false });
      }
    } catch {
      Alert.alert(
        t('Không thể mở nội dung', 'Cannot open content'),
        t('Kiểm tra kết nối hoặc chọn nội dung khác.', 'Check your connection or choose another item.'),
      );
    }
  }, [destination, loadPlaylistTracks, resetScrollTracker, selection, showChrome, t]);

  const overlayActive = settingsOpen || browser !== null;
  const resumeDestination = destination === 'discover' ? mostRecentContent.current : destination;
  const resume = resumeDestination && resumeDestination !== 'game' && resumeDestination !== 'discover'
    ? checkpoints.current[resumeDestination] : undefined;
  const resumeTitle = resume?.selection?.card.title ?? resume?.playlist?.title;
  const originalArticle = browser?.service === 'article' && browser.url === article?.item.webUrl ? browser.url : null;

  return (
    <View style={styles.root}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      {browser ? (
        <InAppBrowser
          service={browser.service}
          url={browser.url}
          title={browser.title}
          key={browser.url}
          onBack={() => { setBrowser(null); showChrome(true); }}
          backHandlerRef={browserBackRef}
          restoredOffset={originalArticle ? webOffsets.current.get(originalArticle) : undefined}
          onPageScroll={originalArticle ? (offset) => { webOffsets.current.set(originalArticle, offset); } : undefined}
        />
      ) : settingsOpen ? (
        <SettingsScreen onBack={back} accountPanel={renderAccountPanel?.(async item => {
          setSettingsOpen(false);
          await open(item);
        })} />
      ) : null}

      <View
        style={{ flex: 1, display: overlayActive ? 'none' : 'flex' }}
        accessibilityElementsHidden={overlayActive}
        importantForAccessibility={overlayActive ? 'no-hide-descendants' : 'auto'}
      >
        <Animated.View style={{ display: gameOpen ? 'none' : 'flex', height: chrome.interpolate({ inputRange: [0, 1], outputRange: [0, 54] }), opacity: chrome, overflow: 'hidden' }}>
          <View style={styles.header}>
            <Image source={require('../../assets/icon.png')} style={styles.markImage} contentFit="cover" accessible={false} />
            <Text style={styles.brand}>Limo Play</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Cài đặt', 'Settings')} onPress={() => setSettingsOpen(true)} style={styles.gear}>
              <Image source={require('../../assets/ui/gear.svg')} style={{ width: 20, height: 20 }} tintColor={palette.text} />
            </Pressable>
          </View>
        </Animated.View>

        <View style={[styles.body, rail && styles.bodyWide]}>
          <View style={styles.main}>
            <GameSection onScroll={gameOpen ? undefined : onScroll} visible={destination === 'game'} playing={gameOpen} onPlay={() => setGameOpen(true)} onBack={back} />

            {video ? (
              <ScrollView
                ref={playerScroll}
                onScroll={onScroll}
                scrollEventThrottle={32}
                style={styles.main}
                contentContainerStyle={styles.playerPage}
              >
                <View style={styles.playerActions}>
                  <Pressable accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
                    <Text style={styles.backText}>{t('‹ Quay lại', '‹ Back')}</Text>
                  </Pressable>
                </View>

                <View style={styles.metaCard}>
                  <View style={styles.metaTop}>
                    <Text style={styles.detailSource}>{video.card.badge || 'YOUTUBE'}</Text>
                    <Text style={styles.durationPill}>▷ {durationLabel(video.card, language)}</Text>
                  </View>
                  <Text style={styles.detailTitle}>{video.title}</Text>
                  <Text style={styles.detailSubtitle}>{video.card.subtitle}</Text>
                </View>

                <YouTubePlayer key={video.videoId} videoId={video.videoId} title={video.title} suspended={overlayActive}
                  resumeAt={() => playbackPositions.current.get(video.videoId) ?? 0}
                  onProgress={(seconds) => playbackPositions.current.set(video.videoId, seconds)} />

                <Pressable
                  accessibilityRole="button"
                  style={[styles.back, styles.browserLaunch]}
                  onPress={() => openService('youtube', `https://m.youtube.com/watch?v=${video.videoId}`, video.title)}
                >
                  <Text style={styles.backText}>{t('Mở YouTube trong app (đăng nhập & bình luận) ›', 'Open in YouTube browser (sign-in & comments) ›')}</Text>
                </Pressable>
                <View style={styles.dividerGroup}>
                  <Text style={styles.sectionTitle}>{t('Chọn video khác để xem', 'Choose another video')}</Text>
                  {related.map((item) => <MediaTile key={item.id} item={item} onOpen={open} />)}
                </View>
              </ScrollView>
            ) : article ? (
              <ArticleReader
                key={article.item.id}
                item={article.item}
                restoredOffset={articleOffsets.current.get(article.item.webUrl)}
                onScroll={(event) => {
                  articleOffsets.current.set(article.item.webUrl, Math.max(0, event.nativeEvent.contentOffset.y));
                  onScroll?.(event);
                }}
                hasOriginalProgress={!!webOffsets.current.get(article.item.webUrl)}
                related={related}
                onOpen={open}
                onReadFull={() => openService('article', article.item.webUrl, article.item.subtitle || article.item.title)}
                onBack={back}
              />
            ) : music ? (
              <ScrollView key={music.item.id} onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={styles.playerPage}>
                <View style={styles.playerActions}>
                  <Pressable accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
                    <Text style={styles.backText}>{t('‹ Quay lại', '‹ Back')}</Text>
                  </Pressable>
                  <Text style={styles.detailSource}>
                    {activePlaylist
                      ? `${music.item.badge ? `${music.item.badge} · ` : ''}${activePlaylist.title}`
                      : t('ĐANG PHÁT NHẠC', 'NOW PLAYING')}
                  </Text>
                </View>

                <View style={styles.metaCard}>
                  <View style={styles.metaTop}>
                    <Text style={styles.detailSource}>YOUTUBE MUSIC · {durationLabel(music.item, language)}</Text>
                  </View>
                  <Text style={styles.detailTitle}>{music.item.title}</Text>
                  <Text style={styles.detailSubtitle}>{music.item.subtitle}</Text>
                </View>

                {musicVideoId ? (
                  <YouTubePlayer
                    key={musicVideoId}
                    videoId={musicVideoId}
                    title={music.item.title}
                    mode="music"
                    suspended={overlayActive}
                    resumeAt={() => playbackPositions.current.get(musicVideoId) ?? 0}
                    onProgress={(seconds) => playbackPositions.current.set(musicVideoId, seconds)}
                    onOpenInApp={effectiveOpenMode === 'in_app' ? () => openService('spotify', music.item.webUrl, music.item.title) : undefined}
                    onEnded={nextMusicTrack ? () => { void open(nextMusicTrack); } : undefined}
                  />
                ) : (
                  <View style={styles.musicCard}>
                    <View style={styles.musicArt}>
                      {music.item.imageUrl ? (
                        <Image source={{ uri: music.item.imageUrl }} contentFit="cover" style={{ width: '100%', height: '100%' }} />
                      ) : (
                        <Text style={styles.musicSymbol}>♫</Text>
                      )}
                    </View>
                  </View>
                )}

                {(prevMusicTrack || nextMusicTrack) && (
                  <View style={styles.musicCard}>
                    <View style={styles.playlistNavRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={!prevMusicTrack}
                        onPress={() => { if (prevMusicTrack) void open(prevMusicTrack); }}
                        style={({ pressed }) => [styles.back, styles.playlistNavBtn, !prevMusicTrack && styles.playlistNavDisabled, pressed && prevMusicTrack && styles.pressed]}
                      >
                        <Text style={styles.backText}>{t('‹ Bài trước', '‹ Previous')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={!nextMusicTrack}
                        onPress={() => { if (nextMusicTrack) void open(nextMusicTrack); }}
                        style={({ pressed }) => [styles.back, styles.playlistNavBtn, nextMusicTrack && styles.expand, !nextMusicTrack && styles.playlistNavDisabled, pressed && nextMusicTrack && styles.pressed]}
                      >
                        <Text style={nextMusicTrack ? styles.expandText : styles.backText}>{t('Bài tiếp ›', 'Next ›')}</Text>
                      </Pressable>
                    </View>
                    {nextMusicTrack && (
                      <Text style={styles.detailSubtitle}>
                        {t(
                          `Tiếp theo: ${nextMusicTrack.badge ? `${nextMusicTrack.badge} · ` : ''}${nextMusicTrack.title}`,
                          `Up next: ${nextMusicTrack.badge ? `${nextMusicTrack.badge} · ` : ''}${nextMusicTrack.title}`,
                        )}
                      </Text>
                    )}
                  </View>
                )}

                <View style={styles.musicActions}>
                  {!musicVideoId && effectiveOpenMode === 'in_app' && (
                    <Pressable
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.back, styles.expand, pressed && styles.pressed]}
                      onPress={() => openService('spotify', music.item.webUrl, music.item.title)}
                    >
                      <Text style={styles.expandText}>{t('Nghe trên YT Music trong app ›', 'Play on in-app YT Music ›')}</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.back, styles.browserLaunch, !musicVideoId && effectiveOpenMode !== 'in_app' && styles.expand, pressed && styles.pressed]}
                    onPress={() => {
                      void openMedia(music.item).catch(() => Alert.alert(t('Không mở được YouTube Music', 'Cannot open YouTube Music')));
                    }}
                  >
                    <Text style={!musicVideoId && effectiveOpenMode !== 'in_app' ? styles.expandText : styles.backText}>
                      {t('Mở trên YouTube Music ↗', 'Open in YouTube Music ↗')}
                    </Text>
                  </Pressable>
                </View>

                {!activePlaylist && (
                  <View style={styles.dividerGroup}>
                    <Text style={styles.sectionTitle}>{t('Danh sách nhạc tiếp theo', 'Explore more music')}</Text>
                    {related.map((item) => <MediaTile key={item.id} item={item} onOpen={open} />)}
                  </View>
                )}
              </ScrollView>
            ) : activePlaylist ? (
              <ScrollView key={activePlaylist.listId} onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={styles.playerPage}>
                <View style={styles.playerActions}>
                  <Pressable accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
                    <Text style={styles.backText}>{t('‹ Quay lại', '‹ Back')}</Text>
                  </Pressable>
                  <Text style={styles.detailSource}>{t('BẢNG XẾP HẠNG TOP 100', 'TOP 100 RANKED CHART')}</Text>
                </View>

                <View style={styles.metaCard}>
                  <View style={styles.metaTop}>
                    <Text style={styles.detailSource}>YOUTUBE MUSIC CHARTS</Text>
                    <Text style={styles.durationPill}>
                      {playlistTracks.length > 0 ? t(`${playlistTracks.length} bài hát`, `${playlistTracks.length} tracks`) : 'TOP 100'}
                    </Text>
                  </View>
                  <Text style={styles.detailTitle}>{activePlaylist.title}</Text>
                  <Text style={styles.detailSubtitle}>
                    {t('Xếp hạng từ #1 đến #100 theo YouTube Music', 'Ranked #1 to #100 on YouTube Music')}
                  </Text>
                </View>

                {playlistLoading ? (
                  <View style={styles.playlistStateBox}>
                    <ActivityIndicator size="small" color={palette.accentIcon} />
                    <Text style={styles.detailSubtitle}>{t('Đang tải đủ 100 bài hát xếp hạng…', 'Loading all 100 ranked tracks…')}</Text>
                  </View>
                ) : playlistError ? (
                  <View style={styles.playlistStateBox}>
                    <Text style={styles.detailSubtitle}>{t('Không tải được danh sách bài hát.', 'Unable to load playlist tracks.')}</Text>
                    <View style={styles.musicActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => loadPlaylistTracks(activePlaylist.listId)}
                        style={({ pressed }) => [styles.back, styles.expand, pressed && styles.pressed]}
                      >
                        <Text style={styles.expandText}>{t('Thử lại', 'Retry')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openService('spotify', activePlaylist.card.webUrl, activePlaylist.title)}
                        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
                      >
                        <Text style={styles.backText}>{t('Mở trên YT Music', 'Open in YT Music')}</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.playlistList}>
                    {playlistTracks.map((item) => <MediaTile key={item.id} item={item} onOpen={open} />)}
                  </View>
                )}
              </ScrollView>
            ) : (
              destination !== 'game' && renderCatalog({ destination, onSelect: select, onOpen: open, onOpenService: openService, onScroll,
                resumeTitle, onResume: resumeTitle && resumeDestination ? () => select(resumeDestination, true) : undefined })
            )}
          </View>

            <Animated.View
              style={
                gameOpen
                  ? { display: 'none' }
                  : rail
                  ? styles.railFrame
                  : { maxHeight: footerChrome.interpolate({ inputRange: [0, 1], outputRange: [0, navHeight] }), opacity: footerChrome, overflow: 'hidden' }
              }
            >
              <ScrollView
                horizontal={!rail}
                onContentSizeChange={(_width, contentHeight) => { if (!rail && contentHeight > 0) setNavHeight(Math.ceil(contentHeight) + 2); }}
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                style={[styles.navigation, rail && styles.rail]}
                contentContainerStyle={[styles.navItems, rail && styles.railItems]}
              >
                {destinations.map(({ id, icon, label }) => {
                  const tabLabel = id === 'article' ? t('Tin tức', 'News') : id === 'spotify' ? t('Nhạc', 'Music') : label;
                  const selected = id === destination;
                  return (
                    <Pressable
                      key={id}
                      accessibilityRole="tab"
                      accessibilityLabel={tabLabel}
                      accessibilityState={{ selected }}
                      onPress={() => select(id)}
                      style={({ pressed }) => [styles.tab, rail && styles.railTab, pressed && styles.pressed]}
                    >
                      <Text accessible={false} style={[styles.icon, selected && styles.iconSelected]}>{icon}</Text>
                      <Text style={[styles.label, selected && styles.labelSelected]}>{tabLabel}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Animated.View>
        </View>

        {exitToastVisible && (
          <View pointerEvents="none" style={styles.exitToastWrap}>
            <View style={styles.exitToast}>
              <Text style={styles.exitToastText}>
                {t('Nhấn quay lại lần nữa để thoát ứng dụng', 'Press back again to exit')}
              </Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1119' },
  gear: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
    borderRadius: 19,
    backgroundColor: '#213243',
    borderWidth: 1,
    borderColor: '#293848',
    overflow: 'hidden',
  },
  railFrame: { width: 96 },
  detailTitle: { fontSize: 19, fontWeight: '800', color: '#f1f5f9', lineHeight: 25 },
  detailSubtitle: { fontSize: 13.5, color: '#b7c7d6', lineHeight: 20 },
  detailSource: { fontSize: 11, fontWeight: '800', color: '#c6f36c', letterSpacing: 0.7 },
  sectionTitle: { fontSize: 16.5, fontWeight: '800', color: '#f1f5f9' },
  metaCard: { gap: 4 },
  metaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  durationPill: {
    backgroundColor: '#213243',
    color: '#f1f5f9',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  musicCard: {
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderColor: '#2b3b49',
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  musicArt: {
    width: '100%',
    maxWidth: 320,
    aspectRatio: 1,
    alignSelf: 'center',
    backgroundColor: '#24352d',
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  musicMeta: { gap: 4 },
  musicActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  musicSymbol: { fontSize: 60, color: '#c6f36c' },
  expandedBackground: { backgroundColor: '#000' },
  header: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#293848',
    backgroundColor: '#121c28',
  },
  markImage: {
    width: 30,
    height: 30,
    borderRadius: 8,
    overflow: 'hidden',
  },
  brand: { color: '#f1f5f9', fontSize: 19, fontWeight: '800', flexShrink: 1 },
  body: { flex: 1, minHeight: 0 },
  bodyWide: { flexDirection: 'row-reverse' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  navigation: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: '#121c28',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#293848',
  },
  rail: { width: 96, borderTopWidth: 0, borderRightWidth: StyleSheet.hairlineWidth },
  navItems: { flexGrow: 1, paddingVertical: 4, paddingHorizontal: 6 },
  railItems: { flexGrow: 0, gap: 2 },
  tab: { flex: 1, minWidth: 62, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2, paddingVertical: 4 },
  railTab: { flex: 0, minWidth: 48, minHeight: 48 },
  icon: { fontSize: 21, color: '#b7c7d6' },
  iconSelected: { color: '#c6f36c' },
  label: { color: '#b7c7d6', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  labelSelected: { color: '#ebf9ce', fontWeight: '800' },
  pressed: { opacity: 0.65 },
  playerPage: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: 14, paddingBottom: 28, gap: 12 },
  expandedPlayerPage: { flex: 1 },
  playerActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  expandedActions: { justifyContent: 'flex-end', paddingHorizontal: 8, paddingVertical: 4 },
  back: { alignSelf: 'flex-start', minHeight: 42, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#1d2b39', borderRadius: 10, overflow: 'hidden' },
  browserLaunch: { width: '100%', alignItems: 'center', borderWidth: 1, borderColor: '#293848' },
  backText: { color: '#eef3f9', fontWeight: '700', fontSize: 13 },
  expand: { backgroundColor: '#c6f36c' },
  expandText: { color: '#102013', fontWeight: '800', fontSize: 13 },
  dividerGroup: { gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#293848' },
  playlistNavRow: { flexDirection: 'row', gap: 10 },
  playlistNavBtn: { flex: 1, alignItems: 'center' },
  playlistNavDisabled: { opacity: 0.4 },
  playlistList: { gap: 10 },
  playlistStateBox: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#293848',
    backgroundColor: '#121c28',
    alignItems: 'center',
    gap: 10,
  },
  exitToastWrap: {
    position: 'absolute',
    bottom: 72,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  exitToast: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderColor: '#c6f36c',
  },
  exitToastText: {
    color: '#f1f5f9',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});

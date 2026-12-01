import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ScrollViewProps } from 'react-native';
import { SettingsScreen } from '../ui/SettingsScreen';
import { MediaTile } from './MediaTile';
import { durationLabel } from './duration';
import type { ScrollViewInstance } from 'react-native';
import type { MediaCard, MediaType } from '../types';
import { GameSection } from '../game/GameSection';
import { openMedia } from '../openMedia';
import { routeContent } from './router';
import type { ContentRoute } from './router';
import { ArticleReader } from './ArticleReader';
import { YouTubePlayer } from './YouTubePlayer';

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
  onScroll?: ScrollViewProps['onScroll'];
};

type Props = { renderCatalog: (props: CatalogProps) => ReactNode; onDiscoverBack?: () => boolean; items?: MediaCard[] };
type Selection = (Extract<ContentRoute, { kind: 'youtube' | 'article' }> | { kind: 'music'; item: MediaCard }) & { returnTo: Destination; card: MediaCard };

export function HubApp({ renderCatalog, onDiscoverBack, items = [] }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language, darkMode } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const chrome = useRef(new Animated.Value(1)).current;
  const footerChrome = useRef(new Animated.Value(1)).current;
  const chromeVisible = useRef(true);
  const previousY = useRef(0);
  const [navHeight, setNavHeight] = useState(84);
  const reduceMotion = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { reduceMotion.current = value; });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { reduceMotion.current = value; });
    return () => subscription.remove();
  }, []);
  const showChrome = useCallback((visible: boolean) => {
    if (chromeVisible.current === visible) return;
    chromeVisible.current = visible;
    Animated.timing(chrome, { toValue: visible ? 1 : 0, duration: reduceMotion.current ? 0 : 160, useNativeDriver: false }).start();
    Animated.timing(footerChrome, { toValue: visible ? 1 : 0, duration: reduceMotion.current ? 0 : 240, useNativeDriver: false }).start();
  }, [chrome, footerChrome]);
  const onScroll: ScrollViewProps['onScroll'] = event => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = Math.max(0, contentOffset.y);
    const delta = y - previousY.current;
    if (y < 24 || contentSize.height <= layoutMeasurement.height + 48) showChrome(true);
    else if (Math.abs(delta) > 6) showChrome(delta < 0);
    previousY.current = y;
  };
  const { width, height } = useWindowDimensions();
  const rail = width >= 840 || (width >= 600 && height < 480);
  const [destination, setDestination] = useState<Destination>('discover');
  const [selection, setSelection] = useState<Selection | null>(null);
  const video = selection?.kind === 'youtube' ? selection : null;
  const article = selection?.kind === 'article' ? selection : null;
  const music = selection?.kind === 'music' ? selection : null;
  const related = selection ? items.filter(item => item.mediaType === selection.card.mediaType && item.id !== selection.card.id).slice(0, 9) : [];
  const [fullArticle, setFullArticle] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const playerScroll = useRef<ScrollViewInstance>(null);

  const select = useCallback((next: Destination) => {
    showChrome(true);
    previousY.current = 0;
    setSettingsOpen(false);
    setExpanded(false);
    setSelection(null);
    setFullArticle(false);
    setGameOpen(false);
    setDestination(next);
  }, [showChrome]);

  const back = useCallback(() => {
    if (settingsOpen) { setSettingsOpen(false); showChrome(true); return true; }
    if (expanded) { setExpanded(false); return true; }
    if (fullArticle) { setFullArticle(false); return true; }
    if (selection) { select(selection.returnTo); return true; }
    if (gameOpen) { setGameOpen(false); return true; }
    if (destination !== 'discover') { select('discover'); return true; }
    return onDiscoverBack?.() ?? false;
  }, [destination, expanded, fullArticle, gameOpen, onDiscoverBack, select, selection, settingsOpen, showChrome]);

  function expandVideo() {
    playerScroll.current?.scrollTo({ y: 0, animated: false });
    setExpanded(true);
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => subscription.remove();
  }, [back]);

  const open = useCallback(async (item: MediaCard) => {
    try {
      const route = routeContent(item);
      showChrome(true);
      previousY.current = 0;
      if (route.kind === 'external') {
        setSelection({ kind: 'music', item: route.item, card: item, returnTo: selection?.returnTo ?? destination });
        setDestination('spotify');
      }
      if (route.kind === 'youtube' || route.kind === 'article') {
        setSelection({ ...route, card: item, returnTo: selection?.returnTo ?? destination });
        setDestination(route.kind);
        setFullArticle(false);
        playerScroll.current?.scrollTo({ y: 0, animated: false });
      }
    } catch {
      Alert.alert(t('Không thể mở nội dung', 'Cannot open content'), t('Kiểm tra kết nối hoặc chọn nội dung khác.', 'Check your connection or choose another item.'));
    }
  }, [destination, selection, showChrome, t]);

  return <View style={[styles.root, expanded && styles.expandedBackground]}>
    <StatusBar style={darkMode ? 'light' : 'dark'} hidden={expanded} />
    {settingsOpen && <SettingsScreen onBack={back} />}
    <View style={{ flex: 1, display: settingsOpen ? 'none' : 'flex' }} accessibilityElementsHidden={settingsOpen} importantForAccessibility={settingsOpen ? 'no-hide-descendants' : 'auto'}>
    {!expanded && <Animated.View style={{ height: chrome.interpolate({ inputRange: [0, 1], outputRange: [0, 58] }), opacity: chrome, overflow: 'hidden' }}>
    <View style={styles.header}>
      <Text style={styles.mark} accessible={false}>L</Text>
      <Text style={styles.brand}>Limo Play</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Cài đặt', 'Settings')} onPress={() => setSettingsOpen(true)} style={styles.gear}>
        <Image source={require('../../assets/ui/gear.svg')} style={{ width: 22, height: 22 }} tintColor={palette.text} />
      </Pressable>
    </View></Animated.View>}
    <View style={[styles.body, rail && styles.bodyWide]}>
      <View style={styles.main}>
        <GameSection onScroll={onScroll} visible={destination === 'game'} playing={gameOpen}
          onPlay={() => setGameOpen(true)} onBack={back} />
        {video ? <ScrollView ref={playerScroll} onScroll={onScroll} scrollEventThrottle={32} style={styles.main} scrollEnabled={!expanded}
          contentContainerStyle={expanded ? styles.expandedPlayerPage : styles.playerPage}>
          <View style={[styles.playerActions, expanded && styles.expandedActions]}>
            <Pressable accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <Text style={styles.backText}>{expanded ? t('Thoát toàn màn hình', 'Exit fullscreen') : t('‹ Quay lại', '‹ Back')}</Text>
            </Pressable>
            {!expanded && <Pressable accessibilityRole="button" onPress={expandVideo}
              style={({ pressed }) => [styles.back, styles.expand, pressed && styles.pressed]}>
              <Text style={styles.expandText}>{t('Toàn màn hình', 'Fullscreen')}</Text>
            </Pressable>}
          </View>
          {!expanded && <View style={{ gap: 6 }}><Text style={styles.detailSource}>YOUTUBE · {durationLabel(video.card, language)}</Text><Text style={styles.detailTitle}>{video.title}</Text><Text style={styles.detailSubtitle}>{video.card.subtitle}</Text></View>}
          <YouTubePlayer key={video.videoId} videoId={video.videoId} title={video.title} expanded={expanded} suspended={settingsOpen} />
          {!expanded && <><Text style={styles.detailTitle}>{t('Chọn video khác để xem', 'Choose another video')}</Text>{related.map(item => <MediaTile key={item.id} item={item} onOpen={open} />)}</>}
        </ScrollView> : article ?
          <ArticleReader key={article.item.id} item={article.item} full={fullArticle}
            onScroll={onScroll} related={related} onOpen={open} onReadFull={() => setFullArticle(true)} onBack={back} /> : music ?
          <ScrollView key={music.item.id} onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={styles.playerPage}>
            <Pressable accessibilityRole="button" onPress={back} style={styles.back}><Text style={styles.backText}>{t('‹ Quay lại', '‹ Back')}</Text></Pressable>
            <View style={styles.musicArt}>{music.item.imageUrl ? <Image source={{ uri: music.item.imageUrl }} contentFit="cover" style={{ width: '100%', height: '100%' }} /> : <Text style={styles.musicSymbol}>♫</Text>}</View>
            <Text style={styles.detailSource}>SPOTIFY · {durationLabel(music.item, language)}</Text>
            <Text style={styles.detailTitle}>{music.item.title}</Text><Text style={styles.detailSubtitle}>{music.item.subtitle}</Text>
            <Pressable accessibilityRole="button" style={[styles.back, styles.expand]} onPress={() => { void openMedia(music.item).catch(() => Alert.alert(t('Không mở được Spotify', 'Cannot open Spotify'))); }}><Text style={styles.expandText}>{t('Mở trên Spotify ↗', 'Open in Spotify ↗')}</Text></Pressable>
            <Text style={styles.detailSubtitle}>{t('Phát nhạc và điều khiển trong Spotify. Limo Play không phát hoặc tải nhạc Spotify.', 'Playback and controls are provided by Spotify. Limo Play does not play or download Spotify audio.')}</Text>
            <Text style={styles.detailTitle}>{t('Khám phá thêm nhạc', 'Explore more music')}</Text>
            {related.map(item => <MediaTile key={item.id} item={item} onOpen={open} />)}
          </ScrollView> : destination !== 'game' && renderCatalog({ destination, onSelect: select, onOpen: open, onScroll })}
      </View>
      {!expanded && <Animated.View style={rail ? styles.railFrame : { maxHeight: footerChrome.interpolate({ inputRange: [0, 1], outputRange: [0, navHeight] }), opacity: footerChrome, overflow: 'hidden' }}><ScrollView
        horizontal={!rail}
        onContentSizeChange={(_width, contentHeight) => { if (!rail && contentHeight > 0) setNavHeight(Math.ceil(contentHeight) + 2); }}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        style={[styles.navigation, rail && styles.rail]}
        contentContainerStyle={[styles.navItems, rail && styles.railItems]}
      >
        {destinations.map(({ id, icon, label }) => {
          label = id === 'article' ? t('Tin tức', 'News') : id === 'spotify' ? t('Nhạc', 'Music') : label;
          const selected = id === destination;
          return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected }} onPress={() => select(id)}
            style={({ pressed }) => [styles.tab, rail && styles.railTab, pressed && styles.pressed]}>
            <View style={[styles.indicator, selected && styles.selected]}>
              <Text accessible={false} style={[styles.icon, selected && styles.iconSelected]}>{icon}</Text>
            </View>
            <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
          </Pressable>;
        })}
      </ScrollView></Animated.View>}
    </View>
    </View>
  </View>;
}

const baseStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1119' },
  gear: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto', borderRadius: 24, backgroundColor: '#213243' },
  railFrame: { width: 96 },
  detailTitle: { fontSize: 20, fontWeight: '800', color: '#f1f5f9' },
  detailSubtitle: { fontSize: 14, color: '#b7c7d6', lineHeight: 21 },
  detailSource: { fontSize: 12, fontWeight: '700', color: '#c6f36c' },
  musicArt: { width: '100%', maxWidth: 360, aspectRatio: 1, alignSelf: 'center', backgroundColor: '#24352d', borderRadius: 20, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  musicSymbol: { fontSize: 60, color: '#c6f36c' },
  expandedBackground: { backgroundColor: '#000' },
  header: { height: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#293848', backgroundColor: '#121c28' },
  mark: { backgroundColor: '#c6f36c', color: '#101b15', borderRadius: 9, overflow: 'hidden', fontWeight: '900', textAlign: 'center', paddingHorizontal: 9, paddingVertical: 4 },
  brand: { color: '#f1f5f9', fontSize: 18, fontWeight: '800', flexShrink: 1 },
  pageName: { color: '#b7c7d6', fontSize: 13, marginLeft: 'auto', flexShrink: 1 },
  body: { flex: 1, minHeight: 0 },
  bodyWide: { flexDirection: 'row-reverse' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  navigation: { flexGrow: 0, flexShrink: 0, backgroundColor: '#121c28', borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#293848' },
  rail: { width: 96, borderTopWidth: 0, borderRightWidth: StyleSheet.hairlineWidth },
  navItems: { flexGrow: 1, paddingVertical: 5, paddingHorizontal: 4 },
  railItems: { flexGrow: 0, gap: 2 },
  tab: { flex: 1, minWidth: 62, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 3, paddingVertical: 4 },
  railTab: { flex: 0, minWidth: 48, minHeight: 48 },
  indicator: { minWidth: 44, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  selected: { backgroundColor: '#c6f36c' },
  icon: { fontSize: 19, color: '#b7c7d6' },
  iconSelected: { color: '#102013' },
  label: { color: '#b7c7d6', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  labelSelected: { color: '#ebf9ce', fontWeight: '800' },
  pressed: { opacity: 0.65 },
  playerPage: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: 16, gap: 10 },
  expandedPlayerPage: { flex: 1 },
  playerActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  expandedActions: { justifyContent: 'flex-end', paddingHorizontal: 8, paddingVertical: 4 },
  back: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#1d2b39', borderRadius: 12 },
  backText: { color: '#eef3f9', fontWeight: '700' },
  expand: { backgroundColor: '#c6f36c' },
  expandText: { color: '#102013', fontWeight: '800' },
});

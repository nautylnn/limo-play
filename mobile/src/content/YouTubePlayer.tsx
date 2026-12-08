import { usePaletteStyles, useUi } from '../ui/UiProvider';
import * as Application from 'expo-application';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { openMedia } from '../openMedia';
import { youtubeDocument, youtubeError } from './youtubeDocument';
import { useInlineVideoStyle } from '../useInlineVideoStyle';

type YouTubePlayerProps = {
  videoId: string;
  title: string;
  suspended?: boolean;
  mode?: 'video' | 'music';
  onOpenInApp?: () => void;
  onEnded?: () => void;
  resumeAt?: () => number;
  onProgress?: (seconds: number) => void;
};

export function YouTubePlayer({
  videoId,
  title,
  suspended = false,
  mode = 'video',
  onOpenInApp,
  onEnded,
  resumeAt,
  onProgress,
}: YouTubePlayerProps) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const inlineVideoStyle = useInlineVideoStyle();
  const isMusic = mode === 'music';
  const [attempt, setAttempt] = useState(0);
  const loadingMessage = isMusic
    ? t('Đang tải trình phát nhạc YouTube…', 'Loading official music player…')
    : 'Loading official YouTube player…';
  const [message, setMessage] = useState(loadingMessage);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const startupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const appId = (Application.applicationId ?? 'vn.limoplay.entertainment').toLowerCase();
  const resumeRef = useRef(resumeAt);
  resumeRef.current = resumeAt;
  const source = useMemo(() => youtubeDocument(videoId, appId, resumeRef.current?.() ?? 0),
    [videoId, appId, attempt, active, suspended]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    setFailed(false);
    setMessage(loadingMessage);
    startupTimer.current = setTimeout(
      () =>
        setMessage(
          isMusic
            ? t(
                'Nếu trình phát không tải được, nhấn Thử lại hoặc Nghe trên YT Music trong app bên dưới.',
                'If the player does not load, tap Retry or Play on in-app YT Music below.',
              )
            : 'If the player does not load, use Retry or Open YouTube below. Check Internet access.',
        ),
      15000,
    );
    return () => { if (startupTimer.current) clearTimeout(startupTimer.current); };
  }, [videoId, attempt, active, isMusic, loadingMessage, t]);
  const fallback = () =>
    isMusic
      ? openMedia({
          id: `ytm-${videoId}`,
          mediaType: 'spotify',
          title,
          subtitle: 'YouTube Music',
          imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          badge: 'YT MUSIC',
          actionLabel: 'OPEN YT MUSIC',
          deepLink: `https://music.youtube.com/watch?v=${videoId}`,
          webUrl: `https://music.youtube.com/watch?v=${videoId}`,
        })
      : openMedia({
          id: `yt-${videoId}`,
          mediaType: 'youtube',
          title,
          subtitle: 'YouTube',
          imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          badge: 'YOUTUBE',
          actionLabel: 'OPEN YOUTUBE',
          deepLink: `vnd.youtube://watch?v=${videoId}`,
          webUrl: `https://www.youtube.com/watch?v=${videoId}`,
        });
  return <View style={styles.panel}>
    <View style={[styles.viewport, styles.inlineViewport, inlineVideoStyle]}>
      {active && !suspended ? <WebView key={`${videoId}-${attempt}`} source={source} style={styles.webView}
        originWhitelist={['*']} javaScriptEnabled allowsFullscreenVideo allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction setSupportMultipleWindows
        onShouldStartLoadWithRequest={request => {
          if (request.isTopFrame === false) return true;
          return request.url === 'about:blank' || request.url.startsWith(source.baseUrl) || request.url.startsWith('https://www.youtube.com/embed/');
        }}
        onOpenWindow={() => { void fallback(); }}
        onMessage={event => {
          try {
            const payload = JSON.parse(event.nativeEvent.data);
            if (payload.type === 'position') {
              if (typeof payload.value === 'number' && Number.isFinite(payload.value) && payload.value >= 0) {
                onProgress?.(payload.value);
              }
              return;
            }
            if (startupTimer.current) clearTimeout(startupTimer.current);
            if (payload.type === 'ready') {
              setFailed(false);
              setMessage(
                isMusic
                  ? t('Sẵn sàng. Nhấn Phát trong trình phát để nghe nhạc.', 'Ready. Tap Play in the player to listen.')
                  : 'Ready. Tap Play in the YouTube player.',
              );
            } else if (payload.type === 'error' && typeof payload.value === 'number') {
              setFailed(true);
              if (isMusic && (payload.value === 101 || payload.value === 150)) {
                setMessage(
                  t(
                    'Bản quyền bài hát không cho phép phát nhúng. Nhấn "Nghe trên YT Music trong app" bên dưới.',
                    'Embedded playback is disabled by the label. Tap "Play on in-app YT Music" below.',
                  ),
                );
              } else {
                setMessage(youtubeError(payload.value));
              }
            } else if (payload.type === 'network-error') {
              setFailed(true);
              setMessage(
                isMusic
                  ? t('Không kết nối được YouTube Music. Kiểm tra mạng hoặc mở trên YT Music.', 'Cannot reach YouTube Music. Check Internet or open YT Music.')
                  : 'Cannot reach YouTube. Check Internet or open the official app.',
              );
            } else if (payload.type === 'state') {
              if (isMusic && payload.value === 0) {
                onEndedRef.current?.();
              }
              setMessage(
                isMusic
                  ? payload.value === 1
                    ? t('Đang phát nhạc trên thiết bị này.', 'Playing on this device only.')
                    : t('Dùng nút điều khiển trên trình phát.', 'Use the player controls.')
                  : payload.value === 1
                    ? 'Playing on this device only.'
                    : 'Use the YouTube player controls.',
              );
            }
          } catch { /* Ignore anything outside the fixed player bridge protocol. */ }
        }}
        onError={() => { if (startupTimer.current) clearTimeout(startupTimer.current); setFailed(true); setMessage('WebView could not load YouTube. Retry or use the official app.'); }}
        onHttpError={event => {
          if (event.nativeEvent.url.startsWith('https://www.youtube.com/embed/')) {
            if (startupTimer.current) clearTimeout(startupTimer.current);
            setFailed(true); setMessage(`YouTube page returned HTTP ${event.nativeEvent.statusCode}.`);
          }
        }}
      /> : <View style={styles.paused}><Text style={styles.help}>{isMusic ? t('Trình phát nhạc tạm dừng khi ứng dụng ở nền.', 'Music player is paused while app is in background.') : 'YouTube is stopped while the app is in the background.'}</Text></View>}
    </View>
    <View style={styles.details}>
      <Text accessibilityLiveRegion="polite" style={[styles.help, failed && { color: '#ffcf8b' }]}>{message}</Text>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => setAttempt(value => value + 1)}>
          <Text style={{ color: palette.accentText }}>
            {isMusic ? t('Thử lại trình phát', 'Retry player') : t('Thử lại trình phát', 'Retry YouTube player')}
          </Text>
        </Pressable>
        {isMusic && onOpenInApp ? (
          <Pressable accessibilityRole="button" style={styles.button} onPress={onOpenInApp}>
            <Text style={{ color: palette.accentText }}>{t('Nghe trên YT Music trong app ›', 'Play on in-app YT Music ›')}</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => { void fallback(); }}>
            <Text style={{ color: palette.accentText }}>
              {isMusic ? t('Mở YouTube Music', 'Open YouTube Music') : t('Mở YouTube', 'Open YouTube')}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  </View>;
}

const baseStyles = StyleSheet.create({
  panel: { paddingVertical: 14, borderRadius: 18, borderWidth: 1, borderColor: '#2c4053', backgroundColor: '#121c28' },
  expandedPanel: { flex: 1, paddingVertical: 0, borderWidth: 0, borderRadius: 0, backgroundColor: '#000' },
  details: { paddingHorizontal: 14 },
  title: { color: '#f1f5f9', fontWeight: '700', fontSize: 21 },
  help: { color: '#b7c7d6', fontSize: 12, lineHeight: 19, marginVertical: 10 },
  viewport: { width: '100%', backgroundColor: '#000' },
  inlineViewport: { aspectRatio: 16 / 9, minHeight: 200 },
  expandedViewport: { flex: 1, minHeight: 0 },
  webView: { flex: 1, backgroundColor: '#000' },
  paused: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, backgroundColor: '#c6f36c', padding: 14, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
});

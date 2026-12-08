import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { openMedia } from '../openMedia';
import type { MediaType } from '../types';
import { usePaletteStyles, useUi } from '../ui/UiProvider';

const CHROME_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const ALLOWED_EXACT_HOSTS = new Set([
  'youtu.be',
  'accounts.google.com',
  'myaccount.google.com',
  'consent.google.com',
  'ogs.google.com',
  'apis.google.com',
  'appleid.apple.com',
]);

const ALLOWED_DOMAIN_SUFFIXES = [
  'vnexpress.net',
  'thanhnien.vn',
  'tuoitre.vn',
  'youtube.com',
  'ytimg.com',
  'spotify.com',
  'scdn.co',
  'facebook.com',
];

export function isAllowedBrowserUrl(rawUrl: string): boolean {
  if (rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_EXACT_HOSTS.has(host)) return true;
    return ALLOWED_DOMAIN_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

function hostLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function resolveServiceMeta(service: MediaType, targetUrl: string): { label: string; color: string } {
  if (service === 'article') {
    const host = hostLabel(targetUrl).toLowerCase();
    if (host === 'thanhnien.vn' || host.endsWith('.thanhnien.vn')) {
      return { label: 'Thanh Niên', color: '#0072bc' };
    }
    if (host === 'tuoitre.vn' || host.endsWith('.tuoitre.vn')) {
      return { label: 'Tuổi Trẻ', color: '#ed1c24' };
    }
    return { label: 'VnExpress', color: '#9f224e' };
  }
  if (service === 'youtube') return { label: 'YouTube', color: '#e62117' };
  return { label: 'YouTube Music', color: '#ff0033' };
}

function isLightOnlySite(rawUrl: string): boolean {
  const host = hostLabel(rawUrl).toLowerCase();
  return (
    host === 'vnexpress.net' ||
    host.endsWith('.vnexpress.net') ||
    host === 'thanhnien.vn' ||
    host.endsWith('.thanhnien.vn') ||
    host === 'tuoitre.vn' ||
    host.endsWith('.tuoitre.vn')
  );
}

function isThemeableYouTubeHost(rawUrl: string): boolean {
  const host = hostLabel(rawUrl).toLowerCase();
  return host === 'm.youtube.com' || host === 'youtube.com';
}

export function youtubeThemeScript(darkMode: boolean): string {
  const f6Value = darkMode ? '400' : '80000';
  return `(function(){
    try {
      var h = (location.hostname || '').toLowerCase();
      if (h !== 'm.youtube.com' && h !== 'www.youtube.com' && h !== 'youtube.com') return;
      var target = '${f6Value}';
      var match = /(?:^|;\\s*)PREF=([^;]*)/.exec(document.cookie || '');
      var pref = match ? decodeURIComponent(match[1]) : '';
      var parts = pref ? pref.split('&').filter(Boolean) : [];
      var cur = null;
      var out = [];
      for (var i = 0; i < parts.length; i++) {
        var kv = parts[i].split('=');
        if (kv[0] === 'f6') { cur = kv[1] || ''; }
        else { out.push(parts[i]); }
      }
      if (cur === target) return;
      out.push('f6=' + target);
      document.cookie = 'PREF=' + out.join('&') + '; path=/; domain=.youtube.com; max-age=31536000; SameSite=Lax; Secure';
      if (!sessionStorage.getItem('lp_yt_theme_' + target)) {
        sessionStorage.setItem('lp_yt_theme_' + target, '1');
        location.reload();
      }
    } catch (_) {}
  })();true;`;
}

type Props = {
  restoredOffset?: number;
  onPageScroll?: (offset: number) => void;
  service: MediaType;
  url: string;
  title: string;
  onBack: () => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
};

export function InAppBrowser({ service, url, title, onBack, backHandlerRef, restoredOffset, onPageScroll }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, darkMode } = useUi();
  const webRef = useRef<WebView<Record<string, unknown>> | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(url);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setCurrentUrl(url);
    setFailed(false);
    setLoading(true);
    setCanGoBack(false);
    setCanGoForward(false);
  }, [url]);

  useEffect(() => {
    const handleHardwareBack = () => {
      if (canGoBack && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      onBack();
      return true;
    };
    if (backHandlerRef) {
      backHandlerRef.current = handleHardwareBack;
      return () => {
        if (backHandlerRef.current === handleHardwareBack) {
          backHandlerRef.current = null;
        }
      };
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => sub.remove();
  }, [backHandlerRef, canGoBack, onBack]);

  const pendingOffset = useRef(restoredOffset ?? 0);
  const activeUrl = currentUrl || url;
  const meta = resolveServiceMeta(service, activeUrl);
  const lightSite = isLightOnlySite(activeUrl);
  const syncYouTubeTheme = isThemeableYouTubeHost(url);

  function openExternally() {
    void openMedia({
      id: `ext-${service}`,
      mediaType: service,
      title,
      subtitle: meta.label,
      imageUrl: '',
      deepLink: service === 'youtube' ? 'vnd.youtube://' : null,
      webUrl: activeUrl,
      badge: meta.label.toUpperCase(),
      actionLabel: 'OPEN',
    });
  }

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Quay lại', 'Back')}
          onPress={() => {
            if (canGoBack && webRef.current) webRef.current.goBack();
            else onBack();
          }}
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        >
          <Text style={styles.navText}>←</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Tiến tới', 'Forward')}
          disabled={!canGoForward}
          onPress={() => webRef.current?.goForward()}
          style={({ pressed }) => [
            styles.navBtn,
            !canGoForward && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.navText}>→</Text>
        </Pressable>

        <View style={styles.addressBar}>
          <View style={[styles.dot, { backgroundColor: meta.color }]} />
          <Text style={styles.addressText} numberOfLines={1}>
            {hostLabel(currentUrl || url)}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Tải lại', 'Reload')}
          onPress={() => {
            setFailed(false);
            setLoading(true);
            if (failed) setAttempt((n) => n + 1);
            else webRef.current?.reload();
          }}
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        >
          <Text style={styles.navText}>↻</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mở bằng ứng dụng ngoài', 'Open externally')}
          onPress={openExternally}
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        >
          <Text style={styles.navText}>↗</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Đóng trình duyệt', 'Close browser')}
          onPress={onBack}
          style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
        >
          <Text style={styles.navText}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.webWrap}>
        {failed ? (
          <View style={styles.errorWrap}>
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>
                {t(`Không thể tải ${meta.label}`, `Failed to load ${meta.label}`)}
              </Text>
              <Text style={styles.errorDesc}>
                {t(
                  'Kết nối mạng bị gián đoạn hoặc trang không cho phép nhúng. Bạn có thể thử lại hoặc mở bằng trình duyệt/ứng dụng ngoài (↗).',
                  'Network interrupted or page blocked embedding. Retry or tap ↗ above to open externally.',
                )}
              </Text>
              <View style={styles.errorActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFailed(false);
                    setLoading(true);
                    setAttempt((n) => n + 1);
                  }}
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryText}>↻ {t('Thử lại', 'Retry')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={openExternally} style={styles.extBtn}>
                  <Text style={styles.extText}>{t('Mở ngoài ↗', 'Open external ↗')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : (
          <WebView
            key={`${url}-${attempt}-${syncYouTubeTheme ? darkMode : 'native'}`}
            ref={webRef}
            source={{ uri: url }}
            style={[styles.webview, lightSite && styles.lightWebview]}
            userAgent={CHROME_MOBILE_UA}
            originWhitelist={['*']}
            forceDarkOn={false}
            injectedJavaScriptBeforeContentLoaded={syncYouTubeTheme ? youtubeThemeScript(darkMode) : undefined}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            cacheEnabled
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            setSupportMultipleWindows={false}
            mixedContentMode="compatibility"
            onShouldStartLoadWithRequest={(request) => {
              if (request.isTopFrame === false) return true;
              return isAllowedBrowserUrl(request.url);
            }}
            onNavigationStateChange={(nav) => {
              setCanGoBack(nav.canGoBack);
              setCanGoForward(nav.canGoForward);
              if (nav.url && nav.url !== 'about:blank') setCurrentUrl(nav.url);
              setLoading(nav.loading);
            }}
            onLoadStart={() => setLoading(true)}
            onScroll={onPageScroll ? (event: NativeSyntheticEvent<NativeScrollEvent>) => {
              if (!pendingOffset.current && currentUrl === url) {
                onPageScroll(Math.max(0, event.nativeEvent.contentOffset.y));
              }
            } : undefined}
            onLoadEnd={(event) => {
              setLoading(false);
              if (event.nativeEvent.url === url && pendingOffset.current > 0) {
                const y = pendingOffset.current;
                pendingOffset.current = 0;
                webRef.current?.injectJavaScript('window.scrollTo(0,' + y + '); true;');
              }
            }}
            onError={() => {
              setLoading(false);
              setFailed(true);
            }}
          />
        )}

        {loading && !failed && (
          <View pointerEvents="none" style={styles.loadingPill}>
            <ActivityIndicator size="small" color={palette.accentIcon} />
            <Text style={styles.loadingText}>{t('Đang tải…', 'Loading…')}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1119' },
  toolbar: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: '#121c28',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#293848',
  },
  navBtn: {
    minWidth: 38,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1d2b39',
    overflow: 'hidden',
  },
  navText: { color: '#f1f5f9', fontSize: 16, fontWeight: '800' },
  disabled: { opacity: 0.38 },
  addressBar: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#0b1119',
    borderWidth: 1,
    borderColor: '#293848',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  addressText: { flex: 1, color: '#b7c7d6', fontSize: 12, fontWeight: '700' },
  webWrap: { flex: 1, position: 'relative' },
  webview: { flex: 1, backgroundColor: '#0b1119' },
  lightWebview: { backgroundColor: '#ffffff' },
  loadingPill: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderColor: '#293848',
  },
  loadingText: { color: '#b7c7d6', fontSize: 12, fontWeight: '700' },
  errorWrap: { flex: 1, padding: 20, justifyContent: 'center' },
  errorBox: {
    backgroundColor: '#121c28',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#526778',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: { color: '#f1f5f9', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  errorDesc: { color: '#b7c7d6', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  errorActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  retryBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#1d2b39',
    borderWidth: 1,
    borderColor: '#293848',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  retryText: { color: '#f1f5f9', fontSize: 13, fontWeight: '800' },
  extBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#c6f36c',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  extText: { color: '#102013', fontSize: 13, fontWeight: '800' },
  pressed: { opacity: 0.68 },
});

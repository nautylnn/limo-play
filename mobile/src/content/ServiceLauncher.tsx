import { Image } from 'expo-image';
import type { ImageSource } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaType } from '../types';
import { usePaletteStyles, useUi } from '../ui/UiProvider';

export const SERVICE_HOME_URLS: Record<MediaType, string> = {
  article: 'https://vnexpress.net',
  youtube: 'https://m.youtube.com',
  spotify: 'https://music.youtube.com',
};

export const SERVICE_APP_LINKS: Record<MediaType, string | null> = {
  article: null,
  youtube: 'vnd.youtube://',
  spotify: null,
};

const APP_ICONS = {
  vnexpress: require('../../assets/apps/vnexpress.png') as ImageSource,
  thanhnien: require('../../assets/apps/thanhnien.png') as ImageSource,
  tuoitre: require('../../assets/apps/tuoitre.png') as ImageSource,
  youtube: require('../../assets/apps/youtube.png') as ImageSource,
  ytmusic: require('../../assets/apps/ytmusic.png') as ImageSource,
} as const;

export const NEWS_SOURCES: ReadonlyArray<{
  id: string;
  label: string;
  shortLabel: string;
  icon: ImageSource;
  url: string;
  bg: string;
}> = [
  { id: 'vnexpress', label: 'VnExpress', shortLabel: 'VnExpress', icon: APP_ICONS.vnexpress, url: 'https://vnexpress.net', bg: '#9f224e' },
  { id: 'thanhnien', label: 'Thanh Niên', shortLabel: 'Thanh Niên', icon: APP_ICONS.thanhnien, url: 'https://thanhnien.vn', bg: '#0072bc' },
  { id: 'tuoitre', label: 'Tuổi Trẻ', shortLabel: 'Tuổi Trẻ', icon: APP_ICONS.tuoitre, url: 'https://tuoitre.vn', bg: '#ed1c24' },
];

const DOCK_APPS: ReadonlyArray<{
  key: string;
  service: MediaType;
  label: string;
  icon: ImageSource;
  url: string;
  bg: string;
}> = [
  ...NEWS_SOURCES.map((src) => ({
    key: src.id,
    service: 'article' as MediaType,
    label: src.shortLabel,
    icon: src.icon,
    url: src.url,
    bg: src.bg,
  })),
  { key: 'youtube', service: 'youtube', label: 'YouTube', icon: APP_ICONS.youtube, url: 'https://m.youtube.com', bg: '#ffffff' },
  { key: 'ytmusic', service: 'spotify', label: 'YT Music', icon: APP_ICONS.ytmusic, url: 'https://music.youtube.com', bg: '#18191a' },
];

const CATEGORY_META: Record<MediaType, { label: string; icon: ImageSource; bg: string }> = {
  article: { label: 'Báo điện tử', icon: APP_ICONS.vnexpress, bg: '#9f224e' },
  youtube: { label: 'YouTube', icon: APP_ICONS.youtube, bg: '#ffffff' },
  spotify: { label: 'YouTube Music', icon: APP_ICONS.ytmusic, bg: '#18191a' },
};

export function ServiceLauncherDock({
  onOpenService,
}: {
  onOpenService: (service: MediaType, url?: string, title?: string) => void;
}) {
  const styles = usePaletteStyles(baseStyles);
  const { t, language, openMode, setOpenMode, colors: palette } = useUi();
  const inApp = openMode === 'in_app';

  return (
    <View style={styles.dockCard}>
      <View style={[styles.dockHeader, language === 'vi' && styles.dockHeaderStacked]}>
        <Text style={styles.dockTitle}>{t('Ứng dụng nhanh', 'Quick apps')}</Text>
        <View style={styles.modePillWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Đổi cách mở ứng dụng', 'Toggle app open mode')}
            onPress={() => setOpenMode(inApp ? 'external' : 'in_app')}
            android_ripple={{ color: palette.border, borderless: false }}
            style={({ pressed }) => [styles.modePill, pressed && styles.pressed]}
          >
            <Text style={styles.modePillText}>
              {inApp ? t('Trình duyệt trong app ▾', 'In-app browser ▾') : t('Ứng dụng ngoài ▾', 'Phone apps ▾')}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.iconGrid}>
        {DOCK_APPS.map((item) => (
          <View key={item.key} style={styles.appTileWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('Mở', 'Open')} ${item.label}`}
              onPress={() => onOpenService(item.service, item.url, item.label)}
              android_ripple={{ color: palette.border, borderless: false }}
              style={({ pressed }) => [styles.appTile, pressed && styles.pressed]}
            >
              <View style={[styles.appIcon, { backgroundColor: item.bg }]}>
                <Image source={item.icon} style={styles.appIconImage} contentFit="cover" accessible={false} />
              </View>
              <Text style={styles.appLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

export function ServiceCategoryFooter({
  service,
  onOpenService,
}: {
  service: MediaType;
  onOpenService: (service: MediaType, url?: string, title?: string) => void;
}) {
  const styles = usePaletteStyles(baseStyles);
  const { t, openMode, setOpenMode, colors: palette } = useUi();
  const item = CATEGORY_META[service] ?? CATEGORY_META.article;
  const inApp = openMode === 'in_app';

  return (
    <View style={styles.footerCard}>
      <View style={styles.footerTop}>
        <View style={[styles.footerIcon, { backgroundColor: item.bg }]}>
          <Image source={item.icon} style={styles.appIconImage} contentFit="cover" accessible={false} />
        </View>
        <View style={styles.footerCopy}>
          <Text style={styles.footerTitle}>
            {service === 'article'
              ? t('Mở trực tiếp các trang báo', 'Open news websites directly')
              : t(`Mở trang chính ${item.label}`, `Open ${item.label}`)}
          </Text>
          <Text style={styles.footerSub}>
            {inApp
              ? t('Đang đặt: mở bằng trình duyệt trong Limo Play (lưu đăng nhập)', 'Mode: in-app browser with remembered sign-in')
              : t('Đang đặt: chuyển sang ứng dụng trên điện thoại', 'Mode: open in phone app / external browser')}
          </Text>
        </View>
      </View>

      {service === 'article' ? (
        <View style={styles.newsRow}>
          {NEWS_SOURCES.map((src) => (
            <View key={src.id} style={[styles.newsBtnWrap, { backgroundColor: src.bg }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('Mở', 'Open')} ${src.label}`}
                onPress={() => onOpenService('article', src.url, src.label)}
                android_ripple={{ color: 'rgba(255,255,255,0.22)', borderless: false }}
                style={({ pressed }) => [styles.newsBtn, pressed && styles.pressed]}
              >
                <Image source={src.icon} style={styles.newsBtnIcon} contentFit="cover" accessible={false} />
                <Text style={styles.newsBtnText} numberOfLines={1}>
                  {src.label} {inApp ? '›' : '↗'}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.primaryBtnWrap}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenService(service)}
            android_ripple={{ color: 'rgba(0,0,0,0.16)', borderless: false }}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>
              {t(`Mở ${item.label}`, `Open ${item.label}`)} {inApp ? '›' : '↗'}
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.toggleRow}>
        <View style={[styles.toggleOptionWrap, inApp && styles.toggleOptionSelected]}>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: inApp }}
            onPress={() => setOpenMode('in_app')}
            android_ripple={{ color: palette.border, borderless: false }}
            style={styles.toggleOption}
          >
            <Text style={[styles.toggleText, inApp && styles.toggleTextSelected]}>
              {t('Trình duyệt trong app', 'In-app browser')}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.toggleOptionWrap, !inApp && styles.toggleOptionSelected]}>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: !inApp }}
            onPress={() => setOpenMode('external')}
            android_ripple={{ color: palette.border, borderless: false }}
            style={styles.toggleOption}
          >
            <Text style={[styles.toggleText, !inApp && styles.toggleTextSelected]}>
              {t('Ứng dụng điện thoại', 'Phone apps')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const baseStyles = StyleSheet.create({
  dockCard: {
    backgroundColor: '#121c28',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2b3b49',
    padding: 12,
    gap: 12,
  },
  dockHeader: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dockHeaderStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  dockTitle: {
    maxWidth: '100%',
    color: '#b7c7d6',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  modePillWrap: {
    maxWidth: '100%',
    flexShrink: 1,
    borderRadius: 999,
    backgroundColor: '#1d2b39',
    borderWidth: 1,
    borderColor: '#293848',
    overflow: 'hidden',
  },
  modePill: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  modePillText: { color: '#c6f36c', fontSize: 11.5, fontWeight: '800' },
  iconGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  appTileWrap: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  appTile: { alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 14 },
  appIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#293848',
  },
  appIconImage: { width: '100%', height: '100%' },
  appLabel: { color: '#f1f5f9', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  footerCard: {
    backgroundColor: '#121c28',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2b3b49',
    padding: 14,
    gap: 12,
    marginTop: 4,
  },
  footerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#293848',
  },
  footerCopy: { flex: 1, minWidth: 0, gap: 2 },
  footerTitle: { color: '#f1f5f9', fontSize: 15, fontWeight: '800' },
  footerSub: { color: '#b7c7d6', fontSize: 12, lineHeight: 17 },
  newsRow: { flexDirection: 'row', gap: 8 },
  newsBtnWrap: { flex: 1, borderRadius: 11, overflow: 'hidden' },
  newsBtn: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: 11,
  },
  newsBtnIcon: { width: 18, height: 18, borderRadius: 5 },
  newsBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  primaryBtnWrap: {
    borderRadius: 12,
    backgroundColor: '#c6f36c',
    overflow: 'hidden',
  },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: '#102013', fontSize: 14, fontWeight: '800' },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleOptionWrap: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: '#1d2b39',
    borderWidth: 1,
    borderColor: '#293848',
    overflow: 'hidden',
  },
  toggleOption: {
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  toggleOptionSelected: { borderColor: '#c6f36c' },
  toggleText: { color: '#b7c7d6', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  toggleTextSelected: { color: '#c6f36c', fontWeight: '800' },
  pressed: { opacity: 0.7 },
});

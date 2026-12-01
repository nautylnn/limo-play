import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, ScrollViewProps, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { MediaCard } from '../types';
import { vnexpressUrl } from './router';
import { MediaTile } from './MediaTile';
import { durationLabel } from './duration';

type Props = { item: MediaCard; full: boolean; onReadFull: () => void; onBack: () => void; onScroll?: ScrollViewProps['onScroll']; related?: MediaCard[]; onOpen?: (item: MediaCard) => Promise<void> };

export function ArticleReader({ item, full, onReadFull, onBack, related = [], onOpen, onScroll }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  return <View style={styles.reader}>
    <View style={styles.toolbar}>
      <Pressable accessibilityRole="button" style={styles.back} onPress={onBack}>
        <Text style={styles.accent}>‹ {full ? t('Về tóm tắt', 'Back to summary') : t('Quay lại', 'Back')}</Text>
      </Pressable>
      <Text style={styles.source}>{full ? t('Bài gốc · VnExpress', 'Original · VnExpress') : 'VnExpress'}</Text>
    </View>
    {full ? <ArticlePage url={item.webUrl} /> :
      <ScrollView onScroll={onScroll} scrollEventThrottle={32} style={styles.reader} contentContainerStyle={styles.summary}>
        <Text style={styles.accent}>VNEXPRESS · {durationLabel(item, language)}</Text>
        <Text accessibilityRole="header" style={styles.title}>{item.title}</Text>
        {!!item.imageUrl && <Image source={{ uri: item.imageUrl }} resizeMode="cover" style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14 }} />}
        <Text style={styles.source}>{t('Tóm tắt từ RSS VnExpress', 'Summary from VnExpress RSS')}</Text>
        <Text style={styles.paragraph}>
          {item.description?.trim() || t('Chưa có tóm tắt.', 'No summary available.')}
        </Text>
        <Pressable accessibilityRole="button" style={styles.primary} onPress={onReadFull}>
          <Text style={styles.primaryText}>{t('Đọc bài gốc', 'Read original')}</Text>
        </Pressable>
        {onOpen && related.length > 0 && <><Text style={styles.title}>{t('Tin tức khác trên VnExpress', 'More news on VnExpress')}</Text>{related.map(card => <MediaTile key={card.id} item={card} onOpen={onOpen} />)}</>}
      </ScrollView>}
  </View>;
}

function ArticlePage({ url }: { url: string }) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const [failed, setFailed] = useState(false);
  if (failed) return <View style={styles.error}>
    <Text accessibilityLiveRegion="polite" style={styles.paragraph}>
      {t('Không tải được bài gốc từ VnExpress. Kiểm tra kết nối rồi thử lại.', 'Could not load the original VnExpress article. Check your connection and retry.')}
    </Text>
    <Pressable accessibilityRole="button" style={styles.primary} onPress={() => setFailed(false)}>
      <Text style={styles.primaryText}>{t('Thử lại', 'Retry')}</Text>
    </Pressable>
  </View>;

  return <WebView
    source={{ uri: url }}
    style={styles.page}
    // Handle navigation ourselves so blocked URLs are never handed off by the whitelist.
    originWhitelist={['*']}
    onShouldStartLoadWithRequest={request => vnexpressUrl(request.url) !== null}
    setSupportMultipleWindows
    onOpenWindow={() => {}}
    allowFileAccess={false}
    mixedContentMode="never"
    thirdPartyCookiesEnabled={false}
    startInLoadingState
    renderLoading={() => <View style={styles.loading}>
      <ActivityIndicator accessibilityLabel={t('Đang tải bài gốc', 'Loading original article')} color={palette.accentIcon} />
    </View>}
    onError={() => setFailed(true)}
    onHttpError={() => setFailed(true)}
  />;
}

const baseStyles = StyleSheet.create({
  reader: { flex: 1, minHeight: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingHorizontal: 12, columnGap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#526778' },
  back: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  accent: { color: '#c6f36c', fontWeight: '700' },
  source: { color: '#b7c7d6', fontWeight: '600', fontSize: 13 },
  summary: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 18, gap: 12 },
  title: { color: '#f1f5f9', fontWeight: '800', fontSize: 25 },
  paragraph: { color: '#e2e8f0', fontSize: 16, lineHeight: 25 },
  primary: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: '#c6f36c', borderRadius: 12 },
  primaryText: { color: '#102013', fontWeight: '800' },
  page: { flex: 1 },
  error: { padding: 18, gap: 12 },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b1119' },
});

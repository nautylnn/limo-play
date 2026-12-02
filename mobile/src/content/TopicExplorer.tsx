import type { ScrollViewProps } from 'react-native';
import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { fetchTopicCatalog, fetchTopicContent } from '../api';
import type { MediaCard, MediaType, Topic, TopicCatalog, TopicContent } from '../types';
import { foldSearchText } from './searchText';

type Load<T> = { status: 'loading' | 'error' } | { status: 'ready'; data: T };

export function useTopicExplorer() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<Load<TopicCatalog> | null>(null);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [content, setContent] = useState<Load<TopicContent>>({ status: 'loading' });
  const contentRequest = useRef(0);

  async function loadCatalog() {
    setCatalog({ status: 'loading' });
    try { setCatalog({ status: 'ready', data: await fetchTopicCatalog() }); }
    catch { setCatalog({ status: 'error' }); }
  }

  function show() {
    setOpen(true);
    if (!catalog || catalog.status === 'error') void loadCatalog();
  }

  async function select(next: Topic) {
    Keyboard.dismiss();
    setTopic(next);
    setContent({ status: 'loading' });
    const id = ++contentRequest.current;
    try {
      const data = await fetchTopicContent(next.id);
      if (id === contentRequest.current) setContent({ status: 'ready', data });
    } catch {
      if (id === contentRequest.current) setContent({ status: 'error' });
    }
  }

  function back() {
    if (!open) return false;
    if (topic) {
      contentRequest.current += 1;
      setTopic(null);
    } else {
      setOpen(false);
    }
    return true;
  }

  return { open, show, back, query, setQuery, catalog, loadCatalog, topic, select, content };
}

const sources: ReadonlyArray<{ kind: MediaType; label: string }> = [
  { kind: 'article', label: 'Tin tức · VnExpress, Thanh Niên, Tuổi Trẻ' },
  { kind: 'youtube', label: 'Video · YouTube' },
  { kind: 'spotify', label: 'Nhạc · YouTube Music' },
];
const scopeLabel = { provider: 'Kết quả từ API', rss: 'Bài gần đây từ RSS', demo: 'Dữ liệu mẫu' };

async function openReference(url: string) {
  try { await openBrowserAsync(url); }
  catch { Alert.alert('Không thể mở nguồn', 'Kiểm tra kết nối và thử lại.'); }
}

type Props = { onScroll?: ScrollViewProps['onScroll']; 
  explorer: ReturnType<typeof useTopicExplorer>;
  renderCard: (item: MediaCard) => ReactNode;
  openProvider: (kind: 'youtube' | 'spotify', query: string) => Promise<void>;
};

export function TopicExplorer({ onScroll, explorer, renderCard, openProvider }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const { catalog, topic, query, content } = explorer;
  const terms = foldSearchText(query).trim().split(/\s+/);
  const visible = catalog?.status === 'ready'
    ? catalog.data.topics.filter(item => {
      const keywords = foldSearchText([item.title, item.category, item.summary, ...Object.values(item.queries)].join(' '));
      return terms.every(term => keywords.includes(term));
    })
    : [];

  return <ScrollView onScroll={onScroll} scrollEventThrottle={32} key={topic?.id ?? 'topic-list'} style={styles.scroll}
    contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" style={styles.link} onPress={explorer.back}>
      <Text style={styles.linkText}>‹ {topic ? t('Danh sách chủ đề', 'Topics') : 'Discover'}</Text>
    </Pressable>
    {topic ? <>
      <View style={styles.intro}>
        <Text style={styles.label}>{topic.category}</Text>
        <Text accessibilityRole="header" style={styles.heading}>{topic.title}</Text>
        <Text style={styles.muted}>{topic.summary}</Text>
        <Pressable accessibilityRole="link" style={styles.link}
          onPress={() => { void openReference(topic.referenceUrl); }}>
          <Text style={styles.linkText}>{t('Nguồn tham chiếu', 'Reference')} · {topic.referenceLabel} ↗</Text>
        </Pressable>
      </View>
      {content.status === 'loading' && <ActivityIndicator accessibilityLabel={t('Đang tìm nội dung', 'Finding content')} color={palette.accentIcon} />}
      {content.status === 'error' && <Pressable accessibilityRole="button" style={styles.link}
        onPress={() => { void explorer.select(topic); }}>
        <Text style={styles.linkText}>{t('Không tải được nội dung. Thử lại', 'Could not load content. Retry')}</Text>
      </Pressable>}
      {sources.map(({ kind, label }) => {
        const result = content.status === 'ready' ? content.data.sources[kind] : null;
        return <View key={kind} style={styles.group}>
          <Text accessibilityRole="header" style={styles.section}>{t(label, { article: 'News · VnExpress, Thanh Niên, Tuổi Trẻ', youtube: 'Video · YouTube', spotify: 'Music · YouTube Music' }[kind])}</Text>
          {kind === 'spotify' && topic.musicContext &&
            <Text style={styles.muted}>{t('Nhạc gợi ý theo ngữ cảnh của chủ đề.', 'Music suggestions relate to the topic context.')}</Text>}
          {result && <>
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {t(scopeLabel[result.scope], { provider: 'API results', rss: 'Recent RSS items', demo: 'Sample data' }[result.scope])} · {result.items.length} {t('kết quả', 'results')}
            </Text>
            {result.items.length > 0 ? <View style={styles.cards}>
              {result.items.map(renderCard)}
            </View> : <Text style={styles.muted}>{t('Chưa có nội dung phù hợp từ nguồn này.', 'No matching content from this source.')}</Text>}
          </>}
          {kind !== 'article' && (!result || result.scope !== 'provider' || !result.items.length) &&
            <Pressable accessibilityRole="link" style={styles.link}
              onPress={() => { void openProvider(kind, topic.queries[kind]); }}>
              <Text style={styles.linkText}>{t('Tìm trên', 'Search on')} {kind === 'youtube' ? 'YouTube' : 'YouTube Music'} ↗</Text>
            </Pressable>}
        </View>;
      })}
    </> : <>
      <Text accessibilityRole="header" style={styles.heading}>{t('Chủ đề nổi bật', 'Featured topics')}</Text>
      {catalog?.status === 'ready' && <>
        <Text style={styles.muted}>{t('Danh mục biên tập · Rà soát', 'Editorial catalogue · Reviewed')} {catalog.data.reviewedOn.split('-').reverse().join('/')}</Text>
        <TextInput accessibilityLabel={t('Tìm chủ đề nổi bật', 'Search featured topics')} placeholder={t('Ví dụ: CKTG, xe buýt, K-pop', 'Try Worlds, bus, K-pop')}
          placeholderTextColor={palette.muted} style={styles.input} value={query} onChangeText={explorer.setQuery}
          returnKeyType="search" maxLength={100} />
        <Text style={styles.muted} accessibilityLiveRegion="polite">{visible.length}/{catalog.data.topics.length} {t('chủ đề', 'topics')}</Text>
        <View style={styles.cards}>
          {visible.map(item => <Pressable key={item.id} accessibilityRole="button"
            onPress={() => { void explorer.select(item); }}
            style={({ pressed }) => [styles.topic, pressed && styles.pressed]}>
            <Text style={styles.label}>{item.category}</Text>
            <Text style={styles.section}>{item.title}</Text>
            <Text style={styles.muted} numberOfLines={2}>{item.summary}</Text>
          </Pressable>)}
        </View>
        {!visible.length && <Text style={styles.muted}>{t('Không tìm thấy chủ đề. Thử một từ khóa ngắn hơn.', 'No topics found. Try a shorter query.')}</Text>}
      </>}
      {catalog?.status === 'loading' && <ActivityIndicator accessibilityLabel={t('Đang tải chủ đề', 'Loading topics')} color={palette.accentIcon} />}
      {catalog?.status === 'error' && <Pressable accessibilityRole="button" style={styles.link}
        onPress={() => { void explorer.loadCatalog(); }}>
        <Text style={styles.linkText}>{t('Không tải được danh sách. Thử lại', 'Could not load the list. Retry')}</Text>
      </Pressable>}
    </>}
  </ScrollView>;
}

const baseStyles = StyleSheet.create({
  scroll: { flex: 1 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 12 },
  intro: { gap: 6 },
  heading: { color: '#f1f5f9', fontSize: 24, fontWeight: '800' },
  section: { color: '#f1f5f9', fontSize: 16, fontWeight: '800' },
  muted: { color: '#b7c7d6', fontSize: 14 },
  label: { color: '#c6f36c', fontSize: 12, fontWeight: '700' },
  link: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
  linkText: { color: '#c6f36c', fontSize: 14, fontWeight: '700' },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: '#526778', paddingHorizontal: 12, color: '#f1f5f9', backgroundColor: '#121c28' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  topic: { flexBasis: 280, flexGrow: 1, maxWidth: '100%', minHeight: 92, gap: 5, padding: 12, borderRadius: 12, backgroundColor: '#121c28', borderWidth: 1, borderColor: '#2b3b49' },
  group: { gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#526778' },
  pressed: { opacity: 0.68 },
});

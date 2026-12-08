import type { ScrollViewProps } from 'react-native';
import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { foldSearchText } from '../content/searchText';
import { BlockPuzzleScreen } from './BlockPuzzleScreen';
import { newPuzzle, puzzleStatus, TURN_LIMIT } from './blockPuzzle';
import type { Puzzle } from './blockPuzzle';

const game = {
  title: 'Xếp khối nhanh',
  description: 'Đặt khối vào bàn 6×6 và lấp đầy hàng hoặc cột để ghi điểm.',
  tags: 'game giải đố xếp hình block puzzle offline chơi nhanh',
};
const keywords = foldSearchText(`${game.title} Quick Blocks ${game.tags}`);

type Props = { onScroll?: ScrollViewProps['onScroll'];  visible: boolean; playing: boolean; onPlay: () => void; onBack: () => void };

export function GameSection({ onScroll, visible, playing, onPlay, onBack }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const [query, setQuery] = useState('');
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);

  const showingBoard = visible && playing && puzzle !== null;

  const matches = foldSearchText(query).trim().split(/\s+/).every(term => keywords.includes(term));
  const finished = puzzle !== null && puzzleStatus(puzzle) !== 'playing';
  const action = finished ? t('Xem kết quả', 'View result') : puzzle?.moves ? t('Tiếp tục ván', 'Continue round') : t('Chơi ngay', 'Play now');

  function openGame() {
    Keyboard.dismiss();
    if (!puzzle) setPuzzle(newPuzzle());
    onPlay();
  }

  return <>
    {puzzle && (
      <View style={{ flex: 1, display: showingBoard ? 'flex' : 'none' }} importantForAccessibility={showingBoard ? 'auto' : 'no-hide-descendants'}>
        <BlockPuzzleScreen puzzle={puzzle} onChange={setPuzzle} onBack={onBack} />
      </View>
    )}
    {visible && !showingBoard && <ScrollView onScroll={onScroll} scrollEventThrottle={32} style={styles.screen} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.intro}>
      <Text accessibilityRole="header" style={styles.title}>Game</Text>
      <Text style={styles.subtitle}>{t('Game chơi nhanh có sẵn trên thiết bị.', 'Quick games available on this device.')}</Text>
    </View>

    <View style={styles.search}>
      <TextInput
        accessibilityLabel={t('Tìm trò chơi', 'Search games')}
        placeholder={t('Tìm theo tên hoặc thể loại', 'Search by title or genre')}
        placeholderTextColor={palette.muted}
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        maxLength={80}
        returnKeyType="search"
        onSubmitEditing={Keyboard.dismiss}
      />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel={t('Xóa từ khóa trò chơi', 'Clear game search')}
        style={styles.clear} onPress={() => setQuery('')}>
        <Text style={styles.clearText}>×</Text>
      </Pressable>}
    </View>

    {matches ? <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.iconBox} accessible={false}>
          <Text style={styles.icon}>▦</Text>
        </View>
        <View style={styles.cardTitle}>
          <Text style={styles.label}>{t('GIẢI ĐỐ · OFFLINE', 'PUZZLE · OFFLINE')}</Text>
          <Text accessibilityRole="header" style={styles.gameTitle}>{t(game.title, 'Quick Blocks')}</Text>
        </View>
      </View>
      <Text style={styles.subtitle}>{t(game.description, 'Place shapes on a 6×6 board. Fill rows or columns to score.')}</Text>
      <Text style={styles.subtitle}>{t('Tối đa', 'Up to')} {TURN_LIMIT} {t('lượt mỗi ván', 'moves per round')}</Text>
      {puzzle && puzzle.moves > 0 && <Text style={styles.progress}>
        {finished ? t('Ván đã kết thúc', 'Round finished') : t('Ván đang chơi', 'Round in progress')} · {puzzle.score} {t('điểm', 'points')} · {puzzle.moves}/{TURN_LIMIT} {t('lượt', 'moves')}
      </Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={`${action}: ${t(game.title, 'Quick Blocks')}`}
        onPress={openGame} style={({ pressed }) => [styles.play, pressed && styles.pressed]}>
        <Text style={styles.playText}>{action}</Text>
      </Pressable>
    </View> : <Text accessibilityLiveRegion="polite" style={[styles.card, styles.subtitle]}>
      {t('Không tìm thấy trò chơi phù hợp. Thử tên khác hoặc xóa từ khóa.', 'No matching games. Try another title or clear search.')}
    </Text>}
  </ScrollView>}
  </>;
}

const baseStyles = StyleSheet.create({
  screen: { flex: 1 },
  page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, paddingBottom: 28, gap: 16 },
  intro: { gap: 5 },
  title: { color: '#f1f5f9', fontSize: 24, fontWeight: '800' },
  subtitle: { color: '#b7c7d6', fontSize: 14, lineHeight: 20 },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#526778', borderRadius: 12, backgroundColor: '#121c28' },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: '#f1f5f9', paddingHorizontal: 12, fontSize: 15 },
  clear: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  clearText: { color: '#f1f5f9', fontSize: 22 },
  card: { gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#2b3b49', backgroundColor: '#121c28' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 52, height: 52, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#24352d' },
  icon: { color: '#c6f36c', fontSize: 29 },
  cardTitle: { flex: 1, minWidth: 0, gap: 3 },
  label: { color: '#c6f36c', fontSize: 11, fontWeight: '800' },
  gameTitle: { color: '#f1f5f9', fontSize: 18, fontWeight: '800' },
  progress: { color: '#e2e8f0', fontSize: 14, fontWeight: '700' },
  play: { alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: '#c6f36c' },
  playText: { color: '#102013', fontWeight: '800' },
  pressed: { opacity: 0.7 },
});

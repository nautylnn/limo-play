import type { ScrollViewProps } from 'react-native';
import { usePaletteStyles, useUi } from '../ui/UiProvider';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { canPlace, newPuzzle, placePiece, puzzleStatus, SHAPES, TURN_LIMIT } from './blockPuzzle';
import type { Puzzle } from './blockPuzzle';
import { useGameSounds } from './soundEffects';

const colors = ['#213243', '#c6f36c', '#78c6fa', '#f7a66c'];
const previewAxis = [0, 1, 2];

type Props = { onScroll?: ScrollViewProps['onScroll'];  puzzle: Puzzle; onChange: (next: Puzzle) => void; onBack: () => void };

export function BlockPuzzleScreen({ onScroll, puzzle, onChange, onBack }: Props) {
  const styles = usePaletteStyles(baseStyles);
  const { t, colors: palette, language } = useUi();
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const [selected, setSelected] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [previousMove, setPreviousMove] = useState<Puzzle | null>(null);
  const sounds = useGameSounds(muted);
  const status = puzzleStatus(puzzle);
  const playing = status === 'playing';
  const piece = selected === null ? null : puzzle.tray[selected];
  const shape = piece == null ? null : SHAPES[piece];
  const valid = (row: number, column: number) => !!shape && canPlace(puzzle.board, shape, row, column);

  function place(row: number, column: number) {
    if (selected === null || !playing) return;
    const next = placePiece(puzzle, selected, row, column);
    if (next === puzzle) return;
    const nextStatus = puzzleStatus(next);
    if (nextStatus === 'complete') {
      sounds.play('win');
    } else if (nextStatus === 'blocked') {
      sounds.play('lose');
    } else if (next.lines > puzzle.lines) {
      sounds.play('clear');
    } else {
      sounds.play('place');
    }
    setPreviousMove(puzzle);
    onChange(next);
    setSelected(null);
  }

  function restart() {
    onChange(newPuzzle());
    setPreviousMove(null);
    setSelected(null);
  }

  function confirmRestart() {
    if (!puzzle.moves) { restart(); return; }
    Alert.alert(t('Bắt đầu ván mới?', 'Start a new round?'),
      t('Điểm và các nước đi của ván này sẽ bị xóa.', 'The score and moves for this round will be cleared.'),
      [
        { text: t('Hủy', 'Cancel'), style: 'cancel' },
        { text: t('Ván mới', 'New round'), onPress: restart },
      ]);
  }

  function undo() {
    if (!previousMove) return;
    onChange(previousMove);
    setPreviousMove(null);
    setSelected(null);
  }

  const instruction = status === 'complete' ? t(`Hoàn thành ván! Bạn đã đặt đủ ${TURN_LIMIT} khối.`, `Round complete! You placed ${TURN_LIMIT} shapes.`)
    : status === 'blocked' ? t('Hết chỗ cho các khối còn lại. Bạn có thể bắt đầu ván mới.', 'No space for the remaining shapes. Start a new round.')
    : !shape ? t('Chọn một khối rồi chạm vào ô góc trên trái để đặt.', 'Select a shape, then tap its top-left board cell.')
    : puzzle.board.some((row, y) => row.some((_, x) => valid(y, x)))
      ? t('Chạm vào một ô có chấm để đặt khối.', 'Tap a dotted cell to place the shape.')
      : t('Khối này không vừa ở đâu. Hãy chọn khối khác.', 'This shape does not fit. Choose another shape.');

  return <ScrollView onScroll={onScroll} scrollEventThrottle={32} style={styles.scroll} contentContainerStyle={styles.page}>
    <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}>
      <Text style={styles.accent}>{t('‹ Danh mục Game', '‹ Game catalogue')}</Text>
    </Pressable>
    <View style={[styles.layout, wide && styles.wide]}>
      <View style={styles.controls}>
        <Text style={styles.kicker}>{t('GAME CHƠI NHANH', 'QUICK GAME')}</Text>
        <Text accessibilityRole="header" style={styles.title}>{t('Xếp khối nhanh', 'Quick Blocks')}</Text>
        <Text style={styles.muted}>{t('Lấp đầy một hàng hoặc cột để dọn ô và ghi điểm.', 'Fill a row or column to clear cells and score points.')}</Text>
        <View style={styles.stats}>
          <Text style={styles.stat}>{t('Điểm', 'Score')} {puzzle.score}</Text>
          <Text style={styles.stat}>{t('Lượt', 'Moves')} {puzzle.moves}/{TURN_LIMIT}</Text>
          <Text style={styles.stat}>{t('Dòng', 'Lines')} {puzzle.lines}</Text>
        </View>
        <View style={styles.tray}>
          {puzzle.tray.map((id, slot) => {
            const preview = id === null ? null : SHAPES[id];
            const disabled = !playing || preview === null;
            return <Pressable key={slot} accessibilityRole="button"
              accessibilityLabel={preview ? t(`Khối ${slot + 1}, ${preview.name}`, `Shape ${slot + 1}, ${preview.cells.length} blocks`) : t(`Khối ${slot + 1}, đã đặt`, `Shape ${slot + 1}, placed`)}
              accessibilityState={{ selected: selected === slot, disabled }} disabled={disabled}
              onPress={() => setSelected(slot)}
              style={({ pressed }) => [styles.piece, selected === slot && styles.selected, pressed && styles.pressed]}>
              {preview ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.preview}>
                {previewAxis.map(y => <View key={y} style={styles.previewRow}>
                  {previewAxis.map(x => <View key={x} style={[styles.previewCell,
                    preview.cells.some(([dr, dc]) => dr === y && dc === x) && { backgroundColor: colors[slot + 1] }]} />)}
                </View>)}
              </View> : <Text style={styles.muted}>✓</Text>}
            </Pressable>;
          })}
        </View>
        <Text accessibilityLiveRegion="polite" style={[styles.muted, !playing && styles.accent]}>{instruction}</Text>
        <View style={styles.actionRow}>
          <Pressable accessibilityRole="button" style={({ pressed }) => [styles.reset, pressed && styles.pressed]} onPress={confirmRestart}><Text style={styles.resetText}>{t('Ván mới', 'New round')}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !previousMove }}
            disabled={!previousMove} onPress={undo} style={[styles.reset, !previousMove && styles.disabled]}>
            <Text style={styles.resetText}>{t('Hoàn tác', 'Undo')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={muted ? t('Bật âm thanh', 'Unmute sound effects') : t('Tắt âm thanh', 'Mute sound effects')}
            style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
            onPress={() => setMuted((old) => !old)}
          >
            <Text style={styles.resetText}>{muted ? t('🔇 Tắt tiếng', '🔇 Sound off') : t('🔊 Âm thanh', '🔊 Sound on')}</Text>
          </Pressable>
        </View>
      </View>
      <View style={[styles.board, wide && styles.wideBoard]} accessibilityLabel={t('Bàn xếp khối 6 hàng, 6 cột', 'Block board, 6 rows and 6 columns')}>
        {puzzle.board.map((row, y) => <View key={y} style={styles.row}>
          {row.map((value, x) => {
            const target = playing && valid(y, x);
            return <Pressable key={x} accessibilityRole="button"
              accessibilityLabel={t(`Hàng ${y + 1}, cột ${x + 1}${value ? ', đã có khối' : target ? ', đặt được' : ', trống'}`, `Row ${y + 1}, column ${x + 1}${value ? ', occupied' : target ? ', can place' : ', empty'}`)}
              accessibilityState={{ disabled: !target }} disabled={!target} onPress={() => place(y, x)}
              style={({ pressed }) => [styles.cell, { backgroundColor: colors[value] }, pressed && styles.pressed]}>
              {target && <View style={styles.dot} />}
            </Pressable>;
          })}
        </View>)}
      </View>
    </View>
  </ScrollView>;
}

const baseStyles = StyleSheet.create({
  scroll: { flex: 1 },
  page: { width: '100%', maxWidth: 840, alignSelf: 'center', padding: 14, paddingBottom: 26 },
  back: { minHeight: 48, alignSelf: 'flex-start', justifyContent: 'center' },
  accent: { color: '#c6f36c', fontWeight: '800' },
  layout: { gap: 14 },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  controls: { flex: 1, minWidth: 0, gap: 8 },
  kicker: { color: '#c6f36c', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#f1f5f9', fontSize: 26, fontWeight: '900' },
  muted: { color: '#b7c7d6', fontSize: 14, lineHeight: 20 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stat: { backgroundColor: '#213243', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, color: '#f1f5f9', fontWeight: '700' },
  tray: { flexDirection: 'row', gap: 8 },
  piece: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#314659', borderRadius: 10, backgroundColor: '#121c28' },
  selected: { borderColor: '#c6f36c' },
  preview: { gap: 2 },
  previewRow: { flexDirection: 'row', gap: 2 },
  previewCell: { width: 11, height: 11, borderRadius: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reset: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', borderRadius: 10, paddingHorizontal: 14, backgroundColor: '#213243', overflow: 'hidden' },
  resetText: { color: '#f1f5f9', fontWeight: '700' },
  board: { width: '100%', maxWidth: 360, alignSelf: 'center', gap: 4, padding: 6, borderRadius: 12, backgroundColor: '#101b27' },
  wideBoard: { flex: 1, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', gap: 4 },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#c6f36c' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});

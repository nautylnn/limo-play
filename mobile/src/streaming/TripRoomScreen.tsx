import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { API_URL } from './api';
import { HlsPlayer } from './HlsPlayer';
import { projectedPosition } from './types';
import { useTripRoom } from './useTripRoom';

function Action({ title, onPress, disabled = false, primary = false }: {
  title: string; onPress: () => void; disabled?: boolean; primary?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} accessibilityLabel={title}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, disabled && styles.disabled, pressed && { opacity: 0.65 }]}>
    <Text style={[styles.buttonText, primary && { color: '#102013' }]}>{title}</Text>
  </Pressable>;
}

export function TripRoomScreen() {
  const [joined, setJoined] = useState(false);
  const [roomId, setRoomId] = useState('LIMO-001');
  const [draft, setDraft] = useState('LIMO-001');
  const [inputError, setInputError] = useState('');
  const { width, fontScale } = useWindowDimensions();
  const twoColumns = width >= 840 && fontScale <= 1.3;
  const room = useTripRoom(roomId, joined);
  const current = room.items.find(item => item.id === room.snapshot?.itemId);
  const connected = room.status === 'connected';
  const disabled = !connected || room.pending;
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(timer); }, []);
  const join = () => {
    const value = draft.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,24}$/.test(value)) { setInputError('Use 1–24 letters, digits or hyphens.'); return; }
    setInputError('');
    setJoined(true);
    if (roomId === value) room.reconnect();
    else setRoomId(value);
  };

  return (
    <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={[styles.heading, twoColumns && styles.headingWide]}>
            <View style={twoColumns && styles.grow}><Text style={styles.eyebrow}>WATCH TOGETHER</Text><Text style={styles.title}>Your shared screen.</Text><Text style={styles.subtitle}>Press Join room to connect. Switching to another tab leaves the room and stops its player.</Text></View>
            <View style={styles.pill}><View style={[styles.dot, { backgroundColor: connected ? '#c6f36c' : '#ffcf8b' }]} /><Text style={styles.text}>{joined ? room.status.toUpperCase() : 'NOT JOINED'}</Text></View>
          </View>
          <View style={[styles.columns, twoColumns && styles.columnsWide]}>
            <View style={[styles.sidebar, twoColumns && styles.sidebarWide]}>
              <View style={styles.panel}>
                <Text style={styles.eyebrow}>TRIP ROOM</Text><Text style={styles.roomCode}>{roomId}</Text>
                <View style={styles.stats}><View><Text style={styles.statNumber}>{connected ? room.snapshot?.members ?? 0 : '—'}</Text><Text style={styles.small}>connected devices</Text></View><View><Text style={styles.statNumber}>v{room.snapshot?.version ?? 0}</Text><Text style={styles.small}>room state</Text></View></View>
                <Text style={styles.label}>Room code</Text>
                <TextInput accessibilityLabel="Room code" value={draft} onChangeText={setDraft} autoCapitalize="characters" autoCorrect={false} maxLength={24} style={styles.input} placeholderTextColor="#9aaabb" onSubmitEditing={join} />
                <Action title="Join room" primary onPress={join} />
                {joined && <Action title="Leave room" onPress={() => setJoined(false)} />}
                {!!inputError && <Text style={styles.error}>{inputError}</Text>}
                <View style={styles.divider} />
                <Text style={styles.small}>Everyone in a room can control its Limo demo stream. Different rooms play independently.</Text>
              </View>
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>Connection</Text><Text selectable style={styles.endpoint}>{API_URL}</Text>
                {!!room.error && <Text style={styles.error}>{room.error}</Text>}
                <Action title="Reconnect" disabled={!joined} onPress={room.reconnect} />
                <Text style={styles.small}>Automatic retry is enabled. Return from airplane mode to test resynchronization.</Text>
              </View>
              <Text style={styles.small}>CLASSROOM MVP · Sessions reset when the server restarts. Use one backend worker.</Text>
            </View>
            <View style={[styles.main, twoColumns && styles.grow]}>
              <View style={styles.panel}>
                <View style={styles.row}><Text style={styles.panelTitle}>{current?.title ?? 'Your shared player'}</Text><Text style={styles.tag}>HLS</Text></View>
                {room.snapshot?.itemId && current ? (
                  <HlsPlayer key={current.id} itemId={current.id} snapshot={room.snapshot} connected={connected} />
                ) : (
                  <View style={styles.placeholder}><Text style={styles.playIcon}>▷</Text><Text style={styles.panelTitle}>The next stop is your choice.</Text><Text style={styles.subtitle}>Select one of the demo streams below.</Text></View>
                )}
                <View style={styles.controls}>
                  <Action title="−10 seconds" disabled={disabled || !current} onPress={() => room.command('seek', { positionMs: Math.max(0, Math.round(projectedPosition(room.snapshot!) - 10000)) })} />
                  <Action title={room.snapshot?.state === 'playing' ? 'Pause room' : 'Play room'} primary disabled={disabled || !current} onPress={() => room.command(room.snapshot?.state === 'playing' ? 'pause' : 'play')} />
                  <Action title="+10 seconds" disabled={disabled || !current} onPress={() => room.command('seek', { positionMs: Math.min(90000, Math.round(projectedPosition(room.snapshot!) + 10000)) })} />
                  <Action title="Restart" disabled={disabled || !current} onPress={() => room.command('seek', { positionMs: 0 })} />
                </View>
                {room.pending && <Text style={styles.subtitle}>Waiting for room confirmation…</Text>}
              </View>
              <Text style={styles.sectionTitle}>Limo Originals <Text style={styles.small}>/ synthetic demo media</Text></Text>
              {!room.items.length && <View style={styles.panel}>{joined && <ActivityIndicator color="#c6f36c" />}<Text style={styles.subtitle}>{joined ? 'Connecting to your backend…' : 'Join a room to load the shared catalog.'}</Text></View>}
              <View style={styles.cards}>
                {room.items.map((item, index) => (
                  <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Select ${item.title}`} disabled={disabled || !item.ready}
                    onPress={() => room.command('load', { itemId: item.id })}
                    style={({ pressed }) => [styles.card, { borderColor: current?.id === item.id ? item.accent : '#293848' }, disabled && styles.disabled, pressed && { opacity: 0.7 }]}>
                    <View style={[styles.art, { backgroundColor: index === 0 ? '#213c31' : '#1d314a' }]}><Text style={[styles.artNumber, { color: item.accent }]}>0{index + 1}</Text><Text style={[styles.artGlyph, { color: item.accent }]}>{index === 0 ? '◉' : '▥'}</Text></View>
                    <View style={styles.cardCopy}><Text style={styles.panelTitle}>{item.title}</Text><Text style={styles.subtitle}>{item.subtitle}</Text><Text style={[styles.cardAction, { color: item.accent }]}>{!item.ready ? 'MEDIA MISSING' : current?.id === item.id ? 'SELECTED IN ROOM' : 'SELECT FOR EVERYONE →'}</Text></View>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
          <Text style={styles.footer}>Synthetic video and quiet test tones generated for this project. No external account required.</Text>
        </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1119' },
  page: { padding: 24, paddingBottom: 44, maxWidth: 1600, alignSelf: 'center', width: '100%' },
  heading: { alignItems: 'flex-start', gap: 12, marginBottom: 24 },
  headingWide: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  eyebrow: { color: '#c6f36c', fontWeight: '800', fontSize: 10, letterSpacing: 1.8, marginBottom: 8 },
  title: { color: '#f1f5f9', fontSize: 34, fontWeight: '800', letterSpacing: -1 },
  subtitle: { color: '#b2bdc9', fontSize: 13, lineHeight: 20, marginTop: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#17212d', padding: 12, borderRadius: 20 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { color: '#eff4f8', fontSize: 11, fontWeight: '700' },
  columns: { gap: 22 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  main: { minWidth: 0 },
  sidebar: { gap: 16 },
  sidebarWide: { width: 260 },
  panel: { borderRadius: 18, borderWidth: 1, borderColor: '#293848', padding: 18, backgroundColor: '#121c28' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  panelTitle: { color: '#f1f5f9', fontWeight: '700', fontSize: 17 },
  tag: { color: '#c6f36c', backgroundColor: '#273b2c', paddingVertical: 5, paddingHorizontal: 9, borderRadius: 8, fontWeight: '800', fontSize: 10 },
  placeholder: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b141d', borderRadius: 12, padding: 16 },
  playIcon: { color: '#c6f36c', fontSize: 64, marginBottom: 8 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  button: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#233143', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#c6f36c' },
  buttonText: { color: '#eef3f9', fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.45 },
  sectionTitle: { color: '#f1f5f9', fontSize: 20, fontWeight: '700', marginTop: 26, marginBottom: 14 },
  small: { color: '#b2bdc9', fontSize: 12, fontWeight: '400', lineHeight: 19 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: { flexBasis: 230, flexGrow: 1, maxWidth: '100%', borderWidth: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#121c28' },
  art: { height: 120, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  artNumber: { fontSize: 44, fontWeight: '300' },
  artGlyph: { fontSize: 64 },
  cardCopy: { padding: 16 },
  cardAction: { fontSize: 10, letterSpacing: 1, fontWeight: '800', marginTop: 16 },
  roomCode: { color: '#f1f5f9', fontSize: 27, fontWeight: '800', marginBottom: 18 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 22 },
  statNumber: { color: '#f1f5f9', fontSize: 25, fontWeight: '800' },
  label: { color: '#b2bdc9', fontSize: 12, marginBottom: 8 },
  input: { minHeight: 48, backgroundColor: '#0b141e', borderColor: '#435269', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, color: '#f1f5f9', marginBottom: 10, fontSize: 16 },
  divider: { height: 1, backgroundColor: '#293848', marginVertical: 18 },
  error: { color: '#ffcf8b', marginVertical: 12, fontSize: 13, lineHeight: 19 },
  endpoint: { color: '#b2bdc9', fontSize: 12, marginVertical: 14 },
  footer: { color: '#b2bdc9', fontSize: 11, marginTop: 28 },
});

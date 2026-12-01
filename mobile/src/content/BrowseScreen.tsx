import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { API_URL, request } from '../streaming/api';
import { BrowseEvent, EventCatalog, EventSource, filteredEvents, statusLabel } from './events';

export function BrowseScreen({ onWatch, player, onClearPlayer }: { onWatch: (source: EventSource, title: string) => void; player: ReactNode; onClearPlayer: () => void }) {
  const [catalog, setCatalog] = useState<EventCatalog | null>(null);
  const [game, setGame] = useState('all'); const [status, setStatus] = useState('all'); const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const generation = useRef(0);
  const load = useCallback(async () => {
    const n = ++generation.current; setLoading(true); setError('');
    try {
      const result = await request<EventCatalog>('/api/v2/events');
      if (n === generation.current) setCatalog(result);
    } catch (cause) { if (n === generation.current) setError(cause instanceof Error ? cause.message : 'Catalog unavailable'); }
    finally { if (n === generation.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);
  const details = catalog?.events.find(item => item.id === selected);
  const items = filteredEvents(catalog?.events ?? [], game, status, query);
  const button = (label: string, action: () => void, chosen = false) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} onPress={action} style={[styles.button, chosen && styles.chosen]}><Text style={[styles.buttonText, chosen && { color: '#102013' }]}>{label}</Text></Pressable>;
  const openDetails = (item: BrowseEvent) => { onClearPlayer(); setSelected(item.id); };
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { void load(); }} tintColor="#c6f36c" />}>
    <Text style={styles.eyebrow}>BROWSE / WATCH NOW</Text><Text style={styles.heading}>{details ? details.title : 'Pick your game. Find your stream.'}</Text>
    <Text style={styles.help}>Curated catalog · No automatic live detection · Every viewer has an independent player.</Text>
    {error ? <View style={styles.panel}><Text style={styles.error}>{error}</Text><Text style={styles.help}>{API_URL}</Text>{button('Retry events', () => { void load(); })}</View> : null}
    {loading && !catalog && <ActivityIndicator color="#c6f36c" />}
    {details ? <>
      {button('Back to events', () => { onClearPlayer(); setSelected(null); })}
      <View style={styles.panel}><Text style={styles.eyebrow}>{statusLabel(details.status)}</Text><Text style={styles.title}>{details.teams.length ? details.teams.join('  vs  ') : details.tournament}</Text>
        <Text style={styles.help}>{details.note}</Text>{details.startsAt && <Text style={styles.help}>Scheduled: {new Date(details.startsAt).toLocaleString()}</Text>}
        <Text style={styles.help}>Select a broadcast source. A live channel does not prove which match is currently on air.</Text>
        {details.sources.map(source => <View key={source.id} style={styles.source}><Text style={styles.title}>{source.label}</Text><Text style={styles.help}>{source.provider.toUpperCase()} · {source.language} · {source.status}</Text>
          {button(source.status === 'replay' ? `Watch replay · ${source.label}` : `Watch now · ${source.label}`, () => onWatch(source, details.title))}
        </View>)}
        {button('View data source', () => { void Linking.openURL(details.referenceUrl).catch(() => setError('Could not open reference page.')); })}
      </View>
      {player}
    </> : <>
      <TextInput accessibilityLabel="Search events" placeholder="Search event, tournament or team" placeholderTextColor="#9aabbd" value={query} onChangeText={setQuery} style={styles.input} />
      <View style={styles.row}>{[['all', 'All games'], ['dota2', 'Dota 2'], ['lol', 'League of Legends']].map(([id, label]) => button(label, () => setGame(id), game === id))}</View>
      <View style={styles.row}>{[['all', 'All statuses'], ['live', 'Live'], ['upcoming', 'Upcoming'], ['replay', 'Replays'], ['unknown', 'Unverified']].map(([id, label]) => button(label, () => setStatus(id), status === id))}</View>
      {!loading && !items.length && <View style={styles.panel}><Text style={styles.title}>No matching events</Text><Text style={styles.help}>Live/upcoming entries appear only when curated data supports them. Try All statuses, another game or refresh.</Text></View>}
      <View style={styles.cards}>{items.map(item => <View key={item.id} style={styles.card}>
        <View style={[styles.art, { backgroundColor: item.game === 'dota2' ? '#4b272c' : '#173e4c' }]}><Text style={styles.game}>{item.game === 'dota2' ? 'DOTA 2' : 'LEAGUE OF LEGENDS'}</Text><Text style={styles.eyebrow}>{statusLabel(item.status)}</Text></View>
        <View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.help}>{item.tournament}{item.teams.length ? ` · ${item.teams.join(' vs ')}` : ''}</Text><Text style={styles.help}>{item.sources.length} source(s) · {[...new Set(item.sources.map(s => s.language))].join(', ')}</Text>
          {button(item.status === 'replay' ? 'Watch replay' : item.status === 'upcoming' ? 'View sources' : 'Watch now', () => openDetails(item))}
        </View></View>)}</View>
    </>}
    <Text style={styles.help}>Refresh: {catalog ? new Date(catalog.generatedAt).toLocaleString() : 'not loaded'}. Backend stores event/source metadata; the official provider delivers video.</Text>
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { padding: 22, gap: 16, paddingBottom: 44, maxWidth: 1280, width: '100%', alignSelf: 'center' },
  eyebrow: { color: '#c6f36c', fontWeight: '800', fontSize: 10, letterSpacing: 1.3 }, heading: { color: '#f1f5f9', fontSize: 29, fontWeight: '800' },
  help: { color: '#b7c7d6', lineHeight: 20, fontSize: 13 }, title: { color: '#f1f5f9', fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, button: { minHeight: 48, padding: 14, borderRadius: 12, backgroundColor: '#233143', justifyContent: 'center', alignItems: 'center' },
  chosen: { backgroundColor: '#c6f36c' }, buttonText: { color: '#f1f5f9', fontWeight: '700', fontSize: 13 },
  panel: { padding: 18, borderRadius: 16, borderWidth: 1, borderColor: '#304255', backgroundColor: '#121c28', gap: 14 },
  input: { color: '#f1f5f9', borderWidth: 1, borderColor: '#435269', borderRadius: 12, minHeight: 48, paddingHorizontal: 14 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, card: { flexBasis: 240, flexGrow: 1, maxWidth: '100%', borderWidth: 1, borderColor: '#304255', borderRadius: 16, overflow: 'hidden' },
  art: { minHeight: 120, padding: 18, justifyContent: 'space-between', gap: 16 }, game: { color: '#f1f5f9', fontSize: 21, fontWeight: '900' }, copy: { padding: 18, backgroundColor: '#121c28', gap: 14 },
  source: { padding: 14, borderRadius: 12, backgroundColor: '#1c2b3b', gap: 10 }, error: { color: '#ffcf8b' },
});

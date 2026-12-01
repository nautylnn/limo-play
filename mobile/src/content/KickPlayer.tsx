import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useInlineVideoStyle } from '../useInlineVideoStyle';

export function KickPlayer({ channel, title }: { channel: string; title: string }) {
  const inlineVideoStyle = useInlineVideoStyle();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('Loading official KICK player…');
  const failed = useRef(false);
  const valid = /^[a-zA-Z0-9_-]{1,50}$/.test(channel);
  const url = `https://player.kick.com/${encodeURIComponent(channel)}?autoplay=false`;
  const source = useMemo(() => ({ uri: url }), [url]);
  const open = () => { void Linking.openURL(`https://kick.com/${encodeURIComponent(channel)}`).catch(() => setMessage('Could not open KICK. Check Internet access.')); };
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  if (!valid) return <Text style={{ color: '#ffcf8b' }}>Invalid KICK channel.</Text>;
  return <View style={styles.panel}>
    <Text style={styles.title}>{title}</Text><Text style={styles.help}>KICK · {channel} · Independent official player</Text>
    {active && <WebView key={attempt} source={source} style={[styles.video, inlineVideoStyle]} allowsFullscreenVideo allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction javaScriptEnabled setSupportMultipleWindows
      onShouldStartLoadWithRequest={request => request.isTopFrame === false || request.url === 'about:blank' || request.url.startsWith('https://player.kick.com/')}
      onOpenWindow={open} onLoadEnd={() => { if (!failed.current) setMessage('Use the KICK player to check whether this channel is online. Playback availability is controlled by KICK.'); }}
      onError={() => { failed.current = true; setMessage('KICK could not load. Retry or open the channel on KICK.'); }}
      onHttpError={() => { failed.current = true; setMessage('KICK returned an error or access check. Use Open KICK if embedding is unavailable.'); }} />}
    <Text style={styles.help}>{message}</Text>
    <View style={styles.row}><Pressable accessibilityRole="button" style={styles.button} onPress={() => { failed.current = false; setMessage('Loading official KICK player…'); setAttempt(n => n + 1); }}><Text>Retry player</Text></Pressable><Pressable accessibilityRole="button" style={styles.button} onPress={open}><Text>Open KICK</Text></Pressable></View>
    <Text style={styles.help}>Video loads directly from KICK. This app does not verify live status or bypass provider access checks.</Text>
  </View>;
}
const styles = StyleSheet.create({
  panel: { padding: 18, borderWidth: 1, borderColor: '#304255', borderRadius: 16, backgroundColor: '#121c28', gap: 10 },
  title: { color: '#f1f5f9', fontSize: 20, fontWeight: '700' }, help: { color: '#b7c7d6', lineHeight: 20, fontSize: 12 },
  video: { flex: 0, width: '100%', aspectRatio: 16 / 9, minHeight: 200, backgroundColor: '#000' },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' }, button: { backgroundColor: '#c6f36c', minHeight: 48, padding: 14, borderRadius: 12, justifyContent: 'center' },
});

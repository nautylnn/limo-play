import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { playbackUrl } from '../streaming/api';
import type { StreamItem } from '../streaming/types';
import { useInlineVideoStyle } from '../useInlineVideoStyle';

export function PersonalHlsPlayer({ item }: { item: StreamItem }) {
  const inlineVideoStyle = useInlineVideoStyle();
  const player = useVideoPlayer(null, instance => { instance.timeUpdateEventInterval = 0.5; instance.volume = 0.6; });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: false });
  const time = useEvent(player, 'timeUpdate');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const restore = useRef<{ position: number; playing: boolean } | null>(null);
  const loadSequence = useRef(0);
  useEventListener(player, 'statusChange', event => {
    if (event.status === 'readyToPlay' && restore.current) {
      const saved = restore.current;
      restore.current = null;
      player.currentTime = Math.min(saved.position, Math.max(0, item.durationMs / 1000 - 0.1));
      if (saved.playing) player.play();
    }
  });
  const refresh = () => {
    restore.current = { position: player.currentTime, playing: player.playing };
    setAttempt(value => value + 1);
  };
  useEffect(() => {
    const sequence = ++loadSequence.current;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      setLoading(true);
      setMessage('');
      try {
        const source = await playbackUrl(item.id);
        if (sequence !== loadSequence.current) return;
        await player.replaceAsync({ uri: source.url, contentType: 'hls', metadata: { title: item.title } });
        if (sequence !== loadSequence.current) return;
        renewal = setTimeout(refresh, Math.max(10000, source.expiresAt * 1000 - Date.now() - 60000));
      } catch (cause) {
        if (sequence === loadSequence.current) setMessage(cause instanceof Error ? cause.message : 'Could not load HLS');
      } finally { if (sequence === loadSequence.current) setLoading(false); }
    };
    void load();
    return () => { loadSequence.current++; if (renewal) clearTimeout(renewal); };
  }, [item.id, attempt, player]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => subscription.remove();
  }, [player]);
  const ready = !loading && status === 'readyToPlay';
  return <View style={styles.panel}>
    <Text style={styles.title}>{item.title}</Text>
    <Text style={styles.help}>PERSONAL PLAYBACK · Your controls affect only this device.</Text>
    <VideoView player={player} nativeControls style={[styles.video, inlineVideoStyle]} contentFit="contain" fullscreenOptions={{ enable: true }} />
    <Text style={styles.help}>{Math.floor(time?.currentTime ?? 0)}s / {item.durationMs / 1000}s · {loading ? 'Loading signed HLS…' : status} · {isPlaying ? 'Playing' : 'Paused'}</Text>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" disabled={!ready} style={[styles.button, !ready && styles.disabled]} onPress={() => { if (player.playing) player.pause(); else { if (player.currentTime >= item.durationMs / 1000 - 0.2) player.currentTime = 0; player.play(); } }}><Text>{isPlaying ? 'Pause' : 'Play'}</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={!ready} style={[styles.button, !ready && styles.disabled]} onPress={() => { player.currentTime = Math.max(0, player.currentTime - 10); }}><Text>−10 seconds</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={!ready} style={[styles.button, !ready && styles.disabled]} onPress={() => { player.currentTime = Math.min(item.durationMs / 1000, player.currentTime + 10); }}><Text>+10 seconds</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={!ready} style={[styles.button, !ready && styles.disabled]} onPress={() => { player.currentTime = 0; }}><Text>Restart</Text></Pressable>
    </View>
    {(!!message || status === 'error') && <View><Text style={styles.error}>{message || error?.message || 'Video unavailable. Check Wi-Fi and retry.'}</Text><Pressable accessibilityRole="button" style={styles.button} onPress={refresh}><Text>Retry video</Text></Pressable></View>}
  </View>;
}

const styles = StyleSheet.create({
  panel: { padding: 18, borderWidth: 1, borderColor: '#2c4053', borderRadius: 18, backgroundColor: '#121c28' },
  title: { color: '#f1f5f9', fontSize: 21, fontWeight: '700' },
  help: { color: '#b7c7d6', fontSize: 12, lineHeight: 19, marginVertical: 10 },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#03090f' },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  button: { minHeight: 48, backgroundColor: '#c6f36c', borderRadius: 12, padding: 14, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  disabled: { opacity: 0.4 },
  error: { color: '#ffcf8b', marginTop: 10 },
});

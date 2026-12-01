import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { playbackUrl } from './api';
import { projectedPosition, RoomSnapshot } from './types';
import { useInlineVideoStyle } from '../useInlineVideoStyle';

interface Props {
  itemId: string;
  snapshot: RoomSnapshot;
  connected: boolean;
}

export function HlsPlayer({ itemId, snapshot, connected }: Props) {
  const inlineVideoStyle = useInlineVideoStyle();
  const player = useVideoPlayer(null, instance => {
    instance.loop = false;
    instance.volume = 0.6;
    instance.timeUpdateEventInterval = 0.5;
  });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const timeEvent = useEvent(player, 'timeUpdate');
  const currentTime = timeEvent?.currentTime ?? 0;
  const [sourceError, setSourceError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(false);
  const latest = useRef({ snapshot, connected });
  latest.current = { snapshot, connected };

  // Only room snapshots change playback. Native controls are disabled to avoid
  // local play/pause events echoing back as commands and creating feedback loops.
  const sync = () => {
    const state = latest.current;
    if (!state.connected) { player.pause(); return; }
    if (player.status !== 'readyToPlay') return;
    const target = projectedPosition(state.snapshot) / 1000;
    if (Math.abs(player.currentTime - target) > 1.25) player.currentTime = target;
    if (state.snapshot.state === 'playing' && target < 90) player.play();
    else player.pause();
  };
  useEventListener(player, 'statusChange', ({ status: next }) => {
    if (next === 'readyToPlay') sync();
  });

  useEffect(() => {
    let cancelled = false;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      setLoading(true);
      setSourceError('');
      try {
        const source = await playbackUrl(itemId);
        if (cancelled) return;
        await player.replaceAsync({ uri: source.url, contentType: 'hls', metadata: { title: 'Limo Play Demo' } });
        if (cancelled) return;
        sync();
        // Refresh before the URL expires, including when the same item is replayed.
        renewal = setTimeout(() => setAttempt(value => value + 1), Math.max(10000, source.expiresAt * 1000 - Date.now() - 60000));
      } catch (cause) {
        if (!cancelled) setSourceError(cause instanceof Error ? cause.message : 'Could not load video');
      } finally { if (!cancelled) setLoading(false); }
    };
    void load();
    return () => { cancelled = true; if (renewal) clearTimeout(renewal); };
    // Remount on item changes; attempts refresh only the media URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, attempt, player]);

  useEffect(() => { sync(); }, [snapshot, connected, loading]);

  return (
    <View>
      <View style={[styles.frame, inlineVideoStyle]}>
        <VideoView player={player} style={styles.video} nativeControls={false} contentFit="contain" />
        {(loading || status === 'loading') && !sourceError && (
          <View pointerEvents="none" style={styles.overlay}><ActivityIndicator color="#c6f36c" /><Text style={styles.label}>Buffering HLS…</Text></View>
        )}
        {(!!sourceError || status === 'error') && (
          <View style={styles.overlay}>
            <Text style={styles.label}>{sourceError || error?.message || 'Playback failed'}</Text>
            <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.button}><Text>Retry video</Text></Pressable>
          </View>
        )}
      </View>
      <View style={styles.footer}>
        <Text style={styles.label}>{Math.floor(currentTime)}s / 90s · HLS adaptive · 180p / 360p</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute video' : 'Mute video'} style={styles.mute} onPress={() => { player.muted = !muted; setMuted(!muted); }}>
          <Text style={styles.label}>{muted ? 'Unmute' : 'Mute'}</Text>
        </Pressable>
      </View>
      {!connected && <Text style={styles.warning}>Playback paused while reconnecting. The room will resync automatically.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#03090f', borderRadius: 16, overflow: 'hidden' },
  video: { width: '100%', height: '100%' },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,10,16,0.85)', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  label: { color: '#e5ecf2', fontSize: 12 },
  button: { minHeight: 48, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: '#c6f36c', borderRadius: 12 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  mute: { minHeight: 48, minWidth: 64, justifyContent: 'center', alignItems: 'center' },
  warning: { color: '#ffcf8b', marginBottom: 12 },
});

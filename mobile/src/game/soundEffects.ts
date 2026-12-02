import { useCallback, useRef } from 'react';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';

export type GameSoundKind = 'place' | 'clear' | 'win' | 'lose';

const SOUND_SOURCES: Record<GameSoundKind, number> = {
  place: require('../../assets/sfx/place.wav'),
  clear: require('../../assets/sfx/clear.wav'),
  win: require('../../assets/sfx/win.wav'),
  lose: require('../../assets/sfx/lose.wav'),
};

function configurePlayer(player: VideoPlayer) {
  player.loop = false;
  player.volume = 0.85;
  player.audioMixingMode = 'mixWithOthers';
}

export function useGameSounds(muted = false) {
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const placePlayer = useVideoPlayer(SOUND_SOURCES.place, configurePlayer);
  const clearPlayer = useVideoPlayer(SOUND_SOURCES.clear, configurePlayer);
  const winPlayer = useVideoPlayer(SOUND_SOURCES.win, configurePlayer);
  const losePlayer = useVideoPlayer(SOUND_SOURCES.lose, configurePlayer);

  const play = useCallback(
    (kind: GameSoundKind) => {
      if (mutedRef.current) return;
      const target =
        kind === 'win'
          ? winPlayer
          : kind === 'lose'
            ? losePlayer
            : kind === 'clear'
              ? clearPlayer
              : placePlayer;
      try {
        target.replay();
      } catch {
        try {
          target.currentTime = 0;
          target.play();
        } catch {
          // Audio playback is best-effort and must never break gameplay.
        }
      }
    },
    [clearPlayer, losePlayer, placePlayer, winPlayer],
  );

  return { play };
}

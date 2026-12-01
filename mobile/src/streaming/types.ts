export interface StreamItem {
  id: string;
  title: string;
  subtitle: string;
  durationMs: number;
  accent: string;
  ready: boolean;
}

export interface RoomSnapshot {
  type: 'snapshot';
  roomId: string;
  itemId: string | null;
  state: 'playing' | 'paused';
  positionMs: number;
  version: number;
  members: number;
  serverTimestamp: number;
  receivedAt: number;
}

export type CommandAction = 'load' | 'play' | 'pause' | 'seek';
export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function projectedPosition(snapshot: RoomSnapshot): number {
  const elapsed = snapshot.state === 'playing' ? Math.max(0, Date.now() - snapshot.receivedAt) : 0;
  return Math.min(90000, snapshot.positionMs + elapsed);
}

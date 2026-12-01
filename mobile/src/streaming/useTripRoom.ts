import { AppState } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { enroll, getItems, joinRoom, socketUrl } from './api';
import { CommandAction, ConnectionStatus, RoomSnapshot, StreamItem } from './types';

export function useTripRoom(roomId: string, enabled = true) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [items, setItems] = useState<StreamItem[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [generation, setGeneration] = useState(0);
  const socket = useRef<WebSocket | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const pendingRef = useRef(false);
  const commandTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const identity = useRef(`device-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const clearPending = useCallback(() => {
    if (commandTimeout.current) clearTimeout(commandTimeout.current);
    pendingRef.current = false;
    setPending(false);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStatus('offline');
      setSnapshot(null);
      setError('');
      snapshotRef.current = null;
      clearPending();
      return;
    }
    let disposed = false;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setInterval> | undefined;
    let lastMessage = Date.now();
    snapshotRef.current = null;
    setSnapshot(null);
    setError('');
    setStatus('connecting');
    clearPending();

    const schedule = () => {
      if (disposed || retry) return;
      setStatus('reconnecting');
      retry = setTimeout(() => {
        retry = undefined;
        void connect();
      }, Math.min(8000, 1000 * 2 ** Math.min(attempts++, 3)));
    };

    const connect = async () => {
      try {
        const { accessToken } = await enroll(identity.current);
        const [catalog, joined] = await Promise.all([getItems(accessToken), joinRoom(roomId, accessToken)]);
        if (disposed) return;
        setItems(catalog.items);
        // WebSocket's first snapshot is authoritative; never send from HTTP join state.
        const ws = new WebSocket(socketUrl(joined.sessionId));
        socket.current = ws;
        lastMessage = Date.now();
        ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: accessToken }));
        ws.onmessage = (event) => {
          if (disposed || socket.current !== ws) return;
          lastMessage = Date.now();
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'snapshot' && message.roomId === joined.sessionId &&
                typeof message.version === 'number' && typeof message.positionMs === 'number') {
              if (snapshotRef.current && message.version < snapshotRef.current.version) return;
              const next = { ...message, receivedAt: Date.now() } as RoomSnapshot;
              const oldVersion = snapshotRef.current?.version ?? -1;
              snapshotRef.current = next;
              setSnapshot(next);
              setStatus('connected');
              setError('');
              attempts = 0;
              if (next.version > oldVersion) clearPending();
            } else if (message.type === 'error') {
              setError(message.message ?? 'Room command failed');
              clearPending();
            }
          } catch { setError('Invalid server message. Please reconnect.'); }
        };
        ws.onerror = () => { if (!disposed) setError('Connection interrupted. Retrying automatically.'); ws.close(); };
        ws.onclose = () => {
          if (disposed || socket.current !== ws) return;
          clearPending();
          // A restarted server can reset version to zero. A new connection accepts it.
          snapshotRef.current = null;
          schedule();
        };
      } catch (cause) {
        if (disposed) return;
        setError(cause instanceof Error ? cause.message : 'Backend unreachable');
        schedule();
      }
    };
    void connect();
    watchdog = setInterval(() => {
      const ws = socket.current;
      if (ws && Date.now() - lastMessage > 12000) {
        setStatus('offline');
        ws.close();
      }
    }, 3000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && !disposed) setGeneration(value => value + 1);
    });
    return () => {
      disposed = true;
      if (retry) clearTimeout(retry);
      if (watchdog) clearInterval(watchdog);
      if (commandTimeout.current) clearTimeout(commandTimeout.current);
      subscription.remove();
      socket.current?.close();
      socket.current = null;
    };
  }, [roomId, enabled, generation, clearPending]);

  const command = useCallback((action: CommandAction, extra: { itemId?: string; positionMs?: number } = {}) => {
    const ws = socket.current;
    const current = snapshotRef.current;
    if (status !== 'connected' || ws?.readyState !== WebSocket.OPEN || !current || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    ws.send(JSON.stringify({ type: 'command', commandId: `${Date.now()}-${Math.random()}`,
      expectedVersion: current.version, action, ...extra }));
    commandTimeout.current = setTimeout(() => {
      clearPending();
      setError('No acknowledgement. Reconnect before trying again.');
      setStatus('reconnecting');
      ws.close();
    }, 5000);
  }, [status, clearPending]);

  return { status, snapshot, items, error, pending, command,
    reconnect: () => setGeneration(value => value + 1) };
}

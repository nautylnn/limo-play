import { useCallback, useEffect, useRef, useState } from 'react';
import { enroll, getItems } from '../streaming/api';
import type { StreamItem } from '../streaming/types';

// Personal playback needs catalog/media requests only. There is no room socket.
export function usePersonalCatalog() {
  const [items, setItems] = useState<StreamItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const { accessToken } = await enroll(`personal-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      const result = await getItems(accessToken);
      if (current === generation.current) setItems(result.items);
    } catch (cause) {
      if (current === generation.current) setError(cause instanceof Error ? cause.message : 'Backend unreachable');
      // Retain the last valid catalog in memory after a failed refresh.
    } finally { if (current === generation.current) setLoading(false); }
  }, []);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);
  return { items, loading, error, reload: load };
}

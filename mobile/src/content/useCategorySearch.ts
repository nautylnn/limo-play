import { useEffect, useRef, useState } from 'react';
import { searchMedia } from '../api';
import type { MediaCard, MediaType, SearchResponse } from '../types';
import { foldSearchText } from './searchText';

type SearchState =
  | { status: 'loading' }
  | { status: 'ready'; items: MediaCard[]; scope: SearchResponse['scope'] | 'catalog' };

export function useCategorySearch() {
  const [drafts, setDrafts] = useState<Partial<Record<MediaType, string>>>({});
  const [results, setResults] = useState<Partial<Record<MediaType, SearchState>>>({});
  const pending = useRef(new Map<MediaType, AbortController>());

  useEffect(() => {
    const requests = pending.current;
    return () => {
      for (const request of requests.values()) request.abort();
      requests.clear();
    };
  }, []);

  function edit(kind: MediaType, text: string) {
    pending.current.get(kind)?.abort();
    pending.current.delete(kind);
    setDrafts(previous => ({ ...previous, [kind]: text }));
    setResults(previous => ({ ...previous, [kind]: undefined }));
  }

  async function submit(kind: MediaType, text: string, catalog: MediaCard[]) {
    const query = text.trim().replace(/\s+/g, ' ');
    if (query.length < 2 || pending.current.has(kind)) return;

    const request = new AbortController();
    pending.current.set(kind, request);
    setResults(previous => ({ ...previous, [kind]: { status: 'loading' } }));
    const timeout = setTimeout(() => request.abort(), 8000);
    let result: SearchState;
    try {
      result = { status: 'ready', ...await searchMedia(kind, query, request.signal) };
    } catch {
      const terms = foldSearchText(query).split(' ');
      const items = catalog.filter(card => {
        const text = foldSearchText(`${card.title} ${card.subtitle} ${card.description ?? ''}`);
        return terms.every(term => text.includes(term));
      });
      result = { status: 'ready', items, scope: 'catalog' };
    } finally {
      clearTimeout(timeout);
    }
    if (pending.current.get(kind) === request) {
      pending.current.delete(kind);
      setResults(previous => ({ ...previous, [kind]: result }));
    }
  }

  return { drafts, results, edit, submit };
}

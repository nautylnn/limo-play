import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { activeBaseUrl, isLocalBackendEnabled } from '../api';
import type { MediaCard } from '../types';
import { useUi } from './UiProvider';

export interface AccountPreferences {
  news?: string;
  video?: string;
  music?: string;
}

type Role = 'user' | 'admin';
interface Profile {
  username: string;
  role: Role;
  favorites: MediaCard[];
  preferences: AccountPreferences;
}
interface Session {
  token: string;
  role: Role;
}
interface AccountState {
  origin: string;
  session: Session;
  profile: Profile;
}

interface Account {
  profile: Profile | null;
  origin: string | null;
  busy: boolean;
  error: string;
  errorStatus?: number;
  clearError: () => void;
  signIn: (username: string, password: string, register: boolean) => Promise<void>;
  signOut: () => void;
  toggleFavorite: (item: MediaCard) => Promise<void>;
  savePreference: (group: keyof AccountPreferences, value: string) => Promise<void>;
}

const AccountContext = createContext<Account | null>(null);

class AccountError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(
  origin: string,
  path: string,
  method = 'GET',
  body?: unknown,
  token?: string,
): Promise<T> {
  const url = origin + '/api/v1' + path;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const result = await fetch(url, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (result.url && result.url !== url) throw new Error('Unexpected redirect.');
    if (!result.ok) {
      const payload = await result.json().catch(() => ({}));
      throw new AccountError(result.status, typeof payload.detail === 'string'
        ? payload.detail
        : 'Invalid data. Check the form and try again.');
    }
    return result.status === 204 ? undefined as T : await result.json() as T;
  } finally {
    clearTimeout(timeout);
  }
}

export function favoriteKey(card: MediaCard): string {
  return card.mediaType + ':' + card.id;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { prefsReady, serverUrl, t } = useUi();
  const [state, setState] = useState<AccountState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number>();
  function clearError() {
    setErrorStatus(undefined);
    setError('');
  }
  const lock = useRef(false);
  const origin = prefsReady && !isLocalBackendEnabled() ? activeBaseUrl() : null;
  const activeOrigin = useRef(origin);
  activeOrigin.current = origin;
  const active = state?.origin === origin ? state : null;

  useEffect(() => {
    setState(previous => previous?.origin === origin ? previous : null);
    clearError();
  }, [origin, serverUrl]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    clearError();
    try { await action(); }
    catch (cause) {
      if (activeOrigin.current === origin) {
        if (cause instanceof AccountError && cause.status === 401 && active) setState(null);
        setErrorStatus(cause instanceof AccountError ? cause.status : undefined);
        setError(cause instanceof AccountError ? cause.message : t('Không thể kết nối. Thử lại.', 'Could not connect. Try again.'));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function signIn(username: string, password: string, register: boolean) {
    if (!origin) return Promise.resolve();
    return run(async () => {
      await request(origin, '/auth/config');
      const credentials = { username, password };
      if (register) await request(origin, '/auth/register', 'POST', credentials);
      const session = await request<Session>(origin, '/auth/login', 'POST', credentials);
      const profile = await request<Profile>(origin, '/me', 'GET', undefined, session.token);
      if (activeOrigin.current === origin) setState({ origin, session, profile });
    });
  }

  function signOut() {
    if (!active || lock.current) return;
    setState(null);
    setError('');
    void request(active.origin, '/auth/logout', 'POST', undefined, active.session.token).catch(() => {});
  }

  function toggleFavorite(item: MediaCard) {
    if (!active) return Promise.resolve();
    return run(async () => {
      const key = favoriteKey(item);
      const liked = !active.profile.favorites.some(card => favoriteKey(card) === key);
      await request(active.origin, '/me/favorites', 'PUT', { item, liked }, active.session.token);
      setState(previous => previous?.session.token === active.session.token ? {
        ...previous,
        profile: { ...previous.profile, favorites: liked
          ? [item, ...previous.profile.favorites]
          : previous.profile.favorites.filter(card => favoriteKey(card) !== key) },
      } : previous);
    });
  }

  function savePreference(group: keyof AccountPreferences, value: string) {
    if (!active) return Promise.resolve();
    return run(async () => {
      const preferences = { ...active.profile.preferences, [group]: value };
      await request(active.origin, '/me/preferences', 'PUT', { group, value }, active.session.token);
      setState(previous => previous?.session.token === active.session.token
        ? { ...previous, profile: { ...previous.profile, preferences } } : previous);
    });
  }

  return (
    <AccountContext.Provider value={{ profile: active?.profile ?? null, origin, busy, error, errorStatus, clearError, signIn, signOut, toggleFavorite, savePreference }}>
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  return useContext(AccountContext);
}

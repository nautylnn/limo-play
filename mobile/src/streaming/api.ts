import { RoomSnapshot, StreamItem } from './types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000').replace(/\/+$/, '');

export async function request<T>(path: string, token?: string, body?: object): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(typeof payload?.detail === 'string' ? payload.detail : `Request failed (${response.status})`);
    }
    return await response.json() as T;
  } catch (cause) {
    if (controller.signal.aborted) throw new Error(`Backend timeout (8s). Check ${API_URL} on this phone, then reconnect.`);
    throw cause;
  } finally { clearTimeout(timeout); }
}

export async function enroll(installationId: string) {
  return request<{ accessToken: string }>('/api/v2/auth/device', undefined, { installationId });
}

export async function getItems(token: string) {
  return request<{ items: StreamItem[] }>('/api/v2/channels/limo-video/items', token);
}

export async function joinRoom(roomId: string, token: string) {
  return request<{ sessionId: string; snapshot: RoomSnapshot }>('/api/v2/sessions/join', token, { roomId });
}

export async function playbackUrl(assetId: string) {
  // A fresh short-lived device token also recovers after a backend restart.
  const { accessToken } = await enroll(`player-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  return request<{ url: string; expiresAt: number; contentType: 'hls' }>(
    '/api/v2/playback/token', accessToken, { assetId },
  );
}

export function socketUrl(roomId: string) {
  return `${API_URL.replace(/^http/, 'ws')}/ws/v2/sessions/${encodeURIComponent(roomId)}`;
}

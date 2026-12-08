function isPrivateIPv4(host: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  const octets = host.split('.').map(Number);
  if (octets.some(octet => octet > 255)) return false;
  const [first, second] = octets;
  return first === 10 || (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
}

export function parsePairingLink(link: string): string | null {
  try {
    // React Native's URL implementation only extracts host/port for HTTP(S).
    const match = /^limoplay:\/\/pair\/?\?server=([^&#]+)$/.exec(link);
    if (!match) return null;
    const raw = decodeURIComponent(match[1]);
    if (!/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?\/?$/i.test(raw)) return null;
    const server = new URL(raw);
    if (server.port && (Number(server.port) < 1 || Number(server.port) > 65535)) return null;
    if (server.username || server.password || server.pathname !== '/' || server.hash || server.search) return null;
    if (server.protocol === 'https:') return server.origin;
    if (server.protocol === 'http:' && server.port === '8000' && isPrivateIPv4(server.hostname)) {
      return server.origin;
    }
    return null;
  } catch {
    return null;
  }
}

import { createHash } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';

const base = 'http://127.0.0.1:18000';
const levels = (process.env.LOAD_USERS ?? '2,10,25,50,100').split(',').map(Number);
const seconds = Number(process.env.LOAD_SECONDS ?? 10);
const refreshFeed = process.env.LOAD_REFRESH_FEED === '1';
if (!levels.every(n => Number.isInteger(n) && n >= 1 && n <= 100)
    || !Number.isInteger(seconds) || seconds < 2 || seconds > 300) {
  throw new Error('Use 1–100 users and 2–300 seconds per stage.');
}
let fixture;
for (let attempt = 0; attempt < 30 && !fixture; attempt++) {
  try {
    const response = await fetch(base + '/load-fixture', { signal: AbortSignal.timeout(1000) });
    if (response.ok) fixture = await response.json();
  } catch { /* wait for the isolated service */ }
  if (!fixture) await pause(500);
}
if (fixture?.mode !== 'isolated' || fixture.users < Math.max(...levels) || !fixture.playlistId) {
  throw new Error('Start the isolated Compose service on port 18000.');
}

const limits = { feed: 700, search: 2000, playlist: 1000, favorite: 700, profile: 700 };
async function request(samples, name, path, check, options) {
  const started = performance.now();
  let status = 'network';
  let ok = false;
  try {
    const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(5000) });
    status = String(response.status);
    const body = response.status === 204 ? null : await response.json();
    ok = response.ok && check(body);
  } catch { /* failed network or response check */ }
  samples.push({ name, status, ok, ms: performance.now() - started });
}

async function journey(samples, userId, turn) {
  const user = 'bench_' + userId;
  const token = createHash('sha256').update(user).digest('base64url');
  const headers = { Authorization: 'Bearer ' + token };
  const item = {
    id: 'fixture-' + user, mediaType: 'youtube', title: 'Fixture', subtitle: 'Load test',
    imageUrl: '', webUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', badge: 'TEST', actionLabel: 'Open',
  };
  const feedPath = refreshFeed ? '/api/v1/feed?refresh=true' : '/api/v1/feed';
  await request(samples, 'feed', feedPath, body => body.sections.some(s => s.items.length));
  if (turn % 2 === 0) {
    await request(samples, 'search', '/api/v1/search?category=youtube&q=fixture-' + userId,
      body => body.items[0]?.id === 'fixture');
  } else {
    await request(samples, 'playlist', '/api/v1/music/playlist/' + encodeURIComponent(fixture.playlistId),
      body => body.id === fixture.playlistId && body.items.length > 0);
  }
  await request(samples, 'favorite', '/api/v1/me/favorites', body => body === null, {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ liked: true, item }),
  });
  await request(samples, 'profile', '/api/v1/me', body => body.username === user &&
    body.favorites.length === 1 && body.favorites[0].id === item.id, { headers });
}

function summarize(samples, elapsed) {
  const failed = samples.filter(x => !x.ok);
  const errors = {};
  for (const {name, status} of failed) {
    const key = name + ' ' + status;
    errors[key] = (errors[key] ?? 0) + 1;
  }
  const routes = Object.fromEntries(Object.entries(limits).map(([name, targetMs]) => {
    const requests = samples.filter(x => x.name === name);
    const sorted = requests.filter(x => x.ok).map(x => x.ms).sort((a, b) => a - b);
    const p95 = sorted.length ? Number(sorted[Math.ceil(sorted.length * .95) - 1].toFixed(2)) : null;
    return [name, { requests: requests.length, failed: requests.length - sorted.length, p95, targetMs }];
  }));
  return { requests: samples.length, rps: +(samples.length / elapsed).toFixed(2),
    failed: failed.length, failureRate: failed.length / samples.length, errors, routes };
}

const warmup = [];
await journey(warmup, 1, 0);
await journey(warmup, 2, 1);
if (warmup.some(x => !x.ok)) {
  console.error(summarize(warmup, 1));
  throw new Error('Smoke test failed. Load stages skipped.');
}

const stages = [];
for (const users of levels) {
  const samples = [];
  const started = performance.now();
  const deadline = started + seconds * 1000;
  await Promise.all(Array.from({ length: users }, (_, index) => (async () => {
    let turn = index;
    do {
      await journey(samples, index + 1, turn++);
      if (performance.now() < deadline) await pause(750);
    } while (performance.now() < deadline);
  })()));
  const result = summarize(samples, (performance.now() - started) / 1000);
  const pass = result.failureRate < .01 && result.routes.profile.failed === 0 &&
    Object.values(result.routes).every(x => x.p95 !== null && x.p95 < x.targetMs);
  stages.push({ users, pass, ...result });
  console.log(JSON.stringify(stages.at(-1)));
  if (!pass) break;
}
if (process.env.LOAD_REPORT) {
  await writeFile(process.env.LOAD_REPORT, JSON.stringify({ secondsPerStage: seconds, providerDelayMs: fixture.providerDelayMs, refreshFeed, stages }, null, 2) + '\n');
}
process.exitCode = stages.every(stage => stage.pass) ? 0 : 1;

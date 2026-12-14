// Native dependencies are mocked; these are logic/lifecycle tests, not device tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');
const { act } = renderer;
global.IS_REACT_ACT_ENVIRONMENT = true;
const uiMock = {
  usePaletteStyles: styles => styles,
  useUi: () => ({
    t: (vi, en) => vi,
    language: 'vi',
    darkMode: true,
    openMode: 'in_app',
    setOpenMode() {},
    serverUrl: '',
    setServerUrl() {},
    prefsReady: true,
    colors: { accent: '#c6f36c', accentIcon: '#c6f36c', accentText: '#102013', border: '#3e4042', cardBorder: '#323436', surface: '#242526', elevated: '#3a3b3c', muted: '#b0b3b8', text: '#e4e6eb' },
  }),
};

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '..', relative);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const context = { module, exports: module.exports, require: name => name in mocks ? mocks[name]
    : name.endsWith('/ui/UiProvider') ? uiMock
    : /\.(svg|png|jpe?g|webp)$/i.test(name) ? name
    : name === 'expo-image' ? { Image: 'Image' }
    : name === './MediaTile' ? { MediaTile: 'MediaTile' }
    : name === './duration' ? load('src/content/duration.ts')
    : name === '../ui/SettingsScreen' ? { SettingsScreen: 'SettingsScreen' }
    : require(name),
    console, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math,
    process: mocks.process ?? { env: {} }, fetch: mocks.fetch, WebSocket: mocks.WebSocket };
  vm.runInNewContext(output, context, { filename });
  return module.exports;
}
const router = load('src/content/router.ts');
const youtube = load('src/content/youtubeDocument.ts');
const events = load('src/content/events.ts', { './router': router });
const videoId = 'M7lc1UVf-VE';
const hlsItem = { id: 'demo-pattern', title: 'Motion Lab', durationMs: 90000, ready: true };

const blocks = load('src/game/blockPuzzle.ts');
const durations = load('src/content/duration.ts');
const preferences = load('src/ui/preferences.ts');

test('Time budgets include exact boundaries, exclude live/unknown and label only RSS summary estimates', () => {
  for (const minutes of [3, 5, 10]) {
    for (const offset of [-1, 0, 1]) assert.equal(durations.matchesBudget({ mediaType: 'youtube', durationSeconds: minutes * 60 + offset }, minutes), offset <= 0);
  }
  assert.equal(durations.matchesBudget({ durationSeconds: 40, isLive: true }, 3), false);
  for (const durationSeconds of [null, undefined, 0, -1, NaN, Infinity]) assert.equal(durations.matchesBudget({ durationSeconds, mediaType: 'spotify' }, 5), false);
  assert.equal(durations.matchesBudget({ mediaType: 'spotify' }, null), true);
  const article = { mediaType: 'article', description: Array(201).fill('word').join(' ') };
  assert.equal(durations.itemDuration(article).seconds, 61);
  assert.match(durations.durationLabel(article, 'en'), /summary/);
  assert.match(durations.durationLabel(article, 'vi'), /tóm tắt/);
  const serverArticle = { mediaType: 'article', durationSeconds: 240 };
  assert.equal(durations.durationLabel(serverArticle, 'en'), '~4 min read');
  assert.equal(durations.durationLabel(serverArticle, 'vi'), '~4 phút đọc');
});

test('Preferences ignore corrupt storage; delayed hydration cannot overwrite a user choice and saves stay ordered', async () => {
  assert.equal(preferences.parsePreferences('broken').appearance, 'dark');
  assert.equal(preferences.parsePreferences('{"language":"xx","appearance":"unexpected"}').language, 'vi');
  let hydrate; const saves = []; let current; let tree;
  const ui = load('src/ui/UiProvider.tsx', {
    './preferences': preferences,
    'react-native': { useColorScheme: () => 'light' },
    '@react-native-async-storage/async-storage': {
      getItem: () => new Promise(resolve => { hydrate = resolve; }),
      setItem: async (_key, value) => saves.push(JSON.parse(value)),
    },
  });
  function Probe() { current = ui.useUi(); return null; }
  try {
    await act(async () => { tree = renderer.create(React.createElement(ui.UiProvider, null, React.createElement(Probe))); });
    assert.equal(saves.length, 0, 'Do not save defaults before storage is read');
    await act(async () => current.setAppearance('system'));
    await act(async () => hydrate('{"appearance":"dark","language":"en"}'));
    assert.equal(current.appearance, 'system');
    assert.equal(current.darkMode, false);
    await act(async () => current.setLanguage('en'));
    assert.equal(current.t('Tiếng Việt', 'English'), 'English');
    assert.equal(saves.at(-1).appearance, 'system');
    assert.equal(saves.at(-1).language, 'en');
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Quick Blocks rejects illegal placement and clears a completed row and column together', () => {
  const puzzle = blocks.newPuzzle(() => 0);
  for (let i = 1; i < blocks.BOARD_SIZE; i++) {
    puzzle.board[0][i] = 2;
    puzzle.board[i][0] = 3;
  }
  assert.equal(blocks.placePiece(puzzle, 0, 0, 1), puzzle);
  assert.equal(blocks.placePiece(puzzle, 1, 5, 5), puzzle);
  const next = blocks.placePiece(puzzle, 0, 0, 0);
  assert.equal(next.moves, 1);
  assert.equal(next.score, 21);
  assert.equal(next.lines, 2);
  assert.ok(next.board.every(row => row.every(value => value === 0)));
  assert.equal(puzzle.board[0][1], 2, 'Previous game state is preserved');
});

test('Quick Blocks deals a new tray after three placements and enforces both end conditions', () => {
  const random = () => 0;
  let puzzle = blocks.newPuzzle(random);
  puzzle = blocks.placePiece(puzzle, 0, 0, 0, random);
  puzzle = blocks.placePiece(puzzle, 1, 0, 1, random);
  puzzle = blocks.placePiece(puzzle, 2, 0, 3, random);
  assert.equal(puzzle.moves, 3);
  assert.ok(puzzle.tray.every(piece => piece !== null));
  assert.equal(new Set(puzzle.tray).size, 3);
  const lastMove = blocks.placePiece({ ...puzzle, moves: blocks.TURN_LIMIT - 1 }, 0, 5, 5);
  assert.equal(blocks.puzzleStatus(lastMove), 'complete');
  assert.equal(blocks.placePiece(lastMove, 1, 4, 4), lastMove);
  const fullBoard = puzzle.board.map(row => row.map(() => 1));
  fullBoard[5][5] = 0;
  assert.equal(blocks.puzzleStatus({ ...puzzle, tray: [null, 1, 2], board: fullBoard }), 'blocked');
});

test('Category search keeps separate drafts, discards stale results and filters local news on failure', async () => {
  const calls = [];
  const { useCategorySearch } = load('src/content/useCategorySearch.ts', {
    './searchText': load('src/content/searchText.ts'),
    '../api': { searchMedia: (kind, query, signal) => new Promise((resolve, reject) => {
      calls.push({ kind, query, signal, resolve, reject });
    }) },
  });
  let search;
  let tree;
  function Probe() { search = useCategorySearch(); return null; }
  try {
    await act(async () => { tree = renderer.create(React.createElement(Probe)); });
    await act(async () => {
      search.edit('youtube', 'Dota');
      search.edit('article', 'duong ha noi');
    });
    const news = { title: 'Đường phố Hà Nội' };
    await act(async () => {
      void search.submit('youtube', search.drafts.youtube, []);
      void search.submit('article', search.drafts.article, [news, { title: 'Tin khác' }]);
    });
    assert.equal(search.results.article.status, 'loading');
    await act(async () => search.edit('youtube', 'LoL'));
    assert.equal(calls[0].signal.aborted, true);
    await act(async () => {
      calls[0].resolve({ items: [{ title: 'Old result' }], scope: 'provider' });
      calls[1].reject(new Error('network offline'));
    });
    assert.equal(search.drafts.youtube, 'LoL');
    assert.equal(search.results.youtube, undefined);
    assert.equal(search.results.article.scope, 'catalog');
    assert.equal(search.results.article.items.length, 1);
    assert.equal(search.results.article.items[0], news);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('YouTube parser supports official watch, short, embed and live links', () => {
  for (const input of [videoId, `https://www.youtube.com/watch?v=${videoId}&t=3`, `https://youtu.be/${videoId}?si=abc`,
    `https://m.youtube.com/shorts/${videoId}`, `https://youtube.com/live/${videoId}`, `https://www.youtube.com/embed/${videoId}`]) {
    assert.equal(router.youtubeId(input), videoId);
  }
});
test('YouTube parser rejects deceptive hosts, script URLs, invalid IDs and credentials', () => {
  for (const input of ['javascript:alert(1)', `https://youtube.com.evil.test/watch?v=${videoId}`,
    `https://evil.test/?v=${videoId}`, `https://youtube.com@evil.test/watch?v=${videoId}`,
    `https://user@youtube.com/watch?v=${videoId}`, `http://youtube.com/watch?v=${videoId}`, 'invalid-video-id']) {
    assert.equal(router.youtubeId(input), null);
  }
});
test('Content Router chooses HLS, official YouTube, multi-paper in-app news and YouTube Music / Spotify', () => {
  assert.equal(router.routeContent(hlsItem).kind, 'hls');
  assert.equal(router.routeContent({ mediaType: 'youtube', title: 'YT', webUrl: `https://youtu.be/${videoId}` }).kind, 'youtube');
  const ytm = router.routeContent({ mediaType: 'spotify', webUrl: `https://music.youtube.com/watch?v=${videoId}` });
  assert.equal(ytm.kind, 'external');
  assert.equal(ytm.item.webUrl, `https://music.youtube.com/watch?v=${videoId}`);
  const spotify = router.routeContent({ mediaType: 'spotify', webUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl', deepLink: 'untrusted:thing' });
  assert.equal(spotify.kind, 'external');
  assert.equal(spotify.item.deepLink, 'spotify:track:11dFghVXANMlKmJXsNCbNl');
  for (const paperUrl of ['https://vnexpress.net/example', 'https://thanhnien.vn/tin-1.htm', 'https://tuoitre.vn/tt-2.htm']) {
    const article = router.routeContent({ mediaType: 'article', webUrl: paperUrl, deepLink: 'untrusted:thing' });
    assert.equal(article.kind, 'article');
    assert.equal(article.item.deepLink, null);
    assert.equal(router.capabilities(article).inApp, true);
  }
  assert.equal(router.capabilities(router.routeContent(hlsItem)).canJoinRoom, true);
  assert.equal(router.capabilities(router.youtubeRoute(videoId)).canJoinRoom, false);
});
test('Content Router rejects missing HLS and unsupported provider URLs', () => {
  assert.throws(() => router.routeContent({ ...hlsItem, ready: false }));
  for (const webUrl of ['http://vnexpress.net/test', 'https://vnexpress.net.evil.test/test', 'https://user@vnexpress.net/test']) {
    assert.throws(() => router.routeContent({ mediaType: 'article', webUrl }));
  }
});
test('YouTube document uses installed-app HTTPS identity and official controls', () => {
  const document = youtube.youtubeDocument(videoId, 'host.exp.exponent');
  assert.equal(document.baseUrl, 'https://host.exp.exponent/');
  assert.match(document.html, /https:\/\/www.youtube.com\/iframe_api/);
  assert.match(document.html, /autoplay:0,start:0,controls:1/);
  assert.match(document.html, /controls:1,fs:1/);
  assert.match(document.html, /strict-origin-when-cross-origin/);
  assert.throws(() => youtube.youtubeDocument('<script>', 'host.exp.exponent'));
  assert.throws(() => youtube.youtubeDocument(videoId, 'bad"identity'));
  assert.match(youtube.youtubeError(153), /identity/);
  assert.match(youtube.youtubeError(101), /owner disabled/);
});

const appState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', AppState: appState, StyleSheet: { create: value => value },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  Animated: { View: 'AnimatedView', Value: class { constructor(value) { this.value = value; } interpolate() { return this.value; } }, timing: () => ({ start() {} }) },
};

test('Quick Blocks screen selects a piece, triggers sound effects on move/reset, and resets the round', async () => {
  const playedSounds = [];
  let resetActions;
  const { BlockPuzzleScreen } = load('src/game/BlockPuzzleScreen.tsx', {
    './blockPuzzle': blocks,
    './soundEffects': { useGameSounds: muted => ({ play: kind => { if (!muted) playedSounds.push(kind); } }) },
    'react-native': { ...native, Alert: { alert: (_title, _description, actions) => { resetActions = actions; } }, ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 393 }) },
  });
  let puzzle;
  let tree;
  function Probe() {
    const [state, update] = React.useState(() => blocks.newPuzzle(() => 0));
    puzzle = state;
    return React.createElement(BlockPuzzleScreen, { puzzle, onChange: update, onBack() {} });
  }
  const button = prefix => tree.root.findAllByType('Pressable').find(node =>
    node.props.accessibilityLabel?.startsWith(prefix));
  try {
    await act(async () => { tree = renderer.create(React.createElement(Probe)); });
    assert.equal(button('Hàng 1, cột 1').props.disabled, true);
    await act(async () => button('Khối 1').props.onPress());
    assert.equal(button('Hàng 1, cột 1').props.disabled, false);
    await act(async () => button('Hàng 1, cột 1').props.onPress());
    assert.equal(puzzle.board[0][0], 1);
    assert.equal(puzzle.score, 1);
    assert.deepEqual(playedSounds, ['place']);
    const reset = tree.root.findAllByType('Pressable').find(node =>
      node.findAllByType('Text').some(text => text.props.children === 'Ván mới'));
    const undo = tree.root.findAllByType('Pressable').find(node =>
      node.findAllByType('Text').some(text => text.props.children === 'Hoàn tác'));
    await act(async () => undo.props.onPress());
    assert.equal(puzzle.moves, 0);
    await act(async () => button('Khối 1').props.onPress());
    await act(async () => button('Hàng 1, cột 1').props.onPress());
    await act(async () => reset.props.onPress());
    assert.equal(puzzle.moves, 1);
    await act(async () => resetActions[1].onPress());
    assert.equal(puzzle.moves, 0);
    assert.equal(puzzle.board[0][0], 0);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Latest screen refreshes on foreground and keeps the last snapshot after a failed request', async () => {
  let changeAppState;
  let requests = 0;
  let removed = false;
  const card = { id: 'news-one', title: 'Example news' };
  const { LatestScreen } = load('src/content/LatestScreen.tsx', {
    'react-native': {
      ...native, ScrollView: 'ScrollView', RefreshControl: 'RefreshControl', ActivityIndicator: 'ActivityIndicator',
      AppState: { currentState: 'active', addEventListener: (_, fn) => {
        changeAppState = fn;
        return { remove() { removed = true; } };
      } },
    },
    '../api': { fetchLatestFeed: async () => {
      requests += 1;
      if (requests > 1) throw new Error('offline');
      return { pollSeconds: 300, sources: {
        article: { status: 'ready', items: [{ card, publishedAt: '2026-11-07' }] },
        youtube: { status: 'error', items: [] },
        spotify: { status: 'disabled', items: [] },
      } };
    } },
  });
  let tree;
  const texts = () => tree.root.findAllByType('Text').map(node => node.props.children);
  try {
    await act(async () => { tree = renderer.create(React.createElement(LatestScreen, {
      onBack() {}, renderCard: (item, date) => React.createElement('Text', { key: item.id }, item.title + ' ' + date),
    })); });
    assert.ok(texts().includes('Example news 07/11/2026'));
    await act(async () => changeAppState('background'));
    assert.equal(requests, 1);
    await act(async () => changeAppState('active'));
    assert.equal(requests, 2);
    assert.ok(texts().includes('Example news 07/11/2026'));
    assert.ok(texts().includes('Mất kết nối · Đang hiển thị lần tải trước. Thử lại'));
  } finally { if (tree) await act(async () => tree.unmount()); }
  assert.equal(removed, true);
});

test('Topic explorer filters without accents and requests media only for the selected topic', async () => {
  const file = path.resolve(__dirname, '../../backend/app/topic_catalog.json');
  const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
  const calls = [];
  const { TopicExplorer, useTopicExplorer } = load('src/content/TopicExplorer.tsx', {
    './searchText': load('src/content/searchText.ts'),
    'expo-web-browser': { openBrowserAsync: async () => {} },
    'react-native': { ...native, Keyboard: { dismiss() {} }, TextInput: 'TextInput', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator' },
    '../api': {
      fetchTopicCatalog: async () => catalog,
      fetchTopicContent: async id => {
        calls.push(id);
        return { sources: {
          article: { items: [], scope: 'rss' },
          youtube: { items: [], scope: 'demo' },
          spotify: { items: [], scope: 'demo' },
        } };
      },
    },
  });
  let explorer;
  let tree;
  function Probe() {
    explorer = useTopicExplorer();
    return explorer.open ? React.createElement(TopicExplorer, { explorer }) : null;
  }
  const text = value => tree.root.findAllByType('Text').some(node => node.props.children === value);
  try {
    await act(async () => { tree = renderer.create(React.createElement(Probe)); });
    await act(async () => explorer.show());
    assert.equal(tree.root.findAllByType('Pressable').length, 21);
    assert.deepEqual(calls, []);
    await act(async () => tree.root.findByType('TextInput').props.onChangeText('xe buyt'));
    const buttons = tree.root.findAllByType('Pressable');
    assert.equal(buttons.length, 2);
    await act(async () => buttons[1].props.onPress());
    assert.deepEqual(calls, ['xe-buyt-hcm']);
    assert.ok(text('Tin tức · VnExpress, Thanh Niên, Tuổi Trẻ'));
    assert.ok(text('Video · YouTube'));
    assert.ok(text('Nhạc · YouTube Music'));
    assert.ok(text('Nhạc gợi ý theo ngữ cảnh của chủ đề.'));
    await act(async () => explorer.back());
    assert.equal(tree.root.findByType('TextInput').props.value, 'xe buyt');
  } finally { if (tree) await act(async () => tree.unmount()); }
});

const catalogEvents = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../backend/app/event_catalog.json'), 'utf8')).events;
test('Event directory filters games, status and query without inventing live entries', () => {
  assert.equal(events.filteredEvents(catalogEvents, 'dota2', 'all', '').length, 1);
  assert.equal(events.filteredEvents(catalogEvents, 'lol', 'replay', 'day 1').length, 1);
  assert.equal(events.filteredEvents(catalogEvents, 'all', 'live', '').length, 0);
});
test('Event source routes to validated YouTube or KICK players', () => {
  assert.equal(events.eventRoute(catalogEvents[0].sources[0], 'EPL').kind, 'kick');
  assert.equal(events.eventRoute(catalogEvents[1].sources[0], 'Worlds').kind, 'youtube');
  assert.throws(() => events.eventRoute({ provider: 'kick', target: '../evil?x=1' }, 'Bad'));
  assert.equal(router.capabilities(events.eventRoute(catalogEvents[0].sources[0], 'EPL')).canJoinRoom, false);
});
test('Browse UI opens event details then dispatches Watch now without typed links', async () => {
  const nativeUi = { ...native, ScrollView: 'ScrollView', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator', RefreshControl: 'RefreshControl', Linking: { openURL: async () => {} } };
  const { BrowseScreen } = load('src/content/BrowseScreen.tsx', { 'react-native': nativeUi, './events': events,
    '../streaming/api': { API_URL: 'http://test', request: async () => ({ events: catalogEvents, generatedAt: new Date().toISOString() }) } });
  let selected; let tree;
  try {
    await act(async () => { tree = renderer.create(React.createElement(BrowseScreen, { onWatch: source => { selected = source; }, player: null, onClearPlayer() {} })); });
    const button = label => tree.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === label);
    await act(async () => button('Dota 2').props.onPress());
    await act(async () => button('Watch now').props.onPress());
    await act(async () => button('Watch now · EPL English 1').props.onPress());
    assert.equal(selected.provider, 'kick'); assert.equal(selected.target, 'epldota_en1');
    assert.ok(button('Back to events'));
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Hub routes articles via unified InAppBrowser, fullscreen video, Android back hierarchy, and exit confirmation', async () => {
  let webViewVisits = 0;
  let catalog;
  let back;
  let exitCalls = 0;
  const opened = [];
  let windowSize = { width: 393, height: 780, fontScale: 1 };
  const nativeUi = { ...native, ScrollView: 'ScrollView', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
    useWindowDimensions: () => windowSize,
    Keyboard: { dismiss() {} },
    Alert: { alert() {} }, BackHandler: {
      addEventListener: (_event, handler) => { back = handler; return { remove() {} }; },
      exitApp: () => { exitCalls += 1; },
    } };
  function WebViewProbe(props) {
    React.useEffect(() => { webViewVisits++; }, []);
    return React.createElement('Video', props);
  }
  const player = load('src/content/YouTubePlayer.tsx', {
    'react-native': nativeUi, 'expo-application': { applicationId: 'host.exp.exponent' },
    'react-native-webview': { WebView: WebViewProbe },
    '../openMedia': { openMedia: async () => {} },
    './youtubeDocument': youtube,
    '../useInlineVideoStyle': load('src/useInlineVideoStyle.ts', { 'react-native': nativeUi }),
  });
  const blockScreen = load('src/game/BlockPuzzleScreen.tsx', {
    'react-native': nativeUi,
    './blockPuzzle': blocks,
    './soundEffects': { useGameSounds: () => ({ play() {} }) },
  });
  const gameSection = load('src/game/GameSection.tsx', {
    'react-native': nativeUi, './blockPuzzle': blocks, './BlockPuzzleScreen': blockScreen,
    '../content/searchText': load('src/content/searchText.ts'),
  });
  let playlistCalls = 0;
  const { HubApp } = load('src/content/HubApp.tsx', {
    'react-native': nativeUi, 'expo-status-bar': { StatusBar: 'StatusBar' },
    '../api': {
      fetchMusicPlaylist: async listId => {
        playlistCalls += 1;
        return {
          id: listId,
          title: 'Daily Top 100 Global',
          webUrl: `https://music.youtube.com/playlist?list=${listId}`,
          items: [
            { id: `ytm-${videoId}`, mediaType: 'spotify', title: 'Top #1 Track', subtitle: 'Chart Star', durationSeconds: 185, imageUrl: '', webUrl: `https://music.youtube.com/watch?v=${videoId}`, badge: '#1', category: 'playlist_track', actionLabel: 'NGHE NHẠC' },
            { id: 'ytm-aqz-KE-bpKQ', mediaType: 'spotify', title: 'Top #2 Track', subtitle: 'Runner Up', durationSeconds: 205, imageUrl: '', webUrl: 'https://music.youtube.com/watch?v=aqz-KE-bpKQ', badge: '#2', category: 'playlist_track', actionLabel: 'NGHE NHẠC' },
          ],
        };
      },
    },
    '../openMedia': { openMedia: async item => { opened.push(item); } },
    './router': router, './YouTubePlayer': player,
    './InAppBrowser': { InAppBrowser: 'InAppBrowser' },
    './ServiceLauncher': {
      SERVICE_HOME_URLS: { article: 'https://vnexpress.net', youtube: 'https://m.youtube.com', spotify: 'https://music.youtube.com' },
      SERVICE_APP_LINKS: { article: null, youtube: 'vnd.youtube://', spotify: null },
    },
    '../game/GameSection': gameSection,
    './ArticleReader': load('src/content/ArticleReader.tsx', {
      'react-native': nativeUi,
    }),
  });
  let tree;
  const app = () => React.createElement(HubApp, { renderCatalog: props => { catalog = props; return null; } });
  try {
    await act(async () => { tree = renderer.create(app()); });
    const tabs = () => tree.root.findAllByType('Pressable').filter(node => node.props.accessibilityRole === 'tab');
    const tab = label => tabs().find(node => node.props.accessibilityLabel === label);
    const action = label => tree.root.findAllByType('Pressable').find(node =>
      node.findAllByType('Text').some(text => text.props.children === label));
    assert.deepEqual(tabs().map(node => node.props.accessibilityLabel), ['Discover', 'Tin tức', 'Nhạc', 'Video', 'Game']);
    assert.equal(tab('Discover').props.accessibilityState.selected, true);
    await act(async () => tab('Tin tức').props.onPress());
    assert.equal(catalog.destination, 'article');
    await act(async () => catalog.onOpen({
      id: 'news-test', mediaType: 'article', title: 'Tin mới', subtitle: 'Thanh Niên', description: 'Tóm tắt thử',
      webUrl: 'https://thanhnien.vn/tin-tuc-24h.htm',
    }));
    assert.equal(tree.root.findAllByType('InAppBrowser').length, 0);
    assert.ok(tree.root.findAllByType('Text').some(node => node.props.children === 'Tóm tắt thử'));
    await act(async () => action('Đọc bài gốc').props.onPress());
    const unifiedBrowser = tree.root.findByType('InAppBrowser');
    assert.equal(unifiedBrowser.props.service, 'article');
    assert.equal(unifiedBrowser.props.url, 'https://thanhnien.vn/tin-tuc-24h.htm');
    await act(async () => unifiedBrowser.props.onPageScroll(480));
    await act(async () => assert.equal(back(), true));
    assert.equal(tree.root.findAllByType('InAppBrowser').length, 0);
    assert.ok(action('Đọc tiếp bài gốc'));
    await act(async () => assert.equal(back(), true));
    assert.equal(catalog.destination, 'article');
    assert.equal(opened.length, 0);
    await act(async () => tab('Nhạc').props.onPress());
    assert.equal(catalog.destination, 'spotify');
    await act(async () => catalog.onOpen({
      id: 'ytm-pl-daily-global', mediaType: 'spotify', title: 'Daily Top 100 Global', subtitle: 'YouTube Music Charts',
      imageUrl: '', webUrl: 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0',
      badge: 'TOP 100', category: 'playlist',
    }));
    await act(async () => { await Promise.resolve(); });
    assert.equal(playlistCalls, 1);
    assert.ok(tree.root.findAllByType('Text').some(node => node.props.children === 'Daily Top 100 Global'));
    assert.equal(tree.root.findAllByType('MediaTile').length, 2);
    assert.equal(tree.root.findAllByType('Text').some(node => node.props.children === 'Danh sách nhạc tiếp theo'), false);
    await act(async () => tree.root.findAllByType('MediaTile')[0].props.onOpen({
      id: `ytm-${videoId}`, mediaType: 'spotify', title: 'Top #1 Track', imageUrl: '', webUrl: `https://music.youtube.com/watch?v=${videoId}`,
    }));
    assert.equal(opened.length, 0, 'Music card opens an app-owned detail before handoff');
    assert.equal(tree.root.findAllByType('Text').some(node => node.props.children === 'Danh sách nhạc tiếp theo'), false);
    assert.ok(tree.root.findByType('Video').props.source.html.includes(videoId), 'Music detail mounts embedded YouTube player');
    await act(async () => tree.root.findByType('Video').props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'position', value: 47.8 }) } }));
    await act(async () => tab('Discover').props.onPress());
    assert.equal(catalog.resumeTitle, 'Top #1 Track');
    await act(async () => catalog.onResume());
    assert.match(tree.root.findByType('Video').props.source.html, /start:47/);
    await act(async () => tab('Tin tức').props.onPress());
    await act(async () => action('Đọc tiếp bài gốc').props.onPress());
    assert.equal(tree.root.findByType('InAppBrowser').props.restoredOffset, 480);
    await act(async () => back());
    await act(async () => tab('Nhạc').props.onPress());
    assert.match(tree.root.findByType('Video').props.source.html, /start:47/);
    assert.equal(playlistCalls, 1, 'Switching tabs preserves the loaded queue');
    await act(async () => action('Bài tiếp ›').props.onPress());
    assert.ok(tree.root.findByType('Video').props.source.html.includes('aqz-KE-bpKQ'), 'Next button advances to #2 track');
    await act(async () => action('‹ Bài trước').props.onPress());
    assert.ok(tree.root.findByType('Video').props.source.html.includes(videoId), 'Previous button returns to #1 track');
    await act(async () => {
      tree.root.findByType('Video').props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'state', value: 0 }) } });
    });
    assert.ok(tree.root.findByType('Video').props.source.html.includes('aqz-KE-bpKQ'), 'Ended state auto-advances to next track');
    await act(async () => action('Mở trên YouTube Music ↗').props.onPress());
    assert.equal(opened.length, 1);
    await act(async () => assert.equal(back(), true));
    assert.ok(tree.root.findAllByType('Text').some(node => node.props.children === 'Daily Top 100 Global'));
    await act(async () => assert.equal(back(), true));
    assert.equal(catalog.destination, 'spotify');
    await act(async () => tab('Discover').props.onPress());
    await act(async () => catalog.onOpen({ mediaType: 'youtube', title: 'Sample', webUrl: 'https://youtu.be/' + videoId }));
    const visitsBeforeRotation = webViewVisits;
    const initialSource = tree.root.findByType('Video').props.source;
    assert.ok(initialSource.html.includes(videoId));
    assert.equal(action('Toàn màn hình'), undefined, 'Custom non-working Fullscreen button is removed');
    windowSize = { width: 780, height: 393, fontScale: 1 };
    await act(async () => tree.update(app()));
    assert.equal(tree.root.findByType('Video').props.source, initialSource);
    assert.equal(webViewVisits, visitsBeforeRotation, 'Rotation must keep the same WebView mounted');
    // Video detail -> Video tab -> Discover -> exit toast -> exitApp
    await act(async () => assert.equal(back(), true));
    assert.equal(tree.root.findAllByType('Video').length, 0);
    assert.equal(catalog.destination, 'youtube');
    await act(async () => assert.equal(back(), true));
    assert.equal(catalog.destination, 'discover');
    await act(async () => assert.equal(back(), true));
    assert.ok(tree.root.findAllByType('Text').some(node => node.props.children === 'Nhấn quay lại lần nữa để thoát ứng dụng'));
    assert.equal(exitCalls, 0);
    await act(async () => assert.equal(back(), true));
    assert.equal(exitCalls, 1);

    await act(async () => tab('Game').props.onPress());
    assert.equal(tab('Game').props.accessibilityState.selected, true);
    const search = () => tree.root.findByType('TextInput');
    await act(async () => search().props.onChangeText('đua xe'));
    assert.equal(action('Chơi ngay'), undefined);
    await act(async () => search().props.onChangeText('xep khoi'));
    await act(async () => action('Chơi ngay').props.onPress());
    const findButton = prefix => tree.root.findAllByType('Pressable').find(node =>
      node.props.accessibilityLabel?.startsWith(prefix));
    await act(async () => findButton('Khối 1').props.onPress());
    await act(async () => findButton('Hàng 1, cột 1').props.onPress());
    assert.equal(tree.root.findByType(blockScreen.BlockPuzzleScreen).props.puzzle.moves, 1);
    assert.equal(tree.root.findByType(blockScreen.BlockPuzzleScreen).props.onScroll, undefined,
      'Board scroll does not drive the app navigation');
    await act(async () => back());
    await act(async () => tab('Nhạc').props.onPress());
    await act(async () => tab('Game').props.onPress());
    assert.equal(search().props.value, 'xep khoi');
    await act(async () => action('Tiếp tục ván').props.onPress());
    assert.equal(tree.root.findByType(blockScreen.BlockPuzzleScreen).props.puzzle.moves, 1);
    await act(async () => assert.equal(back(), true));
    assert.ok(action('Tiếp tục ván'));
    await act(async () => assert.equal(back(), true));
    assert.equal(catalog.destination, 'discover');
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Room hook creates no socket until enabled and closes it on leave', async () => {
  const sockets = []; let enrollments = 0;
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() { sockets.push(this); queueMicrotask(() => this.onopen?.()); }
    send() { this.onmessage?.({ data: JSON.stringify({ type: 'snapshot', roomId: 'LIMO-001', itemId: null, state: 'paused', positionMs: 0, version: 0, members: 1 }) }); }
    close() { this.readyState = 3; this.closed = true; this.onclose?.(); }
  }
  const api = { enroll: async () => { enrollments++; return { accessToken: 'demo' }; }, getItems: async () => ({ items: [] }),
    joinRoom: async () => ({ sessionId: 'LIMO-001' }), socketUrl: () => 'ws://test' };
  const { useTripRoom } = load('src/streaming/useTripRoom.ts', { 'react-native': native, './api': api, WebSocket: FakeSocket });
  let current;
  function Probe({ enabled }) { current = useTripRoom('LIMO-001', enabled); return null; }
  let tree;
  try {
    await act(async () => { tree = renderer.create(React.createElement(Probe, { enabled: false })); });
    assert.equal(enrollments, 0); assert.equal(sockets.length, 0);
    await act(async () => { tree.update(React.createElement(Probe, { enabled: true })); });
    assert.equal(sockets.length, 1); assert.equal(current.status, 'connected');
    await act(async () => { tree.update(React.createElement(Probe, { enabled: false })); });
    assert.equal(sockets[0].closed, true); assert.equal(current.snapshot, null);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Two personal player instances seek and play independently without room commands', async () => {
  const players = []; let mediaRequests = 0;
  let windowSize = { width: 393, height: 780 };
  const inlineVideoStyle = load('src/useInlineVideoStyle.ts', {
    'react-native': { useWindowDimensions: () => windowSize },
  });
  const videoMock = {
    VideoView: 'VideoView',
    useVideoPlayer(source, setup) {
      const [player] = React.useState(() => {
        const instance = { status: 'idle', currentTime: 0, playing: false,
          play() { this.playing = true; }, pause() { this.playing = false; },
          async replaceAsync() { this.status = 'readyToPlay'; } };
        setup(instance); players.push(instance); return instance;
      });
      return player;
    },
  };
  const expoMock = { useEventListener() {}, useEvent(player, event) {
    return event === 'statusChange' ? { status: player.status } : event === 'playingChange' ? { isPlaying: player.playing } : { currentTime: player.currentTime };
  } };
  const { PersonalHlsPlayer } = load('src/content/PersonalHlsPlayer.tsx', { 'react-native': native, 'expo-video': videoMock,
    '../useInlineVideoStyle': inlineVideoStyle,
    expo: expoMock, '../streaming/api': { playbackUrl: async () => { mediaRequests++; return { url: 'http://test/master.m3u8', expiresAt: Date.now() / 1000 + 900 }; } } });
  let tree;
  const app = () => React.createElement(React.Fragment, null,
    React.createElement(PersonalHlsPlayer, { item: hlsItem }), React.createElement(PersonalHlsPlayer, { item: hlsItem }));
  try {
    await act(async () => { tree = renderer.create(app()); });
    const buttons = tree.root.findAllByType('Pressable');
    await act(async () => { buttons[0].props.onPress(); buttons[2].props.onPress(); });
    assert.equal(players[0].playing, true); assert.equal(players[0].currentTime, 10);
    assert.equal(players[1].playing, false); assert.equal(players[1].currentTime, 0);
    assert.equal(mediaRequests, 2); // Only independent media URLs; no room API or socket supplied.
    const initialFrame = tree.root.findAllByType('VideoView')[0].props.style[1];
    windowSize = { width: 780, height: 393 };
    await act(async () => tree.update(app()));
    const rotatedFrame = tree.root.findAllByType('VideoView')[0].props.style[1];
    assert.ok(rotatedFrame.maxWidth < initialFrame.maxWidth);
    assert.equal(players.length, 2, 'Resizing must not construct a new player');
    assert.equal(mediaRequests, 2, 'Resizing must not fetch new HLS URLs');
    assert.equal(players[0].currentTime, 10);
    assert.equal(players[0].playing, true);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

function loadLocal(relative, mocks = {}, env = {}) {
  const cache = new Map();
  function resolveAndLoad(relPath) {
    const filename = path.resolve(__dirname, '..', relPath);
    if (relPath in mocks) return mocks[relPath];
    if (cache.has(filename)) return cache.get(filename);
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    cache.set(filename, module.exports);
    const dir = path.dirname(filename);
    const mobileRoot = path.resolve(__dirname, '..');
    const context = {
      module,
      exports: module.exports,
      require: name => {
        if (name in mocks) return mocks[name];
        if (name.startsWith('.')) {
          const target = path.resolve(dir, name);
          for (const ext of ['', '.ts', '.tsx', '.js', '.cjs']) {
            if (fs.existsSync(target + ext) && fs.statSync(target + ext).isFile()) {
              const nextRel = path.relative(mobileRoot, target + ext).replace(/\\/g, '/');
              return resolveAndLoad(nextRel);
            }
          }
        }
        return require(name);
      },
      console,
      URL,
      URLSearchParams,
      AbortController,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Date,
      Math,
      process: { env },
      fetch: mocks.fetch,
    };
    vm.runInNewContext(output, context, { filename });
    cache.set(filename, module.exports);
    return module.exports;
  }
  return resolveAndLoad(relative);
}

const plain = value => JSON.parse(JSON.stringify(value));

function fakeResponse(status, body, headers = {}) {
  const normalized = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => normalized.get(String(name).toLowerCase()) ?? null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  };
}

test('Local XML and VnExpress RSS parser handles CDATA, entities, images and invalid links', () => {
  const providers = loadLocal('src/local/providers.ts');
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
    <!-- top comment -->
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Tin nóng &amp; mới &#39;2026&#39;]]></title>
        <link>https://vnexpress.net/bai-viet-1.html</link>
        <description><![CDATA[<a href="https://vnexpress.net"><img src="https://i1-vnexpress.vnecdn.net/photo.jpg" /></a>Tóm tắt &ldquo;hay&rdquo;]]></description>
        <pubDate>Sat, 07 Nov 2026 10:00:00 +0700</pubDate>
      </item>
      <item>
        <title>Unsafe link</title>
        <link>javascript:alert(1)</link>
      </item>
    </channel></rss>`;
  const entries = providers.parseVnExpressRss(rss, 10);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].card.title, "Tin nóng & mới '2026'");
  assert.equal(entries[0].card.imageUrl, 'https://i1-vnexpress.vnecdn.net/photo.jpg');
  assert.equal(entries[0].card.description, 'Tóm tắt “hay”');
  assert.match(entries[0].card.id, /^news-[0-9a-f]{14}$/);
  assert.equal(entries[0].card.id, providers.parseVnExpressRss(rss, 10)[0].card.id);
  assert.throws(() => providers.parseVnExpressRss('<feed></feed>', 10));
});

test('Local YouTube duration parser and enricher match backend semantics', async () => {
  const providers = loadLocal('src/local/providers.ts');
  const { readLocalConfig } = loadLocal('src/local/config.ts');
  assert.equal(providers.parseYoutubeDuration('PT3M'), 180);
  assert.equal(providers.parseYoutubeDuration('PT1H2M3S'), 3723);
  assert.equal(providers.parseYoutubeDuration('P1DT2H'), 93600);
  for (const invalid of ['', 'PT0S', 'PT', 'invalid', '-5']) {
    assert.equal(providers.parseYoutubeDuration(invalid), null);
  }
  const config = readLocalConfig({ youtubeApiKey: 'test-key' });
  const card = {
    id: `yt-${videoId}`, mediaType: 'youtube', title: 'Example', subtitle: '',
    imageUrl: '', webUrl: `https://www.youtube.com/watch?v=${videoId}`, badge: 'YOUTUBE', actionLabel: 'XEM VIDEO',
  };
  await providers.enrichYoutube(config, async () => fakeResponse(429, {}), [card]);
  assert.equal(card.durationSeconds, undefined);
  for (const status of ['live', 'upcoming']) {
    await providers.enrichYoutube(
      config,
      async () => fakeResponse(200, { items: [{ id: videoId, snippet: { liveBroadcastContent: status }, contentDetails: { duration: 'PT3M' } }] }),
      [card],
    );
    assert.equal(card.durationSeconds, null);
    assert.equal(card.isLive, status === 'live');
  }
});

test('Local backend serves feed, accent-folded RSS search, provider search, and direct HTTPS URLs', async () => {
  const { createLocalBackend } = loadLocal('src/local/backend.ts');
  let rssCalls = 0;
  const mockFetch = async url => {
    const u = new URL(url);
    if (u.hostname === 'vnexpress.net' && u.pathname.endsWith('.rss')) {
      rssCalls += 1;
      return fakeResponse(200, '<rss><channel><item><title>Đường phố Hà Nội</title><link>https://vnexpress.net/article</link></item></channel></rss>');
    }
    if (u.hostname === 'www.googleapis.com' && u.pathname.endsWith('/search')) {
      assert.equal(u.searchParams.get('type'), 'video');
      assert.equal(u.searchParams.get('videoEmbeddable'), 'true');
      const q = u.searchParams.get('q');
      const items = q === 'no match' ? [] : [{ id: { videoId }, snippet: { title: 'Example &amp; Video', channelTitle: 'Chan' } }];
      return fakeResponse(200, { items });
    }
    if (u.hostname === 'www.googleapis.com' && u.pathname.endsWith('/videos')) {
      return fakeResponse(200, { items: [{ id: videoId, contentDetails: { duration: 'PT3M' } }] });
    }
    if (u.hostname === 'accounts.spotify.com') {
      return fakeResponse(200, { access_token: 'test-token' });
    }
    if (u.hostname === 'api.spotify.com') {
      return fakeResponse(200, {
        tracks: { items: [{ id: '11dFghVXANMlKmJXsNCbNl', name: 'Track', duration_ms: 180500, artists: [{ name: 'Artist' }] }] },
        playlists: { items: [null, { id: '37i9dQZF1DXcBWIGoYBM5M', name: 'Playlist' }] },
      });
    }
    return fakeResponse(404, {});
  };

  const defaultBackend = createLocalBackend({ fetch: mockFetch });
  const feed1 = await defaultBackend.fetchFeed();
  const feed2 = await defaultBackend.fetchFeed();
  assert.equal(feed1.sections.length, 3);
  assert.equal(feed1.demoMode, true);
  assert.equal(feed1.sections[2].items[0].title, 'Đường phố Hà Nội');
  assert.equal(rssCalls, 1);
  assert.equal(feed2.generatedAt, feed1.generatedAt);

  const newsMatch = await defaultBackend.searchMedia('article', 'duong ha noi');
  assert.equal(newsMatch.scope, 'rss');
  assert.equal(newsMatch.items[0].title, 'Đường phố Hà Nội');
  const newsEmpty = await defaultBackend.searchMedia('article', 'đá bóng');
  assert.deepEqual(plain(newsEmpty), { items: [], scope: 'rss' });
  assert.equal(rssCalls, 2); // 1 for feed, 1 shared 100-item RSS snapshot for article searches

  // Direct URL pasting works without API keys
  const directYt = await defaultBackend.searchMedia('youtube', `https://youtu.be/${videoId}`);
  assert.equal(directYt.scope, 'provider');
  assert.equal(directYt.items[0].id, `yt-${videoId}`);
  const directNews = await defaultBackend.searchMedia('article', 'https://vnexpress.net/tin-moi-123.html');
  assert.equal(directNews.scope, 'provider');
  assert.equal(directNews.items[0].webUrl, 'https://vnexpress.net/tin-moi-123.html');
  const directSpotify = await defaultBackend.searchMedia('spotify', 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl');
  assert.equal(directSpotify.scope, 'provider');
  assert.equal(directSpotify.items[0].deepLink, 'spotify:track:11dFghVXANMlKmJXsNCbNl');

  // With provider credentials
  const keyedBackend = createLocalBackend({
    config: { youtubeApiKey: 'yt-key', spotifyClientId: 'sp-id', spotifyClientSecret: 'sp-secret' },
    fetch: mockFetch,
  });
  const ytSearch = await keyedBackend.searchMedia('youtube', '  Dota  2  ');
  assert.equal(ytSearch.scope, 'provider');
  assert.equal(ytSearch.items[0].title, 'Example & Video');
  assert.equal(ytSearch.items[0].durationSeconds, 180);
  const ytEmpty = await keyedBackend.searchMedia('youtube', 'no match');
  assert.deepEqual(plain(ytEmpty), { items: [], scope: 'provider' });

  const spSearch = await keyedBackend.searchMedia('spotify', 'V-Pop');
  assert.equal(spSearch.scope, 'provider');
  assert.equal(spSearch.items.length, 2);
  assert.equal(spSearch.items[0].durationSeconds, 180.5);
  assert.equal(spSearch.items[1].deepLink, 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M');

  const failingBackend = createLocalBackend({
    config: { youtubeApiKey: 'yt-key' },
    fetch: async () => fakeResponse(429, {}),
  });
  const fallback = await failingBackend.searchMedia('youtube', 'viet nam');
  assert.equal(fallback.scope, 'demo');
  assert.deepEqual(plain(fallback.items.map(i => i.id)), ['yt-demo-1']);
});

test('Local topic catalog matches backend JSON verbatim and fetchTopicContent rejects unknown topics', async () => {
  const backendTopics = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../backend/app/topic_catalog.json'), 'utf8'));
  const { TOPIC_CATALOG } = loadLocal('src/local/topicCatalog.ts');
  assert.deepEqual(plain(TOPIC_CATALOG), backendTopics);

  const { createLocalBackend } = loadLocal('src/local/backend.ts');
  const backend = createLocalBackend({
    fetch: async () => fakeResponse(200, '<rss><channel><item><title>CKTG 2026</title><link>https://vnexpress.net/cktg</link></item></channel></rss>'),
  });
  const content = await backend.fetchTopicContent('worlds-2026');
  assert.equal(content.sources.article.scope, 'rss');
  assert.equal(content.sources.article.items[0].title, 'CKTG 2026');
  assert.equal(content.sources.youtube.scope, 'demo');
  assert.equal(content.sources.spotify.scope, 'demo');
  await assert.rejects(() => backend.fetchTopicContent('unknown-topic'), /Unknown topic/);
});

test('LocalLatestService handles YouTube Atom sorting, stale fallback on 503, and Spotify 429 Retry-After', async () => {
  const { LocalLatestService } = loadLocal('src/local/latest.ts');
  const { readLocalConfig } = loadLocal('src/local/config.ts');
  const atomXml = `
    <feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
      <entry>
        <yt:videoId>${videoId}</yt:videoId>
        <title>Older</title>
        <author><name>Channel One</name></author>
        <published>2026-11-06T06:00:00+00:00</published>
        <media:group><media:title>Ignored media title</media:title></media:group>
      </entry>
      <entry>
        <yt:videoId>aqz-KE-bpKQ</yt:videoId>
        <title>Newer</title>
        <published>2026-11-07T06:00:00+00:00</published>
      </entry>
    </feed>`;
  const rssXml = `<rss><channel><item><title>News</title><link>https://vnexpress.net/article</link><pubDate>Sat, 07 Nov 2026 10:00:00 +0700</pubDate></item></channel></rss>`;

  let failNews = false;
  let nowMs = 1_700_000_000_000;
  const service = new LocalLatestService(
    readLocalConfig({ latestYoutubeChannels: 'UCvqRdlKsE5Q8mf8YXbdIJLw,UCabcdefghijklmnopqrstuv' }),
    async url => (new URL(url).hostname === 'www.youtube.com' ? fakeResponse(200, atomXml) : failNews ? fakeResponse(503, '') : fakeResponse(200, rssXml)),
    () => nowMs,
  );
  const first = await service.getLatest();
  assert.equal(first.sources.article.items[0].publishedAt, '2026-11-07T03:00:00+00:00');
  assert.equal(first.sources.spotify.status, 'ready');
  assert.equal(first.sources.spotify.items[0].card.badge, 'YT MUSIC');
  assert.equal(first.sources.youtube.status, 'ready');
  assert.deepEqual(plain(first.sources.youtube.items.map(i => i.card.title)), ['Newer', 'Older']);

  failNews = true;
  const second = await service.refresh();
  assert.equal(second.sources.article.status, 'stale');
  assert.equal(second.sources.article.lastSuccessAt, first.sources.article.lastSuccessAt);
  assert.deepEqual(second.sources.article.items, first.sources.article.items);

  let albumCalls = 0;
  let tokenCalls = 0;
  const spService = new LocalLatestService(
    readLocalConfig({
      spotifyClientId: 'id', spotifyClientSecret: 'secret',
      vnexpressRssUrl: '', latestYoutubeChannels: '', latestSpotifyArtists: '5dfZ5uSmzR7VQK0udbAVpf',
    }),
    async url => {
      const u = new URL(url);
      if (u.hostname === 'accounts.spotify.com') {
        tokenCalls += 1;
        return fakeResponse(200, { access_token: 'tok' });
      }
      albumCalls += 1;
      if (albumCalls > 1) return fakeResponse(429, {}, { 'Retry-After': '600' });
      return fakeResponse(200, {
        items: [{ id: '1V77kA4O1MlAUwfyBONfp1', name: 'A release', release_date: '2026-11', artists: [{ name: 'An artist' }] }],
      });
    },
    () => nowMs,
  );
  await spService.refresh();
  await spService.refresh();
  await spService.refresh();
  assert.equal(spService.snapshot.sources.spotify.status, 'stale');
  assert.equal(spService.snapshot.sources.spotify.items[0].publishedAt, '2026-11');
  assert.equal(albumCalls, 2);
  assert.equal(tokenCalls, 2);
});

test('src/api.ts switches cleanly between standalone local mode and remote backend mode', async () => {
  let remoteUrls = [];
  const localApi = loadLocal('src/api.ts', {
    fetch: async url => {
      remoteUrls.push(url);
      return fakeResponse(200, {});
    },
  }, {});
  assert.equal(localApi.isLocalBackendEnabled(), true);
  assert.equal(localApi.isLocalBackendEnabled({ EXPO_PUBLIC_API_URL: 'http://192.168.1.25:8000' }), false);
  assert.equal(localApi.isLocalBackendEnabled({ EXPO_PUBLIC_API_MODE: 'local', EXPO_PUBLIC_API_URL: 'http://192.168.1.25:8000' }), true);
  assert.equal(localApi.isLocalBackendEnabled({ EXPO_PUBLIC_API_MODE: 'remote' }), false);
  const catalog = await localApi.fetchTopicCatalog();
  assert.equal(catalog.topics.length, 20);
  assert.equal(remoteUrls.length, 0);

  const remoteApi = loadLocal('src/api.ts', {
    fetch: async url => {
      remoteUrls.push(url);
      return fakeResponse(200, { reviewedOn: '2026-11-07', topics: [] });
    },
  }, { EXPO_PUBLIC_API_URL: 'http://192.168.1.25:8000' });
  assert.equal(remoteApi.isLocalBackendEnabled(), false);
  await remoteApi.fetchTopicCatalog();
  assert.deepEqual(plain(remoteUrls), ['http://192.168.1.25:8000/api/v1/topics']);
});

test('Preferences normalize Docker server URLs and persist openMode', () => {
  assert.equal(preferences.DEFAULT_PREFERENCES.openMode, 'in_app');
  assert.equal(preferences.normalizeServerUrl('192.168.1.25'), 'http://192.168.1.25:8000');
  assert.equal(preferences.normalizeServerUrl('192.168.1.25:9000/'), 'http://192.168.1.25:9000');
  assert.equal(preferences.normalizeServerUrl('https://limo.example.com/api'), 'https://limo.example.com');
  assert.equal(preferences.normalizeServerUrl('ftp://invalid'), '');
  const parsed = preferences.parsePreferences(JSON.stringify({
    appearance: 'light',
    language: 'en',
    openMode: 'external',
    serverUrl: '192.168.1.40',
  }));
  assert.equal(parsed.openMode, 'external');
  assert.equal(parsed.serverUrl, 'http://192.168.1.40:8000');
});

test('Runtime Docker server override routes API calls and tests /health', async () => {
  const seen = [];
  const api = loadLocal('src/api.ts', {
    fetch: async url => {
      seen.push(url);
      if (url.endsWith('/health')) return fakeResponse(200, { status: 'ok', service: 'Limo Play API' });
      return fakeResponse(200, { reviewedOn: '2026-11-07', topics: [] });
    },
  }, { EXPO_PUBLIC_API_MODE: 'local' });

  const check = await api.testServerConnection('192.168.1.55');
  assert.equal(check.ok, true);
  assert.equal(check.url, 'http://192.168.1.55:8000');
  api.setRuntimeApiUrl('192.168.1.55');
  assert.equal(api.isLocalBackendEnabled(), false);
  await api.fetchTopicCatalog();
  assert.deepEqual(plain(seen), [
    'http://192.168.1.55:8000/health',
    'http://192.168.1.55:8000/api/v1/topics',
  ]);
  api.setRuntimeApiUrl('');
});

test('InAppBrowser keeps persistent cookies/storage, respects dark-mode policy, and blocks external app-hijack schemes', async () => {
  const { InAppBrowser, isAllowedBrowserUrl, youtubeThemeScript } = loadLocal('src/content/InAppBrowser.tsx', {
    'react-native': { ...native, ActivityIndicator: 'ActivityIndicator', BackHandler: { addEventListener: () => ({ remove() {} }) } },
    'react-native-webview': { WebView: 'BrowserWebView' },
    '../openMedia': { openMedia: async () => {} },
    '../ui/UiProvider': uiMock,
  });
  assert.equal(isAllowedBrowserUrl('https://m.youtube.com/watch?v=' + videoId), true);
  assert.equal(isAllowedBrowserUrl('https://music.youtube.com/watch?v=' + videoId), true);
  assert.equal(isAllowedBrowserUrl('https://vnexpress.net/tin-moi'), true);
  assert.equal(isAllowedBrowserUrl('https://thanhnien.vn/thoi-su.htm'), true);
  assert.equal(isAllowedBrowserUrl('https://tuoitre.vn/the-gioi.htm'), true);
  assert.equal(isAllowedBrowserUrl('https://accounts.google.com/v3/signin/identifier'), true);
  assert.equal(isAllowedBrowserUrl('https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b'), true);
  assert.equal(isAllowedBrowserUrl('intent://open.spotify.com/#Intent;scheme=spotify;end'), false);
  assert.equal(isAllowedBrowserUrl('spotify:track:0VjIjW4GlUZAMYd2vXMi3b'), false);
  assert.equal(isAllowedBrowserUrl('http://vnexpress.net/insecure'), false);
  assert.match(youtubeThemeScript(true), /400/);
  assert.match(youtubeThemeScript(false), /80000/);

  let tree;
  try {
    await act(async () => {
      tree = renderer.create(React.createElement(InAppBrowser, {
        service: 'article',
        url: 'https://vnexpress.net',
        title: 'VnExpress',
        onBack() {},
      }));
    });
    const newsWv = tree.root.findByType('BrowserWebView');
    assert.equal(newsWv.props.sharedCookiesEnabled, true);
    assert.equal(newsWv.props.thirdPartyCookiesEnabled, true);
    assert.equal(newsWv.props.domStorageEnabled, true);
    assert.equal(newsWv.props.forceDarkOn, false);
    assert.equal(newsWv.props.injectedJavaScriptBeforeContentLoaded, undefined);
    await act(async () => {
      tree.update(React.createElement(InAppBrowser, {
        service: 'youtube',
        url: 'https://m.youtube.com',
        title: 'YouTube',
        onBack() {},
      }));
    });
    const ytWv = tree.root.findByType('BrowserWebView');
    assert.equal(ytWv.props.forceDarkOn, false);
    assert.ok(typeof ytWv.props.injectedJavaScriptBeforeContentLoaded === 'string');
  } finally {
    if (tree) await act(async () => tree.unmount());
  }
});

test('Zero-key local feed returns 30 Multi-Paper News, 3-Category YouTube, and YouTube Music Top 100 + New Releases (12h cache)', async () => {
  const { createLocalBackend } = loadLocal('src/local/backend.ts');
  const rssVne = Array.from({ length: 12 }, (_, i) =>
    `<item><title>VNE ${i + 1}</title><link>https://vnexpress.net/tin-${i + 1}.html</link><pubDate>Tue, 02 Dec 2026 ${String(i).padStart(2, '0')}:10:00 +0700</pubDate></item>`).join('');
  const rssTn = Array.from({ length: 12 }, (_, i) =>
    `<item><title>TN ${i + 1}</title><link>https://thanhnien.vn/tin-${i + 1}.htm</link><pubDate>Tue, 02 Dec 2026 ${String(i).padStart(2, '0')}:20:00 +0700</pubDate></item>`).join('');
  const rssTt = Array.from({ length: 12 }, (_, i) =>
    `<item><title>TT ${i + 1}</title><link>https://tuoitre.vn/tin-${i + 1}.htm</link><pubDate>Tue, 02 Dec 2026 ${String(i).padStart(2, '0')}:30:00 +0700</pubDate><enclosure url="https://cdn.tuoitre.vn/t${i}.jpg" /></item>`).join('');
  const makeAtom = (prefix, author) => Array.from({ length: 6 }, (_, i) => {
    const vid = `${prefix}${String(i).padStart(8, '0')}`;
    const day = String(i + 10).padStart(2, '0');
    return `<entry><yt:videoId>${vid}</yt:videoId><title>${prefix} Video ${i + 1}</title><author><name>${author}</name></author><published>2026-11-${day}T06:00:00+00:00</published></entry>`;
  }).join('');
  const ytBrowsePayload = {
    contents: {
      items: Array.from({ length: 8 }, (_, i) => ({
        musicTwoRowItemRenderer: {
          title: { runs: [{ text: `New Release ${i + 1}` }] },
          subtitle: { runs: [{ text: `Artist ${i + 1}` }] },
          navigationEndpoint: { watchEndpoint: { videoId: `Rel${String(i).padStart(8, '0')}` } },
        },
      })),
    },
  };
  const ytPlaylistPayload = {
    contents: {
      items: Array.from({ length: 105 }, (_, i) => ({
        musicResponsiveListItemRenderer: {
          flexColumns: [
            { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: `Chart Track ${i + 1}` }] } } },
            { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: `Chart Artist ${i + 1}` }] } } },
          ],
          fixedColumns: [
            { musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: `3:${String(i % 60).padStart(2, '0')}` }] } } },
          ],
          playlistItemData: { videoId: `Plk${String(i).padStart(8, '0')}` },
        },
      })),
    },
  };
  let nowMs = 1_700_000_000_000;
  let musicBrowseCalls = 0;
  const backend = createLocalBackend({
    now: () => nowMs,
    fetch: async (url, init) => {
      const u = new URL(url);
      if (u.hostname === 'vnexpress.net') {
        if (!u.pathname.endsWith('.rss')) return fakeResponse(200, '<h2><a href="/top-vne.html">Top VnExpress Lead</a></h2>');
        return fakeResponse(200, `<rss><channel>${rssVne}</channel></rss>`);
      }
      if (u.hostname === 'thanhnien.vn') {
        if (!u.pathname.endsWith('.rss')) return fakeResponse(200, '<h2><a href="/top-tn.htm">Top Thanh Nien Lead</a></h2>');
        return fakeResponse(200, `<rss><channel>${rssTn}</channel></rss>`);
      }
      if (u.hostname === 'tuoitre.vn') {
        if (!u.pathname.endsWith('.rss')) return fakeResponse(200, '<h2><a href="/top-tt.htm">Top Tuoi Tre Lead</a></h2>');
        return fakeResponse(200, `<rss><channel>${rssTt}</channel></rss>`);
      }
      if (u.hostname === 'music.youtube.com' && u.pathname.startsWith('/youtubei/v1/browse')) {
        musicBrowseCalls += 1;
        const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
        if (String(parsedBody.browseId ?? '').startsWith('VLPL')) {
          return fakeResponse(200, ytPlaylistPayload);
        }
        return fakeResponse(200, ytBrowsePayload);
      }
      if (u.hostname === 'www.youtube.com') {
        if (u.searchParams.get('playlist_id')) {
          return fakeResponse(200, '<feed><entry><media:thumbnail url="https://i1.ytimg.com/vi/abc12345678/hqdefault.jpg"/></entry></feed>');
        }
        const cid = u.searchParams.get('channel_id') ?? '';
        const body = ['UCvqRdlKsE5Q8mf8YXbdIJLw', 'UCpnQwjzvDm1MOMtZV2zkVpA', 'UCA1d3HFGFUmkKr2JIUA5Vlw'].includes(cid)
          ? makeAtom('Esp', 'LoL Esports')
          : ['UC9xeuekJd88ku9LDcmGdUOA', 'UCbxWTKqVmD_AMeOIcKFhQ3Q', 'UCbdlxg0t8O7WGPrFsVcz6Gg'].includes(cid)
            ? makeAtom('Spt', 'Kplus Sports')
            : makeAtom('Vid', 'VTV24');
        return fakeResponse(200, `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">${body}</feed>`);
      }
      return fakeResponse(404, '');
    },
  });
  const feed = await backend.fetchFeed();
  assert.equal(feed.refreshIntervalSeconds, 300);
  const byType = Object.fromEntries(feed.sections.map(s => [s.mediaType, s.items]));
  assert.equal(byType.article.length, 30);
  assert.equal(byType.article[0].badge, 'TOP · VNEXPRESS');
  assert.equal(byType.article[1].badge, 'TOP · THANH NIÊN');
  assert.equal(byType.article[2].badge, 'TOP · TUỔI TRẺ');
  assert.equal(byType.youtube.length, 18);
  assert.deepEqual(Array.from(new Set(byType.youtube.map(i => i.category))).sort(), ['esports', 'news', 'sports']);
  assert.equal(byType.spotify[0].badge, 'TOP 100');
  assert.equal(byType.spotify[0].title, 'Daily Top 100 Global');
  assert.equal(byType.spotify[1].title, 'Daily Top 100 Vietnam');
  assert.equal(byType.spotify[2].badge, 'NEW RELEASE');
  assert.equal(musicBrowseCalls, 1);
  const playlist = await backend.fetchMusicPlaylist('PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0');
  assert.equal(playlist.items.length, 100);
  assert.equal(playlist.items[0].badge, '#1');
  assert.equal(playlist.items[99].badge, '#100');
  assert.equal(musicBrowseCalls, 2);
  // After 6 minutes, 5-minute feed resets, but 12-hour YouTube Music cache is still reused.
  nowMs += 360_000;
  await backend.fetchFeed();
  await backend.fetchMusicPlaylist('PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0');
  assert.equal(musicBrowseCalls, 2);
});

test('SettingsScreen uses default Docker placeholder 192.168.1.25:8000 when input is left blank', async () => {
  const tested = [];
  const saved = [];
  const nativeUi = { ...native, ScrollView: 'ScrollView', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator', Modal: 'Modal' };
  const { SettingsScreen } = load('src/ui/SettingsScreen.tsx', {
    'react-native': nativeUi,
    '../api': {
      testServerConnection: async url => {
        tested.push(url);
        return { ok: true, url: 'http://192.168.1.25:8000', service: 'Limo Play API' };
      },
    },
    './preferences': load('src/ui/preferences.ts', { '@react-native-async-storage/async-storage': { getItem: async () => null, setItem: async () => {} } }),
    './UiProvider': {
      useUi: () => ({
        ...uiMock.useUi(),
        appearance: 'dark',
        setAppearance() {},
        setLanguage() {},
        setServerUrl: url => { saved.push(url); },
        persistenceError: null,
      }),
    },
  });
  let tree;
  try {
    await act(async () => { tree = renderer.create(React.createElement(SettingsScreen, { onBack() {} })); });
    const buttonByText = label => tree.root.findAllByType('Pressable').find(n =>
      n.findAllByType('Text').some(t => t.props.children === label));
    await act(async () => buttonByText('Kiểm tra').props.onPress());
    assert.deepEqual(tested, ['192.168.1.25:8000']);
    await act(async () => buttonByText('Lưu & Kết nối').props.onPress());
    assert.deepEqual(saved, ['http://192.168.1.25:8000']);
  } finally {
    if (tree) await act(async () => tree.unmount());
  }
});

test('Pairing links accept a LAN backend or trusted HTTPS origin and reject unrelated links', () => {
  const { parsePairingLink } = load('src/ui/pairing.ts');
  const link = target => 'limoplay://pair?server=' + encodeURIComponent(target);
  assert.equal(parsePairingLink(link('http://192.168.1.103:8000')), 'http://192.168.1.103:8000');
  assert.equal(parsePairingLink(link('https://server.example.test')), 'https://server.example.test');
  for (const target of [
    'http://8.8.8.8:8000', 'http://127.0.0.1:8000', 'http://192.168.1.103:9999',
    'http://169.254.169.254:8000', 'https://user:secret@server.example.test',
    'https://server.example.test/path', 'https://server.example.test/?token=abc',
  ]) assert.equal(parsePairingLink(link(target)), null, target);
  assert.equal(parsePairingLink(link('https://server.example.test') + '&server=duplicate'), null);
  assert.equal(parsePairingLink('otherapp://pair?server=https://server.example.test'), null);
});

test('Personalized filters keep valid choices and fall back to All when an admin hides a category', () => {
  const { defaultCategory, musicCategory } = load('src/ui/catalogOptions.ts');
  const choices = [{ id: 'esports', labelVi: 'Giải đấu', labelEn: 'Esports' }];
  assert.equal(defaultCategory(choices, 'esports'), 'esports');
  assert.equal(defaultCategory([], 'esports'), 'all');
  assert.equal(defaultCategory(choices), 'all');
  assert.equal(musicCategory('acoustic', 'playlist', 'PLAYLIST'), 'acoustic');
  assert.equal(musicCategory(null, 'playlist', 'TOP 100'), 'charts');
});

test('Favorite control is available to signed-in users and does not open the media card', async () => {
  const item = {
    id: 'item-1', mediaType: 'youtube', title: 'Demo video', subtitle: 'Channel',
    imageUrl: '', webUrl: 'https://www.youtube.com/watch?v=3fumBcKC6RE',
  };
  const favorites = [];
  let profile = null;
  let opened = 0;
  const { MediaTile } = load('src/content/MediaTile.tsx', {
    'react-native': { ...native, ActivityIndicator: 'ActivityIndicator', Image: 'Image' },
    '../ui/AccountProvider': {
      useAccount: () => ({ profile, busy: false, toggleFavorite: async card => { favorites.push(card.id); } }),
      favoriteKey: card => card.mediaType + ':' + card.id,
    },
  });
  const ui = () => React.createElement(MediaTile, { item, onOpen: async () => { opened++; } });
  let tree;
  try {
    await act(async () => { tree = renderer.create(ui()); });
    assert.equal(tree.root.findAllByType('Pressable').length, 1);
    profile = { favorites: [item] };
    await act(async () => tree.update(ui()));
    const heart = tree.root.findAllByType('Pressable').find(node => node.props.accessibilityState.selected === true);
    assert.equal(heart.props.accessibilityLabel, 'Bỏ yêu thích: Demo video');
    await act(async () => heart.props.onPress());
    assert.deepEqual(favorites, ['item-1']);
    assert.equal(opened, 0);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

test('Duplicate username offers sign-in, retaining only the username', async () => {
  const { AuthCard } = load('src/ui/AuthCard.tsx', {
    './UiProvider': uiMock,
    'react-native': { ...native, Image: 'Image', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator' },
  });
  const account = { busy: false, error: '', clearError() { this.error = ''; this.errorStatus = undefined; } };
  const ui = () => React.createElement(AuthCard, { account, origin: 'https://example.org' });
  let tree;
  try {
    await act(async () => { tree = renderer.create(ui()); });
    const press = label => act(async () => tree.root.findAllByType('Text')
      .find(node => node.props.children === label).parent.props.onPress());
    await press('Đăng nhập hoặc đăng ký');
    await press('Đăng ký');
    const inputs = () => tree.root.findAllByType('TextInput');
    await act(async () => {
      inputs()[0].props.onChangeText('minh_truong');
      inputs()[1].props.onChangeText('example1');
    });
    account.error = 'Username already exists.';
    account.errorStatus = 409;
    await act(async () => tree.update(ui()));
    assert.match(tree.root.findByProps({ accessibilityRole: 'alert' }).props.children, /đã được sử dụng/);
    await press('Đăng nhập với tên này →');
    assert.equal(inputs()[0].props.value, 'minh_truong');
    assert.equal(inputs()[1].props.value, '');
    assert.equal(inputs()[1].props.secureTextEntry, true);
    assert.equal(tree.root.findAllByProps({ accessibilityRole: 'alert' }).length, 0);
  } finally { if (tree) await act(async () => tree.unmount()); }
});

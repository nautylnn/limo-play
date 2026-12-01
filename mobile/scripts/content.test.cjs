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
  useUi: () => ({ t: (vi, en) => vi, language: 'vi', darkMode: true, colors: { accentIcon: '#c6f36c', border: '#3e4042', text: '#e4e6eb' } }),
};

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '..', relative);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const context = { module, exports: module.exports, require: name => name in mocks ? mocks[name]
    : name.endsWith('/ui/UiProvider') ? uiMock
    : name.endsWith('.svg') ? name
    : name === 'expo-image' ? { Image: 'Image' }
    : name === './MediaTile' ? { MediaTile: 'MediaTile' }
    : name === './duration' ? load('src/content/duration.ts')
    : name === '../ui/SettingsScreen' ? { SettingsScreen: 'SettingsScreen' }
    : require(name),
    console, URL, AbortController, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, WebSocket: mocks.WebSocket };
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
test('Content Router chooses HLS, official YouTube, in-app news and external Spotify', () => {
  assert.equal(router.routeContent(hlsItem).kind, 'hls');
  assert.equal(router.routeContent({ mediaType: 'youtube', title: 'YT', webUrl: `https://youtu.be/${videoId}` }).kind, 'youtube');
  const spotify = router.routeContent({ mediaType: 'spotify', webUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl', deepLink: 'untrusted:thing' });
  assert.equal(spotify.kind, 'external');
  assert.equal(spotify.item.deepLink, 'spotify:track:11dFghVXANMlKmJXsNCbNl');
  const article = router.routeContent({ mediaType: 'article', webUrl: 'https://vnexpress.net/example', deepLink: 'untrusted:thing' });
  assert.equal(article.kind, 'article');
  assert.equal(article.item.deepLink, null);
  assert.equal(router.capabilities(article).inApp, true);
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
  assert.match(document.html, /autoplay:0,controls:1/);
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

test('Quick Blocks screen selects a piece, places it with a tap and resets the round', async () => {
  const { BlockPuzzleScreen } = load('src/game/BlockPuzzleScreen.tsx', {
    './blockPuzzle': blocks,
    'react-native': { ...native, ScrollView: 'ScrollView', useWindowDimensions: () => ({ width: 393 }) },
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
    const reset = tree.root.findAllByType('Pressable').find(node =>
      node.findAllByType('Text').some(text => text.props.children === 'Ván mới'));
    await act(async () => reset.props.onPress());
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
    assert.ok(text('Tin tức · VnExpress RSS'));
    assert.ok(text('Video · YouTube'));
    assert.ok(text('Nhạc · Spotify'));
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

test('Hub routes articles, fullscreen video, and the standalone game catalog', async () => {
  let webViewVisits = 0;
  let catalog;
  let back;
  const opened = [];
  let windowSize = { width: 393, height: 780, fontScale: 1 };
  const nativeUi = { ...native, ScrollView: 'ScrollView', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
    useWindowDimensions: () => windowSize,
    Keyboard: { dismiss() {} },
    Alert: { alert() {} }, BackHandler: { addEventListener: (_event, handler) => { back = handler; return { remove() {} }; } } };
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
  const blockScreen = load('src/game/BlockPuzzleScreen.tsx', { 'react-native': nativeUi, './blockPuzzle': blocks });
  const gameSection = load('src/game/GameSection.tsx', {
    'react-native': nativeUi, './blockPuzzle': blocks, './BlockPuzzleScreen': blockScreen,
    '../content/searchText': load('src/content/searchText.ts'),
  });
  const { HubApp } = load('src/content/HubApp.tsx', {
    'react-native': nativeUi, 'expo-status-bar': { StatusBar: 'StatusBar' },
    '../openMedia': { openMedia: async item => { opened.push(item); } },
    './router': router, './YouTubePlayer': player,
    '../game/GameSection': gameSection,
    './ArticleReader': load('src/content/ArticleReader.tsx', {
      'react-native': nativeUi, 'react-native-webview': { WebView: 'ArticleWebView' }, './router': router,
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
      id: 'news-test', mediaType: 'article', title: 'Tin mới', description: 'Tóm tắt thử',
      webUrl: 'https://vnexpress.net/tin-tuc-24h',
    }));
    assert.equal(tree.root.findAllByType('ArticleWebView').length, 0);
    assert.ok(tree.root.findAllByType('Text').some(node => node.props.children === 'Tóm tắt thử'));
    await act(async () => action('Đọc bài gốc').props.onPress());
    const articlePage = () => tree.root.findByType('ArticleWebView');
    assert.equal(articlePage().props.source.uri, 'https://vnexpress.net/tin-tuc-24h');
    assert.equal(articlePage().props.onShouldStartLoadWithRequest({ url: 'https://video.vnexpress.net/example' }), true);
    assert.equal(articlePage().props.onShouldStartLoadWithRequest({ url: 'https://vnexpress.net.evil.test' }), false);
    await act(async () => articlePage().props.onHttpError());
    assert.ok(action('Thử lại'));
    await act(async () => action('Thử lại').props.onPress());
    assert.ok(articlePage());
    await act(async () => assert.equal(back(), true));
    assert.ok(action('Đọc bài gốc'));
    await act(async () => assert.equal(back(), true));
    assert.equal(catalog.destination, 'article');
    assert.equal(opened.length, 0);
    await act(async () => tab('Nhạc').props.onPress());
    assert.equal(catalog.destination, 'spotify');
    await act(async () => catalog.onOpen({ id: 'track', mediaType: 'spotify', title: 'Track', imageUrl: '', webUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl' }));
    assert.equal(opened.length, 0, 'Music card opens an app-owned detail before handoff');
    await act(async () => action('Mở trên Spotify ↗').props.onPress());
    assert.equal(opened.length, 1);
    await act(async () => back());
    assert.equal(catalog.destination, 'spotify');
    await act(async () => tab('Discover').props.onPress());
    await act(async () => catalog.onOpen({ mediaType: 'youtube', title: 'Sample', webUrl: 'https://youtu.be/' + videoId }));
    const initialSource = tree.root.findByType('Video').props.source;
    assert.ok(initialSource.html.includes(videoId));
    await act(async () => action('Toàn màn hình').props.onPress());
    assert.equal(tree.root.findByType(player.YouTubePlayer).props.expanded, true);
    assert.equal(tabs().length, 0);
    assert.ok(action('Thoát toàn màn hình'));
    windowSize = { width: 780, height: 393, fontScale: 1 };
    await act(async () => tree.update(app()));
    assert.equal(tree.root.findByType(player.YouTubePlayer).props.expanded, true);
    await act(async () => assert.equal(back(), true));
    assert.equal(tab('Video').props.accessibilityState.selected, true);
    assert.equal(tree.root.findByType(player.YouTubePlayer).props.expanded, false);
    assert.equal(tree.root.findByType('Video').props.source, initialSource);
    assert.equal(webViewVisits, 1, 'Fullscreen and rotation must keep the same WebView mounted');
    await act(async () => assert.equal(back(), true));
    assert.equal(tree.root.findAllByType('Video').length, 0);
    assert.equal(catalog.destination, 'discover');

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
    await act(async () => findButton('Cài đặt').props.onPress());
    assert.equal(tree.root.findAllByType('SettingsScreen').length, 1);
    await act(async () => back());
    assert.equal(tree.root.findByType(blockScreen.BlockPuzzleScreen).props.puzzle.moves, 1, 'Settings preserves the round');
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

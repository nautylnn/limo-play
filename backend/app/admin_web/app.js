const byId = id => document.getElementById(id);
const status = byId('status');
let token = '';
let draft;
let changed = false;
let published;
let persisted = false;
let health;
let historyBefore;
let page = "overview";
let dialogBusy = false;
let metricsTimer;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, run) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
}

function say(message) {
  status.textContent = message;
  status.hidden = !message;
}

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const result = await fetch('/api/v1' + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store',
  });
  if (result.status === 401 && token) showLogin();
  if (!result.ok) {
    const payload = await result.json().catch(() => ({}));
    const detail = payload.detail;
    if (result.status === 409) throw new Error("Có phiên bản mới. Hãy kiểm tra bản đã xuất bản trước khi áp dụng lại thay đổi.");
    throw new Error(Array.isArray(detail) ? detail.map(item => item.msg).join(' · ') :
      detail || 'Yêu cầu thất bại (' + result.status + ').');
  }
  return result.status === 204 ? null : result.json();
}

function refreshSaveButton() {
  byId('save-draft').disabled = !changed;
  byId('preview').disabled = !changed && !persisted;
  byId('discard').disabled = !changed && !persisted;
  byId('draft-status').textContent = changed ? 'Có thay đổi chưa lưu' : persisted ? 'Bản nháp đã lưu' : 'Đã xuất bản · v' + published.revision;
}

function field(label, record, key, options = {}) {
  const wrap = element('label', label);
  const input = element(options.choices ? 'select' : 'input');
  if (options.choices) {
    for (const choice of options.choices) {
      const item = element('option', choice.labelVi || choice.id);
      item.value = choice.id;
      input.append(item);
    }
  }
  if (options.checkbox) {
    input.type = 'checkbox';
    input.checked = record[key];
    wrap.className = 'checkbox';
  } else {
    input.value = record[key];
    input.readOnly = Boolean(options.readOnly);
    if (!options.choices) input.maxLength = options.maxLength || 90;
  }
  input.addEventListener('input', () => {
    record[key] = options.checkbox ? input.checked : input.value;
    if (!options.temporary) { changed = true; refreshSaveButton(); }
  });
  wrap.append(input);
  return wrap;
}

const labels = {
  videoCategories: 'Danh mục Video', videoChannels: 'Kênh YouTube',
  musicCategories: 'Danh mục Nhạc', musicPlaylists: 'Playlist và bảng xếp hạng',
};
const sourceLabels = { article: 'Tin tức', youtube: 'Video', spotify: 'Nhạc' };
const sourceStates = {
  ready: 'Hoạt động', pending: 'Đang chờ', stale: 'Đang dùng dữ liệu cũ',
  partial: 'Một phần', error: 'Lỗi nguồn', disabled: 'Đã tắt',
};
const actions = { publish: 'Xuất bản', restore: 'Khôi phục', baseline: 'Bản ban đầu' };

function date(value) {
  return value ? new Date(value).toLocaleString('vi-VN') : '—';
}

function name(row) {
  return row.labelVi || row.title || row.label || row.id;
}

function rowOf(...cells) {
  const row = element('tr');
  for (const cell of cells) {
    const td = element('td');
    if (cell instanceof Node) td.append(cell);
    else td.textContent = cell;
    row.append(td);
  }
  return row;
}

function emptyRow(columns, message) {
  const row = rowOf(message);
  row.firstChild.colSpan = columns;
  return row;
}

function showDialog(title, body, label, action) {
  byId('dialog-title').textContent = title;
  byId('dialog-body').replaceChildren(body);
  byId('dialog-status').textContent = '';
  byId('dialog-actions').replaceChildren();
  const dialog = byId('dialog');
  if (action) {
    const submit = button(label, async () => {
      dialogBusy = true;
      submit.disabled = byId('dialog-close').disabled = true;
      try {
        await action();
        dialog.close();
      } catch (error) { byId('dialog-status').textContent = error.message; }
      finally { dialogBusy = false; submit.disabled = byId('dialog-close').disabled = false; }
    });
    submit.className = 'primary';
    byId('dialog-actions').append(submit);
  }
  dialog.showModal();
}

function editRecord(key, index, choices) {
  const rows = draft[key];
  const original = rows[index];
  const next = original ? { ...original } : choices
    ? { id: '', enabled: true, categoryId: choices[0].id, ...(key === 'videoChannels' ? { label: '' } : { title: '' }) }
    : { id: '', enabled: true, labelVi: '', labelEn: '' };
  const form = element('div');
  form.className = 'record';
  const makeField = (label, property, options) => {
    const wrap = field(label, next, property, { ...options, temporary: true });
    form.append(wrap);
  };
  makeField(choices ? 'ID YouTube' : 'ID danh mục', 'id', {
    maxLength: key === 'musicPlaylists' ? 120 : choices ? 24 : 40,
    readOnly: Boolean(original && !choices),
  });
  if (choices) {
    makeField('Tên', key === 'videoChannels' ? 'label' : 'title');
    makeField('Danh mục', 'categoryId', { choices });
  } else {
    makeField('Tên tiếng Việt', 'labelVi');
    makeField('Tên tiếng Anh', 'labelEn');
  }
  makeField('Hiển thị', 'enabled', { checkbox: true });
  if (original) {
    const remove = button('Xóa khỏi bản nháp', () => {
      const linked = draft[key === 'videoCategories' ? 'videoChannels' : 'musicPlaylists'];
      if (!choices && linked.some(item => item.categoryId === original.id)) {
        byId('dialog-status').textContent = 'Hãy chuyển hoặc bỏ nguồn đang gắn với danh mục này trước.';
        return;
      }
      rows.splice(index, 1);
      changed = true;
      byId('dialog').close();
      renderCatalog();
    });
    form.append(remove);
  }
  showDialog(original ? 'Chỉnh sửa ' + name(original) : 'Thêm mục', form, 'Áp dụng vào bản nháp', () => {
    next.id = next.id.trim();
    const names = choices ? [name(next)] : [next.labelVi, next.labelEn];
    if (!next.id || names.some(value => !value.trim()) ||
        (choices && !(key === 'videoChannels' ? next.label : next.title).trim())) {
      throw new Error('Nhập đầy đủ ID và tên.');
    }
    if (rows.some((row, i) => i !== index && row.id === next.id)) throw new Error('ID đã tồn tại trong danh sách này.');
    if (original) rows[index] = next;
    else rows.push(next);
    changed = true;
    renderCatalog();
  });
}

function renderGroup(key, choices) {
  const rows = draft[key];
  const group = element('section');
  group.className = 'panel';
  const heading = element('div');
  heading.className = 'section-head';
  const add = button('Thêm mục', () => editRecord(key, -1, choices));
  add.disabled = Boolean(choices && !choices.length);
  heading.append(element('h2', labels[key] + ' · ' + rows.length), add);
  group.append(heading);
  const wrapper = element('div');
  wrapper.className = 'table-scroll';
  const table = element('table');
  const th = element('thead');
  const header = element('tr');
  ['Tên', 'ID', 'Danh mục', 'Hiển thị', 'Thao tác'].forEach(title => header.append(element('th', title)));
  th.append(header);
  const body = element('tbody');
  const query = byId('catalog-search').value.trim().toLocaleLowerCase('vi');
  const filter = byId('catalog-filter').value;
  rows.forEach((record, index) => {
    const category = choices?.find(item => item.id === record.categoryId);
    if (filter !== 'all' && record.enabled !== (filter === 'enabled')) return;
    if (![name(record), record.labelEn, record.id, category?.labelVi].join(' ').toLocaleLowerCase('vi').includes(query)) return;
    const controls = element('div');
    controls.className = 'actions';
    const fixed = key === 'musicCategories' && record.id === 'new_release';
    controls.append(fixed ? element('strong', 'Nguồn hệ thống') : button('Sửa', () => editRecord(key, index, choices)));
    for (const [label, delta] of [['Lên', -1], ['Xuống', 1]]) {
      const neighbor = index + delta;
      const move = button(label, () => {
        [rows[index], rows[neighbor]] = [rows[neighbor], rows[index]];
        changed = true;
        renderCatalog();
      });
      move.disabled = neighbor < 0 || neighbor >= rows.length;
      controls.append(move);
    }
    const visible = record.enabled && (!category || category.enabled);
    const row = rowOf(name(record), record.id, category ? name(category) : '—',
      visible ? 'Đang bật' : record.enabled ? 'Ẩn theo danh mục' : 'Đang ẩn', controls);
    if (fixed) row.className = 'fixed-source-row';
    body.append(row);
  });
  if (!body.children.length) body.append(emptyRow(5, 'Không có mục phù hợp.'));
  table.append(th, body); wrapper.append(table); group.append(wrapper);
  return group;
}

function renderCatalog() {
  const kind = byId('catalog-kind').value;
  const root = byId('catalog');
  if (kind === 'news') {
    root.replaceChildren(element('p', 'Các nguồn Tin tức được cấu hình trên backend. Xem lần đồng bộ và trạng thái từng nguồn.'),
      button('Mở Nguồn dữ liệu', () => run(() => showPage('sources'))));
  } else {
    const notice = element('p', 'Mới phát hành là nguồn cố định trên backend. Bài hát cập nhật từ YouTube Music và nguồn dự phòng. Mục này không thể sửa hoặc xóa từ trình quản lý danh mục. Để thêm nhạc tuyển chọn, hãy dùng Playlist và bảng xếp hạng.');
    notice.className = 'panel fixed-source-note';
    root.replaceChildren(...(kind === 'music' ? [notice] : []), renderGroup(kind + 'Categories'),
      renderGroup(kind === 'video' ? 'videoChannels' : 'musicPlaylists', draft[kind + 'Categories']));
  }
  refreshSaveButton();
}

function loadEditor(active, saved = null) {
  published = active;
  draft = structuredClone(saved ?? active);
  persisted = Boolean(saved);
  changed = false;
  renderCatalog();
}

function changes(from, to) {
  const list = element('ul');
  for (const key of Object.keys(labels)) {
    const before = new Map(from[key].map(row => [row.id, row]));
    const after = new Map(to[key].map(row => [row.id, row]));
    for (const [id, row] of after) {
      const previous = before.get(id);
      if (!previous) list.append(element('li', labels[key] + ' · Thêm ' + name(row)));
      else {
        const fields = {
          labelVi: 'Tiếng Việt', labelEn: 'Tiếng Anh', label: 'Tên', title: 'Tên',
          categoryId: 'Danh mục', enabled: 'Hiển thị',
        };
        const changedFields = Object.entries(fields).filter(([field]) => previous[field] !== row[field])
          .map(([field, label]) => label + ' ' + previous[field] + ' → ' + row[field]);
        if (changedFields.length) list.append(element('li', name(row) + ' — ' + changedFields.join(' · ')));
      }
    }
    for (const [id, row] of before) {
      if (!after.has(id)) list.append(element('li', labels[key] + ' · Bỏ ' + name(row)));
    }
    const oldOrder = from[key].filter(row => after.has(row.id)).map(row => row.id).join(',');
    const newOrder = to[key].filter(row => before.has(row.id)).map(row => row.id).join(',');
    if (oldOrder !== newOrder) list.append(element('li', labels[key] + ' · Đổi thứ tự'));
  }
  if (!list.children.length) list.append(element('li', 'Không có thay đổi nội dung.'));
  return list;
}

function preview(catalog, baseline) {
  const body = element('div');
  body.append(element('h3', 'Khác biệt với bản đã xuất bản · v' + baseline.revision), changes(baseline, catalog));
  const phone = element('div');
  phone.className = 'preview-phone';
  phone.append(element('h3', 'Danh mục hiển thị trên điện thoại'));
  for (const [kind, key] of [['Video', 'video'], ['Nhạc', 'music']]) {
    phone.append(element('strong', kind));
    const list = element('ul');
    for (const category of catalog[key + 'Categories'].filter(row => row.enabled)) {
      const refs = catalog[key === 'video' ? 'videoChannels' : 'musicPlaylists'];
      list.append(element('li', name(category) + ' · ' + refs.filter(row => row.enabled && row.categoryId === category.id).length + ' nguồn'));
    }
    if (!list.children.length) list.append(element('li', 'Không có danh mục đang bật.'));
    phone.append(list);
  }
  body.append(phone);
  return body;
}

function stats(id, entries) {
  byId(id).replaceChildren(...entries.map(([label, value]) => {
    const card = element('div');
    card.append(element('dt', label), element('dd', value));
    return card;
  }));
}

async function refreshOverview() {
  const [current, sources, history] = await Promise.all([api('/admin/catalog'), api('/admin/sources'), api('/admin/catalog/history')]);
  stats('overview-metrics', [
    ['Kết nối API quản trị', 'Đang phản hồi'],
    ['Danh mục đã xuất bản', 'v' + current.revision],
    ['Nguồn cần kiểm tra', sources.sources.filter(row => ['partial', 'stale', 'error'].includes(row.status)).length + ' / ' + sources.sources.length],
  ]);
  byId('recent').replaceChildren(...(history.length ? history.slice(0, 5).map(entry => element('li',
    'v' + entry.revision + ' · ' + actions[entry.action] + ' · ' + (entry.actor || '—') + ' · ' + date(entry.createdAt && entry.createdAt * 1000))) :
    [element('li', 'Chưa có lần xuất bản nào được ghi lại.')]));
}

async function refreshSources() {
  const data = await api('/admin/sources');
  byId('source-checked').textContent = data.checkedAt
    ? 'Nguồn theo dõi cho Mới cập nhật · Lần kiểm tra ' + date(data.checkedAt) + ' · Chu kỳ ' + data.pollSeconds + ' giây'
    : 'Chưa hoàn tất chu kỳ đồng bộ đầu tiên.';
  byId('sources-body').replaceChildren(...(data.sources.length ? data.sources.map(source => {
    const state = element('span', sourceStates[source.status]);
    state.className = 'pill'; state.dataset.state = source.status;
    return rowOf(source.label || 'RSS', sourceLabels[source.group], state, date(source.lastSuccessAt),
      source.ageSeconds === null ? '—' : source.ageSeconds + ' giây', source.itemCount);
  }) : [emptyRow(6, 'Không có nguồn theo dõi nào được cấu hình.')]));
}

const metricNumber = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatMetric = value => metricNumber.format(value);

function renderCharts() {
  if (!health) return;
  const points = health.groups[byId('metric-group').value];
  const charts = byId('charts');
  charts.replaceChildren();
  for (const [key, label, unit] of [
    ['requestRate', 'Lưu lượng', 'req/s'], ['serverErrorPercent', 'Lỗi máy chủ', '%'], ['p95Ms', 'Độ trễ p95 (ước lượng)', 'ms'],
  ]) {
    const values = points.map(point => point[key]);
    const last = points.at(-1);
    const latest = last[key];
    const value = latest === null ? (key === 'p95Ms' && last.p95AboveRange ? '> 10,000.00 ms' : '—') : formatMetric(latest) + ' ' + unit;
    const box = element('div');
    box.className = 'chart';
    const canvas = element('canvas');
    canvas.width = 500; canvas.height = 120;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label + ', khoảng gần nhất ' + value);
    const summary = element('details');
    summary.append(element('summary', 'Số liệu theo thời điểm'));
    const list = element('ul');
    points.forEach((point, index) => {
      const sample = values[index];
      list.append(element('li', new Date(point.timestamp * 1000).toLocaleTimeString('vi-VN') + ' · ' +
        (sample === null ? (key === 'p95Ms' && point.p95AboveRange ? '> 10,000.00 ms' : '—') : formatMetric(sample) + ' ' + unit)));
    });
    summary.append(list);
    box.append(element('h3', label), element('strong', value), canvas, summary);
    charts.append(box);
    const ctx = canvas.getContext('2d');
    const max = Math.max(1, ...values.filter(value => value !== null));
    ctx.strokeStyle = '#475347';
    ctx.strokeRect(5, 5, 490, 110);
    ctx.strokeStyle = '#c6f36c'; ctx.fillStyle = '#c6f36c'; ctx.lineWidth = 2;
    let previous = null;
    values.forEach((value, i) => {
      if (value === null) { previous = null; return; }
      const x = 5 + 490 * i / (values.length - 1);
      const y = 115 - 110 * value / max;
      if (previous) { ctx.beginPath(); ctx.moveTo(...previous); ctx.lineTo(x, y); ctx.stroke(); }
      ctx.fillRect(x - 1, y - 1, 3, 3);
      previous = [x, y];
    });
  }
}

async function refreshVideoCache() {
  const c = await api('/admin/video-cache');
  const eligible = c.total - c.live;
  stats('video-cache', [
    ['YouTube (dự phòng)', c.retrySeconds ? 'HTTP 429 · chờ ' + c.retrySeconds + ' giây' : 'Sẵn sàng'],
    ['Đã biết thời lượng', c.known + ' / ' + eligible],
    ['Tỷ lệ có thời lượng', eligible ? formatMetric(100 * c.known / eligible) + ' %' : '—'],
    ['Chưa xác định', String(c.unresolved)], ['Trực tiếp', String(c.live)],
    ['RAM', c.ram + ' / 2,048'], ['SQLite', (c.disk ?? '—') + ' / 5,000'],
    ['Dung lượng tệp', c.bytes == null ? '—' : formatMetric(c.bytes / 1024) + ' KiB'],
    ['Lượt lấy từ SQLite', String(c.diskHits)],
  ]);
}

async function clearVideoCache() {
  if (!window.confirm('Xóa cache thời lượng video? Lần tải tiếp theo sẽ lấy lại dữ liệu. Tài khoản và danh mục vẫn được giữ.')) return;
  await api('/admin/video-cache/clear', { method: 'POST' });
  await refreshVideoCache();
}

async function refreshMetrics() {
  await refreshVideoCache();
  const [data, trend] = await Promise.all([api('/admin/resources'), api('/admin/metrics')]);
  const mb = bytes => bytes == null ? 'Không khả dụng' : formatMetric(bytes / 1048576) + ' MiB';
  stats('metrics', [
    ['Thời gian chạy', formatMetric(data.uptimeSeconds) + ' giây'],
    ['CPU trung bình', formatMetric(data.cpuAveragePercent) + ' %'],
    ['RAM', mb(data.processMemoryBytes)],
    ['Ổ đĩa trống', mb(data.diskFreeBytes)],
    ['Cơ sở dữ liệu', mb(data.databaseBytes)],
    ['Tổng request', formatMetric(data.requests)],
    ['Tổng lỗi 5xx', formatMetric(data.serverErrors)],
    ['Độ trễ trung bình', formatMetric(data.averageResponseMs) + ' ms'],
  ]);
  health = trend;
  renderCharts();
}

async function refreshHistory(append = false) {
  const data = await api('/admin/catalog/history' + (append ? '?before=' + historyBefore : ''));
  const body = byId('history-body');
  if (!append) body.replaceChildren();
  if (!append && !data.length) body.append(emptyRow(5, 'Chưa có lịch sử xuất bản.'));
  for (const entry of data) {
    const inspect = button('Xem phiên bản', () => run(async () => {
      const [version, current] = await Promise.all([api('/admin/catalog/history/' + entry.revision), api('/admin/catalog')]);
      showDialog('Phiên bản v' + entry.revision, preview(version, current),
        'Khôi phục và xuất bản', version.revision === current.revision ? null : async () => {
          if (!window.confirm('Xuất bản một phiên bản mới từ v' + version.revision + '?')) throw new Error('Đã hủy khôi phục.');
          const active = await api('/admin/catalog/history/' + version.revision + '/restore', {
            method: 'POST', body: { expectedRevision: current.revision },
          });
          if (!changed && !persisted) loadEditor(active);
          say('Đã khôi phục và xuất bản v' + active.revision + '.');
          void run(() => refreshHistory());
        });
    }));
    const action = actions[entry.action] + (entry.restoredFrom != null ? ' từ v' + entry.restoredFrom : '');
    body.append(rowOf('v' + entry.revision, action, entry.actor || '—', date(entry.createdAt && entry.createdAt * 1000), inspect));
  }
  historyBefore = data.at(-1)?.revision;
  byId('older-history').hidden = data.length < 25;
}

const loaders = { overview: refreshOverview, sources: refreshSources, health: refreshMetrics, history: refreshHistory };
async function showPage(name) {
  page = name;
  document.querySelectorAll('.page').forEach(node => { node.hidden = node.id !== page; });
  document.querySelectorAll('[data-page]').forEach(node => {
    if (node.dataset.page === page) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  });
  if (loaders[page]) await loaders[page]();
}

async function run(action) {
  try { await action(); } catch (error) { say(error.message); }
}

function showLogin() {
  token = '';
  clearInterval(metricsTimer);
  byId('dialog').close();
  byId('workspace').hidden = true;
  byId('logout').hidden = true;
  byId('login-panel').hidden = false;
  byId('identity').textContent = '';
}

byId('login').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button');
  const body = Object.fromEntries(new FormData(form));
  form.elements.password.value = '';
  submit.disabled = true;
  try {
    const session = await api('/auth/login', { method: 'POST', body });
    token = session.token;
    if (session.role !== 'admin') {
      await api('/auth/logout', { method: 'POST' });
      throw new Error('Trang này yêu cầu tài khoản Admin.');
    }
    loadEditor(...await Promise.all([api('/admin/catalog'), api('/admin/catalog/draft')]));
    byId('identity').textContent = body.username;
    byId('workspace').hidden = false; byId('logout').hidden = false; byId('login-panel').hidden = true;
    say('');
    void run(() => showPage('overview'));
    clearInterval(metricsTimer);
    metricsTimer = setInterval(() => {
      if (['overview', 'sources', 'health'].includes(page) && !document.hidden) void run(loaders[page]);
    }, 15000);
  } catch (error) { showLogin(); say(error.message); }
  finally { submit.disabled = false; }
});

byId('logout').addEventListener('click', async () => {
  if (changed && !window.confirm('Đăng xuất và bỏ thay đổi chưa lưu?')) return;
  try { await api('/auth/logout', { method: 'POST' }); }
  finally { showLogin(); say('Đã đăng xuất.'); }
});
byId('dialog-close').onclick = () => byId('dialog').close();
byId('dialog').addEventListener('cancel', event => { if (dialogBusy) event.preventDefault(); });
document.querySelectorAll('[data-page]').forEach(node => { node.onclick = () => run(() => showPage(node.dataset.page)); });
for (const [id, action] of Object.entries({
  'clear-video-cache': clearVideoCache, 'refresh-overview': refreshOverview, 'refresh-sources': refreshSources, 'refresh-metrics': refreshMetrics,
  'refresh-history': refreshHistory, 'older-history': () => refreshHistory(true),
})) byId(id).onclick = () => run(action);
byId('metric-group').onchange = renderCharts;
for (const id of ['catalog-kind', 'catalog-filter', 'catalog-search']) byId(id).oninput = renderCatalog;
async function discardDraft() {
  await api('/admin/catalog/draft/discard', { method: 'POST' });
  loadEditor(await api('/admin/catalog'));
}
async function editorAction(action) {
  byId('editor').inert = true;
  try { await run(action); }
  finally { byId('editor').inert = false; }
}
byId('reload').onclick = () => editorAction(async () => {
  if ((changed || persisted) && !window.confirm('Bỏ bản nháp và tải bản đã xuất bản?')) return;
  await discardDraft();
  say('Đã tải bản đã xuất bản.');
});
byId('discard').onclick = () => editorAction(async () => {
  if (!window.confirm('Bỏ bản nháp và các thay đổi chưa lưu?')) return;
  await discardDraft();
  say('Đã bỏ bản nháp.');
});
byId('save-draft').onclick = () => editorAction(async () => {
  await api('/admin/catalog/draft', { method: 'PUT', body: draft });
  changed = false; persisted = true; refreshSaveButton();
  say('Đã lưu bản nháp. Điện thoại vẫn đọc bản đã xuất bản.');
});
byId('preview').onclick = () => run(async () => {
  const current = await api('/admin/catalog');
  const snapshot = structuredClone(draft);
  const body = preview(snapshot, current);
  if (snapshot.revision !== current.revision) {
    body.prepend(element('p', 'Bản nháp dựa trên v' + snapshot.revision + '. Tải bản hiện tại rồi áp dụng lại thay đổi cần thiết.'));
    showDialog('Bản nháp đã cũ', body);
    return;
  }
  showDialog('Xem trước bản xuất bản', body, 'Xuất bản', async () => {
    const active = await api('/admin/catalog', { method: 'PUT', body: snapshot });
    loadEditor(active);
    say('Đã xuất bản v' + active.revision + '. Làm mới app ở chế độ máy chủ.');
  });
});
window.addEventListener('beforeunload', event => { if (token && changed) event.preventDefault(); });

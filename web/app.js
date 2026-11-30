(function () {
  'use strict';

  const library = window.archiveLibrary;
  const themes = window.archiveThemes;
  const mobilePicker = !library.native && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
  const $ = selector => document.querySelector(selector);
  const header = $('#masthead');
  const view = $('#view');
  const footer = $('#footer');
  const panel = $('#panel');
  const input = $('#photo-input');
  const folderInput = $('#folder-input');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const icons = {
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    right: '<path d="m10 6 6 6-6 6"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    clean: '<path d="M10 2c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 11c0 3-1 4-4 4 3 0 4 1 4 4 0-3 1-4 4-4-3 0-4-1-4-4Z"/>',
    upload: '<path d="M12 16V3M7 8l5-5 5 5M4 15v5h16v-5"/>',
    share: '<path d="M12 14V2M8 6l4-4 4 4M8 9H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-4 4 4 4-6 5 6"/>',
    live: '<circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v1m0 19v1M1.5 12h1m19 0h1"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    check: '<path d="m5 12 4 4 10-10"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    play: '<path d="m8 5 11 7-11 7Z"/>',
    pause: '<path d="M9 5v14m6-14v14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18m-13 5h2m4 0h2"/>',
    refresh: '<path d="M20 7v5h-5m5 0a8 8 0 1 0-2 6"/>',
    undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
    up: '<path d="m6 14 6-6 6 6"/>',
    down: '<path d="m6 10 6 6 6-6"/>',
    layout: '<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M4 7v10m16-10v10"/>',
    account: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/>',
    expand: '<path d="M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  };
  const icon = name => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const wrap = (value, length) => (value % length + length) % length;
  const number = value => new Intl.NumberFormat('zh-CN').format(value);
  const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
  const englishMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const deckLayouts = {vertical: '竖向轮盘', horizontal: '横向轮盘', single: '单张大图'};
  const compact = matchMedia('(max-width: 620px)');
  const initial = {
    theme: 'amber', autoplay: !motion.matches, deckLayout: null, pending: [], demoHidden: [], events: [],
    covers: {}, cleanProgress: {}, sourcePreference: null, syncURL: '', syncAccount: '', syncProgress: null
  };
  const defaultProfile = {id: 'default', name: '本机账号'};
  let state = {...initial};
  let profiles = {active: defaultProfile.id, accounts: [defaultProfile]};
  let profile = defaultProfile;
  let nativeSyncOrigin = '';
  let route = {page: 'home'};
  let personal = [];
  let folder;
  let access = library.native ? 'notDetermined' : 'browser';
  let source = library.native ? 'personal' : 'demo';
  let selectedYear;
  let photos = [];
  let deckCache;
  let byId = new Map();
  let byYear = new Map();
  let byMonth = new Map();
  let byDay = new Map();
  let years = [];
  let slide = 0;
  let autoplayTimer;
  const cardMotion = new WeakMap();
  let pointer;
  let holdTimer;
  let playback;
  let playbackSequence = 0;
  let hover = false;
  let busy = false;
  let recordMonth = '';
  let recordDay = '';
  let recordScope = 'account';
  let stateWrites = Promise.resolve();
  let toastTimer;
  let panelView = '';
  let sizeInfo = new Map();
  let sizeRequest = 0;
  let visibleSizeTimer;
  let measuringVisible = false;
  let previewZoom;
  let refreshRequested = false;
  let refreshVersion = 0;
  let suppressClicksUntil = 0;
  let startup = true;

  const action = (id, label, symbol, classes = '', options = '') =>
    '<button type="button" class="button ' + classes + '" data-action="' + id + '" ' + options + '>' +
    (symbol ? icon(symbol) : '') + (label ? '<span>' + escape(label) + '</span>' : '') + '</button>';
  const glyph = (id, label, symbol, classes = '', options = '') =>
    action(id, '', symbol, 'icon-button ' + classes, 'aria-label="' + escape(label) + '" title="' + escape(label) + '" ' + options);
  const photoLayout = () => Object.hasOwn(deckLayouts, state.deckLayout) ? state.deckLayout :
    library.native || compact.matches ? 'vertical' : 'horizontal';
  const playable = photo => photo?.kind === 'video' || photo?.kind === 'live';
  const mediaType = photo => photo.kind === 'live' ? '实况' : photo.kind === 'video' ? '视频' : '照片';
  function durationLabel(duration) {
    if (!Number.isFinite(duration) || duration <= 0) return '';
    const seconds = Math.max(1, Math.round(duration));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }
  function mediaDetails(photo) {
    const values = [mediaType(photo)];
    const duration = durationLabel(photo.duration);
    if (duration) values.push(duration);
    if (photo.width && photo.height) values.push(photo.width + ' × ' + photo.height);
    return values.join(' · ');
  }
  function capacityLabel(photo) {
    const bytes = sizeInfo.get(photo.id) ?? photo.bytes;
    return bytes != null ? library.formatBytes(bytes) : photo.source === 'ios' && !sizeInfo.has(photo.id) ? '读取容量…' : '容量未知';
  }
  function measureVisibleSize() {
    clearTimeout(visibleSizeTimer);
    const display = $('.wheel-capacity');
    const photo = display && byId.get(display.dataset.sizeFor);
    if (!photo) return;
    display.textContent = capacityLabel(photo);
    if (photo.source !== 'ios' || photo.bytes != null || sizeInfo.has(photo.id) || measuringVisible) return;
    visibleSizeTimer = setTimeout(async () => {
      measuringVisible = true;
      const cache = sizeInfo;
      try {
        const sizes = await library.bridge('sizes', {ids: [photo.id]});
        cache.set(photo.id, sizes?.[photo.id] ?? null);
      } catch {
        cache.set(photo.id, null);
      } finally {
        measuringVisible = false;
        measureVisibleSize();
      }
    }, 320);
  }
  const listFor = current => {
    if (current.date) return byDay.get(current.date) || [];
    if (current.year && current.month) return byMonth.get(library.monthKey(current.year, current.month)) || [];
    if (current.year) return byYear.get(current.year) || [];
    return photos;
  };
  const pendingSet = () => new Set(state.pending);
  const visibleDeck = () => {
    const requested = listFor(route);
    if (route.page !== 'clean') return requested;
    if (deckCache?.requested !== requested || deckCache.pending !== state.pending) {
      const pending = pendingSet();
      deckCache = {requested, pending: state.pending, visible: requested.filter(photo => !pending.has(photo.id))};
    }
    return deckCache.visible;
  };
  const currentPhoto = () => {
    const deck = visibleDeck();
    return deck[wrap(slide, deck.length)];
  };
  const cleanSource = () => source === 'folder' ? 'folder:' + folder?.id : source;
  const cleanScope = ({year, month, date}) => date ? {year, date} : month ? {year, month} : year ? {year} : {};
  const cleanKey = scope => JSON.stringify([cleanSource(), cleanScope(scope)]);

  function cleanIndex(deck, position) {
    if (!position || !deck.length) return 0;
    for (const id of [position.id, position.nextId]) {
      if (!id) continue;
      const index = deck.findIndex(photo => photo.id === id);
      if (index >= 0) return index;
    }
    const nearest = deck.findIndex(photo => photo.date === 'undated' ||
      position.date !== 'undated' && photo.date <= position.date);
    return nearest >= 0 ? nearest : deck.length - 1;
  }

  function cleanAnchor(index = slide) {
    if (route.page !== 'clean') return;
    const deck = visibleDeck();
    const photo = deck[index];
    if (photo) return {id: photo.id, date: photo.date, nextId: deck[index + 1]?.id || null};
  }

  function withCleanProgress(next, position = cleanAnchor()) {
    if (!position || route.page !== 'clean') return next;
    const key = cleanKey(route);
    return {...next, cleanProgress: {...next.cleanProgress, [key]: {
      ...position, scope: cleanScope(route), source: cleanSource(), updated: Date.now()
    }}};
  }

  function recentClean() {
    const pending = pendingSet();
    return Object.values(state.cleanProgress).filter(position => position.source === cleanSource())
      .sort((a, b) => b.updated - a.updated)
      .find(position => listFor(position.scope).some(photo => !pending.has(photo.id)));
  }
  const activePending = () => state.pending.map(id => byId.get(id)).filter(Boolean).map(photo =>
    sizeInfo.has(photo.id) ? {...photo, bytes: sizeInfo.get(photo.id)} : photo
  );
  function lastPendingInScope() {
    if (route.page !== 'clean' || !state.pending.length) return;
    const scope = new Set(listFor(route).map(photo => photo.id));
    return state.pending.findLast(id => scope.has(id));
  }
  const historyEvents = () => state.events.filter(event => event.source === (source === 'personal'
    ? library.native ? 'ios' : 'local' : source));
  const totals = events => events.reduce((total, event) => ({
    count: total.count + event.count, bytes: total.bytes + event.bytes, unknown: total.unknown + event.unknown
  }), {count: 0, bytes: 0, unknown: 0});
  const sourceName = () => ({demo: '示例相册', folder: '文件夹', personal: library.native ? '系统相册' : '本机副本'})[source];
  const sourceActionName = () => library.native ? ({
    limited: '管理照片权限', authorized: '刷新相册', denied: '打开系统设置',
    restricted: '查看照片权限', notDetermined: '连接系统相册'
  }[access] || '连接系统相册') : mobilePicker ? '从系统相册选照片' : '导入照片';
  const dateRange = () => photos.length
    ? number(photos.length) + ' 张照片 · ' + years.filter(year => year !== 'undated').length + ' 个年份' : '等待添加照片';
  const imageTag = (photo, full = false) => photo
    ? '<img alt="" draggable="false" decoding="async" data-image="' + escape(photo.id) + '" data-full="' + Number(full) + '">'
    : '';
  const albumTitle = year => year === 'undated' ? '日期未知' : year + ' 年';

  function paintTheme() {
    const theme = themes.find(item => item.id === state.theme) || themes.at(-1);
    const [background, first, second] = theme.colors;
    const accent = ['amber', 'signal', 'relief', 'foundry', 'ember', 'prism', 'carbon'].includes(theme.id) ? second : first;
    const root = document.documentElement;
    root.dataset.theme = theme.id;
    root.dataset.scheme = theme.scheme;
    root.style.colorScheme = theme.scheme;
    for (const [key, value] of Object.entries({background, accent, second, surface: theme.surface, ink: theme.ink})) {
      root.style.setProperty('--' + key, value);
    }
    $('meta[name="theme-color"]').content = background;
    if (library.native) library.bridge('chrome', {scheme: theme.scheme}).catch(() => {});
  }
  function persist(next = state, removed = [], event = null) {
    const snapshot = structuredClone(next);
    const write = stateWrites.catch(() => {}).then(() => library.saveState(snapshot, removed, event));
    stateWrites = write;
    return write;
  }
  const save = () => persist().catch(() => toast('无法保存更改，请检查本机存储。'));

  function rebuild(position = cleanAnchor()) {
    const hidden = new Set(state.demoHidden);
    const current = source === 'demo' ? library.samples.filter(photo => !hidden.has(photo.id))
      : source === 'folder' ? folder?.photos || [] : personal;
    photos = current.slice()
      .sort((first, second) => (first.date === 'undated') - (second.date === 'undated') || second.date.localeCompare(first.date));
    byId = new Map(photos.map(photo => [photo.id, photo]));
    byYear = new Map();
    byMonth = new Map();
    byDay = new Map();
    for (const photo of photos) {
      const date = photo.date;
      for (const [map, key] of [[byDay, date], [byMonth, date.slice(0, 7)], [byYear, date === 'undated' ? date : date.slice(0, 4)]]) {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(photo);
      }
    }
    years = [...byYear.keys()];
    if (!byYear.has(selectedYear)) selectedYear = years[0];
    if (route.page === 'clean') slide = cleanIndex(visibleDeck(), position || state.cleanProgress[cleanKey(route)]);
  }

  function renderHeader() {
    header.innerHTML =
      '<button type="button" class="brand" data-action="home"><img class="brand-icon" src="./icon-192.png" alt="" width="42" height="42">' +
      '<span>拾光档案</span></button>' +
      '<nav class="tabs" aria-label="主导航">' +
      action('home', '年度相册', null, 'tab', route.page !== 'records' ? 'aria-current="page"' : '') +
      action('records', '整理记录', null, 'tab', route.page === 'records' ? 'aria-current="page"' : '') +
      '</nav><div class="header-tools"><span class="local-status"><i></i>本机模式</span>' +
      glyph('accounts', '账号与同步', 'account') +
      glyph('settings', '设置', 'settings') + '</div>';
    footer.innerHTML = '<span>' + icon('lock') + '照片保留在设备上</span><span>' + escape(sourceName()) + ' <b>·</b> ' +
      (navigator.onLine ? '在线' : '离线') + '</span>';
  }
  function infoStats(summary, combined = false) {
    const capacity = combined || source === 'demo' ? '已整理容量' : source === 'folder' ? '已移除文件容量'
      : library.native ? '移至最近删除的容量' : '已移除副本容量';
    return '<div class="library-stat"><small>已整理照片</small><strong>' + number(summary.count) + '<em> 张</em></strong></div>' +
      '<div class="library-stat"><small>' + capacity +
      '</small><strong>' + library.formatBytes(summary.bytes) + (summary.unknown ? ' <em>+</em>' : '') + '</strong></div>';
  }
  function targetButton(classes) {
    if (library.native) return action('source', sourceActionName(), 'upload', classes);
    if (library.folderSupported) return action('pick-folder', source === 'folder' ? '更换文件夹' : '选择文件夹', 'folder', classes);
    if ('webkitdirectory' in folderInput) return action('copy-folder', '导入文件夹副本', 'folder', classes);
    return '';
  }
  function overviewBar() {
    const summary = totals(historyEvents());
    const description = source === 'demo' ? '照片仅用于体验整理' : source === 'folder'
      ? (folder?.access === 'granted' ? dateRange() : '需要重新授权') : dateRange();
    const sourceButtons = (source === 'folder' ? action('refresh-folder', folder?.access === 'granted' ? '刷新文件夹' : '重新授权', 'refresh', 'outline') : '') +
      (mobilePicker && source !== 'folder' ? '' : targetButton('outline')) +
      (library.native || mobilePicker || source === 'folder' ? '' : action('source', sourceActionName(), 'upload', 'outline'));
    return '<section class="overview-bar" aria-label="相册与整理概况"><div class="library-source"><span class="stat-icon">' +
      icon(source === 'folder' ? 'folder' : 'photo') + '</span><div>' +
      '<strong title="' + escape(folder?.name && source === 'folder' ? folder.name : sourceName()) + '">' +
      escape(source === 'folder' ? folder?.name || '文件夹' : sourceName()) + '</strong><small>' + description +
      '</small></div></div>' + infoStats(summary) +
      (sourceButtons ? '<div class="source-actions">' + sourceButtons + '</div>' : '') + '</section>';
  }
  function empty(message, button = '') {
    return '<div class="empty"><span class="stat-icon">' + icon('photo') + '</span><p>' + escape(message) + '</p>' + button + '</div>';
  }
  function coverFor(year) {
    const list = byYear.get(year);
    return list?.find(photo => photo.id === state.covers[source + ':' + year]) || list?.[0];
  }
  function yearCard(year, offset) {
    const cover = coverFor(year);
    return '<button type="button" class="album-card" data-action="year-card" data-year="' + year + '" data-focus="year-' + year +
      '" data-offset="' + offset + '" style="--offset:' + offset + ';--distance:' + Math.abs(offset) +
      '" aria-label="' + escape((offset === 0 ? '打开' : '选择') + albumTitle(year)) + '"><span class="album-cover">' +
      imageTag(cover) + '<span class="cover-shade"></span><span class="cover-corners"></span><strong>' +
      (year === 'undated' ? '—' : year) + '</strong><span class="cover-caption"><span>' + escape(cover?.name) +
      '</span><span>' + byYear.get(year).length + ' 张</span></span></span></button>';
  }
  function home() {
    const index = years.indexOf(selectedYear);
    const offsets = years.length === 2 ? [0, 1] : [-1, 1, 0];
    const cards = years.length === 1 ? yearCard(selectedYear, 0) : index < 0 ? '' :
      offsets.map(offset => yearCard(years[wrap(index + offset, years.length)], offset)).join('');
    const dots = years.length <= 10 ? years.map(year => '<button type="button" class="year-dot" data-action="pick-year" data-year="' +
      year + '" aria-label="' + albumTitle(year) + '" ' + (year === selectedYear ? 'aria-current="true"' : '') + '></button>').join('')
      : '<span class="year-position">' + (index + 1) + ' / ' + years.length + '</span>';
    const photoPicker = mobilePicker && source !== 'folder';
    const browse = action('open-year', photoPicker && source === 'demo' ? '翻开示例' : '翻开相册', 'arrow', photoPicker && source === 'demo' ? 'outline' : 'primary');
    const recent = recentClean();
    const scopedResume = recent && Object.keys(recent.scope).length;
    const clean = (recent ? action('resume-clean', '继续整理', 'clean', 'outline') : '') +
      (!recent || scopedResume ? action('clean-all', photoPicker && source === 'demo' ? '试用清理' : '开始清理',
        scopedResume ? null : 'clean', 'outline') : '');
    const pick = action('source', source === 'personal' && selectedYear ? '继续从相册选照片' : sourceActionName(), 'photo',
      selectedYear && source === 'personal' ? 'outline' : 'primary');
    const emptyActions = (source === 'folder' && folder?.access !== 'granted' ? action('refresh-folder', '授权并打开', 'folder', 'primary')
      : targetButton('primary') || action('source', sourceActionName(), 'upload', 'primary')) +
      (source !== 'demo' ? action('show-demo', '体验示例', null, 'outline') : '');
    const actions = photoPicker ? (source === 'demo' ? pick + (selectedYear ? browse + clean : '')
      : selectedYear ? browse + clean + pick : pick + action('show-demo', '体验示例', null, 'outline'))
      : selectedYear ? browse + clean : emptyActions;
    return '<section class="home-stage"><div class="home-intro"><div class="collection-label"><span></span>' +
      escape(sourceName()) + '</div><h1>年度相册</h1><p>' +
      (photoPicker && source === 'demo' ? '从手机图库多选照片，按拍摄日期整理。'
        : selectedYear ? albumTitle(selectedYear) + ' <b>·</b> ' + number(byYear.get(selectedYear).length) + ' 张照片'
        : source === 'folder' ? escape(folder?.name || '文件夹') : '按照片日期生成你的年度相册') +
      '</p><div class="hero-actions' + (photoPicker && source === 'demo' ? ' photo-first' : '') + '">' + actions +
      '</div></div>' +
      (cards ? '<div class="year-gallery"><div class="year-wheel" data-gesture="year" aria-label="年度轮盘">' +
        '<div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div>' +
        '<div class="wheel-axis"></div>' + cards +
        '<span class="year-pointer" aria-hidden="true"></span></div><div class="wheel-controls">' +
        glyph('year-prev', '上一项', 'left', 'round', years.length > 1 ? '' : 'disabled') + '<div class="year-dots">' + dots + '</div>' +
        glyph('year-next', '下一项', 'right', 'round', years.length > 1 ? '' : 'disabled') +
        '</div></div>' : empty(source === 'folder' && folder?.access !== 'granted' ? '授权后显示文件夹中的照片' : '暂无可浏览的照片')) + '</section>' + overviewBar();
  }

  function breadcrumb(label) {
    return '<div class="breadcrumb">' + glyph('back', '返回', 'left', 'round') + '<span>' + escape(label) + '</span></div>';
  }
  function calendar() {
    const {year, month} = route;
    const list = listFor(route);
    const firstDate = new Date(Number(year), month - 1, 1);
    const leading = (firstDate.getDay() + 6) % 7;
    const days = new Date(Number(year), month, 0).getDate();
    const cells = Array.from({length: 42}, (_, index) => {
      const day = index - leading + 1;
      if (day < 1 || day > days) return '<span class="blank-date"></span>';
      const key = library.monthKey(year, month) + '-' + String(day).padStart(2, '0');
      const items = byDay.get(key);
      if (!items) return '<span class="date-cell no-photo">' + day + '</span>';
      return '<button type="button" class="date-cell has-photo" aria-label="' + library.dateLabel(key) + '，' + items.length +
        ' 张照片" data-action="open-day" data-date="' + key + '">' + imageTag(items[0]) +
        '<span class="date-number">' + day + '</span><small>' + items.length + '</small></button>';
    }).join('');
    const feature = list[0] || coverFor(year);
    return breadcrumb('年度相册 / ' + albumTitle(year)) +
      '<section class="page-head"><div><h1>' + albumTitle(year) + '相册</h1><p>' +
      number(byYear.get(year)?.length || 0) + ' 张照片</p></div><div class="page-actions">' +
      action('cover', '更换封面', 'photo', 'outline', feature ? '' : 'disabled') +
      action('clean-year', '清理全年', 'clean', 'primary', byYear.has(year) ? '' : 'disabled') + '</div></section>' +
      '<div class="months" aria-label="选择月份">' + monthNames.map((label, index) =>
        action('pick-month', label, null, 'month-pill', 'data-month="' + (index + 1) + '" ' +
          (month === index + 1 ? 'aria-current="date"' : ''))
      ).join('') + '</div>' +
      '<section class="calendar-book" data-gesture="calendar"><div class="calendar-feature"><div><span>' +
      englishMonths[month - 1] + '</span><strong>' + String(month).padStart(2, '0') + '</strong></div>' +
      '<figure>' + imageTag(feature) + '</figure><p>' + (list.length ? monthNames[month - 1] + ' · ' + list.length + ' 张照片' : '本月暂无照片') +
      '</p>' + action('clean-month', '清理' + monthNames[month - 1], 'clean', 'outline', list.length ? '' : 'disabled') +
      '</div><div class="calendar-page"><div class="calendar-title"><h2>' + monthNames[month - 1] +
      '</h2><div class="calendar-arrows">' + glyph('month-prev', '上一个月', 'left', 'round', month === 1 ? 'disabled' : '') +
      glyph('month-next', '下一个月', 'right', 'round', month === 12 ? 'disabled' : '') +
      '</div></div><div class="date-grid">' + ['一', '二', '三', '四', '五', '六', '日']
        .map(day => '<b class="weekday">' + day + '</b>').join('') + cells + '</div></div></section>';
  }

  function photoCard(photo, offset, isCleaning) {
    const moving = playable(photo);
    const verb = moving ? '播放' + mediaType(photo) : '放大当前照片';
    const badge = moving ? '<span class="media-badge" aria-hidden="true">' + icon(photo.kind === 'live' ? 'live' : 'play') +
      '<span>' + escape(durationLabel(photo.duration) || mediaType(photo)) + '</span></span>' : '';
    return '<button type="button" class="picture-card" data-wheel-item="' + escape(photo.id) + '" data-action="' + (offset === 0 ? 'preview' : offset < 0 ? 'photo-prev' : 'photo-next') +
      '" data-offset="' + offset + '" data-focus="picture-' + offset + '" style="--offset:' + offset +
      ';--distance:' + Math.abs(offset) + '" aria-label="' + escape(offset === 0 ? verb : offset < 0 ? '上一张' : '下一张') + '">' +
      '<span class="picture-inner">' + imageTag(photo) + '<span class="picture-placeholder">' + icon('photo') +
      '</span></span>' + badge + (isCleaning ?
        '<span class="delete-glow" aria-hidden="true"></span><span class="swipe-marker" aria-hidden="true">' +
        icon('trash') + ' 待删除</span>' : '') + '</button>';
  }
  function deckContent() {
    const deck = visibleDeck();
    const index = wrap(slide, deck.length);
    const photo = deck[index];
    const isCleaning = route.page === 'clean';
    const layout = photoLayout();
    if (!photo) {
      return empty(isCleaning && activePending().length ? '这一组已浏览完，待删除项可继续复核。' : '此范围内暂无照片');
    }
    const offsets = layout === 'single' || deck.length === 1 ? [0] : deck.length === 2 ? [1, 0] : [-1, 1, 0];
    const dateParts = photo.date.split('-');
    const shortDate = dateParts.length === 3 ? Number(dateParts[1]) + '.' + Number(dateParts[2]) : '日期未知';
    const capacity = '<small class="wheel-capacity" data-size-for="' + escape(photo.id) + '">' + escape(capacityLabel(photo)) + '</small>';
    const wheelInfo = layout === 'single' ? '' :
      '<div class="wheel-context"><span class="wheel-pointer" aria-hidden="true"></span><span class="wheel-context-text">' +
      '<strong aria-label="' + escape(library.dateLabel(photo.date)) + '">' + escape(shortDate) + '</strong>' + capacity + '</span></div>';
    return '<div class="photo-wheel" data-gesture="photo" aria-label="' + deckLayouts[layout] + '">' +
      offsets.map(offset => photoCard(deck[wrap(index + offset, deck.length)], offset, isCleaning)).join('') +
      wheelInfo + '</div>' +
      '<div class="deck-dock"><div class="photo-caption"><span class="media-summary"><strong>' + escape(library.dateLabel(photo.date)) +
      '</strong><small>' + escape(mediaDetails(photo)) + '</small>' + (layout === 'single' ? capacity : '') + '</span><span class="photo-index">' +
      (index + 1) + ' / ' + number(deck.length) + '</span></div>' +
      '<div class="deck-controls">' + glyph('photo-prev', '上一张', layout === 'vertical' ? 'up' : 'left', 'round', deck.length > 1 ? '' : 'disabled') +
      glyph('toggle-play', state.autoplay ? '暂停轮播' : '播放轮播', state.autoplay ? 'pause' : 'play', 'round',
        'aria-pressed="' + state.autoplay + '" ' + (deck.length > 1 ? '' : 'disabled')) +
      glyph('photo-next', '下一张', layout === 'vertical' ? 'down' : 'right', 'round', deck.length > 1 ? '' : 'disabled') +
      glyph('expand-current', '放大查看', 'expand', 'round') +
      (isCleaning ? glyph('queue-current', '加入待删除', 'trash', 'round queue-photo') : '') + '</div></div>';
  }
  function scopeLabel() {
    if (route.date) return library.dateLabel(route.date);
    if (route.month) return albumTitle(route.year) + monthNames[route.month - 1];
    return route.year ? albumTitle(route.year) : sourceName();
  }
  function deckScreen() {
    const isCleaning = route.page === 'clean';
    const title = isCleaning ? '清理照片' : route.date ? library.dateLabel(route.date) : albumTitle(route.year) + '照片';
    return '<section class="deck-head">' + glyph('back', '返回', 'left', 'round') +
      '<div class="deck-heading"><h1>' + escape(title) + '</h1>' +
      (isCleaning ? '<span>' + escape(scopeLabel()) + '</span>' : '') + '</div><div class="page-actions">' +
      glyph('deck-layout', '照片布局', 'layout', 'round') +
      (isCleaning ? glyph('undo-last', '恢复上一张', 'undo', 'round', lastPendingInScope() ? '' : 'disabled') +
        action('review', '待删除 ' + activePending().length, 'trash', 'primary deck-review')
        : action('clean-here', '清理照片', 'clean', 'primary', listFor(route).length ? '' : 'disabled')) + '</div></section>' +
      '<span class="visually-hidden" id="deck-status" role="status" aria-live="polite"></span>' +
      '<section class="deck-stage" id="deck-stage" data-layout="' + photoLayout() + '">' + deckContent() + '</section>';
  }

  const eventDay = event => library.dateKey(new Date(event.at));
  const eventMonth = event => eventDay(event).slice(0, 7);
  function monthLabel(key) {
    const [year, month] = key.split('-');
    return year + ' 年 ' + Number(month) + ' 月';
  }
  function monthMap(events) {
    const monthly = new Map();
    for (const event of events) {
      const key = eventMonth(event);
      const value = monthly.get(key) || {count: 0, bytes: 0, unknown: 0};
      value.count += event.count;
      value.bytes += event.bytes;
      value.unknown += event.unknown;
      monthly.set(key, value);
    }
    const ranked = [...monthly.entries()].sort((a, b) => b[1].bytes - a[1].bytes || b[1].count - a[1].count || b[0].localeCompare(a[0]));
    const [peak, maximum] = ranked[0] || [];
    const now = new Date();
    const recentYears = Array.from({length: 6}, (_, index) => now.getFullYear() - index);
    const chartYears = [...new Set([...recentYears, ...[...monthly.keys()].map(key => Number(key.split('-')[0]))])]
      .sort((a, b) => b - a);
    const months = Array.from({length: 12}, (_, index) => index + 1);
    const current = library.monthKey(now.getFullYear(), now.getMonth() + 1);
    const rows = chartYears.map(year => {
      return '<tr><th scope="row">' + year + '</th>' + months.map(month => {
        const key = library.monthKey(year, month);
        const value = monthly.get(key);
        const label = monthLabel(key);
        if (!value) return '<td><span title="' + label + '" class="heat-cell ' + (key > current ? 'future' : '') + '"></span></td>';
        const strength = maximum.bytes ? 23 + Math.round(62 * Math.sqrt(value.bytes / maximum.bytes)) : 43;
        const description = label + '，' + number(value.count) + ' 张，' + library.formatBytes(value.bytes) +
          (value.unknown ? '，另有容量未知项' : '');
        return '<td><button type="button" class="heat-cell filled' + (key === peak ? ' peak' : '') +
          '" data-action="filter-records" data-date="' + key + '" data-focus="heat-' + key +
          '" aria-pressed="' + (key === recordMonth) + '" aria-label="' + description + '" title="' + description +
          '" style="--heat:' + strength + '%"></button></td>';
      }).join('') + '</tr>';
    }).join('');
    const peakNote = peak ? '<span class="heat-swatch"></span><span>' + (maximum.bytes ? '整理容量最多' : '整理照片最多') +
      ' <strong>' + monthLabel(peak) + '</strong> · ' + (maximum.bytes ? library.formatBytes(maximum.bytes) :
        number(maximum.count) + ' 张') + '</span>' : '<span>每个有整理记录的月份会标记在这里。</span>';
    return '<section class="record-heatmap"><div class="record-heatmap-head"><h2>每月整理</h2><span>按整理日期</span></div>' +
      '<div class="heat-scroll"><table aria-label="每月整理热力图"><thead><tr><th scope="col">年份</th>' +
      months.map(month => '<th scope="col" aria-label="' + month + '月">' + month + '</th>').join('') +
      '</tr></thead><tbody>' + rows + '</tbody></table></div><p class="heat-summary">' + peakNote +
      '</p></section>';
  }
  function dailyRecords(month, events, firstMonth, lastMonth) {
    const [year, monthNumber] = month.split('-').map(Number);
    const first = new Date(year, monthNumber - 1, 1);
    const leading = (first.getDay() + 6) % 7;
    const days = new Date(year, monthNumber, 0).getDate();
    const grouped = new Map();
    for (const event of events) {
      const key = eventDay(event);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(event);
    }
    const cells = '<span aria-hidden="true"></span>'.repeat(leading) + Array.from({length: days}, (_, index) => {
      const day = index + 1;
      const key = month + '-' + String(day).padStart(2, '0');
      const date = library.dateLabel(key);
      const items = grouped.get(key);
      if (!items) return '<span class="record-day" aria-label="' + date + '，未整理">' + day + '</span>';
      const total = totals(items);
      const capacity = total.unknown && !total.bytes ? '容量未知' : library.formatBytes(total.bytes) + (total.unknown ? '+' : '');
      const description = date + '，整理 ' + number(total.count) + ' 张，' + capacity + '，' + items.length + ' 次';
      return '<button type="button" class="record-day active-day" data-action="filter-record-day" data-date="' + key +
        '" data-focus="record-day-' + key + '" aria-pressed="' + (recordDay === key) + '" aria-label="' + description +
        '" title="' + description + '"><span>' + day + '</span><strong>' + number(total.count) + ' 张</strong><small>' +
        capacity + '</small></button>';
    }).join('');
    const total = totals(events);
    return '<section class="record-heatmap daily-records"><div class="record-heatmap-head"><h2>' + monthLabel(month) +
      '每日整理</h2><div class="calendar-arrows">' +
      glyph('record-month-prev', '上一个统计月', 'left', 'round', 'data-date="' + month + '" data-focus="record-prev" ' +
        (month <= firstMonth ? 'disabled' : '')) +
      glyph('record-month-next', '下一个统计月', 'right', 'round', 'data-date="' + month + '" data-focus="record-next" ' +
        (month >= lastMonth ? 'disabled' : '')) + '</div></div>' +
      '<p class="daily-summary">' + number(total.count) + ' 张 · ' + library.formatBytes(total.bytes) +
      (total.unknown ? ' + 未知容量' : '') + ' · ' + number(events.length) + ' 次</p>' +
      '<div class="record-days" aria-label="按整理日期统计">' +
      ['一', '二', '三', '四', '五', '六', '日'].map(day => '<b class="weekday">' + day + '</b>').join('') + cells + '</div></section>';
  }
  function filterRecordMonth(month) {
    recordMonth = month;
    recordDay = '';
    render();
  }
  function changeRecordMonth(month, direction) {
    const [year, monthNumber] = month.split('-').map(Number);
    const shifted = new Date(year, monthNumber - 1 + direction, 1);
    filterRecordMonth(library.monthKey(shifted.getFullYear(), shifted.getMonth() + 1));
  }
  function records() {
    const events = state.events.filter(event => (event.source === 'demo') === (recordScope === 'demo'));
    const summary = totals(events);
    const thisMonth = library.dateKey(new Date()).slice(0, 7);
    const months = [...new Set(events.map(eventMonth))].sort();
    const dailyMonth = recordMonth || months.at(-1) || thisMonth;
    const monthlyEvents = events.filter(event => eventMonth(event) === dailyMonth);
    const filtered = recordDay ? monthlyEvents.filter(event => eventDay(event) === recordDay) : recordMonth ? monthlyEvents : events;
    const row = event => '<li><span class="stat-icon">' + icon('check') + '</span><div><strong>' + number(event.count) +
      ' 张照片</strong><small>' + escape(new Date(event.at).toLocaleString('zh-CN', {
        year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      })) + '</small></div><b>' + library.formatBytes(event.bytes) + (event.unknown ? ' + 未知容量' : '') + '</b></li>';
    return '<section class="page-head records-head"><div><h1>整理记录</h1><p>' +
      (recordScope === 'demo' ? '示例操作记录' : escape(profile.name) + ' · 本机保存，手动同步') +
      '</p></div><div class="page-actions">' +
      ((source === 'demo' || state.events.some(event => event.source === 'demo')) ?
        action('records-scope', recordScope === 'demo' ? '我的记录' : '示例记录', null, 'outline') : '') +
      action('accounts', '账号与同步', 'account', 'outline') + '</div></section>' +
      '<div class="records-stats">' + infoStats(summary, true) + '<div class="library-stat"><small>整理次数</small><strong>' + number(events.length) +
      '<em> 次</em></strong></div></div>' +
      monthMap(events) + dailyRecords(dailyMonth, monthlyEvents, months[0] < thisMonth ? months[0] : thisMonth,
        months.at(-1) > thisMonth ? months.at(-1) : thisMonth) +
      (library.native && recordScope !== 'demo' ? '<p class="notice">容量按可离线读取的原始文件估算。彻底释放空间取决于系统「最近删除」。</p>' : '') +
      '<div class="records-filter"><h2>' + (recordDay ? library.dateLabel(recordDay) : recordMonth ? monthLabel(recordMonth) : '') +
      '整理明细</h2>' + (recordDay ? action('filter-records', '查看本月明细', null, 'outline', 'data-date="' + dailyMonth + '"') :
        recordMonth ? action('filter-records', '查看全部月份', null, 'outline') : '') + '</div>' +
      (filtered.length ? '<ol class="record-list">' + filtered.slice().sort((a, b) => new Date(b.at) - new Date(a.at)).map(row).join('') + '</ol>' :
        empty(recordMonth ? '本月没有整理记录' : '还没有整理记录',
          recordMonth ? '' : action('clean-all', '开始清理', 'clean', 'outline', photos.length ? '' : 'disabled')));
  }

  function hydrate(container) {
    for (const image of container.querySelectorAll('img[data-image]:not([data-requested])')) {
      const photo = byId.get(image.dataset.image);
      if (!photo) continue;
      image.dataset.requested = '';
      image.addEventListener('error', () => { image.hidden = true; }, {once: true});
      library.imageUrl(photo, image.dataset.full === '1').then(url => {
        if (url && image.isConnected) image.src = url;
      }).catch(() => { image.hidden = true; });
    }
  }
  function keepFocus(container, getHtml) {
    const old = document.activeElement;
    const focus = container.contains(old) && old?.dataset.focus;
    container.innerHTML = getHtml();
    hydrate(container);
    if (focus) container.querySelector('[data-focus="' + CSS.escape(focus) + '"]')?.focus({preventScroll: true});
  }
  function replaceWheel(container, getHtml, selector, key, duration) {
    const before = new Map([...container.querySelectorAll(selector)].map(card => [card.dataset[key], getComputedStyle(card).transform]));
    keepFocus(container, getHtml);
    if (motion.matches) return;
    for (const card of container.querySelectorAll(selector)) {
      const oldTransform = before.get(card.dataset[key]);
      if (!oldTransform) continue;
      card.style.animation = 'none';
      const newTransform = getComputedStyle(card).transform;
      card.animate([{transform: oldTransform}, {transform: newTransform}], {duration, easing: 'cubic-bezier(.23,.66,.2,1)'});
    }
  }
  function render() {
    stopPlayback();
    document.documentElement.dataset.page = route.page;
    renderHeader();
    keepFocus(view, {home, calendar, day: deckScreen, clean: deckScreen, records}[route.page] || home);
    const months = $('.months');
    const activeMonth = months?.querySelector('[aria-current]');
    if (activeMonth && months.scrollWidth > months.clientWidth) {
      months.scrollLeft = activeMonth.getBoundingClientRect().left - months.getBoundingClientRect().left -
        (months.clientWidth - activeMonth.offsetWidth) / 2;
    }
    measureVisibleSize();
    schedule();
  }
  function renderDeck(direction = 0) {
    const stage = $('#deck-stage');
    if (!stage) return;
    stopPlayback();
    const focus = stage.contains(document.activeElement) ? document.activeElement : null;
    const template = document.createElement('template');
    template.innerHTML = deckContent();
    const oldCards = new Map([...stage.querySelectorAll('.photo-wheel .picture-card')].map(card => [
      card.dataset.wheelItem, {card, transform: motion.matches ? '' : getComputedStyle(card).transform}
    ]));
    stage.dataset.layout = photoLayout();
    for (const fresh of template.content.querySelectorAll('.picture-card')) {
      const previous = oldCards.get(fresh.dataset.wheelItem);
      if (!previous) continue;
      const {card} = previous;
      cardMotion.get(card)?.cancel();
      card.className = fresh.className;
      for (const name of ['style', 'data-offset', 'data-action', 'data-focus', 'aria-label']) {
        card.setAttribute(name, fresh.getAttribute(name));
      }
      fresh.replaceWith(card);
    }
    stage.replaceChildren(template.content);
    hydrate(stage);
    if (focus) {
      const target = focus.dataset.focus ? stage.querySelector('[data-focus="' + CSS.escape(focus.dataset.focus) + '"]') :
        stage.querySelector('[data-action="' + CSS.escape(focus.dataset.action || '') + '"]');
      target?.focus({preventScroll: true});
    }
    if (!motion.matches) {
      for (const card of stage.querySelectorAll('.picture-card')) {
        const previous = oldCards.get(card.dataset.wheelItem);
        if (previous && previous.transform !== getComputedStyle(card).transform) {
          cardMotion.set(card, card.animate([{transform: previous.transform}, {transform: getComputedStyle(card).transform}],
            {duration: 340, easing: 'cubic-bezier(.22,.76,.28,1)'}));
        } else if (!previous && card.dataset.offset === '0' && direction) {
          cardMotion.set(card, card.animate([{opacity: .2, translate: (direction * 22) + 'px 0'}, {opacity: 1, translate: '0 0'}],
            {duration: 260, easing: 'ease-out'}));
        }
      }
    }
    measureVisibleSize();
    schedule();
  }

  function updateQueueControls(waiting = false) {
    const reviewButton = $('.deck-review');
    if (reviewButton) {
      reviewButton.querySelector('span').textContent = '待删除 ' + activePending().length;
      reviewButton.disabled = waiting;
    }
    const undo = $('.deck-head [data-action="undo-last"]');
    if (undo) undo.disabled = waiting || !lastPendingInScope();
  }

  function renderQueue() {
    updateQueueControls(busy);
    renderDeck(1);
  }

  function navigate(next, addHistory = true) {
    route = next;
    slide = next.page === 'clean' ? cleanIndex(visibleDeck(), state.cleanProgress[cleanKey(next)]) : 0;
    hover = false;
    $('#toast').hidden = true;
    if (addHistory) history.pushState({...next, profileId: profile.id}, '');
    render();
    window.scrollTo(0, 0);
  }
  function goBack() {
    if (history.state?.page !== 'home') history.back();
  }
  function openYear() {
    if (!selectedYear) return;
    if (selectedYear === 'undated') {
      navigate({page: 'day', year: selectedYear, date: 'undated'});
      return;
    }
    const month = Number(coverFor(selectedYear).date.split('-')[1]);
    navigate({page: 'calendar', year: selectedYear, month});
  }
  function chooseYear(year) {
    if (!byYear.has(year) || year === selectedYear) return;
    selectedYear = year;
    const oldWheel = $('.year-wheel');
    const oldIntro = $('.home-intro');
    const temporary = document.createElement('div');
    temporary.innerHTML = home();
    if (!oldWheel) return render();
    const gallery = $('.year-gallery');
    replaceWheel(gallery, () => temporary.querySelector('.year-gallery').innerHTML, '.album-card', 'year', 510);
    oldIntro.innerHTML = temporary.querySelector('.home-intro').innerHTML;
  }
  function monthChange(month) {
    if (route.page !== 'calendar' || month < 1 || month > 12 || month === route.month) return;
    route = {...route, month};
    history.replaceState({...route, profileId: profile.id}, '');
    render();
    if (!motion.matches) $('.calendar-page')?.animate([
      {opacity: .5, transform: 'perspective(1000px) rotateY(-8deg)'}, {opacity: 1, transform: 'none'}
    ], {duration: 340, easing: 'ease-out'});
  }
  function rotatePhoto(direction, automatic = false) {
    const length = visibleDeck().length;
    if (length < 2 || busy) return;
    slide = wrap(slide + direction, length);
    if (!automatic && route.page === 'clean') {
      state = withCleanProgress(state);
      void save();
    }
    renderDeck(direction);
  }
  function schedule() {
    clearTimeout(autoplayTimer);
    if (!state.autoplay || busy || pointer || playback || hover || panel.open || document.hidden ||
        !['day', 'clean'].includes(route.page) || visibleDeck().length < 2) return;
    autoplayTimer = setTimeout(() => rotatePhoto(1, true), 5600);
  }

  function toast(message) {
    const element = panel.open ? (panel.querySelector('.panel-status') || panel.appendChild(document.createElement('p'))) : $('#toast');
    if (panel.open) {
      element.className = 'panel-status';
      element.setAttribute('role', 'status');
    }
    element.textContent = message;
    element.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { element.hidden = true; }, 4200);
  }
  function panelHeader(title, extraActions = '') {
    const close = glyph('close-panel', '关闭', 'close', 'round');
    return '<div class="panel-head"><h2 id="panel-title">' + escape(title) + '</h2>' +
      (extraActions ? '<div class="page-actions">' + extraActions + close + '</div>' : close) + '</div>';
  }
  function showPanel(name, contents, open = true) {
    stopPlayback();
    previewZoom = null;
    panelView = name;
    panel.dataset.view = name;
    keepFocus(panel, () => contents);
    if (open && !panel.open) panel.showModal();
    schedule();
  }
  function review(measuring = false) {
    const pending = activePending();
    const summary = library.summarize(pending);
    const note = source === 'demo' ? '当前整理的是示例照片。' : source === 'folder'
      ? '确认后会直接移除所选文件夹中的原文件。文件可能无法从系统回收站恢复。' : library.native
      ? '确认后会由 iOS 将照片移至「最近删除」。容量是可读取的原始文件大小估算。'
      : mobilePicker ? '可点按照片看大图。系统原件请在「照片」中对照后删除。'
        : '可点按照片看大图。这里移除的是浏览器保存的副本。';
    showPanel('review', panelHeader('待删除照片') +
      '<p class="panel-copy">' + note + '</p>' +
      (pending.length ? '<div class="review-grid">' + pending.map(photo =>
        '<div class="review-tile"><button type="button" class="review-image" data-action="preview-pending" data-id="' +
        escape(photo.id) + '" aria-label="' + escape('查看 ' + library.dateLabel(photo.date) + ' ' + (photo.name || '照片')) + '">' +
        imageTag(photo) + '<span>' + escape(photo.source === 'folder' ? photo.name.split('/').at(-1) : library.dateLabel(photo.date)) + '</span></button>' +
        glyph('restore', '移出待删除', 'close', 'round', 'data-id="' + escape(photo.id) + '"') + '</div>'
      ).join('') + '</div><div class="dialog-actions"><div><strong>' + summary.count + ' 张</strong><small>' +
        (measuring ? '正在估算容量…' : library.formatBytes(summary.bytes) + (summary.unknown ? ' + ' + summary.unknown + ' 张容量未知' : '')) +
        '</small></div>' + action('confirm', source === 'personal' && !library.native ? '移除 ' + summary.count + ' 张副本'
          : '删除 ' + summary.count + ' 张', 'trash', 'danger') + '</div>' :
        empty('待删除列表为空')));
  }
  async function openReview() {
    const pending = activePending();
    const needSizes = pending.filter(photo => photo.source === 'ios' && !sizeInfo.has(photo.id)).map(photo => photo.id);
    review(Boolean(needSizes.length));
    if (!needSizes.length) return;
    const request = ++sizeRequest;
    try {
      const sizes = await library.bridge('sizes', {ids: needSizes});
      for (const [id, bytes] of Object.entries(sizes)) sizeInfo.set(id, bytes);
      measureVisibleSize();
    } catch {
      // Photos still can be removed with an unknown size.
    }
    if (panelView === 'review' && panel.open && request === sizeRequest) review();
  }
  function confirm() {
    const pending = activePending();
    if (!pending.length) return;
    const note = source === 'demo' ? '示例照片会从档案中移除。'
      : source === 'folder' ? '将在「' + (folder?.name || '所选文件夹') + '」及其子文件夹中删除这些原文件。此操作无法在应用内撤回。'
      : library.native ? 'iOS 会请求确认，并将选中的照片移至「最近删除」。'
        : '这些导入副本将从本机档案移除，系统相册会保留原件。';
    showPanel('confirm', panelHeader((source === 'personal' && !library.native ? '移除 ' + pending.length + ' 张副本' :
      '删除 ' + pending.length + ' 张照片') + '？') +
      '<p class="panel-copy">' + escape(note) + '</p><div class="dialog-actions">' +
      action('review', '返回复核', null, 'outline') +
      action('delete', source === 'demo' ? '删除示例照片' : source === 'folder' ? '删除文件夹原件'
        : library.native ? '继续系统确认' : '移除本机副本', 'trash', 'danger') + '</div>');
  }
  function makeEvent(items) {
    return {id: library.uuid(), at: new Date().toISOString(), source: items[0].source, ...library.summarize(items)};
  }
  async function remove() {
    if (busy) return;
    const items = activePending();
    if (!items.length) return;
    const previousPosition = state.cleanProgress[cleanKey(route)];
    const position = previousPosition ? cleanAnchor(cleanIndex(visibleDeck(), previousPosition)) || previousPosition : cleanAnchor();
    busy = true;
    schedule();
    showPanel('working', panelHeader('正在处理') + '<p class="panel-copy" role="status">' +
      (items[0].source === 'ios' ? '请在系统提示中确认。' : '正在更新本机档案。') + '</p>');
    let removed = items.map(item => item.id);
    let event = makeEvent(items);
    let nativeCommitted = false;
    try {
      if (event.source === 'ios') {
        const receipt = await library.bridge('delete', {ids: removed, eventId: event.id});
        removed = receipt.ids;
        event = receipt.event;
        nativeCommitted = true;
      }
      if (event.source === 'folder') {
        const receipt = await library.removeFromFolder(items, event);
        removed = receipt.ids;
        if (!removed.length) throw new Error('文件可能已变更或不可访问。请刷新文件夹后再复核。');
        event = receipt.event;
      }
      const removedSet = new Set(removed);
      const next = withCleanProgress({...state, pending: state.pending.filter(id => !removedSet.has(id)),
        events: [...state.events, event]}, position);
      if (event.source === 'demo') next.demoHidden = [...state.demoHidden, ...removed];
      const committed = await persist(next, removed, event);
      state = committed || next;
      if (nativeCommitted) library.bridge('acknowledge', {id: event.id}).catch(() => {});
      if (event.source === 'folder') folder = {...folder, photos: folder.photos.filter(photo => !removedSet.has(photo.id))};
      personal = personal.filter(photo => !removedSet.has(photo.id));
      library.invalidatePhotos(removed);
      rebuild(position);
      render();
      showPanel('done', panelHeader(event.source === 'ios' ? '已移至最近删除' : event.source === 'local' ? '已移除本机副本'
        : removed.length < items.length ? '已整理部分照片' : '整理完成') +
        '<div class="done-view"><div class="success-mark">' + icon('check') + '</div><strong>' +
        event.count + ' 张</strong><p>' + library.formatBytes(event.bytes) +
        (event.unknown ? ' + ' + event.unknown + ' 张容量未知' : '') + '</p></div>' +
        (removed.length < items.length ? '<p class="panel-copy">另外 ' + (items.length - removed.length) + ' 张未删除，请刷新文件夹后复核。</p>' : '') +
        '<div class="dialog-actions">' +
        action('records', '查看整理记录', null, 'outline', event.source === 'demo' ? 'data-scope="demo"' : '') +
        action('close-panel', '完成', 'check', 'primary') + '</div>');
    } catch (error) {
      if (event.source === 'ios') {
        await recoverReceipts().catch(() => {});
        await refresh().catch(() => {});
      } else {
        state = {...initial, ...await library.loadState().catch(() => state)};
        if (event.source === 'folder') {
          await recoverReceipts().catch(() => {});
          await scanCurrentFolder().catch(() => {});
        } else await refresh().catch(() => {});
      }
      review();
      toast(error.message || '操作未完成，待删除列表已保留。');
    } finally {
      busy = false;
      if (refreshRequested) {
        refreshRequested = false;
        refresh().catch(() => {});
      }
      schedule();
    }
  }

  async function recoverReceipts() {
    const receipts = library.native ? await library.bridge('receipts') : await library.folderReceipts();
    if (!receipts.length) return;
    if (!library.native) {
      for (const receipt of receipts) {
        const removed = new Set(receipt.ids);
        const next = {...state, pending: state.pending.filter(id => !removed.has(id)),
          events: [...state.events.filter(event => event.id !== receipt.event.id), receipt.event]};
        state = await persist(next, receipt.ids, receipt.event) || next;
      }
      return;
    }
    const seen = new Set(state.events.map(event => event.id));
    const removed = new Set(receipts.flatMap(receipt => receipt.ids));
    const next = {...state, pending: state.pending.filter(id => !removed.has(id)),
      events: [...state.events, ...receipts.map(receipt => receipt.event).filter(event => !seen.has(event.id))]};
    await persist(next);
    state = next;
    for (const receipt of receipts) await library.bridge('acknowledge', {id: receipt.event.id});
  }

  async function markCurrent(card = $('.photo-wheel .picture-card[data-offset="0"]')) {
    const photo = currentPhoto();
    if (route.page !== 'clean' || !photo || state.pending.includes(photo.id) || busy) return;
    stopPlayback();
    busy = true;
    const originalSlide = slide;
    const anchor = cleanAnchor();
    const previousPending = state.pending;
    const previousProgress = state.cleanProgress;
    if (card && !motion.matches) liftFromDeck(card);
    state = {...state, pending: [...previousPending, photo.id]};
    slide = Math.min(slide, Math.max(0, visibleDeck().length - 1));
    state = withCleanProgress(state, cleanAnchor() || anchor);
    renderQueue();
    try {
      await persist();
      announce('已加入待删除');
    } catch {
      state = {...state, pending: previousPending, cleanProgress: previousProgress};
      if (route.page === 'clean') {
        slide = originalSlide;
        renderQueue();
      }
      toast('无法写入待删除列表。');
    } finally {
      busy = false;
      updateQueueControls();
      flushRefresh();
      schedule();
    }
  }

  function liftFromDeck(card) {
    const rect = card.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'photo-exit';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.setProperty('--delete-progress', card.style.getPropertyValue('--delete-progress') || '.8');
    Object.assign(ghost.style, {left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px'});
    ghost.append(card.querySelector('.picture-inner'));
    const glow = card.querySelector('.delete-glow');
    if (glow) ghost.append(glow);
    document.body.append(ghost);
    const exit = photoLayout() === 'vertical' ? (innerWidth - rect.left + 32) + 'px, 10px' : '14px, -' + (rect.bottom + 32) + 'px';
    ghost.animate([
      {transform: 'translate3d(0,0,0)', opacity: 1},
      {transform: 'translate3d(' + exit + ',0) rotate(7deg) scale(.9)', opacity: .28}
    ], {duration: 285, easing: 'cubic-bezier(.24,.64,.38,1)', fill: 'forwards'}).finished
      .catch(() => {}).finally(() => ghost.remove());
  }

  function announce(message) {
    const status = $('#deck-status');
    if (!status) return;
    status.textContent = '';
    requestAnimationFrame(() => { status.textContent = message; });
  }

  async function restoreLast() {
    const id = lastPendingInScope();
    if (!id) return;
    busy = true;
    updateQueueControls(true);
    schedule();
    try {
      const pending = pendingSet();
      const deck = listFor(route).filter(photo => photo.id === id || !pending.has(photo.id));
      const index = deck.findIndex(photo => photo.id === id);
      const position = {id, date: deck[index].date, nextId: deck[index + 1]?.id || null};
      const next = withCleanProgress({...state, pending: state.pending.filter(value => value !== id)}, position);
      state = await persist(next) || next;
      slide = Math.max(0, visibleDeck().findIndex(photo => photo.id === id));
      renderQueue();
      announce('已恢复上一张');
    } catch {
      toast('无法恢复，请检查本机存储后重试。');
    } finally {
      busy = false;
      updateQueueControls();
      schedule();
    }
  }

  function stopPlayback() {
    if (!playback) return;
    const {photo, token, video, url, button, label} = playback;
    playback = null;
    button.classList.remove('playing-media');
    button.setAttribute('aria-label', label);
    if (button.dataset.action === 'preview-playback') {
      button.innerHTML = icon('play');
      button.title = label;
    }
    if (photo.source === 'ios') {
      library.bridge('stopMedia', {token}).catch(() => {});
    } else {
      video?.pause();
      video?.remove();
      if (url) URL.revokeObjectURL(url);
    }
  }

  function finishPlayback(token, failed = false) {
    if (playback?.token !== token) return;
    stopPlayback();
    if (failed) toast('暂时无法播放。请确认媒体已存到设备且格式可用。');
    schedule();
  }
  window.archiveMediaFinished = finishPlayback;

  function playbackBounds(surface) {
    const {left, top, width, height} = surface.getBoundingClientRect();
    return {x: left, y: top, width, height, viewport: document.documentElement.clientWidth};
  }

  function updatePreviewPlayback() {
    const session = playback;
    if (!previewZoom || !session?.detail || session.photo.source !== 'ios') return;
    session.zoomPending = previewZoom.transform();
    if (session.updating) return;
    session.updating = true;
    async function send() {
      try {
        while (playback === session && session.zoomPending) {
          const zoom = session.zoomPending;
          session.zoomPending = null;
          await library.bridge('zoomMedia', {token: session.token, zoom});
        }
      } catch {
        // Zooming the still image remains available if the native player has already ended.
      } finally {
        session.updating = false;
      }
    }
    void send();
  }

  function setPlaybackButton(session, paused) {
    const {button, photo, detail} = session;
    button.setAttribute('aria-label', paused ? '继续播放' : detail && photo.kind === 'video' ? '暂停视频' : '停止播放');
    if (detail) {
      button.innerHTML = icon(paused ? 'play' : 'pause');
      button.title = button.getAttribute('aria-label');
    }
  }

  async function togglePlayback(photo, button, surface, detail = false) {
    const existing = playback;
    if (existing?.button === button && detail && photo.kind === 'video') {
      existing.paused = !existing.paused;
      setPlaybackButton(existing, existing.paused);
      try {
        if (photo.source === 'ios') await library.bridge('pauseMedia', {token: existing.token, paused: existing.paused});
        else if (existing.paused) existing.video?.pause();
        else await existing.video?.play();
      } catch {
        finishPlayback(existing.token, true);
      }
      return;
    }
    stopPlayback();
    if (existing?.button === button) { schedule(); return; }
    const token = String(++playbackSequence);
    const session = {photo, token, button, detail, paused: false, label: button.getAttribute('aria-label') || '播放' + mediaType(photo)};
    playback = session;
    button.classList.add('playing-media');
    setPlaybackButton(session, false);
    schedule();
    try {
      if (photo.source === 'ios') {
        cardMotion.get(button)?.cancel();
        await library.bridge('playMedia', {id: photo.id, token,
          bounds: playbackBounds(surface), zoom: detail ? previewZoom?.transform() : undefined});
        if (detail) updatePreviewPlayback();
        return;
      }
      const file = await library.mediaFile(photo);
      if (playback !== session) return;
      if (!file) throw new Error('Media file is unavailable.');
      const video = document.createElement('video');
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.addEventListener('ended', () => finishPlayback(token), {once: true});
      video.addEventListener('error', () => finishPlayback(token, true), {once: true});
      session.video = video;
      session.url = URL.createObjectURL(file);
      video.src = session.url;
      (detail ? surface.querySelector('.preview-content') : surface).append(video);
      if (session.paused) return;
      try {
        await video.play();
      } catch (error) {
        if (error.name !== 'NotAllowedError' || playback !== session) throw error;
        video.muted = true;
        await video.play();
      }
    } catch {
      finishPlayback(token, true);
    }
  }

  function bindPreviewZoom(stage, photo) {
    const content = stage.querySelector('.preview-content');
    const image = content.querySelector('img');
    const label = panel.querySelector('.preview-scale');
    const points = new Map();
    let scale = 1, x = 0, y = 0;
    let start;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    function place(next, nextX, nextY) {
      scale = clamp(next, 1, 4);
      const viewport = stage.getBoundingClientRect();
      const video = content.querySelector('video');
      const width = video?.videoWidth || photo.width || image?.naturalWidth || viewport.width;
      const height = video?.videoHeight || photo.height || image?.naturalHeight || viewport.height;
      const fit = Math.min(viewport.width / width, viewport.height / height);
      const limitX = Math.max(0, (width * fit * scale - viewport.width) / 2);
      const limitY = Math.max(0, (height * fit * scale - viewport.height) / 2);
      x = clamp(nextX, -limitX, limitX);
      y = clamp(nextY, -limitY, limitY);
      content.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
      stage.dataset.zoomed = String(scale > 1);
      label.textContent = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2}).format(scale) + '×';
      panel.querySelector('[data-action="zoom-out"]').disabled = scale <= 1;
      panel.querySelector('[data-action="zoom-in"]').disabled = scale >= 4;
      updatePreviewPlayback();
    }
    function around(next, fromX, fromY, toX, toY, base = {scale, x, y}) {
      const viewport = stage.getBoundingClientRect();
      const centerX = viewport.left + viewport.width / 2;
      const centerY = viewport.top + viewport.height / 2;
      const ratio = clamp(next, 1, 4) / base.scale;
      place(next, toX - centerX - (fromX - centerX - base.x) * ratio,
        toY - centerY - (fromY - centerY - base.y) * ratio);
    }
    function sample() {
      const [a, b = a] = points.values();
      return a && {cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y)};
    }
    function remember() { const center = sample(); start = center && {...center, scale, x, y}; }
    stage.addEventListener('pointerdown', event => {
      if (event.button !== 0 || points.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      points.set(event.pointerId, {x: event.clientX, y: event.clientY});
      remember();
    });
    stage.addEventListener('pointermove', event => {
      if (!points.has(event.pointerId)) return;
      points.set(event.pointerId, {x: event.clientX, y: event.clientY});
      const center = sample();
      const next = points.size === 2 && start.span > 0 ? start.scale * center.span / start.span : start.scale;
      around(next, start.cx, start.cy, center.cx, center.cy, start);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      stage.addEventListener(type, event => { if (points.delete(event.pointerId)) remember(); });
    }
    stage.addEventListener('dblclick', event => {
      around(scale > 1 ? 1 : 2, event.clientX, event.clientY, event.clientX, event.clientY);
    });
    stage.addEventListener('wheel', event => {
      event.preventDefault();
      around(scale * Math.exp(-event.deltaY * .002), event.clientX, event.clientY, event.clientX, event.clientY);
    }, {passive: false});
    stage.addEventListener('contextmenu', event => event.preventDefault());
    return {
      change: multiplier => place(scale * multiplier, x * multiplier, y * multiplier),
      reset: () => place(1, 0, 0),
      transform: () => ({scale, x, y, viewport: document.documentElement.clientWidth})
    };
  }

  function bindPreviewShare(button, photo) {
    let file;
    let canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
    const offerDownload = () => {
      canShare = false;
      button.innerHTML = icon('download') + '<span>下载</span>';
    };
    const loadFile = async () => {
      file = await library.mediaFile(photo);
      if (!file) throw new Error('无法读取媒体文件。');
      if (canShare && !navigator.canShare({files: [file]})) offerDownload();
    };
    if (!library.native) {
      if (!canShare) offerDownload();
      // Have the file ready so the click can open the Web Share sheet immediately.
      button.disabled = true;
      void loadFile().catch(() => {}).finally(() => { button.disabled = false; });
    }
    button.addEventListener('click', async () => {
      button.disabled = true;
      stopPlayback();
      try {
        if (library.native) {
          button.querySelector('span').textContent = '准备中…';
          const demoFile = photo.source === 'demo' ? photo.url.split('/').at(-1) : undefined;
          await library.bridge('sharePhoto', {id: photo.id, demoFile});
        } else {
          if (!file) await loadFile();
          if (!button.isConnected || !panel.open) return;
          if (canShare) {
            await navigator.share({files: [file]});
          } else {
            const link = document.createElement('a');
            const url = URL.createObjectURL(file);
            link.href = url;
            link.download = file.name;
            link.hidden = true;
            panel.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          }
        }
      } catch (error) {
        if (error.name === 'AbortError' || !button.isConnected || !panel.open) return;
        if (!library.native && file && canShare) {
          offerDownload();
          toast('无法打开分享面板，可下载文件后分享。');
        } else {
          toast(library.native ? error.message : '无法读取媒体文件。');
        }
      } finally {
        if (library.native) button.querySelector('span').textContent = '分享';
        button.disabled = false;
      }
    });
  }

  function showPreview(photo = currentPhoto(), fromReview = false, playOnOpen = false) {
    if (!photo) return;
    const title = photo.source === 'demo' ? photo.name : library.dateLabel(photo.date);
    const share = '<button type="button" class="button outline preview-share">' + icon('share') + '<span>分享</span></button>';
    showPanel('preview', panelHeader(title, share) +
      '<figure class="large-photo" aria-label="媒体详情"><div class="preview-content">' + imageTag(photo, true) +
      '<span class="picture-placeholder">' + icon('photo') + '预览不可用</span></div></figure>' +
      '<div class="preview-toolbar"><div class="preview-zoom">' +
      glyph('zoom-out', '缩小', 'minus', 'round', 'disabled') +
      action('zoom-reset', '1×', null, 'outline preview-scale', 'aria-label="重设缩放"') +
      glyph('zoom-in', '放大', 'plus', 'round') + '</div><div class="page-actions">' + (playable(photo) ?
        glyph('preview-playback', '播放' + mediaType(photo), 'play', 'round', 'data-id="' + escape(photo.id) + '"') : '') +
      (fromReview ? action('review', '返回待删除', 'left', 'outline') :
        '') + '</div></div>' +
      ((photo.source === 'local' || photo.source === 'folder') ? '<p class="preview-filename">' + escape(photo.name) + '</p>' : ''));
    const stage = panel.querySelector('.large-photo');
    previewZoom = bindPreviewZoom(stage, photo);
    bindPreviewShare(panel.querySelector('.preview-share'), photo);
    const play = panel.querySelector('[data-action="preview-playback"]');
    if (play && playOnOpen) void togglePlayback(photo, play, stage, true);
  }
  function covers(limit = 24) {
    const year = route.year;
    const items = byYear.get(year) || [];
    const active = coverFor(year)?.id;
    showPanel('cover', panelHeader('更换 ' + albumTitle(year) + '封面') + '<div class="review-grid">' +
      items.slice(0, limit).map(photo => '<button type="button" class="cover-option review-tile" data-action="set-cover" data-id="' +
        escape(photo.id) + '" aria-label="' + escape(library.dateLabel(photo.date) + ' ' + (photo.name || '照片')) + '"' +
        (photo.id === active ? ' aria-pressed="true"' : '') + '>' + imageTag(photo) + '<span>' +
        escape(library.dateLabel(photo.date)) + '</span></button>').join('') +
      '</div>' + (items.length > limit ? action('more-covers', '显示更多照片', null, 'outline', 'data-limit="' + (limit + 24) + '"') : ''));
  }
  function settings() {
    showPanel('settings', panelHeader('设置') +
      '<section class="setting-group"><h3>外观主题</h3><div class="theme-grid">' + themes.map(theme =>
        '<button type="button" class="theme-choice" data-action="theme" data-focus="theme-' + theme.id + '" data-theme-id="' + theme.id +
        '" aria-pressed="' + (state.theme === theme.id) + '"><span class="theme-colors" style="--swatch:' + theme.colors[0] +
        ';--swatch-2:' + theme.colors[1] + ';--swatch-3:' + theme.colors[2] + '"><i></i><i></i></span><span>' +
        escape(theme.name) + '</span></button>').join('') + '</div></section>' +
      '<section class="setting-group"><label class="setting-row"><span>照片自动轮播</span><input id="autoplay" type="checkbox" ' +
      (state.autoplay ? 'checked' : '') + '></label><div class="setting-row"><span>照片布局</span>' +
      action('deck-layout', deckLayouts[photoLayout()], 'layout', 'outline') + '</div><div class="setting-row"><span>' + sourceName() + '</span>' +
      action(source === 'demo' ? 'show-personal' : 'show-demo', source === 'demo' ? (library.native ? '返回系统相册' : '查看导入照片') : '体验示例', null, 'outline') +
      '</div>' + (library.native ? '' : '<div class="setting-row"><span>整理来源</span><div class="page-actions">' +
        (mobilePicker ? action('source', sourceActionName(), 'photo', 'outline') : '') + targetButton('outline') +
        (folder && source !== 'folder' ? action('show-folder', '打开当前文件夹', null, 'outline') : '') +
        (source === 'folder' ? action('show-personal', '查看导入副本', null, 'outline') : '') + '</div></div>') +
      '<div class="setting-row"><span>当前账号 · ' + escape(profile.name) + '</span>' +
      action('accounts', '账号与同步', 'account', 'outline') + '</div>' +
      '<div class="setting-row"><span>应用更新</span>' + action('update', '检查更新', 'refresh', 'outline') + '</div></section>');
  }

  const normalizeAccount = value => value.trim().normalize('NFKC').toLowerCase();
  const isAccountName = value => /^[\p{L}\p{N}][\p{L}\p{N}._-]{1,39}$/u.test(value);
  const defaultSyncAddress = () => library.native ? nativeSyncOrigin
    : /^https?:$/.test(location.protocol) ? location.origin + new URL('.', location.href).pathname.replace(/\/$/, '') : '';

  function accountsPanel() {
    const username = state.syncAccount || (profile.id === 'default' ? '' : profile.name);
    showPanel('accounts', panelHeader('账号与同步') +
      '<section class="setting-group"><h3>本机账号</h3><div class="account-list">' + profiles.accounts.map(account =>
        action('switch-account', account.name, account.id === profile.id ? 'check' : 'account', 'outline account-choice',
          'data-id="' + account.id + '" aria-current="' + (account.id === profile.id) + '"')).join('') +
      '</div><form id="create-account" class="create-account"><label class="visually-hidden" for="profile-name">新账号名</label>' +
      '<input id="profile-name" name="name" type="text" maxlength="40" placeholder="新账号名" autocomplete="off" required>' +
      '<button class="button outline" type="submit">添加本机账号</button></form>' +
      '<p id="account-status" role="status" class="panel-copy">当前账号 · ' + escape(profile.name) + '</p></section>' +
      '<form id="sync-form" class="setting-group" novalidate><h3>手动同步整理记录</h3><p class="panel-copy">' +
      '照片和待删除清单保存在设备上。点击同步后才会连接服务器。</p>' +
      '<label>服务器地址 <input name="endpoint" type="text" inputmode="url" autocomplete="off"' +
      (state.syncProgress ? ' readonly' : '') + ' value="' +
      escape(state.syncURL || defaultSyncAddress()) + '"></label>' +
      '<label>同步账号 <input name="username" maxlength="40" autocomplete="username" value="' + escape(username) + '"' +
      (state.syncAccount ? ' readonly' : '') + '></label>' +
      '<label>同步密码 <input name="password" type="password" autocomplete="off"></label>' +
      '<div class="dialog-actions"><span id="sync-status" role="status">平时仅保存到本机</span><div class="page-actions">' +
      (!state.syncAccount ? '<button class="button outline" name="intent" value="register" type="submit">创建服务器账号</button>' : '') +
      '<button class="button primary" name="intent" value="sync" type="submit">立即同步</button></div></div></form>');
  }
  function syncStatus(message) {
    const status = $('#sync-status');
    if (status) status.textContent = message;
  }
  function endpointFor(value) {
    let url;
    try { url = new URL(value); } catch { throw new Error('服务器地址格式有误。'); }
    const localWeb = !library.native && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!localWeb && url.protocol !== 'https:') throw new Error('同步需要 HTTPS 服务器地址。');
    if (url.username || url.password || url.search || url.hash) throw new Error('请输入不含账号或参数的服务器地址。');
    const path = url.pathname.replace(/\/$/, '').replace(/\/api\/(cleanup|account-sync)$/, '');
    url.pathname = path + '/api/account-sync';
    return url.href;
  }
  async function syncRequest(url, payload) {
    if (library.native) return library.bridge('accountSync', {url, payload});
    const result = await fetch(url, {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload), signal: AbortSignal.timeout(8000)
    });
    return {status: result.status, body: await result.json().catch(() => null)};
  }
  const syncErrors = {
    no_account: '服务器尚无此账号，可以选「创建服务器账号」。',
    account_exists: '服务器上已有此账号，请使用正确密码同步。',
    bad_credentials: '同步密码有误。',
    invalid_request: '服务器无法读取此次同步数据。'
  };
  function syncEvent(row) {
    const {id, at, source, count, bytes, unknown} = row || {};
    if (!/^[a-f0-9]{32}$/.test(id) || !Number.isFinite(Date.parse(at)) ||
        !['local', 'ios', 'folder'].includes(source) || ![count, bytes, unknown].every(Number.isSafeInteger) ||
        count < 1 || bytes < 0 || unknown < 0 || unknown > count) return null;
    return {id, at, source, count, bytes, unknown};
  }
  async function manualSync(form, intent) {
    if (busy) return;
    const fields = new FormData(form);
    const address = fields.get('endpoint').trim();
    const username = normalizeAccount(fields.get('username'));
    const password = fields.get('password');
    let uploaded = 0;
    let downloaded = 0;
    busy = true;
    syncStatus('正在同步…');
    for (const button of form.querySelectorAll('button')) button.disabled = true;
    try {
      const url = endpointFor(address);
      if (!isAccountName(username)) throw new Error('同步账号需为 2–40 个字，可使用文字、数字及 . _ -。');
      if (state.syncAccount && state.syncAccount !== username) throw new Error('请先切换到该同步账号对应的本机账号。');
      if (password.length < 8 || password.length > 128) throw new Error('同步密码需为 8–128 个字符。');
      if (!navigator.onLine) throw new Error('设备当前离线。');
      const pair = url + '|' + username;
      if (state.syncProgress && state.syncProgress.pair !== pair) throw new Error('请在对应的本机账号里同步这个服务器。');
      const progress = state.syncProgress || {pair, cursor: 0, sent: []};
      const sent = new Set(progress.sent);
      let cursor = progress.cursor;
      const outgoing = state.events.filter(event => event.source !== 'demo' && !sent.has(event.id));
      let first = true;
      let more;
      do {
        const batch = outgoing.splice(0, 100).map(syncEvent).filter(Boolean);
        const packet = await syncRequest(url, {username, password, intent: first && intent === 'register' ? 'register' : 'sync',
          cursor, events: batch}).catch(() => {
          throw new Error('暂时连不上服务器。');
        });
        if (packet.status !== 200) throw new Error(syncErrors[packet.body?.error] || '服务器未完成同步（' + packet.status + '）。');
        const body = packet.body;
        if (!Array.isArray(body?.events) || typeof body.more !== 'boolean' || !Number.isSafeInteger(body.cursor) || body.cursor < cursor ||
            (body.more && body.cursor === cursor)) throw new Error('服务器返回了无效的同步记录。');
        const incoming = body.events.map(syncEvent).filter(Boolean);
        const events = new Map(state.events.map(event => [event.id, event]));
        for (const event of incoming) {
          if (!events.has(event.id)) {
            downloaded++;
            events.set(event.id, event);
          }
          sent.add(event.id);
        }
        for (const event of batch) sent.add(event.id);
        uploaded += batch.length;
        cursor = body.cursor;
        more = body.more;
        const next = {...state, events: [...events.values()], syncURL: address, syncAccount: username,
          syncProgress: {pair, cursor, sent: [...sent]}};
        state = await persist(next) || next;
        first = false;
      } while (outgoing.length || more);
      if (route.page === 'records') render();
      accountsPanel();
      syncStatus('同步完成 · 上传 ' + uploaded + ' 条，取回 ' + downloaded + ' 条');
    } catch (error) {
      syncStatus(error.message + ' 整理记录已保存在本机。');
    } finally {
      form.elements.password.value = '';
      for (const button of form.querySelectorAll('button')) button.disabled = false;
      busy = false;
      flushRefresh();
      schedule();
    }
  }

  async function refresh() {
    const version = ++refreshVersion;
    const result = await library.list();
    if (version !== refreshVersion) return;
    if (access !== result.access || personal.length !== result.photos.length) sizeInfo = new Map();
    access = result.access;
    personal = result.photos;
    rebuild();
    render();
  }
  async function connect() {
    if (!library.native) {
      if (panel.open) panel.close();
      if (typeof input.showPicker === 'function') {
        try {
          input.showPicker();
          return;
        } catch {
          // Allow browsers that implement only the click-triggered picker.
        }
      }
      input.click();
      return;
    }
    if (access === 'restricted') {
      toast('这台设备对照片访问有限制，请在系统设置中查看。');
      return;
    }
    try {
      if (access !== 'authorized') await library.bridge('requestAccess');
      source = 'personal';
      state.sourcePreference = source;
      void save();
      await refresh();
    } catch (error) {
      toast(error.message);
    }
  }
  async function scanCurrentFolder(request = false) {
    folder = await (request ? library.requestFolderRead() : library.scanFolder());
    if (source === 'folder') {
      rebuild();
      render();
    }
  }
  async function openFolder(pick = false) {
    if (busy) return;
    busy = true;
    schedule();
    try {
      if (pick) {
        folder = await library.chooseFolder();
        swapSource('folder');
      }
      toast('正在读取文件夹…');
      await scanCurrentFolder(folder?.access !== 'granted');
      if (!folder) return;
      if (source !== 'folder') swapSource('folder');
      else {
        if (panel.open) panel.close();
        rebuild();
        render();
      }
      if (folder.access !== 'granted') toast('需要授权后才能读取文件夹。');
      else toast('已读取 ' + number(folder.photos.length) + ' 张照片' + (folder.skipped ? '，有 ' + folder.skipped + ' 项无法读取' : ''));
    } catch (error) {
      if (error.name !== 'AbortError') toast('无法打开文件夹，请检查权限，或选择其他文件夹。');
    } finally {
      busy = false;
      schedule();
    }
  }
  function swapSource(next) {
    source = next;
    state.sourcePreference = source;
    void save();
    rebuild();
    if (panel.open) panel.close();
    navigate({page: 'home'}, false);
    history.replaceState({...route, profileId: profile.id}, '');
  }

  let registration;
  async function update() {
    if (library.native) {
      toast('iPhone 版随应用一起更新。');
      return;
    }
    if (!registration) {
      toast('当前环境无法检查应用更新。');
      return;
    }
    try {
      await registration.update();
      if (registration.installing) {
        const worker = registration.installing;
        await new Promise(resolve => worker.addEventListener('statechange', () => {
          if (['installed', 'activated', 'redundant'].includes(worker.state)) resolve();
        }));
      }
      if (!registration.waiting) return toast('当前已是最新版本。');
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true});
      registration.waiting.postMessage('activate-update');
    } catch {
      toast('暂时无法检查更新，请在联网后重试。');
    }
  }

  function click(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    if (busy || (performance.now() < suppressClicksUntil && button.closest('[data-gesture]'))) {
      event.preventDefault();
      return;
    }
    const {action: command, year, month, date, id, themeId, limit, scope} = button.dataset;
    const commands = {
      home: () => navigate({page: 'home'}),
      records: () => {
        recordMonth = '';
        recordDay = '';
        recordScope = scope || (source === 'demo' && !state.events.some(event => event.source !== 'demo') ? 'demo' : 'account');
        panel.close();
        navigate({page: 'records'});
      },
      'filter-records': () => filterRecordMonth(recordMonth === date && !recordDay ? '' : date || ''),
      'filter-record-day': () => {
        recordMonth = date.slice(0, 7);
        recordDay = recordDay === date ? '' : date;
        render();
      },
      'record-month-prev': () => changeRecordMonth(date, -1),
      'record-month-next': () => changeRecordMonth(date, 1),
      'records-scope': () => { recordScope = recordScope === 'demo' ? 'account' : 'demo'; filterRecordMonth(''); },
      'open-year': openYear,
      'year-card': () => year === selectedYear ? openYear() : chooseYear(year),
      'pick-year': () => chooseYear(year),
      'year-prev': () => chooseYear(years[wrap(years.indexOf(selectedYear) - 1, years.length)]),
      'year-next': () => chooseYear(years[wrap(years.indexOf(selectedYear) + 1, years.length)]),
      back: goBack,
      'pick-month': () => monthChange(Number(month)),
      'month-prev': () => monthChange(route.month - 1),
      'month-next': () => monthChange(route.month + 1),
      'open-day': () => navigate({page: 'day', year: route.year, date}),
      'clean-all': () => navigate({page: 'clean'}),
      'resume-clean': () => { const recent = recentClean(); if (recent) navigate({...recent.scope, page: 'clean'}); },
      'clean-here': () => navigate({...route, page: 'clean'}),
      'clean-year': () => navigate({page: 'clean', year: route.year}),
      'clean-month': () => navigate({...route, page: 'clean'}),
      'photo-prev': () => rotatePhoto(-1),
      'photo-next': () => rotatePhoto(1),
      'toggle-play': () => { state.autoplay = !state.autoplay; void save(); renderDeck(); },
      'deck-layout': () => {
        showPanel('deck-layout', panelHeader('照片布局') + '<div class="layout-options">' +
          Object.entries(deckLayouts).map(([key, label]) => action('pick-layout', label, key === photoLayout() ? 'check' : null,
            'outline', 'data-id="' + key + '" aria-pressed="' + (key === photoLayout()) + '"')).join('') + '</div>');
      },
      'pick-layout': () => {
        if (!Object.hasOwn(deckLayouts, id)) return;
        state.deckLayout = id;
        void save();
        if ($('#deck-stage')) {
          renderDeck();
          panel.close();
        } else settings();
      },
      'queue-current': () => markCurrent(),
      'undo-last': restoreLast,
      review: openReview,
      'zoom-in': () => previewZoom?.change(1.35),
      'zoom-out': () => previewZoom?.change(1 / 1.35),
      'zoom-reset': () => previewZoom?.reset(),
      'expand-current': () => showPreview(currentPhoto(), false, true),
      preview: () => {
        const photo = currentPhoto();
        if (playable(photo)) void togglePlayback(photo, button, button.querySelector('.picture-inner'));
        else showPreview(photo);
      },
      'preview-playback': () => {
        const photo = byId.get(id);
        if (playable(photo)) void togglePlayback(photo, button, $('.large-photo'), true);
      },
      'preview-pending': () => { const photo = byId.get(id); if (photo) showPreview(photo, true); },
      restore: () => { state.pending = state.pending.filter(value => value !== id); void save(); render(); review(); },
      confirm,
      delete: remove,
      'close-panel': () => panel.close(),
      cover: () => covers(),
      'more-covers': () => covers(Number(limit)),
      'set-cover': () => {
        state.covers[source + ':' + route.year] = id;
        void save();
        panel.close();
        render();
        toast('已更新相册封面');
      },
      settings,
      accounts: accountsPanel,
      'switch-account': () => {
        const account = profiles.accounts.find(item => item.id === id);
        if (account && account.id !== profile.id) void switchProfile(account);
      },
      theme: () => { state.theme = themeId; void save(); paintTheme(); settings(); },
      source: connect,
      'pick-folder': () => openFolder(true),
      'refresh-folder': () => openFolder(),
      'show-folder': () => openFolder(),
      'copy-folder': () => folderInput.click(),
      'show-demo': () => swapSource('demo'),
      'show-personal': () => swapSource('personal'),
      update
    };
    commands[command]?.();
  }
  function gestureStart(event) {
    const target = event.target.closest('[data-gesture]');
    if (pointer && event.pointerId !== pointer.id) clearTimeout(holdTimer);
    if (!target || busy || pointer || event.button !== 0 || !event.isPrimary) return;
    const wheel = target.dataset.gesture === 'photo';
    pointer = {target, id: event.pointerId, x: event.clientX, y: event.clientY, axis: null,
      card: event.target.closest('.picture-card[data-offset="0"]'),
      photo: wheel, layout: wheel ? photoLayout() : null};
    if (pointer.card) {
      const gesture = pointer;
      const photo = currentPhoto();
      holdTimer = setTimeout(() => {
        if (pointer !== gesture || gesture.axis || busy || panel.open || !gesture.card.isConnected || photo !== currentPhoto()) return;
        gesture.held = true;
        suppressClicksUntil = performance.now() + 350;
        showPreview(photo, false, true);
      }, 470);
    }
    schedule();
  }
  const deleteThreshold = layout => layout === 'vertical' ? Math.min(108, Math.max(65, innerWidth * .22)) :
    Math.min(128, Math.max(72, innerHeight * .14));
  function deletionDistance(gesture, dx, dy) {
    if (!gesture.photo || !gesture.card || route.page !== 'clean') return 0;
    if (gesture.layout === 'vertical') return gesture.axis === 'x' && dx > Math.abs(dy) * .9 ? dx : 0;
    return gesture.axis === 'y' && -dy > Math.abs(dx) * .9 ? -dy : 0;
  }
  function gestureMove(event) {
    if (!pointer || pointer.id !== event.pointerId || pointer.held || busy) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      clearTimeout(holdTimer);
      pointer.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
      pointer.target.setPointerCapture(event.pointerId);
      if (pointer.photo) stopPlayback();
      if (pointer.card) {
        cardMotion.get(pointer.card)?.cancel();
        pointer.card.classList.add('dragging-photo');
      }
    }
    if (pointer.card) {
      const deletion = deletionDistance(pointer, dx, dy);
      const moveX = pointer.axis === 'x' ? dx * (deletion ? 1 : .64) : dx * .22;
      const moveY = pointer.axis === 'y' ? dy * (deletion ? 1 : .56) : dy * .14;
      pointer.card.style.setProperty('--drag-x', moveX + 'px');
      pointer.card.style.setProperty('--drag-y', moveY + 'px');
      pointer.card.style.setProperty('--tilt', Math.max(-9, Math.min(9, moveX / 18)) + 'deg');
      pointer.card.style.setProperty('--delete-progress', Math.min(1, deletion / deleteThreshold(pointer.layout)));
      pointer.card.classList.toggle('wants-delete', deletion >= deleteThreshold(pointer.layout));
    }
  }
  function gestureEnd(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const gesture = pointer;
    const {target, x, y, card, axis, photo, layout} = gesture;
    pointer = null;
    clearTimeout(holdTimer);
    if (gesture.held) {
      suppressClicksUntil = performance.now() + 270;
      schedule();
      return;
    }
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if (axis) suppressClicksUntil = performance.now() + 200;
    const valid = event.type === 'pointerup' && axis && target.isConnected;
    const distance = axis === 'x' ? dx : dy;
    const direction = distance < 0 ? 1 : -1;
    const deletion = deletionDistance(gesture, dx, dy);
    if (valid && deletion >= deleteThreshold(layout)) {
      void markCurrent(card);
      return;
    }
    const change = valid && Math.abs(distance) > 48;
    if (change && photo && axis === (layout === 'vertical' ? 'y' : 'x') && visibleDeck().length > 1) {
      rotatePhoto(direction);
    } else {
      card?.classList.remove('dragging-photo', 'wants-delete');
      for (const name of ['--drag-x', '--drag-y', '--tilt', '--delete-progress']) card?.style.removeProperty(name);
      if (change && !photo && axis === 'x') {
        if (target.dataset.gesture === 'year') chooseYear(years[wrap(years.indexOf(selectedYear) + direction, years.length)]);
        else monthChange(route.month + direction);
      }
    }
    flushRefresh();
    schedule();
  }

  document.addEventListener('click', click);
  view.addEventListener('pointerdown', gestureStart);
  view.addEventListener('contextmenu', event => { if (event.target.closest('[data-gesture]')) event.preventDefault(); });
  window.addEventListener('pointermove', gestureMove);
  window.addEventListener('pointerup', gestureEnd);
  window.addEventListener('pointercancel', gestureEnd);
  view.addEventListener('lostpointercapture', event => {
    if (event.target === pointer?.target) gestureEnd(event);
  });
  view.addEventListener('pointerover', event => {
    if (event.pointerType === 'mouse' && event.target.closest('.photo-wheel')) {
      hover = true;
      schedule();
    }
  });
  view.addEventListener('pointerout', event => {
    if (event.target.closest('.photo-wheel') && !event.relatedTarget?.closest?.('.photo-wheel')) {
      hover = false;
      schedule();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || panel.open || event.repeat || busy || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    if (route.page === 'home') chooseYear(years[wrap(years.indexOf(selectedYear) + direction, years.length)]);
    else if (route.page === 'calendar') monthChange(route.month + direction);
    else if (route.page === 'day' || route.page === 'clean') rotatePhoto(direction);
    else return;
    event.preventDefault();
  });
  panel.addEventListener('close', () => { panelView = ''; delete panel.dataset.view; stopPlayback(); previewZoom = null; schedule(); });
  panel.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  panel.addEventListener('change', event => {
    if (event.target.id === 'autoplay') {
      state.autoplay = event.target.checked;
      void save();
      render();
    }
  });
  panel.addEventListener('submit', async event => {
    if (!['sync-form', 'create-account'].includes(event.target.id)) return;
    event.preventDefault();
    if (busy) return;
    if (event.target.id === 'sync-form') {
      await manualSync(event.target, event.submitter?.value);
      return;
    }
    const name = normalizeAccount(new FormData(event.target).get('name'));
    const status = $('#account-status');
    if (!isAccountName(name)) {
      status.textContent = '账号名需为 2–40 个字，可使用文字、数字及 . _ -。';
      return;
    }
    if (profiles.accounts.some(account => account.name === name)) {
      status.textContent = '这个本机账号已存在。';
      return;
    }
    await switchProfile({id: library.uuid(), name}, true);
  });
  async function importSelection(event) {
    const picker = event.currentTarget;
    const files = [...picker.files];
    picker.value = '';
    if (!files.length || busy) return;
    busy = true;
    toast('正在将照片导入本机…');
    try {
      const count = await library.importPhotos(files, personal);
      await refresh();
      if (personal.length) swapSource('personal');
      toast(count ? '已导入 ' + count + ' 张照片' : '没有可新增的照片');
    } catch {
      await refresh().catch(() => {});
      if (personal.length) swapSource('personal');
      toast('部分照片可能未导入，请检查浏览器可用存储后重试。');
    } finally {
      busy = false;
      schedule();
    }
  }
  input.addEventListener('change', importSelection);
  folderInput.addEventListener('change', importSelection);
  window.addEventListener('popstate', event => {
    const target = event.state;
    navigate(target?.profileId === profile.id && target.page && (!target.year || byYear.has(target.year)) ? target : {page: 'home'}, false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPlayback();
    schedule();
  });
  window.addEventListener('pagehide', stopPlayback);
  window.addEventListener('resize', () => { stopPlayback(); schedule(); });
  window.addEventListener('online', renderHeader);
  window.addEventListener('offline', renderHeader);
  window.archiveNativeLibraryChanged = () => {
    if (busy || startup || pointer) refreshRequested = true;
    else refresh().catch(() => {});
  };

  function flushRefresh() {
    if (refreshRequested && !startup && !busy && !pointer) {
      refreshRequested = false;
      refresh().catch(() => {});
    }
  }
  async function loadProfile(account) {
    profile = account;
    library.useProfile(account.id);
    refreshVersion++;
    sizeRequest++;
    sizeInfo = new Map();
    state = structuredClone(initial);
    folder = undefined;
    personal = [];
    source = library.native ? 'personal' : 'demo';
    selectedYear = undefined;
    recordMonth = '';
    recordDay = '';
    recordScope = 'account';
    try {
      state = {...initial, ...await library.loadState()};
      delete state.syncToken;
      delete state.synced;
      paintTheme();
      await recoverReceipts();
      const result = await library.list();
      access = result.access;
      personal = result.photos;
      if (library.folderSupported) {
        if (state.sourcePreference === 'folder') {
          folder = await library.folderInfo().catch(() => null);
          if (folder?.access === 'granted') {
            view.innerHTML = '<p class="loading" role="status">正在读取上次选定的文件夹…</p>';
            await scanCurrentFolder().catch(() => {});
          }
        } else folder = await library.folderInfo().catch(() => null);
      }
      if (state.sourcePreference === 'folder' && folder) source = 'folder';
      else if (['demo', 'personal'].includes(state.sourcePreference)) source = state.sourcePreference;
      else if (personal.length || state.events.some(event => event.source === 'local')) source = 'personal';
    } catch {
      toast('暂时无法读取本机相册数据。');
    }
    rebuild();
  }
  async function switchProfile(account, create = false) {
    busy = true;
    schedule();
    try {
      await stateWrites.catch(() => {});
      const next = {active: account.id, accounts: create ? [...profiles.accounts, account] : profiles.accounts};
      await library.saveProfiles(next);
      profiles = next;
      await loadProfile(account);
      navigate({page: 'home'}, false);
      history.replaceState({...route, profileId: profile.id}, '');
      accountsPanel();
    } catch {
      const status = $('#account-status');
      if (status) status.textContent = '暂时无法保存本机账号。';
    } finally {
      busy = false;
      flushRefresh();
      schedule();
    }
  }
  async function init() {
    try {
      const saved = await library.loadProfiles();
      if (saved?.accounts?.length) profiles = saved;
      if (library.native) nativeSyncOrigin = await library.bridge('syncOrigin').catch(() => '') || '';
    } catch {
      // The default account is available without setup.
    }
    await loadProfile(profiles.accounts.find(account => account.id === profiles.active) || defaultProfile);
    history.replaceState({...route, profileId: profile.id}, '');
    render();
    startup = false;
    flushRefresh();
    if (!library.native && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(result => { registration = result; }).catch(() => {});
    }
  }
  compact.addEventListener('change', () => { if ($('#deck-stage')) renderDeck(); });
  void init();
})();

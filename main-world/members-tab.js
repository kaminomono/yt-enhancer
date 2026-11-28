// 頻道首頁「會員影片清單」分頁 — 由油猴腳本「YouTube 會員影片清單分頁連結」v1.2.0 改寫
//   MAIN world（需要讀 ytInitialData 與 ytd-browse 元件的 data），document_start，只在最上層頁面
//   有開啟頻道會員功能的頻道，在分頁列最後（搜尋圖示之前）加入分頁，點下去另開分頁到
//   /playlist?list=UUMOxxxx（頻道 ID UCxxxx → UUMOxxxx，YouTube 內建的會員限定內容清單）
//   判斷順序：快取 → 頁面已有的頻道資料（不發請求）→ 抓頻道頁 HTML → DOM 的「加入／查看福利」按鈕
//   開關：localStorage `yte:cfg`.membersTab（由 content/cfg-mirror.js 同步），變更即時生效
(() => {
  if (window.__yteMembersTab) return;
  window.__yteMembersTab = true;

  const BUTTON_ID = 'yte-members-playlist-tab';
  const TAB_IDENTIFIER = 'TAB_ID_SPONSORSHIP_PLAYLIST';
  const LABEL_MAP = {
    'zh-Hant-TW': '會員影片清單',
    'zh-Hant-HK': '會員影片清單',
    'zh-Hans-CN': '会员视频清单',
    'ja-JP': 'メンバー限定動画リスト',
    'en': 'Members-only Videos'
  };
  const DEBUG = false;

  // 頻道標頭按鈕文字：未加入=加入，已加入=查看福利
  const MEMBER_BTN_RE = /^(加入|查看福利|查看福利內容|查看權益|查看权益|查看福利内容|參加|参加|Join|See perks|View perks|Perks|メンバーになる|特典を見る|特典を表示)$/i;

  // 頻道路徑：@帳號、/channel/UC…、舊式 /c/名稱、/user/名稱
  const CHANNEL_PATH_RE = /^\/(@[^/]+|channel\/UC[\w-]+|c\/[^/]+|user\/[^/]+)/;

  let enabled = true;
  try {
    const s = localStorage.getItem('yte:cfg');
    if (s) enabled = JSON.parse(s).membersTab !== false;
  } catch (e) { /* ignore */ }

  const state = {
    token: 0,
    lastHref: '',
    channelKey: null,
    channelId: null,
    hasMembership: null,
    source: null,
    initTimer: null,
    retryTimer: null,
    tabObserver: null,
    placeQueued: false
  };

  // 依頻道路徑快取（只快取確定有會員功能的結果）；同一頻道同時只抓一次 HTML
  const channelCache = new Map();
  const inflight = new Map();

  const rawFetch = window.fetch.bind(window);

  function log(...args) {
    if (DEBUG) console.log('[YTE 會員清單]', ...args);
  }

  function label() {
    return LABEL_MAP[document.documentElement.lang] || LABEL_MAP.en;
  }

  function isChannelPage(pathname = location.pathname) {
    return CHANNEL_PATH_RE.test(pathname);
  }

  // 頻道路徑（不含 /videos 等分頁），作為快取 key
  function channelKeyOf(pathname = location.pathname) {
    const m = pathname.match(CHANNEL_PATH_RE);
    if (!m) return null;
    let key = m[1];
    try { key = decodeURIComponent(key); } catch (e) { /* 保留原字串 */ }
    return key.toLowerCase();
  }

  function buildPlaylistUrl(channelId) {
    return `${location.origin}/playlist?list=${channelId.replace(/^UC/, 'UUMO')}`;
  }

  function clearTimers() {
    if (state.initTimer) { clearTimeout(state.initTimer); state.initTimer = null; }
    if (state.retryTimer) { clearInterval(state.retryTimer); state.retryTimer = null; }
  }

  function stopTabObserver() {
    if (state.tabObserver) { state.tabObserver.disconnect(); state.tabObserver = null; }
  }

  // keepButton：同頻道切換分頁時保留按鈕，之後由 placeButton 檢查位置
  function resetState(reason, keepButton) {
    state.token += 1;
    state.channelKey = null;
    state.channelId = null;
    state.hasMembership = null;
    state.source = null;
    clearTimers();
    if (!keepButton) {
      stopTabObserver();
      document.getElementById(BUTTON_ID)?.remove();
    }
    log('reset', reason, 'keep=', !!keepButton, 'token=', state.token);
  }

  function parseInitialData(html) {
    const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
  }

  // 由 ytInitialData（或 ytd-browse 的 data）判斷頻道 ID 與會員功能
  // 只在頻道標頭內以「欄位名稱」判斷（不比對文字，避免頻道簡介誤判）
  function analyzeData(data) {
    const result = { id: null, membership: null };
    if (!data) return result;

    const id = data?.metadata?.channelMetadataRenderer?.externalId ||
               data?.header?.c4TabbedHeaderRenderer?.channelId;
    if (id && /^UC[\w-]+$/.test(id)) result.id = id;

    const headerStr = JSON.stringify(data.header || {});
    const keyRe = /"(sponsorButton|membershipButton|sponsorshipsButton\w*|sponsorshipsPerks\w*|sponsorshipsPurchaseContext|membershipsButton\w*|perksButton\w*)"\s*:/i;
    const idRe = /"(?:targetId|buttonId|identifier)"\s*:\s*"(?:sponsorships?-?button|membership[\w-]*|perks[\w-]*)"/i;
    // 已加入會員時，分頁列會有原生的「會員資格」（/membership）分頁
    const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
    const hasMembershipTab = tabs.some((t) => {
      const url = (t.tabRenderer || t.expandableTabRenderer)?.endpoint?.commandMetadata?.webCommandMetadata?.url || '';
      return /\/membership$/.test(url);
    });
    result.membership = keyRe.test(headerStr) || idRe.test(headerStr) || hasMembershipTab;
    return result;
  }

  function analyzeHtml(html) {
    const result = { id: null, source: null, membership: null };
    if (!html) return result;

    const data = parseInitialData(html);
    if (data) {
      const r = analyzeData(data);
      if (r.id) { result.id = r.id; result.source = 'ytInitialData'; }
      result.membership = r.membership;
    }
    if (!result.id) {
      const patterns = [
        [/"externalId":"(UC[\w-]+)"/, 'html-externalId'],
        [/"channelId":"(UC[\w-]+)"/, 'html-channelId'],
        [/itemprop=["']identifier["'][^>]*content=["'](UC[\w-]+)["']/, 'html-identifier']
      ];
      for (const [re, src] of patterns) {
        const mm = html.match(re);
        if (mm) { result.id = mm[1]; result.source = src; break; }
      }
    }
    if (result.membership === null) {
      result.membership = /"sponsorButton"|"membershipButton"|"targetId":"sponsorships-button"|"sponsorshipsPurchaseContext"/.test(html) ? true : null;
    }
    return result;
  }

  // 資料是否屬於目前網址的頻道（SPA 換頁後 ytInitialData 會是舊的）；/c/、/user/ 交給 HTML 判斷
  function dataMatchesCurrent(data) {
    const meta = data?.metadata?.channelMetadataRenderer;
    if (!meta?.externalId) return false;
    const key = channelKeyOf();
    if (!key) return false;
    if (key.startsWith('channel/')) return key === `channel/${meta.externalId}`.toLowerCase();
    if (key.startsWith('@')) {
      const urls = [meta.vanityChannelUrl, ...(meta.ownerUrls || [])].filter(Boolean);
      return urls.some((u) => {
        let s = String(u);
        try { s = decodeURIComponent(s); } catch (e) { /* 保留原字串 */ }
        return s.toLowerCase().endsWith(`/${key}`);
      });
    }
    return false;
  }

  // SPA 換頁用 ytd-browse 的 data；首次載入時 ytd-browse 可能還沒建立，改用 window.ytInitialData
  function readPageData() {
    const browse = document.querySelector('ytd-browse:not([hidden])');
    const candidates = [];
    if (browse && browse.getAttribute('page-subtype') === 'channels') candidates.push(browse.data);
    candidates.push(window.ytInitialData);
    return candidates.find((d) => dataMatchesCurrent(d)) || null;
  }

  // DOM 備援：頻道標頭出現「加入 / 查看福利」按鈕即視為有開啟會員
  function domHasMembershipButton() {
    const roots = document.querySelectorAll(
      '#page-header, ytd-c4-tabbed-header-renderer, #channel-header, yt-flexible-actions-view-model, #inner-header-container'
    );
    for (const root of roots) {
      if (root.querySelector('a[href$="/join"]')) return true;
      for (const b of root.querySelectorAll('button, button-view-model, ytd-button-renderer, a')) {
        const t = (b.innerText || b.textContent || '').trim();
        if (t && t.length <= 12 && MEMBER_BTN_RE.test(t)) return true;
      }
    }
    return false;
  }

  async function fetchFreshHtml(path) {
    try {
      const res = await rawFetch(`${location.origin}${path}`, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return '';
      return await res.text();
    } catch (e) {
      log('fetch failed', path, e);
      return '';
    }
  }

  function fetchChannelHtml(key) {
    if (inflight.has(key)) return inflight.get(key);
    const path = location.pathname.match(CHANNEL_PATH_RE)[0];
    const p = fetchFreshHtml(path).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  function applyResult(entry) {
    state.channelId = entry.id;
    state.source = entry.source;
    if (state.hasMembership !== true) state.hasMembership = entry.membership;
    if (entry.membership === true) channelCache.set(state.channelKey, entry);
  }

  async function resolveChannel(token) {
    const key = state.channelKey;
    const urlId = location.pathname.match(/^\/channel\/(UC[\w-]+)/)?.[1];

    const cached = channelCache.get(key);
    if (cached) { applyResult(cached); return; }

    const pageData = readPageData();
    if (pageData) {
      const r = analyzeData(pageData);
      const id = urlId || r.id;
      if (id) { applyResult({ id, membership: r.membership, source: 'page-data' }); return; }
    }

    const html = await fetchChannelHtml(key);
    if (token !== state.token) return;
    const r = analyzeHtml(html);
    const id = urlId || r.id;
    if (!id) { log('找不到頻道 ID'); return; }
    applyResult({ id, membership: r.membership, source: urlId ? 'url-channel' : r.source });
  }

  function setTabLabel(node, text) {
    for (const el of node.querySelectorAll('yt-formatted-string, span, div')) {
      if (el.children.length === 0 && (el.textContent || '').trim()) { el.textContent = text; return true; }
    }
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { child.textContent = text; return true; }
    }
    return false;
  }

  // 複製來的分頁可能帶著「選中」樣式，一併移除
  function stripSelected(node) {
    for (const el of [node, ...node.querySelectorAll('*')]) {
      for (const c of [...el.classList]) {
        if (/selected/i.test(c) || c === 'ytTabShapeLastTab') el.classList.remove(c);
      }
      if (el.hasAttribute('aria-selected')) el.setAttribute('aria-selected', 'false');
    }
  }

  const isSearchTab = (tab) => !!tab.querySelector('ytd-expandable-tab-renderer');

  function realTabs(selector) {
    return [...document.querySelectorAll(selector)].filter((t) => t.id !== BUTTON_ID && !t.closest('[hidden]'));
  }

  function createButton(channelId) {
    const open = (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.open(buildPlaylistUrl(channelId), '_blank', 'noopener,noreferrer');
    };

    const newTabs = realTabs('yt-tab-shape').filter((t) => !isSearchTab(t));
    if (newTabs.length) {
      const src = newTabs.find((t) => t.getAttribute('aria-selected') !== 'true') || newTabs[0];
      const btn = src.cloneNode(true);
      btn.id = BUTTON_ID;
      stripSelected(btn);
      btn.setAttribute('tab-identifier', TAB_IDENTIFIER);
      btn.style.cursor = 'pointer';
      setTabLabel(btn, label());
      btn.addEventListener('click', open, true);
      return { type: 'new', node: btn };
    }

    const oldTabs = realTabs('tp-yt-paper-tab');
    if (oldTabs.length) {
      const btn = oldTabs[0].cloneNode(true);
      btn.id = BUTTON_ID;
      btn.removeAttribute('aria-selected');
      btn.classList.remove('iron-selected');
      btn.textContent = label();
      btn.style.cursor = 'pointer';
      btn.addEventListener('click', open, true);
      return { type: 'old', node: btn };
    }
    return null;
  }

  // 固定放在分頁列最後（搜尋圖示之前）；已在正確位置時不搬動
  function placeButton(btn) {
    const isNew = btn.tagName.toLowerCase() === 'yt-tab-shape';
    const tabs = realTabs(isNew ? 'yt-tab-shape' : 'tp-yt-paper-tab');
    if (!tabs.length) return false;
    const last = tabs[tabs.length - 1];
    const parent = last.parentNode;
    if (!isNew || isSearchTab(last)) {
      if (btn.parentNode !== parent || btn.nextElementSibling !== last) parent.insertBefore(btn, last);
    } else if (btn.parentNode !== parent || btn.previousElementSibling !== last) {
      last.after(btn);
    }
    return true;
  }

  // 只監看分頁列容器的直接子節點；YouTube 重繪分頁後把按鈕放回最後
  function watchTabBar(btn) {
    const parent = btn.parentNode;
    if (!parent) return;
    if (state.tabObserver && state.tabObserver.__target === parent) return;
    stopTabObserver();
    const obs = new MutationObserver(() => {
      if (state.placeQueued) return;
      state.placeQueued = true;
      requestAnimationFrame(() => {
        state.placeQueued = false;
        const b = document.getElementById(BUTTON_ID);
        if (b && b.parentNode === parent) placeButton(b);
      });
    });
    obs.__target = parent;
    obs.observe(parent, { childList: true });
    state.tabObserver = obs;
  }

  function insertButton(channelId, token) {
    if (token !== state.token) return false;
    const kept = document.getElementById(BUTTON_ID);
    if (kept && kept.__channelId === channelId) {
      if (!placeButton(kept)) return false;
      watchTabBar(kept);
      return true;
    }
    kept?.remove();
    const made = createButton(channelId);
    if (!made) return false;
    made.node.__channelId = channelId;
    if (placeButton(made.node)) { watchTabBar(made.node); return true; }
    return false;
  }

  async function initForCurrentPage(reason) {
    const token = state.token;
    if (!enabled || !isChannelPage()) return;
    state.channelKey = channelKeyOf();
    log('init', reason, 'token=', token);

    await resolveChannel(token);
    if (token !== state.token) return;

    let tries = 0;
    let busy = false;
    state.retryTimer = setInterval(async () => {
      if (token !== state.token || busy) return;
      tries += 1;
      if (!state.channelId) {
        busy = true;
        await resolveChannel(token);
        busy = false;
        if (token !== state.token) return;
      }
      // HTML 沒判定到時，用畫面上的「加入 / 查看福利」按鈕再確認
      if (state.channelId && state.hasMembership !== true && domHasMembershipButton()) {
        state.hasMembership = true;
        channelCache.set(state.channelKey, { id: state.channelId, membership: true, source: 'dom' });
      }
      if (state.channelId && state.hasMembership === true && insertButton(state.channelId, token)) {
        clearInterval(state.retryTimer); state.retryTimer = null;
        return;
      }
      if (tries >= 12) { clearInterval(state.retryTimer); state.retryTimer = null; }
    }, 400);
  }

  function onNavigation(reason, force) {
    if (!force && location.href === state.lastHref) return;
    state.lastHref = location.href;
    const key = isChannelPage() ? channelKeyOf() : null;
    const cached = key && channelCache.get(key);
    const btn = document.getElementById(BUTTON_ID);
    const keep = enabled && !!(btn && cached && btn.__channelId === cached.id);
    resetState(reason, keep);
    if (!enabled || !isChannelPage()) return;
    state.initTimer = setTimeout(() => { state.initTimer = null; initForCurrentPage(reason); }, 120);
  }

  // 設定頁開關變更時即時套用
  document.addEventListener('yte:cfg', (e) => {
    try {
      const next = JSON.parse(e.detail).membersTab !== false;
      if (next === enabled) return;
      enabled = next;
      onNavigation('cfg', true);
    } catch (err) { /* ignore */ }
  });

  document.addEventListener('yt-navigate-finish', () => onNavigation('yt-navigate-finish'), true);
  window.addEventListener('popstate', () => onNavigation('popstate'), true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => onNavigation('DOMContentLoaded', true), { once: true });
  } else {
    onNavigation('immediate', true);
  }
})();

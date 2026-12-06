// 設定頁：data-key 欄位自動綁定 chrome.storage.local
(async () => {
  const D = YTE.DEFAULTS;
  const qs = (s) => document.querySelector(s);
  const qsa = (s) => [...document.querySelectorAll(s)];

  // 標題旁的版本號
  qs('#version').textContent = 'v' + chrome.runtime.getManifest().version;

  // ===== 更新 =====
  const CUR = chrome.runtime.getManifest().version;
  const verNewer = (a, b) => {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  };
  async function showUpdBanner() {
    const { updateInfo, updateCheck = true } = await chrome.storage.local.get(['updateInfo', 'updateCheck']);
    const newer = updateCheck && updateInfo && verNewer(updateInfo.latest, CUR);
    qs('#updBanner').hidden = !newer;
    if (newer) qs('#updBannerVer').textContent = `v${updateInfo.latest}（目前 v${CUR}）`;
  }
  showUpdBanner();
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.updateInfo || c.updateCheck)) showUpdBanner(); });
  qs('#updNow').addEventListener('click', async () => {
    const e = qs('#updState');
    e.className = '';
    e.textContent = '檢查中…';
    const r = await chrome.runtime.sendMessage({ type: 'yte-update-check', force: true })
      .catch((err) => ({ ok: false, error: err.message }));
    if (!r || !r.ok) { e.className = 'bad'; e.textContent = (r && r.error) || '檢查失敗'; return; }
    e.textContent = r.newer ? `有新版本 v${r.latest}（目前 v${r.current}）：請執行「更新.bat」` : `已是最新版本（v${r.current}）`;
  });
  qs('#updReload').addEventListener('click', () => chrome.runtime.reload());
  qs('#updLog').addEventListener('click', () => chrome.tabs.create({ url: 'https://github.com/kaminomono/yt-enhancer/releases' }));

  // 片段錄製格式：不支援 MP4 的瀏覽器（例如 Firefox）顯示 WebM，並隱藏 MP4 專用選項
  if (!YTE.clipCanMp4()) {
    qsa('.clip-fmt').forEach((el) => { el.textContent = 'WebM'; });
    qs('#clipRemuxRow').style.display = 'none';
    qs('#clipFmtHint').textContent = '此瀏覽器不支援錄製 MP4，格式為 WebM（VP8 / VP9 + Opus），存檔前會自動補上影片長度。';
  }

  // 畫質選項
  const qSel = qs('#qualitySelect');
  YTE.QUALITY_OPTIONS.forEach(([v, label]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    qSel.appendChild(o);
  });

  // 分頁
  qsa('#tabs button').forEach((b) => b.addEventListener('click', () => {
    qsa('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    qsa('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  }));
  // 網址 #分頁名稱 直接開啟該分頁（例如側邊欄的新版本提示 → #update）
  const hashTab = location.hash.slice(1) && qs(`#tabs button[data-tab="${CSS.escape(location.hash.slice(1))}"]`);
  if (hashTab) hashTab.click();

  let status;
  const saved = () => {
    qs('#status').textContent = '已儲存';
    clearTimeout(status);
    status = setTimeout(() => { qs('#status').textContent = ''; }, 1200);
  };
  const save = (obj) => chrome.storage.local.set(obj, saved);

  function readField(el) {
    const key = el.dataset.key;
    if (el.type === 'checkbox') return el.checked;
    if (el.type === 'number') {
      const n = Number(el.value);
      return Number.isFinite(n) ? n : D[key];
    }
    return el.value;
  }

  function fill(s) {
    qsa('[data-key]').forEach((el) => {
      const v = s[el.dataset.key];
      if (el.classList.contains('hotkey')) { el.dataset.spec = v || ''; el.value = YTE.hotkeyLabel(v); }
      else if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
    updatePreview();
  }

  function updatePreview() {
    const now = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const vars = {
      date: `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`,
      time: `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`,
      yyyy: now.getFullYear(), MM: p(now.getMonth() + 1), dd: p(now.getDate()),
      HH: p(now.getHours()), mm: p(now.getMinutes()), ss: p(now.getSeconds()),
      videoId: 'dQw4w9WgXcQ', title: '影片標題', channel: '頻道名稱', pos: '1-23-45'
    };
    const tpl = qs('[data-key="ssTemplate"]').value || D.ssTemplate;
    const folder = qs('[data-key="ssFolder"]').value.trim();
    const ext = qs('[data-key="ssFormat"]').value;
    const name = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/[\\/:*?"<>|]/g, '_');
    qs('#namePreview').textContent = (folder ? folder.replace(/\//g, '\\') + '\\' : '') + name + '.' + ext;
  }

  qsa('[data-key]').forEach((el) => {
    if (el.classList.contains('hotkey')) {
      el.addEventListener('keydown', (e) => {
        e.preventDefault();
        if (e.code === 'Tab') return;
        if (e.code === 'Backspace' || e.code === 'Delete') {
          el.dataset.spec = '';
          el.value = YTE.hotkeyLabel('');
          save({ [el.dataset.key]: '' });
          return;
        }
        const spec = YTE.hotkeyFromEvent(e);
        if (!spec) return;
        const dup = qsa('input.hotkey').find((x) => x !== el && x.dataset.spec === spec);
        if (dup) { qs('#status').textContent = '此按鍵已被其他功能使用'; return; }
        el.dataset.spec = spec;
        el.value = YTE.hotkeyLabel(spec);
        save({ [el.dataset.key]: spec });
        el.blur();
      });
      return;
    }
    const ev = el.tagName === 'TEXTAREA' || el.type === 'text' ? 'input' : 'change';
    el.addEventListener(ev, () => {
      save({ [el.dataset.key]: readField(el) });
      updatePreview();
    });
  });

  qs('#resetChatWidth').addEventListener('click', () => {
    const keys = ['chatWidthRatio', 'chatMinWidth', 'chatMaxWidth'];
    keys.forEach((k) => { qs(`[data-key="${k}"]`).value = D[k]; });
    save(Object.fromEntries(keys.map((k) => [k, D[k]])));
  });

  qs('#resetAll').addEventListener('click', () => {
    if (!confirm('確定要將所有設定還原為預設值？')) return;
    // 只清除設定項目，保留表情名稱快取（emojiNameCache）
    chrome.storage.local.remove(Object.keys(D), () => chrome.storage.local.set(D, () => { fill(D); saved(); }));
  });

  // 表情名稱快取：顯示筆數、清除
  const NAME_KEY = 'emojiNameCache';
  async function showNameCount() {
    const st = await chrome.storage.local.get(NAME_KEY);
    qs('#nameCacheCount').textContent = Object.keys((st && st[NAME_KEY]) || {}).length;
  }
  qs('#clearNameCache').addEventListener('click', async () => {
    if (!confirm('確定要清除所有已記住的表情名稱？')) return;
    await chrome.storage.local.remove(NAME_KEY);
    showNameCount();
  });
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[NAME_KEY]) showNameCount(); });
  showNameCount();

  fill(await YTE.loadSettings());
})();

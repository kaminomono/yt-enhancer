// 會員徽章／表情下載器的橋接（ISOLATED world，頂層頁面＋聊天室框架）
//   main-world/asset-dl.js 在 MAIN world 讀不到 chrome.storage，這裡代為處理：
//   - 傳送開關（面板 / 名稱收集）與表情名稱快取：yte:asset-state（MAIN 發 yte:asset-request 時、設定或快取變更時）
//   - 接收名稱快取寫入：yte:asset-names-save → 合併進 chrome.storage.local.emojiNameCache
//     （先刪再加讓這次看到的排到最後，超過 5000 筆從最舊的刪；多個分頁 / 聊天室同時寫入也不會互相覆蓋）
(() => {
  if (window.__yteAssetBridge) return;
  window.__yteAssetBridge = true;

  const KEY = 'emojiNameCache';
  const MAX = 5000;
  let settings = null;
  let names = null;
  let pending = null;
  let writeTimer = null;

  function push() {
    if (!settings || !names) return;
    const detail = JSON.stringify({
      cfg: { panel: !!settings.enableAssetDl, harvest: !!settings.assetNameHarvest },
      names
    });
    document.dispatchEvent(new CustomEvent('yte:asset-state', { detail }));
  }
  // 一律非同步送出，避免 MAIN 端初始化途中被同步呼叫
  const pushSoon = () => setTimeout(push, 0);

  async function load() {
    const [s, st] = await Promise.all([YTE.loadSettings(), chrome.storage.local.get(KEY)]);
    settings = s;
    names = (st && st[KEY] && typeof st[KEY] === 'object') ? st[KEY] : {};
    pushSoon();
  }

  function flush() {
    writeTimer = null;
    if (!pending) return;
    chrome.storage.local.get(KEY).then((st) => {
      const cur = (st && st[KEY] && typeof st[KEY] === 'object') ? st[KEY] : {};
      Object.entries(pending).forEach(([k, v]) => { delete cur[k]; cur[k] = v; });
      pending = null;
      const keys = Object.keys(cur);
      for (let i = 0; i < keys.length - MAX; i++) delete cur[keys[i]];
      names = cur;
      return chrome.storage.local.set({ [KEY]: cur });
    }).catch(() => {});
  }

  document.addEventListener('yte:asset-request', pushSoon);
  document.addEventListener('yte:asset-names-save', (e) => {
    try {
      const obj = JSON.parse(e.detail);
      if (!obj || typeof obj !== 'object') return;
      pending = Object.assign(pending || {}, obj);
      if (!writeTimer) writeTimer = setTimeout(flush, 500);
    } catch (err) { /* ignore */ }
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    if (changes[KEY]) names = changes[KEY].newValue || {};
    settings = await YTE.loadSettings();
    pushSoon();
  });

  load();
})();

// 聊天室 iframe（/live_chat、/live_chat_replay，含彈出視窗）
//   1. 點擊訊息中的貼圖 → 複製代碼（:_xxx:）
//   2. 選取文字複製時，貼圖轉成代碼
//   3. 轉送熱鍵給上層頁面（焦點在聊天室時也能截圖 / 切換滿版）
(async () => {
  let S = await YTE.loadSettings();
  chrome.storage.onChanged.addListener(async (c, area) => { if (area === 'local') S = await YTE.loadSettings(); });

  const EXCLUDE = 'yt-live-chat-message-input-renderer, yt-emoji-picker-renderer, #input-panel, #picker-buttons';

  // 會員貼圖：alt / shared-tooltip-text 為 :_xxx:；一般 emoji 的 alt 是字元本身
  function emojiCode(img) {
    const alt = img.getAttribute('alt') || '';
    const tip = img.getAttribute('shared-tooltip-text') || '';
    const isCode = (s) => /^:[^\s:]+:$/.test(s);
    if (isCode(alt) && alt.startsWith(':_')) return alt;
    if (isCode(tip) && tip.startsWith(':_')) return tip;
    if (alt && !isCode(alt)) return alt;     // Unicode emoji
    return alt || tip;
  }

  function toast(msg) {
    let t = document.getElementById('yte-chat-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'yte-chat-toast';
      t.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);padding:6px 12px;' +
        'border-radius:6px;background:rgba(0,0,0,.8);color:#fff;font:13px/1.4 sans-serif;z-index:99999;' +
        'pointer-events:none;opacity:0;transition:opacity .2s;max-width:90%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._h);
    t._h = setTimeout(() => { t.style.opacity = '0'; }, 1500);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    }
  }

  document.addEventListener('click', async (e) => {
    if (!S.enableChatCopy) return;
    if (S.chatCopyTrigger === 'alt' && !e.altKey) return;
    const img = e.target instanceof Element ? e.target.closest('img.emoji, img[shared-tooltip-text]') : null;
    if (!img || img.closest(EXCLUDE)) return;
    const code = emojiCode(img);
    if (!code) return;
    e.preventDefault();
    e.stopPropagation();
    toast((await copyText(code)) ? '已複製 ' + code : '複製失敗');
  }, true);

  document.addEventListener('copy', (e) => {
    if (!S.enableChatCopy || !S.chatCopySelection) return;
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    const frag = sel.getRangeAt(0).cloneContents();
    const imgs = frag.querySelectorAll('img');
    if (!imgs.length) return;
    imgs.forEach((img) => img.replaceWith(document.createTextNode(emojiCode(img))));
    e.clipboardData.setData('text/plain', frag.textContent);
    e.preventDefault();
  });

  // ---- 熱鍵轉送 ----
  if (window.top === window) return;   // 彈出視窗沒有上層播放器
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const map = [['hkScreenshot', 'screenshot'], ['hkGif', 'gif'], ['hkClip', 'clip'], ['hkTimestamp', 'timestamp'],['hkToggleFullpage', 'toggleFullpage'], ['hkToggleChat', 'toggleChat']];
    const hit = map.find(([k]) => YTE.hotkeyMatches(e, S[k]));
    if (!hit) return;
    const t = e.target;
    const typing = t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    if (typing && !/^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' && document.querySelector('yt-emoji-picker-renderer:not([hidden])')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    window.parent.postMessage({ __yte: 'hotkey', action: hit[1] }, location.origin);
  }, true);
})();

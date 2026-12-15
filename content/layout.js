// 網頁內滿版：播放器填滿視窗，聊天室固定在右側
YTE.layout = (() => {
  const root = document.documentElement;
  let active = false;
  let manualExitFor = null;     // 手動離開滿版的影片，同一部不再自動進入
  let chatHidden = null;        // null = 進入滿版時套用預設值
  let chatExpandTried = false;  // 每部影片只嘗試展開一次收合的聊天室
  let lastSig = '';
  let resizer = null;

  const S = () => YTE.settings;
  const chatFrame = () => document.querySelector('ytd-watch-flexy ytd-live-chat-frame#chat');

  function hasChat() {
    const c = chatFrame();
    if (!c || c.hasAttribute('hidden')) return false;
    return getComputedStyle(c).display !== 'none';
  }

  // 依視窗寬度 × 比例計算，再套用最小 / 最大寬度
  function chatWidthPx() {
    const s = S();
    let w = Math.round(window.innerWidth * (Number(s.chatWidthRatio) || 20) / 100);
    if (s.chatMaxWidth > 0) w = Math.min(w, s.chatMaxWidth);
    w = Math.max(w, Number(s.chatMinWidth) || 0);
    return Math.min(w, Math.round(window.innerWidth * 0.7));   // 視窗過窄時仍保留播放器空間
  }

  function fireResize() {
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => window.dispatchEvent(new Event('resize')), 300);
  }

  function ensureResizer() {
    if (resizer && document.body.contains(resizer)) return;
    resizer = document.createElement('div');
    resizer.id = 'yte-chat-resizer';
    resizer.title = '拖曳調整聊天室寬度';
    document.body.appendChild(resizer);
    resizer.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      // 覆蓋層避免 iframe 吃掉滑鼠事件
      const overlay = document.createElement('div');
      overlay.id = 'yte-drag-overlay';
      document.body.appendChild(overlay);
      resizer.classList.add('dragging');
      let raf = 0;
      let width = chatWidthPx();
      const move = (ev) => {
        const max = Math.min(S().chatMaxWidth > 0 ? S().chatMaxWidth : Infinity, window.innerWidth * 0.7);
        width = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, Number(S().chatMinWidth) || 200), max));
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          root.style.setProperty('--yte-chat-w', width + 'px');
          window.dispatchEvent(new Event('resize'));
        });
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        overlay.remove();
        resizer.classList.remove('dragging');
        // 換算成比例後記住（取到小數一位），各螢幕共用
        const ratio = Math.round(width / window.innerWidth * 1000) / 10;
        YTE.settings.chatWidthRatio = ratio;
        chrome.storage.local.set({ chatWidthRatio: ratio });
        lastSig = '';
        apply();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }

  function apply() {
    const fs = !!document.fullscreenElement;            // 原生全螢幕（F）時暫停滿版樣式
    const on = active && !fs && YTE.util.isWatchPage();
    const showChat = on && hasChat() && !chatHidden;
    const w = showChat ? chatWidthPx() : 0;
    const sig = [on, showChat, w].join('|');

    if (showChat && !chatExpandTried) {
      const c = chatFrame();
      if (c && c.hasAttribute('collapsed')) {
        const btn = c.querySelector('#show-hide-button button') || c.querySelector('#show-hide-button');
        if (btn) btn.click();
      }
      chatExpandTried = true;
    }
    if (sig === lastSig) return;
    lastSig = sig;

    if (on) { ensureResizer(); closeMastheadPopups(); }
    root.classList.toggle('yte-fp', on);
    root.classList.toggle('yte-fp-nochat', !showChat);
    root.style.setProperty('--yte-chat-w', w + 'px');
    if (on) window.scrollTo(0, 0);
    fireResize();
  }

  // 進入滿版前關閉頂端列開出來的通知 / 帳號選單，避免離開滿版後又冒出來。
  // 用「點選單外面」關閉（YouTube 的選單點外面就會關），不用 Esc 以免觸發滿版熱鍵。
  function closeMastheadPopups() {
    const open = [...document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown')]
      .some((d) => d.querySelector('ytd-multi-page-menu-renderer') && d.style.display !== 'none' && !d.hasAttribute('aria-hidden'));
    if (!open) return;
    const t = document.documentElement;
    for (const type of ['mousedown', 'mouseup', 'click']) {
      t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window }));
    }
  }

  function enter() {
    if (!YTE.util.isWatchPage()) return;
    if (chatHidden === null) chatHidden = !S().chatVisibleDefault;
    active = true;
    apply();
  }

  function exit(manual) {
    if (manual) manualExitFor = YTE.state.videoId;
    active = false;
    chatHidden = null;
    apply();
  }

  function toggle() {
    if (!S().enableLayout) return;
    if (active) exit(true);
    else { manualExitFor = null; enter(); }
  }

  function toggleChat() {
    if (!active || !S().enableLayout) return;
    chatHidden = !chatHidden;
    apply();
  }

  function whitelisted(info) {
    if (!S().whitelistEnabled) return true;
    const list = S().whitelist.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!list.length) return true;
    const ids = [info.channelId, info.handle, info.handle && info.handle.replace(/^@/, '')]
      .filter(Boolean).map((s) => s.toLowerCase());
    return list.some((x) => ids.includes(x) || ids.includes(x.replace(/^@/, '')));
  }

  function eligible() {
    const info = YTE.state.info;
    const vid = YTE.state.videoId;
    if (!info || info.videoId !== vid || manualExitFor === vid) return false;
    if (info.isUpcoming) return false;                    // 待機室不進入，開播後才進入
    if (info.isLive ? !S().autoOnLive : info.isLiveContent ? !S().autoOnArchive : !S().autoOnVideo) return false;
    if (!whitelisted(info)) return false;
    const v = YTE.util.getVideo();
    return !!v && v.readyState >= 2;
  }

  function tick() {
    if (!S().enableLayout || !YTE.util.isWatchPage()) {
      if (active) exit(false);
      return;
    }
    if (!active && S().autoFullpage && eligible()) enter();
    else apply();                                         // 聊天室可能稍後才出現
  }

  function onVideoChange() {
    chatExpandTried = false;
    if (active) exit(false);                              // 換影片後依新影片條件重新判斷
  }

  function onSettings() { lastSig = ''; apply(); }

  document.addEventListener('fullscreenchange', () => { lastSig = ''; apply(); });
  // 視窗移到其他螢幕 / 改變大小時重新計算聊天室寬度（寬度沒變時 apply 不會重複觸發）
  window.addEventListener('resize', () => { if (active) apply(); });

  return { tick, toggle, toggleChat, onVideoChange, onSettings, isActive: () => active };
})();

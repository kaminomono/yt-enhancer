// 聊天室表情面板強化 — 由油猴腳本「YouTube Chat Enhanced Emoji Picker」v2.1.0 改寫
//   1. 可調整面板高度：面板右上角「n 行」下拉選單（3～7 行，預設 4），與設定頁同步（chrome.storage）
//   2. 全愛心專屬分類：12 色愛心，插在「YouTube」表情分類前面；點一下輸入到聊天室輸入框（不失去焦點）
//   3. 自訂符號分類（擴充新增）：名稱與內容在設定頁自訂（單一符號、空白分隔），預設排在愛心分類後面，可調到前面
//      愛心、自訂符號兩個分類各自可關閉；兩者依設定順序一起插在 YouTube 表情分類前面
//   只監看輸入區的 emoji-open 屬性（面板開關時才處理），不監看聊天訊息
//   YouTube 分類判斷：MAIN world（main-world/chat-mark.js）以 categoryId 標記 → 標題完全等於 YouTube → 第 2 個分類 → 最上方
(async () => {
  let S = await YTE.loadSettings();

  // 捲動區 = 行數 × 32 + 17；面板 = 捲動區 + 120（上方搜尋框與分類列）
  const HEIGHT_MAP = {
    3: { picker: '233px', categories: '113px' },
    4: { picker: '265px', categories: '145px' },
    5: { picker: '297px', categories: '177px' },
    6: { picker: '329px', categories: '209px' },
    7: { picker: '361px', categories: '241px' }
  };
  const ALL_HEARTS = ['❤️', '🧡', '💛', '💚', '💙', '🩵', '💜', '🩷', '🖤', '🩶', '🤎', '🤍'];

  const rows = () => (HEIGHT_MAP[Number(S.emojiRows)] ? Number(S.emojiRows) : 4);
  const heightOn = () => !!S.enableEmojiPanel;
  const heartsOn = () => !!S.enableEmojiHearts;
  const customOn = () => !!S.enableEmojiCustom && customSymbols().length > 0;

  // 自訂符號：以空白分隔；同一段連在一起的多個符號也拆成單一字元（以字素為單位，emoji 組合不會被拆開）
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  function customSymbols() {
    const out = [];
    String(S.emojiCustomSymbols || '').split(/\s+/).filter(Boolean).forEach((tok) => {
      if (segmenter) for (const s of segmenter.segment(tok)) out.push(s.segment);
      else out.push(...Array.from(tok));
    });
    return out;
  }

  // ---------- 樣式 ----------
  const BASE_CSS = `
    /* 行數下拉選單 */
    .yte-row-selector {
      position: absolute; top: 8px; right: 12px; z-index: 100;
      background: var(--yt-spec-badge-chip-background, rgba(255,255,255,0.1));
      color: var(--yt-spec-text-primary, #fff);
      border: 1px solid var(--yt-spec-10-percent-layer, rgba(255,255,255,0.2));
      border-radius: 4px; padding: 4px 6px; font-size: 12px; cursor: pointer; outline: none;
      font-family: Roboto, sans-serif;
    }
    .yte-row-selector option { background: #282828; color: #fff; }
    /* 愛心分類 / 自訂符號分類 */
    #yte-heart-category, #yte-custom-category {
      padding-bottom: 8px; margin-bottom: 8px;
      border-bottom: 1px solid var(--yt-spec-10-percent-layer, rgba(255,255,255,0.1));
    }
    .yte-category-title {
      color: var(--yt-spec-text-secondary, #aaa); font-size: 14px; font-weight: 500;
      font-family: "YouTube Noto", Roboto, sans-serif; padding: 12px 16px 4px 16px;
    }
    .yte-heart-grid { display: flex; flex-wrap: wrap; padding: 0 12px; }
    .yte-heart-btn {
      background: none; border: none; font-size: 20px; width: 36px; height: 36px;
      display: inline-flex; justify-content: center; align-items: center;
      cursor: pointer; border-radius: 4px; transition: background-color .1s;
    }
    .yte-heart-btn:hover { background-color: var(--yt-spec-10-percent-layer, rgba(255,255,255,0.1)); }
    .yte-heart-btn:active { transform: scale(0.9); }
  `;

  function heightCss(r) {
    const h = HEIGHT_MAP[r];
    return `
      /* 突破外層限制 */
      yt-live-chat-message-input-renderer #action-panel,
      yt-live-chat-message-input-renderer #emoji-picker,
      #dialog.yt-live-chat-app {
        max-height: 80vh !important; height: auto !important; overflow: visible !important;
      }
      /* 面板與捲動區高度 */
      yt-emoji-picker-renderer {
        position: relative !important; height: ${h.picker} !important;
        max-height: 80vh !important; min-height: unset !important;
      }
      #categories.yt-emoji-picker-renderer,
      yt-emoji-picker-renderer #categories {
        height: ${h.categories} !important; max-height: ${h.categories} !important; min-height: unset !important;
      }
      /* 避免下拉選單擋住搜尋 */
      yt-emoji-picker-renderer #search-panel { padding-right: 75px !important; }
    `;
  }

  function applyStyle() {
    let el = document.getElementById('yte-emoji-panel-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'yte-emoji-panel-style';
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = BASE_CSS + (heightOn() ? heightCss(rows()) : '');
  }

  // ---------- 上層容器 max-height（面板開啟時解除，關閉時還原） ----------
  const unlockedParents = new Map();

  function unlockParentHeight(picker) {
    let parent = picker.parentElement;
    for (let depth = 0; parent && depth < 6; depth++, parent = parent.parentElement) {
      if (unlockedParents.has(parent) || getComputedStyle(parent).maxHeight !== 'none') {
        if (!unlockedParents.has(parent)) {
          unlockedParents.set(parent, {
            value: parent.style.getPropertyValue('max-height'),
            priority: parent.style.getPropertyPriority('max-height')
          });
        }
        parent.style.setProperty('max-height', '80vh', 'important');
      }
    }
  }

  function restoreParentHeight() {
    unlockedParents.forEach((orig, el) => {
      if (orig.value) el.style.setProperty('max-height', orig.value, orig.priority);
      else el.style.removeProperty('max-height');
    });
    unlockedParents.clear();
  }

  // ---------- 行數下拉選單 ----------
  function injectRowSelector(picker) {
    const root = picker.shadowRoot || picker;
    let sel = root.querySelector('.yte-row-selector');
    if (!heightOn()) { if (sel) sel.remove(); return; }
    if (sel) { sel.value = String(rows()); return; }

    sel = document.createElement('select');
    sel.className = 'yte-row-selector';
    sel.title = '調整顯示行數';
    for (let i = 3; i <= 7; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${i} 行`;
      sel.appendChild(opt);
    }
    sel.value = String(rows());
    sel.addEventListener('change', () => {
      S.emojiRows = Number(sel.value);
      chrome.storage.local.set({ emojiRows: S.emojiRows });   // 與設定頁同步
      applyStyle();
      unlockParentHeight(picker);
    });
    sel.addEventListener('mousedown', (e) => e.stopPropagation());
    root.appendChild(sel);
  }

  // ---------- 愛心分類 / 自訂符號分類 ----------
  function insertEmoji(char) {
    const input = document.querySelector('#input.yt-live-chat-text-input-field-renderer');
    if (!input) return;
    input.focus();
    document.execCommand('insertText', false, char);
  }

  function findYouTubeCategory(renderers) {
    document.dispatchEvent(new CustomEvent('yte:mark-emoji-cats'));   // MAIN world 同步標記
    const marked = renderers.find((r) => r.hasAttribute('data-yte-yt-cat'));
    if (marked) return marked;
    // 標題需完全等於 YouTube，避免誤判名稱含 YouTube 的會員表情分類
    for (const r of renderers) {
      const t = (r.shadowRoot || r).querySelector('#title');
      if (t && t.textContent.trim().toUpperCase() === 'YOUTUBE') return r;
    }
    return renderers.length > 1 ? renderers[1] : null;
  }

  // 建立分類區塊；內容（名稱＋符號）沒變時沿用既有元素，變了就重建
  function buildCategory(id, name, symbols, existing) {
    const sig = name + '\u0000' + symbols.join('\u0001');
    if (existing && existing.dataset.sig === sig) return existing;
    const cat = document.createElement('div');
    cat.id = id;
    cat.dataset.sig = sig;
    const title = document.createElement('div');
    title.className = 'yte-category-title';
    title.textContent = name;
    cat.appendChild(title);
    const grid = document.createElement('div');
    grid.className = 'yte-heart-grid';
    symbols.forEach((sym) => {
      const btn = document.createElement('button');
      btn.className = 'yte-heart-btn';
      btn.textContent = sym;
      btn.title = '輸入 ' + sym;
      btn.addEventListener('mousedown', (e) => e.preventDefault());   // 不讓輸入框失去焦點
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); insertEmoji(sym); });
      grid.appendChild(btn);
    });
    cat.appendChild(grid);
    if (existing) existing.replaceWith(cat);
    return cat;
  }

  function injectExtraCategories(picker) {
    const root = picker.shadowRoot || picker;
    const categories = root.querySelector('#categories');
    if (!categories) return;

    let heartCat = root.querySelector('#yte-heart-category');
    let customCat = root.querySelector('#yte-custom-category');
    if (!heartsOn() && heartCat) { heartCat.remove(); heartCat = null; }
    if (!customOn() && customCat) { customCat.remove(); customCat = null; }
    if (!heartsOn() && !customOn()) return;

    const renderers = [...categories.querySelectorAll('yt-emoji-picker-category-renderer')];
    if (!renderers.length) return;   // 分類尚未渲染時先不插入（避免反覆 prepend）
    const target = findYouTubeCategory(renderers);

    if (heartsOn()) heartCat = buildCategory('yte-heart-category', '愛心 (Hearts)', ALL_HEARTS, heartCat);
    if (customOn()) customCat = buildCategory('yte-custom-category', String(S.emojiCustomName || '自訂符號'), customSymbols(), customCat);

    // 依設定排列：預設 愛心 → 自訂符號；emojiCustomPos = before 時 自訂符號 → 愛心
    const order = (S.emojiCustomPos === 'before' ? [customCat, heartCat] : [heartCat, customCat])
      .filter((el) => el && (el === heartCat ? heartsOn() : customOn()));

    // 已經依序排好就不再搬動（搬動會觸發 mutation 而形成循環）
    //   有插入點：order 緊接在 target 前面；沒有插入點：order 在最上方
    let ok;
    if (target) {
      let node = target.previousSibling;
      ok = true;
      for (let i = order.length - 1; i >= 0; i--) {
        if (node !== order[i]) { ok = false; break; }
        node = node.previousSibling;
      }
    } else {
      ok = order.every((el, i) => categories.children[i] === el);
    }
    if (ok) return;

    if (target) order.forEach((el) => categories.insertBefore(el, target));
    else for (let i = order.length - 1; i >= 0; i--) categories.prepend(order[i]);
  }

  // ---------- 監看面板開關 ----------
  let inputRenderer = null;
  let inputObserver = null;
  let categoriesObserver = null;
  let categoriesTarget = null;
  let pendingTimer = null;

  function getOpenPicker() {
    const picker = document.querySelector('yt-emoji-picker-renderer');
    return picker && picker.getClientRects().length > 0 ? picker : null;   // 關閉時仍在 DOM 但沒有版面
  }

  function scheduleEnhance(delay = 100) {
    if (pendingTimer) return;
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      const picker = getOpenPicker();
      if (!picker) return;
      if (heightOn()) unlockParentHeight(picker);
      injectRowSelector(picker);
      injectExtraCategories(picker);
      watchCategories(picker);
    }, delay);
  }

  // 分類清單重新渲染時（延遲載入等）補回愛心分類；只看直接子節點
  function watchCategories(picker) {
    const categories = (picker.shadowRoot || picker).querySelector('#categories');
    if (!categories || categories === categoriesTarget) return;
    if (categoriesObserver) categoriesObserver.disconnect();
    categoriesTarget = categories;
    categoriesObserver = new MutationObserver(() => scheduleEnhance());
    categoriesObserver.observe(categories, { childList: true });
  }

  function onEmojiToggle() {
    if (inputRenderer.hasAttribute('emoji-open')) {
      scheduleEnhance();
      setTimeout(() => scheduleEnhance(), 600);   // 分類較晚渲染時再補一次
    } else {
      restoreParentHeight();
    }
  }

  function attachInputRenderer() {
    const renderer = document.querySelector('yt-live-chat-message-input-renderer');
    if (!renderer || renderer === inputRenderer) return;
    if (inputObserver) inputObserver.disconnect();
    inputRenderer = renderer;
    inputObserver = new MutationObserver(onEmojiToggle);
    inputObserver.observe(renderer, { attributes: true, attributeFilter: ['emoji-open'] });
    if (renderer.hasAttribute('emoji-open')) onEmojiToggle();
  }

  // 設定變更（設定頁或其他聊天室視窗改了行數）時即時套用
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    S = await YTE.loadSettings();
    applyStyle();
    const picker = getOpenPicker();
    if (picker) {
      if (heightOn()) unlockParentHeight(picker); else restoreParentHeight();
      injectRowSelector(picker);
      injectExtraCategories(picker);
    }
  });

  applyStyle();
  // 輸入區可能比腳本晚出現，或在聊天室模式切換時被替換：每 2 秒檢查一次
  attachInputRenderer();
  setInterval(() => {
    if (!inputRenderer || !inputRenderer.isConnected) attachInputRenderer();
  }, 2000);
})();

// 聊天室輔助（MAIN world，/live_chat、/live_chat_replay）
//   ISOLATED world 讀不到 Polymer 元件的 data，收到 yte:mark-emoji-cats 時
//   幫 YouTube 表情分類（categoryId = YouTube 官方頻道 ID）加上 data-yte-yt-cat 屬性
//   dispatchEvent 是同步的，chat/emoji-panel.js 發出事件後即可讀到屬性
(() => {
  if (window.__yteChatMark) return;
  window.__yteChatMark = true;
  const YOUTUBE_CATEGORY_ID = 'UCkszU2WH9gy1mb0dV-11UJg';

  document.addEventListener('yte:mark-emoji-cats', () => {
    for (const r of document.querySelectorAll('yt-emoji-picker-category-renderer')) {
      let id = null;
      try {
        const data = r.data || (r.__data && r.__data.data);
        id = data && data.categoryId;
      } catch (e) { /* ignore */ }
      if (id === YOUTUBE_CATEGORY_ID) r.setAttribute('data-yte-yt-cat', '');
      else r.removeAttribute('data-yte-yt-cat');
    }
  });
})();

// 社群圖片點擊開原圖（s0）— 由油猴腳本「Youtube 社群圖片點擊開原圖（s0）」v1.22.0 改寫
//   點擊社群貼文圖片時另開分頁顯示原始解析度：網址第一個 = 之後全部換成 =s0（沒有參數時直接加上 =s0）
//   適用：貼文頁 /post/…、頻道貼文清單 /@頻道/posts、/channel/UC…/posts（及舊式 community）
//   清單頁點圖片會直接開原圖，不進入貼文；圖片尚未載入時維持 YouTube 原本行為；只處理左鍵
//   以事件委派處理（點擊當下才判斷頁面與圖片），換頁、上一頁／下一頁都不需要重新整理
YTE.communityS0 = (() => {
  const PAGE_RE = /^\/(?:post\/[^/]+|(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/(?:posts|community))\/?$/;

  const enabled = () => !!(YTE.settings && YTE.settings.enableCommunityS0);
  const isTargetPage = () => PAGE_RE.test(location.pathname);

  function toOriginalUrl(src) {
    const eq = src.indexOf('=');
    return (eq !== -1 ? src.substring(0, eq) : src) + '=s0';
  }

  // 游標樣式（layout.css：html[data-yte-s0] ytd-backstage-image-renderer #image-container）
  function update() {
    document.documentElement.toggleAttribute('data-yte-s0', enabled() && isTargetPage());
  }

  document.addEventListener('yt-navigate-finish', update);

  window.addEventListener('click', (e) => {
    if (e.button !== 0 || !enabled() || !isTargetPage()) return;
    const renderer = e.target.closest && e.target.closest('ytd-backstage-image-renderer');
    if (!renderer) return;
    const img = renderer.querySelector('#image-container img') || renderer.querySelector('img');
    const src = img && (img.currentSrc || img.getAttribute('src'));
    if (!src) return;   // 圖片尚未載入
    e.preventDefault();
    e.stopImmediatePropagation();
    window.open(toOriginalUrl(src), '_blank', 'noopener');
  }, true);

  return { update };
})();

// 將 MAIN world 需要的設定同步到 localStorage（MAIN world 無法使用 chrome.storage）
// DVR 修補在 document_start 同步讀取，設定變更於下次載入頁面生效
(() => {
  const write = (s) => {
    const cfg = {
      dvr: !!s.enableDvr, quality: s.enableQuality ? s.quality : null, premium: !!s.qualityPremium,
      membersTab: !!s.enableMembersTab,
      communityDl: !!s.enableCommunityDl, communityDlMain: !!s.communityDlMain, communityDlSingle: !!s.communityDlSingle,
      redirectShorts: !!s.redirectShorts, redirectLive: !!s.redirectLive
    };
    const json = JSON.stringify(cfg);
    try { localStorage.setItem('yte:cfg', json); } catch (e) { /* ignore */ }
    document.dispatchEvent(new CustomEvent('yte:cfg', { detail: json }));
  };
  YTE.loadSettings().then(write);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') YTE.loadSettings().then(write);
  });
})();

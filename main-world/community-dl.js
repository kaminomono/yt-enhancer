// 社群貼文下載器 — 由油猴腳本「Youtube 社群貼文下載器（完整版）」v1.2.1 改寫
//   MAIN world（需要讀 ytd-browse / 貼文元件的 data 取得頻道名稱、貼文 ID、多圖原圖網址），document_idle，只在最上層頁面
//   下載社群貼文（文字＋圖片），輸出 ZIP：每篇貼文資料夾＋可離線閱讀的 HTML 閱讀器（輸出內容與檔名和油猴版相同）
//   適用：頻道 /posts、/community、/membership 清單（整批）與 /post/ID 單篇
//   與油猴版的差異：
//     - JSZip 由擴充內建（lib/jszip.js，掛在 window.__yteJSZip，不暴露 window.JSZip）
//     - 開關由設定頁控制（localStorage `yte:cfg`：communityDl / communityDlMain / communityDlSingle，收到 yte:cfg 事件即時套用）
//     - 換頁偵測改用 yt-navigate-finish / popstate（不再改寫 history.pushState / replaceState）
//     - 新載入貼文的監看只在社群頁啟用（不再整頁常駐監看）
//     - 按鈕 id / class 改為 yte- 前綴
//     - 閱讀器 HTML 新增「全部 / 👑 會員 / 非會員」篩選（側欄與貼文一起隱藏，可與搜尋同時使用）
(function () {
    'use strict';
    if (window.__yteCommunityDl) return;
    window.__yteCommunityDl = true;

    const JSZip = window.__yteJSZip;

    // ---- 設定（由 content/cfg-mirror.js 同步） ----
    const cfg = { on: true, main: true, single: true };
    function readCfg(obj) {
        if (!obj) return;
        if ('communityDl' in obj) cfg.on = obj.communityDl !== false;
        if ('communityDlMain' in obj) cfg.main = obj.communityDlMain !== false;
        if ('communityDlSingle' in obj) cfg.single = obj.communityDlSingle !== false;
    }
    try { readCfg(JSON.parse(localStorage.getItem('yte:cfg') || 'null')); } catch (e) { /* ignore */ }


    const delay = ms => new Promise(res => setTimeout(res, ms));
    const LIST_PATTERN = /youtube\.com\/(?:@[^/?#]+|channel\/[^/?#]+)\/(posts|membership|community)/;
    const SINGLE_POST_PATTERN = /youtube\.com\/post\/[^/?#]+/;

    function isListPage() {
        return LIST_PATTERN.test(location.href);
    }
    function isSinglePostPage() {
        return SINGLE_POST_PATTERN.test(location.href);
    }
    function isTargetPage() {
        return isListPage() || isSinglePostPage();
    }

    function getOriginalUrl(rawUrl) {
        if (!rawUrl) return rawUrl;
        let url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
        // 從第一個 = 之後全部換成 =s0（去掉尺寸、裁切、-rw 等參數，取得原圖原格式）
        const idx = url.indexOf('=');
        return (idx === -1 ? url : url.slice(0, idx)) + '=s0';
    }

    function getRealHref(anchor) {
        if (!anchor) return null;
        let href = anchor.getAttribute('href') || anchor.href || '';
        if (!href) return null;
        const match = href.match(/[?&]q=([^&]+)/);
        if (match && match[1]) {
            try { return decodeURIComponent(match[1]); } catch (e) {}
        }
        return href;
    }

    // 頻道顯示名稱：依可靠度由高到低嘗試，避免抓到貼文作者列（合作貼文會顯示多個頻道名）
    function getChannelDisplayName(post) {
        const clean = t => (t || '').replace(/\s+/g, ' ').trim();
        const candidates = [];

        // 單篇貼文頁沒有頻道標頭，改用該貼文的作者名稱
        if (isSinglePostPage() && post) {
            candidates.push(() => post.querySelector('#author-text')?.textContent);
        }
        // 1. 頁面資料：頻道 metadata
        candidates.push(() => document.querySelector('ytd-browse')?.data?.metadata?.channelMetadataRenderer?.title);
        // 2. 新版頻道標頭 h1 / 舊版標頭
        candidates.push(() => document.querySelector('#page-header h1, yt-page-header-renderer h1')?.textContent);
        candidates.push(() => document.querySelector('#channel-header ytd-channel-name yt-formatted-string, ytd-c4-tabbed-header-renderer #channel-name #text')?.textContent);
        // 3. 分頁標題：「(3) 頻道名稱 - YouTube」
        candidates.push(() => document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/i, ''));

        for (const get of candidates) {
            try {
                const v = clean(get());
                if (v && v.toLowerCase() !== 'youtube') return v;
            } catch (e) {}
        }
        const handle = window.location.pathname.split('/').find(x => x.startsWith('@'));
        return handle || 'youtube_channel';
    }

    function getChannelName(post) {
        return getChannelDisplayName(post).replace(/[\\/:*?"<>|]/g, '_');
    }

    function escapeHtmlText(t) {
        return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function setStatus(btn, text) {
        if (btn) btn.textContent = text;
        console.log('[YT-DL]', text);
    }

    function isMembersOnlyPost(post) {
        // 轉貼時只看轉貼本身，不看內嵌的原貼文
        const own = el => !isInsideOriginalPost(post, el);
        if (Array.from(post.querySelectorAll('ytd-sponsors-only-badge-renderer')).some(own)) {
            return true;
        }
        const badgeElem = Array.from(post.querySelectorAll('ytd-badge-supported-renderer')).find(own);
        if (badgeElem) {
            const text = badgeElem.textContent.toLowerCase();
            if (text.includes('會員') || text.includes('会员') || text.includes('メンバー') || text.includes('sponsor') || text.includes('member')) {
                return true;
            }
        }
        return false;
    }

    // 貼文單位：一般貼文 = ytd-backstage-post-renderer；轉貼 = ytd-shared-post-renderer（內含 #original-post 原貼文）
    const POST_UNIT_SELECTOR = 'ytd-shared-post-renderer, ytd-backstage-post-renderer';

    function isSharedPost(post) {
        return post?.tagName?.toLowerCase() === 'ytd-shared-post-renderer';
    }

    function isInsideOriginalPost(post, el) {
        const op = el.closest('#original-post');
        return !!op && post.contains(op);
    }

    // 取得目前頁面上的貼文：轉貼視為一篇（內嵌的原貼文不另外計算），並排除隱藏頁面中的貼文
    function getPostUnits() {
        return Array.from(document.querySelectorAll(POST_UNIT_SELECTOR)).filter(el =>
            !el.parentElement?.closest('ytd-shared-post-renderer') &&
            !el.closest('ytd-browse[hidden]')
        );
    }

    function getPostIdOf(post) {
        if (post?.data?.postId) return post.data.postId;
        const a = post?.querySelector(isSharedPost(post) ? '#repost-published-time-text a' : '#published-time-text a');
        const path = a?.getAttribute('href')?.split('?')[0] || '';
        return path ? path.split('/').filter(Boolean).pop() : '';
    }

    // 單篇貼文頁：優先取 ID 與網址相符的貼文，找不到時取第一個可見的貼文
    function findSinglePagePost() {
        const units = getPostUnits();
        const urlId = (location.pathname.match(/\/post\/([^/?#]+)/) || [])[1] || '';
        return units.find(p => urlId && getPostIdOf(p) === urlId)
            || units.find(p => p.offsetParent !== null)
            || units[0] || null;
    }

    // 取得目前頁面的「載入更多」元素；從首頁等頁面切換過來時，隱藏的舊頁面也會留有一個，需排除
    function getVisibleContinuation() {
        return Array.from(document.querySelectorAll('ytd-continuation-item-renderer'))
            .find(el => !el.closest('ytd-browse[hidden]') && el.offsetParent !== null) || null;
    }

    async function scrollToLoadAllPosts(btn, maxScrolls = 200) {
        let lastCount = 0;
        let sameCountTimes = 0;

        for (let i = 0; i < maxScrolls; i++) {
            const posts = getPostUnits();
            const loader = getVisibleContinuation();

            if (loader) {
                loader.scrollIntoView({ behavior: 'smooth', block: 'end' });
            } else if (posts.length > 0) {
                posts[posts.length - 1].scrollIntoView({ behavior: 'smooth', block: 'end' });
            } else {
                window.scrollTo(0, document.documentElement.scrollHeight);
            }

            await delay(4000);

            const currentCount = getPostUnits().length;
            setStatus(btn, `⏳ 往下滾動載入中… 已找到 ${currentCount} 篇`);

            if (currentCount === lastCount) {
                sameCountTimes++;
                if (sameCountTimes >= 5) break;
            } else {
                sameCountTimes = 0;
                lastCount = currentCount;
            }
        }

        window.scrollTo(0, 0);
        await delay(3000);
        addSinglePostButtons();
    }

    // 從影片附件卡片(縮圖+標題+頻道)中取得影片網址與標題
    function extractVideoAttachmentInfo(post) {
        const results = [];
        // 涵蓋各種可能的影片卡片容器與連結結構
        const candidateAnchors = post.querySelectorAll(
            'ytd-backstage-attachment-renderer a, ' +
            '#content-attachment a, ' +
            'ytd-video-renderer a, ' +
            'ytd-compact-video-renderer a, ' +
            'ytm-shorts-lockup-view-model a'
        );
        const seenUrls = new Set();
        candidateAnchors.forEach(a => {
            const real = getRealHref(a);
            if (!real) return;
            if (!(real.includes('watch?v=') || real.includes('youtu.be/'))) return;
            // 正規化，只取到 v= 參數避免同一影片有多個追蹤參數版本被視為不同連結
            const vidMatch = real.match(/(?:watch\?v=|youtu\.be\/)([\w-]+)/);
            const normalized = vidMatch ? `https://www.youtube.com/watch?v=${vidMatch[1]}` : real;
            if (seenUrls.has(normalized)) return;
            seenUrls.add(normalized);

            // 嘗試抓影片標題
            const titleElem = a.closest('ytd-backstage-attachment-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytm-shorts-lockup-view-model')
                ?.querySelector('#video-title, .yt-lockup-metadata-view-model-wiz__title, [id*="title"]');
            const title = titleElem?.textContent?.trim() || '';

            results.push({ url: normalized, title });
        });
        return results;
    }

    // 取得單張圖片網址：優先讀頁面資料（不受延遲載入影響），讀不到時才水平捲動讓圖片載入
    async function getImageRendererUrl(renderer) {
        const thumbs = renderer.data?.image?.thumbnails;
        if (Array.isArray(thumbs) && thumbs.length && thumbs[thumbs.length - 1].url) {
            return getOriginalUrl(thumbs[thumbs.length - 1].url);
        }
        // 多圖貼文是水平輪播，需要 inline 捲動才會觸發延遲載入
        renderer.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        await delay(700);
        const src = renderer.querySelector('img')?.getAttribute('src');
        return src ? getOriginalUrl(src) : null;
    }

    // 抽出單一貼文的資料擷取邏輯，供「全部下載」與「單篇下載」共用
    async function extractPostData(post) {
        // 轉貼：另外處理（轉貼本身的 ID／附加文字 + 內嵌原貼文）
        if (isSharedPost(post)) return extractSharedPostData(post);

        post.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await delay(300);

        const postId = getPostIdOf(post);
        const postHref = postId ? `https://www.youtube.com/post/${postId}` : '';

        const membersOnly = isMembersOnlyPost(post);

        const contentElem = post.querySelector('#content-text');
        const videoLinks = [];
        let text = contentElem?.innerText.trim() || '';

        if (contentElem) {
            // 只讀取連結，不修改 YouTube 頁面上的元素；被截斷（...）的網址在文字中換成完整網址
            contentElem.querySelectorAll('a').forEach(a => {
                const real = getRealHref(a);
                if (!real) return;
                if (real.includes('watch?v=') || real.includes('youtu.be/')) {
                    videoLinks.push(real);
                }
                const shown = a.innerText.trim();
                if (shown.includes('...') && real.startsWith('http')) {
                    text = text.replace(shown, real);
                }
            });
        }

        // 額外抓取「內嵌影片卡片」(縮圖+標題形式，非純文字連結)的網址
        const videoAttachments = extractVideoAttachmentInfo(post);
        videoAttachments.forEach(v => {
            if (!videoLinks.includes(v.url)) videoLinks.push(v.url);
            // 若原文字中還沒有這個連結，就附加到文字最後方，方便直接在 txt/HTML 中看到
            if (!text.includes(v.url)) {
                const label = v.title ? `🎬 ${v.title}\n${v.url}` : `🎬 影片連結：${v.url}`;
                text = text ? `${text}\n\n${label}` : label;
            }
        });

        const imageRenderers = post.querySelectorAll('ytd-backstage-image-renderer');
        const imgUrls = [];
        for (let i = 0; i < imageRenderers.length; i++) {
            const url = await getImageRendererUrl(imageRenderers[i]);
            if (url) imgUrls.push(url);
        }

        return { postId, postHref, text, videoLinks, imgUrls, membersOnly, sharedFrom: null };
    }

    // 轉貼：存轉貼本身的 ID、附加文字，原貼文的文字／圖片／連結當作附屬內容
    async function extractSharedPostData(shared) {
        shared.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await delay(300);

        const postId = getPostIdOf(shared);
        const postHref = postId ? `https://www.youtube.com/post/${postId}` : '';
        const repostText = shared.querySelector('#repost-content-text')?.innerText.trim() || '';
        const original = shared.querySelector('#original-post ytd-backstage-post-renderer');
        const orig = original ? await extractPostData(original) : null;
        const origAuthor = original?.querySelector('#author-text')?.textContent.replace(/\s+/g, ' ').trim() || '';

        const parts = [];
        if (repostText) parts.push(repostText);
        if (orig) {
            const header = `🔁 轉貼自 ${origAuthor || '（未知頻道）'}${orig.postHref ? `：${orig.postHref}` : ''}`;
            parts.push(orig.text ? `${header}\n${orig.text}` : header);
        }

        return {
            postId,
            postHref,
            text: parts.join('\n\n'),
            videoLinks: orig ? orig.videoLinks : [],
            imgUrls: orig ? orig.imgUrls : [],
            membersOnly: isMembersOnlyPost(shared),
            sharedFrom: orig ? { author: origAuthor, postId: orig.postId, postHref: orig.postHref, membersOnly: orig.membersOnly } : null
        };
    }

    async function collectPosts(btn) {
        const rawPosts = getPostUnits();
        const seenKeys = new Set();
        const tempResults = [];

        // DOM 掃描順序：YouTube 預設「新到舊」，索引 0 = 最新，最後 = 最舊
        for (let p = 0; p < rawPosts.length; p++) {
            const post = rawPosts[p];
            setStatus(btn, `📋 處理貼文及圖片 ${p + 1} / ${rawPosts.length}`);

            const data = await extractPostData(post);

            // 以貼文 ID 去重；沒有 ID 時才退回「文字＋圖片網址」比對
            const uniqueKey = data.postId
                ? `id:${data.postId}`
                : `${data.text.replace(/\s+/g, '')}||${data.imgUrls.slice().sort().join(',')}`;
            if (seenKeys.has(uniqueKey)) continue;
            seenKeys.add(uniqueKey);

            tempResults.push(data);
        }

        // 統一編號：post001 = 最舊，數字越大越新（DOM 越前面越新）
        const total = tempResults.length;
        tempResults.forEach((item, idx) => {
            const num = total - idx; // idx=0(最新/DOM最前) -> 最大編號；idx=total-1(最舊) -> 1
            item.cleanDate = `post${String(num).padStart(3, '0')}`;
        });

        const result = tempResults.map(({ cleanDate, postId, postHref, text, videoLinks, imgUrls, membersOnly, sharedFrom }) =>
            ({ cleanDate, postId, postHref, text, videoLinks, imgUrls, membersOnly, sharedFrom })
        );

        result.sort((a, b) => a.cleanDate.localeCompare(b.cleanDate, undefined, { numeric: true }));
        return result;
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    async function fetchImageBlob(url, tries = 2) {
        for (let t = 0; t < tries; t++) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 60000);
            try {
                const res = await fetch(url, { signal: ctrl.signal });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return await res.blob();
            } catch (e) {
                if (t === tries - 1) throw e;
                await delay(800);
            } finally {
                clearTimeout(timer);
            }
        }
    }

    const IMG_EXT_BY_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
    // 依實際圖片格式決定副檔名（ZIP 內檔名與 HTML 相對路徑共用）
    function imageFileName(folderName, index, blob) {
        const ext = IMG_EXT_BY_TYPE[(blob?.type || '').split(';')[0].trim().toLowerCase()] || 'jpg';
        return `${folderName}-${String(index + 1).padStart(2, '0')}.${ext}`;
    }

    function folderNameOf(p) {
        return p.membersOnly ? `${p.cleanDate}[會員]` : p.cleanDate;
    }

    // 圖片總量超過此值時，HTML 改用相對路徑引用圖片（避免記憶體爆掉）
    const EMBED_LIMIT_BYTES = 200 * 1024 * 1024;
    const STREAM_ZIP_BYTES = 300 * 1024 * 1024;

    async function buildZipAndHtml(posts, statusFn, channelName, options = {}) {
        const isSingle = !!options.isSingle;
        const zip = new JSZip();
        const totalImgs = posts.reduce((s, p) => s + p.imgUrls.length, 0);
        let imgDone = 0;
        let totalBytes = 0;

        const postData = [];
        for (let p = 0; p < posts.length; p++) {
            const post = posts[p];
            const imgBlobs = [];

            for (let i = 0; i < post.imgUrls.length; i++) {
                imgDone++;
                statusFn(`🖼 下載圖片檔 ${imgDone} / ${totalImgs}（貼文 ${p + 1}/${posts.length}）`);
                try {
                    const blob = await fetchImageBlob(post.imgUrls[i]);
                    totalBytes += blob.size;
                    imgBlobs.push(blob);
                } catch (e) {
                    console.warn('[YT-DL] 圖片失敗:', post.imgUrls[i], e);
                    imgBlobs.push(null);
                }
            }
            postData.push({ ...post, imgBlobs });
        }

        statusFn('📦 打包 ZIP…');
        for (const post of postData) {
            const folderName = folderNameOf(post);
            const folder = zip.folder(folderName);
            folder.file(`${folderName}.txt`, post.text);
            folder.file(`${folderName}.meta.json`, JSON.stringify({
                postId: post.postId || '',
                postHref: post.postHref || '',
                membersOnly: !!post.membersOnly,
                videoLinks: post.videoLinks || [],
                channelName: options.displayName || channelName,
                ...(post.sharedFrom ? { sharedFrom: post.sharedFrom } : {})
            }, null, 2));
            for (let i = 0; i < post.imgBlobs.length; i++) {
                if (!post.imgBlobs[i]) continue;
                folder.file(imageFileName(folderName, i, post.imgBlobs[i]), post.imgBlobs[i]);
            }
        }

        const useRelativeImages = totalBytes > EMBED_LIMIT_BYTES;
        console.log(`[YT-DL] 圖片總量 ${(totalBytes / 1048576).toFixed(1)} MB，HTML 圖片模式：${useRelativeImages ? '相對路徑' : 'base64 內嵌'}`);
        statusFn(useRelativeImages ? '📄 生成 HTML 閱讀器（圖片量大，改用相對路徑）…' : '📄 生成 HTML 閱讀器…');
        const htmlBlob = await buildReaderHtml(channelName, postData, {
            displayName: options.displayName || channelName,
            useRelativeImages,
            onProgress: (i, n) => statusFn(`📄 生成 HTML 閱讀器 ${i} / ${n}`)
        });
        zip.file(`${channelName}_閱讀器.html`, htmlBlob);

        statusFn('🗜 產生 ZIP… 0%');
        let lastPct = -1;
        const blob = await zip.generateAsync(
            { type: 'blob', streamFiles: totalBytes > STREAM_ZIP_BYTES },
            meta => {
                const pct = Math.floor(meta.percent);
                if (pct !== lastPct) { lastPct = pct; statusFn(`🗜 產生 ZIP… ${pct}%`); }
            }
        );

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;

        const first = postData[0];
        const singleLabel = first ? `${first.cleanDate}${first.membersOnly ? '[會員]' : ''}` : 'post';
        const fileLabel = isSingle
            ? `${channelName}_${singleLabel}`
            : `${channelName}_youtube_community_${new Date().toISOString().split('T')[0]}`;

        a.download = `${fileLabel}.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 60000);
    }

    async function buildReaderHtml(channelName, posts, opts = {}) {
        const displayName = escapeHtmlText(opts.displayName || channelName);
        const sidebarItems = posts.map((p, i) => {
            // 先截斷再跳脫，避免把 &lt; 之類的跳脫字元切成一半
            const preview = escapeHtmlText((p.text || '（無文字）').slice(0, 28));
            const memberBadge = p.membersOnly ? '<span class="sidebar-member-badge">👑</span>' : '';
            return `<a href="#post-${i}" class="sidebar-item" data-index="${i}">
  <span class="date">${memberBadge}${p.cleanDate}</span>
  <span class="preview">${preview}…</span>
</a>`;
        }).join('\n');

        const articleBlobs = [];
        for (let i = 0; i < posts.length; i++) {
            const p = posts[i];
            const folderName = folderNameOf(p);
            const imgTagList = [];
            for (let j = 0; j < p.imgBlobs.length; j++) {
                const imgBlob = p.imgBlobs[j];
                if (!imgBlob) continue;
                const src = opts.useRelativeImages
                    ? `./${encodeURIComponent(folderName)}/${encodeURIComponent(imageFileName(folderName, j, imgBlob))}`
                    : await blobToDataUrl(imgBlob);
                imgTagList.push(`<img src="${src}" alt="圖片${j + 1}" loading="lazy" onclick="openLightbox(this.src)">`);
            }
            const imgTags = imgTagList.join('\n');

            let textHtml = (p.text || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\n/g, '<br>');
            // 網址遇到全形標點（。、，！「」等）或刪節號就結束，不把後面的文字包進連結
            textHtml = textHtml.replace(/(https?:\/\/[^\s<>"\u2026\u3000-\u303f\uff01-\uff60]+)/g, '<a href="$1" target="_blank">$1</a>');

            const memberBadge = p.membersOnly
                ? `<span class="member-badge">👑 會員專屬</span>`
                : '';
            const postLink = p.postHref
                ? `<a class="post-link" href="${p.postHref}" target="_blank">↗ 原始貼文</a>`
                : '';

            const articleHtml = `<article id="post-${i}" class="post-card ${p.membersOnly ? 'members-only' : ''}">
  <div class="post-header">
    <span class="post-date">${p.cleanDate}</span>
    ${memberBadge}
    ${postLink}
  </div>
  <div class="post-text">${textHtml || '<span class="muted">（無文字）</span>'}</div>
  ${imgTags ? `<div class="post-images">${imgTags}</div>` : ''}
</article>
`;
            articleBlobs.push(new Blob([articleHtml], { type: 'text/html' }));
            if (opts.onProgress) opts.onProgress(i + 1, posts.length);
            await delay(0);
        }

        const htmlShell = `<!DOCTYPE html>
<html lang="zh-TW">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${displayName} 社群貼文</title>
<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root { --sidebar-width: 260px; --radius: 8px; --transition: 0.2s ease; }
[data-theme="dark"] {
  --bg: #0f0f0f; --surface: #1a1a1a; --surface2: #242424; --border: #333;
  --text: #e8e8e8; --text-muted: #999; --accent: #ff4444; --link: #4aa3ff;
  --sidebar-active-bg: #2a0000; --sidebar-active-border: #ff4444;
  --member-bg: #1a1500; --member-border: #a07800;
}
[data-theme="light"] {
  --bg: #f5f5f5; --surface: #ffffff; --surface2: #f0f0f0; --border: #ddd;
  --text: #1a1a1a; --text-muted: #666; --accent: #cc0000; --link: #0066cc;
  --sidebar-active-bg: #fff0f0; --sidebar-active-border: #cc0000;
  --member-bg: #fffbe6; --member-border: #c8a000;
}
body { font-family: 'Segoe UI', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif; background: var(--bg); color: var(--text); display: flex; height: 100vh; overflow: hidden; transition: background var(--transition), color var(--transition); }

#sidebar { width: var(--sidebar-width); min-width: var(--sidebar-width); background: var(--surface); border-right: 1px solid var(--border); display: flex; flex-direction: column; overflow: hidden; }
#sidebar-header { padding: 16px; border-bottom: 1px solid var(--border); flex-shrink: 0; position: relative; }
#sidebar-header strong { color: var(--text); font-size: 15px; display: block; margin-bottom: 4px; }
#sidebar-header .meta { font-size: 12px; color: var(--text-muted); }
.action-buttons { position: absolute; top: 14px; right: 14px; display: flex; gap: 6px; }
.action-btn { background: var(--surface2); border: 1px solid var(--border); border-radius: 6px; padding: 4px 8px; cursor: pointer; font-size: 12px; color: var(--text); transition: background var(--transition), border-color var(--transition); }
.action-btn:hover { border-color: var(--accent); }
#sidebar-search { padding: 8px 12px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
#sidebar-search input { width: 100%; background: var(--surface2); border: 1px solid var(--border); border-radius: var(--radius); padding: 6px 10px; color: var(--text); font-size: 13px; outline: none; }
#sidebar-search input:focus { border-color: var(--accent); }
#sidebar-filter { display: flex; gap: 6px; padding: 0 12px 8px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
.filter-btn { flex: 1; background: var(--surface2); border: 1px solid var(--border); border-radius: 6px; padding: 4px 0; cursor: pointer; font-size: 12px; color: var(--text-muted); transition: border-color var(--transition), color var(--transition); }
.filter-btn:hover { border-color: var(--accent); }
.filter-btn.active { border-color: var(--accent); color: var(--accent); font-weight: bold; }
#sidebar-list { overflow-y: auto; flex: 1; }
.sidebar-item { display: block; padding: 10px 16px; border-bottom: 1px solid var(--border); text-decoration: none; color: inherit; transition: background var(--transition); cursor: pointer; border-left: 3px solid transparent; }
.sidebar-item:hover { background: var(--surface2); }
.sidebar-item.active { background: var(--sidebar-active-bg); border-left-color: var(--sidebar-active-border); }
.sidebar-item .date { font-size: 12px; color: var(--accent); display: block; font-weight: bold; }
.sidebar-item .preview { font-size: 12px; color: var(--text-muted); display: block; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sidebar-member-badge { margin-right: 4px; }

#main { flex: 1; overflow-y: auto; padding: 24px; scroll-behavior: smooth; }
#main-header { margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
#main-header h1 { font-size: 20px; }
#main-header .meta { font-size: 13px; color: var(--text-muted); }

.post-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 20px; margin-bottom: 20px; scroll-margin-top: 16px; transition: background var(--transition), border-color var(--transition); }
.post-card.members-only { background: var(--member-bg); border-left: 3px solid var(--member-border); }
.post-header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.post-date { font-size: 13px; color: var(--accent); font-weight: bold; }
.member-badge { font-size: 12px; background: var(--member-border); color: #fff; border-radius: 4px; padding: 2px 8px; font-weight: bold; }
.post-link { font-size: 12px; color: var(--text-muted); text-decoration: none; margin-left: auto; }
.post-link:hover { color: var(--text); }
.post-text { font-size: 14px; line-height: 1.8; word-break: break-word; margin-bottom: 12px; }
.post-text a { color: var(--link); word-break: break-all; }
.muted { color: var(--text-muted); font-style: italic; }
.post-images { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.post-images img { max-width: 100%; max-height: 420px; object-fit: contain; border-radius: var(--radius); cursor: zoom-in; border: 1px solid var(--border); }
.post-images img:hover { border-color: var(--accent); }

#lightbox { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.92); z-index: 9999; justify-content: center; align-items: center; cursor: zoom-out; }
#lightbox.open { display: flex; }
#lightbox img { max-width: 95vw; max-height: 95vh; object-fit: contain; border-radius: 4px; }

::-webkit-scrollbar { width: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #888; border-radius: 3px; }
@media (max-width: 640px) { #sidebar { display: none; } }
</style>
</head>
<body data-theme="dark">

<div id="sidebar">
  <div id="sidebar-header">
    <strong>${displayName}</strong>
    <span class="meta">共 ${posts.length} 篇貼文<span id="filter-count"></span></span>
    <div class="action-buttons">
      <button class="action-btn" id="sort-toggle" onclick="toggleSort()">⬇ 最新</button>
      <button class="action-btn" id="theme-toggle" onclick="toggleTheme()">☀ 背景</button>
    </div>
  </div>
  <div id="sidebar-search">
    <input type="text" id="search-input" placeholder="🔍 搜尋貼文…">
  </div>
  <div id="sidebar-filter">
    <button class="filter-btn active" data-filter="all" onclick="setMemberFilter('all')">全部</button>
    <button class="filter-btn" data-filter="member" onclick="setMemberFilter('member')">👑 會員</button>
    <button class="filter-btn" data-filter="normal" onclick="setMemberFilter('normal')">非會員</button>
  </div>
  <div id="sidebar-list">
    ${sidebarItems}
  </div>
</div>

<div id="main">
  <div id="main-header">
    <h1>${displayName} 社群貼文</h1>
    <span class="meta">匯出日期：${new Date().toLocaleDateString('zh-TW')}</span>
  </div>
  %%ARTICLES%%
</div>

<div id="lightbox" onclick="closeLightbox()">
  <img id="lightbox-img" src="" alt="大圖預覽">
</div>

<script>
  function toggleTheme() {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    document.body.setAttribute('data-theme', isDark ? 'light' : 'dark');
    document.getElementById('theme-toggle').textContent = isDark ? '🌙 背景' : '☀ 背景';
  }

  let isAscending = true;
  function toggleSort() {
    isAscending = !isAscending;
    document.getElementById('sort-toggle').textContent = isAscending ? '⬇ 最新' : '⬆ 最舊';
    const sidebarList = document.getElementById('sidebar-list');
    const mainArea = document.getElementById('main');
    Array.from(sidebarList.querySelectorAll('.sidebar-item')).reverse().forEach(item => sidebarList.appendChild(item));
    Array.from(mainArea.querySelectorAll('.post-card')).reverse().forEach(article => mainArea.appendChild(article));
    mainArea.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openLightbox(src) { document.getElementById('lightbox-img').src = src; document.getElementById('lightbox').classList.add('open'); }
  function closeLightbox() { document.getElementById('lightbox').classList.remove('open'); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLightbox(); });

  // 篩選：會員 / 非會員（側欄與貼文都隱藏）＋搜尋（只篩側欄），兩者可同時使用
  let memberFilter = 'all';
  function applyFilters() {
    const q = document.getElementById('search-input').value.toLowerCase();
    let shown = 0;
    document.querySelectorAll('.sidebar-item').forEach(link => {
      const article = document.getElementById(link.getAttribute('href').substring(1));
      const isMember = !!article && article.classList.contains('members-only');
      const passMember = memberFilter === 'all' || (memberFilter === 'member') === isMember;
      const passSearch = (article?.textContent || '').toLowerCase().includes(q);
      link.style.display = passMember && passSearch ? '' : 'none';
      if (article) article.style.display = passMember ? '' : 'none';
      if (passMember) shown++;
    });
    document.getElementById('filter-count').textContent = memberFilter === 'all' ? '' : '（顯示 ' + shown + ' 篇）';
  }
  function setMemberFilter(f) {
    memberFilter = f;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === f));
    applyFilters();
    document.getElementById('main').scrollTo({ top: 0 });
  }
  (function () {
    const total = document.querySelectorAll('.post-card').length;
    const members = document.querySelectorAll('.post-card.members-only').length;
    document.querySelector('.filter-btn[data-filter="member"]').textContent = '👑 會員 (' + members + ')';
    document.querySelector('.filter-btn[data-filter="normal"]').textContent = '非會員 (' + (total - members) + ')';
  })();
  document.getElementById('search-input').addEventListener('input', applyFilters);

  document.getElementById('main').addEventListener('scroll', () => {
    const currentArticles = Array.from(document.querySelectorAll('.post-card')).filter(a => a.style.display !== 'none');
    let currentId = currentArticles[0]?.id;
    currentArticles.forEach(a => { if (a.getBoundingClientRect().top <= 100) currentId = a.id; });
    document.querySelectorAll('.sidebar-item').forEach(l => l.classList.remove('active'));
    if (currentId) {
      const activeLink = document.querySelector(\`.sidebar-item[href="#\${currentId}"]\`);
      if (activeLink) { activeLink.classList.add('active'); activeLink.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
  });

  document.querySelectorAll('.sidebar-item').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-item').forEach(l => l.classList.remove('active'));
      link.classList.add('active');
    });
  });
<\/script>
</body>
</html>`;

        const [htmlHead, htmlTail] = htmlShell.split('%%ARTICLES%%');
        return new Blob([htmlHead, ...articleBlobs, htmlTail], { type: 'text/html' });
    }

    function removeBtn() {
        document.getElementById('yte-community-dl-btn')?.remove();
        document.querySelectorAll('.yte-dl-single-btn').forEach(b => b.remove());
    }

    // 單篇下載：在每篇貼文右上角加一個小下載鈕
    async function downloadSinglePost(post) {
        const channelName = getChannelName(post);
        const displayName = getChannelDisplayName(post);
        const data = await extractPostData(post);
        // 單篇下載沒有整體排序上下文，直接以貼文 ID 命名（沒有 ID 時用時間戳記）
        const cleanDate = data.postId ? `post_${data.postId}` : `post_${Date.now()}`;
        const postObj = {
            cleanDate,
            postId: data.postId,
            postHref: data.postHref,
            text: data.text,
            videoLinks: data.videoLinks,
            imgUrls: data.imgUrls,
            membersOnly: data.membersOnly,
            sharedFrom: data.sharedFrom
        };
        await buildZipAndHtml([postObj], (text) => console.log('[YT-DL][單篇]', text), channelName, { isSingle: true, displayName });
    }

    function addSinglePostButtons() {
        if (!cfg.on || !cfg.single) return;
        getPostUnits().forEach(post => {
            if (post.querySelector('.yte-dl-single-btn')) return;

            const btn = document.createElement('button');
            btn.className = 'yte-dl-single-btn';
            btn.textContent = '⬇';
            btn.title = '下載此貼文';
            Object.assign(btn.style, {
                position: 'absolute', top: '8px', right: '8px', zIndex: '999',
                width: '28px', height: '28px', borderRadius: '50%',
                backgroundColor: 'rgba(204,0,0,0.85)', color: '#fff', border: 'none',
                cursor: 'pointer', fontSize: '14px', lineHeight: '28px', padding: '0',
                boxShadow: '0 1px 4px rgba(0,0,0,0.4)'
            });

            btn.onmouseenter = () => { btn.style.backgroundColor = 'rgba(255,68,68,0.95)'; };
            btn.onmouseleave = () => { btn.style.backgroundColor = 'rgba(204,0,0,0.85)'; };

            btn.onclick = async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (btn.disabled) return;
                btn.disabled = true;
                btn.textContent = '⏳';
                try {
                    await downloadSinglePost(post);
                    btn.textContent = '✅';
                } catch (err) {
                    console.error('[YT-DL] 單篇下載失敗', err);
                    btn.textContent = '❌';
                }
                setTimeout(() => { btn.textContent = '⬇'; btn.disabled = false; }, 2000);
            };

            // 轉貼的 #body 屬於內嵌原貼文，按鈕直接放在轉貼外框
            const container = isSharedPost(post) ? post : (post.querySelector('#body') || post);
            const computedPos = getComputedStyle(container).position;
            if (computedPos === 'static') container.style.position = 'relative';
            container.appendChild(btn);
        });
    }

    // 主按鈕：清單頁 = 整批下載；單篇貼文頁 = 直接下載該篇
    function addDownloadBtn() {
        if (!cfg.on || !isTargetPage()) return;
        if (!cfg.main) { addSinglePostButtons(); return; }   // 只關閉主按鈕時，仍補上單篇按鈕
        if (document.getElementById('yte-community-dl-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'yte-community-dl-btn';
        Object.assign(btn.style, {
            position: 'fixed', top: '80px', right: '20px', zIndex: '99999',
            padding: '10px 16px', backgroundColor: '#cc0000', color: 'white',
            border: 'none', borderRadius: '6px', cursor: 'pointer',
            fontSize: '13px', fontWeight: 'bold', boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
            maxWidth: '230px', textAlign: 'center', lineHeight: '1.5'
        });

        if (isSinglePostPage()) {
            btn.textContent = '⬇ 下載此貼文';
            btn.onclick = async () => {
                btn.disabled = true;
                setStatus(btn, '⏳ 處理中…');
                const post = findSinglePagePost();
                if (!post) {
                    setStatus(btn, '❌ 找不到貼文');
                    btn.disabled = false;
                    return;
                }
                try {
                    await downloadSinglePost(post);
                    setStatus(btn, '✅ 完成！');
                } catch (err) {
                    console.error('[YT-DL] 單篇下載失敗', err);
                    setStatus(btn, '❌ 失敗');
                }
                setTimeout(() => {
                    setStatus(btn, '⬇ 下載此貼文');
                    btn.disabled = false;
                    // 下載期間已換頁時，完成後依目前頁面重建按鈕
                    if (!isSinglePostPage()) onNavigate();
                }, 2000);
            };
        } else {
            btn.textContent = '⬇ 下載社群貼文';
            btn.onclick = async () => {
                btn.disabled = true;
                try {
                    const channelName = getChannelName();
                    await scrollToLoadAllPosts(btn);
                    const posts = await collectPosts(btn);
                    await buildZipAndHtml(posts, (text) => setStatus(btn, text), channelName, { displayName: getChannelDisplayName() });
                    setStatus(btn, `✅ 完成！共 ${posts.length} 篇`);
                } catch (err) {
                    console.error('[YT-DL] 下載失敗', err);
                    setStatus(btn, `❌ 失敗：${err && err.message ? err.message : err}（詳見 F12 Console）`);
                }
                btn.disabled = false;
                // 下載期間已換頁時，完成後依目前頁面重建按鈕
                if (!isListPage()) onNavigate();
            };
        }

        document.body.appendChild(btn);
        console.log('[YT-DL] 按鈕已加入:', location.href);

        addSinglePostButtons();
    }

    // ---- 新載入貼文的監看（只在社群頁啟用） ----
    let observerScheduled = false;
    let postsObserver = null;
    function setObserver(on) {
        if (on && !postsObserver) {
            postsObserver = new MutationObserver(() => {
                if (observerScheduled) return;
                observerScheduled = true;
                setTimeout(() => {
                    if (isTargetPage()) addSinglePostButtons();
                    observerScheduled = false;
                }, 500);
            });
            postsObserver.observe(document.documentElement, { childList: true, subtree: true });
        } else if (!on && postsObserver) {
            postsObserver.disconnect();
            postsObserver = null;
        }
    }

    let navTimer = null;
    function onNavigate() {
        // 下載進行中不移除按鈕，避免進度顯示寫到已被移除的舊按鈕
        const current = document.getElementById('yte-community-dl-btn');
        if (current && current.disabled) return;
        clearTimeout(navTimer);
        const active = cfg.on && isTargetPage();
        setObserver(active);
        if (active) {
            current?.remove();
            navTimer = setTimeout(addDownloadBtn, 2500);
        } else {
            removeBtn();
        }
    }

    // 設定頁開關變更時即時套用
    document.addEventListener('yte:cfg', (e) => {
        try {
            const before = JSON.stringify(cfg);
            readCfg(JSON.parse(e.detail));
            if (JSON.stringify(cfg) === before) return;
            const current = document.getElementById('yte-community-dl-btn');
            if (current && current.disabled) return;   // 下載中不動
            removeBtn();
            onNavigate();
        } catch (err) { /* ignore */ }
    });

    window.addEventListener('popstate', onNavigate);
    document.addEventListener('yt-navigate-finish', onNavigate);

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onNavigate, { once: true });
    else onNavigate();
})();

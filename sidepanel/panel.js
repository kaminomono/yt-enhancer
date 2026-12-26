// 時間標記側邊欄：查看、編輯備註、跳轉、調整時間點、設定終點、複製、匯出、刪除
//   調整時間點：◀ ▶ 每次 ±1 秒（Shift+點 ±5 秒），調整後跳到新時間點；雙擊時間可直接輸入
//   終點（end，可省略）：⏹ 以目前播放位置設定、雙擊輸入（清空＝清除）、◀ ▶ 微調、× 清除；終點必須晚於起點
//   複製片段格式：「HH:MM:SS.mmm~HH:MM:SS.mmm 備註」，只輸出有終點的標記
//   資料來源：chrome.storage.local.tsData（content/timestamp.js 寫入）
//   自動跟隨目前分頁的影片（向分頁的 content script 詢問 videoId），也可從下拉選單切換到其他影片
const F = YTE.tsFormat;
const $ = (id) => document.getElementById(id);
let data = {};          // tsData
let settings = null;
let selected = null;    // 目前顯示的 videoId
let currentTabVid = null;
let follow = true;      // 跟隨目前分頁（手動切換到其他影片後暫停，回到同一部影片時恢復）
const pendingNotes = new Map();   // markId → timer（備註輸入延遲儲存）

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 1800);
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

// 問目前分頁的 content script 正在看哪部影片
async function detectCurrentVideo() {
  const tab = await activeTab();
  let vid = null;
  if (tab && tab.id !== undefined) {
    try {
      const r = await chrome.tabs.sendMessage(tab.id, { type: 'yte-ts-current' });
      vid = r && r.videoId ? r.videoId : null;
    } catch (e) { vid = null; }   // 非 YouTube 分頁
  }
  currentTabVid = vid;
  if (follow && vid && data[vid]) selected = vid;
  else if (follow && vid && !data[vid]) selected = vid;   // 還沒有紀錄的影片也顯示（空清單）
  render();
}

function sortedIds() {
  return Object.keys(data).sort((a, b) => (data[b].updated || 0) - (data[a].updated || 0));
}

function renderSelect() {
  const sel = $('videoSelect');
  const ids = sortedIds();
  if (currentTabVid && !data[currentTabVid]) ids.unshift(currentTabVid);
  if (selected && !ids.includes(selected)) ids.unshift(selected);
  const opts = ids.map((id) => {
    const e = data[id];
    const mark = id === currentTabVid ? '▶ ' : '';
    const name = e ? (e.title || id) : '（目前分頁的影片，尚無標記）';
    const n = e ? `（${e.marks.length}）` : '';
    return { id, text: mark + name + n };
  });
  const sig = JSON.stringify(opts) + selected;
  if (sel.dataset.sig === sig) return;
  sel.dataset.sig = sig;
  sel.innerHTML = '';
  if (!opts.length) {
    const o = document.createElement('option');
    o.textContent = '（沒有紀錄）';
    sel.appendChild(o);
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  for (const { id, text } of opts) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = text;
    sel.appendChild(o);
  }
  if (selected) sel.value = selected;
}

function renderMeta(e) {
  const meta = $('videoMeta');
  meta.textContent = '';
  if (!selected) return;
  const a = document.createElement('a');
  a.href = (e && e.url) || 'https://www.youtube.com/watch?v=' + selected;
  a.target = '_blank';
  a.textContent = selected;
  meta.append(e && e.author ? e.author + '　' : '', a);
  if (e && e.start) meta.append('　開播 ' + F.dateText(Date.parse(e.start)));
}

function renderMarks(e) {
  const list = $('marks');
  const marks = (e && e.marks) || [];
  $('empty').style.display = marks.length ? 'none' : '';
  const sig = marks.map((m) => m.id + '@' + m.t + '~' + (m.end ?? '')).join(',') + '|' + (settings.tsUtawaku ? 1 : 0);
  if (list.dataset.sig === sig && list.dataset.vid === selected) {
    // 結構沒變：只更新不在輸入中的備註
    list.querySelectorAll('li').forEach((li) => {
      const m = marks.find((x) => x.id === li.dataset.id);
      const input = li.querySelector('.note');
      if (m && document.activeElement !== input && !pendingNotes.has(m.id) && input.value !== (m.note || '')) input.value = m.note || '';
    });
    return;
  }
  list.dataset.sig = sig;
  list.dataset.vid = selected || '';
  list.innerHTML = '';
  marks.forEach((m, i) => {
    const li = document.createElement('li');
    li.dataset.id = m.id;
    const no = document.createElement('span');
    no.className = 'no';
    no.textContent = (i + 1) + '.';
    const time = document.createElement('button');
    time.className = 'time';
    time.textContent = F.comment(m.t, false);
    time.title = '跳到這個時間點\nFFmpeg：' + F.ffmpeg(m.t) + '\n秒數：' + F.seconds(m.t) +
      (m.wall ? '\n實際時刻：' + F.dateText(m.wall) : '');
    // 單擊跳轉、雙擊編輯（單擊延遲執行，雙擊時取消，避免先跳轉一次）
    let clickTimer = null;
    time.addEventListener('click', () => {
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => seek(m), 250);
    });
    time.addEventListener('dblclick', () => {
      clearTimeout(clickTimer);
      editTime(time, m);
    });
    time.title += '\n單擊：跳到這個時間點　雙擊：輸入新的時間';
    const nudgeBtn = (dir, field = 't') => {
      const b = document.createElement('button');
      b.className = 'nudge';
      b.textContent = dir < 0 ? '◀' : '▶';
      b.title = (field === 'end' ? '終點' : '') + (dir < 0 ? '往前' : '往後') + ' 1 秒（Shift+點：5 秒）';
      b.addEventListener('click', (ev) => nudgeMark(m.id, dir * (ev.shiftKey ? 5 : 1), field));
      return b;
    };
    // 終點：有設定時單擊跳轉、雙擊編輯；沒設定時點一下直接輸入
    const hasEnd = typeof m.end === 'number';
    const sep = document.createElement('span');
    sep.className = 'sep';
    sep.textContent = '~';
    const end = document.createElement('button');
    end.className = 'end' + (hasEnd ? '' : ' empty');
    end.textContent = hasEnd ? F.comment(m.end, false) : '--:--';
    end.title = hasEnd
      ? '終點\nFFmpeg：' + F.ffmpeg(m.end) + '\n秒數：' + F.seconds(m.end) + '\n單擊：跳到終點　雙擊：輸入新的終點（清空＝清除）'
      : '尚未設定終點：點一下輸入，或按 ⏹ 以目前播放位置設定';
    let endTimer = null;
    end.addEventListener('click', () => {
      clearTimeout(endTimer);
      if (!hasEnd) { editTime(end, m, 'end'); return; }
      endTimer = setTimeout(() => seek(m, m.end), 250);
    });
    end.addEventListener('dblclick', () => {
      clearTimeout(endTimer);
      if (hasEnd) editTime(end, m, 'end');
    });
    const setEnd = document.createElement('button');
    setEnd.className = 'setend';
    setEnd.textContent = '⏹';
    setEnd.title = '以目前播放位置設為終點';
    setEnd.addEventListener('click', () => setEndToCurrent(m.id));
    const endParts = [sep];
    if (hasEnd) endParts.push(nudgeBtn(-1, 'end'), end, nudgeBtn(1, 'end')); else endParts.push(end);
    endParts.push(setEnd);
    if (hasEnd) {
      const clr = document.createElement('button');
      clr.className = 'clrend';
      clr.textContent = '×';
      clr.title = '清除終點';
      clr.addEventListener('click', () => setMarkEnd(m.id, null));
      endParts.push(clr);
    }
    const note = document.createElement('input');
    note.className = 'note';
    note.type = 'text';
    note.placeholder = settings.tsUtawaku ? '歌名' : '備註';
    note.value = m.note || '';
    note.addEventListener('input', () => queueNote(m.id, note.value));
    note.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {   // Enter 跳到下一筆的備註
        const next = li.nextElementSibling && li.nextElementSibling.querySelector('.note');
        if (next) next.focus(); else note.blur();
      }
    });
    note.addEventListener('blur', () => flushNote(m.id, note.value));
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '✕';
    del.title = '刪除這筆';
    del.addEventListener('click', () => deleteMark(m.id));
    // 第一行：序號、起點、終點、刪除；第二行：備註
    li.append(no, nudgeBtn(-1), time, nudgeBtn(1), ...endParts, del, note);
    list.appendChild(li);
  });
}

function render() {
  if (!settings) return;
  if (!selected) {
    const ids = sortedIds();
    selected = currentTabVid || ids[0] || null;
  }
  renderSelect();
  const e = selected ? data[selected] : null;
  renderMeta(e);
  renderMarks(e);
  $('chkUtawaku').checked = !!settings.tsUtawaku;
  $('hkLabel').textContent = YTE.hotkeyLabel(settings.hkTimestamp) || 'Z';
  const has = !!(e && e.marks.length);
  $('btnCopy').disabled = !has;
  $('btnCopyClip').disabled = !has;
  $('btnExport').disabled = !has;
  $('btnDeleteVideo').disabled = !e;
  $('btnExportAll').disabled = !Object.keys(data).length;
  $('btnClearAll').disabled = !Object.keys(data).length;
}

// ===== 寫入 =====
async function update(mutator) {
  const { tsData = {} } = await chrome.storage.local.get('tsData');
  if (mutator(tsData) === false) return;
  await chrome.storage.local.set({ tsData });
}

function queueNote(id, value) {
  clearTimeout(pendingNotes.get(id));
  pendingNotes.set(id, setTimeout(() => flushNote(id, value), 500));
}

async function flushNote(id, value) {
  clearTimeout(pendingNotes.get(id));
  pendingNotes.delete(id);
  const vid = selected;
  await update((d) => {
    const e = d[vid];
    const m = e && e.marks.find((x) => x.id === id);
    if (!m || m.note === value) return false;
    m.note = value;
    e.updated = Date.now();
  });
}

// 調整時間點：改 t（實際時刻 wall 同步位移）、重新排序，並跳到新時間點確認
//   有終點時起點必須早於終點，否則提示並不儲存
async function setMarkTime(id, newT) {
  const vid = selected;
  let target = null, blocked = null;
  await update((d) => {
    const e = d[vid];
    const m = e && e.marks.find((x) => x.id === id);
    if (!m) return false;
    const t = Math.max(0, Math.round(newT * 1000) / 1000);
    if (t === m.t) return false;
    if (typeof m.end === 'number' && t >= m.end) { blocked = m.end; return false; }
    if (m.wall) m.wall = Math.round(m.wall + (t - m.t) * 1000);
    m.t = t;
    e.marks.sort((a, b) => a.t - b.t);
    e.updated = Date.now();
    target = m;
  });
  if (blocked !== null) toast('起點不能晚於終點（終點 ' + F.comment(blocked, false) + '）');
  if (target) seek(target);
}

// 設定 / 清除終點（newEnd = null 清除）；終點必須晚於起點，否則提示並不儲存
//   noSeek：以目前播放位置設定時不用再跳轉
async function setMarkEnd(id, newEnd, noSeek) {
  const vid = selected;
  let target = null, blocked = null;
  await update((d) => {
    const e = d[vid];
    const m = e && e.marks.find((x) => x.id === id);
    if (!m) return false;
    if (newEnd === null) {
      if (!('end' in m)) return false;
      delete m.end;
    } else {
      const end = Math.max(0, Math.round(newEnd * 1000) / 1000);
      if (end <= m.t) { blocked = m.t; return false; }
      if (end === m.end) return false;
      m.end = end;
      target = m;
    }
    e.updated = Date.now();
  });
  if (blocked !== null) toast('終點必須晚於起點（起點 ' + F.comment(blocked, false) + '）');
  if (target && !noSeek) seek(target, target.end);
}

// 以目前播放位置設為終點（直播中為已直播時長，與起點同基準；不套用提前秒數）
async function setEndToCurrent(id) {
  const vid = selected;
  const tab = await activeTab();
  if (!tab || currentTabVid !== vid) { toast('目前分頁不是這部影片'); return; }
  let r = null;
  try { r = await chrome.tabs.sendMessage(tab.id, { type: 'yte-ts-point', videoId: vid }); } catch (e) { r = null; }
  if (!r || !r.ok || typeof r.t !== 'number') { toast('無法取得目前播放位置：請重新整理 YouTube 分頁'); return; }
  setMarkEnd(id, r.t, true);
}

function nudgeMark(id, delta, field = 't') {
  const e = data[selected];
  const m = e && e.marks.find((x) => x.id === id);
  if (!m) return;
  if (field === 'end') { if (typeof m.end === 'number') setMarkEnd(id, m.end + delta); }
  else setMarkTime(id, m.t + delta);
}

// 雙擊時間 → 輸入框（Enter / 離開儲存，Esc 取消）
//   field = 'end' 時編輯終點：空白＝清除終點
function editTime(btn, m, field = 't') {
  const isEnd = field === 'end';
  const input = document.createElement('input');
  input.className = 'time-edit';
  input.value = isEnd ? (typeof m.end === 'number' ? F.comment(m.end, false) : '') : F.comment(m.t, false);
  input.title = '可輸入 12:34、1:02:03、754（秒）、12m34s' + (isEnd ? '；清空後儲存＝清除終點' : '');
  if (isEnd) input.placeholder = '終點';
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    input.replaceWith(btn);
    if (!save) return;
    if (isEnd && !input.value.trim()) { setMarkEnd(m.id, null); return; }
    const t = F.parse(input.value);
    if (t === null) { toast('時間格式不正確：' + input.value); return; }
    if (isEnd) setMarkEnd(m.id, t); else setMarkTime(m.id, t);
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  btn.replaceWith(input);
  input.focus();
  input.select();
}

async function deleteMark(id) {
  const vid = selected;
  await update((d) => {
    const e = d[vid];
    if (!e) return false;
    e.marks = e.marks.filter((x) => x.id !== id);
    e.updated = Date.now();
  });
}

// ===== 動作 =====
async function seek(m, t = m.t) {
  const vid = selected;
  const tab = await activeTab();
  if (tab && currentTabVid === vid) {
    try {
      const r = await chrome.tabs.sendMessage(tab.id, { type: 'yte-ts-seek', videoId: vid, t });
      if (r && r.ok) return;
    } catch (e) { /* 改開新分頁 */ }
  }
  chrome.tabs.create({ url: 'https://www.youtube.com/watch?v=' + vid + '&t=' + F.seconds(t) + 's' });
}

async function record() {
  const tab = await activeTab();
  if (!tab || !currentTabVid) { toast('目前分頁不是 YouTube 影片'); return; }
  try {
    const r = await chrome.tabs.sendMessage(tab.id, { type: 'yte-ts-record' });
    if (!r || !r.ok) toast('記錄失敗');
  } catch (e) { toast('記錄失敗：請重新整理 YouTube 分頁'); }
  follow = true;
  selected = currentTabVid;
}

async function copyComment() {
  const e = data[selected];
  if (!e || !e.marks.length) return;
  await navigator.clipboard.writeText(F.commentText(e, {
    utawaku: settings.tsUtawaku, formatted: settings.tsUtaFormatted, padLeft: settings.tsUtaPadLeft
  }));
  toast('已複製 ' + e.marks.length + ' 筆' + (settings.tsUtawaku ? '（歌回格式）' : ''));
}

// 複製片段格式（剪輯工具批次匯入用）：只輸出有終點的標記
async function copyClip() {
  const e = data[selected];
  if (!e || !e.marks.length) return;
  const r = F.clipText(e);
  if (!r.copied) { toast('沒有設定終點的標記'); return; }
  await navigator.clipboard.writeText(r.text);
  toast('已複製 ' + r.copied + ' 筆片段' + (r.skipped ? '，略過 ' + r.skipped + ' 筆沒有終點' : ''));
}

function download(text, name) {
  const url = URL.createObjectURL(new Blob(['﻿' + text.replace(/\n/g, '\r\n')], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const stamp = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
};
const safe = (s) => String(s).replace(/[\\/:*?"<>|\r\n\t]+/g, '_').trim().slice(0, 80);

function exportOne() {
  const e = data[selected];
  if (!e) return;
  download(F.exportText([e]), `時間標記_${safe(e.title || e.videoId)}_${e.videoId}.txt`);
}

function exportAll() {
  const ids = sortedIds();
  if (!ids.length) return;
  download(F.exportText(ids.map((id) => data[id])), `時間標記_全部_${stamp()}.txt`);
}

async function deleteVideo() {
  const e = data[selected];
  if (!e || !confirm(`刪除「${e.title || e.videoId}」的 ${e.marks.length} 筆時間標記？`)) return;
  const vid = selected;
  await update((d) => { delete d[vid]; });
  selected = currentTabVid;
}

async function clearAll() {
  const n = Object.keys(data).length;
  if (!n || !confirm(`刪除全部 ${n} 部影片的時間標記？此動作無法復原。`)) return;
  await chrome.storage.local.set({ tsData: {} });
  selected = currentTabVid;
}

// ===== 初始化 =====
(async () => {
  settings = await YTE.loadSettings();
  ({ tsData: data = {} } = await chrome.storage.local.get('tsData'));

  $('videoSelect').addEventListener('change', (ev) => {
    selected = ev.target.value;
    follow = selected === currentTabVid;
    render();
  });
  $('btnRecord').addEventListener('click', record);
  $('btnCopy').addEventListener('click', copyComment);
  $('btnCopyClip').addEventListener('click', copyClip);
  $('btnExport').addEventListener('click', exportOne);
  $('btnExportAll').addEventListener('click', exportAll);
  $('btnDeleteVideo').addEventListener('click', deleteVideo);
  $('btnClearAll').addEventListener('click', clearAll);
  $('btnOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());

  // 新版本提示（background 每 6 小時檢查，結果存在 updateInfo）
  const showUpd = async () => {
    const { updateInfo, updateCheck = true } = await chrome.storage.local.get(['updateInfo', 'updateCheck']);
    const cur = chrome.runtime.getManifest().version;
    const x = String(updateInfo && updateInfo.latest).split('.').map(Number), y = cur.split('.').map(Number);
    let newer = false;
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) { newer = d > 0; break; } }
    $('updBanner').hidden = !(updateCheck && updateInfo && newer);
    if (!$('updBanner').hidden) $('updVer').textContent = 'v' + updateInfo.latest;
  };
  showUpd();
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.updateInfo || c.updateCheck)) showUpd(); });
  $('btnUpd').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#update') }));
  $('chkUtawaku').addEventListener('change', (ev) => chrome.storage.local.set({ tsUtawaku: ev.target.checked }));

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    if (changes.tsData) {
      data = changes.tsData.newValue || {};
      // 新增標記時跟著切到那部影片
      if (follow && currentTabVid && data[currentTabVid]) selected = currentTabVid;
    }
    if (Object.keys(changes).some((k) => k !== 'tsData' && k !== 'emojiNameCache')) settings = await YTE.loadSettings();
    render();
  });
  chrome.tabs.onActivated.addListener(() => { follow = true; detectCurrentVideo(); });
  chrome.tabs.onUpdated.addListener((id, info, tab) => { if (tab.active && (info.url || info.status === 'complete')) detectCurrentVideo(); });
  chrome.windows.onFocusChanged.addListener(() => detectCurrentVideo());
  render();
  detectCurrentVideo();
})();

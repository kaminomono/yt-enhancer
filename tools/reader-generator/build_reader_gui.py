#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""YouTube 社群貼文閱讀器產生器（對應油猴腳本 v1.2.x／yt-enhancer 擴充功能）"""
import re
import sys
import json
import base64
from pathlib import Path
from datetime import date
from html import escape
from urllib.parse import quote

IMG_EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'}
MIME_MAP = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.avif': 'image/avif',
}
# HTML 一律用相對路徑引用貼文資料夾中的圖片（與油猴腳本 v1.3.0 一致），不再以 base64 內嵌

HTML_CSS = """\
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
body { font-family: 'Segoe UI','Noto Sans TC','Microsoft JhengHei',sans-serif;
  background: var(--bg); color: var(--text); display: flex; height: 100vh; overflow: hidden;
  transition: background var(--transition), color var(--transition); }
#sidebar { width: var(--sidebar-width); min-width: var(--sidebar-width);
  background: var(--surface); border-right: 1px solid var(--border);
  display: flex; flex-direction: column; overflow: hidden; }
#sidebar-header { padding: 16px; border-bottom: 1px solid var(--border);
  flex-shrink: 0; position: relative; }
#sidebar-header strong { color: var(--text); font-size: 15px; display: block; margin-bottom: 4px; }
#sidebar-header .meta { font-size: 12px; color: var(--text-muted); }
.action-buttons { position: absolute; top: 14px; right: 14px; display: flex; gap: 6px; }
.action-btn { background: var(--surface2); border: 1px solid var(--border);
  border-radius: 6px; padding: 4px 8px; cursor: pointer; font-size: 12px; color: var(--text);
  transition: background var(--transition), border-color var(--transition); }
.action-btn:hover { border-color: var(--accent); }
#sidebar-search { padding: 8px 12px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
#sidebar-search input { width: 100%; background: var(--surface2); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 6px 10px; color: var(--text); font-size: 13px; outline: none; }
#sidebar-search input:focus { border-color: var(--accent); }
#sidebar-filter { display: flex; gap: 6px; padding: 0 12px 8px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
.filter-btn { flex: 1; background: var(--surface2); border: 1px solid var(--border); border-radius: 6px;
  padding: 4px 0; cursor: pointer; font-size: 12px; color: var(--text-muted);
  transition: border-color var(--transition), color var(--transition); }
.filter-btn:hover { border-color: var(--accent); }
.filter-btn.active { border-color: var(--accent); color: var(--accent); font-weight: bold; }
#sidebar-list { overflow-y: auto; flex: 1; }
.sidebar-item { display: block; padding: 10px 16px; border-bottom: 1px solid var(--border);
  text-decoration: none; color: inherit; transition: background var(--transition);
  cursor: pointer; border-left: 3px solid transparent; }
.sidebar-item:hover { background: var(--surface2); }
.sidebar-item.active { background: var(--sidebar-active-bg); border-left-color: var(--sidebar-active-border); }
.sidebar-item .date { font-size: 12px; color: var(--accent); display: block; font-weight: bold; }
.sidebar-item .preview { font-size: 12px; color: var(--text-muted); display: block;
  margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sidebar-member-badge { margin-right: 4px; }
#main { flex: 1; overflow-y: auto; padding: 24px; scroll-behavior: smooth; }
#main-header { margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
#main-header h1 { font-size: 20px; }
#main-header .meta { font-size: 13px; color: var(--text-muted); }
.post-card { background: var(--surface); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 20px; margin-bottom: 20px; scroll-margin-top: 16px;
  transition: background var(--transition), border-color var(--transition); }
.post-card.members-only { background: var(--member-bg); border-left: 3px solid var(--member-border); }
.post-header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.post-date { font-size: 13px; color: var(--accent); font-weight: bold; }
.member-badge { font-size: 12px; background: var(--member-border); color: #fff;
  border-radius: 4px; padding: 2px 8px; font-weight: bold; }
.post-link { font-size: 12px; color: var(--text-muted); text-decoration: none; margin-left: auto; }
.post-link:hover { color: var(--text); }
.post-text { font-size: 14px; line-height: 1.8; word-break: break-word; margin-bottom: 12px; }
.post-text a { color: var(--link); word-break: break-all; }
.muted { color: var(--text-muted); font-style: italic; }
.post-images { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.post-images img { max-width: 100%; max-height: 420px; object-fit: contain;
  border-radius: var(--radius); cursor: zoom-in; border: 1px solid var(--border); }
.post-images img:hover { border-color: var(--accent); }
#lightbox { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.92);
  z-index: 9999; justify-content: center; align-items: center; cursor: zoom-out; }
#lightbox.open { display: flex; }
#lightbox img { max-width: 95vw; max-height: 95vh; object-fit: contain; border-radius: 4px; }
::-webkit-scrollbar { width: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #888; border-radius: 3px; }
@media (max-width: 640px) { #sidebar { display: none; } }
"""

JS_BLOCK = """\
  function toggleTheme() {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    document.body.setAttribute('data-theme', isDark ? 'light' : 'dark');
    document.getElementById('theme-toggle').textContent = isDark ? '🌙 背景' : '☀ 背景';
  }
  let isAscending = true;
  function toggleSort() {
    isAscending = !isAscending;
    document.getElementById('sort-toggle').textContent = isAscending ? '⬇ 最新' : '⬆ 最舊';
    const sl = document.getElementById('sidebar-list');
    const ma = document.getElementById('main');
    Array.from(sl.querySelectorAll('.sidebar-item')).reverse().forEach(i => sl.appendChild(i));
    Array.from(ma.querySelectorAll('.post-card')).reverse().forEach(a => ma.appendChild(a));
    ma.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function openLightbox(src) {
    document.getElementById('lightbox-img').src = src;
    document.getElementById('lightbox').classList.add('open');
  }
  function closeLightbox() { document.getElementById('lightbox').classList.remove('open'); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLightbox(); });
  // 篩選：會員 / 非會員（側欄與貼文都隱藏）＋搜尋（只篩側欄），兩者可同時使用
  let memberFilter = 'all';
  function applyFilters() {
    const q = document.getElementById('search-input').value.toLowerCase();
    let shown = 0;
    document.querySelectorAll('.sidebar-item').forEach(link => {
      const id = link.getAttribute('href').substring(1);
      const article = document.getElementById(id);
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
  document.getElementById('search-input').addEventListener('input', applyFilters);
  document.getElementById('main').addEventListener('scroll', () => {
    // 被篩選隱藏的貼文不參與目前位置判斷
    const cards = Array.from(document.querySelectorAll('.post-card')).filter(a => a.style.display !== 'none');
    let currentId = cards[0]?.id;
    cards.forEach(a => { if (a.getBoundingClientRect().top <= 100) currentId = a.id; });
    document.querySelectorAll('.sidebar-item').forEach(l => l.classList.remove('active'));
    if (currentId) {
      const al = document.querySelector(`.sidebar-item[href="#${currentId}"]`);
      if (al) { al.classList.add('active'); al.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
  });
  document.querySelectorAll('.sidebar-item').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-item').forEach(l => l.classList.remove('active'));
      link.classList.add('active');
    });
  });
"""


def natural_key(path: Path):
    """post2 < post10 < post1000，與油猴腳本的數字排序一致"""
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)', path.name)]


def sniff_mime(raw: bytes):
    """依檔頭判斷實際圖片格式（舊版腳本一律存成 .png，實際可能是 WebP / JPEG）"""
    if raw.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if raw.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if raw[:4] == b'RIFF' and raw[8:12] == b'WEBP':
        return 'image/webp'
    if raw[:6] in (b'GIF87a', b'GIF89a'):
        return 'image/gif'
    if raw[4:12] in (b'ftypavif', b'ftypavis'):
        return 'image/avif'
    return None


def img_to_b64(path: Path) -> str:
    raw = path.read_bytes()
    mime = sniff_mime(raw) or MIME_MAP.get(path.suffix.lower(), 'image/png')
    data = base64.b64encode(raw).decode()
    return f"data:{mime};base64,{data}"


def read_text_file(path: Path) -> str:
    try:
        return path.read_text(encoding='utf-8').strip()
    except UnicodeDecodeError:
        return path.read_text(encoding='utf-8-sig').strip()


def read_meta(folder: Path) -> dict:
    """讀取油猴腳本 v1.1.3 之後產生的 <資料夾名>.meta.json；舊資料沒有則回傳空 dict"""
    candidates = [folder / f'{folder.name}.meta.json'] + sorted(folder.glob('*.meta.json'))
    for mp in candidates:
        if mp.exists():
            try:
                data = json.loads(mp.read_text(encoding='utf-8-sig'))
                return data if isinstance(data, dict) else {}
            except (ValueError, OSError):
                return {}
    return {}


def safe_http_url(url) -> str:
    url = (url or '').strip()
    return url if re.match(r'^https?://', url, re.I) else ''


def text_to_html(text: str) -> str:
    # quote=False：引號不轉成 &quot;，避免網址後緊接引號時 &quot; 被包進連結
    html = escape(text, quote=False)
    html = html.replace('\n', '<br>')
    # 網址遇到全形標點（。、，！「」等）或刪節號就結束，不把後面的文字包進連結
    html = re.sub(r'(https?://[^\s<>"\u2026\u3000-\u303f\uff01-\uff60]+)',
                  r'<a href="\1" target="_blank" rel="noopener noreferrer">\1</a>', html)
    return html


def collect_posts(root: Path) -> list[dict]:
    """只收集文字與圖片路徑，不把圖片讀進記憶體"""
    posts = []
    for folder in sorted((d for d in root.iterdir() if d.is_dir()), key=natural_key):
        folder_name = folder.name
        meta = read_meta(folder)

        txt_file = folder / f"{folder_name}.txt"
        if txt_file.exists():
            text = read_text_file(txt_file)
        else:
            candidates = sorted(folder.glob('*.txt'))
            text = read_text_file(candidates[0]) if candidates else ''

        img_files = sorted((f for f in folder.iterdir() if f.suffix.lower() in IMG_EXTS), key=natural_key)
        members_only = bool(meta['membersOnly']) if 'membersOnly' in meta else ('[會員]' in folder_name)

        posts.append({
            'date': folder_name,
            'text': text,
            'imgs': img_files,
            'members': members_only,
            'href': safe_http_url(meta.get('postHref')),
            'channel': (meta.get('channelName') or '').strip(),
        })
    return posts


def build_sidebar_item(post: dict, idx: int) -> str:
    preview = escape((post['text'] or '（無文字）')[:28])
    badge = '<span class="sidebar-member-badge">👑</span>' if post['members'] else ''
    d = escape(post['date'])
    return (f'<a href="#post-{idx}" class="sidebar-item" data-index="{idx}">\n'
            f'  <span class="date">{badge}{d}</span>\n'
            f'  <span class="preview">{preview}…</span>\n</a>')


def build_article(post: dict, idx: int, root: Path, embed: bool) -> str:
    img_tags = []
    for j, img in enumerate(post['imgs']):
        if embed:
            src = img_to_b64(img)
        else:
            src = quote(f"{root.name}/{img.parent.name}/{img.name}")
        img_tags.append(f'<img src="{src}" alt="圖片{j+1}" loading="lazy" onclick="openLightbox(this.src)">')
    images_block = f'<div class="post-images">{chr(10).join(img_tags)}</div>' if img_tags else ''
    text_html = text_to_html(post['text']) if post['text'] else '<span class="muted">（無文字）</span>'
    member_badge = '<span class="member-badge">👑 會員專屬</span>' if post['members'] else ''
    post_link = (f'<a class="post-link" href="{escape(post["href"], quote=True)}" '
                 f'target="_blank" rel="noopener noreferrer">↗ 原始貼文</a>') if post['href'] else ''
    card_class = 'post-card members-only' if post['members'] else 'post-card'
    d = escape(post['date'])
    return (f'<article id="post-{idx}" class="{card_class}">\n'
            f'  <div class="post-header">\n    <span class="post-date">{d}</span>\n'
            f'    {member_badge}\n    {post_link}\n  </div>\n'
            f'  <div class="post-text">{text_html}</div>\n'
            f'  {images_block}\n</article>\n')


def write_html(output_path: Path, root: Path, display_name: str, posts: list[dict], embed: bool) -> None:
    today = date.today().strftime('%Y/%m/%d')
    cn = escape(display_name)
    sidebar_items = '\n'.join(build_sidebar_item(p, i) for i, p in enumerate(posts))
    member_count = sum(1 for p in posts if p['members'])
    head = (
        '<!DOCTYPE html>\n<html lang="zh-TW">\n<head>\n'
        '<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n'
        f'<title>{cn} 社群貼文</title>\n<style>\n' + HTML_CSS + '</style>\n</head>\n'
        '<body data-theme="dark">\n<div id="sidebar">\n  <div id="sidebar-header">\n'
        f'    <strong>{cn}</strong>\n    <span class="meta">共 {len(posts)} 篇貼文<span id="filter-count"></span></span>\n'
        '    <div class="action-buttons">\n'
        '      <button class="action-btn" id="sort-toggle" onclick="toggleSort()">⬇ 最新</button>\n'
        '      <button class="action-btn" id="theme-toggle" onclick="toggleTheme()">☀ 背景</button>\n'
        '    </div>\n  </div>\n'
        '  <div id="sidebar-search"><input type="text" id="search-input" placeholder="🔍 搜尋貼文…"></div>\n'
        '  <div id="sidebar-filter">\n'
        '    <button class="filter-btn active" data-filter="all" onclick="setMemberFilter(\'all\')">全部</button>\n'
        f'    <button class="filter-btn" data-filter="member" onclick="setMemberFilter(\'member\')">👑 會員 ({member_count})</button>\n'
        f'    <button class="filter-btn" data-filter="normal" onclick="setMemberFilter(\'normal\')">非會員 ({len(posts) - member_count})</button>\n'
        '  </div>\n'
        '  <div id="sidebar-list">\n' + sidebar_items + '\n  </div>\n</div>\n'
        '<div id="main">\n  <div id="main-header">\n'
        f'    <h1>{cn} 社群貼文</h1>\n'
        f'    <span class="meta">匯出日期：{today}</span>\n  </div>\n'
    )
    tail = ('</div>\n<div id="lightbox" onclick="closeLightbox()"><img id="lightbox-img" src="" alt="大圖預覽"></div>\n'
            '<script>\n' + JS_BLOCK + '</script>\n</body>\n</html>\n')
    # 逐篇寫入檔案，不在記憶體中組出整份 HTML
    with output_path.open('w', encoding='utf-8', newline='\n') as f:
        f.write(head)
        for i, p in enumerate(posts):
            f.write(build_article(p, i, root, embed))
        f.write(tail)


def convert_folder(folder_path: str) -> tuple[Path, bool]:
    root = Path(folder_path).resolve()
    if not root.is_dir():
        raise RuntimeError(f'找不到資料夾：{root}')
    posts = collect_posts(root)
    if not posts:
        raise RuntimeError('沒有找到任何貼文資料夾，請確認選到的是頻道主資料夾。')
    embed = False  # 一律相對路徑；保留 embed 參數，需要單檔 HTML 時可改成 True
    display_name = next((p['channel'] for p in posts if p['channel']), root.name)
    output_path = root.parent / f'{root.name}_閱讀器.html'
    write_html(output_path, root, display_name, posts, embed)
    return output_path, embed


def main():
    import tkinter as tk
    from tkinter import filedialog, messagebox
    root = tk.Tk()
    root.withdraw()
    root.update()
    folder = filedialog.askdirectory(title='選擇頻道名稱資料夾')
    root.update()
    if not folder:
        messagebox.showinfo('已取消', '未選擇資料夾。')
        return
    try:
        output_path, embed = convert_folder(folder)
        note = '' if embed else '\n\n圖片以相對路徑引用頻道資料夾中的檔案。\n請將此 HTML 與頻道資料夾放在同一層，不要單獨搬動。'
        messagebox.showinfo('完成', f'HTML 已生成：\n{output_path}{note}')
    except Exception as e:
        messagebox.showerror('錯誤', str(e))


if __name__ == '__main__':
    main()

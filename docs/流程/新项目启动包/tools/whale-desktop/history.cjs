'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const WORKTREE_ROOT = process.env.WHALE_WORKTREE_ROOT || 'D:\\roco-build';
const PROJECT_DIR = process.env.WHALE_PROJECT_DIR || path.join(WORKTREE_ROOT, 'lead');
const OUT_DIR = path.join(WORKTREE_ROOT, '_history-briefs');

const ROLE_META = {
  lead: { name: '星星', role: '小老大', color: '#7c3aed', bg: '#f5f3ff' },
  'slot-1': { name: '糯糯', role: '后端·数据', color: '#2563eb', bg: '#eff6ff' },
  'slot-2': { name: '芙芙', role: '集市·积分', color: '#d97706', bg: '#fffbeb' },
  'slot-3': { name: '柔柔', role: '蛋仓·家园', color: '#db2777', bg: '#fdf2f8' },
  'slot-4': { name: '月月', role: '视觉·交互', color: '#7c3aed', bg: '#f5f3ff' },
  'slot-5': { name: '妙妙', role: '体验·提速', color: '#0d9488', bg: '#f0fdfa' },
  'slot-6': { name: '奈奈', role: '测试·质检', color: '#ea580c', bg: '#fff7ed' },
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toFileUrl(absPath) {
  return 'file:///' + String(absPath).replace(/\\/g, '/').replace(/ /g, '%20');
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function collectDocsHistory(projectDir) {
  const results = [];
  const roots = [
    { dir: path.join(projectDir, 'docs', 'archive'), kind: '归档记录' },
    { dir: path.join(projectDir, 'docs', '经验'), kind: '经验沉淀' },
    { dir: path.join(projectDir, 'docs', '任务卡'), kind: '任务卡' },
    { dir: path.join(projectDir, 'docs', '汇报'), kind: '汇报交接' },
    { dir: path.join(projectDir, 'docs', '资讯'), kind: 'AI日报' },
  ];

  function walk(dir, kind, depth) {
    if (depth > 3 || !fs.existsSync(dir)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, kind, depth + 1);
      } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.md')) {
        let mtime = '';
        let title = ent.name.replace(/\.md$/i, '');
        let day = '';
        const dm = ent.name.match(/(20\d{2}-\d{2}-\d{2})/);
        if (dm) day = dm[1];
        try {
          const st = fs.statSync(full);
          mtime = st.mtime.toISOString().slice(0, 10);
          if (!day) day = mtime;
          const head = fs.readFileSync(full, 'utf8').slice(0, 800);
          const hm = head.match(/^#\s+(.+)$/m) || head.match(/^title\s*:\s*["']?(.+?)["']?\s*$/m);
          if (hm && hm[1].trim()) title = hm[1].trim();
        } catch {}
        results.push({
          kind,
          day: day || '未知日期',
          title,
          relPath: path.relative(projectDir, full).replace(/\\/g, '/'),
          fileUrl: toFileUrl(full),
        });
      }
    }
  }

  for (const r of roots) walk(r.dir, r.kind, 0);
  results.sort((a, b) => (b.day || '').localeCompare(a.day || '') || a.title.localeCompare(b.title));
  return results.slice(0, 120);
}

function readGitCommits(projectDir, focusDay) {
  return new Promise((resolve) => {
    const args = focusDay && focusDay !== 'all'
      ? ['log', `--since=${focusDay} 00:00:00`, `--until=${focusDay} 23:59:59`, '--no-merges', '--pretty=format:%h|%ad|%s', '--date=format:%Y-%m-%d %H:%M', '-n', '80']
      : ['log', '--since=14 days ago', '--no-merges', '--pretty=format:%h|%ad|%s', '--date=format:%Y-%m-%d %H:%M', '-n', '120'];
    execFile('git', args, { cwd: projectDir, timeout: 5000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const rows = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split('|');
          const sha = parts[0] || '';
          const dt = parts[1] || '';
          const msg = parts.slice(2).join('|').trim();
          const day = dt.slice(0, 10);
          const time = dt.slice(11, 16);
          return { sha, day, time, msg };
        });
      resolve(rows);
    });
  });
}

function collectDeliveriesByDay(focusDay) {
  const stats = readJsonSafe(path.join(WORKTREE_ROOT, '_worker-stats.json')) || {};
  const list = [];

  function pushItems(roleKey, entry) {
    if (!entry || !Array.isArray(entry.items)) return;
    const meta = ROLE_META[roleKey] || { name: roleKey, role: '', color: '#2563eb', bg: '#eff6ff' };
    for (const it of entry.items) {
      if (!it) continue;
      const day = (typeof it === 'object' && it.day) ? String(it.day) : '未标日期';
      const text = (typeof it === 'string' ? it : String(it.text || '')).trim();
      if (!text) continue;
      if (focusDay && focusDay !== 'all' && day !== focusDay) continue;
      list.push({ day, roleKey, name: meta.name, role: meta.role, color: meta.color, bg: meta.bg, text });
    }
  }

  pushItems('lead', stats.lead);
  const workers = stats.workers || {};
  for (const key of Object.keys(workers)) pushItems(key, workers[key]);
  list.sort((a, b) => b.day.localeCompare(a.day));
  return list;
}

async function generateHistoryHtml(focusDay) {
  const safeDay = (focusDay && /^\d{4}-\d{2}-\d{2}$/.test(focusDay)) ? focusDay : 'all';
  const [deliveries, commits] = await Promise.all([
    Promise.resolve(collectDeliveriesByDay(safeDay)),
    readGitCommits(PROJECT_DIR, safeDay),
  ]);
  const allDocs = collectDocsHistory(PROJECT_DIR);
  const docs = safeDay === 'all'
    ? allDocs
    : allDocs.filter((d) => d.day === safeDay).concat(allDocs.filter((d) => d.day !== safeDay).slice(0, 20));

  const titleText = safeDay === 'all' ? '项目历史交付与档案中心' : `历史交付详情 · ${safeDay}`;
  const payload = JSON.stringify({ focusDay: safeDay, deliveries, docs, commits }).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(titleText)}</title>
<style>
  :root { --navy:#203170; --soft:#4b6199; --muted:#7c8fb5; --bg:#f4f7ff; --card:#ffffff; --bd:#dce6fa; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:"Microsoft YaHei UI","PingFang SC",system-ui,sans-serif; background:var(--bg); color:#1e293b; }
  .wrap { max-width:960px; margin:0 auto; padding:24px 18px 48px; }
  .hero { background:#fff; border:2px solid var(--navy); border-radius:20px; padding:18px 20px; box-shadow:0 8px 24px rgba(32,49,112,.08); }
  .hero-top { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
  h1 { margin:0; font-size:20px; color:var(--navy); }
  .meta { font-size:13px; color:var(--muted); margin-top:4px; }
  .search-row { margin-top:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
  .search-inp { flex:1; min-width:220px; padding:9px 14px; border-radius:12px; border:1.5px solid #bfd2f5; font-size:14px; outline:none; }
  .search-inp:focus { border-color:var(--navy); }
  .pills { display:flex; gap:6px; flex-wrap:wrap; }
  .pill { padding:6px 12px; border-radius:999px; border:1.5px solid var(--bd); background:#fff; color:var(--soft); font-size:13px; font-weight:700; cursor:pointer; }
  .pill.active { background:var(--navy); border-color:var(--navy); color:#fff; }
  .sec { margin-top:18px; background:#fff; border:1.5px solid var(--bd); border-radius:16px; padding:16px 18px; }
  .sec-hd { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }
  .sec-hd h2 { margin:0; font-size:16px; color:var(--navy); }
  .cnt { font-size:12px; font-weight:700; color:#2563eb; background:#eff6ff; padding:2px 9px; border-radius:999px; }
  .list { display:flex; flex-direction:column; gap:8px; }
  .item { padding:10px 12px; border-radius:11px; background:#f8faff; border:1px solid #e6eefc; display:flex; align-items:flex-start; gap:10px; }
  .badge { flex:none; padding:2px 8px; border-radius:999px; font-size:12px; font-weight:800; white-space:nowrap; }
  .day { flex:none; font-size:12px; font-weight:700; color:var(--muted); white-space:nowrap; margin-top:2px; }
  .txt { flex:1; min-width:0; font-size:14px; line-height:1.5; word-break:break-word; }
  .sub { font-size:12px; color:var(--muted); margin-top:2px; }
  a.doc-link { color:#2563eb; text-decoration:none; font-weight:700; }
  a.doc-link:hover { text-decoration:underline; }
  .empty { text-align:center; padding:18px; color:var(--muted); font-size:13px; }
  .hidden { display:none !important; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="hero-top">
      <div>
        <h1>${esc(titleText)}</h1>
        <div class="meta">生成时间：${esc(new Date().toLocaleString('zh-CN', { hour12: false }))} · 数据源：小鲸鱼账本 / 仓库归档文档 / Git 记录</div>
      </div>
    </div>
    <div class="search-row">
      <input id="q" class="search-inp" type="text" placeholder="搜索关键词（如：图鉴、日历、异色蛋、芙芙、2026-12-27）..." />
      <div class="pills" id="tabs">
        <button class="pill active" data-k="all">全部</button>
        <button class="pill" data-k="deliveries">角色交付</button>
        <button class="pill" data-k="docs">历史文档与任务</button>
        <button class="pill" data-k="commits">代码提交</button>
      </div>
    </div>
  </div>

  <section class="sec" id="secDeliveries">
    <div class="sec-hd"><h2>角色交付记录</h2><span class="cnt" id="cntD">0</span></div>
    <div class="list" id="listD"></div>
  </section>

  <section class="sec" id="secDocs">
    <div class="sec-hd"><h2>归档任务卡、经验与历史文档</h2><span class="cnt" id="cntDoc">0</span></div>
    <div class="list" id="listDoc"></div>
  </section>

  <section class="sec" id="secCommits">
    <div class="sec-hd"><h2>代码提交时间线</h2><span class="cnt" id="cntC">0</span></div>
    <div class="list" id="listC"></div>
  </section>
</div>
<script>
const DATA = ${payload};
let tab = 'all';
const $ = (id) => document.getElementById(id);
function h(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function render(){
  const kw = $('q').value.trim().toLowerCase();
  const match = (s) => !kw || String(s||'').toLowerCase().includes(kw);

  const dList = DATA.deliveries.filter(x => match(x.day+' '+x.name+' '+x.role+' '+x.text));
  $('cntD').textContent = dList.length + ' 项';
  $('listD').innerHTML = dList.length ? dList.map(x =>
    '<div class="item"><span class="day">'+h(x.day)+'</span><span class="badge" style="background:'+h(x.bg)+';color:'+h(x.color)+'">'+h(x.name)+'</span><div class="txt">'+h(x.text)+'</div></div>'
  ).join('') : '<div class="empty">没有匹配的角色交付记录</div>';

  const docList = DATA.docs.filter(x => match(x.day+' '+x.kind+' '+x.title+' '+x.relPath));
  $('cntDoc').textContent = docList.length + ' 份';
  $('listDoc').innerHTML = docList.length ? docList.map(x =>
    '<div class="item"><span class="day">'+h(x.day)+'</span><span class="badge" style="background:#eef2ff;color:#3730a3">'+h(x.kind)+'</span><div class="txt"><a class="doc-link" href="'+h(x.fileUrl)+'" target="_blank">'+h(x.title)+'</a><div class="sub">'+h(x.relPath)+'</div></div></div>'
  ).join('') : '<div class="empty">没有匹配的历史文档</div>';

  const cList = DATA.commits.filter(x => match(x.day+' '+x.sha+' '+x.msg));
  $('cntC').textContent = cList.length + ' 条';
  $('listC').innerHTML = cList.length ? cList.map(x =>
    '<div class="item"><span class="day">'+h(x.day)+' '+h(x.time)+'</span><span class="badge" style="background:#f1f5f9;color:#475569">'+h(x.sha)+'</span><div class="txt">'+h(x.msg)+'</div></div>'
  ).join('') : '<div class="empty">没有匹配的代码提交</div>';

  $('secDeliveries').classList.toggle('hidden', tab !== 'all' && tab !== 'deliveries');
  $('secDocs').classList.toggle('hidden', tab !== 'all' && tab !== 'docs');
  $('secCommits').classList.toggle('hidden', tab !== 'all' && tab !== 'commits');
}
$('q').addEventListener('input', render);
$('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if (!btn) return;
  tab = btn.dataset.k;
  for (const el of $('tabs').querySelectorAll('.pill')) el.classList.toggle('active', el === btn);
  render();
});
render();
</script>
</body>
</html>`;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fileName = safeDay === 'all' ? '历史档案中心.html' : `历史交付详情-${safeDay}.html`;
  const outPath = path.join(OUT_DIR, fileName);
  fs.writeFileSync(outPath, html, 'utf8');
  return outPath;
}

module.exports = { generateHistoryHtml };

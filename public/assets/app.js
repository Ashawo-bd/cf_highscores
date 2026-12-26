// language: JavaScript, file: cf-highscores/public/assets/app.js, lines: 1015
'use strict';

/* ============================================================================
 * CHESSBOT HIGHS CORES — SHARED FRONTEND APP
 * File: cf-highscores/public/assets/app.js
 * Sections:
 *   A. Constants & API endpoints
 *   B. DOM helpers
 *   C. Formatting utilities
 *   D. Fetch + error handling
 *   E. Toast / status helpers
 *   F. Leaderboard page controller
 *   G. Profile page controller
 *   H. Game viewer controller
 *   I. Roster reference data
 *   J. Keyboard shortcuts
 *   K. Boot dispatcher
 * ==========================================================================*/

/* ---------- A. Constants & API endpoints ---------- */
const API_BASE = '/api';
const ENDPOINTS = {
  health: '/health',
  leaderboard: '/leaderboard',
  profile: (id) => `/profile/${encodeURIComponent(id)}`,
  game: (id) => `/games/${encodeURIComponent(id)}`,
};

const ROSTER = [
  { name: 'LORD ASH', tier: 'boss', skill: 25, eloDisplay: 0, eloExcluded: true, glyph: '♔' },
  { name: 'Pawn Breaker', tier: 'beginner', skill: 3, glyph: '♙' },
  { name: 'Knight Errant', tier: 'beginner', skill: 3, glyph: '♘' },
  { name: "Bishop's Shadow", tier: 'beginner', skill: 3, glyph: '♗' },
  { name: 'Rook Havoc', tier: 'rival', skill: 10, glyph: '♖' },
  { name: "Queen's Gambit", tier: 'rival', skill: 10, glyph: '♕' },
  { name: "King's Bane", tier: 'rival', skill: 10, glyph: '♔' },
  { name: 'Silent Pawn', tier: 'rival', skill: 10, glyph: '♙' },
  { name: 'The Endgame', tier: 'god', skill: 18, glyph: '♚' },
  { name: 'Checkmate Sovereign', tier: 'god', skill: 18, glyph: '♛' },
  { name: 'Stockfish — Iron', tier: 'tier A', skill: 22, glyph: '♜' },
  { name: 'Stockfish — Void', tier: 'tier B', skill: 25, glyph: '♝' },
];

const TIME_CONTROLS = ['3+0', '5+0', '5+3'];

const COLORS = {
  danger: 'var(--danger)',
  ok: 'var(--accent-2)',
  muted: 'var(--ink-2)',
};

/* ---------- B. DOM helpers ---------- */
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}
function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
function show(node) { if (node) node.classList.remove('hidden'); }
function hide(node) { if (node) node.classList.add('hidden'); }

/* ---------- C. Formatting utilities ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
function fmtTime(ms) {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
}
function fmtShortTime(ms) {
  if (!ms) return '—';
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString();
}
function fmtDelta(n) {
  const num = Number(n) || 0;
  return (num >= 0 ? '+' : '') + num;
}
function initials(name) {
  const s = String(name || '?').trim();
  if (!s) return '?';
  const parts = s.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
function streakClass(n) {
  if (n > 0) return 'positive';
  if (n < 0) return 'negative';
  return '';
}
function streakLabel(n) {
  if (n > 0) return '+' + n;
  return String(n || 0);
}
function safeDisplayName(p) {
  if (!p) return 'Player';
  return p.display_name || ('Player-' + String(p.telegram_id || '').slice(-4));
}

/* ---------- D. Fetch + error handling ---------- */
async function fetchJson(path, options = {}) {
  const url = path.startsWith('http') ? path : API_BASE + path;
  const res = await fetch(url, {
    ...options,
    headers: { Accept: 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}${text ? ': ' + text.slice(0, 120) : ''}`);
  }
  return res.json();
}
async function fetchLeaderboard({ limit = 100, character = '' } = {}) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (character) qs.set('character', character);
  return fetchJson(`${ENDPOINTS.leaderboard}?${qs.toString()}`);
}
async function fetchProfile(id) {
  return fetchJson(ENDPOINTS.profile(id));
}
async function fetchGame(id) {
  return fetchJson(ENDPOINTS.game(id));
}

/* ---------- E. Toast / status helpers ---------- */
function setStatus(selectorOrEl, msg, kind = 'muted') {
  const target = typeof selectorOrEl === 'string' ? $(selectorOrEl) : selectorOrEl;
  if (!target) return;
  target.textContent = msg;
  target.style.color = COLORS[kind] || COLORS.muted;
}
function toast(msg, kind = 'muted') {
  let box = $('#toast-box');
  if (!box) {
    box = el('div', { id: 'toast-box', style: 'position:fixed;right:16px;bottom:16px;z-index:99;display:flex;flex-direction:column;gap:8px' });
    document.body.appendChild(box);
  }
  const t = el('div', {
    text: msg,
    style: `background:#14141c;border:1px solid #262636;color:${COLORS[kind] || COLORS.muted};padding:10px 14px;border-radius:10px;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.45)`,
  });
  box.appendChild(t);
  setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 3200);
}

/* ---------- F. Leaderboard page controller ---------- */
const LeaderboardController = {
  autoTimer: null,
  autoOn: false,
  init() {
    const refresh = $('#refresh');
    const autoBtn = $('#auto-refresh');
    const charFilter = $('#char-filter');
    const limit = $('#limit');
    if (refresh) refresh.addEventListener('click', () => this.load());
    if (autoBtn) autoBtn.addEventListener('click', () => this.toggleAuto());
    if (charFilter) charFilter.addEventListener('change', () => this.load());
    if (limit) limit.addEventListener('change', () => this.load());
    this.load();
  },
  toggleAuto() {
    this.autoOn = !this.autoOn;
    const btn = $('#auto-refresh');
    if (btn) {
      btn.textContent = 'Auto: ' + (this.autoOn ? 'on' : 'off');
      btn.setAttribute('aria-pressed', String(this.autoOn));
    }
    if (this.autoOn) {
      this.autoTimer = setInterval(() => this.load(), 30000);
    } else if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
  },
  renderStats(rows) {
    const n = rows.length;
    const top = n ? rows[0].elo : '—';
    let best = 0;
    for (const r of rows) {
      if ((r.best_streak || 0) > best) best = r.best_streak || 0;
    }
    const elPlayers = $('#stat-players');
    const elTop = $('#stat-top-elo');
    const elBest = $('#stat-best-streak');
    if (elPlayers) elPlayers.textContent = n || '0';
    if (elTop) elTop.textContent = top;
    if (elBest) elBest.textContent = best || '0';
  },
  renderTable(rows) {
    const body = $('#lb-body');
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="9">no players yet — play a PvP game in the bot</td></tr>';
      return;
    }
    body.innerHTML = rows.map((r) => {
      const cls = r.rank === 1 ? 'r1' : r.rank === 2 ? 'r2' : r.rank === 3 ? 'r3' : '';
      return (
        `<tr class="${cls}">` +
        `<td class="rank">${r.rank}</td>` +
        `<td class="player"><span class="name">${esc(safeDisplayName(r))}</span>` +
        (r.username ? `<span class="handle">@${esc(r.username)}</span>` : '') +
        `</td>` +
        `<td class="elo">${r.elo}</td>` +
        `<td class="win">${r.wins || 0}</td>` +
        `<td class="loss">${r.losses || 0}</td>` +
        `<td class="draw">${r.draws || 0}</td>` +
        `<td class="streak ${streakClass(r.streak)}">${streakLabel(r.streak)}</td>` +
        `<td>${r.best_streak || 0}</td>` +
        `<td class="actions"><a href="/profile.html?id=${encodeURIComponent(r.telegram_id)}">view</a></td>` +
        `</tr>`
      );
    }).join('');
  },
  renderCards(rows) {
    const wrap = $('#lb-cards');
    if (!wrap) return;
    if (!rows.length) {
      wrap.innerHTML = '<div class="card-row"><div class="rk">—</div><div class="who"><div class="name">no players yet</div></div><div class="elo">—</div></div>';
      return;
    }
    wrap.innerHTML = rows.map((r) => {
      const cls = r.rank === 1 ? 'r1' : r.rank === 2 ? 'r2' : r.rank === 3 ? 'r3' : '';
      return (
        `<a class="card-row ${cls}" href="/profile.html?id=${encodeURIComponent(r.telegram_id)}" style="text-decoration:none;color:inherit">` +
        `<div class="rk">${r.rank}</div>` +
        `<div class="who"><div class="name">${esc(safeDisplayName(r))}</div>` +
        `<div class="meta">W${r.wins || 0} L${r.losses || 0} D${r.draws || 0}</div></div>` +
        `<div class="elo">${r.elo}</div>` +
        `</a>`
      );
    }).join('');
  },
  async load() {
    setStatus('#status', 'loading…');
    const charFilter = ($('#char-filter') && $('#char-filter').value) || '';
    const limit = ($('#limit') && $('#limit').value) || '100';
    try {
      const data = await fetchLeaderboard({ limit, character: charFilter });
      const rows = data.leaderboard || [];
      this.renderStats(rows);
      this.renderTable(rows);
      this.renderCards(rows);
      setStatus('#status', `${rows.length} players · updated ${fmtShortTime(Date.now())}`, 'ok');
    } catch (err) {
      const body = $('#lb-body');
      if (body) body.innerHTML = `<tr class="empty-row"><td colspan="9">error: ${esc(err.message)}</td></tr>`;
      setStatus('#status', 'load failed', 'danger');
    }
  },
};

/* ---------- G. Profile page controller ---------- */
const ProfileController = {
  init() {
    const params = new URLSearchParams(location.search);
    const pid = $('#pid');
    const load = $('#load');
    if (pid && params.get('id')) {
      pid.value = params.get('id');
      this.load(params.get('id'));
    }
    if (load) load.addEventListener('click', () => this.load(pid ? pid.value.trim() : ''));
  },
  render(data) {
    const p = data.player || {};
    show($('#profile-card'));
    const name = safeDisplayName(p);
    if ($('#p-name')) $('#p-name').textContent = name;
    if ($('#p-avatar')) $('#p-avatar').textContent = initials(name);
    if ($('#p-meta')) {
      $('#p-meta').textContent =
        (p.username ? '@' + p.username + ' · ' : '') + 'ID ' + (p.telegram_id || '—');
    }
    if ($('#p-updated')) $('#p-updated').textContent = 'Updated ' + fmtTime(p.updated_at);
    if ($('#p-elo')) $('#p-elo').textContent = p.elo != null ? p.elo : '1200';
    if ($('#p-rec')) $('#p-rec').textContent = `W${p.wins || 0} L${p.losses || 0} D${p.draws || 0}`;
    if ($('#p-streak')) $('#p-streak').textContent = p.streak || 0;
    if ($('#p-best')) $('#p-best').textContent = p.best_streak || 0;

    const chars = data.characters || [];
    const charBody = $('#char-body');
    if (charBody) {
      charBody.innerHTML = chars.length
        ? chars.map((c) => {
            const pct = c.played ? Math.round((c.wins / c.played) * 100) : 0;
            return (
              `<tr><td>${esc(c.character_name)}</td><td>${c.played}</td>` +
              `<td class="positive">${c.wins}</td><td class="negative">${c.losses}</td>` +
              `<td>${c.draws}</td><td>${pct}%</td></tr>`
            );
          }).join('')
        : '<tr><td colspan="6" class="muted">no character history</td></tr>';
    }

    const games = data.recent_games || [];
    const gamesBody = $('#games-body');
    if (gamesBody) {
      gamesBody.innerHTML = games.length
        ? games.map((g) => (
            `<tr>` +
            `<td><a href="/game.html?id=${encodeURIComponent(g.game_id)}">${esc(g.game_id)}</a></td>` +
            `<td>${esc(g.white_name || g.white_id || '—')}</td>` +
            `<td>${esc(g.black_name || g.black_id || '—')}</td>` +
            `<td>${esc(g.result || '—')}${g.result_reason ? ' (' + esc(g.result_reason) + ')' : ''}</td>` +
            `<td>${esc(g.time_control || '—')}</td>` +
            `<td>${fmtTime(g.ended_at)}</td>` +
            `</tr>`
          )).join('')
        : '<tr><td colspan="6" class="muted">no recent games</td></tr>';
    }

    const elo = data.elo_history || [];
    const eloBody = $('#elo-body');
    if (eloBody) {
      eloBody.innerHTML = elo.length
        ? elo.map((e) => {
            const cls = e.delta >= 0 ? 'positive' : 'negative';
            return (
              `<tr><td>${fmtTime(e.created_at)}</td><td>${e.elo_before}</td>` +
              `<td>${e.elo_after}</td><td class="${cls}">${fmtDelta(e.delta)}</td>` +
              `<td>${e.game_id ? `<a href="/game.html?id=${encodeURIComponent(e.game_id)}">${esc(e.game_id)}</a>` : '—'}</td></tr>`
            );
          }).join('')
        : '<tr><td colspan="5" class="muted">no elo history</td></tr>';
    }
  },
  async load(id) {
    if (!id) { setStatus('#status', 'enter a player id', 'danger'); return; }
    setStatus('#status', 'loading…');
    try {
      const data = await fetchProfile(id);
      this.render(data);
      setStatus('#status', 'loaded', 'ok');
    } catch (err) {
      hide($('#profile-card'));
      setStatus('#status', 'not found: ' + err.message, 'danger');
    }
  },
};

/* ---------- H. Game viewer controller ---------- */
const GameController = {
  init() {
    const params = new URLSearchParams(location.search);
    const gid = $('#gid');
    const load = $('#load');
    if (gid && params.get('id')) {
      gid.value = params.get('id');
      this.load(params.get('id'));
    }
    if (load) load.addEventListener('click', () => this.load(gid ? gid.value.trim() : ''));
  },
  render(g) {
    show($('#game-card'));
    if ($('#g-title')) {
      $('#g-title').textContent =
        (g.white_name || g.white_id || 'White') + '  vs  ' + (g.black_name || g.black_id || 'Black');
    }
    if ($('#g-meta')) {
      $('#g-meta').textContent =
        'Game ' + g.game_id + ' · ' + (g.mode || 'pvp') + ' · ' + (g.time_control || '—') +
        ' · ended ' + fmtTime(g.ended_at);
    }
    const badges = [];
    if (g.result) badges.push(`<span class="badge result">${esc(g.result)}</span>`);
    if (g.result_reason) badges.push(`<span class="badge">${esc(g.result_reason)}</span>`);
    if (g.white_character) badges.push(`<span class="badge">W: ${esc(g.white_character)}</span>`);
    if (g.black_character) badges.push(`<span class="badge">B: ${esc(g.black_character)}</span>`);
    if ($('#g-badges')) $('#g-badges').innerHTML = badges.join('');

    const moves = g.moves || [];
    if ($('#g-moves')) {
      $('#g-moves').innerHTML = moves.length
        ? moves.map((m) => `<li>${esc(typeof m === 'string' ? m : JSON.stringify(m))}</li>`).join('')
        : '<li class="muted">no moves recorded</li>';
    }
    if ($('#g-pgn')) {
      $('#g-pgn').textContent = g.pgn || JSON.stringify(g.moves || [], null, 2);
    }
  },
  async load(id) {
    if (!id) { setStatus('#status', 'enter a game id', 'danger'); return; }
    setStatus('#status', 'loading…');
    try {
      const data = await fetchGame(id);
      this.render(data.game || {});
      setStatus('#status', 'loaded', 'ok');
    } catch (err) {
      hide($('#game-card'));
      setStatus('#status', 'not found: ' + err.message, 'danger');
    }
  },
};

/* ---------- I. Roster reference data ---------- */
function rosterNames() { return ROSTER.map((r) => r.name); }
function rosterByTier(tier) { return ROSTER.filter((r) => r.tier === tier); }
function rosterBoss() { return ROSTER.find((r) => r.tier === 'boss'); }
function rosterSkill(name) {
  const r = ROSTER.find((x) => x.name === name);
  return r ? r.skill : null;
}
function timeControlLabel(tc) {
  return TIME_CONTROLS.includes(tc) ? tc : 'unknown';
}

/* ---------- J. Keyboard shortcuts ---------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const pid = $('#pid');
    const gid = $('#gid');
    if (pid) pid.blur();
    if (gid) gid.blur();
  }
  if (e.key === 'r' && (e.ctrlKey || e.metaKey)) {
    // let browser handle reload
  }
});

/* ---------- K. Boot dispatcher ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'leaderboard') LeaderboardController.init();
  else if (page === 'profile') ProfileController.init();
  else if (page === 'game') GameController.init();
});

// Expose controllers for inline fallback scripts
window.ChessBotWeb = {
  LeaderboardController,
  ProfileController,
  GameController,
  ROSTER,
  TIME_CONTROLS,
  fetchLeaderboard,
  fetchProfile,
  fetchGame,
  esc,
  fmtTime,
};
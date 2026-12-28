// language: JavaScript, file: cf_highscores/public/assets/app.js, target: Cloudflare Pages
'use strict';

const API = '/api';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (ms) => (ms ? new Date(Number(ms)).toLocaleString() : '—');

function setStatus(sel, msg, kind = 'muted') {
  const el = $(sel);
  if (!el) return;
  el.textContent = msg;
  el.style.color = kind === 'error' ? '#ff6b6b' : kind === 'ok' ? '#1fa85a' : '#9a9ab0';
}

async function apiGet(path) {
  const res = await fetch(API + path, { headers: { Accept: 'application/json' } });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw new Error((data && data.error) ? data.error + ' ' + res.status : 'HTTP ' + res.status);
  return data;
}

async function loadLeaderboard() {
  const body = $('#lb-body');
  if (!body) return;
  setStatus('#status', 'loading…');
  const charFilter = ($('#char-filter') && $('#char-filter').value) || '';
  const limit = ($('#limit') && $('#limit').value) || '100';
  try {
    const qs = new URLSearchParams({ limit });
    if (charFilter) qs.set('character', charFilter);
    const data = await apiGet('/leaderboard?' + qs.toString());
    const rows = data.leaderboard || [];
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="9">no players yet — play a PvP game</td></tr>';
      setStatus('#status', '0 players', 'ok');
      return;
    }
    body.innerHTML = rows.map((r) => {
      const cls = r.rank === 1 ? 'r1' : r.rank === 2 ? 'r2' : r.rank === 3 ? 'r3' : '';
      const streakCls = r.streak > 0 ? 'positive' : r.streak < 0 ? 'negative' : 'muted';
      return `<tr class="${cls}">
        <td class="rank">${r.rank}</td>
        <td>${esc(r.display_name || 'Player')}${r.username ? ` <span class="muted">@${esc(r.username)}</span>` : ''}</td>
        <td class="elo">${r.elo}</td>
        <td class="win">${r.wins || 0}</td>
        <td class="loss">${r.losses || 0}</td>
        <td class="draw">${r.draws || 0}</td>
        <td class="${streakCls}">${r.streak > 0 ? '+' + r.streak : (r.streak || 0)}</td>
        <td>${r.best_streak || 0}</td>
        <td><a class="pill" href="/profile.html?id=${encodeURIComponent(r.telegram_id)}">view</a></td>
      </tr>`;
    }).join('');
    setStatus('#status', `${rows.length} players`, 'ok');
  } catch (err) {
    body.innerHTML = `<tr class="empty-row"><td colspan="9">error: ${esc(err.message)}</td></tr>`;
    setStatus('#status', 'load failed', 'error');
  }
}

async function loadProfile(id) {
  const card = $('#profile-card');
  if (!id) { setStatus('#status', 'enter player id', 'error'); return; }
  setStatus('#status', 'loading…');
  try {
    const data = await apiGet('/profile/' + encodeURIComponent(id));
    const p = data.player;
    if (!p) {
      card.classList.add('hidden');
      setStatus('#status', 'player not found yet (sync pending)', 'error');
      return;
    }
    card.classList.remove('hidden');
    const name = p.display_name || `Player-${String(p.telegram_id).slice(-4)}`;
    $('#p-name').textContent = name;
    $('#p-avatar').textContent = name.slice(0, 2).toUpperCase();
    $('#p-meta').textContent = (p.username ? '@' + p.username + ' · ' : '') + 'ID ' + p.telegram_id;
    $('#p-elo').textContent = p.elo ?? 1200;
    $('#p-rec').textContent = `W${p.wins || 0} L${p.losses || 0} D${p.draws || 0}`;
    $('#p-streak').textContent = p.streak ?? 0;
    $('#p-best').textContent = p.best_streak ?? 0;

    const chars = data.characters || [];
    $('#char-body').innerHTML = chars.length
      ? chars.map((c) => {
          const pct = c.played ? Math.round((c.wins / c.played) * 100) : 0;
          return `<tr><td>${esc(c.character_name)}</td><td>${c.played}</td><td class="positive">${c.wins}</td><td class="negative">${c.losses}</td><td>${c.draws}</td><td>${pct}%</td></tr>`;
        }).join('')
      : '<tr><td colspan="6" class="muted">no character history</td></tr>';

    const games = data.recent_games || [];
    $('#games-body').innerHTML = games.length
      ? games.map((g) => `<tr>
          <td><a class="pill" href="/game.html?id=${encodeURIComponent(g.game_id)}">${esc(g.game_id)}</a></td>
          <td>${esc(g.white_name || g.white_id || '—')}</td>
          <td>${esc(g.black_name || g.black_id || '—')}</td>
          <td>${esc(g.result || '—')}${g.result_reason ? ' (' + esc(g.result_reason) + ')' : ''}</td>
          <td>${esc(g.time_control || '—')}</td>
          <td>${fmt(g.ended_at)}</td>
        </tr>`).join('')
      : '<tr><td colspan="6" class="muted">no recent games</td></tr>';

    const elo = data.elo_history || [];
    $('#elo-body').innerHTML = elo.length
      ? elo.map((e) => {
          const cls = e.delta >= 0 ? 'positive' : 'negative';
          return `<tr><td>${fmt(e.created_at)}</td><td>${e.elo_before}</td><td>${e.elo_after}</td><td class="${cls}">${e.delta >= 0 ? '+' : ''}${e.delta}</td><td>${e.game_id ? `<a class="pill" href="/game.html?id=${encodeURIComponent(e.game_id)}">${esc(e.game_id)}</a>` : '—'}</td></tr>`;
        }).join('')
      : '<tr><td colspan="5" class="muted">no elo history</td></tr>';

    setStatus('#status', 'loaded', 'ok');
  } catch (err) {
    card.classList.add('hidden');
    setStatus('#status', 'error: ' + err.message, 'error');
  }
}

async function loadGame(id) {
  const card = $('#game-card');
  if (!id) { setStatus('#status', 'enter game id', 'error'); return; }
  setStatus('#status', 'loading…');
  try {
    const data = await apiGet('/games/' + encodeURIComponent(id));
    const g = data.game;
    if (!g) { setStatus('#status', 'not found', 'error'); card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    $('#g-title').textContent = `${g.white_name || g.white_id || 'White'} vs ${g.black_name || g.black_id || 'Black'}`;
    $('#g-meta').textContent = `${g.result || '—'}${g.result_reason ? ' · ' + g.result_reason : ''} · ${g.time_control || '—'} · ${fmt(g.ended_at)}`;
    const moves = g.moves || [];
    $('#g-moves').innerHTML = moves.length
      ? moves.map((m) => `<li>${esc(typeof m === 'string' ? m : JSON.stringify(m))}</li>`).join('')
      : '<li class="muted">no moves recorded</li>';
    $('#g-pgn').textContent = g.pgn || JSON.stringify(moves, null, 2);
    setStatus('#status', 'loaded', 'ok');
  } catch (err) {
    card.classList.add('hidden');
    setStatus('#status', 'error: ' + err.message, 'error');
  }
}

async function loadDiagnostics() {
  try {
    const d = await apiGet('/diagnostics');
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('#c-status', d.ok ? 'ONLINE' : 'DOWN');
    const st = $('#c-status');
    if (st) st.className = 'v ' + (d.ok ? 'positive' : 'negative');
    set('#c-players', d.db?.counts?.players ?? '—');
    set('#c-games', d.db?.counts?.games ?? '—');
    set('#c-elo', d.db?.counts?.elo_events ?? '—');
    set('#c-lat', (d.latency_ms ?? '—') + ' ms');
    set('#c-last', d.db?.last_game_ended_at ? new Date(d.db.last_game_ended_at).toLocaleString() : '—');
    const snap = $('#bot-snap');
    if (snap) snap.textContent = d.bot ? JSON.stringify(d.bot, null, 2) : 'no bot snapshot yet';
  } catch (err) {
    setStatus('#status', 'error: ' + err.message, 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'leaderboard') {
    if ($('#refresh')) $('#refresh').addEventListener('click', loadLeaderboard);
    if ($('#char-filter')) $('#char-filter').addEventListener('change', loadLeaderboard);
    if ($('#limit')) $('#limit').addEventListener('change', loadLeaderboard);
    loadLeaderboard();
  } else if (page === 'profile') {
    const params = new URLSearchParams(location.search);
    if ($('#pid') && params.get('id')) $('#pid').value = params.get('id');
    if ($('#load')) $('#load').addEventListener('click', () => loadProfile($('#pid').value.trim()));
    if (params.get('id')) loadProfile(params.get('id'));
  } else if (page === 'game') {
    const params = new URLSearchParams(location.search);
    if ($('#gid') && params.get('id')) $('#gid').value = params.get('id');
    if ($('#load')) $('#load').addEventListener('click', () => loadGame($('#gid').value.trim()));
    if (params.get('id')) loadGame(params.get('id'));
  } else if (page === 'diagnostics') {
    loadDiagnostics();
    setInterval(loadDiagnostics, 5000);
  }
});

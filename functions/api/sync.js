// language: JavaScript, file: cf-highscores/functions/api/sync.js, target: Cloudflare Pages Functions
// POST /api/sync — auth via _middleware.js X-Sync-Secret

const MAX_MOVES = 500;
const MAX_TEXT = 4096;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function clampText(v, max = MAX_TEXT) {
  if (v == null) return null;
  return String(v).slice(0, max);
}

function normalizeMoves(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_MOVES).map((m) => (typeof m === 'string' ? m.slice(0, 240) : m));
}

function normalizeGame(g) {
  if (!g || !g.game_id) return null;
  const now = Date.now();
  return {
    game_id: clampText(g.game_id, 64),
    join_code: clampText(g.join_code, 16),
    white_id: clampText(g.white_id, 64),
    black_id: clampText(g.black_id, 64),
    white_name: clampText(g.white_name, 128),
    black_name: clampText(g.black_name, 128),
    white_character: clampText(g.white_character, 64),
    black_character: clampText(g.black_character, 64),
    mode: clampText(g.mode || 'pvp', 16),
    time_control: clampText(g.time_control || '5+0', 16),
    result: clampText(g.result, 32),
    result_reason: clampText(g.result_reason, 32),
    pgn: clampText(g.pgn, 8192),
    moves: normalizeMoves(g.moves),
    started_at: Number(g.started_at) || now,
    ended_at: Number(g.ended_at) || now,
  };
}

function normalizePlayer(p) {
  if (!p || !p.telegram_id) return null;
  return {
    telegram_id: clampText(p.telegram_id, 64),
    display_name: clampText(p.display_name || 'Player', 128),
    username: clampText(p.username, 64),
    elo: Number.isFinite(Number(p.elo)) ? Math.max(0, Math.floor(Number(p.elo))) : 1200,
    wins: Math.max(0, Number(p.wins) || 0),
    losses: Math.max(0, Number(p.losses) || 0),
    draws: Math.max(0, Number(p.draws) || 0),
    streak: Number(p.streak) || 0,
    best_streak: Math.max(0, Number(p.best_streak) || 0),
    created_at: Number(p.created_at) || Date.now(),
  };
}

function normalizeElo(e) {
  if (!e || !e.telegram_id) return null;
  return {
    telegram_id: clampText(e.telegram_id, 64),
    game_id: clampText(e.game_id, 64),
    elo_before: Number(e.elo_before) || 0,
    elo_after: Number(e.elo_after) || 0,
    delta: Number(e.delta) || 0,
    created_at: Number(e.created_at) || Date.now(),
  };
}

function normalizeCharStat(c) {
  if (!c || !c.telegram_id || !c.character_name) return null;
  return {
    telegram_id: clampText(c.telegram_id, 64),
    character_name: clampText(c.character_name, 64),
    played: Math.max(0, Number(c.played) || 0),
    wins: Math.max(0, Number(c.wins) || 0),
    losses: Math.max(0, Number(c.losses) || 0),
    draws: Math.max(0, Number(c.draws) || 0),
  };
}

async function upsertGame(db, g) {
  const now = Date.now();
  await db.prepare(`
    INSERT INTO games (
      game_id, join_code, white_id, black_id, white_name, black_name,
      white_character, black_character, mode, time_control, result,
      result_reason, pgn, moves_json, started_at, ended_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(game_id) DO UPDATE SET
      join_code=excluded.join_code, white_id=excluded.white_id, black_id=excluded.black_id,
      white_name=excluded.white_name, black_name=excluded.black_name,
      white_character=excluded.white_character, black_character=excluded.black_character,
      mode=excluded.mode, time_control=excluded.time_control,
      result=excluded.result, result_reason=excluded.result_reason,
      pgn=excluded.pgn, moves_json=excluded.moves_json, ended_at=excluded.ended_at
  `).bind(
    g.game_id, g.join_code, g.white_id, g.black_id, g.white_name, g.black_name,
    g.white_character, g.black_character, g.mode, g.time_control, g.result,
    g.result_reason, g.pgn, JSON.stringify(g.moves || []), g.started_at || now, g.ended_at || now
  ).run();
}

async function upsertPlayer(db, p) {
  const now = Date.now();
  await db.prepare(`
    INSERT INTO players (
      telegram_id, display_name, username, elo, wins, losses, draws,
      streak, best_streak, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      display_name=excluded.display_name, username=excluded.username,
      elo=excluded.elo, wins=excluded.wins, losses=excluded.losses,
      draws=excluded.draws, streak=excluded.streak,
      best_streak=MAX(players.best_streak, excluded.best_streak),
      updated_at=excluded.updated_at
  `).bind(
    p.telegram_id, p.display_name, p.username, p.elo, p.wins, p.losses, p.draws,
    p.streak, p.best_streak, p.created_at || now, now
  ).run();
}

async function insertElo(db, e) {
  await db.prepare(`
    INSERT INTO elo_history (telegram_id, game_id, elo_before, elo_after, delta, created_at)
    VALUES (?,?,?,?,?,?)
  `).bind(e.telegram_id, e.game_id, e.elo_before, e.elo_after, e.delta, e.created_at).run();
}

async function upsertCharStat(db, c) {
  await db.prepare(`
    INSERT INTO character_stats (telegram_id, character_name, played, wins, losses, draws)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(telegram_id, character_name) DO UPDATE SET
      played=character_stats.played + excluded.played,
      wins=character_stats.wins + excluded.wins,
      losses=character_stats.losses + excluded.losses,
      draws=character_stats.draws + excluded.draws
  `).bind(c.telegram_id, c.character_name, c.played, c.wins, c.losses, c.draws).run();
}

async function storeDiagnostics(db, diag) {
  const compact = {
    runtime: diag.runtime || null,
    hub: diag.hub ? {
      counters: diag.hub.counters || {},
      gauges: diag.hub.gauges || {},
      latencies: diag.hub.latencies || {},
      errors: diag.hub.errors || {},
    } : null,
    manager: diag.manager || null,
    spectate: diag.spectate || null,
    sync: diag.sync || null,
    engine: diag.engine || null,
    generated_at: diag.generated_at || Date.now(),
    received_at: Date.now(),
  };
  const raw = JSON.stringify(compact);
  await db.prepare(`
    INSERT INTO meta (key, value) VALUES ('last_diagnostics', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).bind(raw.slice(0, 16000)).run();
}

export async function onRequestPost({ request, env }) {
  let payload;
  try { payload = await request.json(); }
  catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  if (!payload || typeof payload !== 'object') return json({ ok: false, error: 'empty_payload' }, 400);

  const db = env.DB;
  const out = { games: 0, players: 0, elo: 0, char_stats: 0, diagnostics: 0 };

  try {
    const g = normalizeGame(payload.game);
    if (g) { await upsertGame(db, g); out.games++; }
  } catch { /* continue */ }

  for (const raw of payload.players || []) {
    const p = normalizePlayer(raw);
    if (!p) continue;
    await upsertPlayer(db, p);
    out.players++;
  }

  for (const raw of payload.elo_history || []) {
    const e = normalizeElo(raw);
    if (!e) continue;
    await insertElo(db, e);
    out.elo++;
  }

  for (const raw of payload.character_stats || []) {
    const c = normalizeCharStat(raw);
    if (!c) continue;
    await upsertCharStat(db, c);
    out.char_stats++;
  }

  if (payload.diagnostics) {
    try {
      await storeDiagnostics(db, payload.diagnostics);
      out.diagnostics = 1;
    } catch { /* non-fatal */ }
  }

  return json({ ok: true, results: out });
}

export async function onRequest(context) {
  if (context.request.method === 'POST') return onRequestPost(context);
  return json({ error: 'method_not_allowed', allow: 'POST' }, 405);
}
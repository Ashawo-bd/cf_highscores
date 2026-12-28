// language: JavaScript, file: cf-highscores/functions/api/sync.js, target: Cloudflare Pages Functions
const MAX_BODY = 32768;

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

function clampStr(v, max = 2048) {
  if (v == null) return null;
  return String(v).slice(0, max);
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
    clampStr(g.game_id, 64), clampStr(g.join_code, 16), clampStr(g.white_id, 64), clampStr(g.black_id, 64),
    clampStr(g.white_name, 128), clampStr(g.black_name, 128),
    clampStr(g.white_character, 64), clampStr(g.black_character, 64),
    clampStr(g.mode || 'pvp', 16), clampStr(g.time_control || '5+0', 16),
    clampStr(g.result, 32), clampStr(g.result_reason, 32),
    clampStr(g.pgn, 8192), JSON.stringify((g.moves || []).slice(0, 400)),
    Number(g.started_at) || now, Number(g.ended_at) || now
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
    clampStr(p.telegram_id, 64), clampStr(p.display_name || 'Player', 128), clampStr(p.username, 64),
    Number.isFinite(Number(p.elo)) ? Math.floor(Number(p.elo)) : 1200,
    Number(p.wins) || 0, Number(p.losses) || 0, Number(p.draws) || 0,
    Number(p.streak) || 0, Number(p.best_streak) || 0,
    Number(p.created_at) || now, now
  ).run();
}

async function insertElo(db, e) {
  await db.prepare(`
    INSERT INTO elo_history (telegram_id, game_id, elo_before, elo_after, delta, created_at)
    VALUES (?,?,?,?,?,?)
  `).bind(
    clampStr(e.telegram_id, 64), clampStr(e.game_id, 64),
    Number(e.elo_before) || 0, Number(e.elo_after) || 0, Number(e.delta) || 0,
    Number(e.created_at) || Date.now()
  ).run();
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
  `).bind(
    clampStr(c.telegram_id, 64), clampStr(c.character_name, 64),
    Number(c.played) || 0, Number(c.wins) || 0, Number(c.losses) || 0, Number(c.draws) || 0
  ).run();
}

async function storeDiagnostics(db, d) {
  const compact = {
    uptime_s: d.uptime_s || 0,
    rss_mb: d.rss_mb || 0,
    loop_lag: d.loop_lag || 0,
    activeGames: d.activeGames || 0,
    engineReady: Boolean(d.engineReady),
    syncSent: d.syncSent || 0,
    syncFailed: d.syncFailed || 0,
    syncQueued: d.syncQueued || 0,
    generated_at: d.generated_at || Date.now(),
    received_at: Date.now(),
  };
  await db.prepare(`
    INSERT INTO meta (key, value) VALUES ('last_diagnostics', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).bind(JSON.stringify(compact).slice(0, 8000)).run();
}

export async function onRequestPost({ request, env }) {
  const secret = request.headers.get('X-Sync-Secret') || '';
  const expected = env.SYNC_SECRET || '';
  if (!expected) return json({ ok: false, error: 'server_misconfigured', description: 'SYNC_SECRET not set in Cloudflare env' }, 500);
  if (!secret || secret !== expected) return json({ ok: false, error: 'unauthorized', description: 'invalid X-Sync-Secret' }, 401);

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > MAX_BODY) {
    return json({ ok: false, error: 'payload_too_large', description: `body ${contentLength} > ${MAX_BODY}` }, 413);
  }

  let payload;
  try {
    payload = await request.json();
  } catch (err) {
    return json({ ok: false, error: 'invalid_json', description: err && err.message ? err.message : 'bad json' }, 400);
  }
  if (!payload || typeof payload !== 'object') {
    return json({ ok: false, error: 'empty_payload' }, 400);
  }
  if (!env.DB) {
    return json({ ok: false, error: 'db_unavailable', description: 'D1 binding DB missing' }, 503);
  }

  const db = env.DB;
  const out = { games: 0, players: 0, elo: 0, char_stats: 0, diagnostics: 0 };
  const errors = [];

  if (payload.game && payload.game.game_id) {
    try { await upsertGame(db, payload.game); out.games++; }
    catch (err) { errors.push('game: ' + (err.message || String(err))); }
  }
  for (const raw of payload.players || []) {
    if (!raw || !raw.telegram_id) continue;
    try { await upsertPlayer(db, raw); out.players++; }
    catch (err) { errors.push('player: ' + (err.message || String(err))); }
  }
  for (const raw of payload.elo_history || []) {
    if (!raw || !raw.telegram_id) continue;
    try { await insertElo(db, raw); out.elo++; }
    catch (err) { errors.push('elo: ' + (err.message || String(err))); }
  }
  for (const raw of payload.character_stats || []) {
    if (!raw || !raw.telegram_id || !raw.character_name) continue;
    try { await upsertCharStat(db, raw); out.char_stats++; }
    catch (err) { errors.push('char: ' + (err.message || String(err))); }
  }
  if (payload.diagnostics) {
    try { await storeDiagnostics(db, payload.diagnostics); out.diagnostics = 1; }
    catch (err) { errors.push('diag: ' + (err.message || String(err))); }
  }

  if (errors.length && !out.games && !out.players && !out.elo && !out.char_stats && !out.diagnostics) {
    return json({ ok: false, error: 'write_failed', description: errors.join(' | ').slice(0, 300), results: out }, 500);
  }
  return json({ ok: true, results: out, errors: errors.length ? errors.slice(0, 5) : undefined });
}

export async function onRequest(context) {
  if (context.request.method === 'POST') return onRequestPost(context);
  return json({ error: 'method_not_allowed', allow: 'POST' }, 405);
}
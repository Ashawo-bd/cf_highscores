// language: JavaScript, file: cf-highscores/functions/api/profile/[id].js, target: Cloudflare Pages Functions
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Access-Control-Allow-Origin': '*',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

function sanitizeId(id) {
  if (!id) return '';
  return String(id).trim().replace(/[^0-9A-Za-z_\-]/g, '').slice(0, 64);
}

async function safeFirst(db, sql, params) {
  try {
    return await db.prepare(sql).bind(...params).first();
  } catch (err) {
    return { _error: err && err.message ? err.message : String(err) };
  }
}

async function safeAll(db, sql, params) {
  try {
    const res = await db.prepare(sql).bind(...params).all();
    return { rows: (res && res.results) || [] };
  } catch (err) {
    return { rows: [], _error: err && err.message ? err.message : String(err) };
  }
}

export async function onRequestGet({ params, env }) {
  const id = sanitizeId(params && params.id);
  if (!id) return json({ ok: false, error: 'missing_id' }, 400);
  if (!env || !env.DB) {
    return json({
      ok: true,
      player: null,
      characters: [],
      elo_history: [],
      recent_games: [],
      warning: 'D1 binding DB not configured',
      generated_at: Date.now(),
    });
  }

  const db = env.DB;

  const playerRow = await safeFirst(
    db,
    'SELECT telegram_id, display_name, username, elo, wins, losses, draws, streak, best_streak, created_at, updated_at FROM players WHERE telegram_id = ?',
    [id]
  );

  const charactersRes = await safeAll(
    db,
    'SELECT character_name, played, wins, losses, draws FROM character_stats WHERE telegram_id = ? ORDER BY played DESC',
    [id]
  );

  const eloRes = await safeAll(
    db,
    'SELECT id, game_id, elo_before, elo_after, delta, created_at FROM elo_history WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 50',
    [id]
  );

  const gamesRes = await safeAll(
    db,
    `SELECT game_id, join_code, white_id, black_id, white_name, black_name,
            white_character, black_character, mode, time_control, result,
            result_reason, ended_at
     FROM games
     WHERE white_id = ? OR black_id = ?
     ORDER BY ended_at DESC LIMIT 25`,
    [id, id]
  );

  const player = playerRow && !playerRow._error ? playerRow : null;
  return json({
    ok: true,
    player,
    characters: charactersRes.rows,
    elo_history: eloRes.rows,
    recent_games: gamesRes.rows,
    generated_at: Date.now(),
  });
}

export async function onRequest(context) {
  if (context.request.method === 'GET') return onRequestGet(context);
  return json({ error: 'method_not_allowed', allow: 'GET' }, 405);
}
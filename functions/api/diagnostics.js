// language: JavaScript, file: cf-highscores/functions/api/diagnostics.js, target: Cloudflare Pages Functions
export async function onRequestGet({ request, env }) {
  const started = Date.now();
  let dbOk = false;
  let counts = {};
  let lastGameAt = null;
  let lastBotDiag = null;

  try {
    await env.DB.prepare('SELECT 1').first();
    dbOk = true;
    const p = await env.DB.prepare('SELECT COUNT(*) AS n FROM players').first();
    const g = await env.DB.prepare('SELECT COUNT(*) AS n FROM games').first();
    const e = await env.DB.prepare('SELECT COUNT(*) AS n FROM elo_history').first();
    const last = await env.DB.prepare('SELECT MAX(ended_at) AS t FROM games').first();
    const meta = await env.DB.prepare("SELECT value FROM meta WHERE key='last_diagnostics'").first();
    counts = { players: p?.n || 0, games: g?.n || 0, elo_events: e?.n || 0 };
    lastGameAt = last?.t || null;
    if (meta && meta.value) {
      try { lastBotDiag = JSON.parse(meta.value); } catch { lastBotDiag = null; }
    }
  } catch (err) {
    return Response.json({ ok: false, error: 'db_probe_failed', detail: err.message, time: Date.now() }, { status: 503 });
  }

  const cf = request && request.cf ? request.cf : {};
  return Response.json({
    ok: true,
    service: 'chessbot-highscores',
    edge: { colo: cf.colo || null, country: cf.country || null },
    db: { ok: dbOk, counts, last_game_ended_at: lastGameAt },
    bot: lastBotDiag,
    latency_ms: Date.now() - started,
    generated_at: Date.now(),
    dev: env.DEV_URL || 'https://t.me/ash_is_evil',
  });
}
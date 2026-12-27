// language: JavaScript, file: functions/api/health.js
export async function onRequestGet({ env }) {
  let dbOk = false;
  try {
    await env.DB.prepare('SELECT 1 AS x').first();
    dbOk = true;
  } catch { dbOk = false; }
  return Response.json({
    ok: true,
    service: 'chessbot-highscores',
    db: dbOk ? 'ok' : 'error',
    time: Date.now(),
    dev: env.DEV_URL || 'https://t.me/ash_is_evil',
  });
}
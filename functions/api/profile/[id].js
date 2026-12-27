// language: JavaScript, file: functions/api/profile/[id].js
export async function onRequestGet({ params, env }) {
  const id = params.id;
  if (!id) return Response.json({ error: 'missing id' }, { status: 400 });

  const player = await env.DB.prepare(
    'SELECT * FROM players WHERE telegram_id = ?'
  ).bind(id).first();
  if (!player) return Response.json({ error: 'not found' }, { status: 404 });

  const chars = await env.DB.prepare(
    'SELECT * FROM character_stats WHERE telegram_id = ? ORDER BY played DESC'
  ).bind(id).all();

  const history = await env.DB.prepare(
    'SELECT * FROM elo_history WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 50'
  ).bind(id).all();

  const recent = await env.DB.prepare(`
    SELECT game_id, white_id, black_id, white_name, black_name,
           white_character, black_character, result, result_reason,
           time_control, ended_at
    FROM games
    WHERE white_id = ? OR black_id = ?
    ORDER BY ended_at DESC LIMIT 25
  `).bind(id, id).all();

  return Response.json({
    ok: true,
    player,
    characters: chars.results || [],
    elo_history: history.results || [],
    recent_games: recent.results || [],
  });
}
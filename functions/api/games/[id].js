// language: JavaScript, file: functions/api/games/[id].js
export async function onRequestGet({ params, env }) {
  const id = params.id;
  if (!id) return Response.json({ error: 'missing id' }, { status: 400 });

  const game = await env.DB.prepare(
    'SELECT * FROM games WHERE game_id = ?'
  ).bind(id).first();
  if (!game) return Response.json({ error: 'not found' }, { status: 404 });

  let moves = [];
  try { moves = JSON.parse(game.moves_json || '[]'); } catch { moves = []; }
  return Response.json({ ok: true, game: { ...game, moves } });
}
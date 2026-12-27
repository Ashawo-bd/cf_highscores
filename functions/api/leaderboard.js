// language: JavaScript, file: functions/api/leaderboard.js
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 100));
  const character = url.searchParams.get('character');

  let rows;
  if (character) {
    const stmt = env.DB.prepare(`
      SELECT p.telegram_id, p.display_name, p.username, p.elo, p.wins, p.losses,
             p.draws, p.streak, p.best_streak, COALESCE(cs.played,0) AS char_played,
             COALESCE(cs.wins,0) AS char_wins
      FROM players p
      LEFT JOIN character_stats cs
        ON cs.telegram_id = p.telegram_id AND cs.character_name = ?
      WHERE p.telegram_id != 'LORD_ASH'
      ORDER BY p.elo DESC
      LIMIT ?
    `).bind(character, limit);
    rows = (await stmt.all()).results || [];
  } else {
    const stmt = env.DB.prepare(`
      SELECT telegram_id, display_name, username, elo, wins, losses, draws,
             streak, best_streak
      FROM players
      WHERE telegram_id != 'LORD_ASH'
      ORDER BY elo DESC
      LIMIT ?
    `).bind(limit);
    rows = (await stmt.all()).results || [];
  }

  const ranked = rows.map((r, i) => ({ rank: i + 1, ...r }));
  return Response.json({
    ok: true,
    count: ranked.length,
    leaderboard: ranked,
    generated_at: Date.now(),
  });
}
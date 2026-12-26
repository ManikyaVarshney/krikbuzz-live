/** Optional licensed live-cricket feed adapter (CricAPI-compatible currentMatches endpoint). */
export async function fetchActualMatches() {
  const key = process.env.CRICKET_API_KEY;
  if (!key) return { configured: false, matches: [], message: "Add CRICKET_API_KEY to .env to load official live matches." };
  const base = (process.env.CRICKET_API_BASE_URL || "https://api.cricapi.com/v1").replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/currentMatches?apikey=${encodeURIComponent(key)}&offset=0`, { signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.status && payload.status !== "success") throw new Error(payload.reason || "Provider rejected the request");
    const matches = (payload.data || []).map((m) => ({
      id: m.id, name: m.name || (m.teams || []).join(" vs "),
      teams: m.teams || [], status: m.status || "Status unavailable",
      venue: m.venue || "", date: m.date || "", matchType: m.matchType || "",
      score: m.score || [], teamInfo: m.teamInfo || [], source: "official-provider"
    }));
    return { configured: true, matches, fetchedAt: new Date().toISOString() };
  } catch (error) {
    return { configured: true, matches: [], error: `Live provider unavailable: ${error.message}` };
  }
}

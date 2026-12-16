// Relay (TURN) servers for online play. WebRTC connects players directly, but some networks (schools, offices,
// phone hotspots, strict routers) block that, and then the game traffic has to go through a relay.
// Set ONE of these in Cloudflare (Workers & Pages > pocket-arcade > Settings > Variables and secrets):
//   Cloudflare Realtime TURN:   CF_TURN_KEY_ID and CF_TURN_KEY_TOKEN  (Realtime > TURN Server > Create)
//   any other TURN service:      TURN_URLS (comma separated, e.g. turn:x:3478,turns:x:443?transport=tcp), TURN_USERNAME, TURN_CREDENTIAL
// With none set, this answers with no relays and the games use direct connections only.
export async function onRequestGet({ env }) {
  const json = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  try {
    if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_TOKEN) {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate`, {
        method: 'POST', headers: { authorization: `Bearer ${env.CF_TURN_KEY_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }),
      });
      if (r.ok) { const j = await r.json(); const s = j.iceServers; return json({ iceServers: Array.isArray(s) ? s : s ? [s] : [] }); }
    }
    if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL)
      return json({ iceServers: [{ urls: env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL }] });
  } catch (e) { /* fall through to no relays */ }
  return json({ iceServers: [] });
}

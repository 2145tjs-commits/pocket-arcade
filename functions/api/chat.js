// Relay for the arcade chat, for networks that block ntfy.sh directly.
// POST: forwards one small chat message to the public ntfy topic. GET ?since=: returns recent messages.
const TOPIC = 'https://ntfy.sh/pocket-arcade-tgs-chat-v2';
const CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };

export async function onRequestPost({ request }) {
  const body = await request.text();
  if (body.length > 600) return new Response('too long', { status: 413, headers: CORS });
  let d; try { d = JSON.parse(body); } catch { return new Response('bad', { status: 400, headers: CORS }); }
  if (!d || d.v !== 2 || typeof d.id !== 'string' || typeof d.n !== 'string') return new Response('bad', { status: 400, headers: CORS });
  const msg = JSON.stringify({ v: 2, id: d.id.slice(0, 24), n: d.n.slice(0, 16), ...(d.k === 'join' ? { k: 'join' } : { x: String(d.x || '').slice(0, 200) }) });
  const r = await fetch(TOPIC, { method: 'POST', body: msg });
  return new Response(r.ok ? 'ok' : 'upstream ' + r.status, { status: r.ok ? 200 : 502, headers: CORS });
}

export async function onRequestGet({ request }) {
  const since = (new URL(request.url).searchParams.get('since') || '12h').replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || '12h';
  const r = await fetch(`${TOPIC}/json?poll=1&since=${since}`);
  return new Response(r.ok ? await r.text() : '', { status: r.ok ? 200 : 502, headers: { ...CORS, 'content-type': 'application/x-ndjson' } });
}

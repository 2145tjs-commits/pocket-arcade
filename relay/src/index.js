// Pocket Arcade game relay. When a network blocks peer-to-peer (WebRTC) completely, the two players of a
// connection both open wss://<this worker>/r/<key>, where <key> comes from their connection fingerprints.
// Each key is one small room (a Durable Object) that pairs the two sockets and passes messages between them.
import { DurableObject } from 'cloudflare:workers';

export class Room extends DurableObject {
  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const socks = this.ctx.getWebSockets();
    if (socks.length >= 2) { for (const s of socks) try { s.close(1000, 'replaced'); } catch { /* gone */ } }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const now = this.ctx.getWebSockets();
    if (now.length === 2) for (const s of now) try { s.send('_up'); } catch { /* gone */ }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 65536) return;
    for (const s of this.ctx.getWebSockets()) if (s !== ws) try { s.send(msg); } catch { /* gone */ }
  }
  webSocketClose(ws) {
    for (const s of this.ctx.getWebSockets()) if (s !== ws) try { s.send('_down'); s.close(1000, 'peer left'); } catch { /* gone */ }
  }
  webSocketError(ws) { this.webSocketClose(ws); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/r\/([0-9a-f]{16,64})$/);
    if (!m) return new Response('Pocket Arcade relay is running.', { headers: { 'access-control-allow-origin': '*' } });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request);
  },
};

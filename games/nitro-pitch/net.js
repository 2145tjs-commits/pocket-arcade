// Peer-to-peer connections for Nitro Pitch online matches (WebRTC data channels).
// Players connect with one short game code: the free public PeerJS broker passes the connection setup between them,
// then all game traffic goes directly player to player. If the broker can't be reached, the long copy-paste codes still work.
// STUN finds a direct route; the free PeerJS TURN relays carry the game when routers block direct connections
const ICE = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:global.stun.twilio.com:3478'] },
  // relay for networks that block direct connections (ExpressTURN free plan)
  { urls: ['turn:free.expressturn.com:3478?transport=udp', 'turn:free.expressturn.com:3478?transport=tcp'], username: '000000002112854984', credential: 'ny2gr+cls2startyeJXeey0rdDc=' },
] };
// a relay (TURN) server, if the site has one set up (see functions/api/ice.js): fetched once, used by every connection
let ICE_READY = null;
function loadIce() {
  if (!ICE_READY) ICE_READY = fetch('/api/ice', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => { if (j && Array.isArray(j.iceServers) && j.iceServers.length) ICE.iceServers = j.iceServers.concat(ICE.iceServers); }).catch(() => {});
  return ICE_READY;
}
loadIce();
export const NET_MAX = 5; // guests per host (3v3 = host + 5)

async function pack(desc) {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp });
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return 'LL1.' + btoa(bin);
}
async function unpack(code) {
  code = (code || '').trim().replace(/\s+/g, '');
  if (!code.startsWith('LL1.')) throw new Error('That is not a game code');
  const bin = atob(code.slice(4));
  const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const o = JSON.parse(await new Response(stream).text());
  return { type: o.t, sdp: o.s };
}
function waitIce(pc) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') res(); });
    setTimeout(res, 5000); // relay candidates can take a little longer
  });
}

// Last resort for networks that block WebRTC completely (no direct route and no TURN relay reachable):
// if the connection hasn't opened a few seconds after the codes are swapped, both players join the same room
// on the arcade's WebSocket relay (plain wss on port 443, see relay/), named from the two connection
// fingerprints, and the game data goes through that instead.
let RELAY_URL = null;
const RELAY_READY = fetch('/shared/relay.json', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((j) => { RELAY_URL = j && j.url ? String(j.url).replace(/\/+$/, '') : ''; }).catch(() => { RELAY_URL = ''; });
const RELAY_WAIT = 4000;
const fpOf = (sdp) => ((sdp || '').match(/a=fingerprint:\S+ (\S+)/) || [])[1] || '';
async function relayKey(offer, answer) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pa|' + fpOf(offer) + '|' + fpOf(answer))));
  return Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join('');
}

export class Peer {
  constructor() {
    this.pc = new RTCPeerConnection(ICE);
    this.rel = null; this.fast = null; this.opened = false; this.closed = false;
    this.onmsg = null; this.onopen = null; this.onclose = null;
    this.pc.addEventListener('connectionstatechange', () => {
      const s = this.pc.connectionState;
      if (this.ws) return; // the relay owns this connection now
      if (s === 'failed') this.failed = true;
      if (s === 'failed' || s === 'closed' || (s === 'disconnected' && this.opened)) this._closed();
    });
  }
  _closed() { if (!this.closed) { this.closed = true; this.onclose && this.onclose(); } }
  // Everything another player sends comes through here: size and speed limits, plain objects only, and a bad
  // message can never throw into the game.
  _take(raw) {
    if (typeof raw !== 'string' || raw.length > 262144) return;
    const now = performance.now(); if (!this._t0 || now - this._t0 > 1000) { this._t0 = now; this._n = 0; } if (++this._n > 600) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return;
    try { if (this.onmsg) this.onmsg(m); } catch (e) { if (!this._warned) { this._warned = true; console.warn('Ignored a bad message from another player:', e); } }
  }
  _wire(ch) {
    ch.onmessage = (e) => this._take(e.data);
    ch.onopen = () => {
      if (!this.opened && !this.viaRelay && this.rel && this.fast && this.rel.readyState === 'open' && this.fast.readyState === 'open') { this.opened = true; this.onopen && this.onopen(); }
    };
    ch.onclose = () => { if (!this.viaRelay) this._closed(); };
  }
  // The joining player makes the offer.
  async offerRaw() {
    this.rel = this.pc.createDataChannel('rel', { ordered: true });
    this.fast = this.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });
    this._wire(this.rel); this._wire(this.fast);
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await waitIce(this.pc);
    const d = this.pc.localDescription; return { type: d.type, sdp: d.sdp };
  }
  // The host answers it.
  async answerRaw(desc) {
    this.pc.ondatachannel = (e) => { if (e.channel.label === 'rel') this.rel = e.channel; else this.fast = e.channel; this._wire(e.channel); };
    await this.pc.setRemoteDescription(desc);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await waitIce(this.pc);
    const d = this.pc.localDescription; this._relayLater(desc.sdp, d.sdp); return { type: d.type, sdp: d.sdp };
  }
  async acceptAnswerRaw(desc) { await this.pc.setRemoteDescription(desc); this._relayLater(this.pc.localDescription.sdp, desc.sdp); }
  // the long copy-paste codes (backup when the broker is unreachable)
  async createOffer() { return pack(await this.offerRaw()); }
  async acceptOffer(code) { return pack(await this.answerRaw(await unpack(code))); }
  async acceptAnswer(code) { await this.acceptAnswerRaw(await unpack(code)); }
  // switch this connection onto the WebSocket relay if WebRTC hasn't opened in time
  _relayLater(offerSdp, answerSdp) {
    setTimeout(async () => {
      if (this.opened || this.closed) return;
      await RELAY_READY; if (!RELAY_URL) return;
      const key = await relayKey(offerSdp, answerSdp);
      if (this.opened || this.closed) return;
      let ws; try { ws = this.ws = new WebSocket(RELAY_URL.replace(/^http/, 'ws') + '/r/' + key); } catch (e) { return; }
      ws.onmessage = (e) => {
        const d = typeof e.data === 'string' ? e.data : '';
        if (d === '_up') {
          if (this.opened) return;
          const ch = (l) => ({ readyState: 'open', send: (s) => { if (ws.readyState === 1) ws.send(l + s); } });
          this.viaRelay = true; this.rel = ch('r'); this.fast = ch('f'); this.opened = true;
          try { this.pc.close(); } catch (e2) { /* already closed */ }
          this.onopen && this.onopen(); return;
        }
        if (d === '_down') { if (this.viaRelay) this._closed(); return; }
        if (!this.viaRelay) return;
        this._take(d.slice(1));
      };
      ws.onclose = () => { if (this.viaRelay) this._closed(); };
    }, RELAY_WAIT);
  }
  send(o, fast) {
    const ch = fast ? this.fast : this.rel;
    if (ch && ch.readyState === 'open') { try { ch.send(JSON.stringify(o)); } catch { /* channel busy */ } }
  }
  close() { this.closed = true; try { this.pc.close(); } catch { /* already closed */ } try { this.ws && this.ws.close(); } catch { /* gone */ } }
}

// ---- one-code rooms ----
const BROKER = 'wss://0.peerjs.com/peerjs';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const makeCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const cleanCode = (c) => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const roomId = (code) => 'nitropitch-v1-' + code;
let DUMMY = null;
const dummySdp = () => DUMMY || (DUMMY = (async () => { const pc = new RTCPeerConnection(); pc.createDataChannel('x'); const o = await pc.createOffer(); pc.close(); return o.sdp; })());
export class Signal {
  constructor(id) { this.id = id; this.onmsg = null; this.onclose = null; this.ws = null; this.hb = 0; }
  open() {
    return new Promise((res, rej) => {
      const tok = Math.random().toString(36).slice(2, 12);
      let ws; try { ws = new WebSocket(`${BROKER}?key=peerjs&id=${encodeURIComponent(this.id)}&token=${tok}&version=1.5.5`); } catch (e) { rej(e); return; }
      this.ws = ws; let done = false;
      const fin = (err) => { if (done) return; done = true; clearTimeout(t); err ? rej(err) : res(); };
      const t = setTimeout(() => fin(new Error('timeout')), 9000);
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === 'OPEN') fin();
        else if (m.type === 'ID-TAKEN') fin(new Error('taken'));
        else if (m.type === 'ERROR') fin(new Error((m.payload && m.payload.msg) || 'broker error'));
        else if (m.type !== 'HEARTBEAT' && this.onmsg) {
          const p = m.payload;
          if (p && p.metadata && typeof p.metadata === 'object') m.payload = Object.assign({}, p.metadata, p.sdp && p.sdp.sdp && p.sdp.sdp.length > 40 && !p.metadata.nosdp ? { sdp: p.sdp } : {});
          this.onmsg(m);
        }
      };
      ws.onerror = () => fin(new Error('broker unreachable'));
      ws.onclose = () => { clearInterval(this.hb); fin(new Error('closed')); this.onclose && this.onclose(); };
      this.hb = setInterval(() => this.send({ type: 'HEARTBEAT' }), 5000);
    });
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  // The PeerJS broker only passes on messages shaped like its own (a real SDP, a connection id, a label...),
  // so our own fields ride along in "metadata" and are unpacked again on arrival.
  to(dst, type, payload) {
    const meta = Object.assign({}, payload); const sdp = meta.sdp; delete meta.sdp;
    const cid = this.cid || (this.cid = 'dc_' + Math.random().toString(36).slice(2, 13));
    const send = (s) => this.send({ type, dst, payload: { sdp: s, type: 'data', connectionId: cid, label: cid, reliable: true, serialization: 'json', metadata: meta } });
    if (sdp && sdp.sdp) send(sdp);
    else { meta.nosdp = 1; dummySdp().then((d) => send({ type: type === 'ANSWER' ? 'answer' : 'offer', sdp: d })); }
  }
  close() { clearInterval(this.hb); this.onclose = null; try { this.ws && this.ws.close(); } catch { /* gone */ } }
}

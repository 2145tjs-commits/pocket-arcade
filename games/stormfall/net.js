// Peer-to-peer connections for Stormfall using WebRTC data channels.
// There is no game server: players swap two short codes (copy and paste) to connect.
// STUN finds a direct route; the free PeerJS TURN relays carry the game when routers block direct connections
const ICE = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
] };
export const NET_MAX = 7; // guests per host

async function pack(desc) {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp });
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return 'SF1.' + btoa(bin);
}
async function unpack(code) {
  code = (code || '').trim().replace(/\s+/g, '');
  if (!code.startsWith('SF1.')) throw new Error('That is not a Stormfall code');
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

export class Peer {
  constructor() {
    this.pc = new RTCPeerConnection(ICE);
    this.rel = null; this.fast = null; this.opened = false; this.closed = false;
    this.onmsg = null; this.onopen = null; this.onclose = null;
    this.pc.addEventListener('connectionstatechange', () => {
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed' || (s === 'disconnected' && this.opened)) this._closed();
    });
  }
  _closed() { if (!this.closed) { this.closed = true; this.onclose && this.onclose(); } }
  _wire(ch) {
    ch.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.onmsg && this.onmsg(m); };
    ch.onopen = () => {
      if (!this.opened && this.rel && this.fast && this.rel.readyState === 'open' && this.fast.readyState === 'open') { this.opened = true; this.onopen && this.onopen(); }
    };
    ch.onclose = () => this._closed();
  }
  // The joining player makes the first code.
  async createOffer() {
    this.rel = this.pc.createDataChannel('rel', { ordered: true });
    this.fast = this.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });
    this._wire(this.rel); this._wire(this.fast);
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await waitIce(this.pc);
    return pack(this.pc.localDescription);
  }
  // The host turns a join code into a reply code.
  async acceptOffer(code) {
    this.pc.ondatachannel = (e) => { if (e.channel.label === 'rel') this.rel = e.channel; else this.fast = e.channel; this._wire(e.channel); };
    await this.pc.setRemoteDescription(await unpack(code));
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await waitIce(this.pc);
    return pack(this.pc.localDescription);
  }
  async acceptAnswer(code) { await this.pc.setRemoteDescription(await unpack(code)); }
  send(o, fast) {
    const ch = fast ? this.fast : this.rel;
    if (ch && ch.readyState === 'open') { try { ch.send(JSON.stringify(o)); } catch { /* channel busy */ } }
  }
  close() { this.closed = true; try { this.pc.close(); } catch { /* already closed */ } }
}

// Live voice chat. Sound goes straight from player to player; the server only introduces them.
// At night both sides are cut: nobody's microphone sends, and nobody's speakers play.

export class Voice {
  /** send(to, data) passes a message to one player. changed() is called whenever something visible changes. */
  constructor({ send, changed, sound }) { this.send = send; this.changed = changed; this.sound = sound; this.peers = new Map(); this.ice = [{ urls: ['stun:stun.cloudflare.com:3478'] }]; this.on = false; this.muted = false; this.hold = false; this.holding = false; this.open = true; this.mic = null; this.volumes = new Map(); this.loud = new Set(); this.me = null; this.error = null; }
  get supported() { return !!(window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia); }

  /** Joins the call. Without a microphone you can still listen. */
  async join() {
    if (this.on || !this.supported) return; this.error = null; this.sound.mic = true; this.sound.unlock();
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { this.mic = null; this.error = e.name === 'NotAllowedError' ? 'blocked' : 'missing'; }
    this.on = true; if (!this.mic) this.muted = true; else { this.track = this.mic.getAudioTracks()[0]; this.track.addEventListener('ended', () => { this.error = 'missing'; this.setMuted(true); }); this.meter = this.listen(this.mic); } this.gate(); this.timer = setInterval(() => this.measure(), 110); this.changed();
  }
  leave() { if (!this.on) return; this.on = false; this.sound.mic = false; clearInterval(this.timer); for (const id of [...this.peers.keys()]) this.drop(id); this.meter?.src.disconnect(); this.meter = null; this.mic?.getTracks().forEach((t) => t.stop()); this.mic = this.track = null; this.sound.session(); this.loud.clear(); this.changed(); }

  /** Who should be in the call right now: ids of the other players who have voice on. */
  sync(me, ids) { this.me = me; if (!this.on) return; const want = new Set(ids); for (const id of [...this.peers.keys()]) if (!want.has(id)) this.drop(id); for (const id of want) if (!this.peers.has(id) && me < id) this.connect(id, true); }

  connect(id, first) {
    const pc = new RTCPeerConnection({ iceServers: this.ice, bundlePolicy: 'max-bundle' }), p = { pc, id, queue: [], state: 'new', tries: 0 }; this.peers.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) this.send(id, { c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => { const s = e.streams[0] || new MediaStream([e.track]); p.el = Object.assign(new Audio(), { srcObject: s, muted: true, autoplay: true }); p.el.play?.().catch(() => {}); const m = this.listen(s); p.gain = this.sound.ctx.createGain(); m.src.connect(p.gain); p.gain.connect(this.sound.bus.voices); p.meter = m; this.level(p); };
    pc.onconnectionstatechange = () => { p.state = pc.connectionState; if (p.state === 'connected') p.tries = 0; if (p.state === 'failed' && this.me < id && p.tries++ < 4) setTimeout(() => this.offer(p, true), 800 * p.tries); this.changed(); };
    if (first) { p.tx = pc.addTransceiver('audio', { direction: 'sendrecv' }); if (this.track) p.tx.sender.replaceTrack(this.track); this.offer(p); }
    return p;
  }
  async offer(p, restart = false) { try { await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart: restart })); this.send(p.id, { d: p.pc.localDescription }); } catch (e) { console.warn('voice offer', e); } }
  /** A message from another player's browser. */
  async receive(from, data) {
    if (!this.on || !data) return; let p = this.peers.get(from);
    try {
      if (data.d?.type === 'offer') {
        if (p && p.fp && fingerprint(data.d.sdp) !== p.fp) { this.drop(from); p = null; } // they reloaded: start over
        p ||= this.connect(from, false); await p.pc.setRemoteDescription(data.d); p.fp = fingerprint(data.d.sdp); const tx = p.pc.getTransceivers()[0]; if (tx) { tx.direction = 'sendrecv'; p.tx = tx; if (this.track) await tx.sender.replaceTrack(this.track); }
        await p.pc.setLocalDescription(await p.pc.createAnswer()); this.send(from, { d: p.pc.localDescription }); await this.flush(p);
      } else if (data.d && p) { await p.pc.setRemoteDescription(data.d); p.fp = fingerprint(data.d.sdp); await this.flush(p); }
      else if (data.c && p) { if (p.pc.remoteDescription) await p.pc.addIceCandidate(data.c); else p.queue.push(data.c); }
    } catch (e) { console.warn('voice', e); }
  }
  async flush(p) { for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); }
  drop(id) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null; p.pc.close(); p.meter?.src.disconnect(); p.gain?.disconnect(); if (p.el) { p.el.srcObject = null; } this.loud.delete(id); }

  listen(stream) { const c = this.sound.ctx, src = c.createMediaStreamSource(stream), an = c.createAnalyser(); an.fftSize = 512; src.connect(an); return { src, an, buf: new Float32Array(512), v: 0 }; }
  measure() { // who is talking
    const read = (m) => { if (!m) return 0; m.an.getFloatTimeDomainData(m.buf); let s = 0; for (const x of m.buf) s += x * x; m.v = Math.max(Math.sqrt(s / 512), m.v * 0.72); return m.v; }; const now = new Set();
    if (this.sending && read(this.meter) > 0.016) now.add(this.me); if (this.open) for (const p of this.peers.values()) if (read(p.meter) > 0.014) now.add(p.id);
    if (now.size !== this.loud.size || [...now].some((x) => !this.loud.has(x))) { this.loud = now; this.onLoud?.(now); }
  }
  get sending() { return this.on && this.open && !!this.track && !this.muted && (!this.hold || this.holding); }
  gate() { if (this.track) this.track.enabled = this.sending; for (const p of this.peers.values()) this.level(p); }
  level(p) { if (p.gain) p.gain.gain.setTargetAtTime(this.open ? this.volumes.get(p.id) ?? 1 : 0, this.sound.ctx.currentTime, 0.03); }
  setMuted(m) { this.muted = m || !this.track; this.gate(); this.changed(); }
  /** Opens or closes the whole call. Closed while the village sleeps. */
  setOpen(open) { if (open === this.open) return; this.open = open; this.gate(); if (!open) { this.loud = new Set(); this.onLoud?.(this.loud); } }
  setHold(on) { this.hold = on; this.gate(); }
  press(down) { if (this.holding === down) return; this.holding = down; this.gate(); this.onHold?.(down); }
  setVolume(id, v) { this.volumes.set(id, v); const p = this.peers.get(id); if (p) this.level(p); }
  setIce(servers) { this.ice = servers; }
  status(id) { const s = this.peers.get(id)?.state; return s === 'connected' ? 'ok' : s === 'failed' ? 'failed' : 'wait'; }
}
const fingerprint = (sdp) => sdp.match(/a=fingerprint:\S+ (\S+)/)?.[1] || null;

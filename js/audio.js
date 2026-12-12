/* Tous les sons et la musique sont fabriqués en direct */
(function (root) {
  'use strict';
  const E = root.E;

  class Audio {
    constructor() {
      this.ctx = null;
      this.volume = 0.7;
      this.music = 0.5;
      this.mood = 'camp';
      this.last = {};
    }
    // À appeler sur un geste du joueur
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(c.destination);
      this.sfx = c.createGain();
      this.sfx.connect(this.master);
      this.bgm = c.createGain();
      this.bgm.connect(this.master);
      const len = c.sampleRate * 2;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      this.wind();
      this.nextNote = c.currentTime + 0.1;
      this.step = 0;
      setInterval(() => this.tick(), 200);
    }
    apply() {
      if (!this.ctx) return;
      this.master.gain.value = this.volume;
      this.bgm.gain.value = this.music;
    }
    tone(freq, to, dur, vol, type = 'sine', delay = 0, out = this.sfx) {
      const c = this.ctx, t = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    hiss(dur, vol, freq, to, q = 1, type = 'bandpass', delay = 0, attack = 0.005) {
      const c = this.ctx, t = c.currentTime + delay;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise;
      s.loop = true;
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f);
      f.connect(g);
      g.connect(this.sfx);
      s.start(t, Math.random() * 1.5);
      s.stop(t + dur + 0.05);
    }
    wind() {
      const c = this.ctx;
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
      s.buffer = this.noise;
      s.loop = true;
      f.type = 'bandpass';
      f.frequency.value = 380;
      f.Q.value = 0.7;
      g.gain.value = 0.05;
      lfo.frequency.value = 0.09;
      depth.gain.value = 190;
      lfo.connect(depth);
      depth.connect(f.frequency);
      s.connect(f);
      f.connect(g);
      g.connect(this.bgm);
      s.start();
      lfo.start();
    }
    // Musique : nappe lente, harpe au camp, tambours contre les gardiens
    tick() {
      const c = this.ctx;
      if (!c || c.state !== 'running' || this.music <= 0) return;
      const beat = this.mood === 'boss' ? 0.36 : 0.5;
      if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05;
      while (this.nextNote < c.currentTime + 0.6) {
        const d = this.nextNote - c.currentTime, i = this.step++;
        const roots = this.mood === 'boss' ? [110, 116.5, 98, 103.8] : this.mood === 'camp' ? [146.8, 116.5, 130.8, 98] : [110, 87.3, 98, 82.4];
        const base = roots[Math.floor(i / 16) % roots.length];
        if (i % 16 === 0) {
          for (const k of [1, 1.5, 2, 2.378]) this.tone(base * k, base * k * 1.003, beat * 17, 0.035, 'triangle', d, this.bgm);
        }
        const scale = [1, 1.189, 1.335, 1.498, 1.782, 2, 2.378];
        if (this.mood === 'camp' && i % 2 === 0) this.tone(base * 2 * scale[(i * 5 + (i >> 3)) % 7], base * 2 * scale[(i * 5 + (i >> 3)) % 7], 1.1, 0.04, 'sine', d, this.bgm);
        if (this.mood === 'fight' && i % 4 === 0) this.tone(70, 40, 0.3, 0.16, 'sine', d, this.bgm);
        if (this.mood === 'fight' && i % 8 === 6) this.tone(base * 3, base * 3, 0.9, 0.035, 'sine', d, this.bgm);
        if (this.mood === 'boss') {
          if (i % 4 === 0 || i % 8 === 7) this.tone(90, 36, 0.32, 0.34, 'sine', d, this.bgm);
          if (i % 2 === 1) this.tone(base * scale[(i * 3) % 7], base * scale[(i * 3) % 7], 0.22, 0.05, 'sawtooth', d, this.bgm);
        }
        this.nextNote += beat;
      }
    }

    play(name) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const gap = { hit: 0.05, breath: 0.16, impact: 0.05, explode: 0.06, foecast: 0.07 }[name] || 0.02;
      if (now - (this.last[name] || 0) < gap) return;
      this.last[name] = now;
      const fn = this['s_' + name];
      if (fn) fn.call(this);
    }
    s_bolt() { this.tone(880, 260, 0.16, 0.14, 'triangle'); this.hiss(0.1, 0.1, 3200, 900, 2); }
    s_fireball() { this.hiss(0.42, 0.34, 900, 180, 0.8, 'lowpass'); this.tone(180, 60, 0.3, 0.16, 'sawtooth'); }
    s_shards() { this.tone(2400, 1500, 0.14, 0.09); this.tone(3300, 2100, 0.1, 0.06, 'sine', 0.02); this.hiss(0.12, 0.12, 6500, 3500, 3); }
    s_lightning() { this.hiss(0.14, 0.26, 4200, 700, 1.4); this.tone(130, 70, 0.1, 0.09, 'sawtooth'); }
    s_spore() { this.tone(240, 620, 0.16, 0.14); this.hiss(0.14, 0.1, 700, 1600, 4); }
    s_gust() { this.hiss(0.4, 0.34, 400, 2400, 1.2, 'bandpass', 0, 0.06); }
    s_lance() { this.tone(520, 55, 0.45, 0.17, 'sawtooth'); this.hiss(0.3, 0.18, 1600, 200, 2); }
    s_bird() { this.tone(1300, 1900, 0.09, 0.07, 'triangle'); this.tone(1800, 900, 0.13, 0.06, 'sine', 0.06); this.hiss(0.18, 0.12, 1100, 400, 1); }
    s_power() { this.tone(160, 640, 0.5, 0.2, 'triangle'); this.tone(240, 960, 0.6, 0.1, 'sine', 0.06); this.hiss(0.7, 0.3, 300, 3200, 1, 'bandpass', 0, 0.2); }
    s_hit() { this.tone(520, 190, 0.07, 0.1, 'square'); this.hiss(0.06, 0.14, 2200, 800, 1); }
    s_impact() { this.hiss(0.1, 0.14, 1800, 400, 1.5); }
    s_explode() { this.hiss(0.7, 0.5, 1400, 60, 0.7, 'lowpass'); this.tone(110, 32, 0.55, 0.34); }
    s_kill() { this.tone(330, 70, 0.4, 0.14, 'sawtooth'); this.tone(660, 1320, 0.5, 0.07, 'sine', 0.12); }
    s_hurt() { this.tone(190, 80, 0.22, 0.28, 'square'); this.hiss(0.18, 0.24, 500, 150, 1, 'lowpass'); }
    s_dash() { this.hiss(0.24, 0.2, 700, 2600, 1.4, 'bandpass', 0, 0.04); }
    s_jump() { this.hiss(0.12, 0.08, 500, 1100, 1.4); }
    s_land() { this.hiss(0.16, 0.2, 400, 120, 1, 'lowpass'); }
    s_swap() { this.tone(700, 1100, 0.09, 0.08); }
    s_nomana() { this.tone(160, 120, 0.14, 0.12, 'square'); }
    s_heal() { [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.5, 0.07, 'sine', i * 0.07)); }
    s_spawn() { this.tone(70, 190, 0.55, 0.1, 'sawtooth'); }
    s_blink() { this.tone(1200, 120, 0.28, 0.12, 'sine'); this.hiss(0.25, 0.14, 4000, 500, 3); }
    s_foecast() { this.tone(300, 520, 0.18, 0.08, 'sawtooth'); }
    s_breath() { this.hiss(0.5, 0.42, 700, 280, 0.6, 'lowpass', 0, 0.08); }
    s_quake() { this.tone(60, 24, 1.1, 0.5); this.hiss(0.9, 0.3, 260, 50, 0.8, 'lowpass'); }
    s_rumble() { this.tone(48, 30, 0.35, 0.22); this.hiss(0.3, 0.14, 180, 60, 0.8, 'lowpass'); }
    s_emerge() { this.tone(90, 22, 1.4, 0.5); this.hiss(1.2, 0.4, 900, 80, 0.8, 'lowpass'); }
    s_roar() {
      this.tone(150, 48, 1.7, 0.3, 'sawtooth');
      this.tone(158, 45, 1.7, 0.24, 'sawtooth', 0.02);
      this.tone(76, 30, 2, 0.34, 'square');
      this.hiss(1.6, 0.34, 900, 150, 1.6, 'bandpass', 0, 0.2);
    }
    s_buy() { [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.3, 0.09, 'triangle', i * 0.08)); }
    s_click() { this.tone(900, 600, 0.05, 0.06, 'triangle'); }
    s_win() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 1.3, 0.11, 'triangle', i * 0.16)); }
    s_lose() { [330, 262, 196, 131].forEach((f, i) => this.tone(f, f * 0.97, 1.1, 0.12, 'triangle', i * 0.3)); }
    s_revive() { [262, 392, 523, 1046].forEach((f, i) => this.tone(f, f * 1.5, 0.9, 0.12, 'sine', i * 0.1)); }

    event(ev) {
      if (ev.type === 'cast') this.play(ev.kind === 'bolt' ? 'bolt' : ev.kind);
      else if (ev.type === 'death') this.play('lose');
      else if (ev.type === 'won') this.play('win');
      else if (ev.type === 'blast') this.play('explode');
      else if (ev.type === 'bolt') { if (ev.big) this.play('explode'); }
      else this.play(ev.type);
    }
  }

  E.Audio = Audio;
})(typeof window !== 'undefined' ? window : globalThis);

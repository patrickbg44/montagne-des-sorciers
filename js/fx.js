/* Particules, runes, éclairs, projectiles et météo */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, lerp } = E;
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  class Fx {
    constructor() {
      this.parts = [];
      this.bolts = [];
      this.marks = [];
      this.flashes = [];
      this.numbers = [];
      this.shake = 0;
      this.clear();
    }
    clear() {
      this.parts.length = this.bolts.length = this.marks.length = this.flashes.length = this.numbers.length = 0;
      this.acc = 0;
    }
    add(p) {
      if (this.parts.length > 3200) return;
      this.parts.push(Object.assign({ vx: 0, vy: 0, vz: 0, t: 0, life: 0.6, size: 0.1, grow: 0, a: 1, type: 0, grav: 0, drag: 0, rot: Math.random() * TAU }, p));
    }
    burst(x, y, z, color, n, speed, o = {}) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, b = Math.acos(rand(-1, 1)), v = speed * rand(0.35, 1);
        this.add({ x, y, z, vx: Math.cos(a) * Math.sin(b) * v, vy: Math.cos(b) * v + (o.up || 0), vz: Math.sin(a) * Math.sin(b) * v, color, life: rand(0.25, 0.75), size: rand(0.05, 0.12), grow: -0.08, grav: 8, drag: 2, ...o });
      }
    }
    smoke(x, y, z, r, color = [0.04, 0.035, 0.035], n = 6) {
      for (let i = 0; i < n; i++) {
        this.add({ x: x + rand(-r, r) * 0.5, y: y + rand(0, r) * 0.4, z: z + rand(-r, r) * 0.5, vx: rand(-1, 1), vy: rand(0.5, 1.8), vz: rand(-1, 1), color, life: rand(0.8, 1.6), size: r * rand(0.25, 0.5), grow: r * 0.6, a: 0.7, type: 1, drag: 1.2 });
      }
    }
    flash(x, y, z, color, power, radius, life = 0.3) {
      this.flashes.push({ x, y, z, color, power, radius, life, t: 0 });
    }
    mark(x, y, z, r, color, life) {
      this.marks.push({ x, y, z, r, color, life, t: 0 });
    }
    explosion(x, y, z, r, color) {
      this.burst(x, y, z, mul(color, 5), Math.round(14 + r * 7), 4 + r * 3, { size: 0.14 });
      this.burst(x, y, z, mul(color, 2), 8, r * 1.6, { size: r * 0.4, life: 0.35, grav: 0, grow: r });
      this.add({ x, y, z, color: mul(color, 2.5), size: r * 0.3, grow: r * 4, life: 0.3, type: 3 });
      this.smoke(x, y, z, r * 0.7);
      this.flash(x, y + 0.4, z, color, 14, 4 + r * 3, 0.4);
    }

    handle(ev, game) {
      const p = game.player;
      const near = (x, z, k) => { this.shake = Math.max(this.shake, k * clamp(1 - Math.hypot(x - p.x, z - p.z) / 30, 0, 1)); };
      if (ev.type === 'cast') {
        this.burst(ev.x, ev.y, ev.z, mul(ev.color, 3), 5, 1.6, { size: 0.025, life: 0.25, grav: 0 });
        this.flash(ev.x, ev.y, ev.z, ev.color, 3, 6, 0.14);
      } else if (ev.type === 'hit') {
        this.burst(ev.x, ev.y, ev.z, mul(ev.color, 4), ev.crit ? 14 : 7, 5, { size: 0.06 });
        this.numbers.push({ x: ev.x + rand(-0.3, 0.3), y: ev.y + 0.4, z: ev.z, v: Math.round(ev.dmg), crit: ev.crit, t: 0 });
      } else if (ev.type === 'impact') {
        this.burst(ev.x, ev.y, ev.z, mul(ev.color, 3), 8, 3.5, { size: 0.05 });
        this.flash(ev.x, ev.y, ev.z, ev.color, 3, 4, 0.15);
      } else if (ev.type === 'explode') {
        this.explosion(ev.x, ev.y, ev.z, ev.r, ev.color);
        near(ev.x, ev.z, 0.25);
      } else if (ev.type === 'blast') {
        const y = ev.y + 0.2;
        if (ev.fx === 'meteor' || ev.fx === 'pillar') {
          this.explosion(ev.x, y + 0.6, ev.z, ev.r * 0.75, ev.color);
          if (ev.fx === 'pillar') for (let i = 0; i < 40; i++) this.add({ x: ev.x + rand(-1, 1), y: y + rand(0, 1), z: ev.z + rand(-1, 1), vy: rand(6, 14), color: mul(ev.color, rand(3, 6)), size: rand(0.2, 0.5), grow: -0.5, life: rand(0.3, 0.8) });
          near(ev.x, ev.z, 0.7);
        } else if (ev.fx === 'spike') {
          for (let i = 0; i < 26; i++) {
            const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * ev.r;
            this.add({ x: ev.x + Math.cos(a) * d, y, z: ev.z + Math.sin(a) * d, vy: rand(3, 9), color: mul(ev.color, 4), size: rand(0.08, 0.2), life: rand(0.2, 0.6), grav: 14 });
          }
          this.flash(ev.x, y + 1, ev.z, ev.color, 8, 7);
        } else {
          for (let i = 0; i < 34; i++) {
            const a = (i / 34) * TAU;
            this.add({ x: ev.x + Math.cos(a) * ev.r * 0.4, y, z: ev.z + Math.sin(a) * ev.r * 0.4, vx: Math.cos(a) * ev.r * 2.2, vy: rand(0.5, 2), vz: Math.sin(a) * ev.r * 2.2, color: [0.1, 0.085, 0.065], size: 0.4, grow: 1.4, life: rand(0.5, 1), a: 0.75, type: 1, drag: 2.5 });
          }
          this.burst(ev.x, y, ev.z, mul(ev.color, 3), 24, 8, { up: 4, grav: 16 });
          near(ev.x, ev.z, 0.8);
        }
        this.mark(ev.x, ev.y, ev.z, ev.r, mul(ev.color, 1.2), 0.5);
      } else if (ev.type === 'bolt') {
        this.bolts.push({ from: ev.from, to: ev.to, color: ev.color, big: ev.big, t: 0, life: ev.big ? 0.35 : 0.11 });
        this.flash(ev.to.x, ev.to.y, ev.to.z, ev.color, ev.big ? 16 : 4, ev.big ? 12 : 5, 0.18);
        if (ev.big) this.burst(ev.to.x, ev.to.y, ev.to.z, mul(ev.color, 4), 16, 6);
      } else if (ev.type === 'power') {
        const y = ev.y + 0.15;
        const radius = { nova: 8, freeze: 13, bloom: 10, storm: 6 }[ev.id] || 3;
        this.mark(ev.x, ev.y, ev.z, Math.min(radius, 6), mul(ev.color, 2.2), 1.3);
        if (ev.id === 'nova' || ev.id === 'freeze' || ev.id === 'bloom') {
          for (let i = 0; i < 90; i++) {
            const a = (i / 90) * TAU;
            this.add({ x: ev.x, y: y + rand(0, 0.8), z: ev.z, vx: Math.cos(a) * radius * 2.4, vy: rand(0, ev.id === 'bloom' ? 3 : 1), vz: Math.sin(a) * radius * 2.4, color: mul(ev.color, 3), size: rand(0.12, 0.3), life: 0.55, drag: 2 });
          }
          this.flash(ev.x, y + 1.5, ev.z, ev.color, 16, radius + 3, 0.5);
        } else this.burst(ev.x, y + 1, ev.z, mul(ev.color, 3), 36, 6, { grav: -2 });
      } else if (ev.type === 'blink') {
        const a = ev.from, b = ev.to;
        for (let i = 0; i < 46; i++) {
          const k = i / 46;
          this.add({ x: lerp(a.x, b.x, k) + rand(-0.4, 0.4), y: lerp(a.y, b.y, k) + rand(-0.8, 0.8), z: lerp(a.z, b.z, k) + rand(-0.4, 0.4), color: mul(ev.color, 2.5), size: rand(0.08, 0.25), life: rand(0.2, 0.7), vy: 0.6 });
        }
      } else if (ev.type === 'spawn') {
        const color = [0.55, 0.2, 1];
        this.mark(ev.x, ev.y - 0.1, ev.z, ev.boss ? 5 : 1.8, mul(color, 2), 1.4);
        this.smoke(ev.x, ev.y, ev.z, ev.boss ? 3 : 1.2, [0.03, 0.015, 0.045], ev.boss ? 18 : 8);
      } else if (ev.type === 'kill') {
        const f = ev.foe, y = f.y + 1;
        this.burst(f.x, y, f.z, mul(game.wand.color, 3), f.def.boss ? 90 : 20, f.def.boss ? 10 : 4, { grav: -3, life: rand(0.6, 1.4) });
        this.smoke(f.x, f.y, f.z, f.def.radius * 1.4);
        if (f.def.boss) { this.flash(f.x, y + 2, f.z, [1, 0.8, 0.5], 30, 24, 1.2); this.shake = 1; }
      } else if (ev.type === 'breath') {
        const d = E.dirFrom(ev.yaw, 0);
        for (let i = 0; i < 4; i++) {
          const v = rand(14, 22);
          this.add({ x: ev.x, y: ev.y, z: ev.z, vx: d.x * v + rand(-3.4, 3.4), vy: rand(-5.5, -1.5), vz: d.z * v + rand(-3.4, 3.4), color: [rand(5, 9), rand(1.4, 3), 0.15], size: rand(0.25, 0.5), grow: 2.2, life: rand(0.55, 0.9), ground: true });
        }
        if (Math.random() < 0.4) this.add({ x: ev.x + d.x * 9 + rand(-2, 2), y: ev.y - 2, z: ev.z + d.z * 9 + rand(-2, 2), vy: 2, color: [0.03, 0.025, 0.025], size: 0.8, grow: 2, life: 1.4, a: 0.6, type: 1 });
        this.flash(ev.x + d.x * 5, ev.y - 1, ev.z + d.z * 5, [1, 0.4, 0.05], 3.5, 13, 0.06);
        this.shake = Math.max(this.shake, 0.22);
      } else if (ev.type === 'foecast') {
        this.burst(ev.x, ev.y, ev.z, mul(ev.color, 3), 8, 2.5, { size: 0.07, grav: 0 });
      } else if (ev.type === 'quake') {
        this.smoke(ev.x, ev.y, ev.z, 5, [0.09, 0.07, 0.055], 22);
        this.shake = 1;
      } else if (ev.type === 'rumble') {
        this.shake = Math.max(this.shake, ev.k);
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * TAU, d = rand(1.5, 5), x = ev.x + Math.cos(a) * d, z = ev.z + Math.sin(a) * d;
          this.smoke(x, ev.y, z, 1.2, [0.09, 0.07, 0.055], 2);
          this.burst(x, ev.y + 0.2, z, [0.16, 0.13, 0.1], 3, 2.5, { up: 3, grav: 12, type: 1, size: 0.1, grow: 0 });
          // Feuilles arrachées à la couronne
          this.add({ x: ev.x + rand(-4, 4), y: ev.y + rand(5, 10), z: ev.z + rand(-4, 4), vx: rand(-1, 1), vy: rand(-2.5, -1), vz: rand(-1, 1), color: [0.12, 0.3, 0.05], size: 0.09, life: 2.6, type: 1, a: 1 });
        }
      } else if (ev.type === 'emerge') {
        this.smoke(ev.x, ev.y + 1, ev.z, 6, [0.1, 0.08, 0.06], 34);
        this.burst(ev.x, ev.y + 1, ev.z, [0.2, 0.17, 0.13], 90, 11, { up: 5, grav: 14, type: 1, size: 0.18, grow: 0, life: 1.4 });
        this.burst(ev.x, ev.y + 2, ev.z, [1.4, 4, 0.6], 70, 8, { grav: -1, life: 1.2 });
        this.flash(ev.x, ev.y + 3, ev.z, [0.45, 1, 0.2], 30, 20, 1);
        this.mark(ev.x, ev.y, ev.z, 6, [1, 2.4, 0.5], 2);
      } else if (ev.type === 'roar') {
        this.shake = Math.max(this.shake, ev.big ? 0.8 : 0.35);
      } else if (ev.type === 'heal') {
        for (let i = 0; i < 14; i++) this.add({ x: p.x + rand(-1.4, 1.4), y: p.y + rand(0, 0.8), z: p.z + rand(-1.4, 1.4), vy: rand(1, 2.4), color: [0.5, 3, 0.8], size: 0.06, life: rand(0.5, 1.1) });
      } else if (ev.type === 'revive') {
        this.burst(p.x, p.y + 1, p.z, [5, 2.5, 0.4], 80, 9, { grav: -2 });
        this.flash(p.x, p.y + 2, p.z, [1, 0.6, 0.1], 24, 16, 1);
      }
    }

    update(dt, arena, camera) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      for (const p of this.parts) {
        p.t += dt;
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vz *= k;
        p.vy = p.vy * k - p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.size = Math.max(0.005, p.size + p.grow * dt);
        if (p.ground && arena) {
          const g = arena.height(p.x, p.z) + 0.2;
          if (p.y < g) { p.y = g; p.vy = 0; }
        }
      }
      this.parts = this.parts.filter((p) => p.t < p.life);
      for (const list of [this.bolts, this.marks, this.flashes, this.numbers]) for (const o of list) o.t += dt;
      this.bolts = this.bolts.filter((o) => o.t < o.life);
      this.marks = this.marks.filter((o) => o.t < o.life);
      this.flashes = this.flashes.filter((o) => o.t < o.life);
      this.numbers = this.numbers.filter((o) => o.t < 0.8);
      if (arena) this.ambient(dt, arena, camera);
    }

    // Feux, neige, cendres et lucioles
    ambient(dt, arena, cam) {
      this.acc += dt;
      while (this.acc > 1 / 45) {
        this.acc -= 1 / 45;
        for (const f of arena.fires) {
          if (Math.hypot(f.x - cam.x, f.z - cam.z) > 45) continue;
          this.add({ x: f.x + rand(-f.s, f.s) * 0.5, y: f.y, z: f.z + rand(-f.s, f.s) * 0.5, vy: rand(0.6, 1.7), color: mul(f.color, rand(2, 4.5)), size: f.s * rand(0.35, 0.7), grow: -f.s * 0.8, life: rand(0.3, 0.7) });
          if (Math.random() < 0.08) this.add({ x: f.x, y: f.y + 0.3, z: f.z, vx: rand(-0.6, 0.6), vy: rand(1.5, 3), vz: rand(-0.6, 0.6), color: mul(f.color, 6), size: 0.022, life: rand(0.8, 2) });
          if (Math.random() < 0.05) this.add({ x: f.x, y: f.y + f.s * 2.5, z: f.z, vy: 1, color: [0.02, 0.018, 0.018], size: f.s * 0.5, grow: 0.4, life: 2.4, a: 0.5, type: 1 });
        }
        const w = arena.atmo.weather;
        if (w === 'snow') {
          for (let i = 0; i < 5; i++) this.add({ x: cam.x + rand(-16, 16), y: cam.y + rand(1, 9), z: cam.z + rand(-16, 16), vx: rand(0.6, 1.8), vy: rand(-2.2, -1.2), vz: rand(-0.4, 0.4), color: [0.75, 0.82, 1], size: rand(0.018, 0.038), life: 4 });
        } else if (w === 'ash') {
          if (Math.random() < 0.8) this.add({ x: cam.x + rand(-18, 18), y: cam.y + rand(-1.5, 7), z: cam.z + rand(-18, 18), vx: rand(-0.3, 0.9), vy: rand(-0.2, 0.7), vz: rand(-0.4, 0.4), color: Math.random() < 0.4 ? [3.5, 0.8, 0.1] : [0.12, 0.1, 0.1], size: rand(0.012, 0.03), life: 4 });
        } else if (Math.random() < 0.12) {
          const x = cam.x + rand(-18, 18), z = cam.z + rand(-18, 18);
          this.add({ x, y: arena.height(x, z) + rand(0.4, 2.6), z, vx: rand(-0.3, 0.3), vy: rand(-0.15, 0.25), vz: rand(-0.3, 0.3), color: [1.4, 2.2, 0.35], size: 0.025, life: rand(2, 4), blink: true });
        }
      }
    }

    draw(r, game, arena, time, skin) {
      for (const l of arena.lights) r.light(l.x, l.y, l.z, l.r, l.g, l.b, l.radius);
      for (const f of arena.fires) {
        const flick = 0.85 + 0.15 * Math.sin(time * 13 + f.x) * Math.sin(time * 7 + f.z);
        const k = 14 * f.s * flick;
        r.light(f.x, f.y + 0.6, f.z, f.color[0] * k, f.color[1] * k, f.color[2] * k, 7 + f.s * 9);
      }
      for (const f of this.flashes) {
        const k = f.power * (1 - f.t / f.life);
        r.light(f.x, f.y, f.z, f.color[0] * k, f.color[1] * k, f.color[2] * k, f.radius);
      }
      for (const m of this.marks) {
        const u = m.t / m.life;
        r.particle(m.x, m.y + 0.18, m.z, m.r * (0.55 + 0.45 * Math.min(1, u * 4)), m.color[0], m.color[1], m.color[2], 1 - u * u, 7, 0, 1, 0);
      }
      for (const p of this.parts) {
        const u = p.t / p.life;
        let a = p.a * (p.type === 1 ? Math.min(1, u * 6) * (1 - u) : 1 - u * u);
        if (p.blink) a *= Math.max(0, Math.sin(p.t * 5 + p.rot * 3));
        r.particle(p.x, p.y, p.z, p.size, p.color[0], p.color[1], p.color[2], a, p.type, p.rot);
      }
      for (const b of this.bolts) this.drawBolt(r, b);
      if (game) this.drawWorld(r, game, time, skin);
    }

    drawBolt(r, b) {
      const fade = 1 - b.t / b.life;
      const n = b.big ? 14 : 9, jitter = b.big ? 0.7 : 0.28;
      let px = b.from.x, py = b.from.y, pz = b.from.z;
      for (let i = 1; i <= n; i++) {
        const k = i / n, j = i === n ? 0 : jitter * Math.sin(k * Math.PI);
        const x = lerp(b.from.x, b.to.x, k) + rand(-j, j), y = lerp(b.from.y, b.to.y, k) + rand(-j, j), z = lerp(b.from.z, b.to.z, k) + rand(-j, j);
        const w = b.big ? 0.2 : i < 2 ? 0.015 : 0.05;
        r.particle(px, py, pz, w, b.color[0] * 7, b.color[1] * 7, b.color[2] * 7, fade, 6, x - px, y - py, z - pz);
        px = x; py = y; pz = z;
      }
    }

    drawWorld(r, game, time, skin) {
      for (const s of game.shots) {
        const c = s.color, v = Math.hypot(s.vx, s.vy, s.vz) || 1;
        const dx = s.vx / v, dy = s.vy / v, dz = s.vz / v;
        const tail = (len, w, k) => r.particle(s.x - dx * len, s.y - dy * len, s.z - dz * len, w, c[0] * k, c[1] * k, c[2] * k, 0.9, 2, dx * len, dy * len, dz * len);
        let big = s.r;
        if (s.kind === 'shards' || s.kind === 'ice') {
          skin.tube([[s.x - dx * 0.34, s.y - dy * 0.34, s.z - dz * 0.34, 0.004], [s.x, s.y, s.z, s.kind === 'ice' ? 0.11 : 0.055], [s.x + dx * 0.2, s.y + dy * 0.2, s.z + dz * 0.2, 0.004]], 5, { col: c, mat: -1, emit: 2.4 });
          tail(0.9, 0.05, 1.6);
          big *= 0.8;
        } else if (s.kind === 'lance') {
          tail(2.6, 0.12, 5);
          big = 0.3;
        } else if (s.kind === 'gust') {
          r.particle(s.x, s.y, s.z, 0.25, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 0.8, 3, 0);
          tail(1, 0.05, 1.2);
          big = 0.1;
        } else if (s.kind === 'bird') {
          const flap = Math.sin(time * 22 + s.x) * 0.22, sx = -dz, sz = dx, o = { col: c, mat: -1, emit: 3.5 };
          for (const sd of [1, -1]) skin.tri([s.x + dx * 0.16, s.y, s.z + dz * 0.16], [s.x + sx * sd * 0.42, s.y + flap, s.z + sz * sd * 0.42], [s.x - dx * 0.2, s.y, s.z - dz * 0.2], o);
          tail(1.1, 0.09, 2.5);
          this.add({ x: s.x, y: s.y, z: s.z, color: [c[0] * 3, c[1] * 1.6, 0.1], size: 0.07, life: 0.3, vy: 0.4 });
        } else {
          tail(0.9, big * 0.7, 2.2);
          if (s.kind === 'fireball' || s.kind === 'fire') {
            big *= s.kind === 'fire' ? 2 : 1.4;
            this.add({ x: s.x + rand(-0.1, 0.1), y: s.y, z: s.z + rand(-0.1, 0.1), color: [rand(3, 6), rand(0.6, 1.6), 0.05], size: big * rand(0.8, 1.4), grow: -0.5, life: rand(0.18, 0.4) });
            if (Math.random() < 0.2) this.add({ x: s.x, y: s.y, z: s.z, color: [0.04, 0.03, 0.03], size: 0.16, grow: 0.5, life: 0.8, a: 0.6, type: 1 });
          } else if (s.kind === 'spore') {
            this.add({ x: s.x + rand(-0.15, 0.15), y: s.y + rand(-0.15, 0.15), z: s.z + rand(-0.15, 0.15), color: [c[0] * 2, c[1] * 2, c[2] * 2], size: 0.06, life: 0.45, grav: 2 });
          }
        }
        r.particle(s.x, s.y, s.z, big * 2.4, c[0] * 2.6, c[1] * 2.6, c[2] * 2.6, 1, 0, 0);
        r.particle(s.x, s.y, s.z, big * 0.9, 1.5 + c[0] * 4, 1.5 + c[1] * 4, 1.5 + c[2] * 4, 1, 0, 0);
        r.light(s.x, s.y, s.z, c[0] * 5, c[1] * 5, c[2] * 5, 5.5);
      }

      for (const h of game.hazards) {
        const c = h.color;
        if (h.shape === 'ring') {
          for (let i = 0; i < 96; i++) {
            const a = (i / 96) * TAU, x = h.x + Math.cos(a) * h.r, z = h.z + Math.sin(a) * h.r;
            if (Math.hypot(x, z) > game.arena.radius + 2) continue;
            r.particle(x, game.arena.height(x, z) + 0.35, z, 0.55, c[0] * 3.5, c[1] * 3.5, c[2] * 3.5, 1, 0, 0);
          }
          continue;
        }
        const u = clamp(h.t / h.delay, 0, 1);
        r.particle(h.x, h.y + 0.14, h.z, h.r, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 0.5 + 0.5 * u, 7, 0, 1, 0);
        r.particle(h.x, h.y + 0.2, h.z, h.r * u, c[0] * 1.4, c[1] * 1.4, c[2] * 1.4, 0.8, 7, 0, 1, 0);
        const n = Math.round(h.r * 9);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + time, x = h.x + Math.cos(a) * h.r, z = h.z + Math.sin(a) * h.r;
          r.particle(x, game.arena.height(x, z) + 0.15 + u * 0.3, z, 0.09, c[0] * 4, c[1] * 4, c[2] * 4, 1, 0, 0);
        }
        if (h.fx === 'meteor') {
          const k = 1 - u * u, x = h.x + k * 6, y = h.y + 0.5 + k * 22, z = h.z + k * 3;
          skin.ellipsoid([x, y, z], [0.75, 0.75, 0.75], 10, 8, { col: [1, 0.28, 0.02], mat: E.TEX.lava, emit: 1.6, noise: 0.18, uv: 0.8 });
          r.particle(x, y, z, 2.2, 6, 1.8, 0.2, 1, 0, 0);
          r.light(x, y, z, 30, 10, 1.5, 14);
          this.add({ x, y, z, vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(-1, 1), color: [5, 1.3, 0.1], size: 0.5, grow: -0.6, life: 0.5 });
          this.add({ x, y, z, color: [0.04, 0.03, 0.03], size: 0.6, grow: 1, life: 0.9, a: 0.6, type: 1 });
        } else if (h.fx === 'rock') {
          const k = 1 - u;
          skin.ellipsoid([h.x, h.y + 0.5 + k * k * 16, h.z], [0.8, 0.7, 0.8], 9, 7, { col: [0.3, 0.27, 0.24], mat: E.TEX.rock, noise: 0.2, uv: 1 });
        }
      }

      for (const e of game.effects) {
        if (e.kind !== 'tornado') continue;
        const c = e.color, fade = Math.min(1, e.life);
        for (let i = 0; i < 70; i++) {
          const k = i / 70, a = time * 9 + i * 1.9, rr = 0.4 + k * k * 2.8;
          r.particle(e.x + Math.cos(a) * rr, e.y + k * 5.5, e.z + Math.sin(a) * rr, 0.16 + k * 0.3, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, fade * 0.8, 0, a);
        }
        r.light(e.x, e.y + 2, e.z, c[0] * 6, c[1] * 6, c[2] * 6, 9);
      }

      for (const f of game.foes) {
        if (f.dead || f.born < 0) continue;
        if (f.orb) {
          const k = 0.6 + (f.orbPower || 0) * 2.4, c = f.orbColor, o = f.orb;
          r.particle(o[0], o[1], o[2], 0.18 * k, c[0] * 2 * k, c[1] * 2 * k, c[2] * 2 * k, 1, 0, 0);
          r.light(o[0], o[1], o[2], c[0] * 2.5 * k, c[1] * 2.5 * k, c[2] * 2.5 * k, 5);
        }
        if (f.burn > 0 && Math.random() < 0.3) this.add({ x: f.x + rand(-0.5, 0.5), y: f.y + rand(0.3, 1.8), z: f.z + rand(-0.5, 0.5), vy: 1.6, color: [4, 1.2, 0.05], size: 0.16, grow: -0.3, life: 0.4 });
        if (f.poison > 0 && Math.random() < 0.2) this.add({ x: f.x + rand(-0.5, 0.5), y: f.y + rand(0.3, 1.8), z: f.z + rand(-0.5, 0.5), vy: 0.8, color: [0.5, 2.5, 0.2], size: 0.08, life: 0.6 });
        if (f.type === 'dragon' && f.mouthAt) {
          const m = f.mouthAt, k = Math.max(f.breath || 0, f.rear || 0);
          if (k > 0.1) {
            r.particle(m[0], m[1], m[2], 0.5 + k, 4 * k, 1.2 * k, 0.1, 1, 0, 0);
            r.light(m[0], m[1], m[2], 22 * k, 7 * k, 0.8 * k, 12);
          }
          // Lumière de lave qui détache le dragon du ciel
          const front = E.toWorld(f, 2.5, 6, -7);
          r.light(front.x, front.y, front.z, 16, 7, 3.6, 17);
        }
      }
      if (game.player.aegis > 0) {
        const p = game.player;
        r.field(p.x, p.y, p.z, 1.5, 2.2, [1.6, 0.8, 0.15], 0.35, 1);
      }
    }
  }

  E.Fx = Fx;
})(typeof window !== 'undefined' ? window : globalThis);

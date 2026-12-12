/* Les règles : déplacements, sorts, créatures, dragon et déroulé d'une ascension (sans navigateur). */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, lerp, damp, smooth, wrapAngle, dirFrom, anglesTo, rng } = E;
  const TAU = Math.PI * 2;
  const EYE = 1.65;

  const turn = (a, b, k, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-k * dt));
  // Point local (avant = -Z) vers le monde
  const toWorld = (f, x, y, z) => {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    return { x: f.x + x * c + z * s, y: f.y + y, z: f.z - x * s + z * c };
  };
  const rayHit = (o, d, s, max) => {
    const ox = s.x - o.x, oy = s.y - o.y, oz = s.z - o.z;
    const t = ox * d.x + oy * d.y + oz * d.z;
    if (t < 0 || t > max + s.r) return -1;
    const q = ox * ox + oy * oy + oz * oz - t * t;
    if (q > s.r * s.r) return -1;
    return Math.max(0, t - Math.sqrt(s.r * s.r - q));
  };

  /* La posture du dragon sert à la fois au dessin et aux collisions */
  function dragonPose(f) {
    const t = f.t, fly = f.fly || 0, br = f.breath || 0, rear = f.rear || 0;
    const breathe = Math.sin(t * 1.7) * 0.08;
    const headY = lerp(lerp(3.9, 3.1, br), 5.6, rear);
    const headZ = lerp(lerp(-5.2, -5.9, br), -4.2, rear);
    const sway = Math.sin(t * 0.9) * 0.35 * (1 - br) + (f.sweep || 0);
    const spine = [
      [sway, headY, headZ, 0.62],
      [sway * 0.75, headY - 0.55 + rear * 0.1, headZ + 1.0, 0.55],
      [sway * 0.4, lerp(2.9, 3.5, rear), -2.9, 0.68],
      [0, 2.45 + rear * 0.45, -1.7, 1.05 + breathe],
      [0, 2.25 + breathe, -0.2, 1.45 + breathe],
      [0, 2.05, 1.4, 1.15],
      [Math.sin(t * 1.3) * 0.25, 1.6 + fly * 0.5, 2.9, 0.72],
      [Math.sin(t * 1.3 - 0.9) * 0.8, 1.0 + fly * 0.9, 4.6, 0.46],
      [Math.sin(t * 1.3 - 1.8) * 1.4, 0.6 + fly * 1.2, 6.3, 0.27],
      [Math.sin(t * 1.3 - 2.7) * 1.8, 0.45 + fly * 1.4, 7.9, 0.09],
    ];
    const flap = fly > 0.05 ? Math.sin(t * 4.2) * 0.75 * fly : Math.sin(t * 1.1) * 0.07;
    return { spine, flap, open: clamp(fly + (f.spread || 0), 0, 1), mouth: Math.max(br, f.roar || 0) };
  }

  function foeSpheres(f) {
    const out = [];
    if (f.type === 'dragon') {
      const s = dragonPose(f).spine;
      const add = (i, r, mult) => out.push({ ...toWorld(f, s[i][0], s[i][1], s[i][2]), r, mult });
      add(0, 0.95, 1.6);
      add(2, 0.8, 1);
      add(3, 1.25, 1);
      add(4, 1.65, 1);
      add(5, 1.35, 1);
      add(6, 0.85, 0.8);
      add(7, 0.55, 0.8);
      return out;
    }
    const k = f.def.size || 1;
    for (let i = 0; i < f.def.hit.length; i++) {
      const [h, r, fw] = f.def.hit[i];
      out.push({ ...toWorld(f, 0, h, -fw * k), r, mult: i ? 1.35 : 1 });
    }
    return out;
  }

  // Le temps change d'un combat à l'autre : jour, nuit, neige ou brouillard (tiré de la graine, donc conservé à la reprise)
  function skyFor(zone, seed, room) {
    const R = rng(seed * 7 + room * 7919 + zone.id.length * 101 + 11);
    R();
    const pick = R(), a = zone.atmo;
    if (pick < 0.25) {
      return { label: 'Nuit', atmo: { ...a, sunColor: [0.55, 0.7, 1.25], zenith: [0.008, 0.012, 0.04], horizon: [0.05, 0.07, 0.15], ground: [0.015, 0.018, 0.03], stars: 1, clouds: 0.25, fog: [0.025, 0.035, 0.07], ambient: 1.5, exposure: 1.35 } };
    }
    if (pick < 0.42 && zone.id !== 'sommet') {
      return { label: 'Neige', atmo: { ...a, weather: 'snow', sunColor: [2.1, 2.2, 2.6], horizon: [0.5, 0.56, 0.66], clouds: 0.85, fog: [0.17, 0.2, 0.27], fogDensity: a.fogDensity * 1.3, wet: 0, layers: [7, 12, 8] } };
    }
    if (pick < 0.55) return { label: 'Brouillard', atmo: { ...a, clouds: 0.85, fogDensity: a.fogDensity * 2.1 } };
    return { label: '', atmo: a };
  }

  class Game {
    constructor(opts) {
      this.R = rng(opts.seed || 1);
      this.seed = opts.seed || 1;
      this.wands = (opts.wands && opts.wands.length ? opts.wands : ['noisetier']).map(E.wand);
      this.boons = {};
      this.grimoire = {};
      // Chaque nouvelle ascension est plus dure que la précédente
      this.tier = Math.min(12, opts.tier || 0);
      this.zone = opts.zone || 0;
      this.room = 0;
      this.gold = 0;
      this.souls = 0;
      this.kills = 0;
      this.time = 0;
      this.revived = false;
      this.events = [];
      this.player = {
        x: 0, y: 0, z: 23, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, maxHp: 100, mana: 100, maxMana: 100, shield: 0,
        dashes: 2, dashCd: 0, dashT: 0, jumps: 0, ground: true, cur: 0, fireCd: 0, powerCd: {}, invuln: 0, aegis: 0, aegisT: 0, swapT: 0, castT: 9, walk: 0,
      };
      const s = opts.save;
      if (s) {
        Object.assign(this, { zone: s.zone, room: s.room, boons: { ...s.boons }, gold: s.gold, souls: s.souls, kills: s.kills, time: s.time, revived: s.revived, grimoire: { ...s.grimoire }, tier: s.tier || 0 });
        Object.assign(this.player, s.player, { powerCd: { ...s.player.powerCd }, cur: Math.min(s.player.cur, this.wands.length - 1) });
      }
      this.startRoom();
      if (s && s.state !== 'fight') {
        // Combat déjà gagné : on revient directement au choix du don ou au marchand
        this.state = s.state;
        this.foes = [];
        this.queue = [];
        this.events = [];
        if (s.choices) this.choices = s.choices.map(E.boonById);
        if (s.stock) this.stock = s.stock.map((i) => ({ ...i }));
      }
    }
    // Point de sauvegarde : de quoi reconstruire l'ascension après avoir quitté la page
    snapshot() {
      const { hp, maxHp, mana, maxMana, cur, powerCd } = this.player;
      return {
        seed: this.seed, wands: this.wands.map((w) => w.id), zone: this.zone, room: this.room, state: this.state,
        boons: { ...this.boons }, grimoire: { ...this.grimoire }, tier: this.tier, gold: this.gold, souls: this.souls, kills: this.kills, time: this.time, revived: this.revived,
        player: { hp, maxHp, mana, maxMana, cur, powerCd: { ...powerCd } },
        choices: this.state === 'cleared' ? this.choices.map((b) => b.id) : null,
        stock: this.state === 'shop' ? this.stock.map((i) => ({ ...i })) : null,
      };
    }
    boon(id) { return this.boons[id] || 0; }
    powerOf(w) { return E.POWERS[this.grimoire[w.id]] || w.power; }
    get wand() { return this.wands[this.player.cur]; }
    get zoneDef() { return E.ZONES[this.zone]; }
    get roomCount() { return this.zoneDef.rooms.length + 1; }
    get isBossRoom() { return this.room >= this.zoneDef.rooms.length; }
    maxDashes() { return 2 + this.boon('bottes'); }
    emit(type, data) { this.events.push({ type, ...data }); }

    startRoom() {
      const z = this.zoneDef, p = this.player;
      const sky = skyFor(z, this.seed + this.zone * 101, this.room);
      this.weather = sky.label;
      this.arena = E.World.build({ ...z, atmo: sky.atmo }, this.seed + this.zone * 101, this.room);
      this.foes = [];
      this.shots = [];
      this.hazards = [];
      this.effects = [];
      this.queue = [];
      this.state = 'fight';
      this.clearT = 0;
      Object.assign(p, { x: 0, z: 23, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, aegis: 0, aegisT: 0, invuln: 1.5, mana: p.maxMana, dashes: this.maxDashes() });
      p.y = this.arena.height(p.x, p.z);
      p.shield = this.boon('egide') * 35;
      if (this.isBossRoom) {
        this.spawn(z.boss, 0, z.boss === 'dragon' ? -12 : -13);
        this.emit('boss', { name: E.FOES[z.boss].name });
      } else {
        const list = z.rooms[this.room];
        const first = Math.ceil(list.length * 0.6);
        list.forEach((type, i) => {
          if (i < first) this.spawnRandom(type, 0.4 + i * 0.25);
          else this.queue.push(type);
        });
      }
      this.emit('room', { zone: this.zone, room: this.room });
    }

    freeSpot(minPlayer) {
      const p = this.player;
      for (let i = 0; i < 60; i++) {
        const a = this.R() * TAU, d = this.R.range(6, this.arena.radius - 6);
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (Math.hypot(x - p.x, z - p.z) < minPlayer) continue;
        if (this.arena.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1.4)) continue;
        return { x, z };
      }
      return { x: -p.x * 0.6, z: -p.z * 0.6 };
    }
    spawnRandom(type, delay) {
      const s = this.freeSpot(12);
      return this.spawn(type, s.x, s.z, delay);
    }
    spawn(type, x, z, delay = 0) {
      const def = E.FOES[type], zd = this.zoneDef;
      const hp = Math.round(def.hp * (def.boss ? 1 : zd.hpMul) * (1 + 0.12 * this.tier));
      const p = this.player;
      const f = {
        type, def, x, y: this.arena.height(x, z) + (def.fly || 0), z, vx: 0, vy: 0, vz: 0, yaw: anglesTo(p.x - x, 0, p.z - z).yaw,
        hp, maxHp: hp, t: this.R() * 10, born: -delay, cd: this.R.range(1, 2.5), act: null, actT: 0, windup: 0, speed: 0,
        slow: 0, frozen: 0, root: 0, burn: 0, burnDps: 0, poison: 0, poisonDps: 0, flash: 0, dead: false, deadT: 0, phase: 0, fly: 0, breath: 0, rear: 0,
      };
      if (type === 'dragon') { f.act = 'intro'; f.fly = 1; f.y += 14; }
      this.foes.push(f);
      f.coat = zd.id;
      // Le gardien de la forêt attend sous l'apparence d'un grand arbre : pas de portail violet
      if (type === 'gardien') { f.act = 'intro'; f.born = 1; }
      else if (delay >= 0) this.emit('spawn', { x, y: f.y, z, boss: !!def.boss });
      return f;
    }

    /* ---------- Dégâts ---------- */
    hurt(dmg, from) {
      const p = this.player;
      if (p.invuln > 0 || this.state !== 'fight') return;
      let d = dmg * this.zoneDef.dmgMul * (this.isBossRoom ? 1.4 : 1) * (1 + 0.08 * this.tier);
      if (p.aegis > 0) { const a = Math.min(p.aegis, d); p.aegis -= a; d -= a; }
      if (p.shield > 0) { const a = Math.min(p.shield, d); p.shield -= a; d -= a; }
      p.hp -= d;
      p.invuln = 0.45;
      if (from && from.def && !from.dead && this.boon('epines') && Math.hypot(p.x - from.x, p.z - from.z) < from.def.radius + 3) this.damage(from, d * 1.5 * this.boon('epines'), { chained: true });
      this.emit('hurt', { dmg: d, from });
      if (p.hp <= 0) {
        if (this.boon('cendres') && !this.revived) {
          this.revived = true;
          p.hp = p.maxHp / 2;
          p.invuln = 2.5;
          this.emit('revive', {});
        } else {
          p.hp = 0;
          this.state = 'dead';
          this.emit('death', {});
        }
      }
    }
    heal(v) {
      const p = this.player;
      p.hp = Math.min(p.maxHp, p.hp + v);
      this.emit('heal', { v });
    }
    damage(f, dmg, o = {}) {
      if (f.dead || f.born < 0 || f.act === 'intro') return 0;
      const me = this.player;
      let d = dmg * (1 + 0.2 * this.boon('force')) * (me.hp < me.maxHp * 0.4 ? 1 + 0.3 * this.boon('fureur') : 1);
      let crit = false;
      if (!o.dot && this.R() < 0.18 * this.boon('critique')) { d *= 2; crit = true; }
      f.hp -= d;
      if (!o.dot && !o.chained && this.boon('sangsue')) me.hp = Math.min(me.maxHp, me.hp + Math.min(d, 60) * 0.02 * this.boon('sangsue'));
      if (!o.dot) {
        f.flash = 0.12;
        this.emit('hit', { x: o.x ?? f.x, y: o.y ?? f.y + 1, z: o.z ?? f.z, dmg: d, crit: crit || o.mult > 1.2, color: o.color || [1, 1, 1], foe: f });
        if (this.boon('brasier')) { f.burn = 3; f.burnDps = Math.max(f.burnDps, 5 * this.boon('brasier')); }
        if (this.R() < 0.12 * this.boon('gel')) f.frozen = Math.max(f.frozen, f.def.boss ? 0.5 : 1.6);
        if (this.boon('chaine') && !o.chained) {
          const n = this.nearest(f, 8, new Set([f]));
          if (n) {
            this.emit('bolt', { from: { x: f.x, y: f.y + 1, z: f.z }, to: { x: n.x, y: n.y + 1, z: n.z }, color: [0.6, 0.7, 1] });
            this.damage(n, d * (0.15 + 0.2 * this.boon('chaine')), { chained: true, color: [0.6, 0.7, 1] });
          }
        }
      }
      if (f.hp <= 0) this.kill(f);
      return d;
    }
    kill(f) {
      if (f.dead) return;
      f.dead = true;
      f.hp = 0;
      f.act = null;
      this.kills++;
      const k = 1 + 0.5 * this.boon('avarice');
      this.gold += Math.round(f.def.gold * k);
      this.souls += Math.round(f.def.soul * k);
      if (this.boon('siphon')) this.heal(6 * this.boon('siphon'));
      this.emit('kill', { foe: f });
      if (this.boon('eclatement') && !f.def.boss) {
        this.emit('explode', { x: f.x, y: f.y + 1, z: f.z, r: 3, color: [1, 0.5, 0.1] });
        this.around(f, 3.5, (o) => this.damage(o, 22 * this.boon('eclatement'), { chained: true }));
      }
      if (f.def.boss) {
        for (const o of this.foes) if (!o.dead) this.kill(o);
        this.hazards.length = 0;
        this.shots = this.shots.filter((s) => s.from === 'p');
        this.queue.length = 0;
      }
    }
    nearest(from, max, skip) {
      let best = null, bd = max;
      for (const f of this.foes) {
        if (f.dead || f.born < 0 || (skip && skip.has(f))) continue;
        const d = Math.hypot(f.x - from.x, f.z - from.z);
        if (d < bd) { bd = d; best = f; }
      }
      return best;
    }
    around(pos, radius, fn) {
      for (const f of this.foes) {
        if (f.dead || f.born < 0) continue;
        const d = Math.hypot(f.x - pos.x, f.z - pos.z);
        if (d < radius + f.def.radius) fn(f, d);
      }
    }

    /* ---------- Sorts du joueur ---------- */
    eye() {
      const p = this.player;
      return { x: p.x, y: p.y + EYE, z: p.z };
    }
    wandTip() {
      const p = this.player, e = this.eye(), d = dirFrom(p.yaw, p.pitch);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      return { x: e.x + d.x * 0.9 + rx * 0.24, y: e.y + d.y * 0.9 - 0.16, z: e.z + d.z * 0.9 + rz * 0.24 };
    }
    // Premier obstacle visé : créature, sol ou rocher
    aim(max = 60) {
      const o = this.eye(), d = dirFrom(this.player.yaw, this.player.pitch);
      let best = max, foe = null, mult = 1;
      for (const f of this.foes) {
        if (f.dead || f.born < 0) continue;
        for (const s of foeSpheres(f)) {
          const t = rayHit(o, d, s, best);
          if (t >= 0 && t < best) { best = t; foe = f; mult = s.mult; }
        }
      }
      for (let t = 0.6; t < best; t += 0.6) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        if (this.solid(x, y, z)) { best = t; foe = null; break; }
      }
      return { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, dist: best, foe, mult };
    }
    solid(x, y, z) {
      const g = this.arena.height(x, z);
      if (y < g) return true;
      for (const o of this.arena.obstacles) {
        if (Math.hypot(o.x - x, o.z - z) < o.r && y < this.arena.height(o.x, o.z) + o.h) return true;
      }
      return false;
    }

    cast() {
      const p = this.player, w = this.wand, a = w.attack;
      const cost = a.mana * (1 - 0.18 * this.boon('sobriete'));
      if (p.fireCd > 0) return;
      if (p.mana < cost) {
        p.fireCd = 0.3;
        this.emit('nomana', {});
        return;
      }
      p.mana -= cost;
      p.fireCd = a.rate * (1 - 0.12 * this.boon('celerite'));
      p.castT = 0;
      const tip = this.wandTip(), target = this.aim(a.range || 60);
      this.emit('cast', { kind: a.kind, color: w.color, ...tip });
      const extra = this.boon('jumeau');
      const scale = extra ? Math.max(0.55, 1 - 0.18 * extra) : 1;
      if (a.kind === 'lightning') {
        this.lightning(tip, target, a, scale, extra);
        return;
      }
      const base = anglesTo(target.x - tip.x, target.y - tip.y, target.z - tip.z);
      const count = (a.count || 1) + extra;
      for (let i = 0; i < count; i++) {
        let yaw = base.yaw, pitch = base.pitch;
        if (a.spread) {
          yaw += (this.R() - 0.5) * a.spread * 2;
          pitch += (this.R() - 0.5) * a.spread * 2;
        } else if (count > 1) yaw += (i - (count - 1) / 2) * 0.06;
        const d = dirFrom(yaw, pitch);
        this.shots.push({
          from: 'p', kind: a.kind, color: w.color, x: tip.x, y: tip.y, z: tip.z, vx: d.x * a.speed, vy: d.y * a.speed, vz: d.z * a.speed,
          speed: a.speed, dmg: a.dmg * scale, r: a.kind === 'lance' ? 0.3 : 0.16, life: a.kind === 'gust' ? 0.42 : 2.2, grav: 0,
          splash: a.splash || 0, pierce: !!a.pierce, homing: a.homing || 0, burn: a.burn || 0, slow: a.slow || 0, poison: a.poison || 0, push: a.push || 0, steal: a.steal || 0, hit: new Set(),
        });
      }
    }
    lightning(tip, target, a, scale, extra) {
      const color = this.wand.color;
      this.emit('bolt', { from: tip, to: target, color });
      if (!target.foe) return;
      const hit = new Set([target.foe]);
      this.damage(target.foe, a.dmg * scale * target.mult, { x: target.x, y: target.y, z: target.z, mult: target.mult, color });
      let from = target.foe, dmg = a.dmg * scale * 0.65;
      for (let i = 0; i < a.chain + extra; i++) {
        const n = this.nearest(from, 9, hit);
        if (!n) break;
        hit.add(n);
        this.emit('bolt', { from: { x: from.x, y: from.y + 1.1, z: from.z }, to: { x: n.x, y: n.y + 1.1, z: n.z }, color });
        this.damage(n, dmg, { chained: true, color });
        from = n;
      }
    }

    power() {
      const p = this.player, w = this.wand, pw = this.powerOf(w);
      const cost = pw.mana * (1 - 0.18 * this.boon('sobriete'));
      if ((p.powerCd[w.id] || 0) > 0) return;
      if (p.mana < cost) { this.emit('nomana', {}); return; }
      p.mana -= cost;
      p.powerCd[w.id] = pw.cd * Math.pow(0.82, this.boon('sablier'));
      p.castT = 0;
      const k = 1 + 0.35 * this.boon('maitrise');
      const color = w.color;
      const at = { x: p.x, y: p.y, z: p.z };
      this.emit('power', { id: pw.sound || pw.id, color, ...at });
      if (pw.id === 'nova') {
        this.around(p, 8, (f, d) => { this.damage(f, 45 * k, { color }); this.shove(f, at, 14); });
        this.shots = this.shots.filter((s) => s.from === 'p' || Math.hypot(s.x - p.x, s.z - p.z) > 9);
      } else if (pw.id === 'meteor') {
        const t = this.aim(32);
        const y = this.arena.height(t.x, t.z);
        this.hazards.push({ owner: 'p', shape: 'circle', x: t.x, y, z: t.z, r: 5, t: 0, delay: 0.85, dmg: 130 * k, color: [1, 0.4, 0.05], fx: 'meteor', burn: 10 });
      } else if (pw.id === 'freeze') {
        this.around(p, 13, (f) => { f.frozen = f.def.boss ? 1.4 : 3.5; this.damage(f, 25 * k, { color }); });
      } else if (pw.id === 'storm') {
        this.around(p, 20, (f) => {
          this.emit('bolt', { from: { x: f.x + 1, y: f.y + 16, z: f.z }, to: { x: f.x, y: f.y + 1, z: f.z }, color, big: true });
          this.damage(f, 80 * k, { color });
        });
      } else if (pw.id === 'bloom') {
        this.heal(35 * k);
        this.around(p, 10, (f) => { f.root = f.def.boss ? 1.2 : 4; this.damage(f, 22 * k, { color }); });
      } else if (pw.id === 'tornado') {
        const d = dirFrom(p.yaw, 0);
        this.effects.push({ kind: 'tornado', x: p.x + d.x * 3, y: p.y, z: p.z + d.z * 3, vx: d.x * 6, vz: d.z * 6, life: 4.2, dps: 42 * k, color, r: 4.2 });
      } else if (pw.id === 'blink') {
        const d = dirFrom(p.yaw, 0);
        const sx = p.x, sz = p.z;
        for (let i = 0; i < 18; i++) {
          p.x += d.x * 0.55;
          p.z += d.z * 0.55;
          this.collide(p, 0.45);
        }
        p.y = Math.max(p.y, this.arena.height(p.x, p.z));
        p.invuln = Math.max(p.invuln, 0.5);
        const len2 = (p.x - sx) ** 2 + (p.z - sz) ** 2 || 1;
        for (const f of this.foes) {
          if (f.dead || f.born < 0) continue;
          const u = clamp(((f.x - sx) * (p.x - sx) + (f.z - sz) * (p.z - sz)) / len2, 0, 1);
          if (Math.hypot(f.x - lerp(sx, p.x, u), f.z - lerp(sz, p.z, u)) < f.def.radius + 1.8) this.damage(f, 60 * k, { color });
        }
        this.emit('blink', { from: { x: sx, y: p.y + 1, z: sz }, to: { x: p.x, y: p.y + 1, z: p.z }, color });
      } else if (pw.id === 'aegis') {
        p.aegis = 70 * k;
        p.aegisT = 6;
      } else if (pw.id === 'pluie') {
        const t = this.aim(36);
        for (let i = 0; i < 8; i++) {
          const x = t.x + (i ? this.R.range(-7, 7) : 0), z = t.z + (i ? this.R.range(-7, 7) : 0);
          this.hazards.push({ owner: 'p', shape: 'circle', x, y: this.arena.height(x, z), z, r: 3.6, t: 0, delay: 0.6 + i * 0.18, dmg: 90 * k, color: [1, 0.4, 0.05], fx: 'meteor', burn: 8 });
        }
      } else if (pw.id === 'trou') {
        const d = dirFrom(p.yaw, 0);
        this.effects.push({ kind: 'tornado', x: p.x + d.x * 8, y: p.y, z: p.z + d.z * 8, vx: 0, vz: 0, life: 5.5, dps: 55 * k, color: [0.45, 0.05, 0.8], r: 8 });
      } else if (pw.id === 'temps') {
        for (const f of this.foes) if (!f.dead) f.frozen = f.def.boss ? 2.5 : 5;
      } else if (pw.id === 'essaim' || pw.id === 'lances') {
        const birds = pw.id === 'essaim', n = birds ? 14 : 24, speed = birds ? 24 : 40;
        for (let i = 0; i < n; i++) {
          const d = dirFrom(p.yaw + (i / n) * TAU, birds ? 0.25 : 0);
          this.shots.push({
            from: 'p', kind: birds ? 'bird' : 'lance', color: birds ? [1, 0.6, 0.15] : [0.7, 0.18, 1], x: p.x + d.x, y: p.y + 1.3, z: p.z + d.z,
            vx: d.x * speed, vy: d.y * speed, vz: d.z * speed, speed, dmg: (birds ? 28 : 45) * k, r: birds ? 0.16 : 0.3, life: birds ? 3 : 1.6, grav: 0,
            splash: 0, pierce: !birds, homing: birds ? 6 : 0, burn: birds ? 4 : 0, slow: 0, poison: 0, push: 0, steal: 0, hit: new Set(),
          });
        }
      } else if (pw.id === 'drain') {
        let taken = 0;
        this.around(p, 13, (f) => {
          taken++;
          this.emit('bolt', { from: { x: f.x, y: f.y + 1.2, z: f.z }, to: { x: p.x, y: p.y + 1, z: p.z }, color: [0.4, 1, 0.5] });
          this.damage(f, 55 * k, { color });
        });
        if (taken) this.heal(Math.min(50, 10 * taken) * k);
      } else if (pw.id === 'soleil') {
        this.emit('explode', { x: p.x, y: p.y + 2, z: p.z, r: 8, color: [1, 0.55, 0.1] });
        this.around(p, 14, (f) => { f.burn = 4; f.burnDps = Math.max(f.burnDps, 20 * k); this.damage(f, 110 * k, { color }); });
      } else if (pw.id === 'cyclones') {
        for (const a of [-0.5, 0, 0.5]) {
          const d = dirFrom(p.yaw + a, 0);
          this.effects.push({ kind: 'tornado', x: p.x + d.x * 3, y: p.y, z: p.z + d.z * 3, vx: d.x * 6, vz: d.z * 6, life: 4.2, dps: 32 * k, color, r: 3.6 });
        }
      }
    }
    shove(f, from, force) {
      if (f.def.boss) return;
      const dx = f.x - from.x, dz = f.z - from.z, d = Math.hypot(dx, dz) || 1;
      f.vx += (dx / d) * force;
      f.vz += (dz / d) * force;
    }

    /* ---------- Boucle ---------- */
    update(dt, input) {
      this.time += dt;
      if (this.state === 'dead' || this.state === 'won') {
        for (const f of this.foes) { f.t += dt; if (f.dead) f.deadT += dt; }
        return;
      }
      if (this.state !== 'fight') return;
      this.updatePlayer(dt, input);
      for (const f of this.foes) this.updateFoe(f, dt);
      this.separate();
      this.updateShots(dt);
      this.updateHazards(dt);
      this.updateEffects(dt);
      this.foes = this.foes.filter((f) => !f.dead || f.deadT < (f.def.boss ? 6 : 1.4));

      const alive = this.foes.filter((f) => !f.dead).length;
      if (this.queue.length && alive <= 2) {
        this.queue.splice(0).forEach((type, i) => this.spawnRandom(type, 0.6 + i * 0.3));
      } else if (!alive && !this.queue.length && this.state === 'fight') {
        this.clearT += dt;
        this.shots = this.shots.filter((s) => s.from === 'p');
        this.hazards.length = 0;
        if (this.clearT > (this.isBossRoom ? 3.5 : 1.4)) {
          if (this.zoneDef.boss === 'dragon') { this.state = 'won'; this.emit('won', {}); }
          else { this.heal(this.player.maxHp * 0.15); this.state = 'cleared'; this.choices = this.boonChoices(); this.emit('cleared', {}); }
        }
      }
    }

    updatePlayer(dt, input) {
      const p = this.player;
      p.yaw = input.yaw;
      p.pitch = input.pitch;
      p.fireCd -= dt;
      p.invuln -= dt;
      p.castT += dt;
      p.swapT = Math.max(0, p.swapT - dt);
      for (const id in p.powerCd) p.powerCd[id] = Math.max(0, p.powerCd[id] - dt);
      if (this.boon('regain')) p.hp = Math.min(p.maxHp, p.hp + 0.8 * this.boon('regain') * dt);
      p.mana = Math.min(p.maxMana, p.mana + 15 * (1 + 0.4 * this.boon('source')) * dt);
      if (p.dashes < this.maxDashes()) {
        p.dashCd += dt;
        if (p.dashCd > 1.5) { p.dashes++; p.dashCd = 0; }
      }
      if (p.aegisT > 0) {
        p.aegisT -= dt;
        if (p.aegisT <= 0) p.aegis = 0;
        this.around(p, 3.2, (f) => this.damage(f, 26 * dt, { dot: true }));
      }
      if (input.slot !== null && input.slot !== undefined) {
        const s = ((input.slot % this.wands.length) + this.wands.length) % this.wands.length;
        if (s !== p.cur) { p.cur = s; p.swapT = 0.28; p.fireCd = Math.max(p.fireCd, 0.2); this.emit('swap', {}); }
      }

      const len = Math.max(1, Math.hypot(input.strafe, input.fwd));
      const sx = input.strafe / len, sz = input.fwd / len;
      const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      const wx = sx * cos - sz * sin, wz = -sx * sin - sz * cos;
      const speed = 7.2 * (1 + 0.12 * this.boon('bottes'));
      if (input.dash && p.dashes > 0 && p.dashT <= 0) {
        p.dashes--;
        p.dashT = 0.17;
        const moving = input.strafe || input.fwd;
        const n = Math.hypot(wx, wz) || 1;
        p.dx = moving ? wx / n : -sin;
        p.dz = moving ? wz / n : -cos;
        p.invuln = Math.max(p.invuln, 0.3);
        this.emit('dash', {});
      }
      if (p.dashT > 0) {
        p.dashT -= dt;
        p.vx = p.dx * 26;
        p.vz = p.dz * 26;
        p.vy = 0;
      } else {
        p.vx = damp(p.vx, wx * speed, p.ground ? 14 : 5, dt);
        p.vz = damp(p.vz, wz * speed, p.ground ? 14 : 5, dt);
        p.vy -= 23 * dt;
      }
      if (input.jump && (p.ground || p.jumps < 2)) {
        p.jumps = p.ground ? 1 : 2;
        p.vy = 8.4;
        p.ground = false;
        this.emit('jump', {});
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      this.collide(p, 0.45);
      for (const f of this.foes) {
        if (f.dead || f.born < 0 || f.def.fly || f.y > p.y + 2.5) continue;
        const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz), min = f.def.radius + 0.4;
        if (d < min && d > 0.001) { p.x = f.x + (dx / d) * min; p.z = f.z + (dz / d) * min; }
      }
      const g = this.arena.height(p.x, p.z);
      if (p.y <= g || (p.ground && p.vy <= 0 && p.y - g < 0.35)) {
        if (!p.ground && p.vy < -9) this.emit('land', {});
        p.y = g;
        p.vy = 0;
        p.ground = true;
        p.jumps = 0;
      } else p.ground = false;
      if (p.ground) p.walk += Math.hypot(p.vx, p.vz) * dt;

      if (input.fire) this.cast();
      if (input.power) this.power();
    }

    collide(e, r) {
      for (const o of this.arena.obstacles) {
        const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), min = o.r + r;
        if (d < min && d > 0.001 && e.y < this.arena.height(o.x, o.z) + o.h) {
          e.x = o.x + (dx / d) * min;
          e.z = o.z + (dz / d) * min;
        }
      }
      const d = Math.hypot(e.x, e.z), max = this.arena.radius - r;
      if (d > max) { e.x *= max / d; e.z *= max / d; }
    }
    separate() {
      const list = this.foes;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.dead) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (b.dead) continue;
          const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.def.radius + b.def.radius;
          if (d < min && d > 0.001) {
            const k = (min - d) / d / 2;
            if (!a.def.boss) { a.x -= dx * k; a.z -= dz * k; }
            if (!b.def.boss) { b.x += dx * k; b.z += dz * k; }
          }
        }
      }
    }

    /* ---------- Créatures ---------- */
    updateFoe(f, dt) {
      if (f.dead) { f.deadT += dt; f.t += dt * 0.3; return; }
      if (f.born < 0) {
        f.born += dt;
        if (f.born >= 0) this.emit('spawn', { x: f.x, y: f.y, z: f.z, boss: !!f.def.boss });
        return;
      }
      f.born += dt;
      f.flash -= dt;
      if (f.type === 'gardien' && f.act === 'intro') { this.gardienIntro(f, dt); return; }
      if (f.burn > 0) { f.burn -= dt; this.damage(f, f.burnDps * dt, { dot: true }); }
      if (f.poison > 0) { f.poison -= dt; this.damage(f, f.poisonDps * dt, { dot: true }); }
      if (f.dead) return;
      const ground = this.arena.height(f.x, f.z);
      if (f.frozen > 0) {
        f.frozen -= dt;
        f.speed = 0;
        return;
      }
      const slow = f.slow > 0 ? 0.55 : 1;
      f.slow -= dt;
      f.root -= dt;
      f.t += dt * slow;
      // Les gardiens enchaînent plus vite, et plus encore quand ils sont aux abois
      f.cd -= dt * slow * (f.def.boss ? (f.hp < f.maxHp * 0.3 ? 1.9 : 1.4) : 1);
      f.actT += dt * slow;
      f.vx = damp(f.vx, 0, 5, dt);
      f.vz = damp(f.vz, 0, 5, dt);
      const p = this.player;
      const dx = p.x - f.x, dz = p.z - f.z, dist = Math.hypot(dx, dz) || 0.01;
      const want = anglesTo(dx, 0, dz).yaw;
      const ox = f.x, oz = f.z;
      const move = (ax, az, v) => {
        if (f.root > 0) return;
        f.x += ax * v * slow * dt;
        f.z += az * v * slow * dt;
      };
      if (f.type === 'dragon') this.dragonAI(f, dt, { dx, dz, dist, want, ground });
      else {
        f.yaw = turn(f.yaw, f.act === 'leap' || f.act === 'dive' ? f.yaw : want, f.def.boss ? 3.5 : 7, dt);
        this['ai_' + f.type](f, dt, { dx: dx / dist, dz: dz / dist, dist, move, ground });
      }
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      if (!f.def.fly && f.type !== 'dragon') {
        if (f.act !== 'leap') f.y = ground;
        this.collide(f, f.def.radius * 0.8);
      } else if (f.type !== 'dragon') this.collide(f, 0.5);
      f.speed = Math.hypot(f.x - ox, f.z - oz) / Math.max(dt, 1e-4);
    }
    start(f, act) {
      f.act = act;
      f.actT = 0;
      f.windup = 0;
      f.done = false;
    }
    end(f, cd) {
      f.act = null;
      f.windup = 0;
      f.cd = cd;
    }
    // Contourne les obstacles en glissant sur le côté
    chase(f, c, v, keep = 0) {
      let ax = c.dx, az = c.dz;
      for (const o of this.arena.obstacles) {
        const ex = f.x - o.x, ez = f.z - o.z, d = Math.hypot(ex, ez), near = o.r + f.def.radius + 1.3;
        if (d < near && -(ex * ax + ez * az) > 0) {
          const side = ex * az - ez * ax > 0 ? 1 : -1;
          ax += (ez / d) * -side * 1.4;
          az += (-ex / d) * -side * 1.4;
        }
      }
      const l = Math.hypot(ax, az) || 1;
      if (c.dist > keep) c.move(ax / l, az / l, v);
    }
    orb(f, height, yawOff, pitchOff, speed, dmg, color, extra = {}) {
      const p = this.player;
      const from = toWorld(f, 0.25, height, -0.6);
      const lead = Math.hypot(p.x - from.x, p.z - from.z) / speed * 0.45;
      const a = anglesTo(p.x + p.vx * lead - from.x, p.y + 1.1 - from.y, p.z + p.vz * lead - from.z);
      const d = dirFrom(a.yaw + yawOff, a.pitch + pitchOff);
      this.shots.push({ from: 'e', kind: 'orb', color, ...from, vx: d.x * speed, vy: d.y * speed, vz: d.z * speed, dmg, r: 0.26, life: 4, grav: 0, hit: new Set(), ...extra });
      this.emit('foecast', { ...from, color });
    }
    circle(x, z, r, delay, dmg, color, extra = {}) {
      this.hazards.push({ owner: 'e', shape: 'circle', x, y: this.arena.height(x, z), z, r, t: 0, delay, dmg, color, ...extra });
    }

    ai_loup(f, dt, c) {
      if (f.act === 'crouch') {
        f.windup = f.actT / 0.4;
        if (f.actT > 0.4) {
          this.start(f, 'leap');
          f.yaw = anglesTo(c.dx, 0, c.dz).yaw;
          f.jx = c.dx * 13;
          f.jz = c.dz * 13;
          f.vy = 5.2;
        }
      } else if (f.act === 'leap') {
        f.x += f.jx * dt;
        f.z += f.jz * dt;
        f.vy -= 20 * dt;
        f.y += f.vy * dt;
        const p = this.player;
        if (!f.done && Math.hypot(p.x - f.x, p.z - f.z) < 1.3 && Math.abs(p.y - f.y) < 1.6) { f.done = true; this.hurt(f.def.dmg, f); }
        if (f.y <= c.ground && f.vy < 0) { f.y = c.ground; this.end(f, this.R.range(1.1, 2.2)); }
      } else {
        this.chase(f, c, f.def.speed, 2);
        if (f.cd > 0 && c.dist < 5) c.move(-c.dz, c.dx, 3.5);
        if (f.cd <= 0 && c.dist < 6.5) this.start(f, 'crouch');
      }
    }
    ai_sorcier(f, dt, c) {
      if (f.act === 'cast') {
        f.windup = f.actT / 0.75;
        if (f.actT > 0.75) {
          this.orb(f, 1.35, 0, 0, 17, f.def.dmg, [0.55, 1, 0.2]);
          this.end(f, this.R.range(1.8, 2.8));
        }
        return;
      }
      if (c.dist > 14) this.chase(f, c, f.def.speed);
      else if (c.dist < 8) c.move(-c.dx, -c.dz, f.def.speed);
      const side = Math.sin(f.t * 0.7) > 0 ? 1 : -1;
      c.move(-c.dz * side, c.dx * side, 1.8);
      if (f.cd <= 0 && c.dist < 32) this.start(f, 'cast');
    }
    ai_gargouille(f, dt, c) {
      const p = this.player;
      const high = c.ground + f.def.fly + Math.sin(f.t * 2) * 0.35;
      if (f.act === 'aim') {
        f.windup = f.actT / 0.65;
        f.y = damp(f.y, high + 0.8, 4, dt);
        if (f.actT > 0.65) {
          this.start(f, 'dive');
          const a = anglesTo(p.x - f.x, p.y + 0.7 - f.y, p.z - f.z);
          const d = dirFrom(a.yaw, a.pitch);
          f.yaw = a.yaw;
          f.jx = d.x * 15;
          f.jy = d.y * 15;
          f.jz = d.z * 15;
        }
      } else if (f.act === 'dive') {
        f.x += f.jx * dt;
        f.y = Math.max(c.ground + 0.5, f.y + f.jy * dt);
        f.z += f.jz * dt;
        if (!f.done && Math.hypot(p.x - f.x, p.y + 1 - f.y, p.z - f.z) < 1.4) { f.done = true; this.hurt(f.def.dmg, f); }
        if (f.actT > 1.0) this.end(f, this.R.range(2.2, 3.5));
      } else {
        f.y = damp(f.y, high, 2.2, dt);
        if (c.dist > 11) c.move(c.dx, c.dz, f.def.speed);
        else if (c.dist < 7) c.move(-c.dx, -c.dz, 3);
        c.move(-c.dz, c.dx, 3 * Math.sin(f.t * 0.4));
        if (f.cd <= 0 && c.dist < 16) this.start(f, 'aim');
      }
    }
    slam(f, radius, dmg, color) {
      const at = toWorld(f, 0, 0, -radius * 0.45);
      this.circle(at.x, at.z, radius, 1.1, dmg, color, { fx: 'slam', foe: f });
    }
    ai_golem(f, dt, c) {
      if (f.act === 'slam') {
        f.windup = f.actT / 1.1;
        if (f.actT > 1.5) this.end(f, 2.2);
        return;
      }
      this.chase(f, c, f.def.speed, 2.4);
      if (f.cd <= 0 && c.dist < 5) { this.start(f, 'slam'); this.slam(f, 4.2, f.def.dmg, [1, 0.45, 0.1]); }
    }
    // L'arbre : la terre tremble, la pierre éclate, le gardien en sort. Invulnérable et immobile.
    gardienIntro(f, dt) {
      const before = f.actT;
      f.actT += dt;
      f.t += dt;
      const passed = (t) => before < t && f.actT >= t;
      const at = { x: f.x, y: f.y, z: f.z };
      // Secousses de plus en plus fortes, puis le calme après la sortie
      if (f.actT < 4.6 && Math.floor(f.actT / 0.2) > Math.floor(before / 0.2)) {
        this.emit('rumble', { ...at, k: 0.3 + 0.55 * smooth(0.2, 2.6, f.actT) });
      }
      if (passed(0.3) || passed(1.6)) this.emit('quake', at);
      if (passed(2.6)) { this.emit('quake', at); this.emit('emerge', at); }
      if (passed(4.5)) this.emit('roar', { big: true });
      if (f.actT >= 6) this.end(f, 0.8);
    }
    ai_gardien(f, dt, c) {
      const rage = f.hp < f.maxHp * 0.5;
      const color = [0.5, 1, 0.3];
      if (f.act === 'slam') {
        f.windup = f.actT / 1.1;
        if (f.actT > 1.5) this.end(f, rage ? 0.8 : 1.6);
      } else if (f.act === 'throw') {
        f.windup = f.actT / 0.9;
        if (f.actT > 0.9 && !f.done) {
          f.done = true;
          const p = this.player;
          for (let i = 0; i < (rage ? 10 : 7); i++) {
            const x = p.x + (i ? this.R.range(-6, 6) : p.vx * 0.6), z = p.z + (i ? this.R.range(-6, 6) : p.vz * 0.6);
            this.circle(x, z, 2.6, 1.15 + i * 0.16, f.def.dmg * 0.8, [1, 0.45, 0.1], { fx: 'rock' });
          }
        }
        if (f.actT > 1.5) this.end(f, rage ? 0.9 : 1.8);
      } else if (f.act === 'summon') {
        f.windup = f.actT / 1;
        if (f.actT > 1) {
          for (let i = 0; i < 3; i++) this.spawnRandom('loup', i * 0.2);
          this.end(f, 2);
        }
      } else {
        this.chase(f, c, f.def.speed * (rage ? 1.45 : 1), 3.5);
        if (f.cd <= 0) {
          f.phase++;
          const wolves = this.foes.filter((o) => !o.dead && o.type === 'loup').length;
          if (f.phase % 4 === 0 && wolves < 2) this.start(f, 'summon');
          else if (c.dist < 8) { this.start(f, 'slam'); this.slam(f, rage ? 10 : 8, f.def.dmg, color); }
          else this.start(f, 'throw');
        }
      }
    }
    teleport(f) {
      const s = this.freeSpot(11);
      this.emit('blink', { from: { x: f.x, y: f.y + 1.5, z: f.z }, to: { x: s.x, y: this.arena.height(s.x, s.z) + 1.5, z: s.z }, color: f.type === 'givreuse' ? [0.5, 0.9, 1] : [0.8, 0.2, 1] });
      f.x = s.x;
      f.z = s.z;
    }
    ai_givreuse(f, dt, c) {
      const color = [0.45, 0.85, 1];
      const third = Math.floor((1 - f.hp / f.maxHp) * 3);
      if (third > (f.third || 0)) {
        f.third = third;
        for (let i = 0; i < 2; i++) this.spawnRandom('gargouille', i * 0.3);
        this.emit('roar', {});
      }
      if (f.act === 'volley') {
        f.windup = f.actT / 0.8;
        if (f.actT > 0.8 && !f.done) {
          f.done = true;
          for (let i = -6; i <= 6; i++) this.orb(f, 1.9, i * 0.1, 0, 19, f.def.dmg, color, { kind: 'ice' });
        }
        if (f.actT > 1.25) this.end(f, 1.3);
      } else if (f.act === 'spikes') {
        f.windup = f.actT / 0.6;
        const n = Math.floor(f.actT / 0.42);
        if (n > (f.count || 0) && n <= 9) {
          f.count = n;
          const p = this.player;
          this.circle(p.x + p.vx * 0.35, p.z + p.vz * 0.35, 2.3, 0.85, f.def.dmg * 1.2, color, { fx: 'spike' });
        }
        if (f.actT > 4.2) this.end(f, 1.4);
      } else {
        if (c.dist < 9) c.move(-c.dx, -c.dz, f.def.speed);
        c.move(-c.dz, c.dx, 2.5 * Math.sin(f.t * 0.6));
        if (f.cd <= 0) {
          f.phase++;
          f.count = 0;
          if (f.phase % 3 === 0 || c.dist < 6) this.teleport(f);
          this.start(f, f.phase % 2 ? 'volley' : 'spikes');
        }
      }
    }
    ai_archimage(f, dt, c) {
      const rage = f.hp < f.maxHp * 0.45;
      if (f.act === 'ring') {
        f.windup = f.actT / 0.7;
        const waves = rage ? 3 : 2;
        const n = Math.floor((f.actT - 0.7) / 0.5) + 1;
        if (f.actT > 0.7 && n > (f.count || 0) && n <= waves) {
          f.count = n;
          for (let i = 0; i < 26; i++) {
            const a = (i / 26) * TAU + n * 0.17;
            this.shots.push({ from: 'e', kind: 'orb', color: [0.8, 0.2, 1], x: f.x, y: c.ground + 1.1, z: f.z, vx: Math.cos(a) * 10, vy: 0, vz: Math.sin(a) * 10, dmg: f.def.dmg, r: 0.3, life: 3.5, grav: 0, follow: true, hit: new Set() });
          }
          this.emit('foecast', { x: f.x, y: c.ground + 1.5, z: f.z, color: [0.8, 0.2, 1] });
        }
        if (f.actT > 2.4) this.end(f, 1.1);
      } else if (f.act === 'pillars') {
        f.windup = f.actT / 0.8;
        if (f.actT > 0.8 && !f.done) {
          f.done = true;
          const p = this.player;
          for (let i = 0; i < (rage ? 16 : 11); i++) {
            const x = p.x + (i ? this.R.range(-9, 9) : 0), z = p.z + (i ? this.R.range(-9, 9) : 0);
            this.circle(x, z, 2.8, 1.1 + i * 0.09, f.def.dmg * 1.4, [1, 0.3, 0.05], { fx: 'pillar' });
          }
        }
        if (f.actT > 2.2) this.end(f, 1);
      } else if (f.act === 'bolts') {
        f.windup = f.actT / 0.5;
        const n = Math.floor((f.actT - 0.5) / 0.22) + 1;
        if (f.actT > 0.5 && n > (f.count || 0) && n <= (rage ? 13 : 9)) {
          f.count = n;
          this.orb(f, 2.1, (this.R() - 0.5) * 0.08, 0, 26, f.def.dmg * 0.8, [0.7, 0.55, 1]);
        }
        if (f.actT > 3.5) this.end(f, 1.2);
      } else if (f.act === 'summon') {
        f.windup = f.actT / 1;
        if (f.actT > 1) {
          for (let i = 0; i < 2; i++) this.spawnRandom('sorcier', i * 0.3);
          if (rage) this.spawnRandom('golem', 0.6);
          this.end(f, 2);
        }
      } else {
        if (c.dist < 10) c.move(-c.dx, -c.dz, f.def.speed);
        c.move(-c.dz, c.dx, 3 * Math.sin(f.t * 0.5));
        if (f.cd <= 0) {
          f.phase++;
          f.count = 0;
          if (f.phase % 2 === 0) this.teleport(f);
          const minions = this.foes.filter((o) => !o.dead && o !== f).length;
          if (f.phase % 5 === 0 && !minions) this.start(f, 'summon');
          else this.start(f, ['ring', 'pillars', 'bolts'][f.phase % 3]);
        }
      }
    }

    /* ---------- Le dragon ---------- */
    dragonAI(f, dt, c) {
      const p = this.player;
      const ratio = f.hp / f.maxHp;
      const rage = ratio < 0.34;
      const fire = [1, 0.35, 0.04];
      f.breath = damp(f.breath, f.act === 'breath' && f.actT > 0.9 ? 1 : 0, 6, dt);
      f.rear = damp(f.rear, (f.act === 'breath' && f.actT <= 0.9) || (f.act === 'roar') || (f.act === 'fireballs') ? 1 : 0, 4, dt);
      f.roar = damp(f.roar || 0, f.act === 'roar' || (f.act === 'intro' && f.actT > 1.6) ? 1 : 0, 8, dt);
      f.spread = damp(f.spread || 0, f.act === 'roar' || f.act === 'tail' ? 0.9 : 0.15, 3, dt);
      f.sweep = 0;

      if (f.act === 'intro') {
        f.fly = 1 - smooth(1.4, 2.8, f.actT);
        f.y = c.ground + 14 * (1 - smooth(0.2, 2.4, f.actT));
        f.yaw = c.want;
        if (f.actT > 2.2 && !f.done) { f.done = true; this.emit('roar', { big: true }); this.emit('quake', { x: f.x, y: c.ground, z: f.z }); }
        if (f.actT > 3.8) this.end(f, 0.6);
        return;
      }
      // Changement de phase : envol
      const phase = ratio < 0.34 ? 2 : ratio < 0.67 ? 1 : 0;
      if (phase > f.phase && f.act !== 'fly') {
        f.phase = phase;
        this.start(f, 'fly');
        f.angle = Math.atan2(f.z, f.x);
        this.emit('roar', { big: true });
        if (phase === 2) for (let i = 0; i < 2; i++) this.spawnRandom('gargouille', 1 + i * 0.4);
      }

      if (f.act === 'fly') {
        f.fly = damp(f.fly, f.actT < 10.5 ? 1 : 0, 2, dt);
        const up = f.actT < 10.5 ? 9 : 0;
        f.y = damp(f.y, c.ground + up + Math.sin(f.t * 4.2) * 0.3 * f.fly, 1.6, dt);
        if (f.actT < 10) {
          f.angle += dt * (rage ? 0.7 : 0.52);
          const tx = Math.cos(f.angle) * 25, tz = Math.sin(f.angle) * 25;
          f.x = damp(f.x, tx, 1.4, dt);
          f.z = damp(f.z, tz, 1.4, dt);
          f.yaw = turn(f.yaw, c.want, 3, dt);
          const n = Math.floor((f.actT - 1.5) / (rage ? 0.45 : 0.65));
          if (f.actT > 1.5 && n > (f.count || 0)) {
            f.count = n;
            const aimed = n % 2 === 0;
            this.circle(aimed ? p.x + p.vx * 0.7 : this.R.range(-32, 32), aimed ? p.z + p.vz * 0.7 : this.R.range(-32, 32), 3.6, 1.35, 26, fire, { fx: 'meteor' });
            if (n % 3 === 0) this.orb(f, 3.4, 0, 0, 22, 18, fire, { kind: 'fire', splash: 2.6 });
          }
        }
        if (f.actT > 12.5 || (f.actT > 10.5 && f.y < c.ground + 0.4)) {
          f.fly = 0;
          f.y = c.ground;
          f.count = 0;
          this.emit('quake', { x: f.x, y: c.ground, z: f.z });
          this.circle(f.x, f.z, 8, 0.05, 20, fire, { fx: 'slam' });
          this.end(f, 1.4);
        }
        return;
      }

      f.fly = damp(f.fly, 0, 4, dt);
      f.y = damp(f.y, c.ground, 8, dt);
      const speed = f.def.speed * (rage ? 1.35 : 1);
      if (f.act === 'breath') {
        // Vise, puis balaie en suivant le joueur avec retard
        f.yaw = turn(f.yaw, c.want, f.actT < 0.9 ? 4 : rage ? 1.15 : 0.8, dt);
        if (f.actT < 0.9) f.windup = f.actT / 0.9;
        else if (f.actT < 3.6) {
          const mouth = toWorld(f, 0, 3.1, -6.3);
          this.emit('breath', { ...mouth, yaw: f.yaw });
          const d = dirFrom(f.yaw, 0);
          const ex = p.x - mouth.x, ez = p.z - mouth.z, along = ex * d.x + ez * d.z, side = Math.abs(ex * d.z - ez * d.x);
          if (along > -3 && along < 17 && side < 1.2 + along * 0.24 && p.y < c.ground + 4.5) {
            // Un rocher protège du souffle
            const covered = this.arena.obstacles.some((o) => {
              const u = ((o.x - mouth.x) * ex + (o.z - mouth.z) * ez) / (ex * ex + ez * ez || 1);
              return o.r > 1 && u > 0.1 && u < 0.95 && Math.hypot(o.x - mouth.x - ex * u, o.z - mouth.z - ez * u) < o.r;
            });
            if (!covered) this.hurt(17, f);
          }
        } else this.end(f, rage ? 0.7 : 1.3);
      } else if (f.act === 'fireballs') {
        f.yaw = turn(f.yaw, c.want, 4, dt);
        f.windup = f.actT / 0.8;
        const n = Math.floor((f.actT - 0.8) / 0.34) + 1;
        if (f.actT > 0.8 && n > (f.count || 0) && n <= (rage ? 10 : 7)) {
          f.count = n;
          this.orb(f, 4.6, (n % 3 - 1) * 0.09, 0, 21, 19, fire, { kind: 'fire', splash: 2.8 });
        }
        if (f.actT > 4.3) this.end(f, rage ? 0.6 : 1.1);
      } else if (f.act === 'tail') {
        f.windup = f.actT / 1;
        f.sweep = Math.sin(f.actT * 5) * 0.8;
        if (f.actT > 1 && !f.done) {
          f.done = true;
          this.hazards.push({ owner: 'e', shape: 'ring', x: f.x, y: c.ground, z: f.z, r: 1, max: 32, speed: 17, t: 0, delay: 0, dmg: 20, color: fire });
          this.emit('quake', { x: f.x, y: c.ground, z: f.z });
        }
        if (f.actT > 2) this.end(f, 1);
      } else if (f.act === 'roar') {
        f.yaw = turn(f.yaw, c.want, 3, dt);
        if (f.actT > 0.5 && !f.done) {
          f.done = true;
          this.emit('roar', { big: true });
          for (let i = 0; i < 16; i++) this.circle(p.x + this.R.range(-10, 10) * (i ? 1 : 0), p.z + this.R.range(-10, 10) * (i ? 1 : 0), 2.8, 1.3 + i * 0.1, 22, fire, { fx: 'meteor' });
        }
        if (f.actT > 2) this.end(f, 1);
      } else {
        f.yaw = turn(f.yaw, c.want, 2.2, dt);
        if (c.dist > 12 && Math.hypot(f.x + c.dx / c.dist * speed * dt, f.z + c.dz / c.dist * speed * dt) < 15) {
          f.x += (c.dx / c.dist) * speed * dt;
          f.z += (c.dz / c.dist) * speed * dt;
        }
        if (f.cd <= 0) {
          f.count = 0;
          f.moves = (f.moves || 0) + 1;
          const next = c.dist < 9 ? (f.moves % 3 === 0 ? 'breath' : 'tail') : ['breath', 'fireballs', 'roar'][f.moves % 3];
          this.start(f, next);
          if (next === 'breath') this.emit('roar', {});
        }
      }
    }

    /* ---------- Projectiles, zones et effets ---------- */
    updateShots(dt) {
      const p = this.player;
      for (const s of this.shots) {
        s.life -= dt;
        if (s.homing) {
          let best = null, bd = 30;
          for (const f of this.foes) {
            if (f.dead || f.born < 0 || s.hit.has(f)) continue;
            const t = foeSpheres(f)[0];
            const d = Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z);
            if (d < bd) { bd = d; best = t; }
          }
          if (best) {
            const k = 1 - Math.exp(-s.homing * dt);
            s.vx = lerp(s.vx, ((best.x - s.x) / bd) * s.speed, k);
            s.vy = lerp(s.vy, ((best.y - s.y) / bd) * s.speed, k);
            s.vz = lerp(s.vz, ((best.z - s.z) / bd) * s.speed, k);
          }
        }
        const steps = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy, s.vz) * dt) / 0.35));
        const h = dt / steps;
        for (let i = 0; i < steps && s.life > 0; i++) {
          s.x += s.vx * h;
          s.y += s.vy * h;
          s.z += s.vz * h;
          if (s.follow) s.y = this.arena.height(s.x, s.z) + 1.1;
          if (s.from === 'p') {
            for (const f of this.foes) {
              if (f.dead || f.born < 0 || s.hit.has(f)) continue;
              const sp = foeSpheres(f).find((q) => Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) < q.r + s.r);
              if (!sp) continue;
              s.hit.add(f);
              this.impact(s, f, sp.mult);
              if (!s.pierce) { s.life = 0; break; }
            }
          } else if (Math.hypot(p.x - s.x, p.z - s.z) < 0.45 + s.r && s.y > p.y - 0.2 && s.y < p.y + 1.95) {
            this.hurt(s.dmg, s);
            s.life = 0;
            this.emit('explode', { x: s.x, y: s.y, z: s.z, r: s.splash || 0.7, color: s.color });
          }
          if (s.life > 0 && this.solid(s.x, s.y, s.z)) {
            s.life = 0;
            if (s.from === 'p') this.splash(s, null);
            else if (s.splash) {
              if (Math.hypot(p.x - s.x, p.y + 1 - s.y, p.z - s.z) < s.splash) this.hurt(s.dmg * 0.7, s);
              this.emit('explode', { x: s.x, y: s.y + 0.2, z: s.z, r: s.splash, color: s.color });
            } else this.emit('impact', { x: s.x, y: s.y, z: s.z, color: s.color });
          }
        }
      }
      this.shots = this.shots.filter((s) => s.life > 0);
    }
    impact(s, f, mult) {
      if (s.slow) f.slow = s.slow;
      if (s.burn) { f.burn = 3; f.burnDps = Math.max(f.burnDps, s.burn); }
      if (s.poison) { f.poison = 4; f.poisonDps = Math.max(f.poisonDps, s.poison); }
      if (s.push) this.shove(f, this.player, s.push);
      const d = this.damage(f, s.dmg * mult, { x: s.x, y: s.y, z: s.z, mult, color: s.color });
      if (s.steal && d) this.heal(d * s.steal);
      this.splash(s, f);
    }
    splash(s, direct) {
      if (!s.splash) {
        if (!direct) this.emit('impact', { x: s.x, y: s.y, z: s.z, color: s.color });
        return;
      }
      this.emit('explode', { x: s.x, y: s.y, z: s.z, r: s.splash, color: s.color });
      for (const f of this.foes) {
        if (f === direct || f.dead || f.born < 0) continue;
        const near = foeSpheres(f).some((q) => Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z) < q.r + s.splash);
        if (!near) continue;
        if (s.burn) { f.burn = 3; f.burnDps = Math.max(f.burnDps, s.burn); }
        if (s.poison) { f.poison = 4; f.poisonDps = Math.max(f.poisonDps, s.poison); }
        this.damage(f, s.dmg * 0.6, { color: s.color });
      }
    }
    updateHazards(dt) {
      const p = this.player;
      for (const h of this.hazards) {
        h.t += dt;
        if (h.shape === 'ring') {
          h.r += h.speed * dt;
          const d = Math.hypot(p.x - h.x, p.z - h.z);
          // L'onde de choc se saute
          if (!h.hit && Math.abs(d - h.r) < 0.7 && p.y - this.arena.height(p.x, p.z) < 0.8) { h.hit = true; this.hurt(h.dmg, h); }
          h.over = h.r > h.max;
          continue;
        }
        if (h.foe && (h.foe.dead || h.foe.frozen > 0)) { h.over = true; continue; }
        if (h.t < h.delay) continue;
        h.over = true;
        this.emit('blast', { x: h.x, y: h.y, z: h.z, r: h.r, color: h.color, fx: h.fx });
        if (h.owner === 'p') {
          this.around(h, h.r, (f) => {
            if (h.burn) { f.burn = 3; f.burnDps = Math.max(f.burnDps, h.burn); }
            this.damage(f, h.dmg, { color: h.color });
          });
        } else if (Math.hypot(p.x - h.x, p.z - h.z) < h.r + 0.3 && p.y - h.y < 2.2) this.hurt(h.dmg, h);
      }
      this.hazards = this.hazards.filter((h) => !h.over);
    }
    updateEffects(dt) {
      for (const e of this.effects) {
        e.life -= dt;
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        if (Math.hypot(e.x, e.z) > this.arena.radius) { e.vx = 0; e.vz = 0; }
        e.y = this.arena.height(e.x, e.z);
        this.around(e, e.r, (f, d) => {
          if (!f.def.boss && d > 0.5) { f.x += ((e.x - f.x) / d) * 7 * dt; f.z += ((e.z - f.z) / d) * 7 * dt; }
          this.damage(f, e.dps * dt, { dot: true });
        });
      }
      this.effects = this.effects.filter((e) => e.life > 0);
    }

    /* ---------- Entre les combats ---------- */
    boonChoices() {
      const pool = E.BOONS.filter((b) => this.boon(b.id) < b.max && (!b.rare || this.isBossRoom || this.R() < 0.25));
      const picks = this.R.shuffle(pool.slice()).slice(0, 2);
      // Une carte sur trois est un grimoire : un pouvoir différent de ceux déjà portés
      const held = this.wands.map((w) => this.powerOf(w).id);
      const free = Object.keys(E.POWERS).filter((id) => !held.includes(id));
      return [...picks, E.boonById('g:' + this.R.shuffle(free)[0])];
    }
    addBoon(id) {
      if (id.startsWith('g:')) {
        this.grimoire[this.wand.id] = id.slice(2);
        this.player.powerCd[this.wand.id] = 0;
        return;
      }
      this.boons[id] = this.boon(id) + 1;
      const p = this.player;
      if (id === 'vigueur') { p.maxHp += 30; p.hp += 30; }
      if (id === 'bottes') p.dashes = this.maxDashes();
    }
    chooseBoon(id) {
      if (this.state !== 'cleared') return;
      if (id) this.addBoon(id);
      else this.heal(25);
      // Le marchand passe après le troisième combat et après chaque gardien
      if (this.isBossRoom || this.room === 2) {
        if (this.isBossRoom) this.heal(this.player.maxHp * 0.5);
        this.state = 'shop';
        this.stock = [
          { id: 'soin', name: 'Fiole de vie', desc: 'Rend la moitié de ta santé.', price: 45 },
          { id: 'don', name: 'Parchemin scellé', desc: 'Un don au hasard.', price: 80 },
          { id: 'coeur', name: 'Gemme de cœur', desc: '+25 vie maximale.', price: 65 },
        ];
      } else this.next();
    }
    buy(id) {
      if (this.state !== 'shop') return false;
      const item = this.stock.find((i) => i.id === id);
      if (!item || item.sold || this.gold < item.price) return false;
      this.gold -= item.price;
      item.sold = true;
      const p = this.player;
      if (id === 'soin') this.heal(p.maxHp / 2);
      if (id === 'coeur') { p.maxHp += 25; p.hp += 25; }
      if (id === 'don') {
        const b = this.boonChoices().find((c) => !c.grimoire);
        if (b) { this.addBoon(b.id); item.got = b.name; }
      }
      return true;
    }
    next() {
      if (this.state !== 'cleared' && this.state !== 'shop') return;
      if (this.isBossRoom) { this.zone++; this.room = this.zoneDef.rooms.length ? 0 : 0; }
      else this.room++;
      this.startRoom();
    }
  }

  Object.assign(E, { Game, dragonPose, foeSpheres, EYE, toWorld });
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);

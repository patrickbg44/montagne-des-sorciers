// Un robot joue des ascensions entières :  node tests/test.js
const assert = require('assert');
for (const f of ['core', 'skin', 'data', 'world', 'game', 'view']) require(`../js/${f}.js`);
const E = globalThis.E;

function play(wands, seed, god) {
  const g = new E.Game({ wands, seed });
  const skin = new E.Skin(150000);
  const dt = 1 / 30;
  const report = { rooms: [], maxVerts: 0, casts: 0, hurt: 0 };
  let roomStart = 0, slot = 0, key = '';
  for (let i = 0; i < 30 * 60 * 90; i++) {
    const p = g.player;
    if (god) { p.hp = p.maxHp; p.mana = p.maxMana; }
    const foes = g.foes.filter((f) => !f.dead && f.born >= 0);
    const target = foes.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const input = { fwd: 0, strafe: Math.sin(i / 40) > 0 ? 1 : -1, yaw: p.yaw, pitch: p.pitch, fire: false, power: false, jump: i % 70 === 0, dash: i % 55 === 0, slot: null };
    if (i % 300 === 0) input.slot = slot++;
    if (target) {
      const s = E.foeSpheres(target)[0];
      const a = E.anglesTo(s.x - p.x, s.y - (p.y + E.EYE), s.z - p.z);
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      Object.assign(input, { yaw: a.yaw, pitch: a.pitch, fire: true, power: i % 45 === 0, fwd: d > 14 ? 1 : d < 8 ? -1 : 0 });
    }
    g.update(dt, input);
    for (const e of g.events) {
      if (e.type === 'cast') report.casts++;
      if (e.type === 'hurt') report.hurt += e.dmg;
    }
    g.events.length = 0;
    assert(Number.isFinite(p.x + p.y + p.z + p.hp + p.mana), 'joueur invalide');
    for (const f of g.foes) assert(Number.isFinite(f.x + f.y + f.z + f.hp + f.yaw), 'créature invalide : ' + f.type);
    if (i % 90 === 0) {
      skin.reset();
      for (const f of g.foes) E.View.drawFoe(skin, f, 0);
      assert(skin.n < skin.max, 'trop de sommets');
      for (let k = 0; k < skin.n * 14; k++) assert(Number.isFinite(skin.data[k]), 'maillage invalide');
      report.maxVerts = Math.max(report.maxVerts, skin.n);
    }
    const now = `${g.zone}.${g.room}`;
    if (now !== key) { key = now; roomStart = g.time; }
    if (g.state === 'cleared' || g.state === 'won' || g.state === 'dead') report.rooms.push(`${now}:${(g.time - roomStart).toFixed(0)}s`);
    if (g.state === 'cleared') g.chooseBoon(g.choices[0] && g.choices[0].id);
    if (g.state === 'shop') { g.buy('soin'); g.buy('don'); g.next(); }
    if (g.state === 'won' || g.state === 'dead') break;
  }
  report.state = g.state;
  report.where = key;
  report.time = Math.round(g.time);
  report.souls = g.souls;
  return report;
}

const all = ['noisetier', 'braise', 'givre', 'foudre', 'ronce', 'tempete', 'ombre', 'phenix'];
console.log('— Invincible, toutes les baguettes par groupes de trois');
for (let i = 0; i < all.length; i += 3) {
  const wands = all.slice(i, i + 3);
  const r = play(wands, 100 + i, true);
  console.log(wands.join('+'), r.state, r.time + 's', 'sommets max', r.maxVerts, r.rooms.join(' '));
  assert.strictEqual(r.state, 'won', `ascension bloquée en ${r.where}`);
}
console.log('— Mortel');
for (const wands of [['noisetier'], ['braise', 'givre'], ['foudre', 'ombre', 'phenix']]) {
  const r = play(wands, 7, false);
  console.log(wands.join('+'), r.state, 'à', r.where, r.time + 's', 'cristaux', r.souls, 'dégâts reçus', Math.round(r.hurt));
}
console.log('— Reprise après rechargement');
{
  const reload = (g) => { const s = JSON.parse(JSON.stringify(g.snapshot())); return new E.Game({ wands: s.wands, seed: s.seed, save: s }); };
  const same = (a, b) => assert.deepStrictEqual(b.snapshot(), a.snapshot());
  const g = new E.Game({ wands: ['braise', 'givre'], seed: 5 });
  g.gold = 500; g.player.hp = 61; g.player.cur = 1;
  same(g, reload(g));
  g.state = 'cleared'; g.choices = g.boonChoices();
  same(g, reload(g));
  g.room = g.zoneDef.rooms.length; g.chooseBoon(null);
  assert.strictEqual(g.state, 'shop');
  g.buy('coeur');
  const r = reload(g);
  same(g, r);
  assert.strictEqual(r.foes.length, 0);
  r.next();
  assert.strictEqual(r.zone, 1);
  console.log('ok');
}
console.log('— Entrée du gardien');
{
  const g = new E.Game({ wands: ['noisetier'], seed: 3 });
  g.state = 'cleared'; g.room = g.zoneDef.rooms.length - 1; g.next();
  const boss = g.foes[0], skin = new E.Skin(150000);
  assert.strictEqual(boss.act, 'intro');
  let max = 0;
  for (let i = 0; i < 30 * 7; i++) {
    if (i < 30 * 5) assert.strictEqual(g.damage(boss, 50), 0, 'invulnérable pendant l’entrée');
    g.update(1 / 30, { fwd: 0, strafe: 0, yaw: 0, pitch: 0 });
    g.events.length = 0;
    skin.reset();
    E.View.drawFoe(skin, boss, 0);
    max = Math.max(max, skin.n);
    for (let k = 0; k < skin.n * 14; k++) assert(Number.isFinite(skin.data[k]));
  }
  assert.notStrictEqual(boss.act, 'intro');
  console.log('ok, sommets max', max);
}
console.log('— Grimoires et difficulté');
{
  for (const id of Object.keys(E.POWERS)) {
    const g = new E.Game({ wands: ['noisetier'], seed: 9 });
    g.grimoire.noisetier = id;
    for (const k of ['sangsue', 'epines', 'celerite', 'fureur', 'eclatement', 'regain']) g.boons[k] = 1;
    for (let i = 0; i < 30 * 6; i++) {
      g.player.hp = g.player.maxHp;
      g.update(1 / 30, { fwd: 0, strafe: 0, yaw: 0, pitch: 0, fire: true, power: i === 45 });
      g.events.length = 0;
      for (const f of g.foes) assert(Number.isFinite(f.hp + f.x), id);
    }
    assert((g.player.powerCd.noisetier || 0) > 0, 'pouvoir non lancé : ' + id);
  }
  const easy = new E.Game({ seed: 4 }), hard = new E.Game({ seed: 4, tier: 5 });
  assert(hard.foes[0].maxHp > easy.foes[0].maxHp * 1.5);
  assert(easy.boonChoices().some((c) => c.grimoire));
  console.log('ok,', Object.keys(E.POWERS).length, 'pouvoirs,', E.BOONS.length, 'dons');
}
console.log('— Chaque baguette');
for (const w of E.WANDS) {
  const g = new E.Game({ wands: [w.id], seed: 12 });
  let casts = 0;
  for (let i = 0; i < 30 * 5; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 30, { fwd: 0, strafe: 0, yaw: 0, pitch: 0, fire: true, power: i === 40 });
    casts += g.events.filter((e) => e.type === 'cast').length;
    g.events.length = 0;
  }
  assert(casts > 3 && g.player.powerCd[w.id] > 0, w.id);
}
console.log('ok,', E.WANDS.length, 'baguettes');
console.log('Tout va bien.');

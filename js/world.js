/* La montagne : relief, forêts, rochers, ruines. Fonctionne aussi sans navigateur. */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, lerp, smooth, rng } = E;
  const TAU = Math.PI * 2;
  const T = E.TEX;
  const RADIUS = 38, CAMP_RADIUS = 26;

  const hash = (x, z, s) => {
    let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x, z, s) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx);
    fz = fz * fz * (3 - 2 * fz);
    return lerp(lerp(hash(ix, iz, s), hash(ix + 1, iz, s), fx), lerp(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), fx), fz);
  };
  const fbm = (x, z, s) => vnoise(x, z, s) * 0.55 + vnoise(x * 2.1, z * 2.1, s + 1) * 0.3 + vnoise(x * 4.3, z * 4.3, s + 2) * 0.15;

  function heightFn(kind, seed, RADIUS) {
    return (x, z) => {
      const r = Math.hypot(x, z);
      let h = (fbm(x * 0.09, z * 0.09, seed) - 0.5) * (kind === 'ruines' || kind === 'camp' ? 0.5 : kind === 'sommet' ? 0.9 : 1.5);
      h += (vnoise(x * 0.5, z * 0.5, seed + 7) - 0.5) * 0.12;
      if (kind === 'ruines') h *= smooth(8, 16, r);
      if (kind === 'sommet') {
        // Au sommet, le vide : le sol plonge au-delà de l'arène
        h -= smooth(RADIUS + 1, RADIUS + 13, r) * (16 + fbm(x * 0.13, z * 0.13, seed + 3) * 14);
      } else {
        const wall = kind === 'camp' ? 7 : 8;
        h += smooth(RADIUS - 0.5, RADIUS + 15, r) * (wall + fbm(x * 0.07, z * 0.07, seed + 3) * 11);
        const ridge = 1 - Math.abs(2 * fbm(x * 0.17, z * 0.17, seed + 11) - 1);
        h += smooth(RADIUS + 0.5, RADIUS + 9, r) * ridge * ridge * ridge * 5.5;
        // Le versant continue de monter vers le nord
        h += smooth(RADIUS, RADIUS + 34, -z) * 9;
      }
      return h;
    };
  }

  /* ---------- Accumulateur au format du décor : position, normale, teinte, matière, émission ---------- */
  class Mesh {
    constructor() {
      this.a = [];
      this.l = [];
      this.skin = new E.Skin(60000);
    }
    vert(p, n, tint, mat, emit) {
      this.a.push(p[0], p[1], p[2], n[0], n[1], n[2], tint[0], tint[1], tint[2], mat, emit);
    }
    // Construit avec le constructeur lisse puis recopie
    solid(fn) {
      const s = this.skin;
      s.reset();
      fn(s);
      const d = s.data;
      for (let i = 0; i < s.n; i++) {
        const o = i * 14;
        this.a.push(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 8], d[o + 9], d[o + 10], d[o + 11], d[o + 12]);
      }
    }
    // Feuillage : position, normale, teinte, uv, sorte (0 rameau, 1 brin, 2 fougère, 3 enneigé)
    leafVert(p, n, tint, u, v, kind) {
      this.l.push(p[0], p[1], p[2], n[0], n[1], n[2], tint[0], tint[1], tint[2], u, v, kind);
    }
    // Rameau courbé : trois points sur la nervure, largeur de chaque côté
    frond(spine, sx, sz, width, droop, n, tint, kind) {
      const edge = (i, side) => {
        const p = spine[i], w = width[i] * side;
        return [p[0] + sx * w, p[1] - Math.abs(w) * droop, p[2] + sz * w];
      };
      const last = spine.length - 1;
      for (let i = 0; i < last; i++) {
        for (const side of [-1, 1]) {
          const u0 = i / last, u1 = (i + 1) / last;
          const a = [spine[i], u0, 0], b = [spine[i + 1], u1, 0], c = [edge(i + 1, side), u1, side], d = [edge(i, side), u0, side];
          const nn = [n[0] + sx * side * 0.35, n[1], n[2] + sz * side * 0.35];
          for (const q of [a, b, c, a, c, d]) this.leafVert(q[0], nn, tint, q[1], q[2], kind);
        }
      }
    }
  }

  function box(s, sx, sy, sz, o) {
    const x = sx / 2, y = sy / 2, z = sz / 2;
    s.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], o);
    s.quad([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], o);
    s.quad([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], o);
    s.quad([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], o);
    s.quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], o);
    s.quad([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], o);
  }

  function rock(m, R, x, y, z, sx, sy, sz, o) {
    m.solid((s) => {
      const seg = E.World.lite ? 7 : o.seg || 18, rings = E.World.lite ? 5 : o.rings || 13, pts = [];
      const off = R() * 40;
      for (let j = 0; j <= rings; j++) {
        const row = [];
        const b = (j / rings) * Math.PI - Math.PI / 2;
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * TAU;
          const k = j === 0 || j === rings ? 1 : 0.68 + 0.56 * fbm(Math.cos(a) * 2.2 + b * 2.4 + off, Math.sin(a) * 2.2 - b * 1.7 + off, 5) + 0.14 * (fbm(Math.cos(a) * 7 + b * 6, Math.sin(a) * 7 + off, 9) - 0.5);
          row.push([x + Math.cos(a) * Math.cos(b) * sx * k, y + Math.sin(b) * sy * (0.8 + 0.2 * k), z + Math.sin(a) * Math.cos(b) * sz * k]);
        }
        pts.push(row);
      }
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < seg; i++) {
          const a = pts[j][i], b = pts[j][(i + 1) % seg], c = pts[j + 1][(i + 1) % seg], d = pts[j + 1][i];
          const cap = o.cap && j >= rings - (E.World.lite ? 1 : 3) && o.mat !== 20;
          const opt = cap ? { ...o, mat: o.cap, col: [1, 1, 1] } : o;
          if (j > 0) s.tri(a, c, b, opt);
          if (j < rings - 1) s.tri(a, d, c, opt);
        }
      }
    });
  }

  function pine(m, R, x, y, z, h, snowy, bare = 0.18) {
    const lite = E.World.lite;
    const lean = [(R() - 0.5) * 0.3, (R() - 0.5) * 0.3];
    const at = (k) => [x + lean[0] * k * k, y + h * k, z + lean[1] * k * k];
    m.solid((s) => {
      const pts = [[x, y - 0.4, z, 0.062 * h]];
      for (let i = 0; i <= 6; i++) {
        const k = i / 6, p = at(k);
        pts.push([p[0], p[1] + (i ? 0 : 0.12), p[2], i ? 0.028 * h * (1 - k) + 0.03 : 0.042 * h]);
      }
      s.tube(pts, lite ? 6 : 14, { col: [1, 1, 1], mat: T.bark });
      // Branches mortes sous la couronne
      for (let i = 0; i < (lite ? 2 : 6); i++) {
        const k = 0.08 + R() * bare, a = R() * TAU, p = at(k), l = 0.3 + R() * 0.7;
        s.tube([[...p, 0.035], [p[0] + Math.cos(a) * l, p[1] - l * 0.25, p[2] + Math.sin(a) * l, 0.006]], 4, { col: [0.7, 0.65, 0.6], mat: T.bark });
      }
    });
    const tiers = Math.round(h * (lite ? 0.95 : 2.2));
    const count = lite ? 5 : 7;
    for (let t = 0; t < tiers; t++) {
      const k = bare + ((t + R() * 0.6) / tiers) * (1 - bare);
      const c = at(k);
      const len = h * 0.25 * (1 - k) + 0.45;
      const spin = R() * TAU;
      const shade = 0.7 + R() * 0.55 + k * 0.2;
      for (let b = 0; b < count; b++) {
        const a = spin + (b / count) * TAU + (R() - 0.5) * 0.6;
        const dx = Math.cos(a), dz = Math.sin(a), l = len * (0.7 + R() * 0.55), droop = l * (0.12 + R() * 0.32);
        const w = l * (lite ? 0.46 : 0.36);
        m.frond(
          [[c[0], c[1] + 0.06, c[2]], [c[0] + dx * l * 0.5, c[1] - droop * 0.3, c[2] + dz * l * 0.5], [c[0] + dx * l, c[1] - droop * (0.75 + R() * 0.3), c[2] + dz * l]],
          -dz, dx, [w * 0.55, w, w * 0.5], 0.3, [dx * 0.4, 0.85, dz * 0.4],
          [0.045 * shade, 0.095 * shade, 0.038 * shade], snowy && R() > 0.3 ? 3 : 0,
        );
      }
    }
    // Flèche au sommet
    const top = at(1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU, dx = Math.cos(a), dz = Math.sin(a);
      m.frond([[top[0] + dx * 0.22, top[1] - 0.75, top[2] + dz * 0.22], [top[0] + dx * 0.11, top[1] - 0.15, top[2] + dz * 0.11], [top[0], top[1] + 0.5, top[2]]],
        -dz, dx, [0.24, 0.17, 0.03], 0, [dx, 0.5, dz], [0.055, 0.11, 0.045], snowy ? 3 : 0);
    }
  }

  function deadTree(m, R, x, y, z, h) {
    m.solid((s) => {
      const o = { col: [0.6, 0.55, 0.52], mat: T.bark };
      const top = [x + (R() - 0.5), y + h, z + (R() - 0.5)];
      s.tube([[x, y - 0.3, z, 0.34], [lerp(x, top[0], 0.3), y + h * 0.35, lerp(z, top[2], 0.3), 0.2], [lerp(x, top[0], 0.65) + 0.15, y + h * 0.7, lerp(z, top[2], 0.65), 0.11], [...top, 0.02]], 8, o);
      for (let i = 0; i < 6; i++) {
        const k = 0.35 + R() * 0.55, a = R() * TAU, l = 0.6 + R() * 1.4;
        const p = [lerp(x, top[0], k), y + h * k, lerp(z, top[2], k)];
        const mid = [p[0] + Math.cos(a) * l * 0.6, p[1] + l * 0.25, p[2] + Math.sin(a) * l * 0.6];
        s.tube([[...p, 0.09], [...mid, 0.05], [mid[0] + Math.cos(a + 0.6) * l * 0.4, mid[1] + l * 0.5, mid[2] + Math.sin(a + 0.6) * l * 0.4, 0.008]], 5, o);
      }
    });
  }

  function grass(m, R, x, y, z, size, tint) {
    const blades = E.World.lite ? 6 : 10;
    for (let i = 0; i < blades; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * 0.3, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
      const h = size * (0.55 + R() * 0.95), lean = h * (0.15 + R() * 0.55), w = 0.009 + R() * 0.011;
      const dir = a + (R() - 0.5) * 1.6, ux = Math.cos(dir), uz = Math.sin(dir), sx = -uz * w, sz = ux * w;
      const n = [ux * 0.3, 0.92, uz * 0.3];
      const c = [tint[0] * (0.8 + R() * 0.4), tint[1] * (0.8 + R() * 0.4), tint[2]];
      const l0 = [bx - sx, y - 0.04, bz - sz], r0 = [bx + sx, y - 0.04, bz + sz];
      const mx = bx + ux * lean * 0.35, mz = bz + uz * lean * 0.35;
      const l1 = [mx - sx * 0.7, y + h * 0.62, mz - sz * 0.7], r1 = [mx + sx * 0.7, y + h * 0.62, mz + sz * 0.7];
      const tip = [bx + ux * lean, y + h * 0.94, bz + uz * lean];
      for (const [p, u, v] of [[l0, -1, 0], [r0, 1, 0], [r1, 1, 0.62], [l0, -1, 0], [r1, 1, 0.62], [l1, -1, 0.62], [l1, -1, 0.62], [r1, 1, 0.62], [tip, 0, 1]]) {
        m.leafVert(p, n, c, u, v, 1);
      }
    }
  }

  function fern(m, R, x, y, z, size) {
    const count = E.World.lite ? 5 : 8, spin = R() * TAU, shade = 0.8 + R() * 0.5;
    for (let i = 0; i < count; i++) {
      const a = spin + (i / count) * TAU + (R() - 0.5) * 0.5, dx = Math.cos(a), dz = Math.sin(a), l = size * (0.7 + R() * 0.6);
      m.frond([[x, y - 0.02, z], [x + dx * l * 0.3, y + l * 0.55, z + dz * l * 0.3], [x + dx * l * 0.68, y + l * 0.6, z + dz * l * 0.68], [x + dx * l, y + l * 0.28, z + dz * l]],
        -dz, dx, [l * 0.05, l * 0.24, l * 0.18, l * 0.03], 0.15, [dx * 0.35, 0.9, dz * 0.35], [0.075 * shade, 0.165 * shade, 0.04 * shade], 2);
    }
  }

  function crystal(m, R, x, y, z, h, color) {
    m.solid((s) => {
      for (let i = 0; i < 5; i++) {
        const a = R() * TAU, t = i ? 0.45 : 0.05, len = i ? h * (0.35 + R() * 0.4) : h;
        const tip = [x + Math.cos(a) * t * len, y + len, z + Math.sin(a) * t * len];
        const mid = [lerp(x, tip[0], 0.7), lerp(y, tip[1], 0.7), lerp(z, tip[2], 0.7)];
        s.tube([[x, y - 0.2, z, len * 0.13], [...mid, len * 0.1], [...tip, 0.01]], 5, { col: color, mat: 14, emit: i ? 1.6 : 2.4 });
      }
    });
  }

  function column(m, R, x, y, z, h, broken) {
    m.solid((s) => {
      const o = { col: [1, 0.98, 0.95], mat: T.sandstone };
      s.push().translate(x, y + 0.16, z);
      box(s, 1.5, 0.5, 1.5, { col: [0.85, 0.85, 0.85], mat: T.stone });
      s.pop();
      s.tube([[x, y + 0.3, z, 0.6], [x, y + 0.55, z, 0.48], [x, y + h * 0.6, z, 0.47], [x, y + h, z, 0.42]], 16, o);
      if (!broken) {
        s.push().translate(x, y + h + 0.2, z);
        box(s, 1.25, 0.42, 1.25, { col: [0.9, 0.9, 0.9], mat: T.stone });
        s.pop();
      }
    });
    if (broken) rock(m, R, x, y + h, z, 0.5, 0.35, 0.5, { col: [1, 0.98, 0.95], mat: T.sandstone, seg: 8, rings: 5 });
  }

  function brazier(m, arena, x, y, z, color) {
    m.solid((s) => {
      const o = { col: [0.25, 0.22, 0.2], mat: T.metal };
      s.tube([[x, y - 0.1, z, 0.32], [x, y + 0.1, z, 0.12], [x, y + 1, z, 0.09], [x, y + 1.15, z, 0.34], [x, y + 1.32, z, 0.42]], 12, o);
    });
    arena.fires.push({ x, y: y + 1.38, z, s: 0.34, color });
  }

  function dome(m, x, y, z, r, color, emit) {
    m.solid((s) => s.ellipsoid([x, y, z], [r, r * 0.6, r], 8, 5, { col: color, mat: 14, emit }));
  }

  function terrain(m, arena, kind, seed) {
    const h = arena.height, k = arena.radius / CAMP_RADIUS, size = Math.round((kind === 'sommet' ? 46 : 66) * k), step = (E.World.lite ? 2 : 1.1) * k;
    const n = Math.ceil((size * 2) / step);
    const vert = (i, j) => {
      const x = -size + i * step, z = -size + j * step, e = 0.4;
      const nx = h(x - e, z) - h(x + e, z), ny = 2 * e, nz = h(x, z - e) - h(x, z + e), l = Math.hypot(nx, ny, nz);
      // Sentier qui serpente vers le haut, ou place dallée
      let path = 0;
      if (kind === 'ruines') path = 1 - smooth(10 * k, 14 * k, Math.hypot(x, z));
      else if (kind === 'sommet') path = smooth(0.45, 0.62, fbm(x * 0.1, z * 0.1, seed + 9)) * 0.9;
      else if (kind === 'col') path = smooth(0.58, 0.7, fbm(x * 0.08, z * 0.08, seed + 9));
      else path = 1 - smooth(1.6, 3.4, Math.abs(x - Math.sin(z * 0.13) * 5 - (fbm(z * 0.2, 1, seed) - 0.5) * 3));
      const shade = 0.82 + 0.36 * fbm(x * 0.16, z * 0.16, seed + 4);
      return { p: [x, h(x, z), z], n: [nx / l, ny / l, nz / l], path, tint: kind === 'sommet' ? [shade * 0.55, shade * 0.5, shade * 0.5] : [shade, shade, shade] };
    };
    let prev = null;
    for (let j = 0; j <= n; j++) {
      const row = [];
      for (let i = 0; i <= n; i++) row.push(vert(i, j));
      if (prev) {
        for (let i = 0; i < n; i++) {
          for (const v of [prev[i], row[i], row[i + 1], prev[i], row[i + 1], prev[i + 1]]) m.vert(v.p, v.n, v.tint, 20, v.path);
        }
      }
      prev = row;
    }
  }

  // La cime lointaine, avec sa lueur
  function peak(m, R, cz, height, radius, seed) {
    const seg = E.World.lite ? 22 : 48, rings = E.World.lite ? 10 : 20, pts = [];
    for (let j = 0; j <= rings; j++) {
      const k = j / rings, row = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU;
        const rr = radius * Math.pow(1 - k, 1.25) * (0.7 + 0.6 * fbm(Math.cos(a) * 3 + k * 5, Math.sin(a) * 3, seed)) + 3 * (1 - k) + 0.5;
        row.push([Math.cos(a) * rr, -4 + height * k + (fbm(i * 0.6, j * 0.6, seed + 2) - 0.5) * 8, cz + Math.sin(a) * rr]);
      }
      pts.push(row);
    }
    m.solid((s) => {
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < seg; i++) {
          const a = pts[j][i], b = pts[j][(i + 1) % seg], c = pts[j + 1][(i + 1) % seg], d = pts[j + 1][i];
          const snow = j + fbm(i * 0.5, j * 0.5, seed + 5) * 6 > rings * 0.72;
          const o = snow ? { col: [0.95, 0.97, 1], mat: T.snow } : { col: [0.75, 0.72, 0.75], mat: T.rock };
          s.tri(a, c, b, o);
          s.tri(a, d, c, o);
        }
      }
    });
  }

  function build(zone, seed, room = 0) {
    const kind = zone.id;
    const R = rng(seed * 131 + room * 17 + 3);
    const radius = kind === 'camp' ? CAMP_RADIUS : RADIUS;
    const k = radius / CAMP_RADIUS, more = (n) => Math.round(n * k);
    const height = heightFn(kind, seed % 1000, radius);
    const arena = { kind, radius, height, obstacles: [], fires: [], lights: [], atmo: zone.atmo, id: kind };
    const m = new Mesh();
    terrain(m, arena, kind, seed % 1000);
    const free = (x, z, r) => Math.hypot(x, z - 16 * k) > 6 && Math.hypot(x, z) > 4 && arena.obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 1.6);
    const spot = (min, max) => {
      const a = R() * TAU, d = Math.sqrt(R.range(min * min, max * max)) * k;
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    const scatter = (count, min, max, r, fn) => {
      count = more(more(count));
      for (let i = 0, tries = 0; i < count && tries < count * 8; tries++) {
        const [x, z] = spot(min, max);
        if (r && !free(x, z, r)) continue;
        fn(x, z, height(x, z));
        if (r) arena.obstacles.push({ x, z, r, h: 6 });
        i++;
      }
    };
    const stone = (col) => ({ col, mat: kind === 'foret' || kind === 'camp' ? 20 : T.rock });

    if (kind === 'foret' || kind === 'camp') {
      const inner = kind === 'camp' ? 0 : 9;
      scatter(inner, 7, 22, 0.55, (x, z, y) => pine(m, R, x, y, z, R.range(8, 12), false, 0.4));
      // La forêt tout autour
      for (let i = 0; i < more(E.World.lite ? 46 : 130); i++) {
        const [x, z] = spot(25, 48);
        if (kind === 'camp' && z < -20 && z > -30 && Math.abs(x) < 10) continue;
        pine(m, R, x, height(x, z), z, R.range(6, 12), false);
      }
      scatter(kind === 'camp' ? 4 : 7, 8, 23, 1.2, (x, z, y) => rock(m, R, x, y + 0.2, z, R.range(1, 1.6), R.range(0.7, 1.3), R.range(1, 1.6), stone([0.9, 0.95, 0.9])));
      for (let i = 0; i < more(E.World.lite ? 300 : 6500); i++) {
        const [x, z] = spot(1, 33);
        const path = Math.abs(x - Math.sin(z * 0.13) * 5);
        if (path < 2.6) continue;
        grass(m, R, x, height(x, z), z, R.range(0.11, 0.33), R() > 0.85 ? [0.3, 0.22, 0.07] : [0.1, 0.19, 0.045]);
      }
      for (let i = 0; i < more(E.World.lite ? 24 : 150); i++) {
        const [x, z] = spot(8, 31);
        if (Math.abs(x - Math.sin(z * 0.13) * 5) < 3) continue;
        fern(m, R, x, height(x, z), z, R.range(0.45, 0.95));
      }
      for (let i = 0; i < more(E.World.lite ? 20 : 70); i++) {
        const [x, z] = spot(26.5, 36), big = R.range(0.6, 2.4);
        rock(m, R, x, height(x, z), z, big, big * R.range(0.6, 1.2), big, stone([0.85, 0.88, 0.85]));
      }
      scatter(26, 6, 27, 0, (x, z, y) => {
        for (let k = 0; k < 4; k++) dome(m, x + R.range(-0.3, 0.3), y + R.range(0.05, 0.16), z + R.range(-0.3, 0.3), R.range(0.04, 0.1), [0.15, 0.75, 0.7], 1.6);
      });
    }
    if (kind === 'col') {
      scatter(6, 8, 22, 0.55, (x, z, y) => pine(m, R, x, y, z, R.range(7, 10), true, 0.42));
      for (let i = 0; i < more(E.World.lite ? 26 : 60); i++) {
        const [x, z] = spot(27, 44);
        pine(m, R, x, height(x, z), z, R.range(5, 9), true);
      }
      scatter(10, 7, 23, 1.3, (x, z, y) => rock(m, R, x, y + 0.3, z, R.range(1, 1.9), R.range(0.9, 1.8), R.range(1, 1.9), { col: [0.9, 0.93, 1], mat: 20 }));
      scatter(7, 12, 24, 0.7, (x, z, y) => {
        crystal(m, R, x, y, z, R.range(1.6, 3), [0.25, 0.65, 1]);
        arena.lights.push({ x, y: y + 1.4, z, r: 1.2, g: 3.4, b: 6, radius: 9 });
      });
      for (let i = 0; i < more(40); i++) {
        const [x, z] = spot(25, 36);
        rock(m, R, x, height(x, z), z, R.range(1.5, 3.5), R.range(1, 3.5), R.range(1.5, 3.5), { col: [0.85, 0.9, 1], mat: 20 });
      }
    }
    if (kind === 'ruines') {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.31, x = Math.cos(a) * 14 * k, z = Math.sin(a) * 14 * k, broken = R() > 0.55;
        if (!free(x, z, 0.7)) continue;
        column(m, R, x, height(x, z), z, broken ? R.range(1.8, 3.4) : 6.2, broken);
        arena.obstacles.push({ x, z, r: 0.75, h: broken ? 3 : 7 });
      }
      // Arches de l'ancienne académie
      for (const [ax, az, ry] of [[0, -23 * k, 0], [-23 * k, 0, Math.PI / 2], [23 * k, 0, Math.PI / 2]]) {
        const y = height(ax, az);
        m.solid((s) => {
          s.push().translate(ax, y, az).rotY(ry);
          for (const side of [-4, 4]) {
            s.push().translate(side, 3, 0);
            box(s, 1.5, 6.4, 1.6, { col: [0.95, 0.9, 0.85], mat: T.sandstone });
            s.pop();
          }
          for (let i = 0; i <= 12; i++) {
            const a = (i / 12) * Math.PI;
            s.push().translate(Math.cos(a) * 4, 6 + Math.sin(a) * 3.2, 0).rotZ(a - Math.PI / 2);
            box(s, 1.25, 1.05, 1.5, { col: [0.9, 0.85, 0.8], mat: T.stone });
            s.pop();
          }
          s.pop();
        });
        for (const side of [-4, 4]) arena.obstacles.push({ x: ax + Math.cos(ry) * side, z: az - Math.sin(ry) * side, r: 1.1, h: 8 });
      }
      for (const [x, z] of [[-9 * k, -9 * k], [9 * k, -9 * k], [-9 * k, 9 * k], [9 * k, 9 * k]]) {
        brazier(m, arena, x, height(x, z), z, [1, 0.45, 0.12]);
        arena.obstacles.push({ x, z, r: 0.45, h: 1.4 });
      }
      for (let i = 0; i < more(46); i++) {
        const [x, z] = spot(24, 37), y = height(x, z);
        if (R() > 0.55) column(m, R, x, y - 0.4, z, R.range(1.5, 6), R() > 0.4);
        else rock(m, R, x, y, z, R.range(1, 3), R.range(0.8, 2.4), R.range(1, 3), stone([0.9, 0.82, 0.85]));
      }
      scatter(8, 16, 25, 0.5, (x, z, y) => deadTree(m, R, x, y, z, R.range(4, 7)));
      scatter(30, 10, 25, 0, (x, z, y) => rock(m, R, x, y + 0.05, z, R.range(0.15, 0.5), R.range(0.1, 0.3), R.range(0.15, 0.5), { col: [1, 0.95, 0.9], mat: T.sandstone, seg: 7, rings: 4 }));
    }
    if (kind === 'sommet') {
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * TAU + R() * 0.1, d = R.range(27.5, 31) * k, x = Math.cos(a) * d, z = Math.sin(a) * d;
        const h = R.range(2, 9);
        m.solid((s) => s.tube([[x, height(x, z) - 3, z, R.range(1.2, 2.2)], [x * 1.01 + R.range(-0.5, 0.5), height(x, z) + h * 0.5, z * 1.01, 0.8], [x * 1.04, height(x, z) + h, z * 1.04, 0.03]], 7, { col: [0.45, 0.4, 0.42], mat: T.rock }));
      }
      scatter(7, 10, 22, 1.4, (x, z, y) => rock(m, R, x, y + 0.3, z, R.range(1.2, 1.9), R.range(1, 2), R.range(1.2, 1.9), stone([0.42, 0.36, 0.36])));
      // Le trésor et les os des imprudents
      for (let i = 0; i < (E.World.lite ? 120 : 420); i++) {
        const a = R() * TAU, d = Math.sqrt(R()) * 4.5, x = Math.cos(a) * d, z = -21 * k + Math.sin(a) * d * 0.7;
        const y = height(x, z) + (1 - d / 4.5) * 1.1 * R();
        m.solid((s) => s.ellipsoid([x, y, z], [0.14, 0.035, 0.14], 6, 3, { col: [1.3, 0.85, 0.22], mat: 14, emit: 0.3 + R() * 0.35 }));
      }
      arena.lights.push({ x: 0, y: height(0, -21 * k) + 2, z: -21 * k, r: 7, g: 4.2, b: 1.2, radius: 12 });
      scatter(16, 7, 25, 0, (x, z, y) => m.solid((s) => {
        const o = { col: [0.55, 0.5, 0.4], mat: -1, rough: 0.7 }, a = R() * TAU;
        const dx = Math.cos(a), dz = Math.sin(a);
        for (let k = -2; k <= 2; k++) {
          const cx = x + dx * k * 0.26, cz = z + dz * k * 0.26;
          s.tube([[cx - dz * 0.45, y, cz + dx * 0.45, 0.03], [cx - dz * 0.25, y + 0.42 - Math.abs(k) * 0.05, cz + dx * 0.25, 0.035], [cx, y + 0.5 - Math.abs(k) * 0.05, cz, 0.03], [cx + dz * 0.3, y + 0.35, cz - dx * 0.3, 0.012]], 5, o);
        }
        s.ellipsoid([x + dx * 0.85, y + 0.13, z + dz * 0.85], [0.2, 0.16, 0.2], 8, 6, o);
      }));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.5, x = Math.cos(a) * 24 * k, z = Math.sin(a) * 24 * k;
        brazier(m, arena, x, height(x, z), z, [1, 0.25, 0.05]);
      }
    }

    if (kind === 'camp') {
      // Feu de camp
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU;
        rock(m, R, Math.cos(a) * 0.85, height(0, 0) + 0.06, Math.sin(a) * 0.85, 0.22, 0.17, 0.22, { col: [0.8, 0.8, 0.8], mat: T.rock, seg: 7, rings: 5 });
      }
      m.solid((s) => {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          s.limb([Math.cos(a) * 0.6, height(0, 0) + 0.08, Math.sin(a) * 0.6], [-Math.cos(a) * 0.05, height(0, 0) + 0.55, -Math.sin(a) * 0.05], 0.09, 0.07, 7, { col: [0.5, 0.4, 0.35], mat: T.bark });
        }
      });
      arena.fires.push({ x: 0, y: height(0, 0) + 0.3, z: 0, s: 0.6, color: [1, 0.42, 0.08] });
      // Tente de toile
      m.solid((s) => {
        const y = height(-6.5, -2);
        s.push().translate(-6.5, y, -2).rotY(0.9);
        const o = { col: [0.55, 0.2, 0.18], mat: T.cloth, uv: 0.8 };
        for (const sd of [1, -1]) {
          const a = [sd * 2, 0, 2], b = [sd * 2, 0, -2], c = [0, 2.6, -2], d = [0, 2.6, 2];
          s.quad(a, b, c, d, o);
          s.quad(d, c, b, a, o);
        }
        s.tri([-2, 0, -2], [0, 2.6, -2], [2, 0, -2], o);
        s.tri([2, 0, -2], [0, 2.6, -2], [-2, 0, -2], o);
        s.limb([0, 2.6, -2.2], [0, 2.6, 2.2], 0.07, 0.07, 7, { col: [0.6, 0.5, 0.4], mat: T.bark });
        s.pop();
      });
      // Étal du marchand de baguettes
      m.solid((s) => {
        const y = height(6, -3);
        s.push().translate(6, y, -3).rotY(-0.75);
        const wood = { col: [1, 1, 1], mat: T.wood };
        const plank = (px, py, pz, sx, sy, sz, o) => {
          s.push().translate(px, py, pz);
          box(s, sx, sy, sz, o);
          s.pop();
        };
        plank(0, 0.95, 0, 3.4, 0.16, 1.1, wood);
        for (const px of [-1.55, 1.55]) for (const pz of [-0.45, 0.45]) plank(px, 0.45, pz, 0.14, 0.95, 0.14, wood);
        for (const px of [-1.7, 1.7]) plank(px, 1.45, -0.65, 0.14, 2.9, 0.14, wood);
        s.push().translate(0, 2.95, -0.1).rotX(0.28);
        box(s, 3.8, 0.08, 1.7, { col: [0.2, 0.18, 0.4], mat: T.cloth, uv: 0.8 });
        s.pop();
        E.WANDS.slice(0, 8).forEach((w, i) => {
          const px = -1.4 + i * 0.4;
          s.limb([px, 1.07, 0.36], [px + 0.12, 1.09, -0.3], 0.025, 0.012, 6, { col: w.wood, mat: T.bark });
          s.ellipsoid([px + 0.125, 1.095, -0.33], [0.035, 0.035, 0.035], 7, 5, { col: w.color, mat: 14, emit: 3 });
        });
        for (const px of [-1.45, 1.45]) s.ellipsoid([px, 2.25, -0.45], [0.13, 0.18, 0.13], 9, 7, { col: [1, 0.62, 0.2], mat: 14, emit: 5 });
        s.pop();
      });
      arena.lights.push({ x: 5.6, y: height(6, -3) + 2.2, z: -2.6, r: 5, g: 2.9, b: 1, radius: 8 });
    }

    if (kind === 'col') {
      // Touffes sèches qui percent la neige
      for (let i = 0; i < more(E.World.lite ? 80 : 700); i++) {
        const [x, z] = spot(3, 30);
        grass(m, R, x, height(x, z), z, R.range(0.1, 0.22), [0.6, 0.48, 0.28]);
      }
    }
    if (kind === 'ruines') {
      for (let i = 0; i < more(E.World.lite ? 90 : 900); i++) {
        const [x, z] = spot(11, 30);
        grass(m, R, x, height(x, z), z, R.range(0.12, 0.34), [0.13, 0.11, 0.06]);
      }
    }

    if (kind !== 'sommet') peak(m, R, -150, kind === 'ruines' ? 100 : 84, 85, seed % 1000);
    arena.data = new Float32Array(m.a);
    arena.leaves = new Float32Array(m.l);
    return arena;
  }

  E.World = { build, RADIUS };
})(typeof window !== 'undefined' ? window : globalThis);

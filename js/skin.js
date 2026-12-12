/* Constructeur de maillages lisses, refaits à chaque image : créatures, dragon, baguette.
   Sommet : position, normale, uv, teinte, (matière, émission, rugosité). */
(function (root) {
  'use strict';
  const E = root.E;
  const { M } = E;
  const TAU = Math.PI * 2;

  // Numéros de matière (voir textures.js)
  E.TEX = { plain: -1, gold: -2, metal: 1, cloth: 2, dirt: 3, sandstone: 5, needle: 6, snow: 7, ice: 8, scales: 9, wood: 10, stone: 11, rock: 12, forest: 13, lava: 15, bark: 16 };

  const norm = (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  class Skin {
    constructor(max) {
      this.max = max;
      this.data = new Float32Array(max * 14);
      this.n = 0;
      this.m = M.create();
      this.stack = [];
    }
    reset() {
      this.n = 0;
      this.stack.length = 0;
      M.identity(this.m);
    }
    push() { this.stack.push(Float32Array.from(this.m)); return this; }
    pop() { this.m.set(this.stack.pop()); return this; }
    translate(x, y, z) { M.translate(this.m, x, y, z); return this; }
    rotX(a) { M.rotX(this.m, a); return this; }
    rotY(a) { M.rotY(this.m, a); return this; }
    rotZ(a) { M.rotZ(this.m, a); return this; }
    scale(s) { M.scale(this.m, s, s, s); return this; }
    // Position du point local dans le monde
    world(p) {
      const m = this.m;
      return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    }
    vert(p, nr, u, v, col, mat, emit, rough) {
      if (this.n >= this.max) return;
      const m = this.m, d = this.data, o = this.n * 14;
      const x = p[0], y = p[1], z = p[2];
      d[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
      d[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      d[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const a = nr[0], b = nr[1], c = nr[2];
      const nx = m[0] * a + m[4] * b + m[8] * c, ny = m[1] * a + m[5] * b + m[9] * c, nz = m[2] * a + m[6] * b + m[10] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      d[o + 3] = nx / l; d[o + 4] = ny / l; d[o + 5] = nz / l;
      d[o + 6] = u; d[o + 7] = v;
      d[o + 8] = col[0]; d[o + 9] = col[1]; d[o + 10] = col[2];
      d[o + 11] = mat; d[o + 12] = emit; d[o + 13] = rough;
      this.n++;
    }
    tri(a, b, c, o) {
      const n = norm(...cross(sub(b, a), sub(c, a)));
      const s = o.uv || 1, mat = o.mat ?? -1, emit = o.emit || 0, rough = o.rough ?? 0.7;
      const uv = (p) => (Math.abs(n[1]) > 0.7 ? [p[0] * s, p[2] * s] : Math.abs(n[0]) > 0.7 ? [p[2] * s, p[1] * s] : [p[0] * s, p[1] * s]);
      for (const p of [a, b, c]) {
        const t = uv(p);
        this.vert(p, n, t[0], t[1], o.col, mat, emit, rough);
      }
    }
    quad(a, b, c, d, o) {
      this.tri(a, b, c, o);
      this.tri(a, c, d, o);
    }
    // Tube lisse le long d'une courbe : points = [[x, y, z, rayon], …]
    tube(pts, seg, o) {
      const n = pts.length;
      const mat = o.mat ?? -1, emit = o.emit || 0, rough = o.rough ?? 0.7, col = o.col;
      const s = o.uv || 1, flat = o.flat || 1;
      let side = null, v = 0;
      let prevRing = null, prevV = 0;
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[Math.min(n - 1, i + 1)], r = pts[Math.max(0, i - 1)];
        const t = norm(q[0] - r[0], q[1] - r[1], q[2] - r[2]);
        if (!side) side = norm(...cross(Math.abs(t[1]) > 0.92 ? [0, 0, 1] : [0, 1, 0], t));
        else {
          const d = side[0] * t[0] + side[1] * t[1] + side[2] * t[2];
          side = norm(side[0] - t[0] * d, side[1] - t[1] * d, side[2] - t[2] * d);
        }
        const up = cross(t, side);
        if (i) v += Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]) * s;
        const slope = (r[3] - q[3]) / (Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) || 1);
        const around = Math.max(1, Math.round(TAU * (o.r0 || pts[0][3] || pts[n >> 1][3]) * s));
        const ring = [];
        for (let k = 0; k <= seg; k++) {
          const a = (k / seg) * TAU, c = Math.cos(a), sn = Math.sin(a) * flat;
          const dx = side[0] * c + up[0] * sn, dy = side[1] * c + up[1] * sn, dz = side[2] * c + up[2] * sn;
          ring.push({
            p: [p[0] + dx * p[3], p[1] + dy * p[3], p[2] + dz * p[3]],
            n: norm(dx + t[0] * slope, dy + t[1] * slope, dz + t[2] * slope),
            u: (k / seg) * around,
          });
        }
        if (prevRing) {
          for (let k = 0; k < seg; k++) {
            const a = prevRing[k], b = prevRing[k + 1], c = ring[k + 1], d = ring[k];
            this.vert(a.p, a.n, a.u, prevV, col, mat, emit, rough);
            this.vert(b.p, b.n, b.u, prevV, col, mat, emit, rough);
            this.vert(c.p, c.n, c.u, v, col, mat, emit, rough);
            this.vert(a.p, a.n, a.u, prevV, col, mat, emit, rough);
            this.vert(c.p, c.n, c.u, v, col, mat, emit, rough);
            this.vert(d.p, d.n, d.u, v, col, mat, emit, rough);
          }
        }
        prevRing = ring;
        prevV = v;
      }
    }
    // Membre effilé entre deux points, extrémités arrondies
    limb(a, b, r0, r1, seg, o) {
      const d = sub(b, a), t = norm(...d);
      const at = (k, r) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k, r];
      const cap = (p, dir, r) => [p[0] + t[0] * r * dir, p[1] + t[1] * r * dir, p[2] + t[2] * r * dir];
      this.tube([[...cap(a, -1, r0 * 0.75), 0.001], [...cap(a, -1, r0 * 0.45), r0 * 0.75], at(0, r0), at(0.5, (r0 + r1) * 0.53), at(1, r1), [...cap(b, 1, r1 * 0.45), r1 * 0.75], [...cap(b, 1, r1 * 0.75), 0.001]], seg, { ...o, r0: Math.max(r0, r1) });
    }
    ellipsoid(c, r, seg, rings, o) {
      const mat = o.mat ?? -1, emit = o.emit || 0, rough = o.rough ?? 0.7, col = o.col, s = o.uv || 1, noise = o.noise || 0;
      const around = Math.max(1, Math.round(TAU * Math.max(r[0], r[2]) * s));
      const high = Math.max(1, Math.round(Math.PI * r[1] * s));
      const point = (i, j) => {
        const a = ((i % seg) / seg) * TAU, b = (j / rings) * Math.PI - Math.PI / 2;
        const d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
        let k = 1;
        if (noise) k += noise * (Math.sin(d[0] * 5.1 + d[1] * 3.3) * Math.sin(d[2] * 4.7 - d[1] * 6.1) + 0.5 * Math.sin(d[0] * 11 + d[2] * 9 + d[1] * 7));
        return {
          p: [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k],
          n: norm(d[0] / r[0], d[1] / r[1], d[2] / r[2]),
          u: (i / seg) * around, v: (j / rings) * high,
        };
      };
      for (let i = 0; i < seg; i++) {
        for (let j = 0; j < rings; j++) {
          const a = point(i, j), b = point(i + 1, j), cc = point(i + 1, j + 1), d = point(i, j + 1);
          for (const q of [a, cc, b, a, d, cc]) this.vert(q.p, q.n, q.u, q.v, col, mat, emit, rough);
        }
      }
    }
    // Corne courbe et pointue
    horn(base, dir, bend, len, r, seg, o) {
      const d = norm(...dir), pts = [];
      for (let i = 0; i <= 5; i++) {
        const k = i / 5;
        pts.push([base[0] + d[0] * len * k + bend[0] * k * k, base[1] + d[1] * len * k + bend[1] * k * k, base[2] + d[2] * len * k + bend[2] * k * k, r * (1 - k) + 0.004]);
      }
      this.tube(pts, seg, o);
    }
  }

  E.Skin = Skin;
  if (typeof module !== 'undefined') module.exports = Skin;
})(typeof window !== 'undefined' ? window : globalThis);

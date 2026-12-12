/* ÉCLAT — fabrication des maillages (blocs chanfreinés, cylindres, sphères…) */
(function (root) {
  'use strict';
  const E = root.E;

  // Bloc aux arêtes adoucies : les normales interpolées sur le chanfrein accrochent la lumière
  function chamferBox(push, x0, y0, z0, x1, y1, z1, b) {
    const min = [x0, y0, z0], max = [x1, y1, z1];
    const bev = [0, 1, 2].map((i) => Math.min(b, (max[i] - min[i]) * 0.3));
    // Sommet d'un coin appartenant à la face de l'axe « f »
    const vert = (s, f) => {
      const p = [0, 0, 0], n = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const edge = s[i] ? max[i] : min[i];
        p[i] = i === f ? edge : edge + (s[i] ? -bev[i] : bev[i]);
      }
      n[f] = s[f] ? 1 : -1;
      return { p, n };
    };
    const tri = (a, c, d) => {
      // Orienter le triangle vers l'extérieur
      const u = [c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]];
      const v = [d.p[0] - a.p[0], d.p[1] - a.p[1], d.p[2] - a.p[2]];
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const dot = cr[0] * (a.n[0] + c.n[0] + d.n[0]) + cr[1] * (a.n[1] + c.n[1] + d.n[1]) + cr[2] * (a.n[2] + c.n[2] + d.n[2]);
      push(a.p, a.n);
      if (dot >= 0) { push(c.p, c.n); push(d.p, d.n); }
      else { push(d.p, d.n); push(c.p, c.n); }
    };
    const quad = (a, c, d, e) => { tri(a, c, d); tri(a, d, e); };
    for (let f = 0; f < 3; f++) {
      const u = (f + 1) % 3, v = (f + 2) % 3;
      for (let s = 0; s < 2; s++) {
        const c = (iu, iv) => { const k = [0, 0, 0]; k[f] = s; k[u] = iu; k[v] = iv; return vert(k, f); };
        quad(c(0, 0), c(1, 0), c(1, 1), c(0, 1));
      }
    }
    // Douze arêtes
    for (let f = 0; f < 3; f++) {
      const u = (f + 1) % 3, v = (f + 2) % 3;
      for (let su = 0; su < 2; su++) {
        for (let sv = 0; sv < 2; sv++) {
          const k = (t) => { const s = [0, 0, 0]; s[f] = t; s[u] = su; s[v] = sv; return s; };
          quad(vert(k(0), u), vert(k(1), u), vert(k(1), v), vert(k(0), v));
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const s = [i & 1, (i >> 1) & 1, (i >> 2) & 1];
      tri(vert(s, 0), vert(s, 1), vert(s, 2));
    }
  }

  // Cylindre vertical aux bords chanfreinés
  function cylinder(push, x, y0, z, r, h, seg, b) {
    const bev = Math.min(b, r * 0.3, h * 0.3);
    const profile = [
      [0, y0, 0, -1], [r - bev, y0, 0, -1], [r, y0 + bev, 1, 0], [r, y0 + h - bev, 1, 0], [r - bev, y0 + h, 0, 1], [0, y0 + h, 0, 1],
    ];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      for (let k = 0; k < profile.length - 1; k++) {
        const p = profile[k], q = profile[k + 1];
        const v = (pt, c, s) => [[x + c * pt[0], pt[1], z + s * pt[0]], [c * pt[2], pt[3], s * pt[2]]];
        const a = v(p, c0, s0), bb = v(p, c1, s1), cc = v(q, c1, s1), d = v(q, c0, s0);
        if (p[0] > 1e-5) { push(...a); push(...cc); push(...bb); }
        if (q[0] > 1e-5) { push(...a); push(...d); push(...cc); }
      }
    }
  }

  function sphere(push, seg, rings) {
    const v = (i, j) => {
      const a = (i / seg) * Math.PI * 2, b = (j / rings) * Math.PI - Math.PI / 2;
      const n = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      return [[n[0] * 0.5, n[1] * 0.5, n[2] * 0.5], n];
    };
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < rings; j++) {
        const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
        push(...a); push(...c); push(...b);
        push(...a); push(...d); push(...c);
      }
    }
  }

  // Éclat : octaèdre à facettes
  function shard(push) {
    const pts = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 0.5], [0, 0, -0.5]];
    for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) {
      let a = pts[x], b = pts[y], c = pts[z];
      const n = [Math.sign(a[0]), Math.sign(b[1]), Math.sign(c[2])].map((v) => v / Math.sqrt(3));
      if ((n[0] * n[1] * n[2]) < 0) [b, c] = [c, b];
      push(a, n); push(b, n); push(c, n);
    }
  }

  function torus(push, R, r, seg, tube) {
    const v = (i, j) => {
      const a = (i / seg) * Math.PI * 2, b = (j / tube) * Math.PI * 2;
      const n = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
      return [[Math.cos(a) * R + n[0] * r, n[1] * r, Math.sin(a) * R + n[2] * r], n];
    };
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < tube; j++) {
        const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
        push(...a); push(...c); push(...b);
        push(...a); push(...d); push(...c);
      }
    }
  }

  // Paroi d'un cylindre ouvert (champs de force)
  function tube(seg) {
    const out = [];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, y) => out.push(Math.cos(a), y, Math.sin(a));
      p(a0, 0); p(a1, 0); p(a1, 1);
      p(a0, 0); p(a1, 1); p(a0, 1);
    }
    return new Float32Array(out);
  }

  const collect = (fn) => {
    const out = [];
    fn((p, n) => out.push(p[0], p[1], p[2], n[0], n[1], n[2]));
    return new Float32Array(out);
  };

  E.Meshes = {
    library() {
      return {
        box: collect((p) => chamferBox(p, -0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.09)),
        cyl: collect((p) => cylinder(p, 0, -0.5, 0, 0.5, 1, 18, 0.07)),
        sphere: collect((p) => sphere(p, 18, 12)),
        shard: collect(shard),
        torus: collect((p) => torus(p, 0.5, 0.035, 48, 8)),
      };
    },
    // Tout le décor en un seul maillage : position, normale, teinte, matériau, émission
    buildMap(map) {
      if (map.data) return map.data;
      const out = [];
      let cur = null;
      const push = (p, n) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], cur.tint[0], cur.tint[1], cur.tint[2], cur.mat, cur.emit);
      for (const b of map.boxes) {
        if (b.hidden) continue;
        cur = b;
        const small = Math.min(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
        chamferBox(push, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, small > 0.6 ? 0.055 : 0.025);
      }
      for (const c of map.cyls) {
        cur = c;
        cylinder(push, c.x, c.y, c.z, c.r, c.h, c.r > 1 ? 36 : 18, 0.07);
      }
      // Socles des tremplins
      for (const p of map.pads) {
        cur = { tint: [0.35, 0.38, 0.45], mat: E.MAT.panel, emit: 0 };
        cylinder(push, p.x, p.y - 0.06, p.z, 1.05, 0.13, 32, 0.05);
      }
      return new Float32Array(out);
    },
    tube,
  };
})(window);

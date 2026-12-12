/* Dessin des créatures, du dragon et de la main qui tient la baguette */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, lerp, smooth } = E;
  const TAU = Math.PI * 2;
  const T = E.TEX;

  // Teinte selon l'état : éclair blanc quand touché, givre quand figé
  function shade(f, col, mat, emit = 0) {
    let c = col, m = mat, e = emit;
    if (f.frozen > 0) {
      c = [lerp(col[0], 0.55, 0.7), lerp(col[1], 0.8, 0.7), lerp(col[2], 1, 0.7)];
      m = e ? m : T.ice;
    }
    if (f.flash > 0) { c = [c[0] + 0.35, c[1] + 0.3, c[2] + 0.25]; e += 0.25; }
    return { col: c, mat: m, emit: e, uv: 1.4 };
  }
  const glow = (col, k) => ({ col, mat: -1, emit: k });

  function eyes(s, x, y, z, r, color, k = 6) {
    for (const sd of [1, -1]) s.ellipsoid([x * sd, y, z], [r, r, r], 7, 5, glow(color, k));
  }

  // Pelage des loups selon le lieu : [corps, crinière et pattes]
  const COATS = {
    foret: [[0.085, 0.08, 0.034], [0.032, 0.036, 0.014]], // mousse et terre
    col: [[0.55, 0.6, 0.68], [0.26, 0.3, 0.38]], // neige
    ruines: [[0.23, 0.165, 0.105], [0.095, 0.065, 0.042]], // vieille pierre ocre
    sommet: [[0.035, 0.024, 0.022], [0.22, 0.04, 0.008]], // cendre et braise
  };

  function wolf(s, f) {
    const [coat, mane] = COATS[f.coat] || COATS.foret;
    const fur = shade(f, coat, T.cloth), dark = shade(f, mane, T.cloth);
    const run = clamp(f.speed / 6, 0, 1), ph = f.t * 13;
    const crouch = f.act === 'crouch' ? Math.min(1, f.windup) * 0.22 : 0;
    const bob = Math.abs(Math.sin(ph)) * 0.08 * run - crouch;
    if (f.act === 'leap') s.translate(0, 0.75, 0).rotX(clamp(f.vy * 0.07, -0.4, 0.4)).translate(0, -0.75, 0);
    s.tube([[0, 0.83 + bob, 0.72, 0.1], [0, 0.82 + bob, 0.5, 0.27], [0, 0.77 + bob, 0.1, 0.23], [0, 0.86 + bob, -0.3, 0.36], [0, 0.95 + bob, -0.55, 0.28], [0, 1.1 + bob, -0.76, 0.17]], 12, fur);
    // Fourrure : des mèches couchées vers l'arrière sur tout le corps
    const spine = [[0.82, 0.5, 0.27], [0.77, 0.1, 0.24], [0.86, -0.3, 0.36], [0.95, -0.55, 0.28], [1.1, -0.76, 0.18], [1.19, -0.92, 0.17]];
    const strands = E.World.lite ? 70 : 520;
    for (let i = 0; i < strands; i++) {
      const u = ((i * 0.6180339) % 1) * (spine.length - 1), k = Math.floor(u), t = u - k;
      const y = lerp(spine[k][0], spine[k + 1][0], t) + bob, z = lerp(spine[k][1], spine[k + 1][1], t), r = lerp(spine[k][2], spine[k + 1][2], t) * 0.95;
      const a = i * 2.399963, cx = Math.cos(a), cy = Math.sin(a);
      const len = 0.07 + 0.07 * ((i * 0.7548776) % 1), tone = 0.55 + 1.3 * ((i * 0.5698402) % 1) * (cy > 0 ? 1 : 1.6);
      const root = [cx * r, y + cy * r, z], side = [-cy * 0.016, cx * 0.016, 0];
      const col = [Math.min(0.85, fur.col[0] * tone), Math.min(0.85, fur.col[1] * tone), Math.min(0.85, fur.col[2] * tone)];
      s.tri([root[0] - side[0], root[1] - side[1], root[2]], [root[0] + side[0], root[1] + side[1], root[2]], [cx * (r + len * 0.45), y + cy * (r + len * 0.45), z + len], { col, mat: -1, emit: 0, rough: 0.85 });
    }
    // Crinière hérissée
    for (let i = 0; i < 9; i++) {
      const z = -0.65 + i * 0.1, y = 1.19 + bob - Math.abs(i - 2) * 0.026;
      s.horn([0, y - 0.06, z], [0, 1, 0.8], [0, 0, 0.1], 0.2, 0.05, 5, dark);
    }
    const snap = f.act === 'leap' ? 0.1 : 0;
    s.ellipsoid([0, 1.19 + bob, -0.92], [0.17, 0.165, 0.2], 12, 9, fur);
    s.tube([[0, 1.18 + bob, -1.02, 0.1], [0, 1.14 + bob, -1.22, 0.068], [0, 1.13 + bob, -1.36, 0.045]], 10, fur);
    s.tube([[0, 1.09 + bob, -0.98, 0.075], [0, 1.02 + bob - snap, -1.2, 0.045], [0, 1.02 + bob - snap, -1.3, 0.025]], 8, dark);
    s.ellipsoid([0, 1.15 + bob, -1.39], [0.04, 0.032, 0.03], 7, 5, { col: [0.01, 0.008, 0.008], mat: -1, rough: 0.25 });
    for (const sd of [1, -1]) {
      s.horn([0.1 * sd, 1.3 + bob, -0.87], [0.35 * sd, 1, 0.25], [0, 0, 0], 0.2, 0.06, 6, dark);
      s.horn([0.04 * sd, 1.1 + bob, -1.29], [0, -1, -0.1], [0, 0, 0], 0.07, 0.015, 5, { col: [0.8, 0.76, 0.66], mat: -1, rough: 0.4 });
    }
    eyes(s, 0.085, 1.23 + bob, -1.08, 0.022, [1, 0.62, 0.08], 7);
    for (const sd of [1, -1]) {
      for (const front of [true, false]) {
        const phase = ph + (front ? 0 : Math.PI * 0.8) + (sd > 0 ? 0 : 0.7);
        const sw = f.act === 'leap' ? (front ? -0.5 : 0.55) : Math.sin(phase) * 0.36 * run;
        const lift = Math.max(0, Math.cos(phase)) * 0.17 * run;
        const hip = [0.2 * sd, 0.82 + bob, front ? -0.42 : 0.48];
        const knee = [0.23 * sd, 0.45 + lift * 0.6, hip[2] + sw * 0.5 + (front ? -0.02 : 0.2)];
        const foot = [0.23 * sd, 0.07 + lift, hip[2] + sw + (front ? -0.08 : 0.02)];
        s.limb(hip, knee, front ? 0.11 : 0.14, 0.065, 8, fur);
        s.limb(knee, foot, 0.062, 0.045, 7, fur);
        s.ellipsoid([foot[0], foot[1] - 0.02, foot[2] - 0.06], [0.07, 0.05, 0.11], 8, 6, dark);
      }
    }
    const wag = Math.sin(f.t * 3) * 0.14;
    s.tube([[0, 0.9 + bob, 0.68, 0.09], [wag * 0.5, 0.86 + bob, 1.0, 0.13], [wag, 0.7 + bob, 1.3, 0.09], [wag * 1.3, 0.55 + bob, 1.45, 0.01]], 9, fur);
  }

  const ROBES = {
    sorcier: { robe: [0.035, 0.075, 0.03], trim: [0.2, 0.14, 0.04], magic: [0.45, 1, 0.15], skin: [0.3, 0.27, 0.2] },
    givreuse: { robe: [0.2, 0.36, 0.55], trim: [0.75, 0.85, 0.95], magic: [0.4, 0.85, 1], skin: [0.55, 0.66, 0.75] },
    archimage: { robe: [0.06, 0.008, 0.075], trim: [0.55, 0.34, 0.05], magic: [0.8, 0.18, 1], skin: [0.36, 0.3, 0.32] },
  };

  function wizard(s, f) {
    const c = ROBES[f.type], k = f.def.size || 1;
    s.scale(k);
    const robe = shade(f, c.robe, T.cloth), trim = shade(f, c.trim, T.cloth), skin = shade(f, c.skin, T.sandstone);
    const casting = f.act && f.act !== 'summon' ? clamp(f.windup, 0, 1) : f.act ? 1 : 0;
    const float = f.type === 'sorcier' ? Math.abs(Math.sin(f.t * 7)) * clamp(f.speed / 3, 0, 1) * 0.05 : 0.28 + Math.sin(f.t * 2) * 0.09;
    s.translate(0, float, 0);
    const sway = Math.sin(f.t * 3) * 0.03 * (1 + f.speed * 0.3);
    s.tube([[sway, 0.03, 0.1, 0.5], [sway * 0.6, 0.35, 0.05, 0.38], [0, 0.75, 0, 0.27], [0, 1.0, 0, 0.22], [0, 1.32, -0.02, 0.29], [0, 1.48, 0, 0.21], [0, 1.55, 0, 0.09]], 18, { ...robe, flat: 0.85 });
    // Ceinture et col
    s.tube([[0, 0.93, 0, 0.235], [0, 1.02, 0, 0.232]], 16, trim);
    s.tube([[0, 1.44, 0.01, 0.235], [0, 1.53, 0.02, 0.17]], 16, trim);
    s.tube([[0, 0.02, 0.1, 0.515], [sway * 0.6, 0.1, 0.09, 0.485]], 18, trim);
    s.ellipsoid([0, 1.69, -0.02], [0.14, 0.17, 0.145], 14, 11, skin);
    s.horn([0, 1.68, -0.14], [0, -0.15, -1], [0, -0.05, 0], 0.1, 0.038, 7, skin);
    eyes(s, 0.052, 1.715, -0.152, 0.018, c.magic, 8);
    // Barbe
    s.tube([[0, 1.62, -0.11, 0.09], [0, 1.45, -0.21, 0.08], [0, 1.22, -0.28, 0.01]], 10, shade(f, f.type === 'givreuse' ? [0.8, 0.86, 0.92] : [0.3, 0.29, 0.28], T.cloth));
    if (f.type === 'givreuse') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU, h = i % 2 ? 0.2 : 0.34;
        s.horn([Math.cos(a) * 0.13, 1.8, Math.sin(a) * 0.13 - 0.02], [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35], [0, 0, 0], h, 0.035, 5, glow([0.5, 0.85, 1], 1.6));
      }
    } else {
      const tall = f.type === 'archimage' ? 0.72 : 0.52;
      s.tube([[0, 1.79, 0, 0.34], [0, 1.83, 0, 0.3], [0, 1.83, 0, 0.165], [0, 2.02, 0.02, 0.115], [0, 1.83 + tall * 0.7, 0.07, 0.07], [0.04, 1.83 + tall, 0.22, 0.006]], 16, robe);
      s.tube([[0, 1.85, 0, 0.17], [0, 1.91, 0, 0.152]], 14, trim);
    }
    // Bras gauche et bras qui tient le bâton
    for (const sd of [-1, 1]) {
      const up = sd > 0 ? casting : casting * 0.55;
      const sh = [0.24 * sd, 1.4, 0];
      const el = [0.4 * sd, 1.12 + up * 0.25, -0.12 - up * 0.1];
      const hand = [0.34 * sd, 1.05 + up * 0.65, -0.34 - up * 0.2];
      s.limb(sh, el, 0.09, 0.075, 9, robe);
      s.tube([[...el, 0.075], [lerp(el[0], hand[0], 0.8), lerp(el[1], hand[1], 0.8), lerp(el[2], hand[2], 0.8), 0.105]], 10, robe);
      s.ellipsoid(hand, [0.048, 0.055, 0.048], 8, 6, skin);
      if (sd > 0) {
        const top = [hand[0] + 0.05, hand[1] + 0.85, hand[2] - 0.08 - up * 0.25];
        const bottom = [hand[0] - 0.02, hand[1] - 0.9, hand[2] + 0.06];
        s.tube([[...bottom, 0.022], [...hand, 0.03], [hand[0] + 0.06, hand[1] + 0.45, hand[2] - 0.04, 0.026], [...top, 0.038]], 8, shade(f, [0.12, 0.07, 0.04], T.bark));
        s.ellipsoid([top[0], top[1] + 0.09, top[2]], [0.075 + up * 0.05, 0.095 + up * 0.05, 0.075 + up * 0.05], 6, 4, glow(c.magic, 3 + up * 6));
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          s.horn([top[0] + Math.cos(a) * 0.04, top[1], top[2] + Math.sin(a) * 0.04], [Math.cos(a), 1.2, Math.sin(a)], [-Math.cos(a) * 0.14, 0.05, -Math.sin(a) * 0.14], 0.18, 0.02, 5, shade(f, [0.12, 0.07, 0.04], T.bark));
        }
        f.orb = s.world([top[0], top[1] + 0.09, top[2]]);
        f.orbColor = c.magic;
        f.orbPower = up;
      }
    }
    if (f.type !== 'sorcier') {
      for (let i = 0; i < 4; i++) {
        const a = f.t * 1.4 + (i / 4) * TAU, p = [Math.cos(a) * 0.75, 1.3 + Math.sin(f.t * 2 + i) * 0.18, Math.sin(a) * 0.75];
        s.tube([[p[0], p[1] - 0.13, p[2], 0.004], [...p, 0.05], [p[0], p[1] + 0.13, p[2], 0.004]], 5, glow(c.magic, 2.6));
      }
    }
  }

  // Aile membraneuse : bras, doigts et toile tendue entre eux
  function wing(s, sd, root, span, flap, open, bone, skin, seg = 7) {
    const fold = 1 - open;
    const lift = flap + 0.18 + fold * 0.55;
    const p = (x, y, z) => {
      const c = Math.cos(lift), n = Math.sin(lift);
      return [root[0] + sd * (x * c - y * n), root[1] + x * n + y * c, root[2] + z];
    };
    const elbow = p(span * 0.3, span * 0.06, -span * 0.04 + fold * span * 0.1);
    const wrist = p(span * (0.55 - fold * 0.18), span * 0.1, -span * 0.14 + fold * span * 0.22);
    const tips = [
      p(span * (1.08 - fold * 0.55), span * (0.06 + flap * 0.12), -span * 0.02 + fold * span * 0.6),
      p(span * (0.9 - fold * 0.5), -span * 0.02, span * (0.3 + fold * 0.36)),
      p(span * (0.64 - fold * 0.34), -span * 0.04, span * (0.46 + fold * 0.22)),
      p(span * (0.34 - fold * 0.18), -span * 0.04, span * 0.48),
    ];
    const hip = [root[0] + sd * span * 0.05, root[1] - span * 0.08, root[2] + span * 0.36];
    s.limb(root, elbow, span * 0.04, span * 0.03, seg, bone);
    s.limb(elbow, wrist, span * 0.03, span * 0.022, seg, bone);
    s.horn(wrist, [sd * 0.3, 0.6, -1], [0, -span * 0.03, 0], span * 0.08, span * 0.018, 5, { col: [0.5, 0.45, 0.35], mat: -1, rough: 0.35 });
    for (const t of tips) s.tube([[...wrist, span * 0.018], [lerp(wrist[0], t[0], 0.55), lerp(wrist[1], t[1], 0.55) + span * 0.025, lerp(wrist[2], t[2], 0.55), span * 0.011], [...t, span * 0.002]], 5, bone);
    const sag = (a, b, k) => [lerp(a[0], b[0], 0.5) + (wrist[0] - lerp(a[0], b[0], 0.5)) * k, lerp(a[1], b[1], 0.5) - span * 0.012, lerp(a[2], b[2], 0.5) + (wrist[2] - lerp(a[2], b[2], 0.5)) * k];
    const rim = [...tips, hip];
    for (let i = 0; i < rim.length - 1; i++) {
      const m = sag(rim[i], rim[i + 1], 0.2);
      s.tri(wrist, rim[i], m, skin);
      s.tri(wrist, m, rim[i + 1], skin);
    }
    s.tri(wrist, hip, root, skin);
    s.tri(wrist, root, elbow, skin);
  }

  function gargoyle(s, f) {
    const stone = shade(f, [0.19, 0.18, 0.2], T.rock), horn = shade(f, [0.07, 0.06, 0.07], T.rock);
    const dive = f.act === 'dive';
    s.rotX(dive ? -0.45 : -0.08);
    s.tube([[0, -0.3, 0.42, 0.08], [0, -0.18, 0.2, 0.2], [0, 0.08, 0, 0.3], [0, 0.34, -0.18, 0.2], [0, 0.45, -0.34, 0.12]], 12, stone);
    s.ellipsoid([0, 0.52, -0.46], [0.17, 0.16, 0.19], 12, 9, stone);
    s.tube([[0, 0.48, -0.58, 0.09], [0, 0.43, -0.72, 0.04]], 8, stone);
    eyes(s, 0.07, 0.56, -0.61, 0.028, [1, 0.25, 0.02], 8);
    for (const sd of [1, -1]) {
      s.horn([0.1 * sd, 0.63, -0.42], [0.5 * sd, 1, 0.5], [0, 0.02, 0.18], 0.34, 0.055, 6, horn);
      s.limb([0.22 * sd, 0.22, -0.1], [0.42 * sd, -0.06, -0.24], 0.09, 0.055, 8, stone);
      s.limb([0.42 * sd, -0.06, -0.24], [0.36 * sd, -0.2, -0.5], 0.055, 0.04, 7, stone);
      s.limb([0.17 * sd, -0.14, 0.2], [0.3 * sd, -0.46, 0.08], 0.11, 0.055, 8, stone);
      for (let i = -1; i <= 1; i++) {
        s.horn([0.36 * sd + i * 0.04, -0.2, -0.52], [i * 0.3, -0.5, -1], [0, -0.06, 0], 0.16, 0.022, 5, horn);
        s.horn([0.3 * sd + i * 0.04, -0.47, 0.06], [i * 0.3, -0.4, -1], [0, -0.06, 0], 0.13, 0.022, 5, horn);
      }
      wing(s, sd, [0.2 * sd, 0.26, 0.02], 1.65, Math.sin(f.t * 7) * 0.55, dive ? 0.45 : 1, stone, shade(f, [0.1, 0.075, 0.09], T.scales), 6);
    }
    s.tube([[0, -0.28, 0.4, 0.08], [0, -0.45, 0.72, 0.05], [Math.sin(f.t * 2) * 0.2, -0.4, 1.0, 0.012]], 7, stone);
  }

  // Entrée en scène du gardien : un grand arbre enraciné dans la roche, qui se brise pour le laisser sortir
  function ancientTree(s, f) {
    const t = f.actT, lite = E.World.lite;
    const rnd = (i) => (((Math.sin(i * 127.1 + 31.7) * 43758.5453) % 1) + 1) % 1;
    const shake = smooth(0.3, 2.6, t) * (1 - smooth(3.8, 4.8, t));
    const burst = Math.max(0, t - 2.6), split = smooth(2.6, 4.4, t), gone = smooth(4.2, 5.6, t);

    // L'arbre tremble, bascule en arrière et s'enfonce
    if (gone < 0.99) {
      const bark = shade(f, [0.17, 0.11, 0.065], T.bark), core = shade(f, [0.022, 0.06, 0.012], T.forest), leaf = shade(f, [0.085, 0.19, 0.035], T.forest);
      s.push().translate(Math.sin(t * 47) * 0.09 * shake, -gone * 3.5, split * 2.6).rotX(split * 1.35).rotZ(Math.sin(t * 31) * 0.025 * shake).scale(1 - gone * 0.9);
      s.tube([[0, 0, 0, 1.5], [0.05, 1.1, 0, 1.05], [-0.12, 3, 0.05, 0.88], [0.1, 5.2, -0.05, 0.72], [0, 7.2, 0.05, 0.5], [0.06, 9.4, 0, 0.16]], 16, bark);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + 0.4, c = Math.cos(a), n = Math.sin(a);
        s.tube([[c * 0.7, 1.1, n * 0.7, 0.42], [c * 1.7, 0.4, n * 1.7, 0.27], [c * 3, 0.02, n * 3, 0.04]], 8, bark);
      }
      const crown = [[0, 10.3, 0, 1.9]];
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399963, c = Math.cos(a), n = Math.sin(a), h = 5 + i * 0.45, reach = 3.3 - i * 0.2;
        const end = [c * reach, h + 1.5, n * reach];
        s.tube([[c * 0.4, h, n * 0.4, 0.34], [c * reach * 0.55, h + 0.6, n * reach * 0.55, 0.19], [...end, 0.05]], 8, bark);
        crown.push([...end, 1.45 - i * 0.045]);
      }
      const leaves = lite ? 45 : 170, sway = Math.sin(t * 23) * 0.06 * shake;
      crown.forEach(([x, y, z, r], j) => {
        s.ellipsoid([x + sway, y, z], [r * 0.72, r * 0.55, r * 0.72], 9, 7, { ...core, noise: 0.3 });
        for (let i = 0; i < leaves; i++) {
          const u = 1 - 2 * rnd(i + j * 211), a = i * 2.399963 + j, q = Math.sqrt(1 - u * u), d = r * (0.72 + 0.45 * rnd(i * 7 + j));
          const p = [x + Math.cos(a) * q * d + sway, y + u * d * 0.75, z + Math.sin(a) * q * d];
          const w = 0.15 + 0.12 * rnd(i * 3 + j), b = [p[0] + Math.cos(a * 3) * w, p[1] - w, p[2] + Math.sin(a * 3) * w], c = [p[0] - Math.sin(a * 3) * w, p[1] + w * 0.6, p[2] + Math.cos(a * 3) * w];
          s.tri(p, b, c, leaf);
          s.tri(p, c, b, leaf);
        }
      });
      s.pop();
    }

    // Le socle de pierre éclate en blocs qui retombent puis s'enfouissent
    const stone = shade(f, [0.24, 0.23, 0.21], T.rock), moss = shade(f, [0.11, 0.17, 0.045], T.forest);
    const buried = smooth(4.8, 6, t);
    for (let i = 0; i < 20; i++) {
      const a = i * 2.399963, ring = i < 12 ? 2 : 1.15, size = (i < 12 ? 0.85 : 0.7) * (0.75 + rnd(i) * 0.6);
      const out = ring + burst * (1.6 + rnd(i + 40) * 2.4) * (burst < 1.3 ? 1 : 1.3 / burst);
      const start = i < 12 ? 0.45 : 1.35;
      const y = Math.max(size * 0.35, start + (4 + rnd(i + 80) * 6) * burst - 9 * burst * burst) - buried * 2;
      const j = Math.sin(t * 39 + i * 2) * 0.07 * shake;
      s.ellipsoid([Math.cos(a) * out + j, y, Math.sin(a) * out], [size, size * 0.75, size * 0.9], 9, 7, { ...(i % 4 ? stone : moss), noise: 0.2 });
    }
    // Des fissures vertes s'ouvrent dans la roche avant l'explosion
    const crack = smooth(0.6, 2.5, t) * (1 - smooth(2.6, 2.9, t));
    if (crack > 0.01) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.2, m = a + Math.sin(i * 5) * 0.3, reach = 1.2 + 2.6 * crack;
        const mid = [Math.cos(m) * reach * 0.7, 1, Math.sin(m) * reach * 0.7], light = glow([0.45, 1, 0.2], 1 + crack * 4);
        s.limb([Math.cos(a) * 1.2, 1.9, Math.sin(a) * 1.2], mid, 0.07 * crack, 0.05 * crack, 5, light);
        s.limb(mid, [Math.cos(a) * (reach + 0.6), 0.08, Math.sin(a) * (reach + 0.6)], 0.05 * crack, 0.012, 5, light);
      }
    }

    // Le gardien monte hors de la pierre
    if (t > 2.6) {
      s.push().translate(Math.sin(t * 43) * 0.05 * shake, -(1 - smooth(2.6, 4.4, t)) * 7, 0);
      golem(s, f, true);
      s.pop();
    }
  }

  function golem(s, f, forest) {
    const k = f.def.size || 1;
    s.scale(k);
    const body = shade(f, forest ? [0.2, 0.14, 0.09] : [0.27, 0.25, 0.24], forest ? T.bark : T.rock);
    const moss = shade(f, [0.11, 0.17, 0.045], T.forest), core = forest ? [0.45, 1, 0.2] : [1, 0.36, 0.05];
    const walk = clamp(f.speed / 2.4, 0, 1), ph = f.t * 5;
    let raise = 0;
    if (f.act === 'intro') raise = smooth(4.2, 4.7, f.actT) * (1 - smooth(5.4, 6, f.actT));
    else if (f.act === 'slam') raise = f.actT < 1.1 ? smooth(0, 0.9, f.actT) : 1 - smooth(1.1, 1.22, f.actT) * 1.35;
    else if (f.act) raise = smooth(0, 0.8, f.actT) * 0.8;
    s.translate(0, Math.abs(Math.sin(ph)) * 0.09 * walk, 0);
    const rock = (c, r, o = body) => s.ellipsoid(c, r, 12, 9, { ...o, noise: 0.14 });
    rock([0, 1.05, 0.05], [0.52, 0.42, 0.42]);
    rock([0, 1.72, -0.05], [0.86, 0.66, 0.6]);
    rock([0, 2.46, -0.22], [0.34, 0.31, 0.33]);
    rock([0, 2.22, 0.12], [0.62, 0.3, 0.42], forest ? moss : body);
    eyes(s, 0.12, 2.5, -0.53, 0.05, core, 8);
    s.ellipsoid([0, 1.68, -0.6], [0.2, 0.25, 0.09], 7, 5, glow(core, 3 + raise * 5));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      s.limb([Math.cos(a) * 0.22, 1.68 + Math.sin(a) * 0.27, -0.6], [Math.cos(a) * 0.52, 1.68 + Math.sin(a) * 0.5, -0.5], 0.022, 0.006, 5, glow(core, 2.5));
    }
    for (const sd of [1, -1]) {
      const sh = [0.9 * sd, 2.02, -0.05];
      rock(sh, [0.42, 0.38, 0.4], forest ? moss : body);
      const el = [1.18 * sd, 1.4 + raise * 1.2, -0.12 - raise * 0.25];
      const fist = [1.12 * sd - raise * sd * 0.4, 0.72 + raise * 2.35 + Math.sin(ph + sd) * 0.06 * walk, -0.35 - raise * 0.3 - Math.sin(ph) * sd * 0.25 * walk];
      s.limb(sh, el, 0.21, 0.18, 9, body);
      s.limb(el, fist, 0.2, 0.25, 9, body);
      rock(fist, [0.36, 0.33, 0.38]);
      const step = Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * walk;
      const hip = [0.38 * sd, 0.95, 0.05], knee = [0.46 * sd, 0.52 + Math.max(0, step) * 0.15, -0.08 - step * 0.2], foot = [0.48 * sd, 0.16 + Math.max(0, step) * 0.2, -step * 0.42];
      s.limb(hip, knee, 0.23, 0.2, 9, body);
      s.limb(knee, foot, 0.21, 0.23, 9, body);
      rock([foot[0], foot[1] - 0.02, foot[2] - 0.08], [0.32, 0.18, 0.4]);
      if (forest) {
        const b = [0.2 * sd, 2.66, -0.15], wood = shade(f, [0.3, 0.22, 0.15], T.bark);
        s.tube([[...b, 0.1], [0.55 * sd, 3.02, -0.1, 0.07], [0.66 * sd, 3.45, 0.02, 0.045], [0.95 * sd, 3.72, 0.1, 0.006]], 7, wood);
        s.tube([[0.56 * sd, 3.04, -0.1, 0.05], [0.95 * sd, 3.18, -0.24, 0.03], [1.18 * sd, 3.45, -0.3, 0.004]], 6, wood);
        s.tube([[0.65 * sd, 3.4, 0.0, 0.035], [0.48 * sd, 3.82, -0.08, 0.004]], 6, wood);
        rock([0.95 * sd, 2.35, 0.1], [0.28, 0.16, 0.26], moss);
      }
    }
  }

  function dragon(s, f) {
    const pose = E.dragonPose(f), sp = pose.spine;
    const hide = shade(f, f.phase >= 2 ? [0.2, 0.025, 0.012] : [0.11, 0.028, 0.022], T.scales);
    const belly = shade(f, [0.34, 0.2, 0.09], T.scales), dark = shade(f, [0.035, 0.022, 0.022], T.rock);
    const bone = shade(f, [0.6, 0.52, 0.36], T.sandstone);
    hide.uv = belly.uv = 0.75;
    const body = sp.slice().reverse();
    s.tube(body, 22, hide);
    s.tube(body.slice(2).map((p) => [p[0], p[1] - p[3] * 0.26, p[2] - 0.02, p[3] * 0.82]), 16, belly);
    // Crête dorsale
    for (let i = 0; i < sp.length - 2; i++) {
      for (let k = 0; k < 2; k++) {
        const u = k / 2, a = sp[i], b = sp[i + 1];
        const r = lerp(a[3], b[3], u);
        s.horn([lerp(a[0], b[0], u), lerp(a[1], b[1], u) + r * 0.85, lerp(a[2], b[2], u)], [0, 1, 0.75], [0, -r * 0.12, r * 0.3], 0.16 + r * 0.45, 0.04 + r * 0.09, 6, dark);
      }
    }
    // Pointe de la queue
    const tip = sp[sp.length - 1];
    for (const sd of [1, -1]) s.tri([tip[0], tip[1], tip[2] - 0.4], [tip[0] + sd * 0.55, tip[1], tip[2] + 0.35], [tip[0], tip[1] + 0.05, tip[2] + 0.9], dark);

    // Tête
    const h = sp[0];
    s.push().translate(h[0], h[1], h[2]).rotX(0.12 + (f.rear || 0) * 0.3 - (f.breath || 0) * 0.15);
    const open = pose.mouth;
    s.ellipsoid([0, 0.08, -0.15], [0.62, 0.48, 0.68], 18, 13, { ...hide, noise: 0.05 });
    s.tube([[0, 0.1, -0.5, 0.42], [0, 0.04, -1.0, 0.29], [0, 0.04, -1.42, 0.2], [0, 0.0, -1.6, 0.09]], 14, { ...hide, flat: 0.75 });
    s.push().translate(0, -0.2, -0.3).rotX(-open * 0.55);
    s.tube([[0, 0, 0, 0.33], [0, -0.05, -0.65, 0.2], [0, -0.04, -1.18, 0.09], [0, 0, -1.26, 0.03]], 12, { ...belly, flat: 0.55 });
    for (let i = 0; i < 7; i++) {
      const z = -0.45 - i * 0.11, w = 0.22 - i * 0.022;
      for (const sd of [1, -1]) s.horn([w * sd, 0.03, z], [0.1 * sd, 1, 0], [0, 0, 0.03], i === 5 ? 0.24 : 0.12, 0.032, 5, bone);
    }
    s.pop();
    for (let i = 0; i < 8; i++) {
      const z = -0.62 - i * 0.12, w = 0.3 - i * 0.026;
      for (const sd of [1, -1]) s.horn([w * sd, -0.1, z], [0.08 * sd, -1, 0], [0, 0, 0.03], i === 5 ? 0.3 : 0.13, 0.036, 5, bone);
    }
    if (open > 0.1 || f.act === 'fireballs') s.ellipsoid([0, -0.22, -0.55], [0.17, 0.11 + open * 0.1, 0.4], 10, 7, glow([1, 0.3, 0.02], 4 + open * 8));
    for (const sd of [1, -1]) {
      s.ellipsoid([0.37 * sd, 0.25, -0.58], [0.1, 0.09, 0.11], 10, 8, glow([1, 0.55, 0.02], 7));
      s.ellipsoid([0.415 * sd, 0.25, -0.665], [0.018, 0.075, 0.018], 6, 5, { col: [0.004, 0.002, 0.001], mat: -1 });
      s.tube([[0.2 * sd, 0.36, -0.75, 0.04], [0.4 * sd, 0.41, -0.56, 0.11], [0.5 * sd, 0.4, -0.25, 0.05]], 8, dark);
      s.horn([0.34 * sd, 0.38, 0.1], [0.4 * sd, 0.55, 1], [0, 0.35, 0.3], 1.35, 0.17, 9, dark);
      s.horn([0.48 * sd, 0.1, 0.1], [0.8 * sd, 0.15, 1], [0, 0.18, 0.15], 0.7, 0.11, 8, dark);
      s.horn([0.16 * sd, 0.19, -1.47], [0.2 * sd, 1, 0.3], [0, 0, 0.1], 0.2, 0.05, 6, dark);
      for (let i = 0; i < 4; i++) s.horn([(0.5 - i * 0.05) * sd, -0.12 - i * 0.02, 0.15 - i * 0.2], [sd, -0.4, 0.8], [0, 0, 0.1], 0.3 - i * 0.04, 0.045, 5, bone);
    }
    s.pop();

    // Pattes
    const fly = f.fly || 0;
    const walk = !f.act ? clamp((f.speed || 0) / 5, 0, 1) : 0;
    for (const sd of [1, -1]) {
      for (const front of [true, false]) {
        const ph = f.t * 5 + (front ? 0 : Math.PI) + (sd > 0 ? 0 : Math.PI);
        const step = Math.sin(ph) * walk, lift = Math.max(0, Math.cos(ph)) * walk * 0.5;
        const hip = [0.9 * sd, front ? 2.0 : 1.95, front ? -1.25 : 1.5];
        const knee = [(front ? 1.55 : 1.65) * sd, lerp(front ? 1.1 : 1.15, 1.45, fly) + lift * 0.5, hip[2] + (front ? 0.35 : -0.55) * (1 - fly) + fly * 0.5 + step * 0.4];
        const ankle = [1.6 * sd, lerp(0.36, 1.0, fly) + lift, hip[2] + (front ? -0.2 : 0.3) * (1 - fly) + fly * 1.0 + step * 0.9];
        const foot = [1.62 * sd, lerp(0.17, 0.85, fly) + lift, ankle[2] - 0.38];
        s.limb(hip, knee, front ? 0.47 : 0.6, 0.29, 12, hide);
        s.limb(knee, ankle, 0.29, 0.18, 10, hide);
        s.limb(ankle, foot, 0.2, 0.19, 9, hide);
        for (let i = -1; i <= 1; i++) {
          const toe = [foot[0] + i * 0.24, foot[1] - 0.05, foot[2] - 0.3];
          s.limb(foot, toe, 0.11, 0.075, 7, hide);
          s.horn(toe, [i * 0.2, -0.15, -1], [0, -0.16, 0], 0.32, 0.075, 6, bone);
        }
      }
    }
    for (const sd of [1, -1]) wing(s, sd, [0.8 * sd, 3.15, -0.9], 8.2, pose.flap, pose.open, shade(f, [0.09, 0.022, 0.018], T.scales), shade(f, [0.26, 0.045, 0.022], T.cloth), 9);
    f.mouthAt = s.world([sp[0][0], sp[0][1] - 0.2, sp[0][2] - 1.5]);
  }

  const DRAW = {
    loup: wolf, sorcier: wizard, givreuse: wizard, archimage: wizard, gargouille: gargoyle, dragon,
    golem: (s, f) => golem(s, f, false), gardien: (s, f) => (f.act === 'intro' ? ancientTree(s, f) : golem(s, f, true)),
  };

  function drawFoe(s, f, ground) {
    if (f.born < 0) return;
    const rise = smooth(0, 0.7, f.born);
    const sink = f.dead ? smooth(0.25, f.def.boss ? 4 : 1.3, f.deadT) : 0;
    const height = f.def.boss ? 4 : f.def.fly ? 1.2 : 2;
    s.push();
    let y = f.y - (1 - rise) * height;
    if (f.dead && (f.def.fly || f.type === 'loup')) y = lerp(f.y, ground, smooth(0, 0.6, f.deadT));
    s.translate(f.x, y - sink * height, f.z).rotY(f.yaw);
    if (f.dead) {
      const fall = smooth(0, f.def.boss ? 1.6 : 0.55, f.deadT);
      if (f.type === 'loup' || f.type === 'gargouille') s.rotZ(fall * 1.45);
      else s.rotX(fall * (f.type === 'dragon' ? 0.12 : 1.2)).rotZ(fall * (f.type === 'dragon' ? 0.45 : 0));
    }
    DRAW[f.type](s, f);
    s.pop();
  }

  /* ---------- La main et la baguette ---------- */
  function wandModel(s, w, charge) {
    const wood = { col: w.wood, mat: T.bark, uv: 7, rough: 0.55 };
    const metal = { col: w.id === 'ombre' ? [0.25, 0.22, 0.3] : [0.62, 0.45, 0.16], mat: -2, rough: 0.3 };
    const bend = w.id === 'ronce' || w.id === 'ombre' ? 0.016 : w.id === 'givre' ? 0.003 : 0.007;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      const knot = Math.sin(k * 23) > 0.86 ? 1.22 : 1;
      pts.push([Math.sin(k * 9.5) * bend * k, Math.sin(k * 7 + 1) * bend * 0.7 * k, 0.085 - k * 0.47, lerp(0.017, 0.0052, k) * knot]);
    }
    s.tube(pts, 10, wood);
    s.ellipsoid([0, 0, 0.095], [0.022, 0.022, 0.022], 9, 7, metal);
    for (const z of [0.055, -0.052, -0.07]) s.tube([[0, 0, z + 0.006, 0.0172], [0, 0, z, 0.019], [0, 0, z - 0.006, 0.0172]], 10, metal);
    const end = pts[14];
    const gem = 0.011 + charge * 0.004;
    s.tube([[end[0], end[1], end[2] + 0.012, 0.004], [end[0], end[1], end[2] - 0.012, gem], [end[0], end[1], end[2] - 0.045, 0.0008]], 6, glow(w.color, 3.2 + charge * 9));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      s.horn([end[0] + Math.cos(a) * 0.006, end[1] + Math.sin(a) * 0.006, end[2] + 0.015], [Math.cos(a) * 0.5, Math.sin(a) * 0.5, -1], [-Math.cos(a) * 0.014, -Math.sin(a) * 0.014, 0], 0.045, 0.003, 4, metal);
    }
  }

  function hand(s, w, p, time) {
    const recoil = Math.max(0, 1 - p.castT / 0.22);
    const swap = p.swapT / 0.28;
    const speed = p.ground ? clamp(Math.hypot(p.vx, p.vz) / 7, 0, 1) : 0;
    const bx = Math.sin(p.walk * 1.5) * 0.012 * speed, by = Math.abs(Math.cos(p.walk * 1.5)) * 0.012 * speed + Math.sin(time * 1.6) * 0.004;
    const skin = { col: [0.085, 0.042, 0.02], mat: -1, rough: 0.62 };
    s.push().translate(0.2 + bx, -0.19 + by - swap * 0.3, -0.42 - recoil * 0.05);
    s.rotY(0.19 - recoil * 0.05).rotX(0.2 + recoil * 0.28 + swap * 0.7).rotZ(recoil * 0.1);
    wandModel(s, w, recoil);
    // Paume et doigts refermés sur le manche
    s.ellipsoid([0.024, -0.012, 0.032], [0.026, 0.036, 0.048], 12, 9, skin);
    for (let i = 0; i < 4; i++) {
      const z = -0.004 + i * 0.023, r = 0.0118 - i * 0.0007;
      s.tube([[0.032, -0.03, z + 0.008, r], [0.008, -0.039, z, r], [-0.019, -0.022, z - 0.004, r * 0.95], [-0.022, 0.002, z - 0.006, r * 0.8], [-0.016, 0.011, z - 0.006, 0.002]], 8, skin);
    }
    s.tube([[0.03, 0.008, 0.055, 0.015], [0.012, 0.022, 0.026, 0.012], [-0.006, 0.019, -0.004, 0.0095], [-0.012, 0.015, -0.018, 0.002]], 8, skin);
    s.tube([[0.028, -0.016, 0.05, 0.028], [0.058, -0.045, 0.12, 0.031]], 12, skin);
    // Manche de la robe
    const robe = { col: [0.028, 0.035, 0.085], mat: T.cloth, uv: 5, rough: 0.92 };
    s.tube([[0.05, -0.038, 0.1, 0.037], [0.058, -0.045, 0.115, 0.053], [0.11, -0.085, 0.22, 0.062], [0.22, -0.17, 0.4, 0.092]], 16, robe);
    s.tube([[0.053, -0.04, 0.106, 0.052], [0.064, -0.05, 0.126, 0.057]], 16, { col: [0.55, 0.38, 0.1], mat: -2, rough: 0.35 });
    s.pop();
  }

  E.View = { drawFoe, hand, wandModel };
})(typeof window !== 'undefined' ? window : globalThis);

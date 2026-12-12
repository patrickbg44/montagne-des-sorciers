/* ÉCLAT — moteur de rendu WebGL2 différé : ombres en cascade, PBR, occlusion ambiante,
   brouillard volumétrique, reflets, anticrénelage temporel, halo lumineux et étalonnage. */
(function (root) {
  'use strict';
  const E = root.E;
  const { M, clamp } = E;

  const QUALITY = {
    ultra: { name: 'Ultra', scale: 1, dpr: 2, shadow: 2048, ao: 14, ssr: 30, vol: 24, lights: 48, tex: 1024, maxPixels: 5.2e6 },
    haute: { name: 'Haute', scale: 1, dpr: 1.5, shadow: 2048, ao: 10, ssr: 20, vol: 12, lights: 40, tex: 512, maxPixels: 2.4e6 },
    moyenne: { name: 'Moyenne', scale: 0.85, dpr: 1.25, shadow: 1536, ao: 7, ssr: 14, vol: 8, lights: 28, tex: 512, maxPixels: 1.5e6 },
    apercu: { name: 'Aperçu sans carte graphique', scale: 0.6, dpr: 1, shadow: 1024, ao: 0, ssr: 0, vol: 0, lights: 8, tex: 256, maxPixels: 3e5, lite: true },
    basse: { name: 'Performance', scale: 0.72, dpr: 1, shadow: 1024, ao: 0, ssr: 0, vol: 0, lights: 20, tex: 256, maxPixels: 1.0e6 },
  };
  const INST = 24;
  const MAX_LIGHTS = 48;

  const halton = (i, b) => {
    let f = 1, r = 0;
    while (i > 0) {
      f /= b;
      r += f * (i % b);
      i = Math.floor(i / b);
    }
    return r;
  };

  class Renderer {
    constructor(canvas, quality) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 indisponible sur cet appareil');
      if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Cette carte graphique ne gère pas le rendu HDR');
      this.gl = gl;
      this.q = QUALITY[quality] || QUALITY.haute;
      this.qualityId = QUALITY[quality] ? quality : 'haute';
      this.dynScale = 1;
      this.emptyVao = gl.createVertexArray();
      this.compile();
      this.buildMeshes();
      this.buildSkin();
      this.batches = new Map();
      this.parts = new Float32Array(12 * 6000);
      this.nParts = 0;
      this.lights = [];
      this.fields = [];
      this.lightPos = new Float32Array(MAX_LIGHTS * 4);
      this.lightCol = new Float32Array(MAX_LIGHTS * 3);
      this.mats = {
        view: M.create(), proj: M.create(), vp: M.create(), inv: M.create(), invProj: M.create(), invView: M.create(),
        jproj: M.create(), jvp: M.create(), prevVp: M.create(), vmProj: M.create(), vmVp: M.create(),
      };
      this.shadowMats = new Float32Array(48);
      this.cascade = [M.create(), M.create(), M.create()];
      this.frame = 0;
      this.reset = true;
      this.targets = null;
      this.createShadow();
    }

    program(vs, fs) {
      const gl = this.gl;
      const make = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(s);
          console.error(log, src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
          throw new Error('Shader : ' + log);
        }
        return s;
      };
      const p = gl.createProgram();
      const a = make(gl.VERTEX_SHADER, vs), b = make(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, a);
      gl.attachShader(p, b);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const names = Object.keys(E.GLSL).filter((k) => E.GLSL[k] === vs || E.GLSL[k] === fs).join(' + ');
        throw new Error(`Programme ${names} : ${gl.getProgramInfoLog(p) || (gl.isContextLost() ? 'contexte graphique perdu' : 'édition des liens refusée')}`);
      }
      gl.deleteShader(a);
      gl.deleteShader(b);
      const cache = new Map();
      return {
        p,
        u(name) {
          let l = cache.get(name);
          if (l === undefined) { l = gl.getUniformLocation(p, name); cache.set(name, l); }
          return l;
        },
      };
    }
    compile() {
      const G = E.GLSL;
      const p = (v, f) => this.program(v, f);
      this.prog = {
        stat: p(G.STATIC_VS, G.STATIC_FS), inst: p(G.INST_VS, G.INST_FS), shadow: p(G.SHADOW_VS, G.EMPTY_FS), shadowInst: p(G.SHADOW_INST_VS, G.EMPTY_FS),
        env: p(G.FULL_VS, G.ENV_FS), light: p(G.FULL_VS, G.LIGHT_FS), ao: p(G.FULL_VS, G.AO_FS), blur: p(G.FULL_VS, G.BLUR_FS), vol: p(G.FULL_VS, G.VOL_FS),
        ssr: p(G.FULL_VS, G.SSR_FS), comp: p(G.FULL_VS, G.COMPOSITE_FS), part: p(G.PART_VS, G.PART_FS), field: p(G.FIELD_VS, G.FIELD_FS), taa: p(G.FULL_VS, G.TAA_FS),
        skin: p(G.SKIN_VS, G.SKIN_FS), leaf: p(G.LEAF_VS, G.LEAF_FS), leafShadow: p(G.LEAF_VS, G.LEAF_SHADOW_FS), down: p(G.FULL_VS, G.DOWN_FS), up: p(G.FULL_VS, G.UP_FS), final: p(G.FULL_VS, G.FINAL_FS),
      };
    }

    buildMeshes() {
      const gl = this.gl;
      this.meshes = {};
      for (const [name, data] of Object.entries(E.Meshes.library())) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        this.meshes[name] = { vao, vbo, count: data.length / 6 };
      }
      // Particules
      this.partVao = gl.createVertexArray();
      gl.bindVertexArray(this.partVao);
      this.partVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferData(gl.ARRAY_BUFFER, 12 * 4 * 6000, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
        gl.vertexAttribDivisor(i, 1);
      }
      const tube = E.Meshes.tube(96);
      this.tubeVao = gl.createVertexArray();
      gl.bindVertexArray(this.tubeVao);
      const tb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, tb);
      gl.bufferData(gl.ARRAY_BUFFER, tube, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      this.tubeCount = tube.length / 3;
      gl.bindVertexArray(null);
    }

    setTextures(tex) {
      this.tex = tex;
    }
    setMap(map) {
      const gl = this.gl;
      this.atmo = map.atmo;
      this.map = map;
      if (this.mapMesh) {
        gl.deleteVertexArray(this.mapMesh.vao);
        gl.deleteBuffer(this.mapMesh.vbo);
      }
      const data = E.Meshes.buildMap(map);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const attr = (i, n, off) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, off);
      };
      attr(0, 3, 0);
      attr(1, 3, 12);
      attr(2, 3, 24);
      attr(3, 2, 36);
      gl.bindVertexArray(null);
      this.mapMesh = { vao, vbo, count: data.length / 11 };
      this.setLeaves(map.leaves);
      const s = map.atmo.sunDir, l = Math.hypot(...s);
      this.sun = [s[0] / l, s[1] / l, s[2] / l];
      this.makeEnv();
      this.reset = true;
    }
    skyUniforms(p, time) {
      const gl = this.gl, a = this.atmo;
      gl.uniform3fv(p.u('uSunDir'), this.sun);
      gl.uniform3fv(p.u('uSunColor'), a.sunColor);
      gl.uniform3fv(p.u('uZenith'), a.zenith);
      gl.uniform3fv(p.u('uHorizon'), a.horizon);
      gl.uniform3fv(p.u('uGround'), a.ground);
      gl.uniform1f(p.u('uStars'), a.stars);
      gl.uniform1f(p.u('uCity'), a.city);
      gl.uniform1f(p.u('uClouds'), a.clouds);
      gl.uniform1f(p.u('uAurora'), a.aurora);
      gl.uniform1f(p.u('uMountain'), a.mountain);
      gl.uniform1f(p.u('uSkyTime'), time);
    }
    // Carte d'environnement du ciel pour les reflets et la lumière ambiante
    makeEnv() {
      const gl = this.gl, size = 128;
      if (this.env) gl.deleteTexture(this.env);
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
      gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 8, gl.RGBA16F, size, size);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, size, size);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      const p = this.prog.env;
      gl.useProgram(p.p);
      this.skyUniforms(p, 0);
      gl.bindVertexArray(this.emptyVao);
      for (let f = 0; f < 6; f++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, t, 0);
        gl.uniform1i(p.u('uFace'), f);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      gl.deleteFramebuffer(fbo);
      this.env = t;
    }

    setQuality(id) {
      if (!QUALITY[id]) return;
      const old = this.q.shadow;
      this.q = QUALITY[id];
      this.qualityId = id;
      this.dynScale = 1;
      if (old !== this.q.shadow) this.createShadow();
      this.destroyTargets();
    }
    createShadow() {
      const gl = this.gl, s = this.q.shadow;
      if (this.shadowTex) gl.deleteTexture(this.shadowTex);
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, s, s, 3);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shadowTex = t;
      this.shadowDirty = true;
      if (!this.shadowFbo) this.shadowFbo = [0, 1, 2].map(() => gl.createFramebuffer());
      for (let i = 0; i < 3; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo[i]);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, t, 0, i);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
      }
    }

    texture(w, h, internal, filter) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    fbo(colors, depth) {
      const gl = this.gl;
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      colors.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      gl.drawBuffers(colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Tampon de rendu incomplet');
      return f;
    }
    destroyTargets() {
      const t = this.targets, gl = this.gl;
      if (!t) return;
      for (const tex of t.textures) gl.deleteTexture(tex);
      for (const f of t.fbos) gl.deleteFramebuffer(f);
      this.targets = null;
    }
    resize() {
      const cssW = this.canvas.clientWidth || root.innerWidth, cssH = this.canvas.clientHeight || root.innerHeight;
      let dpr = Math.min(root.devicePixelRatio || 1, this.q.dpr);
      const px = cssW * cssH * dpr * dpr;
      if (px > this.q.maxPixels) dpr *= Math.sqrt(this.q.maxPixels / px);
      const cw = Math.max(2, Math.round(cssW * dpr)), ch = Math.max(2, Math.round(cssH * dpr));
      const s = this.q.scale * this.dynScale;
      const w = Math.max(2, Math.round(cw * s)), h = Math.max(2, Math.round(ch * s));
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
      }
      if (this.targets && this.targets.w === w && this.targets.h === h) return;
      this.destroyTargets();
      const gl = this.gl, textures = [], fbos = [];
      const tx = (W, H, i, f = gl.LINEAR) => { const t = this.texture(W, H, i, f); textures.push(t); return t; };
      const fb = (c, d) => { const f = this.fbo(c, d); fbos.push(f); return f; };
      const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      const t = { w, h, hw, hh, textures, fbos };
      t.depth = tx(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
      t.g0 = tx(w, h, gl.RGBA8, gl.NEAREST);
      t.g1 = tx(w, h, gl.RGBA16F, gl.NEAREST);
      t.g2 = tx(w, h, gl.RGBA16F, gl.NEAREST);
      t.gbuf = fb([t.g0, t.g1, t.g2], t.depth);
      t.lit = tx(w, h, gl.RGBA16F);
      t.litF = fb([t.lit]);
      t.comp = tx(w, h, gl.RGBA16F);
      t.compF = fb([t.comp]);
      t.partF = fb([t.comp], t.depth);
      t.hist = [0, 1].map(() => tx(w, h, gl.RGBA16F));
      t.histF = t.hist.map((x) => fb([x]));
      t.ao = [0, 1].map(() => tx(hw, hh, gl.RG16F));
      t.aoF = t.ao.map((x) => fb([x]));
      t.vol = tx(hw, hh, gl.RGBA16F);
      t.volF = fb([t.vol]);
      t.ssr = tx(hw, hh, gl.RGBA16F);
      t.ssrF = fb([t.ssr]);
      t.bloom = [];
      let bw = w, bh = h;
      for (let i = 0; i < 6; i++) {
        bw = Math.max(1, bw >> 1);
        bh = Math.max(1, bh >> 1);
        const x = tx(bw, bh, gl.R11F_G11F_B10F);
        t.bloom.push({ t: x, f: fb([x]), w: bw, h: bh });
      }
      this.targets = t;
      this.reset = true;
    }

    /* ---------- Liste de ce qu'il faut dessiner cette image ---------- */
    begin() {
      for (const b of this.batches.values()) b.n = 0;
      this.nParts = 0;
      this.skin.reset();
      this.hand.reset();
      this.lights.length = 0;
      this.fields.length = 0;
    }
    // cat : 0 projette une ombre, 1 sans ombre, 2 arme en vue subjective
    add(mesh, matrix, color, emit = 0, rough = 0.4, metal = 0, cat = 0, detail = 1) {
      const key = mesh + cat;
      let b = this.batches.get(key);
      if (!b) {
        const gl = this.gl;
        b = { mesh, cat, n: 0, data: new Float32Array(INST * 64), vbo: gl.createBuffer(), vao: gl.createVertexArray(), size: 0 };
        const m = this.meshes[mesh];
        gl.bindVertexArray(b.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        for (let i = 0; i < 6; i++) {
          gl.enableVertexAttribArray(5 + i);
          gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, INST * 4, i * 16);
          gl.vertexAttribDivisor(5 + i, 1);
        }
        gl.bindVertexArray(null);
        this.batches.set(key, b);
      }
      if ((b.n + 1) * INST > b.data.length) {
        const d = new Float32Array(b.data.length * 2);
        d.set(b.data);
        b.data = d;
      }
      const d = b.data, o = b.n * INST;
      for (let i = 0; i < 16; i++) d[o + i] = matrix[i];
      d[o + 16] = color[0]; d[o + 17] = color[1]; d[o + 18] = color[2]; d[o + 19] = emit;
      d[o + 20] = rough; d[o + 21] = metal; d[o + 22] = cat === 2 ? 1 : 0.5; d[o + 23] = detail;
      b.n++;
    }
    particle(x, y, z, size, r, g, b, a, type = 0, ax = 0, ay = 0, az = 0) {
      if (this.nParts >= 6000) return;
      const d = this.parts, o = this.nParts * 12;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
      d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = a;
      d[o + 8] = ax; d[o + 9] = ay; d[o + 10] = az; d[o + 11] = type;
      this.nParts++;
    }
    light(x, y, z, r, g, b, radius) {
      this.lights.push({ x, y, z, r, g, b, radius });
    }
    field(x, y, z, radius, height, color, alpha, style = 0) {
      this.fields.push({ x, y, z, radius, height, color, alpha, style });
    }
    project(x, y, z) {
      const m = this.mats.vp;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
      const py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      return { x: (px * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - py * 0.5) * this.canvas.clientHeight, behind: w <= 0 };
    }

    /* ---------- Feuillage ---------- */
    setLeaves(data) {
      const gl = this.gl;
      if (this.leafMesh) {
        gl.deleteVertexArray(this.leafMesh.vao);
        gl.deleteBuffer(this.leafMesh.vbo);
        this.leafMesh = null;
      }
      if (!data || !data.length) return;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      [[3, 0], [3, 12], [3, 24], [2, 36], [1, 44]].forEach(([n, off], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 48, off);
      });
      gl.bindVertexArray(null);
      this.leafMesh = { vao, vbo, count: data.length / 12 };
    }
    drawLeaves(p, viewProj, time) {
      const gl = this.gl;
      if (!this.leafMesh) return;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, viewProj);
      gl.uniform1f(p.u('uTime'), time);
      gl.bindVertexArray(this.leafMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.leafMesh.count);
    }

    /* ---------- Peaux animées (créatures, baguette) ---------- */
    buildSkin() {
      const gl = this.gl;
      const make = (max) => {
        const s = new E.Skin(max);
        s.vao = gl.createVertexArray();
        s.vbo = gl.createBuffer();
        gl.bindVertexArray(s.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
        gl.bufferData(gl.ARRAY_BUFFER, s.data.byteLength, gl.DYNAMIC_DRAW);
        [[3, 0], [3, 12], [2, 24], [3, 32], [3, 44]].forEach(([n, off], i) => {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, n, gl.FLOAT, false, 56, off);
        });
        gl.bindVertexArray(null);
        return s;
      };
      this.skin = make(150000);
      this.hand = make(12000);
    }
    uploadSkins() {
      const gl = this.gl;
      for (const s of [this.skin, this.hand]) {
        if (!s.n) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, s.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.data.subarray(0, s.n * 14));
      }
    }
    drawSkin(s, viewProj, flag) {
      if (!s.n) return;
      const gl = this.gl, p = this.prog.skin;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, viewProj);
      gl.uniform1f(p.u('uFlag'), flag);
      this.bind(0, this.tex.a, p.u('uTexA'), gl.TEXTURE_2D_ARRAY);
      this.bind(1, this.tex.b, p.u('uTexB'), gl.TEXTURE_2D_ARRAY);
      gl.bindVertexArray(s.vao);
      gl.drawArrays(gl.TRIANGLES, 0, s.n);
    }

    /* ---------- Rendu ---------- */
    selectLights(cam) {
      const f = this.camFwd;
      const list = this.lights;
      for (const l of list) {
        const dx = l.x - cam.x, dy = l.y - cam.y, dz = l.z - cam.z;
        const d = Math.hypot(dx, dy, dz);
        const behind = dx * f[0] + dy * f[1] + dz * f[2] < -l.radius;
        l.score = d - l.radius + (behind ? 60 : 0);
      }
      list.sort((a, b) => a.score - b.score);
      const n = Math.min(list.length, this.q.lights);
      for (let i = 0; i < n; i++) {
        const l = list[i];
        this.lightPos.set([l.x, l.y, l.z, l.radius], i * 4);
        this.lightCol.set([l.r, l.g, l.b], i * 3);
      }
      return n;
    }
    computeCascades(cam, aspect, fovy, all) {
      const splits = this.splits;
      const sun = this.sun;
      const tanY = Math.tan(fovy / 2), tanX = tanY * aspect;
      const f = this.camFwd;
      const view = this._lv || (this._lv = M.create()), proj = this._lp || (this._lp = M.create());
      let near = 0.1;
      for (let i = 0; i < 3; i++) {
        const far = splits[i];
        // Les deux cascades lointaines sont rafraîchies en alternance
        if (i && !all && (this.frame & 1) !== i - 1) { near = far; continue; }
        // Sphère englobant la tranche du champ de vision
        const k = tanX * tanX + tanY * tanY;
        let cz = Math.min(far, ((far + near) / 2) * (1 + k));
        const radius = Math.ceil(Math.max(Math.hypot(far - cz, far * Math.sqrt(k)), Math.hypot(cz - near, near * Math.sqrt(k))) * 2) / 2;
        const cx = cam.x + f[0] * cz, cy = cam.y + f[1] * cz, czw = cam.z + f[2] * cz;
        M.lookAt(view, sun[0] * 70, sun[1] * 70, sun[2] * 70, 0, 0, 0, 0, Math.abs(sun[1]) > 0.99 ? 0 : 1, Math.abs(sun[1]) > 0.99 ? 1 : 0);
        const c = M.point(view, cx, cy, czw);
        // Alignement sur les texels : pas de scintillement des ombres
        const texel = (radius * 2) / this.q.shadow;
        const sx = Math.round(c.x / texel) * texel, sy = Math.round(c.y / texel) * texel;
        M.ortho(proj, sx - radius, sx + radius, sy - radius, sy + radius, -c.z - 90, -c.z + 60);
        M.mul(this.cascade[i], proj, view);
        this.shadowMats.set(this.cascade[i], i * 16);
        near = far;
      }
    }
    drawBatches(filter, shadow) {
      const gl = this.gl;
      for (const b of this.batches.values()) {
        if (!b.n || !filter(b.cat)) continue;
        if (!shadow || !b.uploaded) {
          gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
          gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n * INST), gl.DYNAMIC_DRAW);
          b.uploaded = true;
        }
        gl.bindVertexArray(b.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshes[b.mesh].count, b.n);
      }
    }
    bind(unit, tex, loc, target) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target || gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    }
    full(fbo, w, h, prog) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog.p);
      gl.bindVertexArray(this.emptyVao);
    }
    draw() {
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    }

    render(cam, post) {
      if (!this.map || !this.tex) return;
      this.resize();
      const gl = this.gl, t = this.targets, q = this.q, m = this.mats, a = this.atmo;
      this.frame++;
      const aspect = t.w / t.h;
      // Champ de vision horizontal limité sur écran étroit
      let fovy = (cam.fov * Math.PI) / 180;
      if (aspect < 1.2) fovy = Math.min(2.1, 2 * Math.atan((Math.tan(fovy / 2) * 1.2) / aspect));
      const fwd = E.dirFrom(cam.yaw, cam.pitch);
      this.camFwd = [fwd.x, fwd.y, fwd.z];
      // Vue = inverse(translation · lacet · tangage · roulis)
      M.identity(m.view);
      M.rotZ(m.view, -(cam.roll || 0));
      M.rotX(m.view, -cam.pitch);
      M.rotY(m.view, -cam.yaw);
      M.translate(m.view, -cam.x, -cam.y, -cam.z);
      M.perspective(m.proj, fovy, aspect, 0.07, 400);
      M.mul(m.vp, m.proj, m.view);
      const j = (this.frame % 8) + 1;
      const jx = q.lite ? 0 : ((halton(j, 2) - 0.5) * 2) / t.w, jy = q.lite ? 0 : ((halton(j, 3) - 0.5) * 2) / t.h;
      M.copy(m.jproj, m.proj);
      m.jproj[8] += jx;
      m.jproj[9] += jy;
      M.mul(m.jvp, m.jproj, m.view);
      M.invert(m.inv, m.jvp);
      M.invert(m.invProj, m.jproj);
      M.invert(m.invView, m.view);
      M.perspective(m.vmProj, (58 * Math.PI) / 180 * (aspect < 1.2 ? 1.25 : 1), aspect, 0.03, 40);
      m.vmProj[8] += jx;
      m.vmProj[9] += jy;
      M.mul(m.vmVp, m.vmProj, m.view);
      this.splits = [11, 28, 78];
      // Sans carte graphique : une seule ombre fixe du décor, calculée à l'entrée dans l'arène
      const bake = !!q.lite && (this.shadowDirty || this.shadowFor !== this.mapMesh);
      const fullShadow = !!(this.reset || this.shadowDirty || post.cut);
      this.shadowDirty = false;
      if (q.lite) {
        if (bake) {
          this.shadowFor = this.mapMesh;
          const view = M.create(), proj = M.create(), s = this.sun;
          M.lookAt(view, s[0] * 70, s[1] * 70, s[2] * 70, 0, 0, 0);
          M.ortho(proj, -54, 54, -54, 54, 1, 170);
          for (let i = 0; i < 3; i++) {
            M.mul(this.cascade[i], proj, view);
            this.shadowMats.set(this.cascade[i], i * 16);
          }
        }
      } else this.computeCascades(cam, aspect, fovy, fullShadow);
      const nLights = this.selectLights(cam);
      const time = post.time || 0;
      const texel = 1 / q.shadow;

      for (const b of this.batches.values()) b.uploaded = false;
      this.uploadSkins();

      /* Ombres */
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.4, 3);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      for (let i = 0; i < 3; i++) {
        if (q.lite ? !bake : i && !fullShadow && (this.frame & 1) !== i - 1) continue;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo[i]);
        gl.viewport(0, 0, q.shadow, q.shadow);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.prog.shadow.p);
        gl.uniformMatrix4fv(this.prog.shadow.u('uViewProj'), false, this.cascade[i]);
        gl.bindVertexArray(this.mapMesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.mapMesh.count);
        gl.useProgram(this.prog.shadowInst.p);
        gl.uniformMatrix4fv(this.prog.shadowInst.u('uViewProj'), false, this.cascade[i]);
        this.drawBatches((c) => c === 0, true);
        this.drawLeaves(this.prog.leafShadow, this.cascade[i], time);
        if (this.skin.n && !q.lite) {
          gl.useProgram(this.prog.shadow.p);
          gl.bindVertexArray(this.skin.vao);
          gl.drawArrays(gl.TRIANGLES, 0, this.skin.n);
        }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);

      /* G-buffer */
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.gbuf);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 1, 0, 1]);
      gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.DEPTH, 0, [1]);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      // Pré-passe de profondeur : chaque pixel du décor n'est calculé qu'une fois
      if (!q.lite) {
        gl.colorMask(false, false, false, false);
        gl.useProgram(this.prog.shadow.p);
        gl.uniformMatrix4fv(this.prog.shadow.u('uViewProj'), false, m.jvp);
        gl.bindVertexArray(this.mapMesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.mapMesh.count);
        gl.colorMask(true, true, true, true);
      }
      gl.depthFunc(gl.LEQUAL);
      let p = this.prog.stat;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, m.jvp);
      this.bind(0, this.tex.a, p.u('uTexA'), gl.TEXTURE_2D_ARRAY);
      this.bind(1, this.tex.b, p.u('uTexB'), gl.TEXTURE_2D_ARRAY);
      gl.uniform1fv(p.u('uScale[0]'), this.tex.scales);
      gl.uniform1f(p.u('uTime'), time);
      gl.uniform3fv(p.u('uLayers'), a.layers);
      gl.uniform1f(p.u('uCracks'), a.cracks || 0);
      gl.uniform1f(p.u('uLite'), q.lite ? 1 : 0);
      gl.uniform1f(p.u('uWet'), a.wet);
      gl.uniform1f(p.u('uRain'), a.weather === 'rain' ? 1 : 0);
      gl.bindVertexArray(this.mapMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.mapMesh.count);
      gl.disable(gl.CULL_FACE);
      p = this.prog.leaf;
      gl.useProgram(p.p);
      gl.uniform3f(p.u('uCamPos'), cam.x, cam.y, cam.z);
      gl.uniform3fv(p.u('uSunDir'), this.sun);
      gl.uniform3fv(p.u('uSunColor'), a.sunColor);
      this.drawLeaves(p, m.jvp, time);
      gl.enable(gl.CULL_FACE);
      p = this.prog.inst;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, m.jvp);
      this.bind(0, this.tex.a, p.u('uTexA'), gl.TEXTURE_2D_ARRAY);
      this.bind(1, this.tex.b, p.u('uTexB'), gl.TEXTURE_2D_ARRAY);
      this.drawBatches((c) => c < 2);
      gl.disable(gl.CULL_FACE);
      this.drawSkin(this.skin, m.jvp, 0.5);
      gl.enable(gl.CULL_FACE);
      p = this.prog.inst;
      gl.useProgram(p.p);
      gl.depthRange(0, 0.04);
      gl.uniformMatrix4fv(p.u('uViewProj'), false, m.vmVp);
      this.drawBatches((c) => c === 2);
      gl.disable(gl.CULL_FACE);
      this.drawSkin(this.hand, m.vmVp, 1);
      gl.depthRange(0, 1);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);

      /* Occlusion ambiante */
      if (q.ao) {
        p = this.prog.ao;
        this.full(t.aoF[0], t.hw, t.hh, p);
        this.bind(0, t.depth, p.u('uDepth'));
        this.bind(1, t.g1, p.u('uG1'));
        this.bind(2, t.g2, p.u('uG2'));
        gl.uniformMatrix4fv(p.u('uProj'), false, m.jproj);
        gl.uniformMatrix4fv(p.u('uView'), false, m.view);
        gl.uniform1i(p.u('uSamples'), q.ao);
        gl.uniform1f(p.u('uFrame'), this.frame % 8);
        this.draw();
        p = this.prog.blur;
        for (let i = 0; i < 2; i++) {
          this.full(t.aoF[1 - i], t.hw, t.hh, p);
          this.bind(0, t.ao[i], p.u('uTex'));
          gl.uniform2f(p.u('uDir'), i ? 0 : 1 / t.hw, i ? 1 / t.hh : 0);
          this.draw();
        }
      }

      /* Éclairage */
      p = this.prog.light;
      this.full(t.litF, t.w, t.h, p);
      this.bind(0, t.g0, p.u('uG0'));
      this.bind(1, t.g1, p.u('uG1'));
      this.bind(2, t.g2, p.u('uG2'));
      this.bind(3, t.depth, p.u('uDepth'));
      this.bind(4, t.ao[0], p.u('uAO'));
      this.bind(5, this.shadowTex, p.u('uShadow'), gl.TEXTURE_2D_ARRAY);
      this.bind(6, this.env, p.u('uEnv'), gl.TEXTURE_CUBE_MAP);
      this.skyUniforms(p, time);
      gl.uniformMatrix4fv(p.u('uInvViewProj'), false, m.inv);
      gl.uniformMatrix4fv(p.u('uShadowMat[0]'), false, this.shadowMats);
      gl.uniform3fv(p.u('uSplits'), this.splits);
      gl.uniform1f(p.u('uShadowTexel'), texel);
      gl.uniform1i(p.u('uTaps'), q.lite ? 1 : 8);
      gl.uniform3f(p.u('uCamPos'), cam.x, cam.y, cam.z);
      gl.uniform3fv(p.u('uCamFwd'), this.camFwd);
      gl.uniform1f(p.u('uAmbient'), a.ambient);
      gl.uniform1f(p.u('uAOOn'), q.ao ? 1 : 0);
      gl.uniform1i(p.u('uNumLights'), nLights);
      gl.uniform4fv(p.u('uLightPos[0]'), this.lightPos);
      gl.uniform3fv(p.u('uLightCol[0]'), this.lightCol);
      gl.uniform2f(p.u('uRes'), t.w, t.h);
      gl.uniform1f(p.u('uFrame'), this.frame % 8);
      this.draw();

      /* Brouillard volumétrique */
      if (q.vol) {
        p = this.prog.vol;
        this.full(t.volF, t.hw, t.hh, p);
        this.bind(0, t.depth, p.u('uDepth'));
        this.bind(5, this.shadowTex, p.u('uShadow'), gl.TEXTURE_2D_ARRAY);
        gl.uniformMatrix4fv(p.u('uInvViewProj'), false, m.inv);
        gl.uniformMatrix4fv(p.u('uShadowMat[0]'), false, this.shadowMats);
        gl.uniform3fv(p.u('uSplits'), this.splits);
        gl.uniform3f(p.u('uCamPos'), cam.x, cam.y, cam.z);
        gl.uniform3fv(p.u('uCamFwd'), this.camFwd);
        gl.uniform3fv(p.u('uSunDir'), this.sun);
        gl.uniform3fv(p.u('uSunColor'), a.sunColor);
        gl.uniform3fv(p.u('uFog'), a.fog);
        gl.uniform1f(p.u('uDensity'), a.fogDensity);
        gl.uniform1f(p.u('uScatter'), a.scatter);
        gl.uniform1f(p.u('uFrame'), this.frame % 8);
        gl.uniform1f(p.u('uTime'), time);
        gl.uniform1i(p.u('uSteps'), q.vol);
        gl.uniform1i(p.u('uNumLights'), Math.min(nLights, 20));
        gl.uniform4fv(p.u('uLightPos[0]'), this.lightPos);
        gl.uniform3fv(p.u('uLightCol[0]'), this.lightCol);
        this.draw();
      }

      /* Reflets */
      if (q.ssr) {
        p = this.prog.ssr;
        this.full(t.ssrF, t.hw, t.hh, p);
        this.bind(0, t.lit, p.u('uLit'));
        this.bind(1, t.depth, p.u('uDepth'));
        this.bind(3, t.g1, p.u('uG1'));
        this.bind(4, t.g2, p.u('uG2'));
        gl.uniformMatrix4fv(p.u('uProj'), false, m.jproj);
        gl.uniformMatrix4fv(p.u('uView'), false, m.view);
        gl.uniform1f(p.u('uFrame'), this.frame % 8);
        gl.uniform1i(p.u('uSteps'), q.ssr);
        this.draw();
      }

      /* Assemblage : reflets et brouillard */
      p = this.prog.comp;
      this.full(t.compF, t.w, t.h, p);
      this.bind(0, t.lit, p.u('uLit'));
      this.bind(1, t.depth, p.u('uDepth'));
      this.bind(2, t.g0, p.u('uG0'));
      this.bind(3, t.g1, p.u('uG1'));
      this.bind(4, t.g2, p.u('uG2'));
      this.bind(5, t.vol, p.u('uVol'));
      this.bind(7, t.ao[0], p.u('uAO'));
      this.bind(8, t.ssr, p.u('uSSR'));
      this.bind(6, this.env, p.u('uEnv'), gl.TEXTURE_CUBE_MAP);
      gl.uniformMatrix4fv(p.u('uProj'), false, m.jproj);
      gl.uniformMatrix4fv(p.u('uView'), false, m.view);
      gl.uniformMatrix4fv(p.u('uInvView'), false, m.invView);
      gl.uniform1f(p.u('uAmbient'), a.ambient);
      gl.uniform1f(p.u('uAOOn'), q.ao ? 1 : 0);
      gl.uniform1i(p.u('uSSROn'), q.ssr ? 1 : 0);
      gl.uniform1i(p.u('uVolOn'), q.vol ? 1 : 0);
      gl.uniform2f(p.u('uVolTexel'), 1 / t.hw, 1 / t.hh);
      gl.uniform3fv(p.u('uFog'), a.fog);
      gl.uniform1f(p.u('uDensity'), a.fogDensity);
      this.draw();

      /* Éléments transparents */
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.partF);
      gl.viewport(0, 0, t.w, t.h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (this.fields.length) {
        p = this.prog.field;
        gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.u('uViewProj'), false, m.jvp);
        gl.uniform1f(p.u('uTime'), time);
        gl.bindVertexArray(this.tubeVao);
        for (const f of this.fields) {
          gl.uniform4f(p.u('uCenter'), f.x, f.y, f.z, f.radius);
          gl.uniform1f(p.u('uHeight'), f.height);
          gl.uniform3fv(p.u('uColor'), f.color);
          gl.uniform1f(p.u('uAlpha'), f.alpha);
          gl.uniform1f(p.u('uStyle'), f.style);
          gl.drawArrays(gl.TRIANGLES, 0, this.tubeCount);
        }
      }
      if (this.nParts) {
        p = this.prog.part;
        gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.u('uViewProj'), false, m.jvp);
        gl.uniform3f(p.u('uCamPos'), cam.x, cam.y, cam.z);
        const v = m.view;
        gl.uniform3f(p.u('uCamRight'), v[0], v[4], v[8]);
        gl.uniform3f(p.u('uCamUp'), v[1], v[5], v[9]);
        gl.uniform1f(p.u('uTime'), time);
        gl.bindVertexArray(this.partVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.parts.subarray(0, this.nParts * 12));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nParts);
      }
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(true);

      /* Anticrénelage temporel */
      const cur = this.frame & 1, prev = 1 - cur;
      p = this.prog.taa;
      if (!q.lite) {
      this.full(t.histF[cur], t.w, t.h, p);
      this.bind(0, t.comp, p.u('uCur'));
      this.bind(1, t.hist[prev], p.u('uHist'));
      this.bind(2, t.depth, p.u('uDepth'));
      this.bind(3, t.g2, p.u('uG2'));
      gl.uniformMatrix4fv(p.u('uInvViewProj'), false, m.inv);
      gl.uniformMatrix4fv(p.u('uPrevViewProj'), false, m.prevVp);
      gl.uniform2f(p.u('uTexel'), 1 / t.w, 1 / t.h);
      gl.uniform1f(p.u('uReset'), this.reset || post.cut ? 1 : 0);
      this.draw();
      }
      const scene = q.lite ? t.comp : t.hist[cur];
      M.copy(m.prevVp, m.vp);
      this.reset = false;

      /* Halo lumineux */
      p = this.prog.down;
      let src = scene, sw = t.w, sh = t.h;
      const levels = q.lite ? 3 : t.bloom.length;
      for (let i = 0; i < levels; i++) {
        const b = t.bloom[i];
        this.full(b.f, b.w, b.h, p);
        this.bind(0, src, p.u('uTex'));
        gl.uniform2f(p.u('uTexel'), 1 / sw, 1 / sh);
        gl.uniform1f(p.u('uFirst'), i === 0 ? 1 : 0);
        this.draw();
        src = b.t; sw = b.w; sh = b.h;
      }
      p = this.prog.up;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.blendColor(0, 0, 0, 0.55);
      for (let i = levels - 1; i > 0; i--) {
        const from = t.bloom[i], to = t.bloom[i - 1];
        this.full(to.f, to.w, to.h, p);
        this.bind(0, from.t, p.u('uTex'));
        gl.uniform2f(p.u('uTexel'), 1 / from.w, 1 / from.h);
        gl.uniform1f(p.u('uWeight'), 1);
        this.draw();
      }
      gl.disable(gl.BLEND);

      /* Image finale */
      p = this.prog.final;
      this.full(null, this.canvas.width, this.canvas.height, p);
      this.bind(0, scene, p.u('uColor'));
      this.bind(1, t.bloom[0].t, p.u('uBloom'));
      gl.uniform2f(p.u('uTexel'), 1 / t.w, 1 / t.h);
      gl.uniform2f(p.u('uRes'), this.canvas.width, this.canvas.height);
      gl.uniform1f(p.u('uExposure'), a.exposure * (post.exposure || 1));
      gl.uniform1f(p.u('uBloomStrength'), post.bloom === undefined ? 0.075 : post.bloom);
      gl.uniform1f(p.u('uTime'), time % 100);
      gl.uniform1f(p.u('uDamage'), post.damage || 0);
      gl.uniform1f(p.u('uFlash'), post.flash || 0);
      gl.uniform3fv(p.u('uFlashColor'), post.flashColor || [1, 1, 1]);
      gl.uniform1f(p.u('uAberr'), post.aberr || 0);
      gl.uniform1f(p.u('uSpeed'), post.speed || 0);
      gl.uniform1f(p.u('uDeath'), post.death || 0);
      gl.uniform1f(p.u('uLow'), post.low || 0);
      gl.uniform1f(p.u('uScope'), post.scope || 0);
      gl.uniform1f(p.u('uSharp'), t.w < this.canvas.width ? 0.75 : 0.45);
      gl.uniform1f(p.u('uSat'), a.grade.sat);
      gl.uniform3fv(p.u('uLift'), a.grade.lift);
      gl.uniform3fv(p.u('uGain'), a.grade.gain);
      this.draw();
      gl.bindVertexArray(null);
    }
    // Ajuste la résolution interne pour tenir la fluidité
    adapt(fps) {
      const before = this.dynScale;
      if (fps < 46) this.dynScale = clamp(this.dynScale - 0.08, 0.72, 1);
      else if (fps > 56) this.dynScale = clamp(this.dynScale + 0.05, 0.72, 1);
      return before !== this.dynScale;
    }
  }

  E.QUALITY = QUALITY;
  E.Renderer = Renderer;
})(window);

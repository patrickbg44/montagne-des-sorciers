/* ÉCLAT — matières procédurales : albédo, relief, rugosité et métal calculés sur la carte graphique */
(function (root) {
  'use strict';
  const E = root.E;

  const FS = () => `${E.GLSL.HEAD}
in vec2 vUv;
uniform int uMat;
layout(location=0) out vec4 o0; // albédo et occlusion
layout(location=1) out vec4 o1; // relief, rugosité, métal
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// Bruit raccordable : la période est un nombre entier de cellules
float noise(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  vec2 a = mod(i, per), b = mod(i + 1., per);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y); }
float fbm(vec2 uv, float f, int oct){ float a = .5, s = 0., n = 0.; for (int i = 0; i < 7; i++) { if (i >= oct) break; s += a * noise(uv * f, vec2(f)); n += a; f *= 2.; a *= .52; } return s / n; }
// Cellules de Voronoï : distance au bord et identifiant
vec3 voro(vec2 uv, float f){ vec2 p = uv * f, i = floor(p), q = fract(p); float d1 = 9., d2 = 9.; float id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 c = mod(i + g, f);
    vec2 r = g + vec2(hash(c), hash(c + 19.7)) - q; float d = length(r);
    if (d < d1) { d2 = d1; d1 = d; id = hash(c + 4.2); } else if (d < d2) d2 = d; }
  return vec3(d1, d2 - d1, id); }
float groove(float x, float w){ return smoothstep(0., w, min(x, 1. - x)); }

struct Mat { vec3 col; float h; float rough; float metal; float ao; };

Mat material(vec2 uv){
  Mat m = Mat(vec3(.5), .5, .6, 0., 1.);
  float n = fbm(uv, 6., 6);
  float fine = fbm(uv, 64., 3);
  if (uMat == 0) { // béton
    float pores = smoothstep(.7, .85, noise(uv * 90., vec2(90)));
    float line = groove(fract(uv.y * 3.), .012) * groove(fract(uv.x * 2. + floor(uv.y * 3.) * .5), .006);
    float crack = smoothstep(.035, 0., voro(uv + (vec2(fbm(uv, 9., 4), fbm(uv + .37, 9., 4)) - .5) * .13, 4.).y) * smoothstep(.5, .75, fbm(uv + .6, 4., 3));
    m.col = vec3(.46, .455, .45) * (.7 + .55 * n) * (.9 + .2 * fine) - pores * .08 - crack * .18;
    m.h = n * .35 + fine * .12 + line * .35 - pores * .2 - crack * .35;
    m.rough = .8 + .15 * n; m.ao = .75 + .25 * line - crack * .3;
  } else if (uMat == 1) { // panneaux métal
    vec2 g = uv * 2.; vec2 f = fract(g); vec2 id = floor(g);
    float seam = groove(f.x, .022) * groove(f.y, .022);
    vec2 rv = min(f, 1. - f) - .085;
    float rivet = smoothstep(.028, .012, length(rv));
    float brush = noise(uv * vec2(4., 220.), vec2(4., 220.));
    float scratch = smoothstep(.76, .9, noise(vec2(uv.x * 130. + uv.y * 24., uv.y * 5.), vec2(130., 5.)) * (.5 + fbm(uv, 12., 3)));
    float tone = hash(id + 3.);
    float inset = groove(f.x, .14) * groove(f.y, .14);
    m.col = vec3(.3, .315, .34) * (.82 + .28 * tone) * (.82 + .36 * n) + scratch * .16 + rivet * .08;
    m.col *= mix(.45, 1., seam);
    m.h = seam * .6 + rivet * .35 + inset * .08 * step(.5, tone) + brush * .025 - scratch * .03;
    m.rough = clamp(.26 + .3 * n + .08 * brush - scratch * .12 + (1. - seam) * .3, 0., 1.);
    m.metal = .88; m.ao = mix(.55, 1., seam);
  } else if (uMat == 2) { // tissu tissé
    float warp = .5 + .5 * sin(uv.x * 6.2831853 * 90.), weft = .5 + .5 * sin(uv.y * 6.2831853 * 90.);
    float weave = mix(warp, weft, step(.5, fract((floor(uv.x * 90.) + floor(uv.y * 90.)) * .5)));
    float fold = fbm(vec2(uv.x * 2., uv.y * .5), 6., 4);
    m.col = vec3(.5) * (.62 + .5 * fold) * (.8 + .3 * weave) * (.85 + .3 * fine);
    m.h = weave * .12 + fold * .55; m.rough = .93; m.ao = .7 + .3 * fold;
  } else if (uMat == 3) { // terre battue et cailloux
    vec3 v = voro(uv + (vec2(n, fine) - .5) * .03, 22.);
    float stone = smoothstep(.34, .2, v.x) * step(.55, v.z);
    m.col = mix(vec3(.3, .22, .15) * (.55 + .85 * n) * (.8 + .4 * fine), vec3(.42, .39, .35) * (.7 + .6 * v.z), stone);
    m.h = n * .35 + fine * .18 + stone * .4; m.rough = .93; m.ao = .72 + .28 * stone + .2 * n;
  } else if (uMat == 4) { // briques
    vec2 g = uv * vec2(6., 12.); g.x += mod(floor(g.y), 2.) * .5;
    vec2 id = mod(floor(g), vec2(6., 12.)); vec2 f = fract(g);
    float mortar = groove(f.x, .06) * groove(f.y, .12);
    float tone = hash(id);
    m.col = mix(vec3(.5, .45, .42), mix(vec3(.46, .25, .19), vec3(.62, .4, .3), tone), mortar) * (.72 + .5 * n) * (.9 + .2 * fine);
    m.h = mortar * (.6 + .14 * tone) + n * .18 + fine * .08;
    m.rough = .88 - .15 * tone * mortar; m.ao = .6 + .4 * mortar;
  } else if (uMat == 5) { // grès taillé
    vec2 g = uv * vec2(3., 5.); g.x += hash(vec2(mod(floor(g.y), 5.), 7.));
    vec2 id = mod(floor(g), vec2(3., 5.)); vec2 f = fract(g);
    float wob = (fbm(uv, 24., 3) - .5) * .07;
    float joint = groove(clamp(f.x + wob * .6, 0., 1.), .035) * groove(clamp(f.y + wob, 0., 1.), .06);
    float tone = hash(id + 2.);
    float strata = noise(vec2(uv.x * 3., uv.y * 55. + n * 7.), vec2(3., 55.));
    float pit = smoothstep(.66, .85, fbm(uv, 30., 4));
    m.col = mix(vec3(.62, .46, .3), vec3(.8, .64, .43), tone) * (.76 + .38 * n) * (.88 + .22 * strata) - pit * .12;
    m.col *= mix(.55, 1., joint);
    m.h = joint * .55 + n * .35 + strata * .09 - pit * .18 + fine * .05;
    m.rough = .9; m.ao = .6 + .4 * joint - pit * .15;
  } else if (uMat == 6) { // aiguilles de sapin
    vec3 v = voro(uv, 18.);
    float needle = noise(vec2(uv.x * 40. + uv.y * 90., uv.x * 7. - uv.y * 7.), vec2(1000.));
    float needle2 = noise(vec2(uv.x * 90. - uv.y * 40., uv.y * 7. + uv.x * 7.), vec2(1000.));
    float k = max(needle, needle2);
    m.col = vec3(.2, .3, .14) * (.35 + 1.15 * k * k) * (.7 + .6 * v.z);
    m.h = k * .5 + (1. - v.x) * .3; m.rough = .78; m.ao = .45 + .55 * smoothstep(.2, .8, k);
  } else if (uMat == 7) { // neige
    float drift = fbm(uv, 3., 5);
    float grain = noise(uv * 200., vec2(200.));
    m.col = vec3(.86, .9, .95) * (.9 + .14 * drift) * (.97 + .05 * grain);
    m.h = drift * .75 + fine * .12 + grain * .02;
    m.rough = .62 - smoothstep(.86, 1., grain) * .5;
  } else if (uMat == 8) { // glace
    vec2 w = (vec2(fbm(uv, 6., 4), fbm(uv + .43, 6., 4)) - .5) * .14;
    float c1 = smoothstep(.018, 0., voro(uv + w, 4.).y);
    float c2 = smoothstep(.012, 0., voro(uv + w * 1.4 + .3, 9.).y) * .5;
    float frost = smoothstep(.45, .75, fbm(uv + .11, 8., 5));
    m.col = mix(vec3(.16, .34, .46), vec3(.5, .68, .78), n) + (c1 + c2) * .35 + frost * .22;
    m.h = n * .1 + frost * .1 - c1 * .1;
    m.rough = .035 + frost * .45 + c1 * .2;
  } else if (uMat == 9) { // écailles
    vec2 g = uv * vec2(9., 11.); float row = floor(g.y); g.x += mod(row, 2.) * .5;
    vec2 f = fract(g) - vec2(.5, .5); vec2 id = mod(floor(g), vec2(9., 11.));
    float d = length(f * vec2(1., .82) + vec2(0., .08));
    float body = smoothstep(.56, .3, d);
    float ridge = smoothstep(.07, 0., abs(f.x)) * body;
    float tone = hash(id + 5.);
    m.col = vec3(.5) * (.4 + .75 * body) * (.75 + .4 * tone) * (.82 + .36 * n) + ridge * .1;
    m.h = body * (.75 - f.y * .5) + ridge * .2 + fine * .05;
    m.rough = .48 - body * .14 + fine * .2; m.metal = .22; m.ao = .45 + .55 * body;
  } else if (uMat == 10) { // planches
    float plank = floor(uv.x * 5.); vec2 f = fract(uv * vec2(5., 1.));
    float grain = noise(vec2(uv.x * 40. + fbm(uv, 5., 3) * 6., uv.y * 4.), vec2(40., 4.));
    float gap = groove(f.x, .05) * groove(fract(uv.y + hash(vec2(plank, 2.))), .006);
    m.col = vec3(.36, .23, .13) * (.6 + .7 * grain) * (.75 + .5 * hash(vec2(plank, 9.))) * (.85 + .3 * n) * mix(.4, 1., gap);
    m.h = gap * .5 + grain * .18; m.rough = .72; m.ao = .6 + .4 * gap;
  } else if (uMat == 11) { // dalles
    vec2 g = uv * 4.; vec2 id = mod(floor(g), 4.); vec2 f = fract(g);
    float wob = (fbm(uv, 30., 3) - .5) * .035;
    float joint = groove(clamp(f.x + wob, 0., 1.), .03) * groove(clamp(f.y - wob, 0., 1.), .03);
    float tone = hash(id + 11.);
    float crack = smoothstep(.025, 0., voro(uv + (vec2(fbm(uv, 8., 4), fbm(uv + .3, 8., 4)) - .5) * .12, 6.).y) * step(.6, tone);
    m.col = vec3(.44, .42, .4) * (.74 + .35 * tone) * (.75 + .45 * n) - crack * .14;
    m.col *= mix(.45, 1., joint);
    m.h = joint * .55 + n * .15 + (tone - .5) * .08 - crack * .2;
    m.rough = .52 + .3 * n; m.ao = .6 + .4 * joint;
  } else if (uMat == 12) { // roche
    float r1 = 1. - abs(fbm(uv, 4., 6) * 2. - 1.);
    float r2 = 1. - abs(fbm(uv + .5, 11., 5) * 2. - 1.);
    vec3 v = voro(uv + (vec2(n, fine) - .5) * .12, 5.);
    float h = r1 * r1 * .55 + r2 * .18 + v.y * .35;
    m.col = vec3(.46, .44, .43) * (.55 + .75 * h) * (.88 + .24 * fine);
    m.h = h; m.rough = .88; m.ao = .5 + .5 * smoothstep(0., .5, h);
  } else if (uMat == 13) { // sous-bois : mousse, herbe et feuilles mortes
    vec3 v = voro(uv + (vec2(n, fine) - .5) * .05, 26.);
    float moss = smoothstep(.42, .62, fbm(uv + .31, 5., 5));
    float blade = noise(vec2(uv.x * 160. + fbm(uv, 20., 3) * 8., uv.y * 40.), vec2(160., 40.));
    float leaf = smoothstep(.5, .25, v.x) * step(.78, v.z);
    vec3 soil = vec3(.2, .15, .09) * (.6 + .9 * n);
    vec3 green = mix(vec3(.13, .2, .06), vec3(.3, .37, .11), blade) * (.7 + .6 * n);
    m.col = mix(soil, green, moss);
    m.col = mix(m.col, mix(vec3(.34, .22, .09), vec3(.27, .26, .09), hash(vec2(v.z, 1.))) * (.7 + .5 * fine), leaf * .6);
    m.h = n * .3 + moss * blade * .35 + leaf * .3 + fine * .1; m.rough = .9 - leaf * .15; m.ao = .65 + .35 * max(moss * blade, leaf);
  } else if (uMat == 15) { // lave refroidie
    vec3 v = voro(uv + (vec2(n, fine) - .5) * .1, 6.);
    m.col = vec3(.1, .06, .05) * (.6 + n);
    m.h = smoothstep(0., .25, v.y) * .5 + n * .2; m.rough = .8;
  }
  if (uMat == 16) { // écorce
    float warp = fbm(uv, 6., 4);
    vec3 v = voro(vec2(uv.x + warp * .09, uv.y * .25 + warp * .02), 14.);
    float ridge = smoothstep(.0, .3, v.y);
    float fiber = noise(vec2(uv.x * 90. + warp * 10., uv.y * 8.), vec2(90., 8.));
    m.col = vec3(.27, .19, .13) * (.35 + .8 * ridge) * (.7 + .6 * fiber) * (.8 + .4 * n);
    m.h = ridge * .8 + fiber * .15; m.rough = .93; m.ao = .4 + .6 * ridge;
  }
  if (uMat == 17) m.col = vec3(fbm(uv, 8., 5));
  return m;
}
void main(){
  Mat m = material(vUv);
  // La couche 17 est un simple bruit, stocké tel quel
  o0 = uMat == 17 ? vec4(m.col, 1.) : vec4(sqrt(pow(clamp(m.col, 0., 1.), vec3(2.2))), clamp(m.ao, 0., 1.));
  o1 = vec4(m.h, clamp(m.rough, .02, 1.), clamp(m.metal, 0., 1.), 1.);
}`;

  // Seconde passe : les normales sont déduites du relief
  const NORMAL_FS = () => `${E.GLSL.HEAD}
in vec2 vUv;
uniform sampler2D uData;
uniform float uStrength;
out vec4 o;
void main(){
  ivec2 size = textureSize(uData, 0), p = ivec2(gl_FragCoord.xy);
  float l = texelFetch(uData, (p + ivec2(-1, 0) + size) % size, 0).r, r = texelFetch(uData, (p + ivec2(1, 0)) % size, 0).r;
  float d = texelFetch(uData, (p + ivec2(0, -1) + size) % size, 0).r, u = texelFetch(uData, (p + ivec2(0, 1)) % size, 0).r;
  float k = uStrength * float(size.x) * .5;
  vec3 n = normalize(vec3((l - r) * k, (d - u) * k, 1.));
  vec4 m = texelFetch(uData, p, 0);
  o = vec4(n.xy * .5 + .5, m.g, m.b);
}`;

  // Taille réelle d'une répétition, en mètres
  const SCALES = [3.2, 2.6, 2.2, 3.2, 2.6, 3.6, 2, 5.5, 6, 1.8, 1.6, 3.2, 4.5, 3.4, 1, 5, 1.6];
  const LAYERS = SCALES.length + 1;

  E.makeTextures = function (r, size) {
    const gl = r.gl;
    const layers = LAYERS;
    const levels = Math.floor(Math.log2(size)) + 1;
    const make = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, size, size, layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    };
    const a = make(), b = make();
    const prog = r.program(E.GLSL.FULL_VS, FS());
    const normal = r.program(E.GLSL.FULL_VS, NORMAL_FS());
    const fbo = gl.createFramebuffer(), nfbo = gl.createFramebuffer();
    const data = r.texture(size, size, gl.RGBA16F, gl.NEAREST);
    let layer = 0;
    // Génération par étapes pour afficher la progression
    return {
      a, b, scales: new Float32Array(SCALES), total: layers,
      step() {
        if (layer >= layers) return false;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, size, size);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(r.emptyVao);
        gl.useProgram(prog.p);
        gl.uniform1i(prog.u('uMat'), layer);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, a, 0, layer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, data, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, nfbo);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, b, 0, layer);
        gl.useProgram(normal.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, data);
        gl.uniform1i(normal.u('uData'), 0);
        gl.uniform1f(normal.u('uStrength'), layer === 7 || layer === 8 ? 0.012 : 0.022);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        layer++;
        if (layer >= layers) {
          for (const t of [a, b]) {
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
            gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
          }
          gl.deleteFramebuffer(fbo);
          gl.deleteFramebuffer(nfbo);
          gl.deleteTexture(data);
          gl.deleteProgram(prog.p);
          gl.deleteProgram(normal.p);
          return false;
        }
        return true;
      },
      get progress() { return layer / layers; },
    };
  };
})(window);

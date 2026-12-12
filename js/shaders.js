/* ÉCLAT — tous les programmes GPU (GLSL ES 3.0) */
(function (root) {
  'use strict';
  const E = root.E;

  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp sampler2DArrayShadow;
precision highp samplerCube;
`;

  const NOISE = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

  // Reconstruction de la position à partir de la profondeur (sans inverse de matrice)
  const VIEWPOS = `
float linearZ(float d){ return uProj[3][2] / (d * 2. - 1. + uProj[2][2]); }
vec3 viewFrom(vec2 uv, float d){ float z = linearZ(d); vec2 n = uv * 2. - 1.; return vec3((n.x + uProj[2][0]) * z / uProj[0][0], (n.y + uProj[2][1]) * z / uProj[1][1], -z); }
vec2 project(vec3 q){ return vec2((uProj[0][0] * q.x + uProj[2][0] * q.z) / -q.z, (uProj[1][1] * q.y + uProj[2][1] * q.z) / -q.z) * .5 + .5; }
`;

  const FULL_VS = `${HEAD}
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

  /* ---------- Géométrie du décor ---------- */
  const STATIC_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aTint;
layout(location=3) in vec2 aMat; // matériau, émission
uniform mat4 uViewProj;
out vec3 vWorld; out vec3 vNormal; out vec3 vTint; flat out int vMat; out float vEmit;
invariant gl_Position;
void main(){ vWorld = aPos; vNormal = aNormal; vTint = aTint; vMat = int(aMat.x + .5); vEmit = aMat.y; gl_Position = uViewProj * vec4(aPos, 1.); }`;

  const STATIC_FS = `${HEAD}
in vec3 vWorld; in vec3 vNormal; in vec3 vTint; flat in int vMat; in float vEmit;
uniform sampler2DArray uTexA, uTexB;
uniform float uScale[17];
uniform float uTime, uWet, uRain;
uniform vec3 uLayers; // sol, roche, chemin
uniform float uCracks, uLite;
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
layout(location=2) out vec4 o2;
${NOISE}
// Bruit fractal précalculé (dernière couche du tableau de matières)
float tn(vec2 p){ return texture(uTexA, vec3(p * .125, 17.)).r; }
vec2 ripple(vec2 p){
  vec2 n = vec2(0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (1.6 + float(k) * .9) + float(k) * 7.3;
    vec2 c = floor(q), f = fract(q) - .5;
    vec2 h = hash22(c);
    vec2 d = f - (h - .5) * .55;
    float t = fract(uTime * (.8 + h.x * .5) + h.y);
    float r = length(d);
    float w = sin((r - t * .45) * 46.) * smoothstep(.09, 0., abs(r - t * .45)) * (1. - t);
    n += d / max(r, .001) * w;
  }
  return n;
}
// Projection triplanaire : pas d'étirement sur les pentes
void triplanar(float layer, vec3 N, out vec3 alb, out vec3 nrm, out float rough, out float ao){
  float s = 1. / uScale[int(layer)];
  if (uLite > .5) {
    // Une seule projection : quatre fois moins de lectures
    vec3 q = vec3((abs(N.y) > .65 ? vWorld.xz : abs(N.x) > abs(N.z) ? vWorld.zy : vWorld.xy) * s, layer);
    vec4 a1 = texture(uTexA, q), b1 = texture(uTexB, q);
    vec2 n1 = b1.xy * 2. - 1.;
    alb = a1.rgb * a1.rgb; nrm = normalize(N + vec3(n1.x, 0, n1.y)); rough = b1.z; ao = a1.a;
    return;
  }
  vec3 w = pow(abs(N), vec3(4.)); w /= w.x + w.y + w.z;
  vec4 ax = texture(uTexA, vec3(vWorld.zy * s, layer)), ay = texture(uTexA, vec3(vWorld.xz * s, layer)), az = texture(uTexA, vec3(vWorld.xy * s, layer));
  vec4 bx = texture(uTexB, vec3(vWorld.zy * s, layer)), by = texture(uTexB, vec3(vWorld.xz * s, layer)), bz = texture(uTexB, vec3(vWorld.xy * s, layer));
  alb = ax.rgb * ax.rgb * w.x + ay.rgb * ay.rgb * w.y + az.rgb * az.rgb * w.z;
  vec2 nx = bx.xy * 2. - 1., ny = by.xy * 2. - 1., nz = bz.xy * 2. - 1.;
  nrm = normalize(N + vec3(0, nx.y, nx.x) * w.x + vec3(ny.x, 0, ny.y) * w.y + vec3(nz.x, nz.y, 0) * w.z);
  rough = bx.z * w.x + by.z * w.y + bz.z * w.z;
  ao = ax.a * w.x + ay.a * w.y + az.a * w.z;
}
void terrain(vec3 N, out vec3 albedo, out vec3 n, out float rough, out float ao, out vec3 emit){
  vec3 aG, nG, aR, nR, aP, nP; float rG, rR, rP, oG, oR, oP;
  triplanar(uLayers.x, N, aG, nG, rG, oG);
  triplanar(uLayers.y, N, aR, nR, rR, oR);
  triplanar(uLayers.z, N, aP, nP, rP, oP);
  float breakup = tn(vWorld.xz * .9) - .5;
  float path = smoothstep(.35, .65, vEmit + breakup * .9);
  float rock = smoothstep(.84, .68, N.y + breakup * .22);
  albedo = mix(aG, aP, path); n = mix(nG, nP, path); rough = mix(rG, rP, path); ao = mix(oG, oP, path);
  albedo = mix(albedo, aR, rock); n = normalize(mix(n, nR, rock)); rough = mix(rough, rR, rock); ao = mix(ao, oR, rock);
  albedo *= vTint * (.68 + .64 * tn(vWorld.xz * .11 + 4.)) * mix(1., ao, .6);
  emit = vec3(0);
  if (uCracks > 0.) {
    vec2 p = vWorld.xz * .42 + vec2(tn(vWorld.xz * .5), tn(vWorld.xz * .5 + 7.)) * 1.4;
    float c = smoothstep(.022, 0., abs(tn(p) - .5)) * smoothstep(.48, .62, tn(vWorld.xz * .13 + 2.));
    float pulse = .7 + .3 * sin(uTime * 1.6 + vWorld.x * .7 + vWorld.z * .4);
    emit = vec3(1., .2, .02) * c * uCracks * pulse * 5.;
    albedo *= 1. - c;
  }
}
void main(){
  vec3 N = normalize(vNormal);
  vec3 an = abs(N);
  vec3 T, B; vec2 uv;
  if (an.y >= an.x && an.y >= an.z) { uv = vWorld.xz; T = vec3(1, 0, 0); B = vec3(0, 0, 1); }
  else if (an.x >= an.z) { uv = vec2(vWorld.z, vWorld.y); T = vec3(0, 0, 1); B = vec3(0, 1, 0); }
  else { uv = vWorld.xy; T = vec3(1, 0, 0); B = vec3(0, 1, 0); }
  int m = vMat;
  vec3 albedo = vTint; float rough = .5, metal = 0., ao = 1.; vec3 emit = vec3(0);
  vec3 n = N;
  if (m == 20) {
    terrain(N, albedo, n, rough, ao, emit);
  } else if (m == 14) {
    albedo = vTint * .12; rough = .3; emit = vTint * vEmit;
  } else {
    float s = 1. / uScale[m];
    vec2 tuv = uv * s;
    vec4 a = texture(uTexA, vec3(tuv, float(m)));
    vec4 b = texture(uTexB, vec3(tuv, float(m)));
    vec2 nn = b.xy * 2. - 1.;
    float nz = sqrt(max(0., 1. - dot(nn, nn)));
    n = normalize(T * nn.x + B * nn.y + N * nz);
    albedo = a.rgb * a.rgb * vTint;
    ao = a.a; rough = b.z; metal = b.w;
    // Grandes variations pour casser la répétition
    float macro = tn(uv * .17 + float(m) * 3.7 + vWorld.y * .05);
    albedo *= .72 + .56 * macro;
    rough = clamp(rough * (.82 + .36 * tn(uv * .6 + 9.)), .03, 1.);
    if (m == 15) {
      vec2 p = vWorld.xz * .35;
      vec2 w = vec2(tn(p + uTime * .05), tn(p - uTime * .07 + 5.));
      float flow = tn(p * 1.8 + w * 2.2 + vec2(uTime * .12, 0.));
      float hot = smoothstep(.36, .72, flow);
      float crust = smoothstep(.5, .75, tn(p * 3.5 + w - uTime * .03));
      emit = vec3(1., .22, .02) * (hot * 6.5 + .5) * (1. - crust * .85) + vec3(1., .75, .2) * pow(hot, 4.) * 6.;
      albedo = vec3(.03, .015, .01); rough = .8; metal = 0.;
    } else if (vEmit > 0.) emit = vTint * vEmit;
    if (uWet > 0. && N.y > .8 && m != 15) {
      float pud = smoothstep(.44, .62, tn(vWorld.xz * .21 + 3.1) * .8 + (1. - ao) * .3);
      float w = uWet * (m == 7 || m == 8 ? .35 : 1.);
      albedo *= mix(1., mix(.62, .38, pud), w);
      rough = mix(rough, mix(rough * .45, .025, pud), w);
      n = normalize(mix(n, N, pud * w * .92));
      if (uRain > 0.) {
        float dist = length(vWorld.xz);
        vec2 r = ripple(vWorld.xz);
        n = normalize(n + vec3(r.x, 0., r.y) * .28 * pud * w);
      }
    } else if (uWet > 0. && m != 15) {
      float streak = smoothstep(.45, .8, tn(vec2(uv.x * 3., uv.y * .25)));
      rough = mix(rough, rough * .45, uWet * streak);
      albedo *= 1. - .22 * uWet * streak;
    }
    albedo *= mix(1., ao, .65);
  }
  // Anti-scintillement spéculaire
  vec3 dx = dFdx(N), dy = dFdy(N);
  rough = clamp(sqrt(rough * rough + min(.18, (dot(dx, dx) + dot(dy, dy)) * .5)), .02, 1.);
  o0 = vec4(sqrt(clamp(albedo, 0., 1.)), metal);
  o1 = vec4(n, rough);
  o2 = vec4(emit, 0.);
}`;

  /* ---------- Objets mobiles (instances) ---------- */
  const INST_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=5) in vec4 aM0;
layout(location=6) in vec4 aM1;
layout(location=7) in vec4 aM2;
layout(location=8) in vec4 aM3;
layout(location=9) in vec4 aColor;
layout(location=10) in vec4 aParams;
uniform mat4 uViewProj;
out vec3 vNormal; out vec3 vLocal; out vec4 vColor; out vec4 vParams;
void main(){
  mat4 M = mat4(aM0, aM1, aM2, aM3);
  mat3 R = mat3(M);
  vec3 s2 = vec3(dot(R[0], R[0]), dot(R[1], R[1]), dot(R[2], R[2]));
  vNormal = R * (aNormal / max(s2, vec3(1e-8)));
  vLocal = aPos * sqrt(s2);
  vColor = aColor; vParams = aParams;
  gl_Position = uViewProj * (M * vec4(aPos, 1.));
}`;

  const INST_FS = `${HEAD}
in vec3 vNormal; in vec3 vLocal; in vec4 vColor; in vec4 vParams;
uniform sampler2DArray uTexA, uTexB;
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
layout(location=2) out vec4 o2;
void main(){
  vec3 N = normalize(vNormal);
  float rough = vParams.x, metal = vParams.y;
  // Micro-détails : usure et rayures à partir de la texture métal
  vec3 p = vLocal * 2.3;
  vec3 w = abs(normalize(vNormal));
  vec2 uv = w.y > .6 ? p.xz : (w.x > .6 ? p.zy : p.xy);
  vec4 a = texture(uTexA, vec3(uv, 1.));
  vec4 b = texture(uTexB, vec3(uv, 1.));
  float wear = a.r * a.r / .09;
  vec3 albedo = vColor.rgb * mix(1., clamp(wear, .65, 1.3), vParams.w);
  rough = clamp(rough + (b.z - .4) * .45 * vParams.w, .03, 1.);
  vec3 emit = vColor.rgb * vColor.a;
  if (vColor.a > 0.) albedo *= .15;
  o0 = vec4(sqrt(clamp(albedo, 0., 1.)), metal);
  o1 = vec4(N, rough);
  o2 = vec4(emit, vParams.z);
}`;

  const SHADOW_VS = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
invariant gl_Position;
void main(){ gl_Position = uViewProj * vec4(aPos, 1.); }`;
  const SHADOW_INST_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=5) in vec4 aM0;
layout(location=6) in vec4 aM1;
layout(location=7) in vec4 aM2;
layout(location=8) in vec4 aM3;
uniform mat4 uViewProj;
void main(){ gl_Position = uViewProj * (mat4(aM0, aM1, aM2, aM3) * vec4(aPos, 1.)); }`;
  const EMPTY_FS = `${HEAD}
void main(){}`;

  /* ---------- Ciel ---------- */
  const SKY = `
uniform vec3 uSunDir, uSunColor, uZenith, uHorizon, uGround;
uniform float uStars, uCity, uClouds, uAurora, uMountain, uSkyTime;
vec3 skyColor(vec3 d, float disk){
  float y = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(y, 0., 1.), .48));
  col = mix(col, uGround, smoothstep(0., -.28, y));
  float s = max(dot(d, uSunDir), 0.);
  col += uSunColor * (pow(s, 6.) * .045 + pow(s, 64.) * .1);
  col += uSunColor * disk * (smoothstep(.99935, .99965, s) * 7. + pow(s, 900.) * .6);
  if (uStars > 0. && y > 0.) {
    vec3 g = d * 190.;
    vec3 c = floor(g);
    float h = hash12(c.xy + c.z * 37.1);
    if (h > .985) {
      vec3 o = fract(g) - .5;
      col += vec3(.8, .86, 1.) * uStars * smoothstep(.35, 0., length(o)) * (h - .985) * 130. * (.7 + .3 * sin(uSkyTime * 2. + h * 900.)) * smoothstep(0., .2, y);
    }
  }
  if (uAurora > 0. && y > .04) {
    vec2 p = d.xz / (y + .35);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float wave = fbm(p * vec2(1.2, .5) + vec2(uSkyTime * .015 + fi * 3.1, fi));
      float band = exp(-pow((p.y - sin(p.x * 1.7 + wave * 5. + fi * 2.) * .55 - fi * .5 + .4) * 4.5, 2.));
      float rays = .55 + .45 * vnoise(vec2(p.x * 26. + wave * 8., uSkyTime * .25));
      col += mix(vec3(.05, 1., .5), vec3(.45, .2, 1.), fi * .45 + y * .4) * band * rays * uAurora * smoothstep(.04, .3, y) * .75;
    }
  }
  if (uClouds > 0. && y > 0.) {
    vec2 p = d.xz / (y + .12) * .85 + vec2(uSkyTime * .006, uSkyTime * .0022);
    float f = fbm(p) * .75 + fbm(p * 3.1) * .25;
    float c = smoothstep(1. - uClouds * .72, 1.02 - uClouds * .22, f);
    float lit = clamp((f - fbm(p + uSunDir.xz * .16)) * 3.5 + .45, 0., 1.);
    vec3 cc = mix(mix(uZenith, uHorizon, .55) * .55, uHorizon * .75 + uSunColor * (.09 + .28 * pow(s, 4.)), lit);
    col = mix(col, cc, c * smoothstep(0., .16, y) * .92);
  }
  float az = atan(d.x, d.z);
  if (uCity > 0. && y < .46 && y > -.06) {
    // Trois rangées de tours lointaines
    for (int i = 2; i >= 0; i--) {
      float fi = float(i);
      float n = 34. + fi * 29.;
      float x = (az / 6.2831853 + .5) * n + fi * .37;
      float id = mod(floor(x), n);
      float h = hash12(vec2(id, fi * 13.7));
      float top = (.05 + h * h * .3) / (1. + fi * .38);
      float fx = fract(x);
      float inside = step(.06 + h * .14, fx) * step(fx, .94 - h * .1) * step(y, top);
      if (inside > 0.) {
        vec3 body = mix(vec3(.004, .005, .012), uHorizon * .55, fi * .34);
        vec2 win = vec2(fx * (7. + h * 6.), y * (150. + fi * 90.));
        vec2 wf = fract(win);
        float r = hash12(floor(win) + id * 3.1 + fi * 57.);
        float lit = step(.8, r) * step(.18, wf.x) * step(wf.x, .72) * step(.25, wf.y) * step(wf.y, .7);
        vec3 wc = r > .93 ? vec3(1., .2, .75) : r > .86 ? vec3(.15, .85, 1.) : vec3(1., .72, .38);
        body += wc * lit * (1.5 - fi * .35);
        float edge = smoothstep(.0035, 0., abs(y - top)) * step(.5, hash12(vec2(id, fi + 5.)));
        body += (h > .5 ? vec3(1., .1, .65) : vec3(.1, .8, 1.)) * edge * 2.4;
        col = body * uCity;
      }
    }
  }
  if (uMountain > 0.) {
    for (int i = 1; i >= 0; i--) {
      float fi = float(i);
      vec2 p = vec2(cos(az), sin(az)) * (2.6 + fi * 2.1);
      float h = (fbm(p + fi * 11.) - .28) * (.3 - fi * .08) * uMountain;
      if (y < h) {
        vec3 rock = mix(uGround * .55, uHorizon, .3 + fi * .38);
        float lit = clamp(dot(vec3(cos(az), 0, sin(az)), -uSunDir) * .5 + .5, 0., 1.);
        rock *= .78 + .35 * lit;
        rock += vec3(.5) * smoothstep(h - .028, h, y) * step(1.2, uMountain) * .55;
        col = mix(rock, col, smoothstep(0., -.12, y) * .4);
      }
    }
  }
  return col;
}`;

  const ENV_FS = `${HEAD}
in vec2 vUv;
uniform int uFace;
out vec4 o;
${NOISE}
${SKY}
void main(){
  vec2 p = vUv * 2. - 1.;
  vec3 d = uFace == 0 ? vec3(1, -p.y, -p.x) : uFace == 1 ? vec3(-1, -p.y, p.x) : uFace == 2 ? vec3(p.x, 1, p.y)
    : uFace == 3 ? vec3(p.x, -1, -p.y) : uFace == 4 ? vec3(p.x, -p.y, 1) : vec3(-p.x, -p.y, -1);
  o = vec4(min(skyColor(normalize(d), 0.), vec3(12.)), 1.);
}`;

  const SHADOWFN = `
uniform sampler2DArrayShadow uShadow;
uniform mat4 uShadowMat[3];
uniform vec3 uSplits;
uniform float uShadowTexel;
uniform int uTaps;
int cascadeOf(float d){ return d < uSplits.x ? 0 : d < uSplits.y ? 1 : 2; }
`;

  /* ---------- Éclairage différé ---------- */
  const LIGHT_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uG0, uG1, uG2, uDepth, uAO;
uniform samplerCube uEnv;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos, uCamFwd;
uniform float uAmbient, uAOOn;
uniform int uNumLights;
uniform vec4 uLightPos[48];
uniform vec3 uLightCol[48];
uniform vec2 uRes;
uniform float uFrame;
out vec4 o;
${NOISE}
${SKY}
${SHADOWFN}
const vec2 POISSON[12] = vec2[](vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
float shadow(vec3 wp, vec3 N, float vd){
  int c = cascadeOf(vd);
  float texWorld = (c == 0 ? 1. : c == 1 ? 2.6 : 6.5);
  vec3 p = wp + N * (.025 * texWorld);
  vec4 sp = uShadowMat[c] * vec4(p, 1.);
  vec3 s = sp.xyz * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.;
  float a = ign(gl_FragCoord.xy + uFrame * 5.588) * 6.2831853;
  mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
  float rad = uShadowTexel * (c == 0 ? 2.8 : c == 1 ? 1.8 : 1.3);
  float sum = 0.;
  if (uTaps < 2) return texture(uShadow, vec4(s.xy, float(c), s.z - .0012));
  for (int i = 0; i < 8; i++) sum += texture(uShadow, vec4(s.xy + R * POISSON[i] * rad, float(c), s.z - .0006));
  return sum / 8.;
}
float D_GGX(float nh, float a2){ float d = nh * nh * (a2 - 1.) + 1.; return a2 / max(3.14159265 * d * d, 1e-6); }
float V_Smith(float nv, float nl, float a){ float gv = nl * (nv * (1. - a) + a); float gl = nv * (nl * (1. - a) + a); return .5 / max(gv + gl, 1e-5); }
vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 diff, vec3 F0, float rough){
  float nl = max(dot(N, L), 0.);
  if (nl <= 0.) return vec3(0);
  vec3 H = normalize(V + L);
  float nv = max(dot(N, V), 1e-4), nh = max(dot(N, H), 0.), vh = max(dot(V, H), 0.);
  float a = max(rough * rough, .002);
  vec3 F = F0 + (1. - F0) * pow(1. - vh, 5.);
  vec3 spec = F * D_GGX(nh, a * a) * V_Smith(nv, nl, a);
  return (diff * (1. - F) / 3.14159265 + spec) * nl;
}
void main(){
  float depth = texture(uDepth, vUv).r;
  vec4 g2 = texture(uG2, vUv);
  bool vm = g2.a > .75;
  if (depth >= .99999) {
    vec4 far = uInvViewProj * vec4(vUv * 2. - 1., 1., 1.);
    o = vec4(skyColor(normalize(far.xyz / far.w - uCamPos), 1.), 1.);
    return;
  }
  if (vm) depth = depth / .04;
  vec4 w = uInvViewProj * vec4(vUv * 2. - 1., depth * 2. - 1., 1.);
  vec3 wp = w.xyz / w.w;
  vec4 g0 = texture(uG0, vUv), g1 = texture(uG1, vUv);
  vec3 albedo = g0.rgb * g0.rgb;
  float metal = g0.a, rough = g1.a;
  vec3 N = normalize(g1.xyz);
  vec3 V = normalize(uCamPos - wp);
  vec3 diff = albedo * (1. - metal);
  vec3 F0 = mix(vec3(.04), albedo, metal);
  float ao = uAOOn > 0. && !vm ? texture(uAO, vUv).r : 1.;
  float vd = dot(wp - uCamPos, uCamFwd);
  float nv = max(dot(N, V), 1e-4);

  vec3 col = vec3(0);
  float sh = dot(N, uSunDir) > 0. ? shadow(wp, N, vd) : 0.;
  col += brdf(N, V, uSunDir, diff, F0, rough) * uSunColor * sh * 3.14159265 * .55;

  // Lumière ambiante issue du ciel
  vec3 irr = textureLod(uEnv, N, 5.5).rgb;
  vec3 bounce = mix(uGround, uHorizon, .5) * .35;
  irr = irr * .85 + bounce * (.55 - .45 * N.y) + uSunColor * .018 * (.5 + .5 * dot(N, -uSunDir));
  col += diff * irr * uAmbient * ao;
  vec3 R = reflect(-V, N);
  R = normalize(mix(R, N, rough * rough));
  vec3 pre = textureLod(uEnv, R, rough * 6.).rgb;
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  float so = clamp(pow(nv + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.);
  float horizonFade = smoothstep(-.35, .15, R.y) * .75 + .25;
  col += pre * (F0 * ab.x + ab.y) * uAmbient * so * horizonFade;

  for (int i = 0; i < uNumLights; i++) {
    vec3 L = uLightPos[i].xyz - wp;
    float d2 = dot(L, L), rr = uLightPos[i].w * uLightPos[i].w;
    if (d2 > rr) continue;
    float k = d2 / rr;
    float att = pow(clamp(1. - k * k, 0., 1.), 2.) / (d2 + 1.);
    L *= inversesqrt(d2);
    // Rugosité élargie : les sources ont une taille
    col += brdf(N, V, L, diff, F0, max(rough, .09)) * uLightCol[i] * att * 3.14159265 * mix(.6, 1., ao);
  }
  if (vm) {
    // Léger contre-jour pour détacher l'arme
    col += (uHorizon * .5 + uZenith * .5 + .04) * pow(1. - nv, 3.) * .6 + diff * .045;
  }
  col += g2.rgb;
  o = vec4(min(col, vec3(160.)), 1.);
}`;

  const AO_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uDepth, uG1, uG2;
uniform mat4 uProj, uView;
uniform float uFrame;
uniform int uSamples;
out vec4 o;
${NOISE}
${VIEWPOS}
vec3 viewPos(vec2 uv){ return viewFrom(uv, texture(uDepth, uv).r); }
void main(){
  float d = texture(uDepth, vUv).r;
  if (d >= .99999 || texture(uG2, vUv).a > .75) { o = vec4(1, 1000, 0, 1); return; }
  vec3 P = viewPos(vUv);
  vec3 N = normalize(mat3(uView) * texture(uG1, vUv).xyz);
  float R = .95;
  float screenR = clamp(R * uProj[1][1] / max(-P.z, .1) * .5, .004, .16);
  float ang = ign(gl_FragCoord.xy + uFrame * 2.7) * 6.2831853;
  float occ = 0.;
  float aspect = uProj[1][1] / uProj[0][0];
  for (int i = 0; i < uSamples; i++) {
    float t = (float(i) + .5) / float(uSamples);
    float a = ang + float(i) * 2.39996;
    vec2 off = vec2(cos(a) / aspect, sin(a)) * screenR * sqrt(t);
    vec3 v = viewPos(vUv + off) - P;
    float l2 = dot(v, v);
    occ += max(dot(v, N) * inversesqrt(l2 + 1e-4) - .08, 0.) * clamp(1. - l2 / (R * R * 1.6), 0., 1.);
  }
  float ao = clamp(1. - occ / float(uSamples) * 2.35, 0., 1.);
  o = vec4(pow(ao, 1.35), -P.z, 0, 1);
}`;

  const BLUR_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main(){
  vec2 c = texture(uTex, vUv).rg;
  float sum = c.r, w = 1.;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 s = texture(uTex, vUv + uDir * float(i)).rg;
    float k = exp(-float(i * i) / 12.) * exp(-abs(s.g - c.g) / (.03 * c.g + .08));
    sum += s.r * k; w += k;
  }
  o = vec4(sum / w, c.g, 0, 1);
}`;

  /* ---------- Brouillard volumétrique ---------- */
  const VOL_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uDepth;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos, uCamFwd, uSunDir, uSunColor, uFog;
uniform float uDensity, uScatter, uFrame, uTime;
uniform int uSteps, uNumLights;
uniform vec4 uLightPos[48];
uniform vec3 uLightCol[48];
out vec4 o;
${NOISE}
${SHADOWFN}
void main(){
  float depth = texture(uDepth, vUv).r;
  vec4 w = uInvViewProj * vec4(vUv * 2. - 1., min(depth, .99999) * 2. - 1., 1.);
  vec3 wp = w.xyz / w.w;
  vec3 ray = wp - uCamPos;
  float len = length(ray);
  vec3 rd = ray / len;
  bool sky = depth >= .99999;
  float tmax = min(len, 70.);
  float cosT = dot(rd, uSunDir);
  float g = .62;
  float phase = (1. - g * g) / pow(1. + g * g - 2. * g * cosT, 1.5) * .25;
  float jitter = ign(gl_FragCoord.xy + uFrame * 7.13);
  vec3 sum = vec3(0); float trans = 1.;
  float stepLen = tmax / float(uSteps);
  for (int i = 0; i < uSteps; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = uCamPos + rd * t;
    float h = exp(-max(p.y - 1., 0.) * .11);
    float n = .65 + .7 * vnoise(p.xz * .16 + vec2(uTime * .22, p.y * .2));
    float dens = uDensity * h * n;
    float vd = dot(p - uCamPos, uCamFwd);
    int c = cascadeOf(vd);
    vec4 sp = uShadowMat[c] * vec4(p, 1.);
    vec3 s = sp.xyz * .5 + .5;
    float lit = (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) ? 1. : texture(uShadow, vec4(s.xy, float(c), s.z - .001));
    vec3 inscatter = uFog + uSunColor * lit * phase * uScatter;
    float a = 1. - exp(-dens * stepLen);
    sum += trans * a * inscatter;
    trans *= 1. - a;
  }
  // Au-delà de la distance marchée
  if (sky) { float extra = .12; sum += trans * extra * uFog; trans *= 1. - extra; }
  // Halos des lampes : intégrale analytique le long du rayon
  vec3 glow = vec3(0);
  float lim = min(len, 90.);
  for (int i = 0; i < uNumLights; i++) {
    vec3 q = uLightPos[i].xyz - uCamPos;
    float b = dot(q, rd), c = dot(q, q);
    float s = sqrt(max(c - b * b, .02));
    float r = uLightPos[i].w * .75;
    if (s > r) continue;
    float integ = (atan(lim - b, s) - atan(-b, s)) / s;
    float fade = 1. - s / r;
    glow += uLightCol[i] * integ * fade * fade;
  }
  sum += glow * uDensity * .42 * uScatter;
  o = vec4(sum, trans);
}`;

  /* ---------- Reflets dans l'espace écran (demi-résolution) ---------- */
  const SSR_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uLit, uDepth, uG1, uG2;
uniform mat4 uProj, uView;
uniform float uFrame;
uniform int uSteps;
out vec4 o;
${NOISE}
${VIEWPOS}
void main(){
  o = vec4(0);
  float d = texture(uDepth, vUv).r;
  if (d >= .99999 || texture(uG2, vUv).a > .75) return;
  vec4 g1 = texture(uG1, vUv);
  float rough = g1.a;
  if (rough >= .42) return;
  vec3 P = viewFrom(vUv, d);
  vec3 N = normalize(mat3(uView) * g1.xyz);
  vec3 V = normalize(P);
  float j = ign(gl_FragCoord.xy + uFrame * 3.17);
  vec2 j2 = hash22(gl_FragCoord.xy + uFrame * 1.37) - .5;
  vec3 R = reflect(V, normalize(N + vec3(j2, 0.) * rough * rough * .9));
  if (R.z > .9) return;
  float stepLen = .14 + (-P.z) * .01;
  vec3 p = P + N * (.025 + (-P.z) * .003);
  float t = stepLen * j, prevT = 0.;
  for (int i = 0; i < uSteps; i++) {
    vec3 q = p + R * t;
    if (q.z > -.06) break;
    vec2 uv = project(q);
    if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
    float diff = -q.z - linearZ(texture(uDepth, uv).r);
    if (diff > 0. && diff < max(.4, stepLen * 1.6)) {
      float lo = prevT, hi = t; vec2 huv = uv;
      for (int k = 0; k < 4; k++) {
        float m = (lo + hi) * .5;
        vec3 qm = p + R * m;
        huv = project(qm);
        if (-qm.z > linearZ(texture(uDepth, huv).r)) hi = m; else lo = m;
      }
      if (texture(uG2, huv).a < .75 && texture(uDepth, huv).r < .99999) {
        float edge = smoothstep(0., .09, min(min(huv.x, 1. - huv.x), min(huv.y, 1. - huv.y)));
        float conf = edge * (1. - smoothstep(.22, .42, rough)) * clamp(1. - R.z * 1.1, 0., 1.);
        o = vec4(min(texture(uLit, huv).rgb, vec3(30.)) * conf, conf);
      }
      return;
    }
    prevT = t;
    t += stepLen;
    stepLen *= 1.16;
  }
}`;

  /* ---------- Assemblage des reflets et du brouillard ---------- */
  const COMPOSITE_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uLit, uDepth, uG0, uG1, uG2, uVol, uAO, uSSR;
uniform samplerCube uEnv;
uniform mat4 uProj, uView, uInvView;
uniform float uAmbient, uAOOn;
uniform int uSSROn, uVolOn;
uniform vec2 uVolTexel;
uniform vec3 uFog; uniform float uDensity;
out vec4 o;
${VIEWPOS}
void main(){
  vec3 col = texture(uLit, vUv).rgb;
  float d = texture(uDepth, vUv).r;
  bool vm = texture(uG2, vUv).a > .75;
  if (uSSROn == 1 && d < .99999 && !vm) {
    vec4 g1 = texture(uG1, vUv);
    float rough = g1.a;
    if (rough < .42) {
      vec4 r = texture(uSSR, vUv);
      if (r.a > .01) {
        vec4 g0 = texture(uG0, vUv);
        vec3 V = normalize(viewFrom(vUv, d));
        vec3 N = normalize(mat3(uView) * g1.xyz);
        vec3 F0 = mix(vec3(.04), g0.rgb * g0.rgb, g0.a);
        float nv = max(dot(N, -V), 0.);
        vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
        vec3 Rw = mat3(uInvView) * reflect(V, N);
        float ao = uAOOn > 0. ? texture(uAO, vUv).r : 1.;
        vec3 env = textureLod(uEnv, Rw, rough * 6.).rgb * uAmbient * ao * (smoothstep(-.35, .15, Rw.y) * .75 + .25);
        col = max(col + F * (r.rgb - env * r.a), vec3(0));
      }
    }
  }
  if (uVolOn == 1) {
    if (!vm) {
      vec4 v = vec4(0);
      for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) v += texture(uVol, vUv + (vec2(x, y) - .5) * uVolTexel * 2.2);
      v *= .25;
      col = col * v.a + v.rgb;
    }
  } else if (!vm) {
    float dist = d >= .99999 ? 20. : min(length(viewFrom(vUv, d)), 90.);
    float f = 1. - exp(-uDensity * dist * .8);
    col = mix(col, uFog, f);
  }
  o = vec4(col, 1.);
}`;

  /* ---------- Particules, traçantes, impacts ---------- */
  const PART_VS = `${HEAD}
layout(location=0) in vec4 aPosSize;
layout(location=1) in vec4 aColor;
layout(location=2) in vec4 aAxisType;
uniform mat4 uViewProj;
uniform vec3 uCamPos, uCamRight, uCamUp;
out vec2 vP; out vec4 vColor; flat out int vType; out float vFade;
void main(){
  vec2 c = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID & 2) - 1);
  int type = int(aAxisType.w + .5);
  vec3 pos = aPosSize.xyz;
  float size = aPosSize.w;
  vec3 wp;
  if (type == 2 || type == 6) {
    vec3 axis = aAxisType.xyz;
    vec3 mid = pos + axis * .5;
    vec3 side = normalize(cross(axis, mid - uCamPos) + 1e-5);
    wp = mid + axis * .5 * c.y + side * size * c.x;
  } else if (type == 5 || type == 7) {
    vec3 n = aAxisType.xyz;
    vec3 t = normalize(abs(n.y) > .9 ? cross(n, vec3(1, 0, 0)) : cross(n, vec3(0, 1, 0)));
    vec3 b = cross(n, t);
    wp = pos + n * .012 + (t * c.x + b * c.y) * size;
  } else {
    float a = aAxisType.x;
    vec2 r = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
    wp = pos + (uCamRight * r.x + uCamUp * r.y) * size;
  }
  vP = c; vColor = aColor; vType = type;
  float d = distance(wp, uCamPos);
  vFade = (type == 1) ? smoothstep(.3, 2.2, d) : (type == 7 ? 1. : smoothstep(.05, .5, d));
  gl_Position = uViewProj * vec4(wp, 1.);
}`;
  const PART_FS = `${HEAD}
in vec2 vP; in vec4 vColor; flat in int vType; in float vFade;
uniform float uTime;
out vec4 o;
${NOISE}
void main(){
  float r = length(vP);
  vec3 c = vColor.rgb; float a = vColor.a * vFade;
  if (vType == 0) {
    float k = exp(-r * r * 5.) - .0067;
    o = vec4(c * max(k, 0.) * a, 0.);
  } else if (vType == 1) {
    float n = fbm(vP * 2.2 + vColor.r * 31. + uTime * .15);
    float k = smoothstep(1., .15, r + (n - .5) * .7) * a;
    o = vec4(c * k * (.75 + .5 * n), k);
  } else if (vType == 2) {
    float k = pow(max(0., 1. - abs(vP.x)), 2.) * smoothstep(-1., .6, vP.y) * smoothstep(1., .82, vP.y);
    o = vec4(c * k * a, 0.);
  } else if (vType == 3) {
    float k = smoothstep(.085, 0., abs(r - .88)) * a;
    o = vec4(c * k, 0.);
  } else if (vType == 4) {
    // Éclair en étoile pour la bouche des armes
    float ang = atan(vP.y, vP.x);
    float star = pow(abs(cos(ang * 3.)), 7.) * .7 + .3;
    float k = max(0., 1. - r / star) + exp(-r * r * 14.) * .8;
    o = vec4(c * k * a, 0.);
  } else if (vType == 5) {
    float n = vnoise(vP * 5. + 3.);
    float hole = smoothstep(.34, .2, r + n * .08);
    float soot = smoothstep(1., .25, r + n * .4) * .55;
    float k = clamp(hole + soot, 0., 1.) * a;
    o = vec4(c * smoothstep(.55, .2, r) * a, k * .88);
  } else if (vType == 7) {
    float ang = atan(vP.y, vP.x) / 6.2831853 + .5;
    float spin = ang + uTime * .04, back = ang - uTime * .07;
    float k = smoothstep(.022, .004, abs(r - .96)) + smoothstep(.016, .003, abs(r - .74)) + smoothstep(.012, .002, abs(r - .42));
    if (r > .76 && r < .94) {
      vec2 cell = vec2(fract(spin) * 22., (r - .76) / .18);
      vec2 g = floor(vec2(fract(cell.x) * 4., cell.y * 5.));
      float on = step(.48, hash12(g + floor(cell.x) * 7.3));
      k += on * step(.14, fract(cell.x)) * step(fract(cell.x), .86) * step(.08, cell.y) * step(cell.y, .92) * .8;
    }
    // Deux triangles entrelacés
    for (int i = 0; i < 6; i++) {
      float a0 = float(i) * 1.0471976 + back * 0. + uTime * .25;
      vec2 nn = vec2(cos(a0), sin(a0));
      float d = abs(dot(vP, nn) - .37);
      k += smoothstep(.012, .002, d) * step(r, .74) * .7;
    }
    k += exp(-r * r * 3.) * .12;
    o = vec4(c * k * a * smoothstep(1., .98, r), 0.);
  } else {
    // Faisceau persistant (rail) : cœur blanc et halo coloré
    float x = abs(vP.x);
    float k = exp(-x * x * 40.) * 1.5 + exp(-x * x * 5.) * .35;
    float wave = .75 + .25 * sin(vP.y * 60. - uTime * 40.);
    o = vec4((c + vec3(exp(-x * x * 70.)) * 2.) * k * wave * a, 0.);
  }
}`;

  const FIELD_VS = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec4 uCenter; // xyz, rayon
uniform float uHeight;
out vec3 vWorld; out float vH;
void main(){
  vec3 p = vec3(uCenter.x + aPos.x * uCenter.w, uCenter.y + aPos.y * uHeight, uCenter.z + aPos.z * uCenter.w);
  vWorld = p; vH = aPos.y;
  gl_Position = uViewProj * vec4(p, 1.);
}`;
  const FIELD_FS = `${HEAD}
in vec3 vWorld; in float vH;
uniform vec4 uCenter; uniform vec3 uColor; uniform float uAlpha, uTime, uStyle;
out vec4 o;
void main(){
  float ang = atan(vWorld.z - uCenter.z, vWorld.x - uCenter.x) * uCenter.w;
  float base = pow(1. - vH, 2.4);
  float stripes = smoothstep(.7, 1., sin(vWorld.y * 9. - uTime * 3.5)) * .5;
  float k = base * (.55 + stripes) + smoothstep(.03, 0., vH) * 1.6;
  if (uStyle > .5) {
    vec2 g = vec2(ang * 1.4, vWorld.y * 1.4);
    vec2 q = vec2(g.x + mod(floor(g.y), 2.) * .5, g.y);
    vec2 f = abs(fract(q) - .5);
    float cell = smoothstep(.4, .5, max(f.x, f.y));
    float pulse = .5 + .5 * sin(ang * .35 + vWorld.y * .8 - uTime * 2.);
    k = (.14 + cell * .55 * pulse + stripes * .22) * smoothstep(1., .45, vH) + smoothstep(.02, 0., vH) * 2.;
  }
  o = vec4(uColor * k * uAlpha, 0.);
}`;

  /* ---------- Anticrénelage temporel ---------- */
  const TAA_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uCur, uHist, uDepth, uG2;
uniform mat4 uInvViewProj, uPrevViewProj;
uniform vec2 uTexel;
uniform float uReset;
out vec4 o;
vec3 tm(vec3 c){ return c / (1. + max(c.r, max(c.g, c.b))); }
vec3 itm(vec3 c){ return c / max(1e-4, 1. - max(c.r, max(c.g, c.b))); }
vec3 ycc(vec3 c){ return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 rgb(vec3 c){ return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 history(vec2 uv){
  vec2 size = 1. / uTexel;
  vec2 p = uv * size, tc = floor(p - .5) + .5, f = p - tc;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2, t0 = (tc - 1.) * uTexel, t3 = (tc + 2.) * uTexel, t12 = (tc + w2 / w12) * uTexel;
  vec3 s = texture(uHist, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y) + texture(uHist, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)
    + texture(uHist, t12).rgb * (w12.x * w12.y) + texture(uHist, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y) + texture(uHist, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
  float wsum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(s / wsum, vec3(0));
}
void main(){
  vec3 cur = ycc(tm(texture(uCur, vUv).rgb));
  vec3 m1 = cur, m2 = cur * cur, mn = cur, mx = cur;
  float closest = 1.; vec2 cuv = vUv;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 uv = vUv + vec2(x, y) * uTexel;
    float d = texture(uDepth, uv).r;
    if (d < closest) { closest = d; cuv = uv; }
    if (x == 0 && y == 0) continue;
    vec3 c = ycc(tm(texture(uCur, uv).rgb));
    m1 += c; m2 += c * c; mn = min(mn, c); mx = max(mx, c);
  }
  float flag = texture(uG2, cuv).a;
  vec2 prev = vUv;
  if (flag < .75) {
    vec4 w = uInvViewProj * vec4(cuv * 2. - 1., closest * 2. - 1., 1.);
    vec4 pc = uPrevViewProj * vec4(w.xyz / w.w, 1.);
    prev = vUv + (pc.xy / pc.w * .5 + .5) - cuv;
  }
  vec3 mean = m1 / 9., dev = sqrt(max(m2 / 9. - mean * mean, 0.));
  vec3 lo = max(mn, mean - dev * 1.25), hi = min(mx, mean + dev * 1.25);
  vec3 h = ycc(tm(history(prev)));
  vec3 center = (lo + hi) * .5, ext = (hi - lo) * .5 + 1e-4;
  vec3 v = h - center;
  vec3 u = abs(v / ext);
  float m = max(u.x, max(u.y, u.z));
  if (m > 1.) h = center + v / m;
  float blend = .09;
  float vel = length((prev - vUv) / uTexel);
  blend = mix(blend, .2, clamp(vel / 24., 0., 1.));
  if (flag > .75) blend = .3; else if (flag > .25) blend = .24;
  if (uReset > .5 || prev.x < 0. || prev.x > 1. || prev.y < 0. || prev.y > 1.) blend = 1.;
  o = vec4(itm(clamp(rgb(mix(h, cur, blend)), 0., .995)), 1.);
}`;

  const DOWN_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
out vec4 o;
vec3 s(float x, float y){ return texture(uTex, vUv + vec2(x, y) * uTexel).rgb; }
float k(vec3 c){ return 1. / (1. + max(c.r, max(c.g, c.b)) * .25); }
void main(){
  vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.);
  vec3 j = s(-1., 1.), l = s(1., 1.), m = s(-1., -1.), n = s(1., -1.);
  vec3 r;
  if (uFirst > .5) {
    vec3 g0 = (j + l + m + n) * .25, g1 = (a + b + d + e) * .25, g2 = (b + c + e + f) * .25, g3 = (d + e + g + h) * .25, g4 = (e + f + h + i) * .25;
    float w0 = k(g0) * .5, w1 = k(g1) * .125, w2 = k(g2) * .125, w3 = k(g3) * .125, w4 = k(g4) * .125;
    r = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
  } else {
    r = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + l + m + n) * .125;
  }
  o = vec4(max(r, vec3(0)), 1.);
}`;

  const UP_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uWeight;
out vec4 o;
void main(){
  vec3 r = vec3(0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) r += texture(uTex, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
  o = vec4(r / 16. * uWeight, 1.);
}`;

  const FINAL_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uColor, uBloom;
uniform vec2 uTexel, uRes;
uniform float uExposure, uBloomStrength, uTime, uDamage, uFlash, uAberr, uSpeed, uDeath, uSharp, uSat, uScope, uLow;
uniform vec3 uLift, uGain, uFlashColor;
out vec4 o;
${NOISE}
const mat3 ACES_IN = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
const mat3 ACES_OUT = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
vec3 aces(vec3 c){ c = ACES_IN * c; vec3 a = c * (c + .0245786) - .000090537; vec3 b = c * (.983729 * c + .4329510) + .238081; return clamp(ACES_OUT * (a / b), 0., 1.); }
void main(){
  vec2 c = vUv - .5;
  float r2 = dot(c, c);
  vec2 uv = vUv;
  float ab = (.0007 + uAberr * .012) * r2 * 2.;
  vec3 col;
  col.r = texture(uColor, uv - c * ab).r;
  col.g = texture(uColor, uv).g;
  col.b = texture(uColor, uv + c * ab).b;
  // Netteté adaptative
  vec3 n = texture(uColor, uv + vec2(0, uTexel.y)).rgb, s = texture(uColor, uv - vec2(0, uTexel.y)).rgb;
  vec3 e = texture(uColor, uv + vec2(uTexel.x, 0)).rgb, w = texture(uColor, uv - vec2(uTexel.x, 0)).rgb;
  vec3 mid = texture(uColor, uv).rgb;
  vec3 mn = min(mid, min(min(n, s), min(e, w))), mx = max(mid, max(max(n, s), max(e, w)));
  vec3 detail = mid - (n + s + e + w) * .25;
  col = clamp(col + detail * uSharp, mn * .75, mx * 1.2 + .001);
  if (uSpeed > .01) {
    vec3 acc = col; float wsum = 1.;
    for (int i = 1; i <= 6; i++) { float k = float(i) / 6.; acc += texture(uColor, uv - c * k * uSpeed * .07 * smoothstep(.02, .3, r2)).rgb; wsum += 1.; }
    col = acc / wsum;
  }
  vec3 bloom = texture(uBloom, uv).rgb;
  col = mix(col, bloom, uBloomStrength);
  col *= uExposure;
  col = aces(col);
  float lum = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(lum), col, uSat * (1. - uDeath * .88) * (1. - uLow * .45));
  col = col * uGain + uLift * (1. - col);
  col *= 1. - smoothstep(.18, .78, r2) * (.42 + uScope * .3);
  float edge = smoothstep(.07, .5, r2 * (.9 + .2 * vnoise(vUv * 9. + uTime)));
  col = mix(col, vec3(.65, .0, .02), clamp(uDamage + uLow * (.35 + .2 * sin(uTime * 5.)), 0., 1.) * edge);
  col += uFlashColor * uFlash * (.2 + r2);
  col = pow(max(col, 0.), vec3(1. / 2.2));
  col += (hash12(vUv * uRes + fract(uTime) * 311.) - .5) / 140.;
  o = vec4(col, 1.);
}`;

  E.GLSL = { HEAD, NOISE, FULL_VS, STATIC_VS, STATIC_FS, INST_VS, INST_FS, SHADOW_VS, SHADOW_INST_VS, EMPTY_FS, ENV_FS, LIGHT_FS, AO_FS, BLUR_FS, VOL_FS, SSR_FS, COMPOSITE_FS, PART_VS, PART_FS, FIELD_VS, FIELD_FS, TAA_FS, DOWN_FS, UP_FS, FINAL_FS };
})(window);

/* Peaux animées : position, normale, uv, teinte, (matière, émission, rugosité) */
(function (root) {
  'use strict';
  const G = root.E.GLSL;
  G.SKIN_VS = G.HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 aTint;
layout(location=4) in vec3 aMat;
uniform mat4 uViewProj;
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out vec3 vTint; flat out vec3 vMat;
void main(){ vWorld = aPos; vNormal = aNormal; vUv = aUv; vTint = aTint; vMat = aMat; gl_Position = uViewProj * vec4(aPos, 1.); }`;
  G.SKIN_FS = G.HEAD + `
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec3 vTint; flat in vec3 vMat;
uniform sampler2DArray uTexA, uTexB;
uniform float uFlag;
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
layout(location=2) out vec4 o2;
void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  float layer = floor(vMat.x + .5), emit = vMat.y, rough = vMat.z, metal = 0.;
  vec3 albedo = vTint;
  if (layer >= 0.) {
    vec4 a = texture(uTexA, vec3(vUv, layer));
    vec4 b = texture(uTexB, vec3(vUv, layer));
    vec3 lin = a.rgb * a.rgb;
    vec3 avg = textureLod(uTexA, vec3(.5, .5, layer), 16.).rgb; avg *= avg;
    float k = dot(lin, vec3(1.)) / max(dot(avg, vec3(1.)), .001);
    albedo = vTint * clamp(k, .35, 1.9) * mix(1., a.a, .7);
    // Repère tangent déduit des dérivées
    vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
    vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
    vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
    vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
    float m2 = max(dot(T, T), dot(B, B));
    if (m2 > 0.) {
      vec2 nn = b.xy * 2. - 1.;
      N = normalize(mat3(T * inversesqrt(m2), B * inversesqrt(m2), N) * vec3(nn, sqrt(max(0., 1. - dot(nn, nn)))));
    }
    rough = clamp(rough + (b.z - .55) * .5, .05, 1.);
    metal = b.w;
  } else if (layer < -1.5) { metal = 1.; }
  vec3 e = vTint * emit;
  if (emit > 0.) albedo *= .2;
  o0 = vec4(sqrt(clamp(albedo, 0., 1.)), metal);
  o1 = vec4(N, rough);
  o2 = vec4(e, uFlag);
}`;
})(window);

/* Feuillage : cartes découpées au pixel (aiguilles, brins, fougères), balancées par le vent */
(function (root) {
  'use strict';
  const G = root.E.GLSL;
  G.LEAF_VS = G.HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aTint;
layout(location=3) in vec2 aUv;
layout(location=4) in float aKind;
uniform mat4 uViewProj;
uniform float uTime;
out vec3 vWorld; out vec3 vNormal; out vec3 vTint; out vec2 vUv; flat out int vKind;
void main(){
  int kind = int(aKind + .5);
  vec3 p = aPos;
  float bend = kind == 1 ? aUv.y * aUv.y * .11 : aUv.x * aUv.x * .075;
  float gust = sin(uTime * 1.25 + p.x * .33 + p.z * .21) + .45 * sin(uTime * 3.3 + p.x * 1.7 + p.z * 1.3);
  p.x += gust * bend;
  p.z += gust * bend * .6;
  p.y += sin(uTime * 2.1 + p.x + p.z) * bend * .25;
  vWorld = p; vNormal = aNormal; vTint = aTint; vUv = aUv; vKind = kind;
  gl_Position = uViewProj * vec4(p, 1.);
}`;

  // Découpe commune à l'image et aux ombres
  const CUT = `
float hash11(float x){ return fract(sin(x * 91.3458) * 47453.5453); }
// Rameau : une tige et des aiguilles inclinées vers la pointe
float cut(int kind, vec2 uv, out float id){
  id = 0.;
  if (kind == 1) return 1.;
  float u = uv.x, v = abs(uv.y);
  bool fern = kind == 2;
  float slant = fern ? .22 : .34;
  float t = u - v * slant;
  float cell = t * (fern ? 9. : 21.) + (uv.y > 0. ? .5 : 0.);
  id = floor(cell) + (uv.y > 0. ? 61. : 0.);
  float len = sin(clamp(t, 0., 1.) * 2.75 + .35) * (.68 + .32 * hash11(id));
  float aa = fwidth(cell);
  float f = abs(fract(cell) - .5) * 2.;
  float thick = fern ? .86 * (1. - pow(v / max(len, .01), 3.) * .8) : .6;
  // Au loin les aiguilles s'épaississent pour ne pas scintiller
  thick = mix(thick, .95, smoothstep(.45, 1.4, aa));
  float needle = step(f, thick) * step(v, len) * step(0., t);
  float stem = step(v, .055 * (1. - u) + .014) * step(u, .97);
  return max(needle, stem);
}
`;

  G.LEAF_FS = G.HEAD + `
in vec3 vWorld; in vec3 vNormal; in vec3 vTint; in vec2 vUv; flat in int vKind;
uniform vec3 uCamPos, uSunDir, uSunColor;
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
layout(location=2) out vec4 o2;
` + CUT + `
void main(){
  float id;
  if (cut(vKind, vUv, id) < .5) discard;
  vec3 N = normalize(vNormal);
  vec3 albedo = vTint;
  float rough = .72;
  if (vKind == 1) {
    // Brin : pied sombre et humide, pointe claire et sèche
    albedo *= mix(.28, 1.35, vUv.y) * (1. - .25 * smoothstep(.7, 0., abs(vUv.x)));
    N = normalize(N + vec3(vUv.x * .45, 0, vUv.x * .2));
  } else {
    float v = abs(vUv.y);
    float r = hash11(id);
    albedo *= (.55 + .75 * v) * (.75 + .5 * r) * mix(.8, 1.15, vUv.x);
    if (v < .06) albedo = vec3(.09, .055, .03);
    N = normalize(N + vec3(r - .5, 0, hash11(id + 7.) - .5) * .7);
    if (vKind == 3) {
      float snow = smoothstep(.62, .3, v + (hash11(floor(vUv.x * 13.)) - .5) * .35);
      albedo = mix(albedo, vec3(.78, .82, .9), snow);
      rough = mix(rough, .6, snow);
    }
  }
  // La lumière traverse les feuilles à contre-jour
  vec3 view = normalize(vWorld - uCamPos);
  vec3 through = albedo * uSunColor * (.015 + .09 * pow(max(dot(view, uSunDir), 0.), 3.));
  o0 = vec4(sqrt(clamp(albedo, 0., 1.)), 0.);
  o1 = vec4(N, rough);
  o2 = vec4(through, 0.);
}`;

  G.LEAF_SHADOW_FS = G.HEAD + `
in vec2 vUv; flat in int vKind;
` + CUT + `
void main(){ float id; if (cut(vKind, vUv, id) < .5) discard; }`;
})(window);

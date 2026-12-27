// The Blender city in the browser (Three.js r147, WebGL 2). Reads city3d.json from bangkok-blender/build/export_web.py and
// builds walls, roofs, viaducts, trees and traffic with the same rules as build_city.py.
// With E.terrain (phuket-blender/build/export_web.py) everything stands on real hills, the sea is drawn from the satellite picture and forests grow near the camera.
// const c = await City3D.create({data, renderer, scene, ground, far, lite, progress}); then c.tint(), c.pick(), c.look(), c.update()
(() => {
'use strict';
const T = window.THREE, TILE = 1650, PAD = 160, TW = 1024;
const PART = {wall: 0, roof: 1, slope: 2, tile: 3, gold: 4, wat: 5, conc: 6, kit: 7, steel: 8, prang: 9, lamp: 10, train: 11, white: 12, green: 13};
const wait = () => new Promise(r => setTimeout(r, 0));
const rngOf = s => { s = (s * 2654435761) >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// ---------- light, shadow, air: shared by every material ----------
const LIT = `
precision highp float; precision highp int; precision highp sampler2D;
uniform vec3 cameraPosition, uSun, uSunC, uSky, uGnd, uFog, uZen; uniform float uNight; uniform vec2 uFogR;
uniform sampler2D uShadow; uniform mat4 uShadowM; uniform vec4 uShadowP;    // on, texel, normal offset, depth bias
vec3 lin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }
float hash(vec3 p) { p = fract(p * vec3(.1031, .1130, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(vec3(i, 1.)), hash(vec3(i + vec2(1, 0), 1.)), f.x), mix(hash(vec3(i + vec2(0, 1), 1.)), hash(vec3(i + vec2(1, 1), 1.)), f.x), f.y); }
float shade(vec3 p, vec3 n) {
  if (uShadowP.x < .5) return 1.;
  vec4 c = uShadowM * vec4(p + n * uShadowP.z, 1.); vec3 s = c.xyz * .5 + .5; float e = max(abs(c.x), abs(c.y)); if (e > 1. || s.z > 1.) return 1.;
  float r = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) r += step(s.z - uShadowP.w, texture(uShadow, s.xy + vec2(i, j) * uShadowP.y).r);
  return mix(r / 9., 1., smoothstep(.86, 1., e)); }
vec3 lit(vec3 a, vec3 n, vec3 p, float ao) { float d = max(dot(n, uSun), 0.); return a * (uSunC * d * (d > 0. ? shade(p, n) : 0.) + mix(uGnd, uSky, n.y * .5 + .5) * ao); }
vec3 skyAt(vec3 r) { return mix(uFog, uZen, smoothstep(0., .65, max(r.y, 0.))); }
vec4 done(vec3 c, vec3 p) { float d = distance(p, cameraPosition); c = mix(c, uFog, smoothstep(uFogR.x, uFogR.y, d) * .96); c = mix(c, 1. - exp(-c), .35); return vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.); }
`;
const VB = `
in vec4 aP; in vec2 aI; uniform highp sampler2D uA, uB, uC, uD; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
flat out vec4 vA, vB, vD; flat out vec2 vH; flat out int vPart; out vec3 vP; out vec2 vU;
void main() {
  int hi = int(aI.y + .5), id = int(aI.x + .5) + (hi & 15) * 65536; vPart = hi >> 4; ivec2 t = ivec2(id % ${TW}, id / ${TW});
  vA = texelFetch(uA, t, 0); vB = texelFetch(uB, t, 0); vD = texelFetch(uD, t, 0); vec4 c = floor(texelFetch(uC, t, 0) * 255. + .5); vH = vec2(c.x + c.y * 256., c.z + c.w * 256.) * .1;
  vec3 p = (modelMatrix * vec4(aP.x / 32., aP.y / 100., aP.z / 32., 1.)).xyz; vP = p; vU = vPart == 3 ? vec2(floor(aP.w / 256.), mod(aP.w, 256.)) / 255. : vec2(aP.w / 8., p.y - vH.y);
  gl_Position = vD.a > .995 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
// per wall kind: floor height, bay width, side share, sill share | lintel share, lit share at night, glass front, -
const FB = LIT + `
flat in vec4 vA, vB, vD; flat in vec2 vH; flat in int vPart; in vec3 vP; in vec2 vU; out vec4 o;
const vec4 M1[8] = vec4[8](vec4(3.4, 3., .16, .28), vec4(3.2, 3.3, .13, .26), vec4(3.9, 1.7, .04, .10), vec4(5.5, 6.5, .03, .06), vec4(3.3, 3.8, .12, .22), vec4(6., 3.6, .32, .2), vec4(3.7, 4.2, .10, .30), vec4(4., 1.9, .03, .08));
const vec4 M2[8] = vec4[8](vec4(.14, .20, 0., 0.), vec4(.10, .34, 0., 0.), vec4(.03, .38, 1., 0.), vec4(.03, .62, .6, 0.), vec4(.10, .52, 0., 0.), vec4(.2, 0., 0., 0.), vec4(.12, .30, 0., 0.), vec4(.03, .44, 1., 0.));
float box(float x, float a, float b, float w) { w = max(w, .001); return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), V = normalize(cameraPosition - vP); if (dot(n, V) < 0.) n = -n;
  vec3 wall = lin(vA.rgb), roof = lin(vB.rgb), c, em = vec3(0.); float rn = vB.a, ao = mix(.62, 1., smoothstep(0., 26., HEIGHT)), gls = 0.;
  if (vPart == 0) {
    int m = int(vA.a * 255. + .5); vec4 A = M1[m], B = M2[m]; float r2 = fract(rn * 7.31), r3 = fract(rn * 53.7), gl = B.z;
    float side = gl > .5 ? A.z : max(.02, A.z + .17 * (r3 - .55)), low = gl > .5 ? A.w : A.w + .2 * (r2 - .5), hi = 1. - B.x;
    vec2 g = vec2(vU.x / (A.y * (.8 + .45 * r2)), vU.y / A.x), q = floor(g), f = fract(g), w = fwidth(g); float far = clamp(max(w.x, w.y) * 1.5 - .4, 0., 1.);
    float win = box(f.x, side, 1. - side, w.x * .7) * box(f.y, low, hi, w.y * .7); win = mix(win, (1. - 2. * side) * (hi - low), far) * step(vU.y, vH.x - vH.y - 1.2) * (m == 0 ? step(A.x, vU.y) : 1.);
    float h1 = hash(vec3(q, rn * 997.)), h2 = hash(vec3(q.yx, rn * 331.)); h1 = mix(h1, .5, far);
    vec3 wc = wall * (.86 + .14 * vnoise(vec2(vU.x * .35, vU.y * .06) + rn * 90.)); wc *= mix(1., .8, smoothstep(.90, .99, f.y) * (1. - far) * (1. - gl));
    if (m == 1) { float b = step(mod(q.x + floor(r2 * 3.), 3.), .5) * (1. - far); wc = mix(wc, vec3(.09), b * step(.30, f.y)); wc = mix(wc, vec3(.6), b * step(f.y, .1)); win *= 1. - b * .6; }
    vec3 dark = mix(vec3(.028, .036, .043), vec3(.07, .085, .095), h1); vec3 nn = normalize(n + (vec3(h1, h2, hash(vec3(q, 7. + rn))) - .5) * .05 * gl * (1. - far)), R = reflect(-V, nn);
    float fr = .05 + .95 * pow(1. - max(dot(nn, V), 0.), 5.); vec3 mir = skyAt(R) * (R.y < 0. ? .45 : 1.);
    c = lit(wc, n, vP, ao); vec3 pane = gl > .5 ? wall * mir * 1.15 * mix(.75, 1.1, h1) + mir * fr * .6 : lit(dark, n, vP, ao) + mir * (fr * .5 + .035); if (gl > .5) pane += uSunC * pow(max(dot(R, uSun), 0.), 300.) * shade(vP, n) * 1.5; c = mix(c, pane, win);
    if (m == 0) { float s = box(vU.y, 2.9, 4.1, fwidth(vU.y)) * step(.35, h1); vec3 k = h2 < .2 ? vec3(.62, .05, .04) : h2 < .4 ? vec3(.75, .45, .05) : h2 < .55 ? vec3(.04, .2, .5) : h2 < .75 ? vec3(.7) : h2 < .88 ? vec3(.05, .33, .14) : vec3(.7, .2, .05);
      c = mix(c, lit(mix(k, vec3(.35), far), n, vP, ao), s * .85); c = mix(c, lit(vec3(.06), n, vP, ao), step(vU.y, 2.9) * step(.1, f.x)); em += (k * s * .5 + vec3(1., .62, .3) * step(vU.y, 2.9) * step(.45, h1) * .35) * uNight; }
    /*FOOT*/
    float on = mix(step(h1, B.y * (.45 + r2) * .8), B.y * .55, far); em += mix(vec3(1., .50, .17), vec3(.62, .8, 1.), step(.8, h2)) * win * on * (.35 + h2 * .8) * uNight * .85;
  } else if (vPart == 1 || vPart == 2) { float k = vnoise(vP.xz * .12), k2 = vnoise(vP.xz * 1.1); c = lit(roof * (.80 + .22 * k + .14 * k2), n, vP, 1.); }
  else if (vPart == 3) { float b = max(max(step(vU.x, .07), step(.93, vU.x)), max(step(vU.y, .16), step(.93, vU.y))); vec3 t = rn < .45 ? vec3(.66, .16, .02) : rn < .65 ? vec3(.55, .09, .015) : rn < .85 ? vec3(.74, .28, .03) : vec3(.06, .10, .30), e = rn < .5 ? vec3(.02, .19, .06) : rn < .7 ? vec3(.5, .27, .02) : rn < .85 ? vec3(.02, .16, .07) : vec3(.6, .2, .02);
    c = lit(mix(t, e, b), n, vP, 1.); c += uSunC * pow(max(dot(reflect(-V, n), uSun), 0.), 40.) * .12; em += c * uNight * 1.2 + mix(t, e, b) * uNight * .10; }
  else if (vPart == 5) { float b = fract(vU.x / 3.6); vec3 k = mix(vec3(.78, .76, .70), vec3(.70, .42, .08), step(.26, b) * step(b, .74) * step(.9, vU.y) * step(vU.y, 4.7)); k = mix(k, vec3(.09, .02, .02), step(.33, b) * step(b, .67) * step(1.3, vU.y) * step(vU.y, 4.2)); c = lit(k, n, vP, ao); em += k * vec3(1., .7, .38) * uNight * .22; }
  else if (vPart == 4 || vPart == 10) { vec3 R = reflect(-V, n), g = vPart == 4 ? vec3(.95, .60, .17) : vec3(.4, .02, .02); c = lit(g * .75, n, vP, 1.) + g * skyAt(R) * .25 + g * uSunC * pow(max(dot(R, uSun), 0.), 18.) * .5; em += (vPart == 4 ? g * .45 : vec3(1., .04, .02) * 3.) * uNight; }
  else if (vPart == 9) { float s = fract(vP.y / 1.7), k = vnoise(vP.xy * .9 + vP.z); vec3 g = mix(vec3(.70, .66, .58), vec3(.36, .34, .29), step(s, .22) * .7); g = mix(g, vec3(.32, .42, .36), step(.62, k) * .5); c = lit(g, n, vP, ao); em += g * vec3(1., .66, .3) * uNight * .5; }
  else { vec3 k = vPart == 6 ? vec3(.42, .41, .385) : vPart == 7 ? mix(vec3(.46), roof, .4) : vPart == 8 ? vec3(.36, .37, .38) : vPart == 11 ? vec3(.05, .055, .06) : vPart == 13 ? vec3(.10, .17, .05) : vec3(.78); c = lit(k * (.86 + .2 * vnoise(vP.xz * .3)), n, vP, ao); if (vPart == 6) em += vec3(1., .6, .3) * uNight * .02; if (vPart == 11) em += vec3(1., .9, .7) * uNight * .8; }
  c += em; if (vD.a > .003) { vec3 k = lin(vD.rgb); float a = vD.a, l = .55 + .75 * clamp(dot(c, vec3(.333)) * 1.3, 0., 1.); c = mix(c, k * l * mix(1., .62, uNight), a); }
  o = done(c, vP);
}`;
const FLATV = `in vec3 position; in vec4 aQ; uniform vec3 cameraPosition; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vP; out vec4 vQ; void main() { vP = (modelMatrix * vec4(position, 1.)).xyz; vQ = aQ; /*LIFT*/ gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const GROUND = `uniform sampler2D uG, uF; uniform vec4 uBox; uniform float uM; uniform vec3 uBase;
vec3 land(vec2 p, float bias) { vec2 a = (p - uBox.xy) / (uBox.zw - uBox.xy), b = (p - uBox.xy + uM) / (uBox.zw - uBox.xy + 2. * uM); vec2 e = min(b, 1. - b); vec3 f = mix(uBase, lin(texture(uF, b, bias).rgb), smoothstep(0., .08, min(e.x, e.y))); vec2 i = min(a, 1. - a); return mix(f, lin(texture(uG, a, bias).rgb), smoothstep(0., .02, min(i.x, i.y))); }`;

// ---- terrain version: three sharp ground pictures (10 m a pixel) and a coarse one around them, each with a picture of "metres out into the water"
const GROUNDT = `uniform sampler2D uG0, uG1, uG2, uF, uW0, uW1, uW2, uWF; uniform vec4 uB0, uB1, uB2, uBF, uBX; uniform vec3 uDeep;
vec4 sheet(sampler2D s, vec2 p, vec4 b, vec2 dx, vec2 dy) { vec2 k = 1. / (b.zw - b.xy); return textureGrad(s, (p - b.xy) * k, dx * k, dy * k); }
vec4 earth(vec2 p, float bias) {
  vec2 dx = dFdx(p), dy = dFdy(p), gx = dx * exp2(bias), gz = dy * exp2(bias), i = min(p - uBX.xy, uBX.zw - p), j = min(p - uBF.xy, uBF.zw - p); float e = smoothstep(0., 700., min(i.x, i.y)), w = 0.; vec3 c = vec3(0.);
  if (e < 1.) { float q = min(j.x, j.y), a = (sheet(uWF, p, uBF, dx, dy).r * 255. - 128.) * 1.5748, k = smoothstep(0., mix(3000., 13000., step(0., a)), q); c = mix(uDeep, lin(sheet(uF, p, uBF, gx, gz).rgb), k); w = q > 0. ? a : 200.; }
  if (e > 0.) { vec3 c1; float w1; if (p.y < uB0.w) { c1 = sheet(uG0, p, uB0, gx, gz).rgb; w1 = sheet(uW0, p, uB0, dx, dy).r; } else if (p.y < uB1.w) { c1 = sheet(uG1, p, uB1, gx, gz).rgb; w1 = sheet(uW1, p, uB1, dx, dy).r; } else { c1 = sheet(uG2, p, uB2, gx, gz).rgb; w1 = sheet(uW2, p, uB2, dx, dy).r; }
    c = mix(c, lin(c1), e); w = mix(w, (w1 * 255. - 128.) * .31496, e); }
  return vec4(c, w); }`;
const EARTHF = LIT + GROUNDT + `in vec3 vP, vN; out vec4 o;
void main() {
  vec3 V = normalize(cameraPosition - vP), n = normalize(vN), land = vec3(0.), sea = vec3(0.); vec2 q = vP.xz; float d = distance(vP, cameraPosition), z = smoothstep(900., 4200., d);
  vec4 g = earth(q, mix(1.7, -.4, z)); float f = max(1.1, fwidth(g.a) * .6), wet = smoothstep(-f, f, g.a);
  if (wet < 1.) { vec3 c = g.rgb; float leaf = clamp((c.g - max(c.r, c.b) * 1.18) * 60., 0., 1.), k = vnoise(q * .35), k2 = vnoise(q * 2.3), k3 = vnoise(q * .045), k4 = vnoise(q * .105), near = leaf * (1. - smoothstep(6000., 16000., d));
    vec3 soil = mix(mix(vec3(.235, .22, .19), vec3(.33, .31, .27), k3), vec3(.085, .12, .045), smoothstep(.005, .04, c.g - max(c.r, c.b)));
    c = mix(mix(c, soil, .38) * (.80 + .34 * k * (.7 + .5 * k2)), c, z);                                   // one satellite pixel is 10 m: close up keep its tone, not its blur
    vec2 e = vec2(vnoise(q * .105 + vec2(.35, 0.)) - k4, vnoise(q * .105 + vec2(0., .35)) - k4) * near * 1.6; n = normalize(n - vec3(e.x, 0., e.y)); c *= mix(1., .60 + .66 * k4, near);      // tree crowns
    land = lit(c, n, vP, .94) + vec3(1., .55, .25) * uNight * mix(.014, .012 + .06 * k3 * vnoise(q * .012), z) * (1. - leaf); }
  if (wet > 0.) { float r = 1. - smoothstep(900., 7000., d); vec2 t = vec2(vnoise(q * .09) - vnoise(q * .09 + vec2(.6, 0.)), vnoise(q * .09) - vnoise(q * .09 + vec2(0., .6))) * .26 + vec2(vnoise(q * .5) - vnoise(q * .5 + vec2(.5, 0.)), vnoise(q * .5) - vnoise(q * .5 + vec2(0., .5))) * .20;
    vec3 m = normalize(vec3(t.x * r, 1., t.y * r)), R = reflect(-V, m), up = vec3(0., 1., 0.); R.y = abs(R.y); float fr = .03 + .97 * pow(1. - max(dot(m, V), 0.), 5.), sh = shade(vP, up);
    float foam = smoothstep(13., 2., g.a) * step(vP.y, 1.5) * smoothstep(.45, .8, vnoise(q * .07) * .6 + vnoise(q * .4) * .45) * (1. - z * .6);
    sea = lit(mix(g.rgb * 1.3, vec3(.62, .64, .62), foam * .7), up, vP, 1.) * (1. - fr * .8) + skyAt(R) * fr * .8 + uSunC * pow(max(dot(R, uSun), 0.), 180.) * .5 * sh; }
  o = done(mix(land, sea, wet), vP);
}`;
const HILLV = (W, st) => `in vec3 aH; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vP, vN; void main() { int i = gl_VertexID; vP = (modelMatrix * vec4(float(i % ${W}) * ${st}., aH.x, -float(i / ${W}) * ${st}., 1.)).xyz; vN = vec3(aH.y, sqrt(max(0., 1. - aH.y * aH.y - aH.z * aH.z)), aH.z); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;

async function create({data: E, renderer, scene, ground, far, lite = false, progress = () => {}}) {
  const K = 1 / E.q, N = E.bn.length, MISC = N, ids = N + 8, TH = Math.ceil(ids / TW), rows = TW * TH;
  if (!renderer.capabilities.isWebGL2) throw new Error('这个浏览器不支持 WebGL 2');
  // ---- rings in metres (x east, z south) and lookup tables
  const off = new Uint32Array(N + 1); for (let i = 0; i < N; i++) off[i + 1] = off[i] + E.bn[i];
  const px = new Float32Array(off[N]), pz = new Float32Array(off[N]), cx = new Float32Array(N), cz = new Float32Array(N);
  for (let i = 0, k = 0, lx = 0, ly = 0; i < N; i++) { let x = lx, y = ly, sx = 0, sz = 0; for (let j = off[i]; j < off[i + 1]; j++) { x += E.bp[k++]; y += E.bp[k++]; if (E.chain && j === off[i]) { lx = x; ly = y; } px[j] = x * K; pz[j] = -y * K; sx += px[j]; sz += pz[j]; } cx[i] = sx / E.bn[i]; cz[i] = sz / E.bn[i]; }
  E.bp = null;
  // ---- the ground: a height grid around the model and a coarse one for the land behind it
  const Te = E.terrain || null, foot = new Map(); if (Te) for (let i = 0; i < E.bf.length; i += 2) foot.set(E.bf[i], E.bf[i + 1] / 10);
  const grid = (g, f) => { const a = new Float32Array(g.nx * g.ny), d = g.rows; for (let j = 0, k = 0; j < g.ny; j++) for (let n = d[k++]; n > 0; n--) { let i = j * g.nx + d[k++], v = 0; for (let c = d[k++]; c > 0; c--) a[i++] = (v += d[k++]) / 10; }
    g.rows = null; if (f === 1) return {h: a, nx: g.nx, ny: g.ny, st: g.step, x0: g.x0, y0: g.y0}; const nx = (g.nx - 1) / f + 1 | 0, ny = (g.ny - 1) / f + 1 | 0, h = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = a[j * f * g.nx + i * f]; return {h, nx, ny, st: g.step * f, x0: g.x0, y0: g.y0}; };
  const TG = Te && grid(Te, lite ? 2 : 1), FG = Te && grid(E.far, 1);
  const height = (g, x, z) => { const u = (x - g.x0) / g.st, v = (-z - g.y0) / g.st; if (!(u >= 0 && v >= 0 && u < g.nx - 1 && v < g.ny - 1)) return -1; const i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * g.nx + i, a = g.h[k], b = g.h[k + 1], c = g.h[k + g.nx], d = g.h[k + g.nx + 1]; return p >= q ? a + (b - a) * p + (d - b) * q : a + (d - c) * p + (c - a) * q; };
  const gy = Te ? (x, z) => { const h = height(TG, x, z); return h >= 0 ? h : Math.max(0, height(FG, x, z)); } : () => 0;
  const undelta = a => { const o = []; let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o.push([x * K, -y * K]); } return o; };
  const hex = s => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)], wp = E.wp.map(hex), rp = E.rp.map(hex);
  const A = new Uint8Array(rows * 4), B = new Uint8Array(rows * 4), C = new Uint8Array(rows * 4), Dt = new Uint8Array(rows * 4);
  for (let i = 0; i < N; i++) { const w = wp[E.wc[i]], r = rp[E.rc[i]], o = i * 4; A[o] = w[0]; A[o + 1] = w[1]; A[o + 2] = w[2]; A[o + 3] = E.bw[i]; B[o] = r[0]; B[o + 1] = r[1]; B[o + 2] = r[2]; B[o + 3] = E.br[i]; const zb = Te ? E.bz[i] : 0, top = E.bh[i] + zb, low = E.bm[i] + zb; C[o] = top & 255; C[o + 1] = top >> 8; C[o + 2] = low & 255; C[o + 3] = low >> 8; }
  for (let i = N; i < ids; i++) { A.set([200, 196, 188, 6], i * 4); B.set([150, 148, 142, 120], i * 4); C.set([255, 12, 0, 0], i * 4); }
  if (Te) E.land.forEach((o, k) => { const zb = Math.round(o.z * 10); C.set([(zb + 900) & 255, (zb + 900) >> 8, zb & 255, zb >> 8], (N + 1 + k) * 4); });
  const tex = a => { const t = new T.DataTexture(a, TW, TH, T.RGBAFormat); t.needsUpdate = true; return t; }, tD = tex(Dt);
  const holes = new Map(E.holes.map(([i, h]) => [i, h.map(undelta)])), partSet = new Set(E.parts), names = new Map(); for (let i = 0; i < E.nm.length; i += 2) names.set(E.nm[i], E.nm[i + 1]);
  const group = new Map(); for (const g of E.groups) for (const i of g) group.set(i, g);

  // ---- vertex store, one mesh per city tile: 12 bytes a vertex
  const tiles = new Map();
  const tileOf = (x, z) => { const a = Math.floor(x / TILE), b = Math.floor(z / TILE), k = a + ',' + b; let t = tiles.get(k); if (!t) tiles.set(k, t = {ox: a * TILE - PAD, oz: b * TILE - PAD, n: 0, m: 0, P: new Uint16Array(4 * 4096), I: new Uint16Array(2 * 4096), X: new Uint32Array(6 * 4096)}); return t; };
  let t = null, idl = 0, idh = 0, dz = 0;                 // dz: the ground under the building being made
  const pen = (id, part) => { idl = id & 65535; idh = (id >> 16) | (part << 4); };
  const vtx = (x, y, z, u) => { if (t.n * 4 + 4 > t.P.length) { const p = new Uint16Array(t.P.length * 2); p.set(t.P); t.P = p; const i = new Uint16Array(t.I.length * 2); i.set(t.I); t.I = i; } const o = t.n * 4; t.P[o] = Math.min(65535, Math.max(0, (x - t.ox) * 32)); t.P[o + 1] = Math.max(0, (y + dz) * 100); t.P[o + 2] = Math.min(65535, Math.max(0, (z - t.oz) * 32)); t.P[o + 3] = u; t.I[t.n * 2] = idl; t.I[t.n * 2 + 1] = idh; return t.n++; };
  const tri = (a, b, c) => { if (t.m + 3 > t.X.length) { const x = new Uint32Array(t.X.length * 2); x.set(t.X); t.X = x; } t.X[t.m++] = a; t.X[t.m++] = b; t.X[t.m++] = c; };
  const quad = (ax, ay, az, bx, by, bz, cx_, cy, cz_, dx, dy, dz, u0 = 0, u1 = 0, u2 = u1, u3 = u0) => { const a = vtx(ax, ay, az, u0), b = vtx(bx, by, bz, u1), c = vtx(cx_, cy, cz_, u2), d = vtx(dx, dy, dz, u3); tri(a, b, c); tri(a, c, d); };
  const walls = (R, y0, y1) => { let u = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); quad(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1], p[0], y1, p[1], u * 8, (u + l) * 8); u += l; } };
  const V2 = p => p.map(q => new T.Vector2(q[0], q[1]));
  const cap = (R, y, H) => { const base = t.n; for (const p of R) vtx(p[0], y, p[1], 0); if (H) for (const h of H) for (const p of h) vtx(p[0], y, p[1], 0); if (!H && R.length === 4) { const s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), d = s(R[0], R[1], R[2]) * s(R[0], R[2], R[3]); if (d > 0) { tri(base, base + 1, base + 2); tri(base, base + 2, base + 3); return; } } for (const f of T.ShapeUtils.triangulateShape(V2(R), (H || []).map(V2))) tri(base + f[0], base + f[1], base + f[2]); };
  const box = (x, z, y, sx, sz, h, c, s, bottom) => { const R = [[-sx / 2, -sz / 2], [sx / 2, -sz / 2], [sx / 2, sz / 2], [-sx / 2, sz / 2]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]); for (let i = 0; i < 4; i++) { const p = R[i], q = R[(i + 1) % 4]; quad(p[0], y, p[1], q[0], y, q[1], q[0], y + h, q[1], p[0], y + h, p[1]); } quad(R[0][0], y + h, R[0][1], R[1][0], y + h, R[1][1], R[2][0], y + h, R[2][1], R[3][0], y + h, R[3][1]); };
  const uvq = (a, b) => Math.round(a * 255) * 256 + Math.round(b * 255);
  const gable = (id, c, ax, L, W, y, rise, partR, partE, over, hip) => { const ay = [-ax[1], ax[0]], l = L / 2 + over, w = W / 2 + over, y0 = y - over * rise / (W / 2), P = (a, b) => [c[0] + ax[0] * a + ay[0] * b, c[1] + ax[1] * a + ay[1] * b], A = P(-l, -w), B_ = P(l, -w), C_ = P(l, w), D_ = P(-l, w), E_ = P(-l + hip * w, 0), F = P(l - hip * w, 0), yt = y + rise;
    pen(id, partR); quad(A[0], y0, A[1], B_[0], y0, B_[1], F[0], yt, F[1], E_[0], yt, E_[1], uvq(0, 0), uvq(1, 0), uvq(1, 1), uvq(0, 1)); quad(C_[0], y0, C_[1], D_[0], y0, D_[1], E_[0], yt, E_[1], F[0], yt, F[1], uvq(0, 0), uvq(1, 0), uvq(1, 1), uvq(0, 1)); if (!hip) pen(id, partE); tri(vtx(B_[0], y0, B_[1], 0), vtx(C_[0], y0, C_[1], 0), vtx(F[0], yt, F[1], 0)); tri(vtx(D_[0], y0, D_[1], 0), vtx(A[0], y0, A[1], 0), vtx(E_[0], yt, E_[1], 0)); };
  const lathe = (x, z, prof, seg) => { let prev = -1; for (const [r, y] of prof) { const b = t.n; for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832; vtx(x + r * Math.cos(a), y, z + r * Math.sin(a), 0); } if (prev >= 0) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; tri(prev + i, prev + j, b + j); tri(prev + i, b + j, b + i); } prev = b; } };
  const rect = R => { const e = [0, 1].map(i => [R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]]), l = e.map(v => Math.hypot(v[0], v[1])), k = l[0] >= l[1] ? 0 : 1, o = (i) => Math.hypot(R[(i + 1) % 4][0] - R[i][0], R[(i + 1) % 4][1] - R[i][1]); return {c: [(R[0][0] + R[1][0] + R[2][0] + R[3][0]) / 4, (R[0][1] + R[1][1] + R[2][1] + R[3][1]) / 4], ax: [e[k][0] / l[k], e[k][1] / l[k]], L: (o(k) + o(k + 2)) / 2, W: (o(1 - k) + o((3 - k) % 4)) / 2}; };
  const inRing = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > z) !== (R[j][1] > z) && x < (R[j][0] - R[i][0]) * (z - R[i][1]) / (R[j][1] - R[i][1] + 1e-9) + R[i][0]) c = !c; return c; };
  function thai(id, q, h) {
    const {c, ax, L, W} = q, ay = [-ax[1], ax[0]], ring = (l, w) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + ax[0] * a * l / 2 + ay[0] * b * w / 2, c[1] + ax[1] * a * l / 2 + ay[1] * b * w / 2]), wh = Math.max(3.6, Math.min(9, W * .5)), body = W * .72; pen(id, PART.wat); walls(ring(L * .92, body), 0, wh); pen(id, PART.tile);
    for (const s of [-1, 1]) { const P = [[-L / 2, s * (W / 2 + .8), wh - 1.2], [L / 2, s * (W / 2 + .8), wh - 1.2], [L / 2, s * body * .46, wh + 1], [-L / 2, s * body * .46, wh + 1]].map(([a, b, y]) => [c[0] + ax[0] * a + ay[0] * b, y, c[1] + ax[1] * a + ay[1] * b]); quad(...P[0], ...P[1], ...P[2], ...P[3], uvq(0, 0), uvq(1, 0), uvq(1, 1), uvq(0, 1)); }
    for (let k = 0; k < (L > 16 ? 3 : 2); k++) gable(id, c, ax, L * (1 - .21 * k), body, wh + .9 + k * Math.max(.8, W * .055), body * .51, PART.tile, PART.gold, .6, 0);
  }
  const chedi = [[1, 0], [1, .05], [.9, .05], [.9, .10], [.78, .10], [.78, .15], [.66, .16], [.62, .24], [.52, .33], [.38, .41], [.27, .45], [.27, .49], [.2, .5], [.13, .62], [.07, .76], [.03, .9], [.002, 1]];
  let last = performance.now();
  for (let i = 0; i < N; i++) {
    t = tileOf(cx[i], cz[i]); const R = []; for (let j = off[i]; j < off[i + 1]; j++) R.push([px[j], pz[j]]);
    const h = E.bh[i] / 10, m = E.bm[i] / 10, k = E.bk[i], H = holes.get(i), rn = E.br[i] / 255;
    if (Te) { dz = E.bz[i] / 10; const f = foot.get(i); if (f && k !== 5) { pen(i, PART.wall); walls(R, -f, 0); } }
    if (k === 3) thai(i, rect(R), h);
    else if (k === 4) { let d = 0; for (const p of R) d += Math.hypot(p[0] - cx[i], p[1] - cz[i]); d = Math.min(9.5, d / R.length); pen(i, rn > .45 ? PART.gold : PART.white); lathe(cx[i], cz[i], chedi.map(([a, b]) => [a * d, b * h]), 14); }
    else if (k === 5) { pen(i, PART.roof); cap(R, h); pen(i, PART.kit); walls(R, h - .5, h); }
    else if (k === 6) { const q = rect(R); pen(i, PART.wat); walls(R, 0, 3); gable(i, q.c, q.ax, q.L, q.W, 3, 2, PART.tile, PART.gold, .5, 0); }
    else if (k === 1 || k === 2) { const q = rect(R), e = Math.max(2.8, h - q.W * .2); pen(i, PART.wall); walls(R, 0, e); gable(i, q.c, q.ax, q.L, q.W, e, h - e + .6, PART.slope, PART.roof, .6, k === 2 ? .85 : 0); }
    else {
      const par = h - m > 9 ? 1.1 : h - m > 4 ? .5 : .1, y = h - par; pen(i, PART.wall); walls(R, m, h); if (H) for (const g of H) walls(g, m, h); pen(i, PART.roof); cap(R, y, H); if (m > 6 && !H) { pen(i, PART.conc); cap(R, m); }
      const ar = Math.abs(R.reduce((s, p, a) => { const q = R[(a + 1) % R.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      if (!H && !(partSet.has(i) && h < 60) && inRing(R, cx[i], cz[i])) {
        const r = rngOf(i + 11), a = [R[1][0] - R[0][0], R[1][1] - R[0][1]], l = Math.hypot(a[0], a[1]) || 1, co = a[0] / l, si = a[1] / l;
        if (h - m > 34 && ar > 220) { const f = .36 + r() * .19, ph = h < 120 ? 4.5 + r() * 4 : 7 + r() * 6, G = R.map(p => [cx[i] + (p[0] - cx[i]) * f, cz[i] + (p[1] - cz[i]) * f]); if (G.every(p => inRing(R, p[0], p[1]))) { pen(i, PART.kit); walls(G, y, y + ph); pen(i, PART.roof); cap(G, y + ph); } if (h > 60) { pen(i, PART.lamp); box(cx[i], cz[i], y + ph + 1.5, 1, 1, 1, 1, 0); } if (h > 150 && r() < .45) { pen(i, PART.steel); box(cx[i], cz[i], y + ph, .7, .7, 14 + r() * 20, 1, 0); } }
        if (!lite && h > 16) for (let n = Math.min(3, ar / 110 | 0); n > 0; n--) { const x = cx[i] + (r() - .5) * .8 * Math.sqrt(ar), z = cz[i] + (r() - .5) * .8 * Math.sqrt(ar); if ([[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([p, q]) => inRing(R, x + p, z + q))) { pen(i, PART.kit); box(x, z, y, 2 + r() * 2.4, 1.6 + r() * 1.8, 1.2 + r() * 1.7, co, si); } }
      }
    }
    if ((i & 2047) === 0 && performance.now() - last > 40) { progress(i / N * .8); await wait(); last = performance.now(); }
  }

  dz = 0;
  // ---- landmarks modelled by hand in Blender
  const LP = [PART.gold, PART.prang, PART.conc, PART.wat, PART.green, PART.conc, PART.steel, PART.lamp, PART.white, PART.tile];
  for (const [oi, o] of E.land.entries()) { t = tileOf(o.v[0] / 20, -o.v[1] / 20); for (let f = 0; f < o.m.length; f++) { pen(Te ? N + 1 + oi : MISC, LP[o.m[f]]); const a = [0, 1, 2].map(k => { const v = o.t[f * 3 + k] * 3; return vtx(o.v[v] / 20, o.v[v + 2] / 20, -o.v[v + 1] / 20, 0); }); tri(a[0], a[1], a[2]); } }

  // ---- roads on the ground; viaducts, bridges and BTS as decks on pillars
  const RP = [], RQ = [], RX = [], ORD = [1.05, 1.03, 1, .97, .94, .91, .88, 0, 0, .85, .92, .86];
  const OW = 2560, OH = 7040, occ = Te && new Uint8Array(OW * OH >> 3), stamp = (x, z, r) => { const a = (x - Te.x0) / 10, b = (-z - Te.y0) / 10, k = r / 10; for (let v = Math.max(0, Math.floor(b - k)); v <= Math.min(OH - 1, b + k); v++) for (let u = Math.max(0, Math.floor(a - k)); u <= Math.min(OW - 1, a + k); u++) { const i = v * OW + u; occ[i >> 3] |= 1 << (i & 7); } };      // where roads run: no trees there
  const fine = P => { const o = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (lite ? 26 : 15))); for (let k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; };
  const line = (P, Z, w, lanes, y) => { const n = P.length, b = RP.length / 3; let s = 0; for (let i = 0; i < n; i++) { const p = P[Math.max(0, i - 1)], q = P[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / l * w / 2, nz = (q[0] - p[0]) / l * w / 2; if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); let h = (Z ? Z[i] : 0) + y, h2 = h; if (Te && !Z) { const m = gy(P[i][0], P[i][1]) - .8; h = Math.max(m, gy(P[i][0] - nx, P[i][1] - nz)) + y + .25; h2 = Math.max(m, gy(P[i][0] + nx, P[i][1] + nz)) + y + .25; stamp(P[i][0], P[i][1], w / 2 + 4); } RP.push(P[i][0] - nx, h, P[i][1] - nz, P[i][0] + nx, h2, P[i][1] + nz); RQ.push(s, 0, w, lanes, s, 1, w, lanes); if (i) { const a = b + i * 2; RX.push(a - 2, a - 1, a + 1, a - 2, a + 1, a); } } };
  const deck = (P, Z, w, th, rail) => { const S = [[-w / 2 - .4, rail], [-w / 2 - .4, -th], [w / 2 + .4, -th], [w / 2 + .4, rail]]; for (let i = 0; i + 1 < P.length; i++) { t = tileOf(P[i][0], P[i][1]); pen(MISC, PART.conc); const f = k => { const p = P[Math.max(0, k - 1)], q = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return S.map(([o, y]) => [P[k][0] - (q[1] - p[1]) / l * o, Math.max(.2, Z[k] + y), P[k][1] + (q[0] - p[0]) / l * o]); }, a = f(i), b = f(i + 1); for (let k = 0; k < 3; k++) quad(...a[k], ...b[k], ...b[k + 1], ...a[k + 1]); } };
  for (const [c, w10, lanes, br, pts, z10] of E.ways) {
    const P = Te && !br ? fine(undelta(pts)) : undelta(pts), w = w10 / 10, Z = br ? z10.map(v => v / 10) : null, rail = c === 7 || c === 8;
    if (!br) { if (!(lite && c === (Te ? 9 : 6))) line(P, null, rail ? 3 : w, rail ? 0 : c > 9 ? -1 : lanes, rail ? 1.08 : ORD[c]); continue; }
    line(P, Z, rail ? 2.4 : w, rail ? 0 : lanes, .12); deck(P, Z, rail ? 4.6 : w, rail ? 1.7 : 1.5, rail ? 1.1 : .9);
    let acc = 0; const step = rail ? 34 : 42;
    for (let i = 0; i + 1 < P.length; i++) { const dx = P[i + 1][0] - P[i][0], dz_ = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dz_); while (acc < l) { const f = acc / l, y = Z[i] + (Z[i + 1] - Z[i]) * f; const x = P[i][0] + dx * f, z = P[i][1] + dz_ * f, g0 = gy(x, z); if (y - g0 > 4.5) { t = tileOf(x, z); pen(MISC, PART.conc); box(x, z, g0, rail ? 1.8 : 2.2, rail ? 1.8 : 2.2, y - 2.4 - g0, dx / l, dz_ / l); box(x, z, y - 3, 1.9, (rail ? 4.4 : w) * .86, 1.2, dx / l, dz_ / l); } acc += step; } acc -= l; }
  }
  for (const [x, y, z, a] of E.stations) { const c = Math.cos(-a), s = Math.sin(-a); t = tileOf(x, -y); pen(MISC, PART.conc); box(x, -y, z - 6, 138, 20, 4.4, c, s); box(x, -y, z - 1.4, 146, 22, .9, c, s); gable(MISC, [x, -y], [c, s], 140, 21, z + 6.6, 2.6, PART.white, PART.steel, 0, .4); }
  for (const [c, , , br, pts, z10] of E.ways) if (c === 7 && br) { const P = undelta(pts), S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const at = s => { let i = 1; while (i < P.length - 1 && S[i] < s) i++; const f = (s - S[i - 1]) / ((S[i] - S[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, (z10[i - 1] + (z10[i] - z10[i - 1]) * f) / 10]; }; for (let q = 130; q < S[S.length - 1] - 100; q += 1250) for (let k = 0; k < 4; k++) { const a = at(q + k * 22.4), b = at(q + k * 22.4 + 21.6), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = (a[2] + b[2]) / 2; t = tileOf(x, z); pen(MISC, PART.white); box(x, z, y + .9, 21.6, 3.1, 1.1, (b[0] - a[0]) / l, (b[1] - a[1]) / l); pen(MISC, PART.train); box(x, z, y + 2, 21.4, 3.08, .95, (b[0] - a[0]) / l, (b[1] - a[1]) / l); pen(MISC, PART.white); box(x, z, y + 2.95, 21.6, 3.1, .75, (b[0] - a[0]) / l, (b[1] - a[1]) / l); } }
  progress(.88); await wait();

  // ---- materials and meshes
  const bx = b => new T.Vector4(b[0], -b[3], b[2], -b[1]);
  const U = {uSun: {value: new T.Vector3(.3, .7, .6)}, uSunC: {value: new T.Color()}, uSky: {value: new T.Color()}, uGnd: {value: new T.Color()}, uFog: {value: new T.Color()}, uZen: {value: new T.Color()}, uNight: {value: 0}, uFogR: {value: new T.Vector2(4000, 16000)}, uShadow: {value: null}, uShadowM: {value: new T.Matrix4()}, uShadowP: {value: new T.Vector4(0, 1, 1, .001)},
    ...(Te ? {uG0: {value: ground[0].map}, uG1: {value: ground[1].map}, uG2: {value: ground[2].map}, uF: {value: far.map}, uW0: {value: ground[0].water}, uW1: {value: ground[1].water}, uW2: {value: ground[2].water}, uWF: {value: far.water}, uBF: {value: bx(E.farbox)}, uDeep: {value: new T.Color(...E.deep)}, uBX: {value: bx(E.bounds)}, uB0: {value: bx(E.sheets[0])}, uB1: {value: bx(E.sheets[1])}, uB2: {value: bx(E.sheets[2])}} : {uG: {value: ground}, uF: {value: far}}), uBox: {value: new T.Vector4(E.bounds[0], -E.bounds[3], E.bounds[2], -E.bounds[1])}, uM: {value: E.margin || 0}, uBase: {value: new T.Color(.22, .21, .18)}};
  for (const x of Te ? [...ground.flatMap(g => [g.map, g.water]), far.map, far.water] : [ground, far]) { x.flipY = false; x.anisotropy = 8; x.generateMipmaps = true; x.minFilter = T.LinearMipmapLinearFilter; x.needsUpdate = true; }
  const mat = (v, f, extra = {}, more = {}) => new T.RawShaderMaterial({glslVersion: T.GLSL3, vertexShader: 'precision highp float; precision highp int;' + v, fragmentShader: f, uniforms: {...U, ...more}, side: T.DoubleSide, ...extra});
  let fb = FB.replace('HEIGHT', Te ? 'vU.y' : 'vP.y'); if (Te) fb = fb.replace('uNight * .85;', 'uNight * 1.5;').replace('/*FOOT*/', 'if (vU.y < -.03) { win = 0.; em = vec3(0.); c = lit(vec3(.36, .345, .315) * (.85 + .2 * vnoise(vP.xz)), n, vP, .8); }'); if (E.mats[7] === 'villa') fb = fb.replace('vec4(4., 1.9, .03, .08)', 'vec4(3.2, 3.7, .2, .24)').replace('vec4(.03, .44, 1., 0.)', 'vec4(.16, .30, 0., 0.)');
  const texs = {uA: {value: tex(A)}, uB: {value: tex(B)}, uC: {value: tex(C)}, uD: {value: tD}}, mB = mat(VB, fb, {}, texs), mZ = mat(VB, 'precision highp float; out vec4 o; void main() { o = vec4(1.); }', {}, texs);
  const root = new T.Group(), sScene = new T.Scene(), blocks = []; let tris = 0, verts = 0;
  for (const q of tiles.values()) { if (!q.m) continue; const g = new T.BufferGeometry(); g.setAttribute('aP', new T.BufferAttribute(q.P.slice(0, q.n * 4), 4)); g.setAttribute('aI', new T.BufferAttribute(q.I.slice(0, q.n * 2), 2)); g.setIndex(new T.BufferAttribute(q.X.slice(0, q.m), 1)); g.boundingSphere = new T.Sphere(new T.Vector3(TILE / 2 + PAD, Te ? 230 : 150, TILE / 2 + PAD), Te ? 1560 : 1420); verts += q.n; tris += q.m / 3; q.P = q.I = q.X = null; for (const [s, m] of [[root, mB], [sScene, mZ]]) { const o = new T.Mesh(g, m); o.position.set(q.ox, 0, q.oz); o.updateMatrixWorld(); o.matrixAutoUpdate = false; s.add(o); if (Te && s === root) blocks.push(o); } }
  const flat = (pos, q, idx, f, order, more) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aQ', new T.Float32BufferAttribute(q, 4)); g.setIndex(idx); const o = new T.Mesh(g, mat(Te ? FLATV.replace('/*LIFT*/', 'vP.y += clamp((distance(vP, cameraPosition) - 600.) * .0007, 0., 14.);') : FLATV, f, {polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 4}, more)); o.frustumCulled = false; root.add(o); return o; };
  const HEADF = LIT + (Te ? '' : GROUND) + 'in vec3 vP; in vec4 vQ; out vec4 o; void main() { vec3 V = normalize(cameraPosition - vP), n = vec3(0., 1., 0.); vec3 c; ';
  const hills = [];
  if (Te) {
    const sheetMesh = (g, C, i0, j0, ni, nj, W, m, idx, order) => { const a = new Float32Array(W * (nj + 1) * 3), h = g.h, nx = g.nx, s2 = 2 * g.st; let lo = 1e9, hi = 0; for (let j = 0, o = 0; j <= nj; j++) for (let i = 0; i < W; i++) { const u = i0 + i, v = j0 + j, k = v * nx + u, y = h[k], gx = (h[u < nx - 1 ? k + 1 : k] - h[u ? k - 1 : k]) / s2, gz = (h[v < g.ny - 1 ? k + nx : k] - h[v ? k - nx : k]) / s2, l = Math.hypot(gx, gz, 1); a[o++] = y; a[o++] = -gx / l; a[o++] = gz / l; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const b = new T.BufferAttribute(a, 3), geo = idx.map(x => { const q = new T.BufferGeometry(); q.setAttribute('aH', b); q.setIndex(x); q.boundingSphere = new T.Sphere(new T.Vector3(ni * g.st / 2, (lo + hi) / 2, -nj * g.st / 2), Math.hypot(ni, nj) * g.st / 2 + (hi - lo) / 2 + 5); return q; }), o = new T.Mesh(geo[0], m); o.position.set(g.x0 + i0 * g.st, 0, -(g.y0 + j0 * g.st)); o.updateMatrixWorld(); o.matrixAutoUpdate = false; o.userData = {geo, x: o.position.x + ni * g.st / 2, z: o.position.z - nj * g.st / 2, y: (lo + hi) / 2}; root.add(o); return o; };
    const cells = (W, n, m, s, ok) => { const x = []; for (let j = 0; j < m; j += s) for (let i = 0; i < n; i += s) if (!ok || ok(i, j)) { const a = j * W + i, b = a + s, c = a + s * W, d = c + s; x.push(a, b, d, a, d, c); } return x; };
    const n = lite ? 32 : 64, W = n + 1, mt = mat(HILLV(W, TG.st), EARTHF), lods = [1, 2, 4].map(s => new T.BufferAttribute(new Uint16Array(cells(W, n, n, s)), 1)), half = [1, 2, 4].map(s => new T.BufferAttribute(new Uint16Array(cells(W, n, n / 2, s)), 1));
    for (let j = 0; j < TG.ny - 1; j += n) for (let i = 0; i < TG.nx - 1; i += n) { const m = Math.min(n, TG.ny - 1 - j); let any = false; for (let v = j; v <= j + m && !any; v++) for (let u = i; u <= i + n; u++) if (TG.h[v * TG.nx + u] > 0) { any = true; break; } if (any) { hills.push(sheetMesh(TG, 0, i, j, n, m, W, mt, m === n ? lods : half)); tris += m * n * 2; } }
    // the land behind: lowered a little where it meets the sharp model, left out inside it
    const [X0, Y0, X1, Y1] = E.bounds, F = FG, inn = (i, j) => { const x = F.x0 + i * F.st, y = F.y0 + j * F.st; return x > X0 && x < X1 && y > Y0 && y < Y1; }, land = (i, j) => F.h[j * F.nx + i] > 0, fh = F.h.slice();
    for (let j = 0; j < F.ny; j++) for (let i = 0; i < F.nx; i++) if (inn(i, j)) fh[j * F.nx + i] = Math.max(0, fh[j * F.nx + i] - 4);
    const all4 = (f, i, j) => f(i, j) && f(i + 1, j) && f(i, j + 1) && f(i + 1, j + 1), any4 = (f, i, j) => f(i, j) || f(i + 1, j) || f(i, j + 1) || f(i + 1, j + 1), fx = cells(F.nx, F.nx - 1, F.ny - 1, 1, (i, j) => any4(land, i, j) && !all4(inn, i, j)); tris += fx.length / 3;
    sheetMesh({...F, h: fh}, 0, 0, 0, F.nx - 1, F.ny - 1, F.nx, mat(HILLV(F.nx, F.st), EARTHF), [new T.BufferAttribute(new Uint32Array(fx), 1)]);
    const q = 240000, g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-q, -.04, -q, q, -.04, -q, q, -.04, q, -q, -.04, q], 3)); g.setIndex([0, 2, 1, 0, 3, 2]); const o = new T.Mesh(g, mat('in vec3 position; uniform mat4 viewMatrix, projectionMatrix; out vec3 vP, vN; void main() { vP = position; vN = vec3(0., 1., 0.); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', EARTHF, {polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4})); o.frustumCulled = false; root.add(o);
    const PP = [], PX = []; for (const [y, r] of E.pools) { const R = undelta(r), b = PP.length / 3; for (const [x, z] of R) PP.push(x, Math.max(y / 10, gy(x, z)) + .25, z); for (const f of T.ShapeUtils.triangulateShape(R.map(v => new T.Vector2(v[0], v[1])), [])) PX.push(b + f[0], b + f[1], b + f[2]); }
    flat(PP, new Array(PP.length / 3 * 4).fill(0), PX, HEADF + 'float k = vnoise(vP.xz * .8); vec3 R = reflect(-V, normalize(vec3((k - .5) * .1, 1., (vnoise(vP.zx * .8) - .5) * .1))); R.y = abs(R.y); c = lit(mix(vec3(.03, .34, .40), vec3(.10, .52, .55), k), n, vP, 1.) + skyAt(R) * (.04 + .8 * pow(1. - max(dot(n, V), 0.), 5.)) + vec3(.05, .55, .65) * uNight * .5; o = done(c, vP); }', 2);
  }
  const S = 45000; if (!Te) flat([-S, 0, -S, S, 0, -S, S, 0, S, -S, 0, S], new Array(16).fill(0), [0, 2, 1, 0, 3, 2], HEADF + `float d = distance(vP, cameraPosition), z = smoothstep(700., 2600., d); c = land(vP.xz, mix(2.6, -.5, z)); float k = vnoise(vP.xz * .35), k2 = vnoise(vP.xz * 2.3), k3 = vnoise(vP.xz * .045); float g = smoothstep(.02, .10, c.g - max(c.r, c.b)); vec3 soil = mix(mix(vec3(.21, .20, .18), vec3(.30, .285, .255), k3), vec3(.085, .12, .045), g); /* one satellite pixel is 5 m: close up keep its tone, not its blur */ c = mix(mix(c, soil, .62) * (.80 + .34 * k * (.7 + .5 * k2)), c, z); c = lit(c * .95, n, vP, .92) + vec3(1., .55, .25) * uNight * .012; o = done(c, vP); }`, 0);
  const WP = [], WX = []; if (!Te) { const wfill = (R, H, y) => { const b = WP.length / 3; for (const p of R) WP.push(p[0], y, p[1]); for (const h of H) for (const p of h) WP.push(p[0], y, p[1]); for (const f of T.ShapeUtils.triangulateShape(V2(R), H.map(V2))) WX.push(b + f[0], b + f[1], b + f[2]); };
  for (const [k, o, H] of E.water) wfill(undelta(o), H.map(undelta), k ? .55 : .6);
  for (const [w, l] of E.canal) { const P = undelta(l); for (let i = 0; i + 1 < P.length; i++) { const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][1] - P[i][1], q = Math.hypot(dx, dz) || 1, a = -dz / q * w / 2, c = dx / q * w / 2, b = WP.length / 3; WP.push(P[i][0] - a, .5, P[i][1] - c, P[i][0] + a, .5, P[i][1] + c, P[i + 1][0] + a, .5, P[i + 1][1] + c, P[i + 1][0] - a, .5, P[i + 1][1] - c); WX.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
  const rv = hex(E.river[0]).map(v => v / 255);
  flat(WP, new Array(WP.length / 3 * 4).fill(0), WX, HEADF + `float d = distance(vP, cameraPosition), f = 1. - smoothstep(900., 5000., d); vec2 p = vP.xz; vec2 g = vec2(vnoise(p * .11) - vnoise(p * .11 + vec2(.6, 0.)), vnoise(p * .11) - vnoise(p * .11 + vec2(0., .6))) * .30 + vec2(vnoise(p * .6) - vnoise(p * .6 + vec2(.5, 0.)), vnoise(p * .6) - vnoise(p * .6 + vec2(0., .5))) * .22; n = normalize(vec3(g.x * f, 1., g.y * f)); vec3 R = reflect(-V, n); float fr = .07 + .93 * pow(1. - max(dot(n, V), 0.), 5.); c = lit(lin(vec3(${rv.map(v => v.toFixed(3)).join(',')})) * .8, vec3(0., 1., 0.), vP, 1.) + skyAt(R) * fr * .85 + uSunC * pow(max(dot(R, uSun), 0.), 160.) * .5 * shade(vP, vec3(0., 1., 0.)); o = done(c, vP); }`, 1);
  }
  const road = flat(RP, RQ, RX, HEADF + `float w = vQ.z, l = vQ.w, d = distance(vP, cameraPosition); c = vec3(.075, .075, .077) * (.85 + .3 * vnoise(vP.xz * .2)); if (l < .5) c = vec3(.30, .29, .27); if (l < -.5) { c = vec3(.105) * (.85 + .3 * vnoise(vP.xz * .05)); float e = abs(vQ.y - .5); c = mix(c, vec3(.6), step(20., w) * (step(e, .012) * step(fract(vQ.x / 60.), .5) + step(.455, e) * step(e, .475))); } float a = vQ.y * l, nr = abs(fract(a + .5) - .5) * w / max(l, 1.), fw = fwidth(vQ.y) * w, vis = (1. - smoothstep(300., 1500., d)) * step(7.2, w) * step(.5, l); c = mix(c, vec3(.62), (1. - smoothstep(.10, .10 + fw, nr)) * step(fract(vQ.x / 9.), .42) * step(.06, vQ.y) * step(vQ.y, .94) * vis * .8);
    c = lit(c, n, vP, .95); float p = pow(.5 + .5 * cos(vQ.x * .19635), 2.); c += vec3(1., .50, .18) * uNight * step(5.6, w) * mix(.05 + p * .34, .16, smoothstep(500., 2500., d)); o = done(c, vP); }`, 3);
  progress(.94); await wait();

  // ---- trees and cars: instanced, by tile, only drawn when near
  const near = [];
  const inst = (list, geo, vs, fs, reach) => { const by = new Map(); for (const i of list) { const k = Math.floor(i[0] / 900) + ',' + Math.floor(i[2] / 900); (by.get(k) || by.set(k, []).get(k)).push(i); } const m = mat(vs, fs); for (const [k, a] of by) { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', geo.attributes.position); if (geo.index) g.setIndex(geo.index); g.setAttribute('aT', new T.InstancedBufferAttribute(new Float32Array(a.flatMap(v => v)), 5 === a[0].length ? 5 : 4)); g.instanceCount = a.length; const o = new T.Mesh(g, m); o.frustumCulled = true; const [x, z] = k.split(',').map(Number); const y0 = gy(x * 900 + 450, z * 900 + 450); g.boundingSphere = new T.Sphere(new T.Vector3(x * 900 + 450, 10 + y0, z * 900 + 450), Te ? 800 : 680); o.userData = {x: x * 900 + 450, y: y0, z: z * 900 + 450, reach}; near.push(o); root.add(o); } };
  const ico = new T.IcosahedronGeometry(1, 0), ip = ico.attributes.position; for (let i = 0; i < ip.count; i++) { const h = Math.sin(ip.getX(i) * 12.9 + ip.getY(i) * 78.2 + ip.getZ(i) * 37.7) * .13 + 1; ip.setXYZ(i, ip.getX(i) * 3.5 * h, ip.getY(i) * 3.1 * h + 5, ip.getZ(i) * 3.5 * h); }
  // forests: grown from the vegetation map square by square as the camera comes near, never on roads, houses or water
  const WOOD = 640, woods = new Map(); let grow = null;
  if (Te) {
    const V = new Uint8Array(640 * 1760); for (let i = 0, k = 0; i < E.veg.length; i += 2) { V.fill(E.veg[i + 1], k, k + E.veg[i]); k += E.veg[i]; }
    const LV = 'vec3 at(vec2 p) { vec3 c = p.y < uB0.w ? textureLod(uG0, (p - uB0.xy) / (uB0.zw - uB0.xy), 1.).rgb : p.y < uB1.w ? textureLod(uG1, (p - uB1.xy) / (uB1.zw - uB1.xy), 1.).rgb : textureLod(uG2, (p - uB2.xy) / (uB2.zw - uB2.xy), 1.).rgb; return c * (c * (c * .305306011 + .682171111) + .012522878); }';
    const mw = mat('precision highp sampler2D; uniform sampler2D uG0, uG1, uG2; uniform vec4 uB0, uB1, uB2; ' + LV + 'in vec3 position; in vec4 aT; uniform mat4 viewMatrix, projectionMatrix; out vec3 vP; out float vY; flat out vec3 vC; void main() { float s = floor(aT.w) * .1, r = fract(aT.w), a = r * 6.28; vec3 p = position * s; p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz; vY = p.y / s; vP = p + aT.xyz; vC = mix(at(aT.xz) * vec3(.9, 1.12, .75), mix(vec3(.045, .10, .02), vec3(.105, .17, .04), r), .5); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
      LIT + 'in vec3 vP; in float vY; flat in vec3 vC; out vec4 o; void main() { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, cameraPosition - vP) < 0.) n = -n; o = done(lit(vC, normalize(n + vec3(0., .35, 0.)), vP, mix(.5, 1., smoothstep(1.5, 8., vY))), vP); }');
    const built = (x, z) => { const u = Math.floor((x - gx0) / G), v = Math.floor((z - gz0) / G); if (u < 0 || v < 0 || u >= gw || v >= gh) return false; for (let e = head[v * gw + u]; e >= 0; e = nx[e]) { const i = who[e]; if (Math.hypot(x - cx[i], z - cz[i]) < 90) { let c = false; for (let j = off[i], p = off[i + 1] - 1; j < off[i + 1]; p = j++) if ((pz[j] > z) !== (pz[p] > z) && x < (px[p] - px[j]) * (z - pz[j]) / (pz[p] - pz[j] + 1e-9) + px[j]) c = !c; if (c) return true; } } return false; };
    grow = (a, b) => { const r = rngOf(a * 977 + b * 131 + 5), o = []; for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) { const i = a * 16 + u, j = b * 16 + v, k = i < 640 && j < 1760 ? V[j * 640 + i] : 0; if (!k) continue; const wood = k > 7, want = (wood ? (lite ? 3.4 : 6.2) : k * .34 * (lite ? .6 : 1)); for (let n = Math.floor(want + r()); n > 0; n--) { const x = Te.x0 + (i + r()) * 40, y = Te.y0 + (j + r()) * 40, q = (Math.floor((y - Te.y0) / 10) * OW + Math.floor((x - Te.x0) / 10)); if (occ[q >> 3] >> (q & 7) & 1 || built(x, -y)) continue; const h = gy(x, -y); if (h < .5) continue; const s = wood ? (lite ? 1.9 : 1.45) + r() * .8 : .8 + r() * .7; o.push(x, h - s * 1.3, -y, Math.floor(s * 10) + r() * .99); } }
      if (!o.length) return null; const g = new T.InstancedBufferGeometry(); g.setAttribute('position', ico.attributes.position); g.setAttribute('aT', new T.InstancedBufferAttribute(new Float32Array(o), 4)); g.instanceCount = o.length / 4; const x = Te.x0 + (a + .5) * WOOD, z = -(Te.y0 + (b + .5) * WOOD); g.boundingSphere = new T.Sphere(new T.Vector3(x, gy(x, z), z), 640); const m = new T.Mesh(g, mw); root.add(m); return m; };
  }
  const tr = Te ? [] : undelta(E.trees).map((p, i) => [p[0], (i * 7919 % 1000) / 1000, p[1], E.ts[i] / 10]);
  inst(lite ? tr.filter((_, i) => i % 2 === 0) : tr, ico, `precision highp sampler2D; uniform sampler2D uG; uniform vec4 uBox; vec3 lin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); } in vec3 position; in vec4 aT; uniform mat4 viewMatrix, projectionMatrix; out vec3 vP; flat out vec3 vC; void main() { float s = aT.w * 1.1, a = aT.y * 6.28; vec3 p = position * s; p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz; vP = p + vec3(aT.x, 0., aT.z); vec3 g = lin(textureLod(uG, (aT.xz - uBox.xy) / (uBox.zw - uBox.xy), 1.).rgb); vC = mix(g * vec3(.8, 1.05, .7), mix(vec3(.05, .11, .02), vec3(.11, .17, .04), aT.y), .55); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    LIT + 'in vec3 vP; flat in vec3 vC; out vec4 o; void main() { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, cameraPosition - vP) < 0.) n = -n; o = done(lit(vC, normalize(n + vec3(0., .35, 0.)), vP, mix(.55, 1., smoothstep(1., 9., vP.y))), vP); }', lite ? 2600 : 5200);
  const cars = [], ships = []; for (let i = 0; i < E.cars.length; i += 5) cars.push([E.cars[i] * K, Te ? Math.max(E.cars[i + 2] / 10, gy(E.cars[i] * K, -E.cars[i + 1] * K)) + 1.25 : E.cars[i + 2] / 10 + (E.cars[i + 2] ? .2 : 1.1), -E.cars[i + 1] * K, E.cars[i + 3] / 40 + Math.floor(E.cars[i + 4]) * 10]);
  for (let i = 0; i < E.boats.length; i += 4) (Te ? ships : cars).push([E.boats[i] * K, Te ? .1 : .55, -E.boats[i + 1] * K, E.boats[i + 2] / 40 + (1000 + E.boats[i + 3]) * 10]);
  const bg = new T.BoxGeometry(1, 1, 1).toNonIndexed();
  const [carV, carF] = [`in vec3 position; in vec4 aT; uniform mat4 viewMatrix, projectionMatrix; out vec3 vP; out vec3 vL; flat out float vK; void main() { float k = floor(aT.w / 10.), a = -(aT.w - k * 10.); vK = k; bool bt = k >= 999.; vec3 s = bt ? (k < 1042. ? vec3(16., 2., 2.) : k < 1070. ? vec3(27., 5.4, 4.5) : k < 1084. ? vec3(52., 13., 4.5) : vec3(46., 10., 9.)) : k > 95. ? vec3(11.5, 2.5, 3.) : vec3(4.6, 1.8, 1.45); vL = position; vec3 p = vec3(position.x * s.x, (position.y + .5) * s.z, position.z * s.y); if (position.y > 0.) p.xz *= bt ? vec2(.8, .85) : vec2(.62, .86); p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz; vP = p + aT.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    LIT + `in vec3 vP; in vec3 vL; flat in float vK; out vec4 o; void main() { vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, cameraPosition - vP) < 0.) n = -n; float r = hash(vec3(vK, 3., 9.)); vec3 c = vK >= 999. ? (r < .5 ? vec3(.68) : r < .75 ? vec3(.36, .15, .05) : vec3(.06, .16, .28)) : r < .28 ? vec3(.75) : r < .46 ? vec3(.025) : r < .62 ? vec3(.38) : r < .72 ? vec3(.62, .05, .24) : r < .80 ? vec3(.68, .42, .02) : r < .88 ? vec3(.3, .03, .025) : vec3(.14); if (abs(vL.y - .12) < .2 && n.y < .7) c *= .25; c = lit(c, n, vP, 1.); if (vL.x > .49) c += vec3(1., .9, .7) * uNight * 1.4; if (vL.x < -.49) c += vec3(1., .04, .02) * uNight * .9; if (vK >= 999.) c += vec3(1., .65, .3) * uNight * .35 * step(0., vL.y); o = done(c, vP); }`];
  inst(cars, bg, carV, carF, lite ? 1500 : 3200); if (ships.length) inst(ships, bg, carV, carF, lite ? 3500 : 9000);
  scene.add(root);

  // ---- one sun shadow map around what is being looked at, redrawn only when the view has moved
  const SM = lite ? 1536 : 4096, rt = new T.WebGLRenderTarget(SM, SM, {depthTexture: new T.DepthTexture(SM, SM, T.UnsignedIntType), minFilter: T.NearestFilter, magFilter: T.NearestFilter}), sc = new T.OrthographicCamera(-1, 1, 1, -1, 100, 16000), st = {x: 1e9, z: 1e9, r: 0, k: ''}; U.uShadow.value = rt.depthTexture;
  function shadow(tx, tz, dist, ty = 0) {
    const r = Math.min(7000, Math.max(420, dist * 1.05)), key = U.uSun.value.toArray().map(v => v.toFixed(3)).join(); if (U.uShadowP.value.x < .5) return; if (key === st.k && Math.hypot(tx - st.x, tz - st.z) < st.r * .16 && r < st.r * 1.25 && r > st.r * .62) return;
    Object.assign(st, {x: tx, z: tz, r, k: key}); sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.position.set(tx, ty, tz).addScaledVector(U.uSun.value, 8000); sc.lookAt(tx, ty, tz); sc.updateProjectionMatrix(); sc.updateMatrixWorld();
    U.uShadowM.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse.copy(sc.matrixWorld).invert()); U.uShadowP.value.set(1, 1 / SM, Math.max(.25, r / SM * 2.6), .00018 + r / SM * .00009); const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sScene, sc); renderer.setRenderTarget(old); renderer.autoClear = ac;
  }

  // ---- picking: walk the ray over a grid of footprints
  const G = 120, gx0 = Te ? E.bounds[0] - 240 : -7200, gz0 = Te ? -E.bounds[3] - 240 : -9000, gw = Te ? Math.ceil((E.bounds[2] - E.bounds[0] + 480) / G) : 160, gh = Te ? Math.ceil((E.bounds[3] - E.bounds[1] + 480) / G) : 130, head = new Int32Array(gw * gh).fill(-1), nx = [], who = [];
  for (let i = 0; i < N; i++) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let j = off[i]; j < off[i + 1]; j++) { a = Math.min(a, px[j]); b = Math.max(b, px[j]); c = Math.min(c, pz[j]); d = Math.max(d, pz[j]); } for (let u = Math.floor((a - gx0) / G); u <= Math.floor((b - gx0) / G); u++) for (let v = Math.floor((c - gz0) / G); v <= Math.floor((d - gz0) / G); v++) if (u >= 0 && v >= 0 && u < gw && v < gh) { const k = v * gw + u; nx.push(head[k]); who.push(i); head[k] = who.length - 1; } }
  function hit(i, o, d, best) { let c = 0; const zb = Te ? E.bz[i] / 10 : 0, y0 = E.bm[i] / 10 + zb - (Te && !E.bm[i] ? foot.get(i) || 0 : 0), y1 = E.bh[i] / 10 + zb, X = []; for (let j = off[i], e = off[i + 1], p = e - 1; j < e; p = j++) { const ax = px[p] - o.x, az = pz[p] - o.z, bx = px[j] - px[p], bz = pz[j] - pz[p], q = d.x * bz - d.z * bx; if (Math.abs(q) < 1e-9) continue; const s = (d.x * az - d.z * ax) / -q, tt = (ax * bz - az * bx) / q; if (s >= 0 && s < 1) { X.push(tt); c++; } } if (!c) return best; X.sort((a, b) => a - b); const ta = (y1 - o.y) / d.y, tb = (y0 - o.y) / d.y, lo = Math.min(ta, tb), hi = Math.max(ta, tb); for (let k = 0; k + 1 < X.length; k += 2) { const a = Math.max(X[k], lo, 0), b = Math.min(X[k + 1], hi); if (a < b && a < best) best = a; } return best; }
  function ground_(ray) {                                   // where a view ray meets the hills or the sea
    const o = ray.origin, d = ray.direction; let t = o.y > 1500 && d.y < 0 ? (1500 - o.y) / d.y : 0, p = t; const f = t => o.y + d.y * t - gy(o.x + d.x * t, o.z + d.z * t);
    for (let k = 0; k < 1500; k++) { const e = f(t); if (e <= 0) { let a = p, b = t; for (let q = 0; q < 14; q++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } return {t: b, x: o.x + d.x * b, y: o.y + d.y * b, z: o.z + d.z * b}; } if (t > 260000 || (d.y >= 0 && o.y + d.y * t > 1500)) return null; p = t; t += Math.max(6, e * .45); }
    return null; }
  const plots = Te ? E.resorts.map(([h, r]) => { const R = undelta(r); let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of R) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } return {h, R, a, b, c, d}; }) : [];
  function pick(ray, skip) { const o = ray.origin, d = ray.direction, dy = Math.abs(d.y) < 1e-4 ? -1e-4 : d.y; const D3 = {x: d.x, y: dy, z: d.z}, gh_ = Te ? ground_(ray) : null, end = Te ? (gh_ ? gh_.t + 3 : 60000) : dy < 0 ? -o.y / dy : 20000, TOP = Te ? 560 : 330, start = o.y > TOP && dy < 0 ? (TOP - o.y) / dy : 0; let best = end, got = -1; const seen = new Set(); for (let s = start; s < (Te ? best : Math.min(best, 30000)); s += 40) { const u = Math.floor((o.x + d.x * s - gx0) / G), v = Math.floor((o.z + d.z * s - gz0) / G); for (let a = u - 1; a <= u + 1; a++) for (let b = v - 1; b <= v + 1; b++) { const k = b * gw + a; if (a < 0 || b < 0 || a >= gw || b >= gh || seen.has(k)) continue; seen.add(k); for (let e = head[k]; e >= 0; e = nx[e]) { const i = who[e]; if (skip && skip.has(i)) continue; const r = hit(i, o, D3, best); if (r < best) { best = r; got = i; } } } } return got; }

  const LOOKS = {day: {sun: [.42, .72, .55], sc: [2.35, 2.12, 1.80], sky: [.46, .56, .70], gnd: [.26, .25, .23], zen: [.20, .40, .78]}, night: {sun: [-.4, .7, .35], sc: [.030, .038, .062], sky: [.050, .060, .108], gnd: [.050, .038, .028], zen: [.012, .020, .050]}};
  progress(1);
  return {
    root, count: N, tris, verts, gy: (x, y) => gy(x, -y), z: i => Te ? E.bz[i] / 10 : 0, ground: ground_,
    plot(x, y) { for (const p of plots) if (x > p.a && x < p.b && -y > p.c && -y < p.d && inRing(p.R, x, -y)) return p.h; return -1; },          // resort grounds: index of the hotel they belong to
    h: i => E.bh[i] / 10, m: i => E.bm[i] / 10, cat: i => E.cats[E.bc[i]], real: i => E.bs[i], name: i => names.has(i) ? names.get(i) : -1, centre: i => ({x: cx[i], y: -cz[i]}), group: i => group.get(i) || [i], pick,
    clear() { Dt.fill(0); }, tint(i, r, g, b, a) { const o = i * 4; Dt[o] = r * 255; Dt[o + 1] = g * 255; Dt[o + 2] = b * 255; Dt[o + 3] = Math.min(253, a * 255); }, hide(i) { Dt[i * 4 + 3] = 255; }, flush() { tD.needsUpdate = true; },
    look(night, fog) { const L = LOOKS[night ? 'night' : 'day']; U.uSun.value.set(...L.sun).normalize(); U.uSunC.value.setRGB(...L.sc); U.uSky.value.setRGB(...L.sky); U.uGnd.value.setRGB(...L.gnd); U.uZen.value.setRGB(...L.zen); U.uNight.value = night ? 1 : 0; U.uShadowP.value.x = night ? 0 : 1; const f = fog.clone(); U.uFog.value.setRGB(...f.toArray().map(v => Math.pow(v, 2.2))); st.k = ''; },
    fog(a, b) { U.uFogR.value.set(a, b); },
    update(cam, tx, tz) {
      const c = cam.position, ty = gy(tx, tz), dist = c.distanceTo(new T.Vector3(tx, ty, tz)); for (const o of near) o.visible = Math.hypot(o.userData.x - c.x, c.y - (o.userData.y || 0), o.userData.z - c.z) < o.userData.reach; shadow(tx, tz, dist, ty); if (!Te) return false;
      for (const o of hills) { const d = Math.hypot(o.userData.x - c.x, c.y - o.userData.y, o.userData.z - c.z), g = o.userData.geo[d < 11000 ? 0 : d < 32000 ? 1 : 2]; if (o.geometry !== g) o.geometry = g; }
      const seen = Math.max(16000, dist * 3); for (const o of blocks) o.visible = Math.hypot(o.position.x + TILE / 2 - c.x, c.y, o.position.z + TILE / 2 - c.z) < seen;
      // forests: nearest squares first, a few per frame; returns true while there is more to grow
      const reach = lite ? 1500 : 3000, up = c.y - gy(c.x, c.z), a0 = Math.floor((c.x - Te.x0) / WOOD), b0 = Math.floor((-c.z - Te.y0) / WOOD), n = Math.ceil(reach / WOOD), todo = []; for (const m of woods.values()) if (m) m.visible = false;
      if (up < reach) for (let b = b0 - n; b <= b0 + n; b++) for (let a = a0 - n; a <= a0 + n; a++) { if (a < 0 || b < 0 || a >= 40 || b >= 110) continue; const d = Math.hypot(Te.x0 + (a + .5) * WOOD - c.x, Te.y0 + (b + .5) * WOOD + c.z, up); if (d > reach) continue; const k = b * 100 + a; if (woods.has(k)) { const m = woods.get(k); if (m) m.visible = true; } else todo.push([d, k, a, b]); }
      todo.sort((p, q) => p[0] - q[0]); const t0 = performance.now(); for (const [, k, a, b] of todo) { if (performance.now() - t0 > 7) return true; woods.set(k, grow(a, b)); }
      if (woods.size > 420) for (const [k, m] of woods) if (!m || !m.visible) { if (m) { root.remove(m); m.geometry.dispose(); } woods.delete(k); if (woods.size < 260) break; }
      return false; },
  };
}
window.City3D = {create};
})();

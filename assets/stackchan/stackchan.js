/*
 * Stack-chan ("方脑壳") — a reusable, procedural three.js asset in matte gouache.
 * Built for the film《Wren 的一天》; modelled from Ada's photos of the real unit.
 *
 *   import * as THREE from 'three';
 *   import { createStackChan } from './assets/stackchan/stackchan.js';
 *   const sc = createStackChan(THREE, { blink: true });
 *   scene.add(sc.object);
 *   await sc.ready;                       // face JSON loaded (the body is usable immediately)
 *   // every frame:
 *   sc.update(timeInSeconds);
 *
 * Shell details (ports, label, pin holes, speaker dots) are painted flush on purpose: it should read as one smooth block.
 * Light bars: one rounded bar on each side face near the top. The three pin holes sit at the same place on both sides.
 *
 * UNITS: metres, real-world size. Head shell 54 x 52 x 50 mm, total height ~66 mm, origin at the centre of
 * the underside of the base. Front (the screen) faces -Z, its right side (ports) is +X, up is +Y.
 * Pass opts.scale (e.g. 100 for centimetre scenes) or scale sc.object yourself.
 *
 * No dependencies besides the THREE namespace you pass in. No textures are loaded except the optional
 * face JSON; the dry-brush texture is generated in code unless the host passes its own.
 *
 * FACE FORMAT (stackchan-face-editor export, "version": 1)
 *   canvas: { width: 320, height: 240 }                the real screen
 *   parts:  eyeL, eyeR, mouth, browL, browR            each with pos {x, y} = centre on the 320x240 canvas
 *   parts[p].frames[name] = { w: 24, h: 24, palette: ['#rrggbb', ...], data: '<base64>' }
 *   data: base64 of a byte stream; each byte is one run:
 *           high nibble + 1 = run length (1..16 pixels)
 *           low nibble      = colour, 0 = transparent, n = palette[n - 1]
 *         runs fill the w x h bitmap row by row from the top-left; a clean file sums to exactly w*h pixels.
 *   animation.blink: { interval: seconds, duration: milliseconds }
 *   Each bitmap pixel is 4x4 screen pixels, so the whole face fits an 80x60 grid; it is drawn 1:1 into a
 *   small canvas and sampled with nearest-neighbour filtering so the hand-drawn pixel steps stay visible.
 *   Note eyeL is the robot's LEFT eye, which is on the viewer's right when you look at the screen.
 *
 * License: PolyForm Noncommercial 1.0.0 (code) / CC BY-NC-SA 4.0 (the face drawing and design).
 */

const DEFAULT_FACE_URL = new URL('./face_ada.json', import.meta.url).href;

/** Decode one frame's `data` string into an array of w*h palette indices (0 = transparent). */
export function decodeFrame(b64) {
  const bin = atob(b64 + '='.repeat((4 - b64.length % 4) % 4)), px = [];
  for (let i = 0; i < bin.length; i++) { const c = bin.charCodeAt(i); for (let k = 0; k <= (c >> 4); k++) px.push(c & 15); }
  return px;
}

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Tileable brush texture: R dry-brush strokes, G soft blotches, B paper grain. Exported so a host scene can share it. */
export function makeBrushTexture(THREE) {
  const S = 256, r = mulberry32(99);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, S, S); ctx.lineCap = 'round';
  for (let i = 0; i < 2400; i++) {
    const x = r() * S, y = r() * S, len = 10 + r() * r() * 110, g = Math.floor(30 + r() * 195), slope = (r() - .5) * .1;
    ctx.strokeStyle = `rgba(${g},${g},${g},${.10 + r() * .32})`; ctx.lineWidth = .6 + r() * r() * 2.6; ctx.setLineDash([2 + r() * 18, r() * 6]);
    for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) {
      if (x + ox + len < 0 || x + ox > S || y + oy < -8 || y + oy > S + 8) continue;
      ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + len, y + oy + len * slope); ctx.stroke();
    }
  }
  const img = ctx.getImageData(0, 0, S, S).data;
  const grids = [4, 8, 16, 32, 64].map(p => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = r(); return { p, a }; });
  const vn = (g, x, y) => {
    const fx = x * g.p / S, fy = y * g.p / S, x0 = Math.floor(fx), y0 = Math.floor(fy);
    let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const at = (i, j) => g.a[((j % g.p) + g.p) % g.p * g.p + ((i % g.p) + g.p) % g.p];
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const f = vn(grids[0], x, y) * .5 + vn(grids[1], x, y) * .26 + vn(grids[2], x, y) * .14 + vn(grids[3], x, y) * .07 + vn(grids[4], x, y) * .03;
    out[i] = img[i]; out[i + 1] = Math.max(0, Math.min(255, (f - .5) * 1.5 * 255 + 128));
    out[i + 2] = Math.max(0, Math.min(255, (r() * .55 + vn(grids[4], x, y) * .25 + vn(grids[3], y, x) * .2) * 255)); out[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

/* The matte gouache material: a 3-stop painted ramp (scene shadow -> own colour -> scene light) with dry-brushed
   steps, soft sky/ground ambient, no specular. Same maths as the film's scene shader, so it sits in the painting. */
const VS = /* glsl */`
attribute vec3 aCol; attribute float aEmit;
varying vec3 vW, vN, vL, vNL, vCol; varying float vEmit;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vL = position; vNL = normal; vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol; vEmit = aEmit;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */`
precision highp float;
uniform sampler2D tBrush;
uniform vec3 uLightDir, uLightCol, uShadowCol, uFogCol, uAmbSky, uAmbGround, uWrap, uLedCol;
uniform float uFogDen, uStroke, uLed;
varying vec3 vW, vN, vL, vNL, vCol; varying float vEmit;
float tri(vec3 p, vec3 n){
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
  return texture2D(tBrush, p.yz).r * w.x + texture2D(tBrush, p.xz).r * w.y + texture2D(tBrush, p.yx).r * w.z;
}
void main(){
  vec3 n = normalize(vN), nl = normalize(vNL);
  float s1 = tri(vL * uStroke, nl), s2 = tri(vL * uStroke * 2.63 + 7.3, nl);
  vec3 base = vCol;
  float w = clamp((dot(n, uLightDir) + 0.45) / 1.45, 0.0, 1.0);
  w += (s1 - 0.5) * uWrap.x + uWrap.y;
  vec3 sh = mix(base * 0.62, uShadowCol, 0.40);
  vec3 li = mix(base * 1.10, uLightCol, uWrap.z);
  vec3 c = mix(sh, base, smoothstep(0.33, 0.39, w));
  c = mix(c, li, smoothstep(0.66, 0.72, w));
  c *= mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5);
  c *= 0.87 + 0.26 * s2;
  float fog = clamp(1.0 - exp(-distance(vW, cameraPosition) * uFogDen), 0.0, 0.92);
  c = mix(c, uFogCol, fog);
  if (vEmit > 0.0) c = vCol * vEmit;
#ifdef HEADLED
  { // faint spill from the side light bars onto the shell (head-local metres)
    vec3 q = vL; q.x = abs(q.x) - 0.027; q.y -= 0.0462; q.z -= clamp(q.z - 0.006, -0.011, 0.011) + 0.006;
    vec3 sc = min(uLedCol * 1.14 + vec3(0.0, 0.045, 0.045), vec3(1.0));
    c = mix(c, sc, clamp(uLed * 0.8 * exp(-dot(q, q) / 0.000028) * (0.8 + 0.4 * s2), 0.0, 0.85));
  }
#endif
#ifdef OUT_SRGB
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
#endif
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * createStackChan(THREE, opts) -> { object, head, ready, update, ...controls }
 *
 * opts (all optional):
 *   scale        1            multiplier on the metre-sized model
 *   face         URL | object face JSON (default: face_ada.json next to this module); false = blank screen
 *   faceVisible  true
 *   blink        true         auto-blink using the face JSON's animation.blink (interval s, duration ms)
 *   arms         false        simple white blocky arms (the real unit's Lego arms, simplified)
 *   outputSRGB   true         true: shaders write display-ready sRGB (plain three.js scene, no post).
 *                             false: shaders write linear colour for a host that tone-maps/encodes itself.
 *   uniforms     {}           host-shared gouache uniforms, any of (each a { value }):
 *                             tBrush, uLightDir (normalised, world space, pointing TO the light), uLightCol, uShadowCol,
 *                             uFogCol, uFogDen, uAmbSky, uAmbGround. Pass the host scene's own objects so the robot
 *                             follows that scene's light, ramp colours and haze live.
 *   stripColor   '#E89AB8'    default colour used by happy()
 */
export function createStackChan(THREE, opts = {}) {
  const o = Object.assign({ scale: 1, face: DEFAULT_FACE_URL, faceVisible: true, blink: true, arms: false, outputSRGB: true, uniforms: {}, stripColor: '#E89AB8' }, opts);
  const C = hex => new THREE.Color(hex);
  const hu = o.uniforms || {};
  const U = {
    tBrush: hu.tBrush || { value: makeBrushTexture(THREE) },
    uLightDir: hu.uLightDir || { value: new THREE.Vector3(-0.55, 0.65, -0.45).normalize() },
    uLightCol: hu.uLightCol || { value: C('#fff2e4') },
    uShadowCol: hu.uShadowCol || { value: C('#4b4a66') },
    uFogCol: hu.uFogCol || { value: C('#cfcfd6') },
    uFogDen: hu.uFogDen || { value: 0 },
    uAmbSky: hu.uAmbSky || { value: new THREE.Vector3(1.0, 1.0, 1.03) },
    uAmbGround: hu.uAmbGround || { value: new THREE.Vector3(0.90, 0.87, 0.86) },
  };
  const LED = { value: 0 }, LEDCOL = { value: C(o.stripColor) };
  const defs = extra => Object.assign(o.outputSRGB ? { OUT_SRGB: 1 } : {}, extra || {});
  const gouache = (wrap, extraDefs) => new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { uStroke: { value: 15 }, uWrap: { value: new THREE.Vector3(...wrap) }, uLed: LED, uLedCol: LEDCOL }),
    vertexShader: VS, fragmentShader: FS, defines: defs(extraDefs),
  });
  const OUT = o.outputSRGB ? 'c = pow(max(c, 0.0), vec3(1.0 / 2.2));' : '';

  /* ---- tiny geometry builder: merges parts into one buffer with a colour and an emissive flag per vertex ---- */
  class Builder {
    constructor() { this.p = []; this.n = []; this.c = []; this.e = []; }
    add(geo, col, emit = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(col.r, col.g, col.b); this.e.push(emit); }
      return this;
    }
    mesh(mat) {
      const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.Float32BufferAttribute(a, k);
      g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('aCol', F(this.c, 3)); g.setAttribute('aEmit', F(this.e, 1));
      g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
    }
  }
  function rbox(w, h, d, r) { // rounded box, base at y = 0
    const g = new THREE.BoxGeometry(w, h, d, 5, 5, 5), P = g.attributes.position, N = g.attributes.normal;
    const v = new THREE.Vector3(), c = new THREE.Vector3(), hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
      v.sub(c); if (v.lengthSq() > 1e-12) { v.normalize(); N.setXYZ(i, v.x, v.y, v.z); P.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); }
    }
    return g.translate(0, h / 2, 0);
  }

  /* ---- colours (sRGB hex) ---- */
  const W = 0.054, H = 0.052, D = 0.050, T = 0.003, hw = W / 2, hd = D / 2;
  const shell = C('#cfd2d5'), shellD = C('#b4b8bf'), inner = C('#6f7380'), dark = C('#30323c'), plate = C('#474a55'), blue = C('#3d84da');
  const bx = (B, w, hh, d, x, y, z, col, emit) => B.add(new THREE.BoxGeometry(w, hh, d).translate(x, y, z), col, emit);

  /* ---- base: a flat dark-grey plate with chamfered corners (octagon-ish) and a centred notch at the front, a screw hole near each corner, a round turntable ---- */
  const b = new Builder();
  // Built from explicit convex prisms (no polygon triangulation), the right half mirrored to the left, so it is exactly symmetric.
  const prism = (pts, y0, y1) => {      // pts: convex outline as [x, z]; returns a closed prism with outward normals
    const P = [], N = [], cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    const tri = (a, b2, c, n) => {       // wind the triangle so it faces along n
      const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
      (d >= 0 ? [a, b2, c] : [a, c, b2]).forEach(q => { P.push(q[0], q[1], q[2]); N.push(n[0], n[1], n[2]); });
    };
    for (let k = 1; k < pts.length - 1; k++) {
      tri([pts[0][0], y1, pts[0][1]], [pts[k][0], y1, pts[k][1]], [pts[k + 1][0], y1, pts[k + 1][1]], [0, 1, 0]);
      tri([pts[0][0], y0, pts[0][1]], [pts[k][0], y0, pts[k][1]], [pts[k + 1][0], y0, pts[k + 1][1]], [0, -1, 0]);
    }
    pts.forEach((a, k) => {
      const c = pts[(k + 1) % pts.length]; let nx = c[1] - a[1], nz = -(c[0] - a[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (nx * ((a[0] + c[0]) / 2 - cx) + nz * ((a[1] + c[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      tri([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [nx, 0, nz]); tri([a[0], y0, a[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], [nx, 0, nz]);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g;
  };
  const bh = 0.030, ch = 0.011, nw = 0.0042, nz0 = -bh + 0.0115, PH = 0.008;     // front is -z; the notch runs from the front edge back to z = nz0
  const mirror = pts => pts.map(q => [-q[0], q[1]]);
  const rear = [[0, bh], [bh - ch, bh], [bh, bh - ch], [bh, nz0], [0, nz0]];        // right half of the body behind the notch line
  const lobe = [[nw, nz0], [bh, nz0], [bh, -bh + ch], [bh - ch, -bh], [nw, -bh]];   // right front lobe
  [rear, mirror(rear), lobe, mirror(lobe)].forEach(q => b.add(prism(q, 0, PH), plate));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    b.add(new THREE.CylinderGeometry(0.0030, 0.0030, 0.0002, 14).translate(sx * 0.0215, 0.0081, sz * 0.0215), C('#5b5e6a'));
    b.add(new THREE.CylinderGeometry(0.0017, 0.0017, 0.0002, 12).translate(sx * 0.0215, 0.0082, sz * 0.0215), C('#2a2c35'));
  });
  b.add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.006, 28).translate(0, 0.011, 0), C('#9a9ea8'));
  bx(b, 0.0100, 0.0034, 0.0002, 0, 0.0042, 0.0301, C('#b9bcc3'));         // USB-C on the back edge, painted flush
  bx(b, 0.0068, 0.0015, 0.0002, 0, 0.0042, 0.0302, dark);

  /* ---- head: an open-backed shell (top + two sides + front), hollow behind ---- */
  const h = new Builder();
  const s = new THREE.Shape(), r = 0.005;
  s.moveTo(-hw, T); s.lineTo(-hw, H - r); s.quadraticCurveTo(-hw, H, -hw + r, H); s.lineTo(hw - r, H); s.quadraticCurveTo(hw, H, hw, H - r);
  s.lineTo(hw, T); s.quadraticCurveTo(hw, 0, hw - T, 0); s.lineTo(hw - T, H - T); s.lineTo(-hw + T, H - T); s.lineTo(-hw + T, 0); s.quadraticCurveTo(-hw, 0, -hw, T);
  h.add(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -hd), shell);
  bx(h, W - 2 * T, H - T, 0.006, 0, (H - T) / 2, -hd + 0.003, shell);                       // front block behind the screen
  // the inside is in shade: dark liners on the walls and behind the servo
  bx(h, 0.0006, H - T - 0.001, D - 0.007, -hw + T + 0.0003, (H - T) / 2, 0.0035, inner);
  bx(h, 0.0006, H - T - 0.001, D - 0.007, hw - T - 0.0003, (H - T) / 2, 0.0035, inner);
  bx(h, W - 2 * T, 0.0006, D - 0.007, 0, H - T - 0.0003, 0.0035, inner);
  bx(h, W - 2 * T, H - T, 0.001, 0, (H - T) / 2, -hd + 0.0066, C('#1f2029'));
  // circuit board up top, with a blue part and a pale ribbon
  bx(h, W - 2 * T - 0.002, 0.013, D - 0.014, 0, H - T - 0.0075, 0.001, C('#262833'));
  bx(h, 0.0090, 0.0040, 0.002, -0.011, H - T - 0.0060, 0.0190, blue);
  bx(h, 0.0040, 0.0085, 0.0015, 0.0125, H - T - 0.0085, 0.0188, C('#d6d8dc'));
  bx(h, 0.0050, 0.0050, 0.0015, 0.0040, H - T - 0.0105, 0.0188, C('#3a3d49'));
  // servo housing set into the lower half
  bx(h, 0.0360, 0.0350, 0.028, 0, 0.0135, 0.0060, C('#a9adb5'));
  bx(h, 0.0420, 0.0075, 0.030, 0, -0.0005, 0.0050, C('#b3b7be'));
  bx(h, 0.0275, 0.0175, 0.002, 0, 0.0145, 0.0208, C('#565a64'));
  bx(h, 0.0215, 0.0070, 0.002, -0.0015, 0.0275, 0.0208, C('#c2c5cb'));
  bx(h, 0.0115, 0.0030, 0.0022, 0, 0.0038, 0.0208, blue);
  [-1, 1].forEach(sx => h.add(new THREE.CylinderGeometry(0.0019, 0.0019, 0.002, 10).rotateX(Math.PI / 2).translate(sx * 0.0125, -0.0005, 0.0206), C('#d7d9dd')));
  bx(h, 0.0020, 0.0030, 0.002, 0, -0.0008, 0.0207, new THREE.Color(1, .16, .12), 1.0);     // red LED
  [-1, 1].forEach(sx => h.add(new THREE.CylinderGeometry(0.0035, 0.0035, 0.006, 10).rotateZ(Math.PI / 2).translate(sx * 0.0205, 0.0245, 0.0080), C('#8e929c'))); // tilt axle stubs
  // Everything on the shell is painted flush (a hair above the surface, nothing sticks out), so it reads as one smooth block.
  const fz = f => hd - f * D, fy = f => H - f * H, E = 0.00012;
  const sd = (side, dz, dy, f, g, col, lift = 1) => bx(h, 0.0002, dy, dz, side * (hw + E * lift), fy(g), fz(f), col);
  const hole = (side, f, g, r, col, lift = 1) => h.add(new THREE.CylinderGeometry(r, r, 0.0002, 14).rotateZ(Math.PI / 2).translate(side * (hw + E * lift), fy(g), fz(f)), col);
  const seamC = C('#a7abb5'), holeC = C('#3f424d'), holeRim = C('#b9bdc5'), labelC = C('#f3f3f0');
  [-1, 1].forEach(side => {
    // three Lego pin holes in a horizontal row; same place on both sides, so they line up through the head
    [0.31, 0.435, 0.56].forEach(f => { hole(side, f, 0.27, 0.0034, holeRim, 1); hole(side, f, 0.27, 0.0026, holeC, 2); });
    sd(side, 0.0008, H * 0.93, 0.80, 0.5, seamC);                                   // seam between the two shells, an inset line
    sd(side, 0.0046, 0.0350, 0.71, 0.465, labelC);                                  // label strip with its little face icon
    const iy = side > 0 ? 0.755 : 0.175, dz = side > 0 ? 1 : -1;
    sd(side, 0.0036, 0.0042, 0.71, iy, dark, 2);
    [-1, 1].forEach(e => hole(side, 0.71 + e * 0.017, iy - 0.012 * dz * 0 - 0.008, 0.00035, labelC, 3));
    sd(side, 0.0016, 0.0004, 0.71, iy + 0.012, labelC, 3);
  });
  // right side (+x): button outline, USB-C, the red port
  sd(1, 0.0078, 0.0058, 0.895, 0.22, C('#a9adb6'));
  sd(1, 0.0062, 0.0042, 0.895, 0.22, shell, 2);
  sd(1, 0.0026, 0.0076, 0.895, 0.43, dark);
  sd(1, 0.0050, 0.0062, 0.900, 0.67, C('#b0463f'));
  // left side (-x): the speaker, a small staggered grid of dots
  for (let r0 = 0; r0 < 9; r0++) for (let c0 = 0; c0 < 4; c0++) {
    if ((r0 === 0 || r0 === 8) && (c0 === 0 || c0 === 3)) continue;
    hole(-1, 0.855 + (c0 - 1.5) * 0.034 + (r0 % 2 ? 0.017 : 0), 0.36 + r0 * 0.047, 0.00048, C('#5a5d68'));
  }
  // top: black port, a dot, blue port, painted flush
  bx(h, 0.0100, 0.0002, 0.0040, -0.0120, H + E, -hd + 0.0085, blue);
  bx(h, 0.0018, 0.0002, 0.0018, 0.0000, H + E, -hd + 0.0085, dark);
  bx(h, 0.0090, 0.0002, 0.0040, 0.0120, H + E, -hd + 0.0085, dark);
  // front: one rounded square of black glass inside a narrow grey rim; a faint camera and two dots near the bottom
  const ZF = -hd - 0.0006, dsc = (rx, ry) => new THREE.CylinderGeometry(1, 1, 0.0006, 16).rotateX(Math.PI / 2).scale(rx, ry, 1);
  const gw = hw - 0.0014, gh = H / 2 - 0.0014, gr = 0.0042, gs = new THREE.Shape();
  gs.moveTo(-gw + gr, -gh); gs.lineTo(gw - gr, -gh); gs.quadraticCurveTo(gw, -gh, gw, -gh + gr); gs.lineTo(gw, gh - gr); gs.quadraticCurveTo(gw, gh, gw - gr, gh);
  gs.lineTo(-gw + gr, gh); gs.quadraticCurveTo(-gw, gh, -gw, gh - gr); gs.lineTo(-gw, -gh + gr); gs.quadraticCurveTo(-gw, -gh, -gw + gr, -gh);
  h.add(new THREE.ShapeGeometry(gs, 6).rotateY(Math.PI).translate(0, H / 2, ZF), C('#15161d'), 1);   // flat black glass, not shaded by the ramp
  h.add(new THREE.TorusGeometry(0.0017, 0.0004, 6, 16).translate(0, 0.0062, ZF - 0.0003), C('#343743'));
  h.add(dsc(0.0009, 0.0009).translate(0, 0.0062, ZF - 0.0003), C('#23252f'));
  [-0.0062, -0.0080].forEach(x => h.add(dsc(0.00045, 0.00045).translate(x, 0.0062, ZF - 0.0003), C('#343743')));

  /* ---- optional arms: simplified white blocky arms hanging from the head sides ---- */
  if (o.arms) {
    const white = C('#e6e6e3'), whiteD = C('#c9cacc');
    [-1, 1].forEach(sx => {
      const x0 = sx * (hw + 0.0035);
      h.add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 16).rotateZ(Math.PI / 2).translate(x0, 0.024, 0), whiteD);        // shoulder hub
      h.add(rbox(0.011, 0.020, 0.012, 0.002).translate(x0 + sx * 0.008, 0.008, 0), white);                                    // upper arm
      h.add(rbox(0.013, 0.011, 0.014, 0.002).translate(x0 + sx * 0.010, -0.002, -0.001), whiteD);                             // elbow block
      h.add(rbox(0.011, 0.012, 0.018, 0.002).translate(x0 + sx * 0.010, -0.012, -0.006), white);                              // forearm, reaching forward
      h.add(rbox(0.013, 0.004, 0.010, 0.0015).translate(x0 + sx * 0.010, -0.004, -0.019), white);                             // claw, upper
      h.add(rbox(0.013, 0.004, 0.010, 0.0015).translate(x0 + sx * 0.010, -0.014, -0.019), white);                             // claw, lower
    });
  }

  const root = new THREE.Group(), head = new THREE.Group();
  root.name = 'StackChan'; head.name = 'StackChanHead';
  const baseMesh = b.mesh(gouache([0.17, 0.10, 0.02]));
  const headMesh = h.mesh(gouache([0.17, 0.15, 0.07], { HEADLED: 1 }));

  /* ---- LED light bars: one horizontal rounded bar on each side face, near the top, running front-to-back.
          A pale line when off, a soft glow when lit ---- */
  const lp = [], lbL = 0.0125, lbR = 0.0017, st = new THREE.Shape();
  st.moveTo(-lbL + lbR, -lbR); st.lineTo(lbL - lbR, -lbR); st.absarc(lbL - lbR, 0, lbR, -Math.PI / 2, Math.PI / 2, false); st.lineTo(-lbL + lbR, lbR); st.absarc(-lbL + lbR, 0, lbR, Math.PI / 2, Math.PI * 1.5, false);
  [-1, 1].forEach(sx => { const g = new THREE.ShapeGeometry(st, 6).rotateY(sx * Math.PI / 2).translate(sx * (hw + 0.0003), 0.0462, 0.0060).toNonIndexed(); lp.push(...g.attributes.position.array); });
  const ledGeo = new THREE.BufferGeometry(); ledGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const ledMesh = new THREE.Mesh(ledGeo, new THREE.ShaderMaterial({
    uniforms: { uLed: LED, uLedCol: LEDCOL }, transparent: true, depthWrite: false,
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform float uLed; uniform vec3 uLedCol;
      void main(){ vec3 c = mix(vec3(0.80, 0.82, 0.88), uLedCol * 1.55, uLed); ${OUT} gl_FragColor = vec4(c, mix(0.30, 1.0, uLed)); }`,
  }));
  ledMesh.frustumCulled = false; ledMesh.renderOrder = 4;

  /* ---- the face: an 80x60 pixel grid (two stacked: eyes as set / eyes closed for the blink) ---- */
  const cv = document.createElement('canvas'); cv.width = 80; cv.height = 120;
  const ctx = cv.getContext('2d');
  const faceTex = new THREE.CanvasTexture(cv);
  faceTex.magFilter = THREE.NearestFilter; faceTex.minFilter = THREE.LinearFilter; faceTex.generateMipmaps = false; faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceU = { tFace: { value: faceTex }, uClosed: { value: 0 }, uGain: { value: 0.98 } };
  const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.040, 0.030).rotateY(Math.PI), new THREE.ShaderMaterial({
    uniforms: faceU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D tFace; uniform float uClosed, uGain; varying vec2 vUv;
      void main(){ vec4 t = texture2D(tFace, vec2(vUv.x, vUv.y * 0.5 + 0.5 * (1.0 - uClosed))); if (t.a < 0.5) discard; vec3 c = t.rgb * uGain; ${OUT} gl_FragColor = vec4(c, 1.0); }`,
  }));
  faceMesh.position.set(0, 0.026, -hd - 0.0011); faceMesh.frustumCulled = false; faceMesh.renderOrder = 5; faceMesh.visible = !!o.faceVisible;

  head.position.y = 0.014; head.add(headMesh, ledMesh, faceMesh); root.add(baseMesh, head);
  root.scale.setScalar(o.scale);

  let face = null;
  const expr = { eyeL: 'open', eyeR: 'open', mouth: 'closed', browL: 'open', browR: 'open' };
  function drawFace() {
    ctx.clearRect(0, 0, 80, 120);
    if (!face) { faceTex.needsUpdate = true; return; }
    const sx = 80 / ((face.canvas && face.canvas.width) || 320), sy = 60 / ((face.canvas && face.canvas.height) || 240);
    const draw = (part, frame, oy) => {
      const p = face.parts[part]; if (!p || !p.frames) return;
      const f = p.frames[frame] || p.frames.open || p.frames.closed || Object.values(p.frames)[0]; if (!f) return;
      const px = decodeFrame(f.data), fw = f.w || 24, fh = f.h || 24, pal = f.palette || ['#FFFFFF'];
      const x0 = Math.round(p.pos.x * sx) - fw / 2, y0 = Math.round(p.pos.y * sy) - fh / 2 + oy;
      for (let i = 0; i < fw * fh && i < px.length; i++) if (px[i]) { ctx.fillStyle = pal[px[i] - 1] || pal[0]; ctx.fillRect(x0 + i % fw, y0 + Math.floor(i / fw), 1, 1); }
    };
    [0, 60].forEach((oy, k) => { for (const part of Object.keys(expr)) draw(part, k && (part === 'eyeL' || part === 'eyeR') ? 'closed' : expr[part], oy); });
    faceTex.needsUpdate = true;
  }
  function setFace(json) { face = json || null; drawFace(); }
  const ready = (typeof o.face === 'string')
    ? fetch(o.face).then(r => r.json()).then(j => { setFace(j); return api; }).catch(e => { console.warn('StackChan: face not loaded', e); return api; })
    : Promise.resolve().then(() => { setFace(o.face || null); return api; });

  /* ---- motion state ---- */
  const DEG = Math.PI / 180;
  const S = u => u <= 0 ? 0 : 1 - Math.exp(-5.5 * u) * Math.cos(4.2 * u);      // servo step: quick, ~3% overshoot, settles
  let now = 0, yawBase = 0, segs = [], pitch = 0, pitchSegs = [], pitchBase = 0;
  const evalSeg = (base, list, t) => list.reduce((a, g) => a + g.amp * S((t - g.t0) / g.dur), base);
  let blinkAuto = !!o.blink, blinkUntil = -1, blinkForce = null;
  let stripManual = 0, happyTarget = 0, happyLevel = 0;
  const happyCol = C(o.stripColor);

  const api = {
    object: root, head, ready, uniforms: U,
    /** Call every frame with absolute time in seconds (dt is derived if omitted). */
    update(t, dt) {
      if (dt === undefined) dt = Math.max(0, Math.min(0.1, t - now));
      now = t;
      head.rotation.set(evalSeg(pitchBase, pitchSegs, t), evalSeg(yawBase, segs, t), 0);
      const bl = (face && face.animation && face.animation.blink) || { interval: 4, duration: 180 };
      const auto = blinkAuto && ((t + 2) % bl.interval) < bl.duration / 1000;
      faceU.uClosed.value = blinkForce !== null ? (blinkForce ? 1 : 0) : (auto || t < blinkUntil ? 1 : 0);
      happyLevel += (happyTarget - happyLevel) * Math.min(1, dt * 2.6);
      LED.value = Math.max(stripManual, happyLevel * (0.86 + 0.14 * Math.sin(t * 2.3)));
    },
    /** Head yaw in degrees, instant. Positive = turns to ITS left (three.js +Y rotation). */
    setYaw(deg) { segs = []; yawBase = deg * DEG; head.rotation.y = yawBase; },
    getYaw() { return evalSeg(yawBase, segs, now) / DEG; },
    /** Servo-style turn: a quick step that stops ~5 degrees short, a held beat, then a small nudge onto the target. */
    turnTo(deg, { nudge = 5, hold = 0.83 } = {}) {
      const cur = evalSeg(yawBase, segs, now), d = deg * DEG - cur, sg = Math.sign(d) || 1, nd = nudge * DEG;
      yawBase = cur; segs = [];
      if (Math.abs(d) > nd * 1.6) { segs.push({ t0: now, dur: 0.42, amp: d - sg * nd }, { t0: now + 0.42 + hold, dur: 0.26, amp: sg * nd }); }
      else segs.push({ t0: now, dur: 0.3, amp: d });
    },
    /** Head pitch in degrees. Positive = looks up. Instant; pitchTo() steps like the servo. */
    setPitch(deg) { pitchSegs = []; pitchBase = deg * DEG; head.rotation.x = pitchBase; },
    pitchTo(deg) { const cur = evalSeg(pitchBase, pitchSegs, now); pitchBase = cur; pitchSegs = [{ t0: now, dur: 0.34, amp: deg * DEG - cur }]; },
    /** Blink control: setBlink(true|false) turns auto-blink on/off; blink() does one now; setEyesClosed(true|false|null) forces. */
    setBlink(on) { blinkAuto = !!on; },
    blink(durationMs = 180) { blinkUntil = now + durationMs / 1000; },
    setEyesClosed(v) { blinkForce = v === null || v === undefined ? null : !!v; },
    /** Face: replace the whole face JSON, or swap which frame each part shows, e.g. setExpression({ mouth: 'open' }). */
    setFace,
    setExpression(map) { Object.assign(expr, map); drawFace(); },
    setFaceVisible(v) { faceMesh.visible = !!v; },
    setFaceGain(g) { faceU.uGain.value = g; },
    /** Light strips: colour (any THREE.Color input) and intensity 0..1. Intensity 0 = the pale unlit line. */
    setStrips(colour, intensity = 1) { if (colour !== null && colour !== undefined) LEDCOL.value.set(colour); stripManual = intensity; },
    /** Happy: strips fade in pink and pulse gently until happy(false). */
    happy(on = true) { if (on) LEDCOL.value.copy(happyCol); happyTarget = on ? 1 : 0; },
    /** Put every mesh on a three.js layer (for hosts that render the robot in its own pass). */
    setLayer(n) { root.traverse(m => m.layers.set(n)); },
    dispose() { root.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); faceTex.dispose(); if (!hu.tBrush) U.tBrush.value.dispose(); },
  };
  return api;
}

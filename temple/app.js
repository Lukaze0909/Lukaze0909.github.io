(function () {
  // A small Daoist courtyard on a mountain top, above a sea of cloud.
  const canvas = document.getElementById('c');
  const caption = document.getElementById('cap');
  const card = document.getElementById('card');
  // mini-tool performance-budget 4-5: WebGL may be missing -> readable fallback, never a blank page
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    ['acts', 'wx', 'zoom', 'snd', 'joyBtn', 'nameChip'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    const h = document.getElementById('hint'); if (h) h.textContent = '这台设备暂时画不出山中道观（WebGL 不可用），换台手机再来看看吧';
    return;
  }
  let dprCap = Math.min(window.devicePixelRatio || 1, 1.25);   // budget: DPR <= 1.5, drawing buffer <= ~2M px; start at 1.25 (perf 11-11)
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // (perf 11-11: PCF, not PCFSoft)

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfd8de, 40, 75);
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 120);   // the whole-mountain view
  const eye = new THREE.PerspectiveCamera(55, 1, 0.05, 150);   // (far enough for the backdrop band from anywhere on the bigger island)                      // the close view behind you
  let activeCam = eye;
  camera.position.set(17, 14, 17);
  camera.lookAt(0, -0.6, 0);
  const world = new THREE.Group();
  scene.add(world);

  const hemi = new THREE.HemisphereLight(0xf2e6d2, 0x6b6a5c, 0.55);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xfff1d9, 1.0);
  sunLight.position.set(-9, 16, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);   // (perf 11-11: was 1536; the box now follows you, so 1024 stays sharp)
  Object.assign(sunLight.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });   // (re-aimed every frame, see aimShadow)
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.radius = 3;
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0xb8a890, 0.15));

  let seed = 2026;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // the 霞鹜文楷 subset (OFL) ships in the package; canvas text waits for it so cards and plaques get the brush hand
  const FONT = '"WenKai","Songti SC","STKaiti",serif';
  const fontReady = (document.fonts && document.fonts.load) ? document.fonts.load('48px "WenKai"').catch(() => null) : Promise.resolve();
  const sstep = (a, b, x) => { const q = Math.min(Math.max((x - a) / (b - a), 0), 1); return q * q * (3 - 2 * q); };
  const std = (color, rough, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough == null ? 0.85 : rough, metalness: 0 }, extra || {}));
  const rboxGeo = (w, h, d, r, seg) => {
    seg = seg || 4;
    const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const p = g.attributes.position;
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    const v = new THREE.Vector3(), inner = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      inner.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
      v.sub(inner);
      if (v.lengthSq() > 1e-9) v.setLength(r);
      v.add(inner);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const rbox = (w, h, d, r, mat, x, y, z, parent) => { const m = new THREE.Mesh(rboxGeo(w, h, d, r), mat); m.position.set(x, y, z); (parent || world).add(m); return m; };
  const hitBox = (w, h, d, x, y, z, parent, name) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(x, y, z); m.userData.tap = name; (parent || world).add(m); return m; };

  // ---------------- painted detail textures ----------------
  // drawn on canvases at load: no image files in the package, but the ground, stone, tiles and wood stop looking like flat plastic
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
  const canvasTex = (size, draw, rx, ry) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    draw(cv.getContext('2d'), size);
    const tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rx || 1, ry || 1); tx.anisotropy = maxAniso;
    return tx;
  };
  const tmpGreen = new THREE.Color();
  const gray = (v, a) => { const n = Math.max(0, Math.min(255, Math.round(v * 255))); return 'rgba(' + n + ',' + n + ',' + n + ',' + (a == null ? 1 : a) + ')'; };
  // grass: soft patches, then thousands of short blades leaning every which way
  const grassTex = canvasTex(256, (x, S) => {
    x.fillStyle = gray(0.86); x.fillRect(0, 0, S, S);
    for (let n = 0; n < 40; n++) { const cx = rnd() * S, cy = rnd() * S, r = 10 + rnd() * 30; for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) { x.fillStyle = gray(0.72 + rnd() * 0.3, 0.25); x.beginPath(); x.arc(cx + ox, cy + oy, r, 0, 7); x.fill(); } }
    x.lineCap = 'round';
    for (let n = 0; n < 2600; n++) {
      const px = rnd() * S, py = rnd() * S, len = 4 + rnd() * 7, a = -Math.PI / 2 + (rnd() - 0.5) * 1.3;
      x.strokeStyle = gray(0.6 + rnd() * 0.42, 0.9); x.lineWidth = 0.8 + rnd() * 1.1;
      for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) {
        if (px + ox < -12 || px + ox > S + 12 || py + oy < -12 || py + oy > S + 12) continue;
        x.beginPath(); x.moveTo(px + ox, py + oy); x.quadraticCurveTo(px + ox + Math.cos(a) * len * 0.5 + 1.5, py + oy + Math.sin(a) * len * 0.5, px + ox + Math.cos(a) * len, py + oy + Math.sin(a) * len); x.stroke();
      }
    }
  });
  // stone: staggered slabs with darker joints, each slab its own shade, with speckles
  const stoneTex = canvasTex(256, (x, S) => {
    x.fillStyle = gray(0.62); x.fillRect(0, 0, S, S);
    const rows = 6, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let cx = r % 2 ? -rh * 0.6 : 0;
      while (cx < S) {
        const w = rh * (0.9 + rnd() * 0.9);
        x.fillStyle = gray(0.84 + rnd() * 0.16); x.fillRect(cx + 1.5, r * rh + 1.5, w - 3, rh - 3);
        if (cx + w > S) { x.fillRect(cx + 1.5 - S, r * rh + 1.5, w - 3, rh - 3); }
        cx += w;
      }
    }
    for (let n = 0; n < 1800; n++) { x.fillStyle = gray(0.6 + rnd() * 0.45, 0.35); x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2); }
  });
  // roof tiles: rows of round tiles running down the slope, with the lap of each course
  const tileTex = canvasTex(128, (x, S) => {
    const g = x.createLinearGradient(0, 0, S, 0);
    g.addColorStop(0, gray(0.55)); g.addColorStop(0.3, gray(1)); g.addColorStop(0.55, gray(0.85)); g.addColorStop(1, gray(0.5));
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    for (let n = 0; n < 4; n++) { x.fillStyle = gray(0.45, 0.5); x.fillRect(0, n * S / 4, S, 3); }
  }, 56, 7);
  // wood: faint long grain for the lacquered pillars and beams
  const woodTex = canvasTex(128, (x, S) => {
    x.fillStyle = gray(0.93); x.fillRect(0, 0, S, S);
    for (let n = 0; n < 70; n++) { x.fillStyle = gray(0.8 + rnd() * 0.25, 0.5); x.fillRect(rnd() * S, 0, 0.6 + rnd() * 1.6, S); }
  });
  const speckTex = canvasTex(128, (x, S) => {
    x.fillStyle = gray(0.92); x.fillRect(0, 0, S, S);
    for (let n = 0; n < 900; n++) { x.fillStyle = gray(0.68 + rnd() * 0.4, 0.5); x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2.5, 1 + rnd() * 2.5); }
  });

  // ---------------- mountain top ----------------
  // 崽 11-10: the mountain top is bigger now (12 -> 20 units across) and everything has room to breathe:
  // a long stone stairway up from below the gate, a bigger courtyard and hall, a side path to the tea pines and a bamboo grove,
  // and a lookout terrace (观云台) at the right-hand edge.
  const N = 20, HALF = 10, UVK = N / 12;   // UVK keeps the ground photos the same size per metre as before
  const COURT = 0.6; // height of the flat courtyard
  const CCX = -1.2, CCZ = -1.9, CRX = 5.2, CRZ = 4.4;   // the courtyard: a rounded rectangle (superellipse), so the hall's back corners stay level
  const courtD = (x, z) => Math.pow(Math.pow(Math.abs(x - CCX) / CRX, 3) + Math.pow(Math.abs(z - CCZ) / CRZ, 3), 1 / 3);
  // the main hall (正殿): its centre, scale, and the footprint of its stone platform (local half-sizes)
  const HX = -1.4, HZ = -3.0, HS = 1.3, HW = 2.3, HD = 1.5, HTOP = 0.18;
  const HALL_Y = COURT + HTOP * HS;   // the floor of the hall
  const PS = 1.3;   // the pond is a little bigger too
  const PX = -2.2, PZ = 5.0, PONDY = 0.36, PRX = 1.4 * PS, PRZ = 1.12 * PS; // the pond (放生池) below the courtyard
  const pondD = (x, z) => Math.hypot((x - PX) / PRX, (z - PZ) / PRZ);
  // the stone stairway: from the courtyard's front-right corner down through the gate to the lower landing where you arrive
  const PATH = [[2.0, 0.9], [2.9, 1.75], [3.85, 2.6], [4.9, 3.5], [5.9, 4.25], [6.9, 4.95], [7.9, 5.75], [8.9, 6.6], [9.9, 7.5]];
  const START = [8.3, 6.1];   // where you open the game: on the stairway below the gate, facing up toward it
  // two footpaths up to the hill pavilion: from beside the tea table, and from behind the bell house along the ridge
  const PATHS_UP = [
    [[3.6, -2.4], [3.9, -3.6], [3.7, -5.4], [2.7, -7.0], [1.1, -8.1], [-0.8, -8.7], [-2.6, -8.6], [-3.9, -8.2]],
    [[-5.15, -3.2], [-5.12, -5.2], [-5.05, -6.95]],   // 崽 11-11: straight up the slope from the courtyard's left side, a stone stair, not a side-slope path
  ];
  // side paths: from the courtyard out past the well to the lookout terrace, and from the tea pines into the bamboo grove
  const LOOK = [8.35, -2.3], LOOK_RY = -0.12;   // the lookout terrace, its stone floor runs out toward the right-hand edge
  const BAMBOO = [6.6, -6.9];                   // the middle of the bamboo grove
  const PATHS_SIDE = [
    [[3.6, -1.0], [4.8, -1.15], [6.0, -1.55], [7.1, -2.0], [7.75, -2.25]],
    [[4.3, -4.9], [5.2, -5.6], [5.9, -6.4], [6.5, -6.95], [7.2, -7.3]],
  ];
  const segD = (x, z, P) => {
    let best = 9;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], vx = bx - ax, vz = bz - az;
      const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      best = Math.min(best, Math.hypot(x - ax - u * vx, z - az - u * vz));
    }
    return best;
  };
  const upD = (x, z) => Math.min(segD(x, z, PATHS_UP[0]), segD(x, z, PATHS_UP[1]), segD(x, z, PATHS_SIDE[0]), segD(x, z, PATHS_SIDE[1]));
  const pathD = (x, z) => segD(x, z, PATH);
  const H00 = (x, z) => {
    let h = 0.55 + 0.25 * Math.sin(x * 0.45) + 0.2 * Math.sin(z * 0.4 + 1) + 0.12 * Math.sin((x + z) * 0.9);
    h += 2.6 * sstep(-1.5, -12, x + z * 0.6);         // the peak rises behind, up to the pavilion
    h -= 1.55 * sstep(3.4, 11.5, 0.7 * x + 0.7 * z);   // falls away toward the front-right corner: the stairway goes down there
    const flat = 1 - sstep(0.82, 1.32, courtD(x, z)); // a levelled courtyard, easing into the slopes round it
    h = h * (1 - flat) + COURT * flat;
    const pf = 1 - sstep(0.95, 1.45, pondD(x, z));     // a shallow level basin for the pond
    return h * (1 - pf) + PONDY * pf;
  };
  // the lookout terrace sits on a little levelled shelf at the edge
  const LOOK_H = H00(LOOK[0], LOOK[1]) + 0.05;
  const H0 = (x, z) => { const lf = 1 - sstep(1.25, 1.9, Math.hypot((x - LOOK[0]) / 1.25, (z - LOOK[1]) / 1.0)); return H00(x, z) * (1 - lf) + LOOK_H * lf; };
  // a small level terrace up the hill behind the hall, for the pavilion (崽 11-08)
  const TER = [-5.0, -7.8], TER_H = H0(-5.0, -7.8);   // the very top of the hill, higher than the bell house (崽 11-08)
  // 崽 11-14: the 斋堂 (dining hall) stands behind the main hall, as in a real temple, on a small levelled yard of its own;
  // a short stone path leaves the hill footpath and comes round the hall's right-hand end to its door. (The island is 20 across
  // since 11-10, so it fits without growing the map.)
  const ZT = [-0.4, -6.9], ZT_H = H0(ZT[0], ZT[1]), ZT_FRONT = [ZT[0], ZT[1] + 1.12];
  // 0.5.0 (Ada 2026-11-15): the 斋堂 meals, the 斋饭图鉴, the vending machine and everything bought from it (drinks, pet treats,
  // 油纸伞, 平安符) and the 小道童 eating there are finished only as a preview; this release ships without them. false = the 斋堂
  // is a closed building (tap: walk to the door, one line), the machine and its pad are not in the scene, nothing can be
  // bought, an umbrella/charm/treat already in storage is not shown or used. true = everything as in the ?v=9 preview.
  const VERSION = '0.6.1';   // (nothing on screen shows it; __daoguan.version, and the number typed into redapp when it's sent for review)
  const ZHAI_OPEN = true;
  const VEND = [ZT[0] + 1.455, ZT[1]], SHOP_STAND = [ZT[0] + 1.96, ZT[1] - 0.06];   // 自动贩卖机: against the 斋堂's east wall, facing out; and where you stand to use it (崽 11-15)
  const PATH_ZT = [[3.8, -4.4], [2.9, -4.75], [1.9, -5.45], [ZT[0], ZT[1] + 1.08]];
  const H = (x, z) => {
    const tf = 1 - sstep(0.95, 1.4, Math.hypot(x - TER[0], z - TER[1])), zf = 1 - sstep(1.0, 1.55, Math.max(Math.abs(x - ZT[0]) / 1.75, Math.abs(z - ZT[1])));
    const h = H0(x, z) * (1 - zf) + ZT_H * zf; return h * (1 - tf) + TER_H * tf;
  };
  const SEG = 120;   // (perf 11-11: was 150)
  const tGeo = new THREE.PlaneGeometry(N, N, SEG, SEG);
  tGeo.rotateX(-Math.PI / 2);
  const tp = tGeo.attributes.position;
  const tcol = new Float32Array(tp.count * 3), tstone = new Float32Array(tp.count * 4);
  const c = new THREE.Color();
  const C_G1 = new THREE.Color(0x3f5f34), C_G2 = new THREE.Color(0x667a3e), C_ROCK = new THREE.Color(0x7d7a70);
  // the lawn colour anywhere (the land beyond the edge uses this too, so the seam doesn't show)
  const lawnColor = (x, z, h, out) => {
    const noise = 0.5 + 0.5 * Math.sin(x * 2.7 + Math.sin(z * 2.1) * 2) * Math.cos(z * 2.3 - x);
    out.copy(C_G1).lerp(C_G2, noise * 0.35);
    return out.lerp(C_ROCK, sstep(1.4, 2.4, h) * 0.2);   // a little rock showing on the high ground
  };
  for (let n = 0; n < tp.count; n++) {
    const x = tp.getX(n), z = tp.getZ(n), h = H(x, z);
    tp.setY(n, h);
    lawnColor(x, z, h, c);
    const d = courtD(x, z), lk = 1 - sstep(0.95, 1.08, Math.max(Math.abs((x - LOOK[0]) * Math.cos(LOOK_RY) - (z - LOOK[1]) * Math.sin(LOOK_RY)) / 1.15, Math.abs((x - LOOK[0]) * Math.sin(LOOK_RY) + (z - LOOK[1]) * Math.cos(LOOK_RY)) / 0.85));
    c.lerp(new THREE.Color(0xb8b2a4), Math.max(1 - sstep(0.85, 1.0, d), lk));  // stone-paved courtyard and lookout
    c.lerp(new THREE.Color(0xa9a291), (1 - sstep(0.2, 0.34, pathD(x, z))) * 0.85); // stone path down from the courtyard
    const pd = pondD(x, z);
    c.lerp(new THREE.Color(0xa59d8b), sstep(0.7, 0.92, pd) * (1 - sstep(1.0, 1.2, pd)) * 0.9); // stone rim
    c.lerp(new THREE.Color(0x4f5a4a), 1 - sstep(0.7, 0.85, pd));  // pond bed
    const pdist = pathD(x, z);
    tstone[n * 4] = Math.max(1 - sstep(0.85, 1.0, d), lk, sstep(0.7, 0.92, pd) * (1 - sstep(1.0, 1.2, pd)) * 0.9);   // paved courtyard, lookout, pond rim
    tstone[n * 4 + 1] = Math.max(1 - sstep(0.2, 0.34, pdist), (1 - sstep(0.13, 0.24, Math.min(upD(x, z), segD(x, z, PATH_ZT)))) * 0.9);         // cobbled path, and the narrower footpaths up the hill
    // fallen leaves and bare earth: a ring round the courtyard, along the path edges, under the pines, in patches
    tstone[n * 4 + 2] = 0;   // bare earth / leaf litter retired: all lawn (崽: too yellow, too patchy)
    tstone[n * 4 + 3] = 1 - sstep(0.7, 0.85, pd) * 0 - (1 - sstep(0.7, 0.85, pd));   // no photo on the pond bed
    tcol[n * 3] = c.r; tcol[n * 3 + 1] = c.g; tcol[n * 3 + 2] = c.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tGeo.setAttribute('mats', new THREE.BufferAttribute(tstone, 4));
  tGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  // grass texture where it's grass, stone slabs where it's paved, blended by a per-vertex weight
  // photographs of real ground (Poly Haven, CC0) blended by per-vertex weights; the painted canvases stand in until they load
  const photoU = {
    tGrass: { value: grassTex }, tLeaves: { value: grassTex }, tStone: { value: stoneTex }, tCobble: { value: stoneTex },
    gLum: { value: 0.86 }, photoOn: { value: 0 },
  };
  terrainMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, photoU);
    sh.vertexShader = 'attribute vec4 mats;\nvarying vec4 vMats;\nvarying vec2 vDetail;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMats = mats; vDetail = uv;');
    sh.fragmentShader = 'uniform sampler2D tGrass;\nuniform sampler2D tLeaves;\nuniform sampler2D tStone;\nuniform sampler2D tCobble;\nuniform float gLum;\nuniform float photoOn;\nvarying vec4 vMats;\nvarying vec2 vDetail;\n'
      + 'vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }\n'
      + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        ' vec3 vc = diffuseColor.rgb;',
        ' vec3 g = lin3(texture2D(tGrass, vDetail * ' + (16 * UVK).toFixed(2) + ').rgb);',
        ' float gl = dot(g, vec3(0.2126, 0.7152, 0.0722)) / gLum;',
        ' vec3 lawn = vc * mix(1.0, gl, 0.7 * photoOn + 0.3);',
        ' vec3 lv = lin3(texture2D(tLeaves, vDetail * ' + (11 * UVK).toFixed(2) + ').rgb) * 0.85;',
        ' vec3 cb = lin3(texture2D(tCobble, vDetail * ' + (13 * UVK).toFixed(2) + ').rgb) * 1.15;',
        ' vec3 st = lin3(texture2D(tStone, vDetail * ' + (7 * UVK).toFixed(2) + ').rgb) * 1.7;',
        ' vec3 col = lawn;',
        ' col = mix(col, mix(vc * gl, lv, photoOn), clamp(vMats.z, 0.0, 1.0));',
        ' col = mix(col, mix(vc * 1.1, cb, photoOn), clamp(vMats.y, 0.0, 1.0));',
        ' col = mix(col, mix(vc * 1.1, st, photoOn), clamp(vMats.x, 0.0, 1.0));',
        ' diffuseColor.rgb = mix(vc, col, clamp(vMats.w, 0.0, 1.0));',
      ].join('\n'));
  };
  const texLoader = new THREE.TextureLoader();
  const photoTex = (name, rx, ry, onLoad) => texLoader.load('taoist-tex/' + name + '.jpg', (tx) => {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = maxAniso; tx.repeat.set(rx || 1, ry || 1);
    if (onLoad) onLoad(tx);
  });
  let photosIn = 0;
  const photoReady = () => { if (++photosIn === 4) { photoU.gLum.value = 0.242; photoU.photoOn.value = 1; } };
  photoTex('grass', 1, 1, (tx) => { photoU.tGrass.value = tx; photoReady(); });
  photoTex('leaves', 1, 1, (tx) => { photoU.tLeaves.value = tx; photoReady(); });
  photoTex('stone', 1, 1, (tx) => { photoU.tStone.value = tx; photoReady(); });
  photoTex('cobble', 1, 1, (tx) => { photoU.tCobble.value = tx; photoReady(); });
  // the same photographs on roof tiles, pine bark and boulders
  const photoOnto = (mat, name, rx, ry, tint) => photoTex(name, rx, ry, (tx) => {
    tx.encoding = THREE.sRGBEncoding; mat.map = tx; mat.color.setHex(tint).convertSRGBToLinear(); mat.needsUpdate = true;
  });
  const terrain = new THREE.Mesh(tGeo, terrainMat);
  terrain.receiveShadow = true;
  world.add(terrain);
  // (standing grass tufts retired 11-08: the photo lawn reads as real on its own; the standing cards looked plastic)

  const skirts = [];
  const BOTTOM = -2.6;
  const strata = [[0, 0x3d4a2e], [-0.2, 0x5a4a36], [-0.6, 0x7a6a56], [-1.0, 0x8f877a], [-1.4, 0x6a655d], [-1.9, 0x7e776c], [BOTTOM, 0x4a4743]];
  const skirt = (ax, az, bx, bz) => {
    const steps = 150, pos = [], col = [], idx = [];
    for (let n = 0; n <= steps; n++) {
      const q = n / steps, x = ax + (bx - ax) * q, z = az + (bz - az) * q;
      const top = H(x, z);
      strata.forEach((L, r) => {
        let y;
        if (r === 0) y = top;
        else if (r === strata.length - 1) y = BOTTOM;
        else y = Math.min(top - 0.04 * r, L[0] + 0.1 * Math.sin(q * 13 + r * 2.1) + 0.05 * Math.sin(q * 37 + r));
        pos.push(x, y, z);
        c.setHex(L[1]);
        col.push(c.r, c.g, c.b);
      });
      if (n < steps) for (let r = 0; r < strata.length - 1; r++) { const a = n * strata.length + r, b = a + strata.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    world.add(m); skirts.push(m);
  };
  skirt(-HALF, HALF, HALF, HALF); skirt(HALF, HALF, HALF, -HALF); skirt(HALF, -HALF, -HALF, -HALF); skirt(-HALF, -HALF, -HALF, HALF);

  // ---------------- the land beyond (only in the close view) ----------------
  // up close the mountain doesn't end in a cliff: the lawn rolls on out to the forest. You can't walk there
  // (the edge you can reach is invisible), but you can look.
  const outerH = (x, z) => {
    const cx = Math.max(-HALF, Math.min(HALF, x)), cz = Math.max(-HALF, Math.min(HALF, z)), out = Math.hypot(x - cx, z - cz);
    const e = H(cx, cz);
    if (out <= 0) { const din = HALF - Math.max(Math.abs(x), Math.abs(z)); return e - 0.06 * sstep(0, 0.6, din) - 4 * sstep(0.6, 1.2, din); }   // meets the edge exactly, then drops well under the island (its coarse mesh poked up through steep ground)
    const roll = 0.6 * Math.sin(x * 0.23 + 1.3) * Math.cos(z * 0.19 - 0.4) + 0.35 * Math.sin(x * 0.51 - z * 0.37) - 0.06 * out * out / (1 + out * 0.05);   // falls away like a hilltop, so you look out over the land
    return e + (roll - e) * sstep(0, 9, out);
  };
  const oGeo = new THREE.PlaneGeometry(76, 76, 96, 96);
  oGeo.rotateX(-Math.PI / 2);
  {
    const op = oGeo.attributes.position, ouv = oGeo.attributes.uv, ocol = new Float32Array(op.count * 3), ost = new Float32Array(op.count * 4);
    for (let n = 0; n < op.count; n++) {
      const x = op.getX(n), z = op.getZ(n);
      op.setY(n, outerH(x, z));
      ouv.setXY(n, (x + HALF) / N, (HALF - z) / N);
      // start from exactly the island's colour at the nearest edge point, and drift to the open lawn further out
      const cx = Math.max(-HALF, Math.min(HALF, x)), cz = Math.max(-HALF, Math.min(HALF, z)), out = Math.hypot(x - cx, z - cz);
      lawnColor(cx, cz, H(cx, cz), c);
      const noise = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.8 - x * 0.3);
      lawnColor(x, z, -9, tmpGreen); tmpGreen.lerp(C_G2, noise * 0.3);
      c.lerp(tmpGreen, sstep(0, 5, out));
      ost[n * 4 + 2] = 0; ost[n * 4 + 3] = 1;
      ocol[n * 3] = c.r; ocol[n * 3 + 1] = c.g; ocol[n * 3 + 2] = c.b;
    }
    oGeo.setAttribute('color', new THREE.BufferAttribute(ocol, 3));
    oGeo.setAttribute('mats', new THREE.BufferAttribute(ost, 4));
    oGeo.computeVertexNormals();
  }
  const outerLand = new THREE.Mesh(oGeo, terrainMat);
  outerLand.receiveShadow = true; outerLand.visible = false;
  world.add(outerLand);
  // scattered pines out on the slopes
  const outerTrees = new THREE.Group(); outerTrees.visible = false; world.add(outerTrees);
  {
    const trunkM = std(0x5a3f2a, 0.9), crownM = std(0x355a3c, 0.9);
    const crownG = new THREE.ConeGeometry(0.9, 2.4, 7), trunkG = new THREE.CylinderGeometry(0.1, 0.14, 0.9, 6);
    const PT = 70, crowns = new THREE.InstancedMesh(crownG, crownM, PT * 2), trunks = new THREE.InstancedMesh(trunkG, trunkM, PT);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let k = 0;
    for (let n = 0; n < PT; n++) {
      let x, z, tries = 0;
      do { const a = rnd() * Math.PI * 2, R = 9 + rnd() * 22; x = Math.cos(a) * R; z = Math.sin(a) * R; tries++; } while (Math.max(Math.abs(x), Math.abs(z)) < HALF + 2.2 && tries < 20);
      const s0 = 0.8 + rnd() * 0.9, y = outerH(x, z);
      ps.set(x, y + 0.4 * s0, z); sc.set(s0, s0, s0); mtx.compose(ps, q, sc); trunks.setMatrixAt(n, mtx);
      ps.set(x, y + 1.6 * s0, z); mtx.compose(ps, q, sc); crowns.setMatrixAt(k++, mtx);
      ps.set(x, y + 2.5 * s0, z); sc.set(s0 * 0.7, s0 * 0.75, s0 * 0.7); mtx.compose(ps, q, sc); crowns.setMatrixAt(k++, mtx);
    }
    crowns.castShadow = trunks.castShadow = false;
    outerTrees.add(crowns, trunks);
  }

  // ---------------- materials ----------------
  const red = std(0x96402e, 0.7, { map: woodTex }), redDark = std(0x6a2a1e, 0.75, { map: woodTex }), roofTile = std(0x4a4f57, 0.8, { map: tileTex }), roofRidge = std(0x3a3e45, 0.8);
  const wallWhite = std(0xe8e0d0, 0.9, { map: speckTex }), stone = std(0xb3ab9c, 0.95, { map: speckTex }), stoneDark = std(0x8a8376, 0.95, { map: speckTex }), bronze = std(0x7a6040, 0.45, { metalness: 0.6 });
  const wood = std(0x6b4a30, 0.85), gold = std(0xc9a24a, 0.4, { metalness: 0.5 });
  photoOnto(wood, 'darkwood', 1, 1, 0xf0e0d0); photoOnto(redDark, 'lacquer', 1, 1, 0xffa088);

  // a Chinese hip roof with upturned eaves
  const roof = (w, d, h, parent, y) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4), roofTile);
    body.scale.set(w * 0.72, h, d * 0.72);
    body.position.y = y + h / 2;
    g.add(body);
    const eave = new THREE.Mesh(rboxGeo(w + 0.25, 0.07, d + 0.25, 0.03), roofTile);
    eave.position.y = y + 0.02;
    g.add(eave);
    const ridge = new THREE.Mesh(rboxGeo(w * 0.42, 0.09, 0.12, 0.04), roofRidge);
    ridge.position.y = y + h + 0.02;
    g.add(ridge);
    [-1, 1].forEach((s) => {
      const end = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 10), roofRidge);
      end.position.set(s * w * 0.21, y + h + 0.13, 0);
      end.rotation.z = -s * 0.5;
      g.add(end);
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((q) => {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.38, 10), roofTile);
      tip.position.set(q[0] * (w / 2 + 0.12), y + 0.1, q[1] * (d / 2 + 0.12));
      tip.rotation.set(q[1] * 0.85, 0, -q[0] * 0.85);
      g.add(tip);
    });
    parent.add(g);
    return g;
  };
  const pillar = (x, z, h, parent, y0) => {
    y0 = y0 == null ? 0.12 : y0;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, h, 18), red);
    p.position.set(x, h / 2 + y0, z);
    parent.add(p);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 18), stone);
    base.position.set(x, y0 + 0.02, z);
    parent.add(base);
  };

  // main hall (崽 11-10: longer, wider, taller — five bays, a raised stone platform and a double roof)
  const hall = new THREE.Group();
  hall.position.set(HX, COURT, HZ);
  hall.scale.setScalar(HS);
  world.add(hall);
  rbox(2 * HW + 0.24, 0.16, 2 * HD + 0.24, 0.04, stoneDark, 0, -0.04, 0, hall);         // the plinth under the platform
  rbox(2 * HW, 0.36, 2 * HD, 0.05, stone, 0, 0.0, 0, hall);                                // the platform: its top is HTOP
  // three broad steps down the front
  [0.12, 0.065, 0.012].forEach((top, k) => rbox(1.9 - k * 0.0, top + 0.12, 0.2, 0.025, stone, 0, (top - 0.12) / 2, HD + 0.1 + k * 0.18, hall));
  const HCOLS = [-1.95, -1.17, -0.39, 0.39, 1.17, 1.95], HFZ = 1.05, HBZ = -1.15, HPH = 1.45;
  HCOLS.forEach((x) => { pillar(x, HFZ, HPH, hall, HTOP); pillar(x, HBZ, HPH, hall, HTOP); });
  [-1.95, 1.95].forEach((x) => pillar(x, -0.05, HPH, hall, HTOP));
  const beamY = HTOP + HPH + 0.06;
  rbox(4.15, 0.14, 0.2, 0.03, red, 0, beamY, HFZ, hall);
  rbox(4.15, 0.14, 0.2, 0.03, red, 0, beamY, HBZ, hall);
  [-1.95, 1.95].forEach((x) => rbox(0.2, 0.14, 2.4, 0.03, red, x, beamY, -0.05, hall));
  // a carved lintel band between the front pillars, so the front reads as a facade even though it's open
  rbox(4.1, 0.1, 0.06, 0.02, redDark, 0, beamY - 0.16, HFZ + 0.02, hall);
  // the back wall, and along it a wide raised altar platform (神台) — room for three seated figures side by side later (崽 11-10)
  rbox(3.95, 1.42, 0.07, 0.02, wallWhite, 0, HTOP + 0.71, HBZ - 0.03, hall);
  rbox(3.95, 0.12, 0.09, 0.02, redDark, 0, HTOP + 0.06, HBZ - 0.03, hall);
  const dais = new THREE.Group(); dais.position.set(0, HTOP, -0.84); hall.add(dais);
  const daisMat = std(0x8a4a32, 0.6, { map: woodTex });
  rbox(3.3, 0.3, 0.5, 0.03, daisMat, 0, 0.15, 0, dais);
  rbox(3.4, 0.05, 0.56, 0.02, daisMat, 0, 0.32, 0, dais);
  rbox(3.32, 0.04, 0.02, 0.01, gold, 0, 0.27, 0.255, dais);   // a thin gilt edge along its front
  dais.traverse((o) => { if (o.isMesh) o.userData.tap = 'dais'; });
  // plaque over the door
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = 256; plaqueCanvas.height = 96;
  const pc = plaqueCanvas.getContext('2d');
  const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
  const drawPlaque = () => {
    pc.fillStyle = '#1f2a3a'; pc.fillRect(0, 0, 256, 96);
    pc.strokeStyle = '#c9a24a'; pc.lineWidth = 6; pc.strokeRect(5, 5, 246, 86);
    pc.fillStyle = '#d9b45a'; pc.font = '58px ' + FONT; pc.textAlign = 'center'; pc.textBaseline = 'middle';
    pc.fillText('清 静', 128, 52);
    plaqueTex.needsUpdate = true;
  };
  drawPlaque(); fontReady.then(drawPlaque);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.27), new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.6 }));
  plaque.position.set(0, beamY + 0.3, HFZ + 0.12);
  hall.add(plaque);
  // a couplet hung on the two middle front pillars
  const couplet = (text, x) => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 320; const x2 = cv.getContext('2d');
    const draw = () => { x2.fillStyle = '#2a3326'; x2.fillRect(0, 0, 64, 320); x2.strokeStyle = '#b89a52'; x2.lineWidth = 3; x2.strokeRect(4, 4, 56, 312); x2.fillStyle = '#e2cf98'; x2.font = '44px ' + FONT; x2.textAlign = 'center'; x2.textBaseline = 'middle'; text.split('').forEach((ch, k) => x2.fillText(ch, 32, 46 + k * 76)); tx.needsUpdate = true; };
    const tx = new THREE.CanvasTexture(cv); draw(); fontReady.then(draw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.65), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 }));
    m.position.set(x, HTOP + 0.95, HFZ + 0.09); m.userData.tap = 'couplet'; hall.add(m);
  };
  couplet('道法自然', -0.39); couplet('上善若水', 0.39);
  // a double roof (重檐): a broad lower skirt of eaves, a short drum, and the main hip roof on top
  const hallRoof = new THREE.Group(); hall.add(hallRoof);
  roof(4.9, 3.4, 0.42, hallRoof, beamY + 0.05);
  rbox(3.55, 0.36, 2.25, 0.03, red, 0, beamY + 0.42, -0.05, hallRoof);
  rbox(3.62, 0.06, 2.32, 0.02, redDark, 0, beamY + 0.27, -0.05, hallRoof);
  roof(3.9, 2.55, 0.85, hallRoof, beamY + 0.6);
  const hallHit = null;   // the hall is open now: you click straight on what's inside
  // the front of the hall (front pillars, beam, lintel, couplets, plaque): stepped aside while you're inside, so the 三清 can be seen
  const hallFront = hall.children.filter((o) => o.isMesh && o.position.z > HFZ - 0.1 && o.position.z < HD && o.position.y > HTOP - 0.01);
  // the inside of the hall
  const inside = new THREE.Group();
  hall.add(inside);
  const IY = HTOP + 0.005;   // the floor inside
  const hallFloorMat = std(0x8a6a4a, 0.9);
  rbox(4.0, 0.015, 2.3, 0.005, hallFloorMat, 0, IY, -0.05, inside); // wooden floor
  photoOnto(hallFloorMat, 'floor', 4, 2.3, 0xfff0dc);
  const daoCanvas = document.createElement('canvas');
  daoCanvas.width = 256; daoCanvas.height = 384;
  const dc = daoCanvas.getContext('2d');
  dc.fillStyle = '#efe6d2'; dc.fillRect(0, 0, 256, 384);
  dc.fillStyle = '#7a5a3a'; dc.fillRect(0, 0, 256, 18); dc.fillRect(0, 366, 256, 18);
  {
    const cx = 128, cy = 196, R = 92;
    dc.fillStyle = '#e6dcc6'; dc.beginPath(); dc.arc(cx, cy, R + 14, 0, 7); dc.fill();
    dc.strokeStyle = '#7a5a3a'; dc.lineWidth = 3; dc.beginPath(); dc.arc(cx, cy, R + 14, 0, 7); dc.stroke();
    // eight short trigram marks around the circle
    for (let n = 0; n < 8; n++) {
      const a = n / 8 * Math.PI * 2 - Math.PI / 2;
      dc.save(); dc.translate(cx + Math.cos(a) * (R + 30), cy + Math.sin(a) * (R + 30)); dc.rotate(a + Math.PI / 2);
      dc.fillStyle = '#3a2e22';
      for (let k = 0; k < 3; k++) { const broken = (n >> k) & 1; if (broken) { dc.fillRect(-11, -9 + k * 7, 9, 4); dc.fillRect(2, -9 + k * 7, 9, 4); } else dc.fillRect(-11, -9 + k * 7, 22, 4); }
      dc.restore();
    }
    dc.fillStyle = '#f4efe4'; dc.beginPath(); dc.arc(cx, cy, R, 0, 7); dc.fill();
    dc.fillStyle = '#1e1a16'; dc.beginPath(); dc.arc(cx, cy, R, -Math.PI / 2, Math.PI / 2); dc.fill();
    dc.beginPath(); dc.arc(cx, cy + R / 2, R / 2, 0, 7); dc.fill();
    dc.fillStyle = '#f4efe4'; dc.beginPath(); dc.arc(cx, cy - R / 2, R / 2, 0, 7); dc.fill();
    dc.beginPath(); dc.arc(cx, cy + R / 2, R / 7, 0, 7); dc.fill();
    dc.fillStyle = '#1e1a16'; dc.beginPath(); dc.arc(cx, cy - R / 2, R / 7, 0, 7); dc.fill();
    dc.strokeStyle = '#1e1a16'; dc.lineWidth = 2; dc.beginPath(); dc.arc(cx, cy, R, 0, 7); dc.stroke();
  }
  // the taiji hangs high on the back wall, above the altar platform
  const daoScroll = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.63), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(daoCanvas), roughness: 0.8 }));
  daoScroll.position.set(0, HTOP + 1.12, HBZ + 0.015);
  daoScroll.userData.tap = 'dao';
  inside.add(daoScroll);
  // the offering table (供桌) in front of the altar platform, with the ever-burning lamps and a small burner
  const altar = new THREE.Group(); altar.position.set(0, IY, -0.3); inside.add(altar);
  rbox(1.5, 0.06, 0.34, 0.02, daisMat, 0, 0.38, 0, altar);
  rbox(1.5, 0.3, 0.02, 0.01, daisMat, 0, 0.22, 0.16, altar);   // a front apron
  [[-0.68, -0.13], [0.68, -0.13], [-0.68, 0.13], [0.68, 0.13]].forEach((l) => rbox(0.05, 0.36, 0.05, 0.01, daisMat, l[0], 0.18, l[1], altar));
  const miniBurner = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.07, 16), bronze); miniBurner.position.set(0, 0.45, 0); altar.add(miniBurner);
  const lampGlows = [];
  [-0.5, 0.5].forEach((x) => {
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.1, 12), bronze); lp.position.set(x, 0.46, 0); altar.add(lp);
  });
  altar.traverse((o) => { if (o.isMesh) o.userData.tap = 'altar'; });
  const putuanMat = std(0xb08a3a, 0.9);
  const putuans = [-0.5, 0, 0.5].map((x) => {
    const pu = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.05, 20), putuanMat);
    pu.position.set(x, IY + 0.03, 0.3);
    pu.userData.tap = 'putuan';
    inside.add(pu);
    return pu;
  });
  const shelf = new THREE.Group(); shelf.position.set(1.62, IY, -0.55); shelf.rotation.y = -0.35; inside.add(shelf);
  rbox(0.34, 0.6, 0.18, 0.015, wood, 0, 0.3, 0, shelf);
  for (let r = 0; r < 3; r++) for (let n = 0; n < 3; n++) {
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10), std(0xd8c48a, 0.8));
    sl.rotation.z = Math.PI / 2; sl.position.set(-0.09 + n * 0.09, 0.12 + r * 0.18, 0.06); shelf.add(sl);
  }
  shelf.traverse((o) => { if (o.isMesh) o.userData.tap = 'slips'; });
  // ---------------- 三清 on the altar platform (崽 11-11): 道德天尊 · 元始天尊 · 灵宝天尊, seated on thrones ----------------
  // the same soft rounded style as everything else: gilded robes, crowns, beards, a halo behind each head
  // 崽 11-11: "素" — now they're gilded and coloured. Gold is real metal lit by a small baked environment (a warm room gradient,
  // made once with PMREM), with a warm rim glow so it shines in the dim hall; each 天尊 has his own robe colour with gold 祥云.
  const envTex = (() => {
    const es = new THREE.Scene(), eg = new THREE.SphereGeometry(10, 24, 12), ec = new Float32Array(eg.attributes.position.count * 3), cc = new THREE.Color();
    for (let i = 0; i < eg.attributes.position.count; i++) {
      const y = eg.attributes.position.getY(i) / 10;   // warm bright above, dark lacquer red below, a pale band at eye height (the open front)
      cc.setRGB(0.32, 0.16, 0.1).lerp(new THREE.Color(1.0, 0.9, 0.72), Math.max(0, y) * 0.9).lerp(new THREE.Color(1.2, 1.15, 1.05), Math.exp(-y * y * 18) * 0.6);
      ec[i * 3] = cc.r; ec[i * 3 + 1] = cc.g; ec[i * 3 + 2] = cc.b;
    }
    eg.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    es.add(new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(es, 0.02); pm.dispose(); eg.dispose();
    return rt.texture;
  })();
  // a warm rim (fresnel) on top of the lighting, so gold and lacquer glow at their edges
  const withRim = (m, col, k) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uRim = { value: new THREE.Color(col).convertSRGBToLinear().multiplyScalar(k) };
      sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uRim * pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.5);');
    };
    m.customProgramCacheKey = () => 'rim' + col + k;
    return m;
  };
  const metal = (col, rough, metalness, rimK) => withRim(std(col, rough, { metalness, envMap: envTex, envMapIntensity: 1.0 }), 0xffc878, rimK);
  // v0.3: a faint hammered texture in the gold (colour and roughness both), so it reads as metal leaf rather than plastic
  const giltTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 64, 64);
    for (let n = 0; n < 260; n++) { const v = 200 + Math.floor(Math.random() * 55); x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',.55)'; x.beginPath(); x.arc(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 3, 0, 7); x.fill(); }
    for (let n = 0; n < 18; n++) { x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, Math.random() * 64, 64, 1); }
    const t3 = new THREE.CanvasTexture(c); t3.wrapS = t3.wrapT = THREE.RepeatWrapping; t3.repeat.set(3, 3); return t3;
  })();
  const gilt = metal(0xe2b54e, 0.36, 0.82, 0.5), giltDark = metal(0xc08a2c, 0.4, 0.8, 0.38);
  [gilt, giltDark].forEach((m) => { m.roughnessMap = giltTex; m.map = giltTex; });
  const godSkin = withRim(std(0xfdeee4, 0.45, { envMap: envTex, envMapIntensity: 0.35 }), 0xffe0d0, 0.25);
  const throneMat = withRim(std(0xa8261c, 0.28, { metalness: 0.1, envMap: envTex, envMapIntensity: 0.8 }), 0xff9070, 0.3);
  // 祥云 embroidery: gold cloud scrolls on the robe colour (one small texture per robe)
  const cloudRobe = (base, trim) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, 128, 128);
    const g = x.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = trim; x.lineWidth = 2.4; x.lineCap = 'round';
    const cloud = (cx, cy, r) => { x.beginPath(); x.arc(cx, cy, r, Math.PI * 0.2, Math.PI * 1.9); x.stroke(); x.beginPath(); x.arc(cx + r * 1.15, cy + r * 0.2, r * 0.7, Math.PI, Math.PI * 2.6); x.stroke(); x.beginPath(); x.arc(cx - r * 1.05, cy + r * 0.3, r * 0.6, Math.PI * 0.6, Math.PI * 1.9); x.stroke(); x.beginPath(); x.moveTo(cx - r * 1.8, cy + r * 0.9); x.quadraticCurveTo(cx, cy + r * 1.5, cx + r * 1.9, cy + r * 0.8); x.stroke(); };
    [[30, 30, 9], [94, 40, 8], [62, 86, 10], [18, 104, 7], [110, 108, 8]].forEach((q) => cloud(q[0], q[1], q[2]));
    for (let k = 0; k < 6; k++) { const fx = 10 + k * 22 + (k % 2) * 6, fg = x.createLinearGradient(fx - 7, 0, fx + 7, 0); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, 'rgba(0,0,0,.16)'); fg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = fg; x.fillRect(fx - 7, 0, 14, 128); x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(fx + 6, 0, 3, 128); }   // soft folds
    x.fillStyle = trim; x.fillRect(0, 0, 128, 3); x.fillRect(0, 125, 128, 3);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(2, 2); return tx;
  };
  const robeMat = (base, trim) => { const m = withRim(std(0xffffff, 0.45, { metalness: 0.15, map: cloudRobe(base, trim), envMap: envTex, envMapIntensity: 0.6 }), 0xffd28a, 0.35); m.userData.lin = 1; return m; };
  const ROBES = {
    sq_yuanshi: { robe: robeMat('#b0261c', '#f0c35a'), inner: metal(0x1f6b62, 0.4, 0.2, 0.2) },     // 元始: vermilion, a teal sash
    sq_lingbao: { robe: robeMat('#1f6f6a', '#f0c35a'), inner: metal(0xa8261c, 0.4, 0.2, 0.2) },     // 灵宝: 青 blue-green, a red sash
    sq_daode: { robe: robeMat('#c98f2e', '#fff0b8'), inner: metal(0x24407a, 0.4, 0.2, 0.2) },       // 道德: ochre gold, a deep blue sash
  };
  const jewelMats = [0xd8283a, 0x1f9a5a, 0x2a5ad8].map((c) => std(c, 0.15, { metalness: 0.3, emissive: c, emissiveIntensity: 0.35, envMap: envTex }));
  // the halo (背光): a layered disc, gold at the centre through orange to a soft red edge, and a soft glow behind it
  const haloTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,240,190,0.95)'); g.addColorStop(0.45, 'rgba(255,205,110,0.9)'); g.addColorStop(0.72, 'rgba(240,140,70,0.75)'); g.addColorStop(0.9, 'rgba(200,70,50,0.55)'); g.addColorStop(1, 'rgba(200,70,50,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(255,236,170,.9)'; x.lineWidth = 2; [40, 52].forEach((r) => { x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); });
    const t2 = new THREE.CanvasTexture(c); t2.encoding = THREE.sRGBEncoding; return t2;
  })();
  const haloGlowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }); haloMat.userData.lin = 1;
  const godFace = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.scale(2, 2);
    const ck = x.createRadialGradient(30, 74, 1, 30, 74, 16); ck.addColorStop(0, 'rgba(240,120,120,.5)'); ck.addColorStop(1, 'rgba(240,120,120,0)'); x.fillStyle = ck; x.fillRect(10, 58, 40, 32);
    const ck2 = x.createRadialGradient(98, 74, 1, 98, 74, 16); ck2.addColorStop(0, 'rgba(240,120,120,.5)'); ck2.addColorStop(1, 'rgba(240,120,120,0)'); x.fillStyle = ck2; x.fillRect(78, 58, 40, 32);   // soft rosy cheeks
    x.strokeStyle = '#3a2a22'; x.lineCap = 'round';
    for (let k = 0; k < 4; k++) { x.lineWidth = 1.2; x.beginPath(); x.moveTo(24 + k, 49 - k * 0.6); x.quadraticCurveTo(38, 41 - k * 0.4, 54 - k * 0.5, 48); x.moveTo(74 + k * 0.5, 48); x.quadraticCurveTo(90, 41 - k * 0.4, 104 - k, 49 - k * 0.6); x.stroke(); }   // long brows, drawn in hairs
    x.lineWidth = 3.4; x.beginPath(); x.arc(40, 64, 9, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); x.beginPath(); x.arc(88, 64, 9, Math.PI * 1.15, Math.PI * 1.85); x.stroke();   // gentle closed, smiling eyes
    x.lineWidth = 1; x.strokeStyle = 'rgba(58,42,34,.45)'; x.beginPath(); x.arc(40, 62, 11, Math.PI * 1.2, Math.PI * 1.8); x.stroke(); x.beginPath(); x.arc(88, 62, 11, Math.PI * 1.2, Math.PI * 1.8); x.stroke();   // eyelids
    x.strokeStyle = 'rgba(150,90,70,.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(63, 66); x.quadraticCurveTo(60, 74, 64, 76); x.stroke();   // a hint of a nose
    x.fillStyle = '#d0403a'; x.beginPath(); x.arc(64, 32, 3.2, 0, 7); x.fill(); x.fillStyle = 'rgba(255,220,160,.8)'; x.beginPath(); x.arc(64, 32, 1.2, 0, 7); x.fill();   // a small mark on the brow
    x.fillStyle = '#c8604e'; x.beginPath(); x.moveTo(58, 85); x.quadraticCurveTo(64, 90, 70, 85); x.quadraticCurveTo(64, 87, 58, 85); x.fill();   // a small calm smile
    const t2 = new THREE.CanvasTexture(c); t2.anisotropy = maxAniso; return t2;
  })();
  const SANQING = [], haloGlows = [];
  const seatedGod = (lx, s, opt) => {
    const robeM = ROBES[opt.tap].robe, inner = ROBES[opt.tap].inner;
    const g = new THREE.Group(); g.position.set(lx, HTOP + 0.345, -0.86); g.scale.setScalar(s); inside.add(g);
    // the throne
    rbox(0.64, 0.16, 0.42, 0.03, throneMat, 0, 0.08, 0, g);
    rbox(0.68, 0.62, 0.06, 0.03, throneMat, 0, 0.4, -0.19, g);
    rbox(0.72, 0.05, 0.09, 0.02, gilt, 0, 0.73, -0.19, g);
    [-1, 1].forEach((sd) => { rbox(0.06, 0.14, 0.36, 0.02, throneMat, sd * 0.31, 0.23, 0.0, g); rbox(0.07, 0.03, 0.38, 0.01, gilt, sd * 0.31, 0.31, 0.0, g); });
    rbox(0.66, 0.02, 0.02, 0.005, gilt, 0, 0.155, 0.21, g);
    // robe: knees, a front drape, the body
    rbox(0.5, 0.14, 0.32, 0.065, robeM, 0, 0.23, 0.07, g);
    rbox(0.44, 0.17, 0.06, 0.03, robeM, 0, 0.12, 0.215, g);
    rbox(0.45, 0.02, 0.065, 0.008, gilt, 0, 0.04, 0.215, g);   // a gold hem
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.36, 20), robeM); body.position.set(0, 0.45, -0.03); body.scale.z = 0.78; g.add(body);
    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.035, 20), inner); sash.position.set(0, 0.36, -0.025); sash.scale.z = 0.8; g.add(sash);
    [-1, 1].forEach((sd) => { const cl = rbox(0.022, 0.15, 0.02, 0.008, inner, sd * 0.035, 0.55, 0.075, g); cl.rotation.z = -sd * 0.5; });
    // big sleeves hanging from the shoulders, hands meeting in front
    [-1, 1].forEach((sd) => {
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 0.27, 14), robeM); sl.position.set(sd * 0.17, 0.43, 0.07); sl.rotation.set(0.75, 0, sd * 0.35); g.add(sl);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 16), gilt); cuff.position.set(sd * 0.115, 0.37, 0.16); cuff.rotation.set(0.75 + Math.PI / 2, 0, sd * 0.35); g.add(cuff);
    });
    const hands = [-1, 1].map((sd) => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), godSkin); h.position.set(sd * 0.055, 0.42, 0.17); g.add(h); return h; });
    // head, face, hair, beard, crown
    const head = new THREE.Group(); head.position.set(0, 0.72, 0.0); g.add(head);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), godSkin));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: godFace, transparent: true, depthWrite: false })); face.position.set(0, 0.0, 0.1); head.add(face);
    const hairMat = opt.white ? withRim(std(0xf6f3ec, 0.32, { envMap: envTex, envMapIntensity: 0.5 }), 0xffffff, 0.2) : withRim(std(0x1c1a1a, 0.3, { metalness: 0.2, envMap: envTex, envMapIntensity: 0.6 }), 0x8a6a50, 0.25);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat); hair.rotation.x = -0.45; hair.position.set(0, 0.008, -0.01); head.add(hair);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.055, opt.white ? 0.24 : 0.17, 12), hairMat); beard.rotation.x = Math.PI; beard.position.set(0, opt.white ? -0.15 : -0.12, 0.075); head.add(beard);
    [-1, 1].forEach((sd) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.08, 6), hairMat); m.rotation.z = sd * 1.2; m.position.set(sd * 0.035, -0.045, 0.095); head.add(m); });
    [-1, 1].forEach((sd) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), godSkin); e.scale.set(0.5, 1.2, 0.6); e.position.set(sd * 0.103, -0.01, 0); head.add(e); });
    const crown = new THREE.Group(); crown.position.set(0, 0.1, -0.005); head.add(crown);
    const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.065, 0.06, 16), gilt); crown.add(cb);
    const lotusTop = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), gilt); lotusTop.position.y = 0.03; crown.add(lotusTop);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 6), giltDark); pin.rotation.z = Math.PI / 2; pin.position.y = 0.035; crown.add(pin);
    [[0, 0.0, 0.062, 0], [-0.045, 0.0, 0.042, 1], [0.045, 0.0, 0.042, 2]].forEach((q) => { const gem = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), jewelMats[q[3]]); gem.position.set(q[0], q[1], q[2]); crown.add(gem); });
    // the halo behind the head
    const halo = new THREE.Mesh(new THREE.CircleGeometry(0.22, 40), haloMat); halo.position.set(0, 0.74, -0.13); g.add(halo);
    const hg = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloGlowTex, color: 0xffc070, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); hg.scale.set(0.75, 0.75, 1); hg.position.set(0, 0.72, -0.15); g.add(hg); haloGlows.push(hg);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.009, 6, 40), gilt); rim.position.copy(halo.position); g.add(rim);
    // what each one holds
    if (opt.holds === 'fan') {
      const fan = new THREE.Group(); fan.position.set(0.1, 0.5, 0.18); fan.rotation.set(0, 0, -0.35); g.add(fan);
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20, Math.PI / 2 - 0.75, 1.5), std(0xf2ece0, 0.6, { side: THREE.DoubleSide })); leaf.position.y = 0.02; fan.add(leaf);
      const hdl = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), giltDark); hdl.position.y = -0.03; fan.add(hdl);
      hands[1].position.set(0.1, 0.45, 0.17);
    } else if (opt.holds === 'pearl') {
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 14), std(0xf6f0e0, 0.2, { emissive: 0x8a6a30 })); pearl.position.set(0, 0.47, 0.18); g.add(pearl);
      hands[0].position.set(-0.05, 0.43, 0.18); hands[1].position.set(0.05, 0.43, 0.18);
    } else {
      const crv = new THREE.CatmullRomCurve3([[-0.08, 0.38, 0.17], [0.0, 0.45, 0.19], [0.07, 0.53, 0.17], [0.1, 0.6, 0.15]].map((q) => new THREE.Vector3(q[0], q[1], q[2])));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(crv, 16, 0.011, 6), std(0x6f9a82, 0.35)));
      const rhead = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), std(0x6f9a82, 0.35)); rhead.scale.set(1.2, 0.8, 0.6); rhead.position.set(0.11, 0.62, 0.15); g.add(rhead);
      hands[0].position.set(-0.06, 0.41, 0.17); hands[1].position.set(0.03, 0.47, 0.18);
    }
    g.traverse((o) => { if (o.isMesh) o.userData.tap = opt.tap; });
    SANQING.push(g);
    return g;
  };
  // viewer's left to right: 道德天尊 (white hair, a fan), 元始天尊 in the middle (the 混元宝珠), 灵宝天尊 (a 如意)
  seatedGod(-1.12, 1.0, { holds: 'fan', white: true, tap: 'sq_daode' });
  seatedGod(0, 1.1, { holds: 'pearl', tap: 'sq_yuanshi' });
  seatedGod(1.12, 1.0, { holds: 'ruyi', tap: 'sq_lingbao' });
  // candles, incense and fruit on the offering table
  const altarFlames = [];
  [-0.32, 0.32].forEach((x) => {
    const cdl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.14, 12), std(0xb8322a, 0.5)); cdl.position.set(x, 0.48, 0.02); altar.add(cdl);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.02, 12), bronze); stand.position.set(x, 0.42, 0.02); altar.add(stand);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 })); fl.scale.y = 1.8; fl.position.set(x, 0.575, 0.02); altar.add(fl); altarFlames.push(fl);
  });
  [-0.04, 0, 0.04].forEach((x) => { const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 5), std(0x7a3a24, 0.8)); s2.position.set(x, 0.53, 0); s2.rotation.z = x * 2; altar.add(s2); });
  const altarSmoke = [];
  [-0.16, 0.16].forEach((x) => {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.015, 16), std(0xe8e2d4, 0.4)); plate.position.set(x, 0.418, 0.06); altar.add(plate);
    [[0, 0], [-0.025, 0.02], [0.025, 0.02], [0, 0.045]].forEach((q, k) => { const pc2 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), std(k % 2 ? 0xf0b088 : 0xe8a07a, 0.6)); pc2.position.set(x + q[0], 0.44 + (k === 3 ? 0.025 : 0), 0.06 + q[1] - 0.02); altar.add(pc2); });
  });
  // the taiji moves to the side of the back wall, with a calligraphy scroll on the other side
  daoScroll.scale.setScalar(0.72); daoScroll.position.set(-1.7, HTOP + 0.98, HBZ + 0.015);
  {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 192; const x = cv.getContext('2d');
    const draw = () => { x.fillStyle = '#efe6d2'; x.fillRect(0, 0, 128, 192); x.fillStyle = '#7a5a3a'; x.fillRect(0, 0, 128, 9); x.fillRect(0, 183, 128, 9); x.fillStyle = '#2b2a26'; x.font = '96px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('道', 64, 100); tx.needsUpdate = true; };
    const tx = new THREE.CanvasTexture(cv); draw(); fontReady.then(draw);
    const sc2 = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * 0.72, 0.63 * 0.72), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8 })); sc2.position.set(1.7, HTOP + 0.98, HBZ + 0.015); sc2.userData.tap = 'daoChar'; inside.add(sc2);
  }
  // the 功德箱: a lacquered donation box in front of the altar, a slot in its lid
  const gdBox = new THREE.Group(); gdBox.position.set(1.0, IY, 0.12); inside.add(gdBox);
  rbox(0.36, 0.3, 0.24, 0.02, throneMat, 0, 0.15, 0, gdBox);
  rbox(0.38, 0.03, 0.26, 0.01, gilt, 0, 0.31, 0, gdBox);
  rbox(0.16, 0.01, 0.025, 0.004, std(0x1a1410, 0.8), 0, 0.327, 0, gdBox);
  {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const x = cv.getContext('2d');
    const draw = () => { x.fillStyle = '#7a2e22'; x.fillRect(0, 0, 128, 96); x.strokeStyle = '#d9b45a'; x.lineWidth = 4; x.strokeRect(6, 6, 116, 84); x.fillStyle = '#e8c86a'; x.font = '44px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('功德', 64, 50); tx.needsUpdate = true; };
    const tx = new THREE.CanvasTexture(cv); draw(); fontReady.then(draw);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.225), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6 })); lab.position.set(0, 0.15, 0.122); gdBox.add(lab);
  }
  gdBox.traverse((o) => { if (o.isMesh) o.userData.tap = 'gdBox'; });
  inside.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // gate (山门)
  const gate = new THREE.Group();
  const GATE = [4.9, 3.5], GATE_RY = Math.atan2(5.9 - 3.85, 4.25 - 2.6), GATE_S = 1.2;   // across the stairway, partway up — you walk through it into the temple
  gate.position.set(GATE[0], H(GATE[0], GATE[1]), GATE[1]);
  gate.rotation.y = GATE_RY; gate.scale.setScalar(GATE_S);
  world.add(gate);
  [-0.6, 0.6].forEach((x) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.4, 16), red); p.position.set(x, 0.7, 0); gate.add(p); });
  rbox(1.5, 0.12, 0.16, 0.03, red, 0, 1.25, 0, gate);
  rbox(1.6, 0.1, 0.16, 0.03, redDark, 0, 1.45, 0, gate);
  roof(1.7, 0.45, 0.28, gate, 1.5);
  hitBox(1.6, 1.8, 0.5, 0, 0.9, 0, gate, 'gate');


  // incense burner (香炉)
  const burner = new THREE.Group();
  burner.position.set(HX, COURT, 0.55);   // on the central axis, well out in front of the hall steps (room to stand and offer incense)
  world.add(burner);
  const pts = [[0.02, 0], [0.26, 0.02], [0.3, 0.12], [0.28, 0.3], [0.22, 0.36], [0.26, 0.4], [0.24, 0.42]].map((p) => new THREE.Vector2(p[0], p[1]));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), bronze);
  bowl.position.y = 0.16;
  burner.add(bowl);
  [0, 2.09, 4.19].forEach((a) => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.2, 10), bronze); leg.position.set(Math.cos(a) * 0.2, 0.08, Math.sin(a) * 0.2); burner.add(leg); });
  [[-1, 0], [1, 0]].forEach((q) => { const ear = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), bronze); ear.position.set(q[0] * 0.3, 0.6, 0); ear.rotation.y = Math.PI / 2; burner.add(ear); });
  const sticks = [];
  [-0.06, 0, 0.06].forEach((x) => {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6), std(0x7a3a24, 0.8));
    s.position.set(x, 0.72, 0);
    burner.add(s);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a2a }));
    ember.position.set(x, 0.9, 0);
    burner.add(ember);
    sticks.push(ember);
  });
  hitBox(0.8, 1.0, 0.8, 0, 0.5, 0, burner, 'burner');

  // bell pavilion with a bronze bell (钟/磬)
  const bellHouse = new THREE.Group();
  const BELL = [-5.3, 0.3];
  const BELL_RY = 0.5, BELL_S = 1.15, BELL_TOP = H(BELL[0], BELL[1]) + 0.13 * BELL_S;
  bellHouse.position.set(BELL[0], H(BELL[0], BELL[1]), BELL[1]);
  bellHouse.rotation.y = BELL_RY;
  bellHouse.scale.setScalar(BELL_S);
  world.add(bellHouse);
  rbox(1.18, 1.2, 1.18, 0.04, stoneDark, 0, -0.55, 0, bellHouse);   // stone plinth so the pavilion sits on the slope
  rbox(1.2, 0.14, 1.2, 0.04, stone, 0, 0.06, 0, bellHouse);
  // 崽 11-10: two stone steps up onto the platform on the courtyard side, so you can stand beside the bell
  [[0.7, 0.07], [0.88, 0.0]].forEach((q) => { const st = rbox(0.2, 0.7, 0.7, 0.03, stone, q[0], q[1] - 0.35, 0, bellHouse); st.userData.tap = 'bellStep'; });
  const bellLocal = (x, z) => { const dx = x - BELL[0], dz = z - BELL[1], c2 = Math.cos(BELL_RY), s2 = Math.sin(BELL_RY); return [(dx * c2 - dz * s2) / BELL_S, (dx * s2 + dz * c2) / BELL_S]; };
  const bellWorld = (lx, lz) => { const c2 = Math.cos(BELL_RY), s2 = Math.sin(BELL_RY); return [BELL[0] + (lx * c2 + lz * s2) * BELL_S, BELL[1] + (-lx * s2 + lz * c2) * BELL_S]; };
  const BELL_STAND = bellWorld(0.12, 0.36), BELL_FOOT = bellWorld(1.25, 0), BELL_LIP = bellWorld(0.45, 0);   // beside the bell; the foot and the top of the steps
  // the ground you stand on: the hall's raised floor (with its front steps), the bell platform (with its steps), else the land
  const onHall = (x, z) => Math.abs((x - HX) / HS) < HW && Math.abs((z - HZ) / HS) < HD;
  const onBell = (x, z) => { const b = bellLocal(x, z); return Math.abs(b[0]) < 0.62 && Math.abs(b[1]) < 0.62; };
  const groundAt = (x, z) => {
    const hx = (x - HX) / HS, hz = (z - HZ) / HS;
    if (Math.abs(hx) < HW && Math.abs(hz) < HD) return HALL_Y;
    if (Math.abs(hx) < 0.95 && hz >= HD && hz < HD + 0.62) return HALL_Y + (COURT - HALL_Y) * (hz - HD) / 0.62;
    const b = bellLocal(x, z);
    if (Math.abs(b[0]) < 0.62 && Math.abs(b[1]) < 0.62) return BELL_TOP;
    if (b[0] >= 0.62 && b[0] < 1.0 && Math.abs(b[1]) < 0.36) { const g = H(x, z); return BELL_TOP + (g - BELL_TOP) * (b[0] - 0.62) / 0.38; }
    return H(x, z);
  };
  [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach((p) => pillar(p[0], p[1], 1.25, bellHouse));
  roof(1.3, 1.3, 0.55, bellHouse, 1.4);
  rbox(0.95, 0.08, 0.08, 0.03, wood, 0, 1.3, 0, bellHouse);
  const bellPts = [[0.0, 0.42], [0.06, 0.42], [0.1, 0.38], [0.13, 0.25], [0.16, 0.1], [0.22, 0.0], [0.2, -0.02]].map((p) => new THREE.Vector2(p[0], p[1]));
  const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 32), std(0x8a6a3c, 0.35, { metalness: 0.75, side: THREE.DoubleSide, emissive: 0x2a1a08 }));
  bell.position.y = 0.82;
  bellHouse.add(bell);
  const mallet = rbox(0.5, 0.06, 0.06, 0.03, wood, 0.35, 1.0, 0, bellHouse);
  hitBox(1.2, 1.6, 1.2, 0, 0.8, 0, bellHouse, 'bell');

  // lot table with a bamboo tube (签筒)
  const lots = new THREE.Group();
  lots.position.set(1.05, COURT, 0.15);   // (moved into the hall below)
  lots.rotation.y = -0.4;
  world.add(lots);
  rbox(0.7, 0.06, 0.42, 0.03, redDark, 0, 0.5, 0, lots);
  [[-0.28, -0.15], [0.28, -0.15], [-0.28, 0.15], [0.28, 0.15]].forEach((p) => rbox(0.05, 0.5, 0.05, 0.02, redDark, p[0], 0.25, p[1], lots));
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.32, 20, 1, true), std(0x9c8a4e, 0.6, { side: THREE.DoubleSide }));
  tube.position.set(0, 0.69, 0);
  lots.add(tube);
  const lotSticks = [];
  for (let n = 0; n < 9; n++) {
    const s = rbox(0.018, 0.4, 0.008, 0.004, std(0xd9c27a, 0.6), Math.cos(n) * 0.04, 0.78, Math.sin(n * 1.7) * 0.04, lots);
    s.rotation.set((rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
    lotSticks.push(s);
  }
  hitBox(0.8, 1.1, 0.6, 0, 0.55, 0, lots, 'lots');

  // tea table under a pine (煮茶)
  const tea = new THREE.Group();
  const TEA_AT = [4.35, -4.3];
  tea.position.set(TEA_AT[0], H(TEA_AT[0], TEA_AT[1]), TEA_AT[1]);
  world.add(tea);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.12, 24), stone);
  tableTop.position.y = 0.4;
  tea.add(tableTop);
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.35, 16), stoneDark);
  tableLeg.position.y = 0.17;
  tea.add(tableLeg);
  [0, 1.6, 3.2, 4.8].forEach((a) => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.25, 16), stone); st.position.set(Math.cos(a) * 0.7, 0.12, Math.sin(a) * 0.7); tea.add(st); });
  const potPts = [[0, 0], [0.09, 0.01], [0.12, 0.06], [0.11, 0.12], [0.06, 0.15], [0.03, 0.17], [0.04, 0.19]].map((p) => new THREE.Vector2(p[0], p[1]));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 24), std(0x7a4a32, 0.5));
  pot.position.set(0, 0.46, 0); pot.scale.setScalar(0.68);
  tea.add(pot);
  [[0.22, 0.1], [-0.18, 0.18], [0.05, -0.22]].forEach((p) => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.05, 14), std(0xe8e2d4, 0.4)); cup.position.set(p[0], 0.485, p[1]); tea.add(cup); });
  hitBox(1.6, 0.9, 1.6, 0, 0.4, 0, tea, 'tea');

  // stone lanterns
  const lanternLights = [];
  const lantern = (x, z) => {
    const g = new THREE.Group();
    g.position.set(x, H(x, z), z);
    world.add(g);
    rbox(0.26, 0.08, 0.26, 0.03, stone, 0, 0.04, 0, g);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 12), stone);
    post.position.y = 0.29; g.add(post);
    rbox(0.24, 0.2, 0.24, 0.04, stone, 0, 0.6, 0, g);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.25), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
    glow.position.y = 0.6; g.add(glow);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 4, 1, false, Math.PI / 4), stone);
    cap.position.y = 0.78; g.add(cap);
    lanternLights.push(glow);
    return g;
  };
  const LANTERNS_AT = [[HX - 1.7, 0.75], [HX + 1.7, 0.75], [HX - 2.6, -0.55], [HX + 2.6, -0.55], [2.35, 1.95], [3.25, 1.05]];
  const lanterns = LANTERNS_AT.map((p) => lantern(p[0], p[1]));

  // ---------------- trees (崽 11-10: the old pines were stacked green discs) ----------------
  // Built like the plane tree in our film: real branching wood (one swept, tapering tube per limb), and the foliage made of
  // thousands of small painted cards — needle tufts for the pines, scale sprays for the cypresses, leaf sprays for the
  // broadleaf trees and the bamboo — each card its own shade, all lit together as one soft rounded crown, and stirring in the
  // wind in the shader. One instanced mesh per kind of foliage + one mesh for all the wood: a handful of draw calls in all.
  const pines = [];   // (the old per-tree sway list; the foliage sways in its shader now)
  const barkMat = std(0x5a4636, 0.95);
  const TREES_AT = [];   // [x, z, trunk radius, kind]: for walking round them and for knowing which tree you tapped
  const AUTUMN_AT = [];
  const windU = { value: 0 };
  const mulb = (a) => () => { a = (a + 0x6D2B79F5) | 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const woodGeos = [];
  // one continuous tapering tube along a smooth curve through the points
  const tubeGeo = (pts, r0, r1, radial, per) => {
    const curve = new THREE.CatmullRomCurve3(pts), NS = Math.max(3, (pts.length - 1) * per), L = curve.getLength();
    const fr = curve.computeFrenetFrames(NS, false), pos = [], uv = [], idx = [], pt = new THREE.Vector3();
    for (let i = 0; i <= NS; i++) {
      const u = i / NS; curve.getPointAt(u, pt);
      const r = (r0 + (r1 - r0) * Math.pow(u, 0.8)) * (i === NS ? 0.45 : 1), Nn = fr.normals[i], Bn = fr.binormals[i];
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * Math.PI * 2, c2 = Math.cos(a) * r, s2 = Math.sin(a) * r;
        pos.push(pt.x + Nn.x * c2 + Bn.x * s2, pt.y + Nn.y * c2 + Bn.y * s2, pt.z + Nn.z * c2 + Bn.z * s2); uv.push(j / radial, u * L * 1.6);
      }
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    woodGeos.push(g); return g;
  };
  const mergeGeo = (list) => {
    let nv = 0, ni = 0; list.forEach((g) => { nv += g.attributes.position.count; ni += g.index.count; });
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let ov = 0, oi = 0;
    list.forEach((g) => {
      pos.set(g.attributes.position.array, ov * 3); nrm.set(g.attributes.normal.array, ov * 3); uv.set(g.attributes.uv.array, ov * 2);
      const a = g.index.array; for (let k = 0; k < a.length; k++) idx[oi + k] = a[k] + ov;
      oi += a.length; ov += g.attributes.position.count;
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); return g;
  };
  // painted cards: grey value = paint (the per-card colour multiplies it), alpha = the shape. A soft darker core keeps a
  // tuft solid when it's far away and the thin strokes have faded out of the small mipmaps.
  const cardTex = (draw) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    x.clearRect(0, 0, 128, 128); x.lineCap = 'round'; x.lineJoin = 'round'; draw(x, 128);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = maxAniso; return tx;
  };
  const core = (x, cx, cy, rx, ry, v) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, 1); g.addColorStop(0, gray(v, 0.95)); g.addColorStop(0.7, gray(v, 0.75)); g.addColorStop(1, gray(v, 0)); x.save(); x.translate(cx, cy); x.scale(rx, ry); x.translate(-cx, -cy); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 1, 0, 7); x.fill(); x.restore(); };
  // a pine shoot: a short twig with needles fanning out all along it and a bushy tuft at the end
  const needleTex = cardTex((x) => {
    core(x, 64, 74, 34, 44, 0.42);
    x.strokeStyle = gray(0.4); x.lineWidth = 3.5; x.beginPath(); x.moveTo(64, 127); x.quadraticCurveTo(62, 95, 64, 58); x.stroke();
    for (let n = 0; n < 170; n++) {
      const al = Math.pow(rnd(), 0.6), cy = 124 - al * 64, side = rnd() < 0.5 ? -1 : 1;
      const a = -Math.PI / 2 + side * (0.35 + rnd() * 1.05), len = 14 + rnd() * 24 * (0.55 + al * 0.6);
      x.strokeStyle = gray(0.5 + rnd() * 0.5); x.lineWidth = 1.7 + rnd() * 1.3;
      const sx = 64 + (rnd() - 0.5) * 4;
      x.beginPath(); x.moveTo(sx, cy); x.quadraticCurveTo(sx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.5 - 3, sx + Math.cos(a) * len, cy + Math.sin(a) * len); x.stroke();
    }
    for (let n = 0; n < 70; n++) { const a = -Math.PI / 2 + (rnd() - 0.5) * 2.8, len = 16 + rnd() * 34; x.strokeStyle = gray(0.62 + rnd() * 0.38); x.lineWidth = 1.6 + rnd() * 1.2; x.beginPath(); x.moveTo(64, 60); x.quadraticCurveTo(64 + Math.cos(a) * len * 0.5, 58 + Math.sin(a) * len * 0.5, 64 + Math.cos(a) * len, 60 + Math.sin(a) * len); x.stroke(); }
  });
  // a cypress spray (柏): flat fronds of tiny overlapping scale leaves
  const sprayTex = cardTex((x) => {
    core(x, 64, 70, 36, 48, 0.4);
    const frond = (x0, y0, a, L, w, depth) => {
      const ex = x0 + Math.cos(a) * L, ey = y0 + Math.sin(a) * L;
      x.strokeStyle = gray(0.45); x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(ex, ey); x.stroke();
      for (let k = 1; k <= 7; k++) {
        const q = k / 8, px = x0 + (ex - x0) * q, py = y0 + (ey - y0) * q;
        if (depth < 2 && k % 2 === 0) frond(px, py, a + (k % 4 ? 0.8 : -0.8), L * 0.42 * (1.1 - q * 0.5), w * 0.6, depth + 1);
        x.fillStyle = gray(0.55 + rnd() * 0.45); x.beginPath(); x.ellipse(px, py, 4.2 - depth, 6.5 - depth * 1.5, a, 0, 7); x.fill();
      }
    };
    frond(64, 126, -Math.PI / 2 + 0.05, 104, 3, 0);
  });
  // a leafy twig: five or six pointed oval leaves, each shaded across its width with a darker midrib
  const leafyTex = (shape) => cardTex((x) => {
    core(x, 64, 84, 20, 30, 0.5);   // keeps the spray from thinning to nothing in the small mipmaps (it was reading as a bare tree from above)
    x.strokeStyle = gray(0.42); x.lineWidth = 2.6; x.beginPath(); x.moveTo(64, 127); x.quadraticCurveTo(66, 92, 62, 52); x.stroke();
    const L = [[62, 54, -1.6, 1], [63, 70, -2.5, 0.9], [64, 78, -0.6, 0.95], [65, 92, -2.75, 0.8], [65, 98, -0.35, 0.85], [64, 112, -2.2, 0.7]];
    L.forEach((q) => {
      const v = 0.62 + rnd() * 0.38;
      x.save(); x.translate(q[0], q[1]); x.rotate(q[2] + Math.PI / 2 + (rnd() - 0.5) * 0.3);
      shape(x, q[3], v);
      x.restore();
    });
  });
  const ovalLeaf = (x, k, v) => {   // osmanthus: a long glossy point
    const Lh = 40 * k, W = 10 * k;
    const g = x.createLinearGradient(-W, 0, W, 0); g.addColorStop(0, gray(v * 0.72)); g.addColorStop(0.5, gray(v)); g.addColorStop(1, gray(v * 0.85));
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(W * 1.25, -Lh * 0.45, 0, -Lh); x.quadraticCurveTo(-W * 1.25, -Lh * 0.45, 0, 0); x.fill();
    x.strokeStyle = gray(v * 0.6, 0.8); x.lineWidth = 1.1; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -Lh * 0.92); x.stroke();
  };
  const fanLeaf = (x, k, v) => {    // ginkgo: a fan on a thin stalk, with a notch in the middle of its edge
    const R0 = 26 * k;
    x.strokeStyle = gray(v * 0.6); x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R0 * 0.45); x.stroke();
    const g = x.createRadialGradient(0, -R0 * 0.45, 2, 0, -R0 * 0.45, R0); g.addColorStop(0, gray(v * 0.75)); g.addColorStop(1, gray(v));
    x.fillStyle = g; x.beginPath(); x.moveTo(0, -R0 * 0.45);
    for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 - 0.95 + i / 24 * 1.9, r = R0 * (1 - 0.16 * Math.exp(-Math.pow((i - 12) / 1.2, 2))); x.lineTo(Math.cos(a) * r, -R0 * 0.45 + Math.sin(a) * r); }
    x.closePath(); x.fill();
    x.strokeStyle = gray(v * 0.8, 0.5); x.lineWidth = 0.8; for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 - 0.8 + i / 6 * 1.6; x.beginPath(); x.moveTo(0, -R0 * 0.45); x.lineTo(Math.cos(a) * R0 * 0.95, -R0 * 0.45 + Math.sin(a) * R0 * 0.95); x.stroke(); }
  };
  const bambooLeaf = (x, k, v) => {  // bamboo: long, narrow and drooping
    const Lh = 52 * k, W = 6 * k;
    x.fillStyle = gray(v); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(W * 1.4, -Lh * 0.3, 0, -Lh); x.quadraticCurveTo(-W * 1.1, -Lh * 0.35, 0, 0); x.fill();
    x.strokeStyle = gray(v * 0.7, 0.7); x.lineWidth = 0.9; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -Lh * 0.9); x.stroke();
  };
  // foliage material: the card's own normal is thrown away and each card is lit with the normal of the crown at that spot
  // (aN), so a pad of needles shades like a soft cushion; cards right in front of the lens dissolve instead of filling the screen
  const foliageMat = (tex) => {
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.88, metalness: 0 });
    m.userData.lin = 1;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = windU;
      sh.vertexShader = 'attribute vec3 aN;\nuniform float uWind;\nvarying float vNear;\n' + sh.vertexShader
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * aN;')
        .replace('#include <begin_vertex>', ['vec3 transformed = vec3(position);', '#ifdef USE_INSTANCING', ' vec3 ip = instanceMatrix[3].xyz;',
          ' float sw = sin(uWind * 1.3 + ip.x * 1.7 + ip.z * 1.1) * 0.05 + sin(uWind * 2.7 + ip.y * 5.0 + ip.x) * 0.03;',
          ' transformed.x += sw * position.y; transformed.z += sw * 0.6 * position.y;', '#endif'].join('\n'))
        .replace('#include <project_vertex>', '#include <project_vertex>\n vNear = length(mvPosition.xyz);');
      sh.fragmentShader = 'varying float vNear;\n' + sh.fragmentShader
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 geometryNormal = normal;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n if (vNear < 1.25) discard;');
    };
    return m;
  };
  const FOL = {
    pine: { tex: needleTex, list: [], tap: 'pine' }, cypress: { tex: sprayTex, list: [], tap: 'cypress' },
    osmanthus: { tex: leafyTex(ovalLeaf), list: [], tap: 'osmanthus' }, ginkgo: { tex: leafyTex(fanLeaf), list: [], tap: 'ginkgo' },
    bamboo: { tex: leafyTex(bambooLeaf), list: [], tap: 'bamboo' },
    wish: { tex: leafyTex(ovalLeaf), list: [], tap: 'wishtree' },
  };
  const hexCols = (arr) => arr.map((h) => new THREE.Color(h));
  const PAL = {
    pine: hexCols(['#3f5a36', '#4a6638', '#36502f', '#56703d', '#2f4a2c', '#5b7640', '#44603a']),
    cypress: hexCols(['#2f4634', '#36503a', '#3d5a3f', '#2a4030', '#44603f']),
    osmanthus: hexCols(['#47693a', '#557a40', '#618545', '#3f6236', '#6e8f47', '#5a7d45']),
    ginkgo: hexCols(['#c9b24a', '#d4bc52', '#b8ac46', '#a8a943', '#d8c45e', '#9aa040', '#c2a646']),
    bamboo: hexCols(['#5f8a46', '#6e9a4e', '#557f42', '#7aa456', '#4f7a40', '#86ad5e']),
    wish: hexCols(['#3d5f33', '#4a6c3a', '#55773f', '#35532e', '#5f7f44']),
  };
  const tmpC = new THREE.Color();
  // one card: where it hangs, which way its stem-to-tip runs, which way its face looks, how big, what colour, the crown normal
  const leafCard = (kind, R, p, up, face, size, ln, light) => {
    const pal = PAL[kind]; tmpC.copy(pal[Math.floor(R() * pal.length)]).multiplyScalar((0.82 + R() * 0.32) * (light || 1));
    FOL[kind].list.push([p.x, p.y, p.z, up.x, up.y, up.z, face.x, face.y, face.z, size, tmpC.r, tmpC.g, tmpC.b, ln.x, ln.y, ln.z]);
  };
  const buildFoliage = (kind) => {
    const f = FOL[kind], n = f.list.length; if (!n) return null;
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);
    const aN = new Float32Array(n * 3), im = new THREE.InstancedMesh(geo, foliageMat(f.tex), n);
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), col = new THREE.Color();
    f.list.forEach((c, k) => {
      Y.set(c[3], c[4], c[5]).normalize(); Z.set(c[6], c[7], c[8]).normalize(); X.crossVectors(Y, Z);
      if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y).normalize();
      M.makeBasis(X.multiplyScalar(c[9]), Y.multiplyScalar(c[9]), Z.multiplyScalar(c[9])); M.setPosition(c[0], c[1], c[2]);
      im.setMatrixAt(k, M); im.setColorAt(k, col.setRGB(c[10], c[11], c[12]).convertSRGBToLinear());
      const l = Math.hypot(c[13], c[14], c[15]) || 1; aN[k * 3] = c[13] / l; aN[k * 3 + 1] = c[14] / l; aN[k * 3 + 2] = c[15] / l;
    });
    geo.setAttribute('aN', new THREE.InstancedBufferAttribute(aN, 3));
    im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
    im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: f.tex, alphaTest: 0.5 });
    im.userData.tap = f.tap; im.userData.noShadowSet = true; world.add(im);
    f.list.length = 0; return im;
  };
  // 油松: a crooked trunk, limbs reaching out more or less level, each ending in a flat cushion of needles
  const pineTree = (x0, z0, s, seed, lx, lz) => {
    const R = mulb(seed), jr = (a) => (R() - 0.5) * a, y0 = H(x0, z0) - 0.06, TH = 2.0 * s;
    const pts = [];
    for (let k = 0; k <= 5; k++) { const q = k / 5; pts.push(V(x0 + lx * q * q * TH + Math.sin(q * 5 + seed) * 0.09 * s, y0 + q * TH, z0 + lz * q * q * TH + Math.cos(q * 4 + seed) * 0.08 * s)); }
    tubeGeo(pts, 0.12 * s, 0.04 * s, 10, 5);
    TREES_AT.push([x0, z0, 0.13 * s + 0.08, 'pine']);
    const tc = new THREE.CatmullRomCurve3(pts);
    const pad = (c, rx, ry) => {
      const n = Math.round(13 + 38 * rx * rx);   // (perf 11-11: about half the cards, each a bit bigger)
      for (let k = 0; k < n; k++) {
        let ux = jr(2), uy = R() * 1.2 - 0.35, uz = jr(2); const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
        const rr = 0.45 + 0.55 * Math.sqrt(R()), p = V(c.x + ux * rx * rr, c.y + uy * ry * rr, c.z + uz * rx * rr);
        const up = V(ux, 0.3 + Math.max(uy, -0.2) * 0.6, uz), face = V(jr(1.3), 1, jr(1.3));
        leafCard('pine', R, p, up, face, (0.3 + R() * 0.14) * s, V(ux, uy * 1.4 + 0.7, uz), 0.85 + 0.3 * (uy + 0.35));
      }
    };
    const nb = 6 + Math.floor(R() * 3);
    for (let b = 0; b < nb; b++) {
      const q = 0.38 + 0.5 * b / nb + jr(0.06), st = tc.getPointAt(Math.min(q, 0.95)), a = b * 2.4 + seed + jr(0.7), dx = Math.cos(a), dz = Math.sin(a);
      const L = (0.55 + R() * 0.45) * s * (1.2 - q * 0.6);
      const mid = V(st.x + dx * L * 0.5, st.y + 0.14 * s, st.z + dz * L * 0.5), end = V(st.x + dx * L, st.y + (0.06 + jr(0.12)) * s, st.z + dz * L);
      tubeGeo([st, mid, end], 0.05 * s * (1.25 - q * 0.6), 0.016 * s, 6, 4);
      const rx = (0.36 + R() * 0.2) * s * (1.15 - q * 0.45);
      pad(V(end.x, end.y + 0.07 * s, end.z), rx, rx * 0.42);
      if (R() < 0.5) pad(V(mid.x + dz * 0.12 * s, mid.y + 0.1 * s, mid.z - dx * 0.12 * s), rx * 0.6, rx * 0.3);
    }
    const top = pts[pts.length - 1];
    pad(V(top.x, top.y + 0.1 * s, top.z), 0.42 * s, 0.22 * s);
  };
  // 柏: a straight trunk in a tall narrow crown of scale-leaf sprays — the old cypresses of a temple courtyard
  const cypressTree = (x0, z0, s, seed) => {
    const R = mulb(seed), jr = (a) => (R() - 0.5) * a, y0 = H(x0, z0) - 0.05, TH = 3.0 * s;
    tubeGeo([V(x0, y0, z0), V(x0 + jr(0.08), y0 + TH * 0.45, z0 + jr(0.08)), V(x0 + jr(0.1), y0 + TH, z0 + jr(0.1))], 0.11 * s, 0.03 * s, 9, 4);
    TREES_AT.push([x0, z0, 0.13 * s + 0.08, 'cypress']);
    const n = Math.round(190 * s);
    for (let k = 0; k < n; k++) {
      const hq = 0.14 + Math.pow(R(), 0.85) * 0.86, h = hq * TH, a = R() * Math.PI * 2;
      const rr = (0.52 * Math.pow(1 - hq, 0.75) + 0.1) * s * (0.55 + 0.45 * Math.sqrt(R())), ca = Math.cos(a), sa = Math.sin(a);
      leafCard('cypress', R, V(x0 + ca * rr, y0 + h, z0 + sa * rr), V(ca * 0.8, 0.9, sa * 0.8), V(ca + jr(0.8), 0.3, sa + jr(0.8)), (0.31 + R() * 0.14) * s, V(ca, 0.45 + hq * 0.4, sa), 0.8 + hq * 0.35);
    }
  };
  // a broadleaf tree: a short trunk that forks, and forks again, thinning to twigs with leaf sprays on the outer ones
  const broadTree = (x0, z0, s, seed, kind, anchors) => {
    const R = mulb(seed), jr = (a) => (R() - 0.5) * a, y0 = H(x0, z0) - 0.05;
    const top = V(x0 + jr(0.12) * s, y0 + 0.95 * s, z0 + jr(0.12) * s);
    tubeGeo([V(x0, y0, z0), V(x0 + jr(0.06), y0 + 0.5 * s, z0 + jr(0.06)), top], 0.11 * s, 0.075 * s, 9, 3);
    TREES_AT.push([x0, z0, 0.12 * s + 0.08, kind]);
    const crownC = V(top.x, top.y + 0.75 * s, top.z);
    const grow = (p, d, len, rad, depth) => {
      const mid = p.clone().addScaledVector(d, len * 0.5).add(V(jr(len * 0.25), jr(len * 0.12), jr(len * 0.25)));
      const end = p.clone().addScaledVector(d, len).add(V(jr(len * 0.25), len * 0.06, jr(len * 0.25)));
      tubeGeo([p, mid, end], rad, rad * 0.62, depth < 2 ? 7 : 5, 3);
      if (depth >= 2) for (let k = 0; k < 5; k++) {
        const a = mid.clone().lerp(end, R() * 1.15).add(V(jr(0.22 * s), jr(0.18 * s), jr(0.22 * s)));
        const out = a.clone().sub(crownC); out.y *= 0.6; out.normalize();
        const up = V(out.x + jr(1.2), out.y + 0.25 + jr(0.9), out.z + jr(1.2)), face = V(jr(2), 0.6 + R(), jr(2));
        leafCard(kind, R, a, up, face, (0.32 + R() * 0.15) * s, V(out.x, out.y + 0.5, out.z), 0.88 + 0.25 * Math.max(0, out.y));
      }
      if (anchors && (depth === 2 || depth === 3) && end.y - y0 < 2.3 * s) anchors.push(end.clone());   // places to tie a ribbon or a wish tag
      if (depth < 4) { const nk = depth < 2 ? 3 : 2 + (R() < 0.35 ? 1 : 0); for (let k = 0; k < nk; k++) grow(end, d.clone().add(V(jr(1.4), jr(0.5) + 0.3, jr(1.4))).normalize(), len * 0.74, rad * 0.62, depth + 1); }
    };
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + jr(0.8); grow(top, V(Math.cos(a), 0.85 + R() * 0.5, Math.sin(a)).normalize(), 0.5 * s, 0.052 * s, 1); }
  };
  // the trees: 油松 round the edges and by the paths (one leaning out over the lookout like the pines of Huangshan),
  // two old cypresses flanking the hall, an osmanthus or two, and a ginkgo turning gold by the stream
  pineTree(3.1, -5.25, 1.25, 11, -0.05, 0.03);      // the tea pine
  pineTree(-8.0, -4.4, 1.15, 23, 0.04, 0.02);
  pineTree(3.15, 4.0, 1.0, 37, 0.03, 0.05);         // by the stairway below the courtyard; sparrows sit in it
  pineTree(-5.6, 6.9, 1.1, 41, 0.02, 0.06);
  pineTree(-8.5, -0.7, 0.95, 53, -0.05, 0.0);
  pineTree(-3.2, -9.4, 1.15, 67, 0.0, -0.06);
  pineTree(9.25, -1.0, 1.05, 71, 0.22, 0.04);       // 迎客松 at the lookout, reaching out over the drop
  pineTree(-8.6, -8.3, 1.2, 83, 0.03, 0.03);
  pineTree(0.6, -8.4, 0.9, 97, 0.0, -0.04);
  cypressTree(HX - 4.7, -1.7, 0.95, 5); cypressTree(HX + 4.7, -1.7, 0.95, 7);   // (moved out a little: the left one stood at the foot of the hill stair)
  broadTree(-5.7, 2.6, 1.15, 13, 'ginkgo');
  broadTree(0.95, 3.35, 1.0, 17, 'osmanthus');
  // (v0.3: the osmanthus that stood here made way for the wish tree)
  // ---------------- 许愿树 (v0.3): an old tree by the path to the lookout, hung with red ribbons and wooden wish tags ----------------
  const WISHTREE = [7.25, 1.15];
  const WISH_ANCHORS = [];
  // an old tree, irregular as old trees are (v0.3 r2): a leaning, knotted trunk; limbs leaving it at different heights, some long and
  // low, some short and steep, one side reaching much further than the other; still low enough to hang tags at eye height
  {
    const R = mulb(29), jr = (a) => (R() - 0.5) * a, s0 = 1.45, x0 = WISHTREE[0], z0 = WISHTREE[1], y0 = H(x0, z0) - 0.05;
    const trunk = [V(x0, y0, z0), V(x0 + 0.05 * s0, y0 + 0.35 * s0, z0 - 0.02 * s0), V(x0 + 0.14 * s0, y0 + 0.68 * s0, z0 - 0.07 * s0), V(x0 + 0.2 * s0, y0 + 0.98 * s0, z0 - 0.04 * s0)];
    tubeGeo(trunk, 0.21 * s0, 0.11 * s0, 11, 4);
    const tc = new THREE.CatmullRomCurve3(trunk);
    [[-0.13, 0.1, 0.08, 0.05], [0.1, -0.12, 0.07, 0.04], [0.02, 0.14, 0.06, 0.035]].forEach((q) => tubeGeo([V(x0 + q[0] * s0, y0 - 0.03, z0 + q[1] * s0), V(x0 + q[0] * 0.45 * s0, y0 + 0.1 * s0, z0 + q[1] * 0.45 * s0), V(x0 + 0.02, y0 + 0.28 * s0, z0)], q[2] * s0, q[3] * s0, 6, 2));   // roots gripping the ground
    // knots and a broken stub on the trunk
    [[0.32, 0.6, 0.075], [0.55, 2.4, 0.06], [0.78, 4.1, 0.05]].forEach((q) => { const p = tc.getPointAt(q[0]), r = 0.15 * s0 * (1 - q[0] * 0.45); const g = new THREE.SphereGeometry(q[2] * s0, 10, 8); g.scale(1, 1.4, 1); g.translate(p.x + Math.cos(q[1]) * r * 0.8, p.y, p.z + Math.sin(q[1]) * r * 0.8); woodGeos.push(g); });
    { const p = tc.getPointAt(0.5); tubeGeo([p, p.clone().add(V(-0.16 * s0, 0.06 * s0, 0.1 * s0))], 0.05 * s0, 0.04 * s0, 6, 2); }
    TREES_AT.push([x0, z0, 0.24 * s0 + 0.08, 'wish']);
    const crownC = V(x0 + 0.25 * s0, y0 + 1.7 * s0, z0 - 0.1 * s0);
    const leaves = (a, b, n) => { for (let k = 0; k < n; k++) { const p = a.clone().lerp(b, 0.25 + R() * 0.85).add(V(jr(0.32 * s0), 0.06 * s0 + R() * 0.3 * s0, jr(0.32 * s0))); const out = p.clone().sub(crownC); out.y *= 0.6; out.normalize(); leafCard('wish', R, p, V(out.x + jr(1.2), out.y + 0.3 + jr(0.8), out.z + jr(1.2)), V(jr(2), 0.7 + R(), jr(2)), (0.34 + R() * 0.16) * s0, V(out.x, out.y + 0.5, out.z), 0.9 + 0.25 * Math.max(0, out.y)); } };
    // [where on the trunk, heading, length, rise, kink] — deliberately uneven
    [[0.62, 0.35, 1.3, 0.12, 0.18], [0.74, 1.55, 0.55, 0.62, -0.1], [0.86, 2.45, 0.95, 0.28, 0.12], [0.95, 3.9, 0.48, 0.7, 0.0], [1.0, 5.0, 1.12, 0.2, -0.15], [0.52, 4.45, 0.7, 0.35, 0.1]].forEach((L0, k) => {
      const st = tc.getPointAt(L0[0]), d = V(Math.cos(L0[1]), L0[3], Math.sin(L0[1])).normalize(), L = L0[2] * s0;
      const side = V(-d.z, 0, d.x);
      const mid = st.clone().addScaledVector(d, L * 0.5).addScaledVector(side, L0[4] * L).add(V(0, 0.04 * s0, 0));
      const end = st.clone().addScaledVector(d, L).addScaledVector(side, L0[4] * L * 0.4).add(V(0, (L0[3] > 0.5 ? 0.05 : -0.06) * s0, 0));
      tubeGeo([st, mid, end], (0.06 + 0.025 * L0[2]) * s0, 0.025 * s0, 8, 4);
      (L0[2] > 0.8 ? [0.45, 0.72, 1.0] : [0.7, 1.0]).forEach((q) => { const a = new THREE.CatmullRomCurve3([st, mid, end]).getPointAt(q); if (a.y - y0 < 1.45 * s0) WISH_ANCHORS.push(a); });
      const nt = L0[2] > 0.8 ? 2 : 1;
      for (let j = 0; j < nt; j++) {   // twigs going up into the crown, of uneven length
        const p0 = st.clone().lerp(end, 0.45 + j * 0.45 + jr(0.1)), tw = p0.clone().add(V(d.x * (0.15 + R() * 0.25) * s0 + jr(0.2), (0.28 + R() * 0.35) * s0, d.z * (0.15 + R() * 0.25) * s0 + jr(0.2)));
        tubeGeo([p0, p0.clone().lerp(tw, 0.5).add(V(jr(0.1), 0, jr(0.1))), tw], 0.028 * s0, 0.011 * s0, 5, 3);
        leaves(p0, tw, 10 + Math.floor(R() * 10));
      }
    });
  }
  const WISHTREE_FRONT = [WISHTREE[0] - 1.05, WISHTREE[1] - 0.5];
  // red ribbons hanging off the limbs, stirring in the wind
  const ribbonMesh = (() => {
    const R = mulb(4321), list = [];
    // about one ribbon per tie point (some none, some two), uneven lengths; every third one is tied in a knot: two short tails in a V
    WISH_ANCHORS.forEach((a, i) => { const n = R() < 0.3 ? 0 : R() < 0.75 ? 1 : 2; for (let k = 0; k < n; k++) {
      const ax = a.x + (R() - 0.5) * 0.16, az = a.z + (R() - 0.5) * 0.16, rot = R() * 6.28;
      if (R() < 0.33) { list.push([ax, a.y - 0.02, az, 0.1 + R() * 0.06, rot, i, 0.35, 1.2]); list.push([ax, a.y - 0.02, az, 0.12 + R() * 0.06, rot, i, -0.35, 1.2]); }
      else list.push([ax, a.y - 0.03, az, 0.16 + R() * 0.46, rot, i, (R() - 0.5) * 0.12, 0.8 + R() * 0.6]);
    } });
    const g = new THREE.PlaneGeometry(0.022, 1, 1, 4); g.translate(0, -0.5, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide }); m.userData.lin = 1;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = windU;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', ['vec3 transformed = vec3(position);', '#ifdef USE_INSTANCING', ' vec3 ip = instanceMatrix[3].xyz;',
        ' float sw = sin(uWind * 1.6 + ip.x * 3.0 + ip.z * 2.0) * 0.5 + sin(uWind * 3.1 + ip.y * 7.0) * 0.25;',
        ' transformed.x += sw * 0.35 * -position.y * -position.y; transformed.z += sw * 0.2 * -position.y * -position.y;', '#endif'].join('\n'));
    };
    const im = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    const e2 = new THREE.Euler();
    list.forEach((r, k) => { e2.set(0, r[4], r[6]); q.setFromEuler(e2); M.compose(V(r[0], r[1], r[2]), q, V(r[7], r[3], 1)); im.setMatrixAt(k, M); im.setColorAt(k, col.setHSL(0.99 + R() * 0.025, 0.62 + R() * 0.2, 0.26 + R() * 0.2).convertSRGBToLinear()); });
    im.frustumCulled = false; im.castShadow = false; im.userData.tap = 'wishtree'; im.userData.noShadowSet = true; world.add(im);
    return im;
  })();
  // the wooden tags: pre-hung blank ones, and the ones you write
  const tagWood = std(0xc8a070, 0.8), tagString = std(0xb0201a, 0.6);
  const wishTags = [];
  // the blank tag: warm wood with grain, a darker rim, a red knot through the hole at the top (used for the drawing pad too)
  const woodTag = (x, W, Hh) => {
    x.fillStyle = '#d8b383'; x.fillRect(0, 0, W, Hh);
    let r = 7; const rr = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646; };
    for (let n = 0; n < Hh / 4; n++) { x.fillStyle = 'rgba(120,80,40,' + (0.04 + rr() * 0.08) + ')'; x.fillRect(0, rr() * Hh, W, 1 + rr() * 2.5 * W / 128); }
    x.strokeStyle = '#8a5a30'; x.lineWidth = 4 * W / 128; x.strokeRect(x.lineWidth / 2 + 2, x.lineWidth / 2 + 2, W - x.lineWidth - 4, Hh - x.lineWidth - 4);
    x.fillStyle = '#5a3a1e'; x.beginPath(); x.arc(W / 2, 18 * W / 128, 6 * W / 128, 0, 7); x.fill();
    x.strokeStyle = '#b0201a'; x.lineWidth = 3 * W / 128; x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, 18 * W / 128); x.stroke();
  };
  const wishTagTex = (text) => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
    const draw = () => {
      woodTag(x, 128, 256);
      x.fillStyle = '#2b1a10'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const chars = Array.from(text || ''), cols = chars.length > 10 ? 2 : 1, per = Math.ceil(chars.length / cols) || 1, size = Math.min(26, Math.floor(180 / per / 1.25));
      x.font = size + 'px ' + FONT;
      chars.forEach((ch, k) => { const col2 = Math.floor(k / per), row = k % per; x.fillText(ch, cols === 1 ? 64 : 82 - col2 * 36, 52 + size / 2 + row * (size * 1.25)); });   // top to bottom, right column first
      t2.needsUpdate = true;
    };
    const t2 = new THREE.CanvasTexture(c); t2.encoding = THREE.sRGBEncoding; draw(); fontReady.then(draw); return t2;
  };
  // a tag from your drawing: the 128x256 picture you drew (a data URL), or, with only words, the words written on it
  const imgTex = (url) => { const im = new Image(), t3 = new THREE.Texture(im); t3.encoding = THREE.sRGBEncoding; im.onload = () => { t3.needsUpdate = true; }; im.src = url; return t3; };
  const hangTag = (anchor, data, i, fresh) => {
    data = data || {};
    const piv = new THREE.Group(); piv.position.copy(anchor); world.add(piv);
    const len = 0.12 + (i % 3) * 0.04, tall = !!(data.img || data.text), TW = 0.11, TH = tall ? 0.22 : 0.17;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), tagString); str.position.y = -len / 2; piv.add(str);
    const tag = new THREE.Group(); tag.position.y = -len - TH / 2; tag.rotation.y = Math.atan2(anchor.x - WISHTREE[0], anchor.z - WISHTREE[1]) + ((i * 0.37) % 0.6 - 0.3); piv.add(tag);   // faces out from the tree, so you can see it
    tag.add(new THREE.Mesh(new THREE.BoxGeometry(TW, TH, 0.012), tagWood));
    if (tall) {
      const mt = new THREE.MeshStandardMaterial({ map: data.img ? imgTex(data.img) : wishTagTex(data.text), roughness: 0.8 }); mt.userData.lin = 1;
      const f = new THREE.Mesh(new THREE.PlaneGeometry(TW - 0.004, TH - 0.004), mt); f.position.z = 0.0065; tag.add(f);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(TW - 0.004, TH - 0.004), mt); b.position.z = -0.0065; b.rotation.y = Math.PI; tag.add(b);
    }
    piv.traverse((o) => { if (o.isMesh) o.userData.tap = tall ? 'wishtag' : 'wishtree'; });
    const w = { piv, text: data.text || '', img: data.img || '', phase: i * 1.3, fresh: fresh ? 0 : -1, from: null };
    tag.userData.wish = w; tag.traverse((o) => { o.userData.wish = w; });
    wishTags.push(w);
    return w;
  };
  WISH_ANCHORS.forEach((a, i) => { if (i % 3 === 1) hangTag(a, '', i, false); });   // a few blank tags, already there
  const stepWishTags = () => {
    wishTags.forEach((w) => {
      w.piv.rotation.z = Math.sin(t * 0.035 + w.phase) * 0.12; w.piv.rotation.x = Math.sin(t * 0.027 + w.phase * 1.7) * 0.08;
      if (w.fresh >= 0 && w.fresh < 1) {   // a new tag flies up from your hand to its branch
        w.fresh = Math.min(1, w.fresh + 0.018); const q = w.fresh * w.fresh * (3 - 2 * w.fresh);
        w.piv.position.lerpVectors(w.from, w.to, q); w.piv.position.y += Math.sin(q * Math.PI) * 0.3;
      }
    });
  };
  // ---------------- a bamboo grove (竹林) beyond the tea pines, with a footpath through it to a stone bench ----------------
  const BAMBOO_CLUMPS = [];
  {
    const R = mulb(808), jr = (a) => (R() - 0.5) * a;
    const nodeCv = document.createElement('canvas'); nodeCv.width = 16; nodeCv.height = 64;
    const nx = nodeCv.getContext('2d'); nx.fillStyle = gray(0.9); nx.fillRect(0, 0, 16, 64);
    const ng = nx.createLinearGradient(0, 0, 16, 0); ng.addColorStop(0, gray(0.7)); ng.addColorStop(0.45, gray(1)); ng.addColorStop(1, gray(0.62)); nx.fillStyle = ng; nx.fillRect(0, 0, 16, 64);
    nx.fillStyle = gray(0.55); nx.fillRect(0, 58, 16, 3); nx.fillStyle = gray(1, 0.6); nx.fillRect(0, 55, 16, 2);
    const nodeTex = new THREE.CanvasTexture(nodeCv); nodeTex.wrapS = nodeTex.wrapT = THREE.RepeatWrapping; nodeTex.repeat.set(1, 9); nodeTex.encoding = THREE.sRGBEncoding;
    const culms = [];
    let tries = 0;
    while (BAMBOO_CLUMPS.length < 8 && tries++ < 400) {
      const a = R() * Math.PI * 2, r = 0.8 + R() * 1.6, cx = BAMBOO[0] + Math.cos(a) * r * 1.2, cz = BAMBOO[1] + Math.sin(a) * r;
      if (segD(cx, cz, PATHS_SIDE[1]) < 0.75 || Math.hypot(cx - 7.55, cz + 7.5) < 1.0 || Math.max(Math.abs(cx), Math.abs(cz)) > HALF - 0.5 || segD(cx, cz, PATHS_UP[0]) < 0.8) continue;
      if (BAMBOO_CLUMPS.some((q) => Math.hypot(q[0] - cx, q[1] - cz) < 0.85)) continue;
      BAMBOO_CLUMPS.push([cx, cz]);
      const k = 5 + Math.floor(R() * 4);
      for (let i = 0; i < k; i++) culms.push([cx + jr(0.5), cz + jr(0.5), 2.4 + R() * 1.2, jr(0.12), jr(0.12)]);
    }
    const cg = new THREE.CylinderGeometry(0.022, 0.028, 1, 7, 1, true); cg.translate(0, 0.5, 0);
    const cm = std(0x7f9c56, 0.55, { map: nodeTex }); cm.userData.lin = 1; cm.color.convertSRGBToLinear();
    const culmMesh = new THREE.InstancedMesh(cg, cm, culms.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    culms.forEach((c, i) => {
      const y0 = H(c[0], c[1]) - 0.05; e.set(c[3], 0, c[4]); q.setFromEuler(e);
      M.compose(V(c[0], y0, c[1]), q, V(1, c[2], 1)); culmMesh.setMatrixAt(i, M);
      culmMesh.setColorAt(i, col.setHSL(0.24 + jr(0.04), 0.35 + R() * 0.15, 0.42 + R() * 0.16).convertSRGBToLinear());
      // leaf sprays on the top half, drooping outward from the culm
      const topDir = V(0, 1, 0).applyQuaternion(q), n = 6 + Math.floor(R() * 3);
      for (let k = 0; k < n; k++) {
        const hq = 0.45 + 0.55 * Math.pow(R(), 0.7), p = V(c[0], y0, c[1]).addScaledVector(topDir, c[2] * hq), a = R() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        p.x += ca * 0.04; p.z += sa * 0.04;
        leafCard('bamboo', R, p, V(ca, -0.15 + jr(0.6), sa), V(jr(0.8), 1, jr(0.8)), 0.38 + R() * 0.16, V(ca, 0.5 + hq * 0.3, sa), 0.85 + hq * 0.3);
      }
    });
    culmMesh.frustumCulled = false; culmMesh.castShadow = true; culmMesh.receiveShadow = true; culmMesh.userData.tap = 'bamboo'; culmMesh.userData.noShadowSet = true;
    world.add(culmMesh);
  }
  const woodMesh = new THREE.Mesh(mergeGeo(woodGeos), barkMat); woodMesh.userData.tap = 'tree'; woodMesh.castShadow = true; woodMesh.receiveShadow = true; world.add(woodMesh);
  const foliageMeshes = Object.keys(FOL).map(buildFoliage).filter((m) => m);
  const treeAt = (x, z) => { let best = null, bd = 1e9; TREES_AT.forEach((q) => { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q; } }); return best ? best[3] : 'pine'; };
  // rocks
  const rockMat = std(0x8a8376, 0.95, { map: speckTex });
  const ROCKS_AT = [];
  for (let n = 0; n < 34; n++) {
    const x = (rnd() - 0.5) * (N - 1.2), z = (rnd() - 0.5) * (N - 1.2);
    if (courtD(x, z) < 1.12) continue;
    if (pondD(x, z) < 1.4) continue;
    if (pathD(x, z) < 0.6) continue;
    if (Math.hypot(x - TER[0], z - TER[1]) < 1.6 || Math.hypot(x - 5.8, z + 1.0) < 0.9 || upD(x, z) < 0.45) continue;   // the hill pavilion, the well, the footpaths
    if (Math.hypot((x - LOOK[0]) / 1.6, (z - LOOK[1]) / 1.3) < 1.2 || Math.hypot(x - TEA_AT[0], z - TEA_AT[1]) < 1.3 || Math.hypot(x - BAMBOO[0], z - BAMBOO[1]) < 2.4) continue;   // the lookout, the tea table, the bamboo
    if (TREES_AT.some((q) => Math.hypot(x - q[0], z - q[1]) < 0.6) || Math.hypot(x - BELL[0], z - BELL[1]) < 1.6 || Math.hypot(x - START[0], z - START[1]) < 1.2) continue;
    if (ROCKS_AT.length >= 16) break;
    const r = 0.12 + rnd() * 0.22;
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), rockMat); ROCKS_AT.push([x, z, r]);
    rk.position.set(x, H(x, z) + r * 0.3, z);
    rk.scale.y = 0.7;
    world.add(rk);
  }
  photoOnto(roofTile, 'roof', 12, 3, 0xc8ccd2); photoOnto(barkMat, 'bark', 1, 3, 0xe0d6cc); photoOnto(rockMat, 'rock', 1, 1, 0xe8e8e8);


  // ---------------- pond (放生池) with lotus, for the crane to rest ----------------
  const pond = new THREE.Group();
  pond.position.set(PX, PONDY, PZ);
  pond.scale.set(PS, 1, PS);
  world.add(pond);
  // 崽 11-11: the pond was a flat teal disc. Now one shader: little wind ripples bending the normal (so the sun throws glints),
  // the sky's colour coming up at grazing angles (fresnel), darker and deeper in the middle, clearer over the stones at the rim.
  const waterU = { uT: { value: 0 }, uSky: { value: new THREE.Color(0xb4cde0) } };
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2c6470, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 1 });
  waterMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterU);
    sh.vertexShader = 'varying vec2 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position.xy;');
    sh.fragmentShader = 'uniform float uT;\nuniform vec3 uSky;\nvarying vec2 vWp;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n float rr = length(vWp);\n diffuseColor.rgb *= mix(0.55, 1.2, smoothstep(0.1, 0.95, rr));\n diffuseColor.a = mix(0.97, 0.6, smoothstep(0.78, 1.0, rr));')
      .replace('#include <normal_fragment_begin>', [
        '#include <normal_fragment_begin>',
        ' vec2 q = vWp * 9.0;',
        ' float t1 = uT * 1.3, t2 = uT * 0.9;',
        ' vec2 g = vec2(cos(q.x * 1.1 + t1) * 0.5 + cos((q.x + q.y) * 0.7 - t2) * 0.35 + cos(q.x * 2.3 - q.y * 1.7 + t1 * 1.7) * 0.15,',
        '               cos(q.y * 1.3 - t2) * 0.5 + cos((q.x - q.y) * 0.8 + t1) * 0.35 + cos(q.y * 2.1 + q.x * 1.3 - t2 * 1.9) * 0.15);',
        ' vec3 nw = normalize(vec3(-g.x * 0.09, 1.0, -g.y * 0.09));',
        ' normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);',
      ].join('\n'))
      .replace('#include <tonemapping_fragment>', [
        ' float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);',
        ' gl_FragColor.rgb = mix(gl_FragColor.rgb, uSky, clamp(0.12 + fres * 0.75, 0.0, 0.85));',
        ' gl_FragColor.a = max(gl_FragColor.a, fres * 0.9);',
        '#include <tonemapping_fragment>',
      ].join('\n'));
  };
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.scale.set(1.12, 0.92, 1);
  water.position.y = 0.025;
  water.userData.tap = 'pond';
  pond.add(water);
  for (let n = 0; n < 16; n++) {
    const a = n / 16 * Math.PI * 2 + rnd() * 0.2, r = 0.07 + rnd() * 0.06;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), n % 3 ? stone : stoneDark);
    st.position.set(Math.cos(a) * 1.22, 0.03, Math.sin(a) * 1.0);
    st.scale.y = 0.55;
    st.userData.tap = 'pond';
    pond.add(st);
  }
  const padMat = std(0x4f7a3a, 0.7, { side: THREE.DoubleSide }), padMat2 = std(0x5f8a44, 0.7, { side: THREE.DoubleSide });
  const lotusPink = std(0xf0b8c4, 0.6, { emissive: 0x000000 }), lotusHeart = std(0xe8c860, 0.5, { emissive: 0x000000 });
  const lotusLights = [];
  [[-0.5, -0.22, 0.22], [-0.2, 0.36, 0.17], [0.38, 0.32, 0.19], [0.62, -0.34, 0.14], [-0.72, 0.28, 0.13], [0.12, -0.5, 0.15]].forEach((p, n) => {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(p[2], 20, 0.35, Math.PI * 2 - 0.35), n % 2 ? padMat : padMat2);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = rnd() * 6;
    pad.position.set(p[0], 0.032 + n * 0.0005, p[1]);
    pad.userData.tap = 'pond';
    pond.add(pad);
  });
  const lotus = (x, z, s) => {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.scale.setScalar(s);
    for (let n = 0; n < 8; n++) {
      const pet = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), lotusPink);
      const a = n / 8 * Math.PI * 2;
      pet.scale.set(0.55, 1.2, 0.35);
      pet.position.set(Math.cos(a) * 0.035, 0.05, Math.sin(a) * 0.035);
      pet.rotation.set(Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5);
      g.add(pet);
    }
    // at night each lotus is a little lamp, and lays a long warm streak across the water toward you
    const streak = new THREE.Group(); streak.position.set(x, 0.03, z); pond.add(streak);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.1), new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    sm.rotation.x = -Math.PI / 2; sm.position.z = 0.5; streak.add(sm); lotusLights.push(streak);
    const heart = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.02, 12), lotusHeart);
    heart.position.y = 0.06;
    g.add(heart);
    g.traverse((o) => { if (o.isMesh) o.userData.tap = 'lotus'; });
    pond.add(g);
  };
  lotus(-0.47, -0.16, 1.6); lotus(0.4, 0.26, 1.3); lotus(-0.18, 0.4, 1.1);
  // ripples where the crane drinks
  const ripples = [];
  for (let n = 0; n < 3; n++) {
    const rg = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    rg.rotation.x = -Math.PI / 2;
    rg.position.y = 0.03;
    rg.userData.life = n / 3;
    pond.add(rg);
    ripples.push(rg);
  }
  const LAND = new THREE.Vector3(PX + 0.6 * PS, PONDY + 0.25, PZ - 0.05 * PS); // where the crane stands in the shallows

  // ---------------- far hills and forest all around ----------------
  // walk to the edge and you look out over more mountains, not into an empty box
  const farMats = [];
  const farGroup = new THREE.Group(); farGroup.visible = false; world.add(farGroup);   // only in the close view; from above the island floats on its own
  const ridgeH = (a, base, amp, seed) => base + amp * (0.55 * Math.sin(a * 3 + seed) + 0.3 * Math.sin(a * 7 + seed * 2.3) + 0.15 * Math.sin(a * 17 + seed * 5.1));
  const ridge = (R, base, amp, seed, color, k) => {
    const SEGS = 180, pos = [], col = [], idx = [];
    for (let n = 0; n <= SEGS; n++) {
      const a = n / SEGS * Math.PI * 2, h = ridgeH(a, base, amp, seed), x = Math.cos(a) * R, z = Math.sin(a) * R;
      pos.push(x, h, z, x, -16, z);
      col.push(1, 1, 1, 0.8, 0.84, 0.88);
      if (n < SEGS) idx.push(2 * n, 2 * n + 1, 2 * n + 2, 2 * n + 1, 2 * n + 3, 2 * n + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color, vertexColors: true, side: THREE.DoubleSide, fog: false });
    mat.userData = { base: new THREE.Color(color), k };
    farMats.push(mat);
    const m = new THREE.Mesh(geo, mat); m.renderOrder = -1; farGroup.add(m);
  };
  ridge(64, 10, 7, 0.4, 0xa9bccb, 0.5);
  ridge(48, 5, 5, 2.1, 0x7d9a93, 0.3);
  ridge(34, 1.6, 3.0, 4.2, 0x4e7656, 0.1);
  // a dark band of pines along the nearest ridge
  {
    const coneG = new THREE.ConeGeometry(0.85, 3.2, 6), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const forest = (PN, R0, dR, base, amp, seed, color, k, size) => {
      const mat = new THREE.MeshBasicMaterial({ color, fog: false });
      mat.userData = { base: new THREE.Color(color), k }; farMats.push(mat);
      const inst = new THREE.InstancedMesh(coneG, mat, PN);
      let a = 0;
      for (let n = 0; n < PN; n++) {
        a = rnd() < 0.7 ? a + 0.02 + rnd() * 0.05 : rnd() * Math.PI * 2;   // trees grow in stands, with gaps between
        const R = R0 + rnd() * dR, w = size * (0.6 + rnd() * 0.6), h = w * (0.9 + rnd() * 0.9);
        ps.set(Math.cos(a) * R, ridgeH(a, base, amp, seed) - 0.5 + 1.6 * h, Math.sin(a) * R);
        sc.set(w, h, w); mtx.compose(ps, q, sc); inst.setMatrixAt(n, mtx);
      }
      inst.renderOrder = -1; farGroup.add(inst);
    };
    forest(260, 32.5, 3, 1.6, 3.0, 4.2, 0x2f5539, 0.08, 1);
    forest(200, 46.5, 3, 5, 5, 2.1, 0x5f8077, 0.28, 1.6);
  }
  // the sky: deeper overhead, pale at the horizon
  const skyGeo = new THREE.SphereGeometry(85, 24, 12);
  const skyCol = new Float32Array(skyGeo.attributes.position.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCol, 3));
  const skyDome = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyDome.renderOrder = -2; scene.add(skyDome);
  // a real forest all round (Poly Haven CC0 panorama, softened like a lens out of focus); the painted hills and paper pines are retired
  // a band of the panorama (tree line ± a little sky and meadow), wrapped twice round so every tree is half as big — i.e. twice as far
  const BAND_H = 66.3;   // image rows 30%–80% (sky above the trees down through the meadow) at half scale
  const backdrop = new THREE.Mesh(new THREE.CylinderGeometry(80, 80, BAND_H, 72, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false }));
  backdrop.material.userData.lin = 1; backdrop.renderOrder = -2; backdrop.position.y = 7.1; backdrop.visible = false; scene.add(backdrop);   // the land beyond falls away, so the tree line and sky sit above it
  const bandTex = (tx) => { tx.encoding = THREE.sRGBEncoding; tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(2, 0.5); tx.offset.set(0, 0.2); return tx; };
  const BAND_TOP = new THREE.Color(0x7aa4c4).convertSRGBToLinear();   // the photo's sky just above the trees, where the painted sky takes over
  texLoader.load('taoist-tex/backdrop-meadow.jpg', (tx) => { backdrop.material.map = bandTex(tx); backdrop.material.needsUpdate = true; backdropReady = true; });
  let backdropReady = false;
  const skyTop = new THREE.Color(), skyLow = new THREE.Color(), skyTmp = new THREE.Color(), skyHaze = new THREE.Color(), tmp2 = new THREE.Color();
  const paintSky = (sky, haze) => {
    skyTop.copy(sky).convertSRGBToLinear().multiplyScalar(0.62); skyLow.copy(haze);
    const sp = skyGeo.attributes.position;
    for (let n = 0; n < sp.count; n++) {
      const u = Math.max(0, sp.getY(n) / 85), q = Math.pow(u, 0.6);
      skyTmp.copy(skyLow).lerp(skyTop, q);
      skyCol[n * 3] = skyTmp.r; skyCol[n * 3 + 1] = skyTmp.g; skyCol[n * 3 + 2] = skyTmp.b;
    }
    skyGeo.attributes.color.needsUpdate = true;
  };
  // far things take on the colour of the air: more of it the farther they are
  const tintFar = (air) => { farMats.forEach((m) => { m.color.copy(m.userData.base).lerp(air, m.userData.k).multiplyScalar(1 - 0.6 * cur.night); }); };

  // ---------------- cloud sea ----------------
  const gc = document.createElement('canvas');
  gc.width = gc.height = 128;
  const gx = gc.getContext('2d');
  const grad = gx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  gx.fillStyle = grad; gx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(gc);
  lotusLights.forEach((st) => { st.children[0].material.map = glowTex; st.children[0].material.needsUpdate = true; });
  const sprite = (color, size, opacity, add) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
    m.scale.set(size, size, 1);
    return m;
  };
  // ---------------- lights for the evening ----------------
  // pools of warm light on the ground under every lamp (painted, so they cost nothing), and small lamps along the path
  const lightPools = [];
  const pool = (x, z, r, strength) => {
    const S = 8, g = new THREE.PlaneGeometry(r * 2, r * 2, S, S); g.rotateX(-Math.PI / 2);
    const pp = g.attributes.position;
    for (let n = 0; n < pp.count; n++) { const px = x + pp.getX(n), pz = z + pp.getZ(n); pp.setXYZ(n, px, groundAt0(px, pz) + 0.025, pz); }
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb35c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.userData = { strength, lit: true }; m.renderOrder = 2; world.add(m); lightPools.push(m);
    return m;
  };
  const groundAt0 = (x, z) => groundAt(x, z);
  lanterns.forEach((lg) => pool(lg.position.x, lg.position.z, 0.9, 0.4));
  // little stone lamps along both sides of the path, down from the gate
  const pathLamps = [];
  const pathLamp = (x, z) => {
    const g = new THREE.Group(); g.position.set(x, H(x, z), z); world.add(g); pathLamps.push(g);
    rbox(0.1, 0.16, 0.1, 0.02, stone, 0, 0.08, 0, g);
    const lit = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.07), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
    lit.position.y = 0.18; g.add(lit); lanternLights.push(lit);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.06, 4, 1, false, Math.PI / 4), stone); cap.position.y = 0.23; g.add(cap);
    pool(x, z, 0.55, 0.32);
  };
  [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.93].forEach((u, k) => {
    // a point u of the way along the path, and its sideways direction
    let L = 0; const seg = []; for (let i = 0; i < PATH.length - 1; i++) { const l = Math.hypot(PATH[i + 1][0] - PATH[i][0], PATH[i + 1][1] - PATH[i][1]); seg.push(l); L += l; }
    let want = u * L, i = 0; while (want > seg[i] && i < seg.length - 1) { want -= seg[i]; i++; }
    const ax = PATH[i][0], az = PATH[i][1], vx = (PATH[i + 1][0] - ax) / seg[i], vz = (PATH[i + 1][1] - az) / seg[i];
    const px = ax + vx * want, pz = az + vz * want, side = k % 2 ? 1 : -1;
    pathLamp(px - vz * 0.5 * side, pz + vx * 0.5 * side);
  });
  // and a few up the hill, so at night the way to the pavilion is lit
  [[0, 0.2], [0, 0.45], [0, 0.7], [0, 0.92], [1, 0.35], [1, 0.75], [2, 0.45], [2, 0.8], [3, 0.55]].forEach((q, k) => {
    const P = q[0] < 2 ? PATHS_UP[q[0]] : PATHS_SIDE[q[0] - 2]; let L = 0; const seg = []; for (let i = 0; i < P.length - 1; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); seg.push(l); L += l; }
    let want = q[1] * L, i = 0; while (want > seg[i] && i < seg.length - 1) { want -= seg[i]; i++; }
    const ax = P[i][0], az = P[i][1], vx = (P[i + 1][0] - ax) / seg[i], vz = (P[i + 1][1] - az) / seg[i], side = k % 2 ? 1 : -1;
    pathLamp(ax + vx * want - vz * 0.3 * side, az + vz * want + vx * 0.3 * side);
  });
  // the hall glows from inside, and that light really falls on the courtyard
  const hallLight = new THREE.PointLight(0xffb066, 0, 9, 2); hallLight.position.set(HX, COURT + 1.3, HZ + 1.4); world.add(hallLight);
  pool(HX, -0.3, 2.2, 0.14);

  // ---------------- a little pavilion up the slope, with a daybed (卧榻), an oil lamp and a few scrolls ----------------
  const PAV = TER, PAV_RY = 0.15;
  const pavilion = new THREE.Group(); pavilion.position.set(PAV[0], H(PAV[0], PAV[1]), PAV[1]); pavilion.rotation.y = PAV_RY; world.add(pavilion);
  rbox(1.5, 0.16, 1.5, 0.04, stone, 0, 0.02, 0, pavilion);
  [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]].forEach((q) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.05, 12), red); p.position.set(q[0], 0.62, q[1]); pavilion.add(p); });
  roof(1.75, 1.75, 0.5, pavilion, 1.12);
  const bedMat = std(0x6b4a30, 0.8), cushionMat = std(0x5d6f7a, 0.9), pillowMat = std(0xd8d2c2, 0.9);
  const daybed = new THREE.Group(); daybed.position.set(-0.05, 0.1, -0.12); pavilion.add(daybed);
  rbox(0.95, 0.08, 0.42, 0.02, bedMat, 0, 0.24, 0, daybed);
  [[-0.42, -0.17], [0.42, -0.17], [-0.42, 0.17], [0.42, 0.17]].forEach((q) => rbox(0.05, 0.24, 0.05, 0.01, bedMat, q[0], 0.12, q[1], daybed));
  rbox(0.07, 0.16, 0.42, 0.02, bedMat, -0.47, 0.34, 0, daybed);
  rbox(0.88, 0.05, 0.36, 0.02, cushionMat, 0.02, 0.3, 0, daybed);
  const pillow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 12), pillowMat); pillow.rotation.x = Math.PI / 2; pillow.position.set(-0.36, 0.37, 0); daybed.add(pillow);
  daybed.traverse((o) => { if (o.isMesh) o.userData.tap = 'daybed'; });
  // a low side table with an oil lamp and three scrolls
  const sideT = new THREE.Group(); sideT.position.set(0.32, 0.1, 0.4); pavilion.add(sideT);
  rbox(0.36, 0.04, 0.26, 0.01, bedMat, 0, 0.2, 0, sideT);
  [[-0.15, -0.1], [0.15, -0.1], [-0.15, 0.1], [0.15, 0.1]].forEach((q) => rbox(0.03, 0.18, 0.03, 0.005, bedMat, q[0], 0.09, q[1], sideT));
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.05, 12), bronze); lampBase.position.set(0.09, 0.245, 0); sideT.add(lampBase);
  const lampFlame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 })); lampFlame.scale.y = 1.6; lampFlame.position.set(0.09, 0.285, 0); sideT.add(lampFlame); lanternLights.push(lampFlame);
  const lampGlow = sprite(0xffb050, 0.32, 0, true); lampGlow.position.set(0.09, 0.29, 0); sideT.add(lampGlow);
  [[-0.08, -0.05, 0], [-0.05, 0.05, 0.4], [-0.11, 0.02, -0.3]].forEach((q, n) => { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 10), std(n === 1 ? 0xc9b28a : 0xd8c49a, 0.8)); sc.rotation.z = Math.PI / 2; sc.rotation.y = q[2]; sc.position.set(q[0], 0.24 + n * 0.012, q[1]); sideT.add(sc); });
  sideT.traverse((o) => { if (o.isMesh) o.userData.tap = 'pavLamp'; });
  pavilion.traverse((o) => { if (o.isMesh && !o.userData.tap) o.userData.tap = 'pavilion'; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const pavLocal = (lx, lz) => { const c = Math.cos(PAV_RY), s2 = Math.sin(PAV_RY); return [PAV[0] + lx * c + lz * s2, PAV[1] - lx * s2 + lz * c]; };
  { const lp = pavLocal(0.32, 0.4); pool(lp[0], lp[1], 0.6, 0.35); }

  // ---------------- a wishing well (许愿井): toss a pebble, make a wish ----------------
  const WELL = [5.85, -1.0];
  const well = new THREE.Group(); well.position.set(WELL[0], H(WELL[0], WELL[1]), WELL[1]); world.add(well);
  const wellRing = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.34, 20, 1, true), rockMat); wellRing.position.y = 0.17; wellRing.material.side = THREE.DoubleSide; well.add(wellRing);
  const wellLip = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 8, 24), stone); wellLip.rotation.x = Math.PI / 2; wellLip.position.y = 0.34; well.add(wellLip);
  const wellWater = new THREE.Mesh(new THREE.CircleGeometry(0.31, 24), new THREE.MeshStandardMaterial({ color: 0x1d3b40, roughness: 0.05, metalness: 0.3 })); wellWater.rotation.x = -Math.PI / 2; wellWater.position.y = 0.2; well.add(wellWater);
  // (no canopy: just the stone curb, 崽 11-08)
  const wellRipple = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.065, 24), new THREE.MeshBasicMaterial({ color: 0xdfeef0, transparent: true, opacity: 0, depthWrite: false })); wellRipple.rotation.x = -Math.PI / 2; wellRipple.position.y = 0.205; well.add(wellRipple);
  // a wooden bucket on the ground and a coil of rope over the curb
  const bucket = new THREE.Group(); bucket.position.set(0.5, 0, 0.18); well.add(bucket);
  const bucketM = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.16, 14, 1, true), wood); bucketM.material.side = THREE.DoubleSide; bucketM.position.y = 0.08; bucket.add(bucketM);
  const bucketBase = new THREE.Mesh(new THREE.CircleGeometry(0.08, 14), wood); bucketBase.rotation.x = -Math.PI / 2; bucketBase.position.y = 0.005; bucket.add(bucketBase);
  [0.03, 0.13].forEach((y) => { const band = new THREE.Mesh(new THREE.TorusGeometry(0.093 - y * 0.06, 0.007, 6, 18), bronze); band.rotation.x = Math.PI / 2; band.position.y = y; bucket.add(band); });
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 6, 16, Math.PI), std(0x6a5038, 0.8)); handle.position.y = 0.16; bucket.add(handle);
  const ropeMat = std(0xb79a6a, 0.95);
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 18), ropeMat); coil.rotation.x = Math.PI / 2; coil.position.set(0.33, 0.37, -0.08); well.add(coil);
  const coil2 = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 6, 18), ropeMat); coil2.rotation.x = Math.PI / 2; coil2.position.set(0.33, 0.395, -0.08); well.add(coil2);
  const ropeDown = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 5), ropeMat); ropeDown.position.set(0.42, 0.2, 0.08); ropeDown.rotation.z = 0.35; well.add(ropeDown);
  const wellRipples = [wellRipple, wellRipple.clone(), wellRipple.clone()];
  wellRipples.forEach((r, n) => { if (n) { r.material = wellRipple.material.clone(); well.add(r); } });
  const drops = [];
  for (let n = 0; n < 8; n++) { const dm = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: 0xdfeef4, transparent: true, opacity: 0 })); well.add(dm); drops.push({ m: dm, v: new THREE.Vector3(), life: 0 }); }
  well.traverse((o) => { if (o.isMesh) { o.userData.tap = 'well'; o.castShadow = true; } });
  // ---------------- clouds drifting over the sky ----------------
  const cloudTex = (() => {
    const W = 1024, Hh = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const x = cv.getContext('2d');
    for (let n = 0; n < 34; n++) {
      const cx = rnd() * W, cy = Hh * (0.45 + rnd() * 0.4), bw = 60 + rnd() * 140;
      for (let k = 0; k < 14; k++) {
        const px = cx + (rnd() - 0.5) * bw, py = cy + (rnd() - 0.5) * bw * 0.22, r = 14 + rnd() * bw * 0.28;
        for (let ox = -W; ox <= W; ox += W) {
          const g = x.createRadialGradient(px + ox, py, 0, px + ox, py, r);
          g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = g; x.beginPath(); x.ellipse(px + ox, py, r, r * 0.6, 0, 0, 7); x.fill();
        }
      }
    }
    const tx = new THREE.CanvasTexture(cv); tx.wrapS = THREE.RepeatWrapping; return tx;
  })();
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  clouds.material.userData.lin = 1;
  clouds.renderOrder = -1;   // kept off: the cloud layer felt heavy and hazy (崽 11-08)
  const mist = [];
  for (let n = 0; n < 70; n++) {
    const a = rnd() * Math.PI * 2, r = 13.5 + rnd() * 8;
    const m = sprite(0xffffff, 4.5 + rnd() * 5, 0.5, false);
    m.position.set(Math.cos(a) * r, -3.6 + rnd() * 1.6, Math.sin(a) * r);
    m.userData = { a, r, sp: (0.0004 + rnd() * 0.0008) * (rnd() < 0.5 ? 1 : -1), y: m.position.y };
    scene.add(m);
    mist.push(m);
  }
  const smoke = [];
  for (let n = 0; n < 14; n++) { const m = sprite(0xe8ecef, 0.3, 0.3, false); m.userData.life = n / 14; burner.add(m); smoke.push(m); }
  const teaSteam = [];
  for (let n = 0; n < 6; n++) { const m = sprite(0xffffff, 0.15, 0.3, false); m.userData.life = n / 6; tea.add(m); teaSteam.push(m); }

  // ---------------- the crane (鹤) ----------------
  const crane = new THREE.Group();
  const white = std(0xf4f2ec, 0.6), black = std(0x22252a, 0.7), redCap = std(0xc8322a, 0.5);
  const cBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), white);
  cBody.scale.set(1.6, 0.8, 0.8);
  crane.add(cBody);
  const neckCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.28, 0.05, 0), new THREE.Vector3(0.45, 0.2, 0), new THREE.Vector3(0.58, 0.32, 0)]);
  crane.add(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 12, 0.035, 8), white));
  const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), white);
  cHead.position.set(0.6, 0.34, 0); crane.add(cHead);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), redCap);
  cap.position.set(0.6, 0.39, 0); crane.add(cap);
  const cBeak = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.16, 8), std(0x6b6e5a, 0.6));
  cBeak.rotation.z = -Math.PI / 2; cBeak.position.set(0.72, 0.33, 0); crane.add(cBeak);
  const cTail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25, 10), black);
  cTail.rotation.z = Math.PI / 2; cTail.position.set(-0.4, 0, 0); crane.add(cTail);
  const cWings = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.06, side * 0.12);
    const w = new THREE.Mesh(rboxGeo(0.42, 0.03, 0.75, 0.014), white);
    w.position.z = side * 0.37;
    pivot.add(w);
    const tip = new THREE.Mesh(rboxGeo(0.42, 0.032, 0.18, 0.014), black);
    tip.position.z = side * 0.66;
    pivot.add(tip);
    pivot.userData.side = side;
    crane.add(pivot);
    return pivot;
  });
  const legMat = std(0x2e2f33, 0.7);
  const cLegs = [-1, 1].map((side) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.011, 0.34, 6), legMat);
    leg.position.set(0.02, -0.3, side * 0.06);
    crane.add(leg);
    return leg;
  });
  crane.traverse((o) => { if (o.isMesh) o.userData.tap = 'crane'; });
  crane.scale.setScalar(0.55);   // a crane stands a little shorter than a person
  world.add(crane);

  // ---------------- a spring on the hill, running down into the pond ----------------
  const streamPts = [[-7.45, 1.75], [-7.0, 2.45], [-6.3, 3.15], [-5.5, 3.7], [-4.7, 4.2], [-3.85, 4.6]].map((p) => new THREE.Vector3(p[0], 0, p[1]));
  const streamCurve = new THREE.CatmullRomCurve3(streamPts);
  const sc = document.createElement('canvas');
  sc.width = 32; sc.height = 128;
  const sg = sc.getContext('2d');
  sg.fillStyle = '#5f9fb6'; sg.fillRect(0, 0, 32, 128);
  for (let n = 0; n < 26; n++) { sg.fillStyle = 'rgba(235,248,255,' + (0.25 + rnd() * 0.5) + ')'; sg.fillRect(rnd() * 30, rnd() * 128, 1 + rnd() * 2, 6 + rnd() * 14); }
  const streamTex = new THREE.CanvasTexture(sc);
  streamTex.wrapS = streamTex.wrapT = THREE.RepeatWrapping;
  streamTex.repeat.set(1, 6);
  {
    const SEGS = 70, W = 0.09, pos = [], uv = [], idx = [];
    for (let n = 0; n <= SEGS; n++) {
      const q = n / SEGS, c0 = streamCurve.getPointAt(q), tg = streamCurve.getTangentAt(q);
      const nx = -tg.z, nz = tg.x, l = Math.hypot(nx, nz) || 1;
      const w = W * (0.7 + 0.5 * q);
      [-1, 1].forEach((side) => {
        const x = c0.x + nx / l * w * side, z = c0.z + nz / l * w * side;
        pos.push(x, H(x, z) + 0.03, z);
        uv.push(side < 0 ? 0 : 1, q);
      });
      if (n < SEGS) { const a = n * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const stream = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: streamTex, roughness: 0.15, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    stream.userData.tap = 'spring';
    world.add(stream);
    // pebbles along the banks
    for (let n = 0; n < 22; n++) {
      const q = rnd(), c0 = streamCurve.getPointAt(q), tg = streamCurve.getTangentAt(q);
      const side = rnd() < 0.5 ? -1 : 1, off = 0.13 + rnd() * 0.08;
      const x = c0.x - tg.z * off * side, z = c0.z + tg.x * off * side, r = 0.03 + rnd() * 0.04;
      const pb = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), n % 2 ? stone : stoneDark);
      pb.position.set(x, H(x, z) + r * 0.4, z);
      pb.scale.y = 0.6;
      world.add(pb);
    }
  }
  // the spring mouth: a few mossy rocks and a stone spout
  const springAt = new THREE.Vector3(-7.6, H(-7.6, 1.62), 1.62);
  [[0, 0, 0.26], [0.25, -0.15, 0.18], [-0.2, 0.2, 0.2], [0.05, 0.28, 0.15]].forEach((r) => {
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(r[2], 1), stoneDark);
    rk.position.set(springAt.x + r[0], springAt.y + r[2] * 0.5, springAt.z + r[1]);
    rk.scale.y = 0.75;
    rk.userData.tap = 'spring';
    world.add(rk);
  });
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 10), std(0x8b8a6e, 0.6));
  spout.rotation.z = Math.PI / 2 - 0.35;
  spout.rotation.y = -0.75;
  spout.position.set(springAt.x + 0.12, springAt.y + 0.3, springAt.z + 0.1);
  spout.userData.tap = 'spring';
  world.add(spout);
  const sprayM = [];
  for (let n = 0; n < 8; n++) { const m = sprite(0xdff3ff, 0.06, 0.6, false); m.userData.life = n / 8; world.add(m); sprayM.push(m); }

  // ---------------- stone benches: two by the pond, one on the lookout, one in the bamboo grove ----------------
  const benchSpots = [];
  const bench = (x, z, ry, look, tapK) => {
    const g = new THREE.Group();
    g.position.set(x, H(x, z), z);
    g.rotation.y = ry;
    rbox(0.7, 0.07, 0.24, 0.025, stone, 0, 0.24, 0, g);
    rbox(0.08, 0.22, 0.2, 0.02, stoneDark, -0.25, 0.11, 0, g);
    rbox(0.08, 0.22, 0.2, 0.02, stoneDark, 0.25, 0.11, 0, g);
    g.traverse((o) => { if (o.isMesh) o.userData.tap = tapK || 'bench'; });
    world.add(g);
    const spot = new THREE.Vector3(x, H(x, z) + 0.28, z); spot.userData = { ry, look: look || [PX, PZ] }; benchSpots.push(spot);
    return g;
  };
  bench(PX + 0.25 * PS, PZ - 1.72 * PS, 0.12);
  bench(PX + 1.98 * PS, PZ + 0.42 * PS, Math.PI / 2 + 0.25);
  const lookLocal = (lx, lz) => [LOOK[0] + lx * Math.cos(LOOK_RY) + lz * Math.sin(LOOK_RY), LOOK[1] - lx * Math.sin(LOOK_RY) + lz * Math.cos(LOOK_RY)];
  { const b = lookLocal(0.3, 0); bench(b[0], b[1], LOOK_RY + Math.PI / 2, lookLocal(9, 0), 'lookBench'); }
  bench(7.55, -7.5, -1.01, [BAMBOO[0], BAMBOO[1]], 'bambooBench');
  // ---------------- the lookout terrace (观云台): a stone floor at the edge with a low balustrade, looking out over the cloud sea ----------------
  const lookout = new THREE.Group(); lookout.position.set(LOOK[0], LOOK_H, LOOK[1]); lookout.rotation.y = LOOK_RY; world.add(lookout);
  rbox(2.3, 0.16, 1.7, 0.04, stone, 0, -0.06, 0, lookout);
  rbox(2.4, 0.5, 1.8, 0.04, stoneDark, 0.05, -0.38, 0, lookout);
  const LOOK_RAIL = [];
  {
    const post = (lx, lz) => { rbox(0.09, 0.42, 0.09, 0.02, stone, lx, 0.21, lz, lookout); const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), stone); cap.position.set(lx, 0.45, lz); lookout.add(cap); LOOK_RAIL.push(lookLocal(lx, lz)); };
    for (let k = 0; k <= 6; k++) post(1.08, -0.78 + k * 0.26);
    for (let k = 0; k < 4; k++) { post(0.0 + k * 0.27, -0.8); post(0.0 + k * 0.27, 0.8); }
    rbox(0.06, 0.06, 1.62, 0.02, stone, 1.08, 0.36, 0, lookout);
    [-0.8, 0.8].forEach((lz) => rbox(1.12, 0.06, 0.06, 0.02, stone, 0.54, 0.36, lz, lookout));
    rbox(0.04, 0.14, 1.56, 0.01, stoneDark, 1.08, 0.15, 0, lookout);
  }
  lookout.traverse((o) => { if (o.isMesh) { o.userData.tap = o.userData.tap || 'lookout'; o.castShadow = true; o.receiveShadow = true; } });
  // ---------------- the stone stairway: a slab for every step, from the courtyard corner down past the gate ----------------
  {
    const slabs = [], segs = []; let L = 0;
    for (let i = 0; i < PATH.length - 1; i++) { const l = Math.hypot(PATH[i + 1][0] - PATH[i][0], PATH[i + 1][1] - PATH[i][1]); segs.push(l); L += l; }
    for (let d = 0.2; d < L - 0.15; d += 0.3) {
      let w = d, i = 0; while (w > segs[i] && i < segs.length - 1) { w -= segs[i]; i++; }
      const ax = PATH[i][0], az = PATH[i][1], vx = (PATH[i + 1][0] - ax) / segs[i], vz = (PATH[i + 1][1] - az) / segs[i], px = ax + vx * w, pz = az + vz * w;
      if (0.7 * px + 0.7 * pz < 3.7 || Math.hypot(px - GATE[0], pz - GATE[1]) < 0.3) continue;   // level near the top; none right under the gate sill
      slabs.push([px, pz, Math.atan2(vx, vz)]);
    }
    const sg = rboxGeo(0.86, 0.16, 0.31, 0.025, 2);
    const slabMat = std(0xa8a398, 0.95, { map: speckTex });
    const sm = new THREE.InstancedMesh(sg, slabMat, slabs.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    slabs.forEach((p, k) => {
      q.setFromAxisAngle(up, p[2] + (rnd() - 0.5) * 0.06);
      M.compose(V(p[0], H(p[0], p[1]) - 0.055, p[1]), q, V(1 + (rnd() - 0.5) * 0.1, 1, 1)); sm.setMatrixAt(k, M);
      sm.setColorAt(k, col.setScalar(0.82 + rnd() * 0.2));
    });
    sm.receiveShadow = true; sm.userData.tap = 'stairs'; sm.frustumCulled = false; sm.userData.noShadowSet = true; world.add(sm);
    // the stair up the back hill to the pavilion: one block per step wherever the slope is steep, each top at the ground under it
    const P2 = PATHS_UP[1], hs = []; let L2 = 0; const sg2 = [];
    for (let i = 0; i < P2.length - 1; i++) { const l = Math.hypot(P2[i + 1][0] - P2[i][0], P2[i + 1][1] - P2[i][1]); sg2.push(l); L2 += l; }
    for (let d = 0.1; d < L2; d += 0.27) {
      let w = d, i = 0; while (w > sg2[i] && i < sg2.length - 1) { w -= sg2[i]; i++; }
      const ax = P2[i][0], az = P2[i][1], vx = (P2[i + 1][0] - ax) / sg2[i], vz = (P2[i + 1][1] - az) / sg2[i], px = ax + vx * w, pz = az + vz * w;
      if (Math.abs(H(px + vx * 0.15, pz + vz * 0.15) - H(px - vx * 0.15, pz - vz * 0.15)) / 0.3 < 0.12) continue;   // only where it climbs
      hs.push([px, pz, Math.atan2(vx, vz)]);
    }
    const hg = rboxGeo(0.78, 0.3, 0.3, 0.025, 2), hm = new THREE.InstancedMesh(hg, slabMat, hs.length);
    hs.forEach((p, k) => { q.setFromAxisAngle(up, p[2] + (rnd() - 0.5) * 0.05); M.compose(V(p[0], H(p[0], p[1]) - 0.13, p[1]), q, V(1 + (rnd() - 0.5) * 0.1, 1, 1)); hm.setMatrixAt(k, M); hm.setColorAt(k, col.setScalar(0.8 + rnd() * 0.2)); });
    hm.receiveShadow = true; hm.castShadow = true; hm.userData.tap = 'stairs'; hm.frustumCulled = false; hm.userData.noShadowSet = true; world.add(hm);
  }

  // ---------------- people and animals who wander about ----------------
  const skin = std(0xf0d2b4, 0.7), robe = std(0x6f7f8e, 0.85), robe2 = std(0x55657a, 0.85), hairBlack = std(0x23211f, 0.8);
  // ---------------- 斋堂: the dining hall behind the main hall (崽 11-14). ----------------
  // 11-15: you go in now — order from the day's menu with 香火, sit down and eat; the 诚信小卖部 stands beside it (see 斋堂 · 小卖部 below)
  const DOG_S = 0.8;   // 崽 11-15: 大黄 was a giant poodle beside you. The whole dog is 0.8x now; what was measured off his size follows (DOG_S)
  const HI3D = {};   // name -> Group: placeholder props to be swapped for Hi3D models (empty the group, add the model)
  const slot = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); HI3D[name] = g; return g; };
  const inkSign = (text, w, h, bg, fg, edge) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w); const x2 = cv.getContext('2d'), tx = new THREE.CanvasTexture(cv);
    const draw = () => { x2.fillStyle = bg; x2.fillRect(0, 0, cv.width, cv.height); x2.strokeStyle = edge; x2.lineWidth = 5; x2.strokeRect(5, 5, cv.width - 10, cv.height - 10); x2.fillStyle = fg; x2.font = Math.round(cv.height * 0.6) + 'px ' + FONT; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(text, cv.width / 2, cv.height * 0.54); tx.needsUpdate = true; };
    draw(); fontReady.then(draw);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 }));
  };
  // 崽 11-14: the pet signs are little wooden heads — a cat with pointed ears, a dog with floppy ones — with the words written
  // a bit crooked, as if a small acolyte did them, and a paw print underneath. Drawn on a canvas, cut out by alpha.
  const petSign = (who, text) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'), tx = new THREE.CanvasTexture(cv), cat = who === 'cat';
    const blob = (cx, cy, rx, ry, rot) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, 7); x.fill(); x.stroke(); };
    const draw = () => {
      x.clearRect(0, 0, 256, 256); x.lineWidth = 7; x.lineJoin = 'round'; x.strokeStyle = '#6a4a2a';
      if (cat) {
        x.fillStyle = '#dcae6c';
        [[-1, 1]].concat([[1, 1]]).forEach((e) => { x.beginPath(); x.moveTo(128 + e[0] * 104, 132); x.lineTo(128 + e[0] * 92, 22); x.lineTo(128 + e[0] * 26, 84); x.closePath(); x.fill(); x.stroke(); });
        blob(128, 150, 116, 90);
        x.fillStyle = '#f0c9a0'; [-1, 1].forEach((sd) => { x.beginPath(); x.moveTo(128 + sd * 88, 60); x.lineTo(128 + sd * 84, 98); x.lineTo(128 + sd * 58, 86); x.closePath(); x.fill(); });
      } else {
        x.fillStyle = '#ead0a2'; blob(128, 140, 98, 92);
        x.fillStyle = '#9a6a3c'; blob(38, 132, 30, 74, 0.22); blob(218, 132, 30, 74, -0.22);
      }
      x.save(); x.translate(128, cat ? 138 : 122); x.rotate(cat ? -0.09 : 0.08);
      x.fillStyle = cat ? '#2b2a26' : '#17140f'; x.font = '52px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 0, 0); if (!cat) { x.lineWidth = 1.6; x.strokeStyle = '#17140f'; x.strokeText(text, 0, 0); } x.restore();
      // paw print
      const px = cat ? 132 : 126, py = cat ? 200 : 188; x.fillStyle = '#7a4a2a';
      x.beginPath(); x.ellipse(px, py + 6, 13, 10, 0, 0, 7); x.fill();
      [[-15, -5], [-6, -13], [6, -13], [15, -5]].forEach((q) => { x.beginPath(); x.arc(px + q[0], py + q[1], 4.6, 0, 7); x.fill(); });
      tx.needsUpdate = true;
    };
    draw(); fontReady.then(draw);
    return new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.75, alphaTest: 0.5 }));
  };
  // ================= 斋堂 · 诚信小卖部 (崽 11-15): this is where 香火 gets spent. =================
  // A day's menu is four dishes, one from each tier, rolled from the Beijing date (UTC+8); each dish you've eaten gets a 松青
  // seal in the 斋饭图鉴. The tiers turn over at 2 / 3 / 6 days, so a week of visits can fill the book.
  const DISH = {
    zhou: { n: '白粥＋咸菜', p: 3, s: '粥', d: '稠稠一碗白粥，一碟脆咸菜', line: '白粥熬得稠稠的，咸菜脆生生。一碗下去，胃里暖了。' },
    mantou: { n: '馒头＋豆浆', p: 3, s: '馒', d: '刚出笼的馒头，现磨豆浆', line: '馒头掰开还冒着热气，豆浆是早上现磨的，一股豆子香。' },
    mian: { n: '素面', p: 8, s: '面', d: '香菇笋片吊的汤头', line: '素面的汤头是香菇和笋吊的，清清爽爽。面吃完，汤也喝干净了。' },
    bao: { n: '素包子两个', p: 8, s: '包', d: '香菇青菜、豆腐粉丝各一个', line: '素包子一个香菇青菜，一个豆腐粉丝，皮薄得透出馅儿的颜色。' },
    caifan: { n: '菜饭', p: 8, s: '饭', d: '青菜碎焖饭，锅边带点焦香', line: '菜饭里的青菜切得碎碎的，锅边那一层带一点焦香。' },
    taocan: { n: '斋饭套餐', p: 15, s: '斋', d: '', line: '' },
    luohan: { n: '罗汉斋', p: 20, s: '罗', d: '十八样素料烩一锅', line: '罗汉斋，十八样素料烩在一锅：香菇、木耳、腐竹、白果……每一筷子都不一样。' },
    sue: { n: '素烧鹅', p: 20, s: '鹅', d: '豆腐皮卷，煎得金黄', line: '素烧鹅是豆腐皮卷的，外头煎得金黄，咬下去一层一层。' },
    ou: { n: '桂花糯米藕', p: 20, s: '藕', d: '糯米塞满藕孔，浇桂花糖', line: '桂花糯米藕切得厚厚的，糯米塞满藕孔，浇一勺桂花糖。甜得刚刚好。' },
    babao: { n: '八宝饭', p: 20, s: '宝', d: '红枣莲子嵌在糯米上', line: '八宝饭扣在盘里，红枣、莲子、葡萄干嵌在糯米上，热乎乎，甜糯糯。' },
    yuanzi: { n: '桂花酒酿圆子', p: 20, s: '圆', d: '小圆子，酒酿微微酸甜', line: '桂花酒酿圆子，小圆子滑溜溜，酒酿有一点酸甜。喝完身上微微发热。' },
    jiaozi: { n: '香菇素饺', p: 20, s: '饺', d: '香菇豆干馅，蘸一点醋', line: '香菇素饺一盘，蘸一点醋。馅儿里有香菇、豆干，还有一点点姜。' },
  };
  const DISH_TIERS = [['zhou', 'mantou'], ['mian', 'bao', 'caifan'], ['taocan'], ['luohan', 'sue', 'ou', 'babao', 'yuanzi', 'jiaozi']];
  const DISH_ALL = [].concat.apply([], DISH_TIERS);
  const SET_VEG = [['清炒时蔬', 0x6fa04a], ['红烧豆腐', 0xb9783a], ['香菇青菜', 0x4f7a3a], ['醋溜白菜', 0xe6e2b8], ['干煸豆角', 0x5a8a3a], ['地三鲜', 0x7a5a6a], ['麻婆豆腐', 0xc0502a], ['蒜蓉西兰花', 0x3f8a4a]];
  const SET_SOUP = [['番茄豆腐汤', 0xd8683a], ['紫菜汤', 0x4a4a3a], ['冬瓜汤', 0xdfe6cf], ['萝卜汤', 0xe9e4d2], ['菌菇汤', 0xb9925a]];
  let dayShift = 0;   // (debug: look at another day's menu)
  const bjDay = () => Math.floor((Date.now() + 8 * 3600000) / 86400000) + dayShift;
  const menuOf = (day) => {
    const h = (n) => { let x = (Math.imul(day, 0x9e3779b1) + Math.imul(n, 0x85ebca6b)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; return x >>> 0; };
    const v1 = h(1) % SET_VEG.length, v2 = (v1 + 1 + h(2) % (SET_VEG.length - 1)) % SET_VEG.length;
    return { day, ids: [DISH_TIERS[0][day % 2], DISH_TIERS[1][day % 3], 'taocan', DISH_TIERS[3][(day * 5 + 1) % 6]], veg: [SET_VEG[v1], SET_VEG[v2]], soup: SET_SOUP[h(3) % SET_SOUP.length] };
  };
  const dishDesc = (id, m) => (id === 'taocan' ? '米饭 · ' + m.veg[0][0] + ' · ' + m.veg[1][0] + ' · ' + m.soup[0] : DISH[id].d);
  const dishLine = (id, m) => (id === 'taocan' ? '一碗米饭，' + m.veg[0][0] + '、' + m.veg[1][0] + '，再配一碗' + m.soup[0] + '。吃得干干净净，一粒米也没剩。' : DISH[id].line);
  // a small kit of low-poly crockery and food parts (materials shared by colour)
  const vec2 = (q) => new THREE.Vector2(q[0], q[1]);
  const porcelain = std(0xece6d8, 0.35), bambooMat = std(0xc9a56a, 0.8), chopMat = std(0x5a3a22, 0.7);
  porcelain.side = THREE.DoubleSide;
  // (colours are sRGB swatches: the start-up pass turns every material in the scene linear; anything made or first used after that is turned here)
  let linPass = false;
  const linFix = (m) => { if (linPass && !m.userData.lin) { m.color.convertSRGBToLinear(); m.userData.lin = 1; } return m; };
  const fmats = {};
  const fm = (c, r) => { const k = c + '|' + (r == null ? 0.7 : r); return linFix(fmats[k] || (fmats[k] = std(c, r == null ? 0.7 : r))); };
  const bowlOf = (r, h, mat) => new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [r * 0.5, 0], [r * 0.56, h * 0.1], [r * 0.96, h * 0.86], [r, h], [r * 0.93, h], [r * 0.5, h * 0.24], [0, h * 0.2]].map(vec2), 16), linFix(mat || porcelain));
  const plateOf = (r, mat) => new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [r * 0.62, 0], [r, r * 0.17], [r * 0.97, r * 0.2], [r * 0.6, r * 0.06], [0, r * 0.06]].map(vec2), 16), linFix(mat || porcelain));
  const fDisc = (r, c, y, rough) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 14), fm(c, rough)); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
  const fBlob = (r, c, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), fm(c)); m.position.set(x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1); return m; };
  const fChunk = (w, h, d, c, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fm(c)); m.position.set(x, y, z); m.rotation.y = ry || 0; return m; };
  const fCyl = (r1, r2, h, c, x, y, z, rough) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 12), fm(c, rough)); m.position.set(x, y, z); return m; };
  const sticksOf = () => { const g = new THREE.Group(); [-0.004, 0.004].forEach((z) => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0017, 0.11, 5), linFix(chopMat)); st.rotation.z = Math.PI / 2; st.position.set(0, 0.003, z); g.add(st); }); return g; };
  // one dish, laid out on the table: origin = the table top in front of you (you sit on the -z side). userData.eat is what
  // disappears mouthful by mouthful (in that order), userData.lvl the surfaces (soup, congee) that go down.
  const mkDish = (id, menu) => {
    const g = new THREE.Group(), eat = [], lvl = [];
    const E = (m, par) => { (par || g).add(m); eat.push(m); return m; };
    const bowl = (x, z, r, h, c, rough) => { const b = new THREE.Group(); b.position.set(x, 0, z); b.add(bowlOf(r, h)); if (c != null) { const sf = fDisc(r * 0.86, c, h * 0.8, rough); b.add(sf); lvl.push({ m: sf, y0: h * 0.8, y1: h * 0.27, r1: 0.6 }); } g.add(b); return b; };
    const plate = (x, z, r) => { const p = new THREE.Group(); p.position.set(x, 0, z); p.add(plateOf(r)); g.add(p); return p; };
    const ring = (n, rad, f) => { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; f(Math.cos(a) * rad, Math.sin(a) * rad, a, k); } };
    if (id === 'zhou') {
      bowl(-0.025, 0, 0.044, 0.032, 0xf4f1e6, 0.5);
      const p = plate(0.07, 0.012, 0.026);
      [[0.006, 0.004, 0x5a6a2a], [-0.007, 0.002, 0x7a8a3a], [0, -0.008, 0xa8483a], [-0.004, 0.009, 0x5a6a2a], [0.009, -0.005, 0x7a8a3a]].forEach((q, k) => E(fChunk(0.009, 0.005, 0.006, q[2], q[0], 0.006, q[1], k), p));
    } else if (id === 'mantou') {
      const p = plate(-0.035, 0, 0.046);
      [-0.021, 0.021].forEach((x) => E(fBlob(0.024, 0xf6f1e4, x, 0.021, 0, 1, 0.8, 1), p));
      bowl(0.07, 0.005, 0.027, 0.04, 0xf3ead2, 0.4);
    } else if (id === 'mian') {
      const b = bowl(0, 0, 0.052, 0.036, 0xb8854a, 0.3);
      [0, 1, 2, 3, 4].forEach((k) => { const nd = new THREE.Mesh(new THREE.TorusGeometry(0.013 + k * 0.005, 0.0032, 5, 16, 4.6), fm(0xf0e2b0)); nd.rotation.set(Math.PI / 2, 0, k * 1.3); nd.position.set((k % 2 - 0.5) * 0.008, 0.032, (k % 3 - 1) * 0.006); E(nd, b); });
      [[0.02, 0.012], [-0.022, 0.006], [0.004, -0.024]].forEach((q, k) => E(fChunk(0.014, 0.004, 0.008, 0x5f9a4a, q[0], 0.035, q[1], k * 0.9), b));
      [[-0.012, -0.016], [0.018, -0.012]].forEach((q) => E(fBlob(0.009, 0x5a3a22, q[0], 0.034, q[1], 1, 0.45, 1), b));
    } else if (id === 'bao') {
      g.add(fCyl(0.052, 0.052, 0.022, 0xc9a56a, 0, 0.011, 0, 0.8)); g.add(fCyl(0.054, 0.054, 0.005, 0x9a7a4a, 0, 0.02, 0, 0.8)); g.add(fDisc(0.047, 0xe9dcc0, 0.0235));
      [-0.022, 0.022].forEach((x) => { E(fBlob(0.005, 0xe6dcc8, x, 0.052, 0)); E(fBlob(0.022, 0xf8f4ea, x, 0.036, 0, 1, 0.82, 1)); });
    } else if (id === 'caifan') {
      const b = bowl(0, 0, 0.048, 0.036);
      ring(7, 0.02, (x, z, a, k) => E(fChunk(0.008, 0.004, 0.006, k % 3 ? 0x5f9a4a : 0x3f7a3a, x, 0.045 - (k % 2) * 0.004, z, a), b));
      E(fChunk(0.008, 0.004, 0.006, 0x5f9a4a, 0, 0.052, 0, 0.5), b);
      E(fBlob(0.04, 0xf7f5ee, 0, 0.028, 0, 1, 0.62, 1), b);
    } else if (id === 'taocan') {
      g.add(fChunk(0.21, 0.006, 0.135, 0x7a5232, 0, 0.003, 0));
      const veg = (x, z, c) => { const p = plate(x, z, 0.032); p.position.y = 0.006; ring(5, 0.012, (px, pz, a, k) => E(fChunk(0.012, 0.006, 0.008, c, px, 0.008 + (k % 2) * 0.004, pz, a), p)); E(fChunk(0.012, 0.006, 0.008, c, 0, 0.014, 0, 0.6), p); };
      veg(-0.055, 0.03, menu.veg[0][1]); veg(0.055, 0.03, menu.veg[1][1]);
      const sp = bowl(0.052, -0.032, 0.03, 0.026, menu.soup[1], 0.3); sp.position.y = 0.006;
      const rb = bowl(-0.052, -0.032, 0.032, 0.028); rb.position.y = 0.006; E(fBlob(0.027, 0xf7f5ee, 0, 0.022, 0, 1, 0.62, 1), rb);
    } else if (id === 'luohan') {
      const p = plate(0, 0, 0.062), cs = [0x5a3a22, 0x2a2420, 0xe9dfb8, 0xd8843a, 0x5f9a4a, 0xe8d27a];
      E(fBlob(0.01, cs[5], 0, 0.034, 0), p);
      ring(5, 0.014, (x, z, a, k) => E(k % 2 ? fBlob(0.01, cs[k % 6], x, 0.026, z, 1, 0.6, 1) : fChunk(0.014, 0.008, 0.01, cs[(k + 2) % 6], x, 0.025, z, a), p));
      ring(10, 0.032, (x, z, a, k) => E(k % 3 === 0 ? fBlob(0.011, cs[k % 6], x, 0.016, z, 1, 0.55, 1) : fChunk(0.016, 0.008, 0.01, cs[(k * 5 + 1) % 6], x, 0.015, z, a + 0.5), p));
    } else if (id === 'sue') {
      const p = plate(0, 0, 0.06);
      [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].forEach((k) => { const sl = fChunk(0.011, 0.014, 0.05, k % 2 ? 0xc98a3a : 0xd9a04a, k * 0.014, 0.017, 0); sl.rotation.z = -0.5; E(sl, p); });
      p.add(fChunk(0.012, 0.004, 0.008, 0x5f9a4a, 0.04, 0.012, 0.024, 0.6));
    } else if (id === 'ou') {
      const p = plate(0, 0, 0.058); p.add(fDisc(0.036, 0xc98a3a, 0.0045, 0.25));
      [-2, -1, 0, 1, 2].forEach((k) => {
        const sl = new THREE.Group(); sl.position.set(k * 0.017, 0.016, (k % 2) * 0.004); sl.rotation.z = 0.55;
        sl.add(fCyl(0.019, 0.019, 0.008, 0x9a4a32, 0, 0, 0)); const top = fDisc(0.006, 0xf2ead8, 0.0045); sl.add(top);
        ring(6, 0.0115, (x, z) => { const dd = fDisc(0.0038, 0xf2ead8, 0.0045); dd.position.x = x; dd.position.z = z; sl.add(dd); });
        E(sl, p);
      });
      ring(6, 0.03, (x, z) => p.add(fBlob(0.0028, 0xf2c84a, x * 1.2, 0.007, z * 0.8)));
    } else if (id === 'babao') {
      const p = plate(0, 0, 0.06), cs = [0x8a2a22, 0x6f9a4a, 0xe9d9a0, 0xd8843a];
      E(fBlob(0.008, cs[0], 0, 0.046, 0, 1, 0.6, 1), p);
      ring(6, 0.02, (x, z, a, k) => E(fBlob(0.006, cs[k % 4], x, 0.039, z, 1, 0.6, 1), p));
      ring(9, 0.034, (x, z, a, k) => E(fBlob(0.006, cs[(k + 1) % 4], x, 0.026, z, 1, 0.6, 1), p));
      E(fBlob(0.043, 0xf5efe0, 0, 0.012, 0, 1, 0.8, 1), p);
    } else if (id === 'yuanzi') {
      const b = bowl(0, 0, 0.048, 0.034, 0xefe6cf, 0.25);
      ring(7, 0.022, (x, z) => E(fBlob(0.0075, 0xfbf8f0, x, 0.029, z), b)); E(fBlob(0.0075, 0xfbf8f0, 0.003, 0.029, -0.002), b);
      ring(5, 0.013, (x, z) => E(fBlob(0.0026, 0xf2c84a, x, 0.03, z), b));
    } else if (id === 'jiaozi') {
      const p = plate(-0.012, 0, 0.06);
      ring(6, 0.03, (x, z, a) => { const dm = fBlob(0.016, 0xf3ecd9, x, 0.016, z, 1.25, 0.7, 0.72); dm.rotation.y = -a + Math.PI / 2; E(dm, p); });
      E(fBlob(0.016, 0xf3ecd9, 0, 0.018, 0, 1.25, 0.7, 0.72), p);
      const dp = plate(0.075, 0.005, 0.021); dp.add(fDisc(0.014, 0x2a1a14, 0.004, 0.2));
    }
    const cs2 = sticksOf(); cs2.position.set(0.005, 0, -0.066); g.add(cs2);
    g.userData.eat = eat; g.userData.lvl = lvl;
    return g;
  };
  // the wooden menu board (木头餐牌): today's four dishes, written in 文楷; redrawn when the day turns over
  const menuCv = document.createElement('canvas'); menuCv.width = 512; menuCv.height = 384;
  const menuTex = new THREE.CanvasTexture(menuCv); let menuDay = -1;
  const drawMenuBoard = () => {
    const x = menuCv.getContext('2d'), m = menuOf(bjDay()); menuDay = m.day;
    x.fillStyle = '#7a5636'; x.fillRect(0, 0, 512, 384);
    if (!ZHAI_OPEN) {   // not open yet: the board only says so
      x.strokeStyle = '#4a3220'; x.lineWidth = 12; x.strokeRect(6, 6, 500, 372);
      x.fillStyle = '#f3ead2'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = '84px ' + FONT; x.fillText('斋 堂', 256, 120);
      x.fillRect(150, 186, 212, 3);
      x.fillStyle = '#ffd9a0'; x.font = '60px ' + FONT; x.fillText('即将开张', 256, 270);
      menuTex.needsUpdate = true; return;
    }
    x.strokeStyle = 'rgba(40,24,10,.3)'; x.lineWidth = 2; [100, 196, 290].forEach((y) => { x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke(); });
    x.strokeStyle = '#4a3220'; x.lineWidth = 12; x.strokeRect(6, 6, 500, 372);
    x.fillStyle = '#f3ead2'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = '56px ' + FONT; x.fillText('今日斋饭', 256, 60);
    x.fillRect(150, 98, 212, 3);
    m.ids.forEach((id, i) => { const y = 146 + i * 60, d = DISH[id]; x.fillStyle = i === 3 ? '#ffd9a0' : '#f3ead2'; x.textAlign = 'left'; x.font = '42px ' + FONT; x.fillText(d.n, 32, y); x.textAlign = 'right'; x.font = '40px ' + FONT; x.fillText(String(d.p), 480, y); });
    menuTex.needsUpdate = true;
  };
  drawMenuBoard(); fontReady.then(drawMenuBoard);
  const menuBoard = (w, parent, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.75), new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.8 })); m.position.set(x, y, z); m.userData.tap = 'zhaiMenu'; parent.add(m); return m; };
  const zhaitang = new THREE.Group(); zhaitang.position.set(ZT[0], ZT_H, ZT[1]); world.add(zhaitang);
  const ZP = new THREE.Group(), ztSteam = []; zhaitang.add(ZP);   // ZP: the furniture and crockery inside (merged by material at the end; never hidden by the camera)
  let mealSlot = null, npcMeal = null, ztRoof = null;
  {
    const Z = zhaitang, paper = std(0xe9dfc4, 0.9);
    rbox(3.1, 0.5, 1.6, 0.04, stoneDark, 0, -0.22, 0, Z); rbox(3.0, 0.14, 1.5, 0.04, stone, 0, 0.05, 0, Z);   // plinth and platform (top 0.12)
    rbox(0.9, 0.1, 0.22, 0.02, stone, 0, 0.03, 0.84, Z);                                                       // one step at the door
    // the back wall, with the serving window (取斋的窗口) in the middle, straight ahead as you come in the door
    [-1, 1].forEach((sd) => rbox(0.98, 0.95, 0.06, 0.02, wallWhite, sd * 0.81, 0.595, -0.5, Z));
    rbox(0.64, 0.28, 0.06, 0.02, wallWhite, 0, 0.26, -0.5, Z); rbox(0.64, 0.35, 0.06, 0.02, wallWhite, 0, 0.895, -0.5, Z);
    [-1, 1].forEach((sd) => {
      rbox(0.06, 0.95, 0.96, 0.02, wallWhite, sd * 1.3, 0.595, -0.05, Z);
      if (sd < 0 && ZHAI_OPEN) {
        // 崽 11-16: the blank framed panel left of the door is a real window now (a lattice window): the wall has a hole there, a dark wood
        // frame that shows on both faces, and a plain lattice (two uprights, two rails, a small 回 in the middle) as ONE merged
        // mesh. Nothing painted, no light: what you see through it is the room from outside and the courtyard from inside.
        const wx = -0.875, wy = 0.68;
        [-1, 1].forEach((k) => rbox(0.205, 0.95, 0.06, 0.02, wallWhite, wx + k * 0.3225, 0.595, 0.4, Z));       // wall either side of the opening
        rbox(0.5, 0.39, 0.056, 0.02, wallWhite, wx, 0.315, 0.4, Z); rbox(0.5, 0.22, 0.056, 0.02, wallWhite, wx, 0.96, 0.4, Z);   // below and above it
        const bar = (w, h, d, x, y) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, 0); return b; };
        const fr = [bar(0.53, 0.046, 0.09, 0, 0.188), bar(0.53, 0.046, 0.09, 0, -0.188), bar(0.046, 0.33, 0.09, -0.242, 0), bar(0.046, 0.33, 0.09, 0.242, 0)];
        const lt = [bar(0.014, 0.34, 0.018, -0.075, 0), bar(0.014, 0.34, 0.018, 0.075, 0), bar(0.44, 0.014, 0.018, 0, 0.058), bar(0.44, 0.014, 0.018, 0, -0.058),
          bar(0.094, 0.012, 0.018, 0, 0.03), bar(0.094, 0.012, 0.018, 0, -0.03), bar(0.012, 0.072, 0.018, -0.041, 0), bar(0.012, 0.072, 0.018, 0.041, 0)];
        const win = new THREE.Mesh(mergeGeo(fr.concat(lt)), redDark); win.position.set(wx, wy, 0.4); Z.add(win);
        fr.concat(lt).forEach((b) => b.dispose());
        // a breath of warm light in the opening (unlit, see-through: reads as daylight on thin window paper, costs one quad)
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.34), new THREE.MeshBasicMaterial({ color: 0xfff1d2, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })); pane.position.set(wx, wy, 0.392); pane.userData.noShadow = 1; Z.add(pane);
      } else rbox(0.85, 0.95, 0.06, 0.02, wallWhite, sd * 0.875, 0.595, 0.4, Z);            // front wall, either side of the open door
      if (sd < 0 && !ZHAI_OPEN) { rbox(0.52, 0.42, 0.03, 0.01, redDark, sd * 0.875, 0.68, 0.43, Z); rbox(0.44, 0.34, 0.04, 0.01, paper, sd * 0.875, 0.68, 0.432, Z); }   // (closed: the old paper window on the left)
      else { rbox(0.56, 0.44, 0.03, 0.01, redDark, 0.875, 0.68, 0.43, Z); menuBoard(0.5, Z, 0.875, 0.68, 0.449); }                                             // today's menu on the right
      [1.3, 0.5].forEach((x) => pillar(sd * x, 0.66, 0.95, Z, 0.12));
      rbox(0.16, 0.12, 1.32, 0.03, red, sd * 1.3, 1.13, 0.08, Z);
    });
    rbox(0.9, 0.2, 0.06, 0.02, wallWhite, 0, 0.97, 0.4, Z);
    rbox(2.8, 0.12, 0.16, 0.03, red, 0, 1.13, 0.66, Z); rbox(2.8, 0.12, 0.16, 0.03, red, 0, 1.13, -0.5, Z);
    ztRoof = roof(3.3, 1.9, 0.6, Z, 1.17); ztRoof.position.z = 0.08;
    const pl = inkSign('斋 堂', 0.5, 0.19, '#1f2a3a', '#d9b45a', '#c9a24a'); pl.position.set(0, 0.975, 0.44); Z.add(pl);
    // inside: a mat on the floor, two long tables with benches either side of the aisle, and the kitchen behind the window
    rbox(2.5, 0.012, 0.86, 0.004, wood, 0, 0.126, -0.05, Z);
    const TB = 0.39, BN = 0.25;   // table top and bench top (the floor is at 0.12)
    [-1, 1].forEach((sd) => {
      const cx = sd * 0.8;
      rbox(0.8, 0.03, 0.26, 0.012, wood, cx, TB - 0.015, -0.08, ZP);
      [[-0.35, -0.18], [0.35, -0.18], [-0.35, 0.02], [0.35, 0.02]].forEach((q) => rbox(0.035, 0.25, 0.035, 0.01, wood, cx + q[0], 0.248, q[1], ZP));
      [-0.33, 0.17].forEach((z) => { rbox(0.78, 0.025, 0.11, 0.01, redDark, cx, BN - 0.0125, z, ZP); [-0.32, 0.32].forEach((x) => rbox(0.03, 0.115, 0.09, 0.008, redDark, cx + x, 0.18, z, ZP)); });
      // a pot of chopsticks at the aisle end, a little dish of pickles in the middle, and a few places laid
      const pot2 = fCyl(0.014, 0.012, 0.04, 0xc9a56a, sd * 0.46, TB + 0.02, -0.08, 0.8); ZP.add(pot2);
      [[0.004, 0.003], [-0.005, 0.002], [0, -0.005], [0.003, -0.002]].forEach((q) => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.07, 5), chopMat); st.position.set(sd * 0.46 + q[0], TB + 0.045, -0.08 + q[1]); st.rotation.set(q[1] * 30, 0, q[0] * 30); ZP.add(st); });
      const pk = plateOf(0.026); pk.position.set(cx + sd * 0.14, TB, -0.03); ZP.add(pk);
      [[0.006, 0.004, 0x5a6a2a], [-0.007, 0.002, 0x7a8a3a], [0, -0.008, 0xa8483a], [-0.004, 0.009, 0x5a6a2a]].forEach((q, k) => { const c2 = fChunk(0.009, 0.005, 0.006, q[2], cx + sd * 0.14 + q[0], TB + 0.006, -0.03 + q[1], k); ZP.add(c2); });
      (sd < 0 ? [[-0.25, -0.15, 1], [0.2, -0.01, -1], [-0.2, -0.01, -1]] : [[0.22, -0.15, 1], [0.2, -0.01, -1]]).forEach((q) => {
        const b = bowlOf(0.03, 0.024); b.position.set(cx + q[0], TB, q[1]); ZP.add(b);
        const cs3 = sticksOf(); cs3.position.set(cx + q[0], TB, q[1] - q[2] * 0.045); cs3.children.forEach((c2) => { c2.position.add(cs3.position); ZP.add(c2.clone()); });
      });
    });
    // the serving window: a wooden sill with a stack of bowls and a steamer on it, a cloth sign over it, the stove and the pot behind
    rbox(0.74, 0.03, 0.2, 0.012, wood, 0, 0.405, -0.45, ZP);
    [-0.34, 0.34].forEach((x) => rbox(0.04, 0.36, 0.07, 0.01, redDark, x, 0.56, -0.5, ZP)); rbox(0.72, 0.04, 0.07, 0.01, redDark, 0, 0.735, -0.5, ZP);
    const zf = inkSign('斋 饭', 0.3, 0.1, '#33506b', '#f0ead8', '#f0ead8'); zf.position.set(0, 0.84, -0.468); Z.add(zf);
    const shed = std(0x3a2e26, 0.95);
    rbox(0.92, 0.9, 0.03, 0.01, shed, 0, 0.55, -0.735, ZP); [-0.46, 0.46].forEach((x) => rbox(0.03, 0.9, 0.22, 0.01, shed, x, 0.55, -0.63, ZP));
    rbox(0.6, 0.24, 0.17, 0.02, stoneDark, 0, 0.24, -0.63, ZP);
    ZP.add(fCyl(0.11, 0.085, 0.07, 0x2a2a2c, 0.05, 0.395, -0.63, 0.5)); const zc = fDisc(0.1, 0xf4f1e6, 0.432, 0.5); zc.position.x = 0.05; zc.position.z = -0.63; ZP.add(zc);
    [0, 1].forEach((k) => ZP.add(fCyl(0.05, 0.05, 0.028, k ? 0xbf9a5e : 0xc9a56a, -0.22, 0.434 + k * 0.03, -0.45, 0.8))); ZP.add(fCyl(0.052, 0.054, 0.012, 0x9a7a4a, -0.22, 0.484, -0.45, 0.8));
    [0, 1, 2, 3].forEach((k) => { const b = bowlOf(0.03, 0.024); b.position.set(0.24, 0.42 + k * 0.009, -0.45); ZP.add(b); });
    for (let n = 0; n < 3; n++) { const sm = sprite(0xffffff, 0.14, 0.3, false); sm.userData.life = n / 3; sm.userData.tap = 'zhaitang'; Z.add(sm); ztSteam.push(sm); }
    menuBoard(0.42, Z, 0.84, 0.74, -0.468);   // and the same board inside, over the right-hand table
    // HI3D slot: zhaitangMeal — the dish in front of your seat (filled by mkDish when you order); origin = table top at your place
    mealSlot = slot('zhaitangMeal', Z, 0.66, TB, -0.085); mealSlot.scale.setScalar(1.2);   // (a little larger than life, so it reads from the door)
    // the little daoist's own bowl at the other table, on the table only while he's eating
    npcMeal = new THREE.Group(); npcMeal.position.set(-0.8, TB, -0.14); npcMeal.visible = false; Z.add(npcMeal);
    { const b = bowlOf(0.04, 0.03); npcMeal.add(b); npcMeal.add(fDisc(0.034, 0xb8854a, 0.024, 0.3)); const nd = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0032, 5, 14), fm(0xf0e2b0)); nd.rotation.x = Math.PI / 2; nd.position.y = 0.026; npcMeal.add(nd); }
    hitBox(3.0, 1.75, 1.5, 0, 0.9, 0, Z, 'zhaitang');
    Z.traverse((o) => { if (o.isMesh) { if (!o.userData.tap) o.userData.tap = 'zhaitang'; o.castShadow = !o.userData.noShadow; o.receiveShadow = !o.userData.noShadow; } });
  }

  // ---------------- 山中自在柜 (自动贩卖机, 崽 11-15 晚): one vending machine stands against the 斋堂's east wall, beside the
  // right-hand red pillar, facing out — "the only bit of real-world tech in the temple". Still honest: 自取 · 投香火.
  // HI3D slot vendingMachine — `vend` is the slot group. Its origin is the centre of the machine's footprint on the floor, the
  // front (glass, screen) faces local +z (= world +x, east, away from the wall), y up, the back at local z = -0.12.
  // 0.6.0 (11-16): the code-built placeholder is gone; the body is the Hi3D model (store-art/hi3d/v_s2_r.glb, 7.6k triangles,
  // one texture). three r128's global build has no GLTFLoader and the container allows no fetch, so mkvend.py unpacks the GLB
  // into a base64 string (build.py puts it at VEND_MESH below) and a texture; the mesh was decoded here. (v24: replaced by the code-built machine below)
  // The model is 0.63 x 1.0 x 0.29; it stands here as VEND_W x VEND_H x VEND_D (the slot was 0.47 x 0.60 x 0.24: kept a little
  // slimmer than that so the bottles on its shelves aren't stretched more than a tenth).
  const VEND_W = 0.43, VEND_H = 0.62, VEND_D = 0.22;
  const vend = slot('vendingMachine', world, VEND[0], ZT_H + 0.12, VEND[1]); vend.rotation.y = Math.PI / 2;
  const vendBody = new THREE.Group(); vend.add(vendBody);
  {
    // a stone pad under it, level with the 斋堂's platform (part of the building: it stays when the model is swapped)
    if (ZHAI_OPEN) { rbox(0.3, 0.5, 0.68, 0.03, stoneDark, 1.58, -0.22, 0, zhaitang); rbox(0.27, 0.14, 0.62, 0.03, stone, 1.575, 0.05, 0, zhaitang); }
    const B = vendBody;
    // (11-17 v24) built in code again, from the owner-approved art store-art/hi3d/cmp_1117/1_front.png (the Hi3D mesh is gone:
    // its UV seams showed at any distance). Local: x across the front, y up from the floor, front face z = 0.10, back z = -0.12.
    // Plain lemon body (lit like the walls); one texture (mkvendpanel.py, v24; v25 uses mkvendfront.py) for the control area below the
    // window and the 24H badge; a real recessed window with two shelves, a strip light and the goods drawn from the item art.
    // About 12 draw calls, ~1.5k triangles.
    const VY = new THREE.Color(0xfeca02);   // = the yellow in the front texture, matched as rendered (the converted-to-linear value came out orange)
    // (v25) one texture for the whole front (mkvendfront.py -> zz-vendfront.webp: 1_front.png x 67..501, y 78..678 in the left
    // 742x1024): the body's front quads and the window's back plane both sample it. art px -> local: x = -W/2 + (px-67)/434*W,
    // y = yt - (py-78)/600*(yt-yb); u = (px-67)/434*742/1024, v = 1 - (py-78)/600.
    const fz = 0.1, bz = -0.12, yb = 0.042, yt = 0.611, rz = 0.04;   // rz: back wall of the window recess
    const AX = (p) => -VEND_W / 2 + (p - 67) / 434 * VEND_W, AY = (p) => yt - (p - 78) / 600 * (yt - yb), AU = (p) => (p - 67) / 434 * 742 / 1024, AV = (p) => 1 - (p - 78) / 600;
    const wx0 = AX(92), wx1 = AX(442), wy1 = AY(122), wy0 = AY(347);
    const yel = std(VY, 0.7), fmat = std(0xffffff, 0.7, { color: VY.clone() });
    const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    // the frame around the window: boxes from the recess wall to the front, with their own front faces dropped (the textured quads are the front)
    const noFront = (g) => { const a = Array.from(g.index.array); a.splice(24, 6); g.setIndex(a); return g; };
    const fd = fz - rz, fc = rz + fd / 2;
    const frame = [bx(VEND_W, wy0 - yb, fd, 0, (yb + wy0) / 2, fc), bx(VEND_W, yt - wy1, fd, 0, (wy1 + yt) / 2, fc),
      bx(wx0 + VEND_W / 2, wy1 - wy0, fd, (wx0 - VEND_W / 2) / 2, (wy0 + wy1) / 2, fc), bx(VEND_W / 2 - wx1, wy1 - wy0, fd, (wx1 + VEND_W / 2) / 2, (wy0 + wy1) / 2, fc)].map(noFront);
    const back = rboxGeo(VEND_W, yt - yb, rz - 0.002 - bz, 0.008).translate(0, (yb + yt) / 2, (bz + rz - 0.002) / 2);   // wholly behind the recess wall (2mm)
    // front quads (four around the window), UV'd onto the art, same plane z = fz as the frame's front edges
    const quad = (px0, py0, px1, py1) => { const g = new THREE.PlaneGeometry(AX(px1) - AX(px0), AY(py0) - AY(py1)).translate((AX(px0) + AX(px1)) / 2, (AY(py0) + AY(py1)) / 2, fz); const a = g.attributes.uv; for (let k = 0; k < 4; k++) a.setXY(k, a.getX(k) ? AU(px1) : AU(px0), a.getY(k) ? AV(py0) : AV(py1)); return g; };
    const front = [quad(67, 347, 501, 678), quad(67, 78, 501, 122), quad(67, 122, 92, 347), quad(442, 122, 501, 347)];
    // body = one mesh, two materials: group 0 the plain yellow (back block + frame), group 1 the textured front
    const parts = [back].concat(frame), g0 = mergeGeo(parts.map((g) => g.index ? g : g)), g1 = mergeGeo(front), bodyG = mergeGeo([g0, g1]);
    bodyG.clearGroups(); bodyG.addGroup(0, g0.index.count, 0); bodyG.addGroup(g0.index.count, g1.index.count, 1);
    B.add(new THREE.Mesh(bodyG, [yel, fmat]));
    B.add(new THREE.Mesh(bx(VEND_W - 0.002, 0.009, fz - bz - 0.002, 0, yt + 0.0045, (fz + bz) / 2), std(0x141414, 0.6)));            // black top band (flush)
    B.add(new THREE.Mesh(bx(VEND_W - 0.006, 0.012, fz - bz - 0.006, 0, yb - 0.006, (fz + bz) / 2), std(VY.clone().multiplyScalar(0.55), 0.75)));   // darker base band
    const ft = []; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => ft.push(new THREE.CylinderGeometry(0.011, 0.013, 0.036, 10).translate(sx * (VEND_W / 2 - 0.03), 0.018, sz * 0.075 - 0.01)));
    B.add(new THREE.Mesh(mergeGeo(ft), std(0x9a9a9a, 0.4, { metalness: 0.5 })));
    // the window: dark side walls 2mm inside the frame's, the art at the back (a little self-lit so it reads bright), thin glass
    const ww = wx1 - wx0, wh = wy1 - wy0, wcx = (wx0 + wx1) / 2, wcy = (wy0 + wy1) / 2;
    const inner = new THREE.BoxGeometry(ww - 0.004, wh - 0.004, fd).translate(wcx, wcy, fc + 0.002); { const a = Array.from(inner.index.array); a.splice(24, 12); inner.setIndex(a); }   // no front, no back
    B.add(new THREE.Mesh(inner, std(0x3d342c, 0.9, { side: THREE.BackSide })));
    const wmat = std(0xffffff, 0.7, { emissive: 0xffffff, emissiveIntensity: 0.3 });
    B.add(new THREE.Mesh(quad(92, 122, 442, 347).translate(0, 0, rz + 0.001 - fz), wmat));
    B.add(new THREE.Mesh(new THREE.PlaneGeometry(ww, wh).translate(wcx, wcy, fz - 0.003), std(0xdfeef2, 0.05, { transparent: true, opacity: 0.15, depthWrite: false })));
    if (ZHAI_OPEN) texLoader.load('taoist-tex/zz-vendfront.webp', (tx) => { tx.encoding = THREE.sRGBEncoding; tx.anisotropy = renderer.capabilities.getMaxAnisotropy(); fmat.map = tx; fmat.color.setRGB(1, 1, 1); fmat.needsUpdate = true; wmat.map = tx; wmat.emissiveMap = tx; wmat.needsUpdate = true; });
    hitBox(0.5, 0.68, 0.34, 0, 0.34, 0.03, vend, 'shop');
    vend.traverse((o) => { if (o.isMesh) { if (!o.userData.tap) o.userData.tap = 'shop'; o.castShadow = true; o.receiveShadow = false; } });   // (v25) no shadow receiving: no acne on the thin frame
    if (!ZHAI_OPEN) world.remove(vend);   // built all the same (so nothing else shifts), but not in the scene: not drawn, not tappable, no shadow
  }
  // ---------------- 停猫处 / 停狗处: a food bowl and a water bowl each, under the main hall's front eaves at either end of the
  // veranda (the cat on the left, the dog on the right, the incense burner between them); a small wooden sign on the corner pillar.
  const FEED = {}, FEED_Z = HZ + 1.19 * HS;
  [['cat', -1, '停猫处'], ['dog', 1, '停狗处']].forEach((q) => {
    const who = q[0], sd = q[1], fx = HX + sd * 1.95 * HS, g = new THREE.Group(); g.position.set(fx, HALL_Y, FEED_Z); world.add(g);
    const f = FEED[who] = { g, lvl: 0, want: 0, x: fx, z: FEED_Z, stand: [fx, FEED_Z + 0.3], eat: [fx - sd * 0.32, FEED_Z + 0.14] };
    const bowlMat = std(who === 'cat' ? 0xd9d2c0 : 0x8a6a4a, 0.5), waterBowlMat = std(0xe4ecee, 0.35);
    bowlMat.side = waterBowlMat.side = THREE.DoubleSide;
    // a hollow bowl (lathe profile: foot, outer wall, rim, inner wall, inner floor), so you can see into it
    const bowlGeo = () => new THREE.LatheGeometry([[0, 0], [0.044, 0], [0.047, 0.006], [0.058, 0.03], [0.062, 0.04], [0.057, 0.041], [0.052, 0.03], [0.044, 0.01], [0, 0.008]].map((q) => new THREE.Vector2(q[0], q[1])), 24);
    // HI3D slot: catFood / dogFood — the food bowl; origin = where it sits on the floor
    const fb = slot(who + 'Food', g, -0.13, 0, 0.09); fb.add(new THREE.Mesh(bowlGeo(), bowlMat));
    // HI3D slot: catWater / dogWater — the water bowl (pale glaze, both pets)
    const wb = slot(who + 'Water', g, 0.13, 0, 0.09); wb.add(new THREE.Mesh(bowlGeo(), waterBowlMat));
    // what you put in them (kept outside the slots, so it still shows over a swapped-in model): kibble, grain by grain, and water
    f.food = new THREE.Group(); f.food.position.set(-0.13, 0, 0.09); g.add(f.food);
    { const kib = std(who === 'cat' ? 0x9a6a3a : 0x7a4a26, 0.9), kg = new THREE.SphereGeometry(who === 'cat' ? 0.009 : 0.011, 6, 4);
      for (let k = 0; k < 34; k++) { const a = k * 2.39996, r = 0.041 * Math.sqrt((k + 0.5) / 34), m = new THREE.Mesh(kg, kib);
        m.position.set(Math.cos(a) * r, 0.016 + (k % 3) * 0.003 + (1 - r / 0.041) * 0.02, Math.sin(a) * r); m.rotation.set(k, k * 0.7, 0); m.scale.set(1, 0.75, 1.15); f.food.add(m); } }
    f.water = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20).rotateX(-Math.PI / 2), std(0x7fb0bd, 0.12)); f.water.position.set(0.13, 0.03, 0.09); g.add(f.water);
    f.food.visible = f.water.visible = false;
    f.fb = [fx - 0.13, FEED_Z + 0.09]; f.wb = [fx + 0.13, FEED_Z + 0.09];   // the food bowl and the water bowl (world x, z)
    hitBox(0.42, 0.22, 0.26, 0, 0.1, 0.03, g, who + 'Bowl');
    // HI3D slot: catSign / dogSign — the little wooden sign, hung on the corner pillar facing the courtyard
    const sg = slot(who + 'Sign', world, HX + sd * 1.95 * HS, HALL_Y + 0.16, HZ + HFZ * HS + 0.135);
    const board = petSign(who, q[2]); board.userData.tap = who + 'Sign'; sg.add(board);
    if (who === 'cat') {
      // HI3D slot: catCushion — the cat's seat: a soft, lumpy, slightly squashed cushion (about 1.5x the old round one, so the
      // whole cat fits on it), out in front of the pillar on the outer side of the food bowl; a ball of yarn behind it
      const CU = [sd * 0.31, 0.205], cu = slot('catCushion', g, CU[0], 0, CU[1]);
      const pg = new THREE.SphereGeometry(1, 28, 12), pp = pg.attributes.position;
      for (let k = 0; k < pp.count; k++) {
        const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k), a = Math.atan2(z, x), rr = Math.hypot(x, z);
        const lob = 1 + 0.055 * Math.sin(2 * a + 0.7) + 0.04 * Math.sin(3 * a + 2.1) + 0.022 * Math.sin(5 * a + 0.4);   // an uneven outline (fixed, not random)
        const hy = y > 0 ? 0.031 * (1 - 0.3 * (1 - rr) * (1 - rr)) * (1 + 0.1 * Math.sin(3 * a + 1.2) * rr) : 0.024;       // a sat-in dip in the middle, a puffy rim
        pp.setXYZ(k, x * 0.13 * lob, y * hy, z * 0.141 * lob);
      }
      pg.computeVertexNormals();
      const pad = new THREE.Mesh(pg, std(0x9a4a3a, 0.95)); pad.position.y = 0.024; cu.add(pad);
      const yarn = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), std(0xe6c36a, 0.9)); yarn.position.set(sd * 0.06, 0.032, -0.19); cu.add(yarn);
      const end = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 5), yarn.material); end.rotation.set(0, 1.25, Math.PI / 2); end.position.set(sd * 0.06 + 0.014, 0.005, -0.235); cu.add(end);
      f.eat = [fx + CU[0], FEED_Z + CU[1]];            // the cat sits on its cushion, the food bowl a neck's reach away
      f.sip = [fx - 0.018, FEED_Z + 0.238];            // ...and steps round to here for a drink
    } else {
      // HI3D slot: dogStick — the stick it sometimes carries about, lying by its bowls
      const st = slot('dogStick', g, sd * 0.36, 0.014, -0.12), bark = std(0x6b4a30, 0.9);
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.26, 6), bark); a.rotation.set(0, 0.5, Math.PI / 2); st.add(a);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.08, 5), bark); b.rotation.set(0, -0.5, Math.PI / 2); b.position.set(0.05, 0, -0.035); st.add(b);
      f.eat = [fx - sd * 0.425, FEED_Z + 0.13];        // the dog stands on the inner side, its muzzle over the food bowl
      f.sip = [fx - sd * 0.116, FEED_Z + 0.261];       // ...and steps round to here for a drink
      f.eat = [f.fb[0] + (f.eat[0] - f.fb[0]) * DOG_S, f.fb[1] + (f.eat[1] - f.fb[1]) * DOG_S]; f.sip = [f.wb[0] + (f.sip[0] - f.wb[0]) * DOG_S, f.wb[1] + (f.sip[1] - f.wb[1]) * DOG_S];   // (a smaller dog stands that much nearer its bowls)
    }
    const faceOf = (p, b) => Math.atan2(-(b[1] - p[1]), b[0] - p[0]);
    f.faceEat = faceOf(f.eat, f.fb); f.faceSip = faceOf(f.sip, f.wb);
    g.traverse((o) => { if (o.isMesh && !o.userData.tap) { o.userData.tap = who + 'Bowl'; o.castShadow = true; } });
  });
  const CAT_EAT = new THREE.Vector3(FEED.cat.eat[0], HALL_Y + 0.045, FEED.cat.eat[1]), DOG_FACE = FEED.dog.faceEat;
  // places the little daoists and the dog wander between: the courtyard, the pond, the stairway, the tea pines, the well, the lookout, the bamboo
  const WALK = [[HX - 0.8, 1.4], [HX + 0.9, 1.3], [0.9, 0.2], [0.4, -0.6], [HX - 3.2, -0.2], [-1.2, 2.3], [0.2, 3.1], [3.4, 2.3], [-3.6, 2.6], [HX + 0.4, -0.5], [1.6, 1.4],
    [4.6, -1.2], [3.8, -3.3], [6.9, -2.0], [7.9, -2.4], [5.6, -6.2], [-0.4, 4.3], [-2.0, 7.0], [2.4, -0.8], [-4.0, -0.6], [ZT_FRONT[0] + 0.4, ZT_FRONT[1] + 0.1]];
  const SHELTER = [[HX - 1.6, -1.25], [HX + 1.6, -1.25], [HX, -1.25], [GATE[0], GATE[1]]];   // under the hall eaves, and the gate
  // things people walk around rather than through
  const OBST = [{ x: HX, z: 0.55, r: 0.45 }, { x: TEA_AT[0], z: TEA_AT[1], r: 0.5 }];
  // the bell house: you climb its steps; its pillars, the bell and the platform edges (all but the step side) keep you on it / off it
  [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach((q) => { const w2 = bellWorld(q[0], q[1]); OBST.push({ x: w2[0], z: w2[1], r: 0.11 }); });
  { const w2 = bellWorld(0, 0); OBST.push({ x: w2[0], z: w2[1], r: 0.22 }); }
  for (let k = -4; k <= 4; k++) { [[-0.8, k * 0.2], [k * 0.2, -0.8], [k * 0.2, 0.8]].forEach((q) => { const w2 = bellWorld(q[0], q[1]); OBST.push({ x: w2[0], z: w2[1], r: 0.2, edge: 1 }); }); }
  [[0.8, -0.6], [0.8, -0.8], [0.8, 0.6], [0.8, 0.8]].forEach((q) => { const w2 = bellWorld(q[0], q[1]); OBST.push({ x: w2[0], z: w2[1], r: 0.2, edge: 1 }); });
  // the hall: its pillars and the altar platform along the back
  HCOLS.forEach((x) => [HFZ, HBZ].forEach((z) => OBST.push({ x: HX + x * HS, z: HZ + z * HS, r: 0.15 })));
  [-1.95, 1.95].forEach((x) => OBST.push({ x: HX + x * HS, z: HZ - 0.05 * HS, r: 0.15 }));
  // the altar platform and the back wall behind it: one solid band you can't walk through (circles for walking, a capsule for planning)
  for (let k = -3; k <= 3; k++) OBST.push({ x: HX + k * 0.55 * HS, z: HZ - 0.95 * HS, r: 0.42, edge: 1 });
  const CAPS = [{ ax: HX - 1.95 * HS, az: HZ - 0.92 * HS, bx: HX + 1.95 * HS, bz: HZ - 0.92 * HS, r: 0.42 }, { ax: ZT[0] - 0.95, az: ZT[1], bx: ZT[0] + 0.95, bz: ZT[1], r: 0.82 }];   // the hall's back wall; the 斋堂 (solid: you're walked in and out by stepDine)
  if (ZHAI_OPEN) [-0.15, 0.15].forEach((z) => OBST.push({ x: ZT[0] + 1.56, z: ZT[1] + z, r: 0.27 }));   // the vending machine on its pad
  [-0.5, 0, 0.5].forEach((x) => OBST.push({ x: HX + x * HS, z: HZ - 0.3 * HS, r: 0.2 }));   // the offering table
  OBST.push({ x: HX + 1.0 * HS, z: HZ + 0.12 * HS, r: 0.26 });   // the 功德箱
  // 0.5.1 (玩家一粟 11-15, "然后卡住了"): the lot table had one r=0.2 circle in its middle, but the top is 0.73 x 0.44 turned 0.35 rad,
  // and you were stood 0.3 from its centre to shake the tube: knees inside the table, corners open to walk into. Now three circles
  // along its long side cover the whole top, and the place you stand is half a metre out, square in front of it.
  const LOT_AT = [HX - 1.55 * HS, HZ - 0.55 * HS], LOT_RY = 0.35;
  [-0.2, 0, 0.2].forEach((u) => OBST.push({ x: LOT_AT[0] + Math.cos(LOT_RY) * u, z: LOT_AT[1] - Math.sin(LOT_RY) * u, r: 0.27 }));
  const LOT_STAND = [LOT_AT[0] + Math.sin(LOT_RY) * 0.52, LOT_AT[1] + Math.cos(LOT_RY) * 0.52];
  OBST.push({ x: HX + 1.62 * HS, z: HZ - 0.55 * HS, r: 0.2 });   // the bookshelf
  LANTERNS_AT.forEach((p) => OBST.push({ x: p[0], z: p[1], r: 0.22 }));
  benchSpots.forEach((b) => OBST.push({ x: b.x, z: b.z, r: 0.3 }));
  ROCKS_AT.forEach((q) => OBST.push({ x: q[0], z: q[1], r: q[2] + 0.12 }));
  AUTUMN_AT.forEach((q) => OBST.push({ x: q[0], z: q[1], r: 0.22 }));
  TREES_AT.forEach((q) => OBST.push({ x: q[0], z: q[1], r: q[2] }));
  BAMBOO_CLUMPS.forEach((q) => OBST.push({ x: q[0], z: q[1], r: 0.48 }));
  LOOK_RAIL.forEach((q) => OBST.push({ x: q[0], z: q[1], r: 0.12 }));
  OBST.push({ x: WELL[0], z: WELL[1], r: 0.45 });
  [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]].forEach((q) => { const w2 = pavLocal(q[0], q[1]); OBST.push({ x: w2[0], z: w2[1], r: 0.12 }); });
  { const b2 = pavLocal(-0.05, -0.12); OBST.push({ x: b2[0], z: b2[1], r: 0.3 }); }   // you were walking into the boulders   // the dog was walking straight over the benches
  [-1, 1].forEach((sd) => OBST.push({ x: GATE[0] + sd * 0.6 * GATE_S * Math.cos(GATE_RY), z: GATE[1] - sd * 0.6 * GATE_S * Math.sin(GATE_RY), r: 0.16 }));
  [FEED.cat, FEED.dog].forEach((f) => OBST.push({ x: f.x, z: f.z - 0.03, r: 0.16 }));   // the bowls
  OBST.push({ x: BELL[0], z: BELL[1], r: 0.98, nav: 1 });   // for planning only: go round the bell house as one thing unless you're climbing it
  const steer = (pos) => {
    // nobody walks on the water: step back out to the stone rim
    const pq = pondD(pos.x, pos.z);
    if (pq < 0.97) { const a = Math.atan2((pos.z - PZ) / PRZ, (pos.x - PX) / PRX); pos.x = PX + Math.cos(a) * PRX * 0.97; pos.z = PZ + Math.sin(a) * PRZ * 0.97; }
    OBST.forEach((o) => {
      if (o.nav) return;
      const d = Math.hypot(pos.x - o.x, pos.z - o.z) || 1e-6;
      if (d < o.r) { pos.x = o.x + (pos.x - o.x) / d * o.r; pos.z = o.z + (pos.z - o.z) / d * o.r; }
    });
  };
  // nudge a point out of everything it sits in (a turn point beside the burner can land inside a lantern)
  const clear = (p, pad) => {
    for (let k = 0; k < 4; k++) {
      let moved = false;
      for (const o of OBST) {
        if (o.nav) continue;
        const R = o.r + (pad || 0), dx = p[0] - o.x, dz = p[1] - o.z, d = Math.hypot(dx, dz);
        if (d < R) { const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0; p[0] = o.x + nx * R; p[1] = o.z + nz * R; moved = true; }
      }
      if (pondD(p[0], p[1]) < 1.04) { const a = Math.atan2((p[1] - PZ) / PRZ, (p[0] - PX) / PRX); p[0] = PX + Math.cos(a) * PRX * 1.06; p[1] = PZ + Math.sin(a) * PRZ * 1.06; moved = true; }
      if (!moved) break;
    }
    return p;
  };
  // around the pond by its rim: if the straight line would cross water, go round the shorter way
  const RING_N = 20, RING = [];
  for (let k = 0; k < RING_N; k++) { const a = k / RING_N * Math.PI * 2; RING.push([PX + Math.cos(a) * PRX * 1.1, PZ + Math.sin(a) * PRZ * 1.1]); }
  const crossesPond = (ax, az, bx, bz) => { for (let k = 1; k < 20; k++) { const q = k / 20; if (pondD(ax + (bx - ax) * q, az + (bz - az) * q) < 1.0) return true; } return false; };
  const pondLegs = (fx, fz, tx, tz) => {
    if (!crossesPond(fx, fz, tx, tz)) return [[tx, tz]];
    const angOf = (x, z) => Math.atan2((z - PZ) / PRZ, (x - PX) / PRX);
    const ia = Math.round((angOf(fx, fz) / (Math.PI * 2)) * RING_N + RING_N) % RING_N, ib = Math.round((angOf(tx, tz) / (Math.PI * 2)) * RING_N + RING_N) % RING_N;
    const fwd = (ib - ia + RING_N) % RING_N, dir = fwd <= RING_N / 2 ? 1 : -1, steps = dir > 0 ? fwd : RING_N - fwd;
    const legs = [];
    for (let k = 0; k <= steps; k++) legs.push(clear(RING[(ia + dir * k + RING_N * 2) % RING_N].slice(), 0.05));
    legs.push([tx, tz]);
    return legs;
  };
  const detour = (fx, fz, tx, tz) => {
    if (pondD(tx, tz) < 1.02) { const a = Math.atan2((tz - PZ) / PRZ, (tx - PX) / PRX); tx = PX + Math.cos(a) * PRX * 1.04; tz = PZ + Math.sin(a) * PRZ * 1.04; }
    const out = []; let px = fx, pz = fz;
    pondLegs(fx, fz, tx, tz).forEach((p) => { detourObst(px, pz, p[0], p[1]).forEach((q) => out.push(q)); px = p[0]; pz = p[1]; });
    return out;
  };
  const ptSeg = (px, pz, ax, az, bx, bz) => { const vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1e-9))); return Math.hypot(px - ax - u * vx, pz - az - u * vz); };
  const segSegD = (ax, az, bx, bz, cx, cz, dx, dz) => {
    const cr = (ux, uz, vx, vz) => ux * vz - uz * vx;
    const d1 = cr(bx - ax, bz - az, cx - ax, cz - az), d2 = cr(bx - ax, bz - az, dx - ax, dz - az), d3 = cr(dx - cx, dz - cz, ax - cx, az - cz), d4 = cr(dx - cx, dz - cz, bx - cx, bz - cz);
    if ((d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0)) return 0;
    return Math.min(ptSeg(ax, az, cx, cz, dx, dz), ptSeg(bx, bz, cx, cz, dx, dz), ptSeg(cx, cz, ax, az, bx, bz), ptSeg(dx, dz, ax, az, bx, bz));
  };
  // a path that bends around anything in the way
  const detourObst = (fx, fz, tx, tz) => {
    const pts = [[fx, fz], clear([tx, tz], 0.04)];
    for (let iter = 0; iter < 10; iter++) {
      let changed = false;
      // long walls first: go round the nearer end
      for (let i = 0; i < pts.length - 1 && !changed; i++) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        for (const c of CAPS) {
          if (ptSeg(ax, az, c.ax, c.az, c.bx, c.bz) < c.r || ptSeg(bx, bz, c.ax, c.az, c.bx, c.bz) < c.r) continue;
          if (segSegD(ax, az, bx, bz, c.ax, c.az, c.bx, c.bz) > c.r + 0.06) continue;
          const L = Math.hypot(c.bx - c.ax, c.bz - c.az), ux = (c.bx - c.ax) / L, uz = (c.bz - c.az) / L, R = c.r + 0.32;
          const E1 = [c.bx + ux * R, c.bz + uz * R], E0 = [c.ax - ux * R, c.az - uz * R];
          const via = (E) => Math.hypot(E[0] - ax, E[1] - az) + Math.hypot(bx - E[0], bz - E[1]);
          pts.splice(i + 1, 0, clear(via(E0) < via(E1) ? E0 : E1, 0.06)); changed = true; break;
        }
      }
      if (changed) continue;
      for (let i = 0; i < pts.length - 1 && !changed; i++) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1], vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1e-9;
        for (const o of OBST) {
          if (o.edge) continue;
          if (o.nav && (Math.hypot(ax - o.x, az - o.z) < o.r + 0.05 || Math.hypot(bx - o.x, bz - o.z) < o.r + 0.05)) continue;
          const u = ((o.x - ax) * vx + (o.z - az) * vz) / L2;
          if (u <= 0.02 || u >= 0.98) continue;
          const cx = ax + u * vx, cz = az + u * vz, dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz);
          if (d < o.r + 0.08) {
            let nx, nz;
            if (d > 1e-3) { nx = dx / d; nz = dz / d; } else { const L = Math.sqrt(L2); nx = -vz / L; nz = vx / L; }
            const R = o.r + 0.24;
            pts.splice(i + 1, 0, clear([o.x + nx * R, o.z + nz * R], 0.06));
            changed = true; break;
          }
        }
      }
      if (!changed) break;
    }
    return pts.slice(1);
  };

  // ---------------- finding the way (11-10: the mountain got big and busy enough that bending round one thing at a time kept
  // walking people into corners) — a walkability grid over the whole top, A* through it, then the path pulled taut ----------------
  const GC = 0.14, GN = Math.ceil(N / GC), gridFree = new Uint8Array(GN * GN);
  const gIdx = (x, z) => { const i = Math.floor((x + HALF) / GC), j = Math.floor((z + HALF) / GC); return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i; };
  const gX = (i) => -HALF + (i + 0.5) * GC;
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = gX(i), z = gX(j);
    let free = Math.abs(x) < HALF - 0.35 && Math.abs(z) < HALF - 0.35 && pondD(x, z) > 1.0;
    if (free) for (const o of OBST) { if (!o.nav && Math.hypot(x - o.x, z - o.z) < o.r + 0.06) { free = false; break; } }
    if (free) for (const c of CAPS) { if (ptSeg(x, z, c.ax, c.az, c.bx, c.bz) < c.r + 0.04) { free = false; break; } }
    gridFree[j * GN + i] = free ? 1 : 0;
  }
  const nearestFree = (x, z, gx2, gz2) => {
    let k = gIdx(Math.max(-HALF + 0.01, Math.min(HALF - 0.01, x)), Math.max(-HALF + 0.01, Math.min(HALF - 0.01, z)));
    if (gridFree[k]) return k;
    const ci = k % GN, cj = (k / GN) | 0;
    for (let r = 1; r < 30; r++) {
      let best = -1, bd = 1e9;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
        const q = j * GN + i; if (gridFree[q]) { let d = di * di + dj * dj; if (gx2 != null) { const L = Math.hypot(gx2 - x, gz2 - z) || 1; d -= 0.6 * r * ((di * (gx2 - x) + dj * (gz2 - z)) / L); } if (d < bd) { bd = d; best = q; } }
      }
      if (best >= 0) return best;
    }
    return k;
  };
  const lineFree = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / (GC * 0.5));
    for (let k = Math.max(1, Math.ceil(0.25 / (GC * 0.5))); k < n; k++) {   /* (the first 0.25 m is yours: you may be standing in an obstacle's margin) */ const q = gIdx(ax + (bx - ax) * k / n, az + (bz - az) * k / n); if (q < 0 || !gridFree[q]) return false; }
    return true;
  };
  const gG = new Float32Array(GN * GN), gFrom = new Int32Array(GN * GN), gSeen = new Uint32Array(GN * GN), gClosed = new Uint32Array(GN * GN);
  let gStamp = 0;
  const gridPath = (fx, fz, tx, tz) => {
    if (lineFree(fx, fz, tx, tz) && gridFree[gIdx(tx, tz)] !== 0 && pondD(tx, tz) > 1.0) return [[tx, tz]];
    const s0 = nearestFree(fx, fz, tx, tz), g0 = nearestFree(tx, tz);   // (a blocked start steps out toward the goal, never back)
    const goalFree = gridFree[gIdx(tx, tz)] === 1;
    const gx = g0 % GN, gz = (g0 / GN) | 0;
    gStamp++;
    const heap = [], push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; const tmp3 = heap[p]; heap[p] = heap[i]; heap[i] = tmp3; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; const tmp3 = heap[m]; heap[m] = heap[i]; heap[i] = tmp3; i = m; } } return top; };
    gG[s0] = 0; gFrom[s0] = -1; gSeen[s0] = gStamp; push(s0, 0);
    let found = false, steps = 0;
    while (heap.length && steps++ < 40000) {
      const k = pop()[1];
      if (gClosed[k] === gStamp) continue;
      gClosed[k] = gStamp;
      if (k === g0) { found = true; break; }
      const i = k % GN, j = (k / GN) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= GN || nj >= GN) continue;
        const q = nj * GN + ni; if (!gridFree[q] || gClosed[q] === gStamp) continue;
        if (di && dj && (!gridFree[j * GN + ni] || !gridFree[nj * GN + i])) continue;   // no cutting corners
        const g = gG[k] + (di && dj ? 1.4142 : 1);
        if (gSeen[q] !== gStamp || g < gG[q]) { gSeen[q] = gStamp; gG[q] = g; gFrom[q] = k; push(q, g + Math.hypot(ni - gx, nj - gz)); }
      }
    }
    if (!found) return [];   // nowhere to go (callers say so instead of walking anywhere)
    const cells = []; for (let k = g0; k >= 0; k = gFrom[k]) cells.push([gX(k % GN), gX((k / GN) | 0)]);
    cells.reverse();
    if (goalFree) cells.push([tx, tz]);
    // pull it taut: from each point jump to the farthest one still in plain sight
    const out = []; let cx = fx, cz = fz, i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !lineFree(cx, cz, cells[j][0], cells[j][1])) j--;
      out.push(cells[j]); cx = cells[j][0]; cz = cells[j][1]; i = j + 1;
    }
    return out;
  };
  const walkers = [];
  const addWalker = (g, opt) => {
    const p = WALK[Math.floor(rnd() * WALK.length)];
    g.position.set(p[0], groundAt(p[0], p[1]), p[1]);
    world.add(g);
    const w = Object.assign({ g, to: null, wait: 60 + rnd() * 200, phase: rnd() * 6 }, opt);
    walkers.push(w);
    return w;
  };
  // faces: smiling crescent eyes, and closed calm eyes for sitting still
  const faceTex = (calm) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(240,140,140,.55)';
    x.beginPath(); x.ellipse(30, 78, 15, 9, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(98, 78, 15, 9, 0, 0, 7); x.fill();
    x.strokeStyle = '#3a2a22'; x.lineWidth = 6; x.lineCap = 'round';
    if (calm) { x.beginPath(); x.moveTo(26, 60); x.lineTo(46, 62); x.moveTo(82, 62); x.lineTo(102, 60); x.stroke(); }
    else { x.beginPath(); x.arc(37, 64, 11, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); x.beginPath(); x.arc(91, 64, 11, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }
    x.lineWidth = 4; x.beginPath(); x.arc(64, 84, 8, Math.PI * 0.15, Math.PI * 0.85); x.stroke();
    const t = new THREE.CanvasTexture(c); return t;
  };
  const FACE_SMILE = faceTex(false), FACE_CALM = faceTex(true);
  const robeProfile = [[0, 0.004], [0.128, 0.004], [0.122, 0.02], [0.104, 0.07], [0.088, 0.15], [0.074, 0.22], [0.062, 0.275], [0.048, 0.305], [0, 0.315]].map((p) => new THREE.Vector2(p[0], p[1]));
  const collarMat = std(0x2f3540, 0.8), cupMat = std(0xe8e2d4, 0.4), teaMat = std(0x8a6a2a, 0.3);
  const daotong = (robeMat) => {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body);                  // tilts for a bow
    const robeM = new THREE.Mesh(new THREE.LatheGeometry(robeProfile, 18), robeMat); body.add(robeM);
    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.105, 0.03, 18), std(0x2f3540, 0.8)); sash.position.y = 0.17; body.add(sash);
    const collars = [-1, 1].map((side) => { const cl = rbox(0.014, 0.1, 0.02, 0.006, collarMat, 0.055, 0.255, side * 0.022, body); cl.rotation.x = side * 0.55; return cl; });
    const feet = [-1, 1].map((side) => rbox(0.06, 0.03, 0.045, 0.014, hairBlack, 0.05, 0.016, side * 0.04, body));
    const lap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), robeMat);
    lap.scale.set(0.11, 0.05, 0.13); lap.position.set(0.075, 0.05, 0); lap.visible = false; body.add(lap);
    const cup = new THREE.Group(); cup.position.set(0.12, 0.16, 0); cup.visible = false; body.add(cup);
    const cupM = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.035, 14), cupMat); cup.add(cupM);
    const teaTop = new THREE.Mesh(new THREE.CircleGeometry(0.021, 14), teaMat); teaTop.rotation.x = -Math.PI / 2; teaTop.position.y = 0.015; cup.add(teaTop);
    const cupSteam = sprite(0xffffff, 0.07, 0.45, false); cupSteam.position.y = 0.06; cup.add(cupSteam);
    const headG = new THREE.Group(); headG.position.y = 0.4; body.add(headG);
    headG.add(new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skin));
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.108, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairBlack);
    hair.rotation.z = 0.5; hair.position.set(-0.008, 0.005, 0); headG.add(hair);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), hairBlack); bun.position.set(-0.02, 0.11, 0); headG.add(bun);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 6), std(0xc9a24a, 0.5)); pin.rotation.x = Math.PI / 2; pin.position.set(-0.02, 0.12, 0); headG.add(pin);
    const faceMat = new THREE.MeshBasicMaterial({ map: FACE_SMILE, transparent: true, depthWrite: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), faceMat);
    face.position.set(0.1, -0.012, 0); face.rotation.y = Math.PI / 2; headG.add(face);
    const arms = [-1, 1].map((side) => {
      const sh = new THREE.Group(); sh.position.set(0, 0.255, side * 0.085); body.add(sh);
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.058, 0.15, 12, 1, true), robeMat); sl.material.side = THREE.DoubleSide; sl.position.y = -0.07; sh.add(sl);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), skin); hand.position.y = -0.14; sh.add(hand);
      sh.userData.side = side;
      return sh;
    });
    g.userData.fig = { collars, body, robeM, sash, feet, headG, faceMat, arms, lap, cup, cupSteam, a: { walk: 0, sit: 0, gong: 0, bow: 0, strike: 0, hold: 0, sip: 0, phase: Math.random() * 6 } };
    g.traverse((o) => { if (o.isMesh) { o.userData.tap = 'daotong'; o.castShadow = o !== face; } });
    return g;
  };
  // one place that poses a figure; targets ease in so nothing snaps
  const poseFig = (g, tgt) => {
    const f = g.userData.fig, a = f.a, k = 0.12;
    ['walk', 'sit', 'gong', 'bow', 'strike', 'hold', 'sip'].forEach((n) => { a[n] += ((tgt[n] || 0) - a[n]) * k; });
    if (tgt.walk) a.phase += 0.32;
    const sw = Math.sin(a.phase), free = Math.max(0, 1 - a.gong - a.sit - a.strike - a.hold);
    const breathe = 1 + Math.sin(t * 0.05 + a.phase) * 0.012;
    // sitting: the robe settles a little and the crossed legs show in front, rather than sinking into the ground
    f.robeM.scale.set(1 + 0.12 * a.sit, (1 - 0.3 * a.sit) * breathe, 1 + 0.12 * a.sit);
    f.lap.visible = a.sit > 0.3;
    f.lap.scale.set(0.115 * a.sit, 0.05, 0.135);
    f.sash.position.y = 0.17 - 0.05 * a.sit;
    f.collars.forEach((cl) => { cl.position.y = 0.255 - 0.085 * a.sit; cl.position.x = 0.055 + 0.012 * a.sit; });   // the collar settles with the robe instead of poking out under the chin
    f.headG.position.y = 0.4 - 0.09 * a.sit + Math.abs(sw) * 0.01 * a.walk;
    f.headG.rotation.z = -0.12 * a.bow + 0.04 * a.sit - 0.25 * a.sip;
    f.body.rotation.x = sw * 0.012 * a.walk;                 // barely any sideways sway
    f.body.rotation.z = -0.38 * a.bow - 0.05 * a.walk;       // a slight lean into the walk
    f.feet.forEach((ft, n) => { ft.visible = a.sit < 0.5; ft.position.x = 0.05 + (n ? -sw : sw) * 0.04 * a.walk; });
    f.arms.forEach((sh) => {
      const side = sh.userData.side;
      sh.position.y = 0.255 - 0.08 * a.sit;
      const swing = (side > 0 ? sw : -sw) * 0.4 * a.walk * free;
      sh.rotation.z = swing + 1.15 * a.gong + 0.7 * a.sit * (1 - a.hold) + (side > 0 ? 1.6 * a.strike : 0.2 * a.strike) + a.hold * (0.95 + 0.55 * a.sip);
      sh.rotation.x = -side * (0.5 * a.gong + 0.5 * a.sit * (1 - a.hold) + 0.42 * a.hold) + side * 0.1 * free;
    });
    f.cup.visible = a.hold > 0.4;
    if (f.cup.visible) { const q = (t * 0.01) % 1; f.cupSteam.position.y = 0.04 + q * 0.08; f.cupSteam.material.opacity = (1 - q) * 0.5; f.cupSteam.scale.setScalar(0.04 + q * 0.06); }
    f.cup.position.set(0.125 + 0.02 * a.sip, 0.15 - 0.06 * a.sit + 0.1 * a.sip, 0);
    const calm = a.sit > 0.5;
    if ((f.faceMat.map === FACE_CALM) !== calm) { f.faceMat.map = calm ? FACE_CALM : FACE_SMILE; f.faceMat.needsUpdate = true; }
  };
  addWalker(daotong(robe), { speed: 0.006, kind: 'person' });
  addWalker(daotong(robe2), { speed: 0.005, kind: 'person' });
  // a yellow village dog (田园犬)
  const dog = (() => {
    const g = new THREE.Group(), fur = std(0xc9944f, 0.85), furL = std(0xe8cfa4, 0.85);
    rbox(0.34, 0.15, 0.15, 0.06, fur, 0, 0.2, 0, g);
    // the head is its own group, hinged at the neck, so it can go down into a bowl (stepEat)
    const headG = new THREE.Group(); headG.position.set(0.14, 0.27, 0); g.add(headG); g.userData.headG = headG;
    rbox(0.16, 0.13, 0.13, 0.05, fur, 0.06, 0.03, 0, headG);
    rbox(0.08, 0.06, 0.08, 0.025, furL, 0.16, 0.01, 0, headG);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), hairBlack); nose.position.set(0.205, 0.02, 0); headG.add(nose);
    [-1, 1].forEach((side) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), hairBlack); e.position.set(0.135, 0.065, side * 0.042); headG.add(e); });
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), std(0xd86a6a, 0.6)); tongue.scale.set(1, 0.5, 1.2); tongue.position.set(0.19, -0.015, 0); headG.add(tongue);
    [-1, 1].forEach((side) => { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 4), fur); ear.position.set(0.04, 0.12, side * 0.045); headG.add(ear); });
    const legs = [[0.12, 0.05], [0.12, -0.05], [-0.12, 0.05], [-0.12, -0.05]].map((l) => rbox(0.04, 0.14, 0.04, 0.015, fur, l[0], 0.07, l[1], g));
    const tail = new THREE.Group(); tail.position.set(-0.17, 0.25, 0); g.add(tail);
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.14, 6), fur); tm.position.y = 0.06; tm.rotation.z = 0.5; tail.add(tm);
    g.userData.tail = tail; g.userData.legs = legs;
    g.traverse((o) => { if (o.isMesh) { o.userData.tap = 'dog'; o.castShadow = true; } });
    g.scale.setScalar(DOG_S);
    return g;
  })();
  const dogW = addWalker(dog, { speed: 0.011, kind: 'dog' });
  const dogStick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 6), barkMat);   // (the 叼树枝 stick, carried across the mouth)
  dogStick.rotation.x = Math.PI / 2; dogStick.position.set(0.185, 0, 0); dogStick.visible = false; dogStick.userData.tap = 'dog'; dog.userData.headG.add(dogStick);
  // an orange cat who likes the benches
  const cat = (() => {
    const g = new THREE.Group(), fur = std(0xe0904a, 0.85), furW = std(0xf2e6d6, 0.85);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), fur); body.scale.set(1.4, 0.8, 0.85); body.position.y = 0.08; g.add(body);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), furW); chest.position.set(0.09, 0.07, 0); g.add(chest);
    // the head (with its ears, eyes and nose) is its own group, hinged at the neck, so it can go down into a bowl (stepEat)
    const head = new THREE.Group(); head.position.set(0.085, 0.125, 0); g.add(head); g.userData.headG = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), fur); skull.position.set(0.035, 0.025, 0); head.add(skull);
    [-1, 1].forEach((side) => { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.045, 4), fur); ear.position.set(0.035, 0.09, side * 0.03); head.add(ear); });
    [-1, 1].forEach((side) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), hairBlack); e.position.set(0.085, 0.037, side * 0.024); e.scale.y = 0.6; head.add(e); });
    const cnose = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), std(0xe08a8a, 0.6)); cnose.position.set(0.097, 0.02, 0); head.add(cnose);
    const tail = new THREE.Group(); tail.position.set(-0.11, 0.08, 0); g.add(tail);
    const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 6), fur); tm.position.set(-0.04, 0.05, 0); tm.rotation.z = 1.0; tail.add(tm);
    g.userData.tail = tail;
    const legs = [[0.07, 0.04], [0.07, -0.04], [-0.07, 0.04], [-0.07, -0.04]].map((l) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.07, 6), fur); m.position.set(l[0], 0.035, l[1]); m.visible = false; g.add(m); return m; });
    const paws = legs.map((m) => { const pw = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), furW); pw.position.set(m.position.x, 0.008, m.position.z); pw.visible = false; g.add(pw); return pw; });
    g.userData.legs = legs; g.userData.paws = paws; g.userData.upper = [body, chest, head, tail];
    g.traverse((o) => { if (o.isMesh) { o.userData.tap = 'cat'; o.castShadow = true; } });
    return g;
  })();
  // standing (walking) raises the cat onto its legs; resting lets it curl back down
  // v0.4: stand is 0 curled up .. ~0.6 sitting up .. 1 on its feet; pitch tips it (+ head up to sit, - head down to stalk)
  let catStand = 0, catPitch = 0;
  const poseCat = (stand, walking, pitch) => {
    catStand += (stand - catStand) * 0.15;
    catPitch += ((pitch || 0) - catPitch) * 0.12;
    cat.rotation.z = catPitch;
    const lift = 0.05 * catStand;
    cat.children.forEach((ch) => { if (ch.userData.baseY == null) ch.userData.baseY = ch.position.y; });
    cat.userData.upper.forEach((m) => { m.position.y = m.userData.baseY + lift; });
    const slow = walking === 'slow';
    cat.userData.legs.forEach((l, n) => { l.visible = catStand > 0.3; l.rotation.z = walking ? Math.sin(t * (slow ? 0.2 : 0.45) + (n % 2 ? Math.PI : 0) + (n > 1 ? Math.PI : 0)) * (slow ? 0.35 : 0.6) : 0; });
    cat.userData.paws.forEach((pw) => { pw.visible = catStand > 0.3; });
  };
  const CAT_HALL = benchSpots.length;   // the hall doorstep: where the cat goes when it rains
  const catSpots = benchSpots.concat([new THREE.Vector3(HX + 1.0 * HS, HALL_Y, HZ + (HD - 0.12) * HS), new THREE.Vector3(TEA_AT[0] + 0.7, H(TEA_AT[0] + 0.7, TEA_AT[1]) + 0.25, TEA_AT[1]), CAT_EAT]);
  const CAT_FEED = catSpots.length - 1;   // 停猫处: by its bowls under the eaves — where it waits out the rain, and where it turns up most often
  let catSpot = 0, catWait = 400, catTrip = null;
  // to one of its spots (n), or (v0.4) to a place on the ground ([x, z]): it pads there and stays down (catSpot -1 = not on a spot)
  const startCatTrip = (n, ground) => {
    const from = cat.position.clone(), to = ground ? new THREE.Vector3(ground[0], groundAt(ground[0], ground[1]), ground[1]) : catSpots[n];
    const ax = to.x - from.x, az = to.z - from.z, al = Math.hypot(ax, az) || 1;
    const g0 = new THREE.Vector3(from.x + ax / al * 0.15, 0, from.z + az / al * 0.15); g0.y = groundAt(g0.x, g0.z);
    const g1 = ground ? to.clone() : new THREE.Vector3(to.x - ax / al * 0.18, 0, to.z - az / al * 0.18); g1.y = groundAt(g1.x, g1.z);
    catSpot = ground ? -1 : n;
    catTrip = { phase: from.y - groundAt(from.x, from.z) > 0.05 ? 'down' : 'walk', t: 0, from, g0, g1, to, ground: !!ground };
  };
  cat.position.copy(catSpots[0]);
  world.add(cat);
  // sparrows that hop about the courtyard and sometimes fly up into a pine
  const birds = [];
  for (let n = 0; n < 3; n++) {
    const g = new THREE.Group(), b1 = std(0x8a6a48, 0.8), b2 = std(0xd8c8a8, 0.8);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), b1); body.scale.set(1.3, 0.9, 0.9); g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), b2); belly.position.set(0.012, -0.01, 0); g.add(belly);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), b1); head.position.set(0.04, 0.025, 0); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.02, 6), std(0x3a3022, 0.6)); beak.rotation.z = -Math.PI / 2; beak.position.set(0.064, 0.022, 0); g.add(beak);
    g.traverse((o) => { if (o.isMesh) o.userData.tap = 'sparrow'; });
    const home = new THREE.Vector3(1.0 + n * 0.25, 0, 1.75 + (n % 2) * 0.25);
    g.position.set(home.x, groundAt(home.x, home.z) + 0.035, home.z);
    world.add(g);
    birds.push({ g, home, hop: rnd() * 100, mode: 'ground', modeT: 600 + rnd() * 900, from: new THREE.Vector3(), to: new THREE.Vector3() });
  }
  const PINE_TOP = new THREE.Vector3(3.2, H(3.15, 4.0) + 2.15, 4.05);

  world.remove(lots); inside.add(lots); lots.position.set(-1.55, IY, -0.55); lots.rotation.y = 0.35; lots.scale.setScalar(0.8);
  [-0.5, 0.5].forEach((x) => { const gl = sprite(0xffc070, 0.22, 0.9, true); gl.position.set(x, 0.54, 0); altar.add(gl); lampGlows.push(gl); });

  // ---------------- you: a little daoist you can walk about with ----------------
  const me = daotong(std(0xe6dfd0, 0.8));
  me.traverse((o) => { if (o.isMesh) o.userData.tap = null; });
  const tagC = document.createElement('canvas'); tagC.width = 128; tagC.height = 40;
  const tc2 = tagC.getContext('2d');
  const tagTex = new THREE.CanvasTexture(tagC);
  const drawTag = (name) => {
    tc2.clearRect(0, 0, 128, 40);
    tc2.fillStyle = 'rgba(255,255,255,.88)'; tc2.beginPath(); tc2.arc(20, 20, 18, 0, 7); tc2.arc(108, 20, 18, 0, 7); tc2.fill(); tc2.fillRect(20, 2, 88, 36);
    tc2.fillStyle = '#4f6b5e'; tc2.beginPath(); tc2.arc(22, 20, 9, 0, 7); tc2.fill();
    tc2.fillStyle = '#fff'; tc2.font = '12px ' + FONT; tc2.textAlign = 'center'; tc2.textBaseline = 'middle'; tc2.fillText('我', 22, 21);
    tc2.fillStyle = '#2b2a26'; tc2.font = '21px ' + FONT; tc2.fillText(name, 68, 21);
    tagTex.needsUpdate = true;
  };
  drawTag('……'); fontReady.then(() => drawTag(myName != null && NAMES[myName] ? NAMES[myName][0] : '……'));
  const meTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthTest: false, transparent: true }));
  meTag.scale.set(0.36, 0.1125, 1); meTag.position.y = 0.72; me.add(meTag);
  let tagShownAt = performance.now();
  me.position.set(START[0], groundAt(START[0], START[1]), START[1]);
  me.rotation.y = Math.atan2(-(GATE[1] - START[1]), GATE[0] - START[0]);   // facing up the stairway, toward the gate
  world.add(me);
  const player = { to: null, then: null, pose: 'stand', poseT: 0, phase: 0, breath: 0, breathAt: 0 };
  // 崽 11-10: you arrive on the stone stairway below the gate. After a moment you climb the steps, pass through the gate and
  // come out in the courtyard, and from there it's yours to walk. Any tap of your own takes over at once.
  let intro = { phase: 'wait', gateSaid: false }, pitchTo = null;
  const startIntro = () => {
    if (!intro || intro.phase !== 'wait') return;
    intro.phase = 'walk';
    player.wps = [PATH[6], PATH[5], PATH[4], GATE, PATH[2], PATH[1], [1.55, 0.55]].map((p) => [p[0], p[1]]);
    player.best = null; player.stall = 0;
    player.to = new THREE.Vector3(player.wps[0][0], 0, player.wps[0][1]);
    player.then = () => { intro = null; pitchTo = 0.3; setTimeout(xhHint, 3500); me.rotation.y = Math.atan2(-(HZ - me.position.z), HX - me.position.x); say('院子里很静，正殿就在前面。点地面，随便走走。'); };
  };
  const INSIDE = (x, z) => Math.abs(x - HX) < 1.95 * HS && z > HZ + HBZ * HS && z < HZ + HFZ * HS;
  // a route for anyone: through the doorway when going in or out of the hall
  const route = (fx, fz, tx, tz) => {
    // the bell platform is climbed by its steps
    const a = onBell(fx, fz), b = onBell(tx, tz);
    const legs = [];
    if (a && !b) legs.push(BELL_LIP, BELL_FOOT);
    if (!a && b) legs.push(BELL_FOOT, BELL_LIP);
    legs.push([tx, tz]);
    const out = []; let px = fx, pz = fz;
    legs.forEach((p) => { gridPath(px, pz, p[0], p[1]).forEach((q) => out.push(q)); px = p[0]; pz = p[1]; });
    return out;
  };
  // seats the little daoists (and you) can take
  let seats = null;
  const getSeats = () => {
    if (seats) return seats;
    seats = [];
    putuans.forEach((pu) => { toWorldLocal(pu, v3); seats.push({ kind: 'putuan', x: v3.x, z: v3.z, y: v3.y + 0.03, ry: Math.PI / 2, indoor: true, by: null }); });
    [0, 1.6, 4.8].forEach((a) => {
      const x = TEA_AT[0] + Math.cos(a) * 0.7, z = TEA_AT[1] + Math.sin(a) * 0.7;
      seats.push({ kind: 'stool', x, z, y: H(TEA_AT[0], TEA_AT[1]) + 0.25, ry: Math.atan2(-(TEA_AT[1] - z), TEA_AT[0] - x), indoor: false, by: null });
    });
    return seats;
  };
  // let go of a seat you're on AND any seat you'd only booked on the way (rain or a blocked path used to leave those booked forever)
  const releaseSeat = (w) => { if (seats) seats.forEach((st) => { if (st.by === w) st.by = null; }); w.seat = null; w.act = null; };
  const POND_VIEW = [[PX + 0.1 * PS, PZ - 1.25 * PS], [PX + 1.5 * PS, PZ - 0.5 * PS], [PX - 1.0 * PS, PZ - 1.05 * PS], [LOOK[0] + 0.45, LOOK[1] + 0.35, 0]];   // (the last one looks out from the lookout, not at the pond)
  const planWalker = (w, wi) => {
    const g = w.g, fx = g.position.x, fz = g.position.z;
    if (npcDiner === w && !w.dine) npcDiner = null;   // (he never got there: the trip was dropped)
    if (w.kind === 'dog' && (rain > 0.5 || rnd() < 0.22)) {   // 停狗处: out of the rain, and a regular stop on its rounds
      const e = FEED.dog.eat;
      w.path = route(fx, fz, e[0], e[1]); w.arrive = { wait: rain > 0.5 ? 400 : 500 + rnd() * 500, face: DOG_FACE }; w.sheltering = rain > 0.5; return;
    }
    if (rain > 0.5) {
      const p = SHELTER[(wi + Math.floor(rnd() * SHELTER.length)) % SHELTER.length];
      const ox = (wi - 1) * 0.28;
      w.path = route(fx, fz, p[0] + ox, p[1]); w.arrive = { wait: 400 }; w.sheltering = true; return;
    }
    const r = rnd();
    if (w.kind === 'person' && r < 0.4) {
      const want = r < 0.22 ? 'putuan' : 'stool';
      const free = getSeats().filter((st) => st.kind === want && !st.by);
      if (free.length) {
        const st = free[Math.floor(rnd() * free.length)];
        st.by = w;
        w.path = route(fx, fz, st.x, st.z);
        w.arrive = { seat: st, act: want === 'putuan' ? 'sit' : 'tea', wait: 900 + rnd() * 1200 };
        return;
      }
    }
    if (w.kind === 'person' && r < 0.52) {
      const p = POND_VIEW[Math.floor(rnd() * POND_VIEW.length)];
      w.path = route(fx, fz, p[0], p[1]); w.arrive = { wait: 500 + rnd() * 500, face: p[2] != null ? p[2] : Math.atan2(-(PZ - p[1]), PX - p[0]) }; return;
    }
    if (ZHAI_OPEN && w.kind === 'person' && r < 0.62 && !npcDiner) {   // 斋堂: in at the door, a bowl from the window, a seat at the left-hand table
      npcDiner = w; w.path = route(fx, fz, ZT_FRONT[0] - 0.12, ZT_FRONT[1] + 0.04);
      w.arrive = { wait: 1, then: () => { if (Math.hypot(g.position.x - ZT_FRONT[0], g.position.z - ZT_FRONT[1]) < 0.4) { releaseSeat(w); w.dine = { phase: 'in', pts: [ZW(-0.06, 0.42), ZW(-0.06, -0.2)], trail: [[g.position.x, g.position.z]], t: 0, dip: 0 }; } else npcDiner = null; } }; return;
    }
    if (w.kind === 'dog' && r < 0.25) {
      const tx = me.position.x + 0.35, tz = me.position.z + 0.2;
      w.path = route(fx, fz, tx, tz); w.arrive = { wait: 300, face: Math.atan2(-(me.position.z - tz), me.position.x - tx) }; return;
    }
    const p = WALK[Math.floor(rnd() * WALK.length)];
    w.path = route(fx, fz, p[0], p[1]); w.arrive = { wait: (w.kind === 'dog' ? 120 : 200) + rnd() * 600 };
  };
  const hintEl = document.getElementById('hint');
  const walkTo = (x, z, then, direct) => {
    if (dine) { dineLeave(() => walkTo(x, z, then, direct)); return; }
    // the how-to line has done its job once you've taken a walk
    if (hintEl && !hintEl.classList.contains('gone')) setTimeout(() => hintEl.classList.add('gone'), 2500);
    x = Math.max(-(HALF - 0.4), Math.min(HALF - 0.4, x)); z = Math.max(-(HALF - 0.4), Math.min(HALF - 0.4, z));
    // go in and out of the hall through the doorway, not through the walls

    if (pondD(x, z) < 0.88) { const a = Math.atan2((z - PZ) / PRZ, (x - PX) / PRX); x = PX + Math.cos(a) * PRX * 0.9; z = PZ + Math.sin(a) * PRZ * 0.9; }
    const wps = route(me.position.x, me.position.z, x, z);
    // nowhere to go, or the nearest place you can stand is far from where you asked: say so and stay put (never wander back)
    const last = wps[wps.length - 1];
    if (!wps.length || Math.hypot(last[0] - x, last[1] - z) > 1.2) { tapHint('走不过去'); return false; }
    player.wps = wps; player.best = null; player.stall = 0; intro = null;
    goalAt.set(last[0], 0, last[1]); goalMark.visible = true;
    if (incense) { incense = null; handSticks.visible = false; }
    if (sweep) { sweep = null; handBroom.visible = false; broom.visible = true; }
    player.to = new THREE.Vector3(player.wps[0][0], 0, player.wps[0][1]); player.then = then || null;
    if (player.pose !== 'stand') standUp();
  };
  // tap feedback: a soft ring where you tapped, and a small marker on the spot you're walking to
  const tapHintEl = document.getElementById('tapHint'); let tapHintT = 0;
  const tapHint = (txt) => { if (!tapHintEl) return; tapHintEl.textContent = txt; tapHintEl.classList.add('on'); clearTimeout(tapHintT); tapHintT = setTimeout(() => tapHintEl.classList.remove('on'), 1200); };
  const markMat = (o) => { const m = new THREE.MeshBasicMaterial({ color: 0xfffaf0, transparent: true, opacity: o, depthWrite: false }); m.userData.lin = 1; return m; };
  const tapRing = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.14, 40).rotateX(-Math.PI / 2), markMat(0)); tapRing.renderOrder = 3; tapRing.visible = false; world.add(tapRing);
  const goalMark = new THREE.Group(); goalMark.visible = false; world.add(goalMark);
  const goalDot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24).rotateX(-Math.PI / 2), markMat(0.85)); goalDot.renderOrder = 3; goalMark.add(goalDot);
  const goalRim = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.115, 32).rotateX(-Math.PI / 2), markMat(0.6)); goalRim.renderOrder = 3; goalMark.add(goalRim);
  const goalAt = new THREE.Vector3(); let tapRingT = 1;
  const tapAt = (x, z) => { tapRing.position.set(x, groundAt(x, z) + 0.03, z); tapRingT = 0; tapRing.visible = true; };
  const stepMarks = () => {
    if (tapRing.visible) { tapRingT += 0.035; const q = Math.min(1, tapRingT); tapRing.scale.setScalar(1 + q * 2.4); tapRing.material.opacity = (1 - q) * 0.85; if (q >= 1) tapRing.visible = false; }
    if (goalMark.visible) {
      if (!player.to) goalMark.visible = false;
      else { goalMark.position.set(goalAt.x, groundAt(goalAt.x, goalAt.z) + 0.03, goalAt.z); const pz = 0.5 + 0.5 * Math.sin(t * 0.12); goalRim.scale.setScalar(1 + 0.25 * pz); goalRim.material.opacity = 0.35 + 0.35 * (1 - pz); }
    }
  };
  const standUp = () => { player.pose = 'stand'; player.seat = null; if (seats) seats.forEach((st) => { if (st.by === 'me') st.by = null; }); };
  const sitDown = (pose, seat) => { player.pose = pose; player.seat = seat || null; player.sipAt = performance.now(); };
  const STOOL = { x: TEA_AT[0] - 0.7, z: TEA_AT[1] - 0.04, y: H(TEA_AT[0] - 0.7, TEA_AT[1] - 0.04) + 0.25, ry: 0 };
  const near = (x, z, r) => Math.hypot(me.position.x - x, me.position.z - z) < r;
  const toWorldLocal = (obj, v) => { obj.getWorldPosition(v); world.worldToLocal(v); return v; };
  const v3 = new THREE.Vector3();
  const TEA = new THREE.Vector3(TEA_AT[0] - 0.75, 0, TEA_AT[1] + 0.2);
  const actions = {
    wish: () => { wishChoose.classList.add('on'); },
    gong: () => {
      player.to = null; standUp(); player.pose = 'bow'; player.poseT = 90; say('拱手：福生无量天尊。' + (earn(1, 'gong', 8000) ? '（香火 +1）' : ''));
      walkers.forEach((w) => { if (w.kind === 'person' && !w.seat && w.g.position.distanceTo(me.position) < 1.6) { w.wait = 150; w.g.rotation.y = Math.atan2(-(me.position.z - w.g.position.z), me.position.x - w.g.position.x); w.bow = 90; } });
    },
    sit: () => {
      if (player.pose === 'sit') { standUp(); say('起身。'); return; }
      // the nearest cushion in the hall
      let best = null, bd = 1e9;
      // a cushion counts as taken only if someone is actually sitting on it; one merely booked by a daoist on the way is yours
      getSeats().forEach((st) => { if (st.kind !== 'putuan' || (st.by && st.by !== 'me' && st.by.seat === st)) return; const d = Math.hypot(st.x - me.position.x, st.z - me.position.z); if (d < bd) { bd = d; best = st; } });
      if (!best) { say('蒲团都有人坐了，等一等。'); return; }
      walkers.forEach((w) => { if (w.arrive && w.arrive.seat === best) { w.path = null; w.arrive = null; } });   // the daoist heading there picks somewhere else
      best.by = 'me';
      const settle = () => { sitDown('sit', { x: best.x, z: best.z, y: best.y, ry: Math.PI / 2 }); player.breath = 0; player.breathAt = performance.now(); player.sitPaid = 0; say('在蒲团上坐下，闭眼。吸——'); };
      if (bd < 0.12) settle(); else { walkTo(best.x, best.z, settle); say('走进正殿，去蒲团那儿。'); }
    },
    lots: () => {
      toWorldLocal(lots, v3); const lx = v3.x, lz = v3.z;
      const draw = () => { me.rotation.y = Math.atan2(-(lz - me.position.z), lx - me.position.x); tap('lots'); };
      if (near(LOT_STAND[0], LOT_STAND[1], 0.2)) draw(); else { walkTo(LOT_STAND[0], LOT_STAND[1], draw); say('去殿里摇签。'); }
    },
    read: () => {
      toWorldLocal(shelf, v3); const sx = v3.x, sz = v3.z;
      const go = () => { me.rotation.y = Math.atan2(-(sz - me.position.z), sx - me.position.x); readSlips(); };
      if (near(sx, sz + 0.3, 0.2)) go(); else { walkTo(sx, sz + 0.3, go); say('去书架前取一卷竹简。'); }
    },
    qing: () => { openQing(); },
    tea: () => {
      const drink = () => { sitDown('tea', STOOL); say('在松下的石墩上坐下。今天喝哪一种？'); teaUI.classList.add('on'); };
      if (near(STOOL.x, STOOL.z, 0.45)) drink(); else { walkTo(STOOL.x - 0.3, STOOL.z, drink); say('往松下的茶桌走去。'); }
    },
  };
  document.querySelectorAll('#acts button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); startAmbient(); const f = actions[b.dataset.a]; if (f) f(); }));
  // the bronze qing: a close-up you tap, like a bowl on a cushion in front of you
  const qingUI = document.getElementById('qingUI');
  let qingAuto = 0, qingCount = 0;
  const strikeQing = () => {
    ring(523, 4.2);
    player.pose = 'strike'; player.poseT = 24;
    qingCount++;
    const bowl = document.getElementById('qBowl'), mallet = document.getElementById('qMallet'), ding = document.getElementById('qDing');
    [bowl, mallet, ding].forEach((el) => { el.classList.remove('hit'); void el.getBoundingClientRect(); el.classList.add('hit'); });
    ding.textContent = qingCount % 3 === 0 ? '叮——' : (qingCount % 3 === 1 ? '叮——' : '……');
    document.getElementById('qCount').textContent = '第 ' + qingCount + ' 声' + (earn(1, 'qing', 8000) ? ' · 香火 +1' : '');
  };
  const openQing = () => { qingCount = 0; document.getElementById('qCount').textContent = '点铜磬，敲一下'; qingUI.classList.add('on'); };
  const closeQing = () => { qingUI.classList.remove('on'); clearInterval(qingAuto); qingAuto = 0; document.getElementById('qAuto').textContent = '▷ 自动敲'; };
  document.getElementById('qBowl').addEventListener('click', (e) => { e.stopPropagation(); strikeQing(); });
  document.getElementById('qAuto').addEventListener('click', (e) => {
    e.stopPropagation();
    if (qingAuto) { clearInterval(qingAuto); qingAuto = 0; e.target.textContent = '▷ 自动敲'; }
    else { strikeQing(); qingAuto = setInterval(strikeQing, 4200); e.target.textContent = '❚❚ 停'; }
  });
  document.getElementById('qClose').addEventListener('click', (e) => { e.stopPropagation(); closeQing(); });

  // 周易一卦: shake the tube yourself until a stick falls out, then turn it over
  const GUA = [{"n": 1, "full": "乾为天", "tri": "上乾下乾", "bits": [1, 1, 1, 1, 1, 1], "judgment": "乾：元亨。利贞。", "image": "天行健，君子以自强不息。", "plain": "天在上运行不息。像一条正在升起的龙，一步一步来，刚健、自强，也别冲过头。"}, {"n": 2, "full": "坤为地", "tri": "上坤下坤", "bits": [0, 0, 0, 0, 0, 0], "judgment": "坤：元亨。利牝马之贞。", "image": "地势坤，君子以厚德载物。", "plain": "大地承载万物。柔顺、厚实、包容，跟着走，把地基打好。"}, {"n": 3, "full": "水雷屯", "tri": "上坎下震", "bits": [1, 0, 0, 0, 1, 0], "judgment": "屯：元亨，利贞。勿用有攸往，利建侯。", "image": "云雷，屯；君子以经纶。", "plain": "草木刚破土，万事开头难。慢慢扎根，找人帮忙，不急着往前冲。"}, {"n": 4, "full": "山水蒙", "tri": "上艮下坎", "bits": [0, 1, 0, 0, 0, 1], "judgment": "蒙：亨。匪我求童蒙，童蒙求我。初筮告，再三渎，渎则不告。利贞。", "image": "山下出泉，蒙；君子以果行育德。", "plain": "像山下刚冒出的泉，还懵懂。保持求学的心，问对的人，问了就好好听。"}, {"n": 5, "full": "水天需", "tri": "上坎下乾", "bits": [1, 1, 1, 0, 1, 0], "judgment": "需：有孚，光亨。贞吉，利涉大川。", "image": "云上于天，需；君子以饮食宴乐。", "plain": "云在天上，雨还没下。等一等，吃好喝好，养足精神，时候到了自然来。"}, {"n": 6, "full": "天水讼", "tri": "上乾下坎", "bits": [0, 1, 0, 1, 1, 1], "judgment": "讼：有孚，窒，惕，中吉，终凶。利见大人，不利涉大川。", "image": "天与水违行，讼；君子以作事谋始。", "plain": "天和水各走各的方向，起了争执。退一步想清楚，别把事情拖到撕破脸。"}, {"n": 7, "full": "地水师", "tri": "上坤下坎", "bits": [0, 1, 0, 0, 0, 0], "judgment": "师：贞丈人吉，无咎。", "image": "地中有水，师；君子以容民畜众。", "plain": "地下藏着水，像一支队伍。做事要有章法，有好的带头人，大家心往一处使。"}, {"n": 8, "full": "水地比", "tri": "上坎下坤", "bits": [0, 0, 0, 0, 1, 0], "judgment": "比：吉。原筮元永贞，无咎。不宁方来，后夫凶。", "image": "地上有水，比；先王以建万国，亲诸侯。", "plain": "水在地上，彼此亲近。找到能互相依靠的人，真心靠近，别犹豫太久。"}, {"n": 9, "full": "风天小畜", "tri": "上巽下乾", "bits": [1, 1, 1, 0, 1, 1], "judgment": "小畜：亨。密云不雨，自我西郊。", "image": "风行天上，小畜，君子以懿文德。", "plain": "风吹在天上，云密还没成雨。积累得还小，先修养自己，慢慢攒。"}, {"n": 10, "full": "天泽履", "tri": "上乾下兑", "bits": [1, 1, 0, 1, 1, 1], "judgment": "履虎尾，不咥人，亨。", "image": "上天下泽，履；君子以辨上下，定民志。", "plain": "像踩在老虎尾巴后面走路。小心、守礼，一步一步就能走过去。"}, {"n": 11, "full": "地天泰", "tri": "上坤下乾", "bits": [1, 1, 1, 0, 0, 0], "judgment": "泰：小往大来，吉亨。", "image": "天地交，泰；后以财成天地之道，辅相天地之宜，以左右民。", "plain": "天地交融，上下通畅。顺的时候也要珍惜，记得照顾身边的人。"}, {"n": 12, "full": "天地否", "tri": "上乾下坤", "bits": [0, 0, 0, 1, 1, 1], "judgment": "否之匪人，不利君子贞，大往小来。", "image": "天地不交，否；君子以俭德辟难，不可荣以禄。", "plain": "天地暂时不相通。闭塞的时候就收着，守住自己，不随波逐流。"}, {"n": 13, "full": "天火同人", "tri": "上乾下离", "bits": [1, 0, 1, 1, 1, 1], "judgment": "同人于野，亨。利涉大川，利君子贞。", "image": "天与火，同人；君子以类族辨物。", "plain": "天下有火，和人同心。和志同道合的人一起，敞开、公正，走得更远。"}, {"n": 14, "full": "火天大有", "tri": "上离下乾", "bits": [1, 1, 1, 1, 0, 1], "judgment": "大有：元亨。", "image": "火在天上，大有；君子以遏恶扬善，顺天休命。", "plain": "火在天上，照得很亮。收获丰厚的时候，谦和、分享，多做好事。"}, {"n": 15, "full": "地山谦", "tri": "上坤下艮", "bits": [0, 0, 1, 0, 0, 0], "judgment": "谦：亨，君子有终。", "image": "地中有山，谦；君子以裒多益寡，称物平施。", "plain": "山藏在地下。有却不显摆，越谦虚越被成全。"}, {"n": 16, "full": "雷地豫", "tri": "上震下坤", "bits": [0, 0, 0, 1, 0, 0], "judgment": "豫：利建侯行师。", "image": "雷出地奋，豫。先王以作乐崇德，殷荐之上帝，以配祖考。", "plain": "雷从地里出来，万物欢喜。高兴的时候顺势而为，也别松懈。"}, {"n": 17, "full": "泽雷随", "tri": "上兑下震", "bits": [1, 0, 0, 1, 1, 0], "judgment": "随：元亨。利贞。无咎。", "image": "泽中有雷，随；君子以向晦入宴息。", "plain": "泽中有雷，跟随。顺着时机和合适的人走，到了晚上就好好休息。"}, {"n": 18, "full": "山风蛊", "tri": "上艮下巽", "bits": [0, 1, 1, 0, 0, 1], "judgment": "蛊：元亨。利涉大川。先甲三日，后甲三日。", "image": "山下有风，蛊；君子以振民育德。", "plain": "山下有风，东西放久了生了虫。旧问题要动手整理，前后想清楚再改。"}, {"n": 19, "full": "地泽临", "tri": "上坤下兑", "bits": [1, 1, 0, 0, 0, 0], "judgment": "临：元亨。利贞。至于八月有凶。", "image": "泽上有地，临；君子以教思无穷，容保民无疆。", "plain": "泽上有地，靠近。主动走近去关心，趁着好时候多做一点。"}, {"n": 20, "full": "风地观", "tri": "上巽下坤", "bits": [0, 0, 0, 0, 1, 1], "judgment": "观：盥而不荐，有孚颙若。", "image": "风行地上，观；先王以省方，观民设教。", "plain": "风吹过大地。停下来好好看，看别人，也看自己。"}, {"n": 21, "full": "火雷噬嗑", "tri": "上离下震", "bits": [1, 0, 0, 1, 0, 1], "judgment": "噬嗑：亨。利用狱。", "image": "雷电噬嗑；先王以明罚敕法。", "plain": "中间有东西卡着，要咬断它，把是非理清楚。"}, {"n": 22, "full": "山火贲", "tri": "上艮下离", "bits": [1, 0, 1, 0, 0, 1], "judgment": "贲：亨。小利有攸往。", "image": "山下有火，贲；君子以明庶政，无敢折狱。", "plain": "山下有火，是装饰。好看是锦上添花，本色才是根本。"}, {"n": 23, "full": "山地剥", "tri": "上艮下坤", "bits": [0, 0, 0, 0, 0, 1], "judgment": "剥：不利。有攸往。", "image": "山附地上，剥；上以厚下，安宅。", "plain": "一层层剥落。旧的在脱落，安静守着，不硬撑。"}, {"n": 24, "full": "地雷复", "tri": "上坤下震", "bits": [1, 0, 0, 0, 0, 0], "judgment": "复：亨。出入无疾，朋来无咎。反复其道，七日来复，利有攸往。", "image": "雷在地中，复；先王以至日闭关，商旅不行，后不省方。", "plain": "雷在地中，一点阳气回来了。走远了可以回头，从小地方重新开始。"}, {"n": 25, "full": "天雷无妄", "tri": "上乾下震", "bits": [1, 0, 0, 1, 1, 1], "judgment": "无妄：元亨。利贞。其匪正有眚，不利有攸往。", "image": "天下雷行，物与无妄；先王以茂对时，育万物。", "plain": "天下雷行，不妄为。真诚、不抱非分之想，顺其自然。"}, {"n": 26, "full": "山天大畜", "tri": "上艮下乾", "bits": [1, 1, 1, 0, 0, 1], "judgment": "大畜：利贞，不家食吉，利涉大川。", "image": "天在山中，大畜；君子以多识前言往行，以畜其德。", "plain": "天在山中，是大积蓄。多读书、多学前人，蓄够了再出发。"}, {"n": 27, "full": "山雷颐", "tri": "上艮下震", "bits": [1, 0, 0, 0, 0, 1], "judgment": "颐：贞吉。观颐，自求口实。", "image": "山下有雷，颐；君子以慎言语，节饮食。", "plain": "山下有雷，像一张嘴。注意说的话和吃的东西，好好养自己，也养别人。"}, {"n": 28, "full": "泽风大过", "tri": "上兑下巽", "bits": [0, 1, 1, 1, 1, 0], "judgment": "大过：栋桡，利有攸往，亨。", "image": "泽灭木，大过。君子以独立不惧，遯世无闷。", "plain": "泽水漫过了树，担子太重。非常的时候要有担当，也别怕一个人站稳。"}, {"n": 29, "full": "坎为水", "tri": "上坎下坎", "bits": [0, 1, 0, 0, 1, 0], "judgment": "习坎：有孚，维心亨。行有尚。", "image": "水洊至，习坎；君子以常德行，习教事。", "plain": "水一重又一重。像水一样不停地流，守住信心，就能流过去。"}, {"n": 30, "full": "离为火", "tri": "上离下离", "bits": [1, 0, 1, 1, 0, 1], "judgment": "离：利贞。亨。畜牝牛，吉。", "image": "明两作离，大人以继明照于四方。", "plain": "火要附在柴上才亮。找到值得依靠的，持续发光。"}, {"n": 31, "full": "泽山咸", "tri": "上兑下艮", "bits": [0, 0, 1, 1, 1, 0], "judgment": "咸：亨。利贞。取女吉。", "image": "山上有泽，咸；君子以虚受人。", "plain": "山上有泽，彼此感应。用心去感受对方，虚怀才能被打动。"}, {"n": 32, "full": "雷风恒", "tri": "上震下巽", "bits": [0, 1, 1, 1, 0, 0], "judgment": "恒：亨，无咎。利贞，利有攸往。", "image": "雷风，恒；君子以立不易方。", "plain": "雷和风相伴，长长久久。认定了的事，守得住，做得久。"}, {"n": 33, "full": "天山遯", "tri": "上乾下艮", "bits": [0, 0, 1, 1, 1, 1], "judgment": "遯：亨。小利贞。", "image": "天下有山，遯；君子以远小人，不恶而严。", "plain": "天下有山，退一步。该退的时候退，保持距离不是认输。"}, {"n": 34, "full": "雷天大壮", "tri": "上震下乾", "bits": [1, 1, 1, 1, 0, 0], "judgment": "大壮：利贞。", "image": "雷在天上，大壮；君子以非礼弗履。", "plain": "雷在天上，声势很大。有力量的时候更要守规矩，不逞强。"}, {"n": 35, "full": "火地晋", "tri": "上离下坤", "bits": [0, 0, 0, 1, 0, 1], "judgment": "晋：康侯用锡马蕃庶，昼日三接。", "image": "明出地上，晋；君子以自昭明德。", "plain": "太阳从地上升起。往上走、被看见的时候，记得让自己更明亮。"}, {"n": 36, "full": "地火明夷", "tri": "上坤下离", "bits": [1, 0, 1, 0, 0, 0], "judgment": "明夷：利艰贞。", "image": "明入地中，明夷；君子以莅众，用晦而明。", "plain": "光进到了地下，被遮住了。把光收在心里，外面低调，熬过这一段。"}, {"n": 37, "full": "风火家人", "tri": "上巽下离", "bits": [1, 0, 1, 0, 1, 1], "judgment": "家人：利女贞。", "image": "风自火出，家人；君子以言有物，而行有恒。", "plain": "风从火中出来，一家人。从家里、从身边小事做起，说到做到。"}, {"n": 38, "full": "火泽睽", "tri": "上离下兑", "bits": [1, 1, 0, 1, 0, 1], "judgment": "睽：小事吉。", "image": "上火下泽，睽；君子以同而异。", "plain": "火往上、泽往下，彼此背离。不同也能找到相通的地方，求同存异。"}, {"n": 39, "full": "水山蹇", "tri": "上坎下艮", "bits": [0, 0, 1, 0, 1, 0], "judgment": "蹇：利西南，不利东北；利见大人，贞吉。", "image": "山上有水，蹇；君子以反身修德。", "plain": "山上有水，路难走。停下来反省自己，找人一起想办法。"}, {"n": 40, "full": "雷水解", "tri": "上震下坎", "bits": [0, 1, 0, 1, 0, 0], "judgment": "解：利西南，无所往，其来复吉。有攸往，夙吉。", "image": "雷雨作，解；君子以赦过宥罪。", "plain": "雷雨一来，紧绷的就松开了。宽恕、放下，轻装往前。"}, {"n": 41, "full": "山泽损", "tri": "上艮下兑", "bits": [1, 1, 0, 0, 0, 1], "judgment": "损：有孚，元吉。无咎，可贞，利有攸往。曷之用？二簋可用享。", "image": "山下有泽，损；君子以惩忿窒欲。", "plain": "减掉多余的。克制脾气和欲望，少一点反而得到。"}, {"n": 42, "full": "风雷益", "tri": "上巽下震", "bits": [1, 0, 0, 0, 1, 1], "judgment": "益：利有攸往。利涉大川。", "image": "风雷，益；君子以见善则迁，有过则改。", "plain": "风雷相助。看到好的就学，有错就改，帮别人也是帮自己。"}, {"n": 43, "full": "泽天夬", "tri": "上兑下乾", "bits": [1, 1, 1, 1, 1, 0], "judgment": "夬：扬于王庭，孚号，有厉，告自邑，不利即戎，利有攸往。", "image": "泽上于天，夬；君子以施禄及下，居德则忌。", "plain": "该下决心了。坦荡地说出来，不用狠劲。"}, {"n": 44, "full": "天风姤", "tri": "上乾下巽", "bits": [0, 1, 1, 1, 1, 1], "judgment": "姤：女壮，勿用取女。", "image": "天下有风，姤；后以施命诰四方。", "plain": "不期而遇。看清它，再决定要不要靠近。"}, {"n": 45, "full": "泽地萃", "tri": "上兑下坤", "bits": [0, 0, 0, 1, 1, 0], "judgment": "萃：王假有庙，利见大人，亨。利贞。用大牲吉，利有攸往。", "image": "泽上于地，萃；君子以除戎器，戒不虞。", "plain": "人和物都聚过来。好好准备，防着散乱。"}, {"n": 46, "full": "地风升", "tri": "上坤下巽", "bits": [0, 1, 1, 0, 0, 0], "judgment": "升：元亨，用见大人，勿恤，南征吉。", "image": "地中生木，升；君子以顺德，积小以高大。", "plain": "地里长出树木。顺着一点点往上长，不急。"}, {"n": 47, "full": "泽水困", "tri": "上兑下坎", "bits": [0, 1, 0, 1, 1, 0], "judgment": "困：亨，贞大人吉，无咎，有言不信。", "image": "泽无水，困；君子以致命遂志。", "plain": "泽里没了水，被困住。守住本心，话少说，志向不改。"}, {"n": 48, "full": "水风井", "tri": "上坎下巽", "bits": [0, 1, 1, 0, 1, 0], "judgment": "井：改邑不改井，无丧无得，往来井井。汔至亦未繘井。羸其瓶，凶。", "image": "木上有水，井；君子以劳民劝相。", "plain": "井在那里不动，却养着来来往往的人。修好自己的井，源源不断。"}, {"n": 49, "full": "泽火革", "tri": "上兑下离", "bits": [1, 0, 1, 1, 1, 0], "judgment": "革：已日乃孚，元亨。利贞。悔亡。", "image": "泽中有火，革；君子以治历明时。", "plain": "泽中有火，是变革。时候到了就改，先让人信服，再动手。"}, {"n": 50, "full": "火风鼎", "tri": "上离下巽", "bits": [0, 1, 1, 1, 0, 1], "judgment": "鼎：元吉，亨。", "image": "木上有火，鼎；君子以正位凝命。", "plain": "鼎下有火，在烹煮。把生的煮熟、旧的煮成新的，站稳自己的位置。"}, {"n": 51, "full": "震为雷", "tri": "上震下震", "bits": [1, 0, 0, 1, 0, 0], "judgment": "震：亨。震来虩虩，笑言哑哑。震惊百里，不丧匕鬯。", "image": "洊雷，震；君子以恐惧修省。", "plain": "雷声一阵接一阵。吓一跳之后还笑得出来，警醒但不慌。"}, {"n": 52, "full": "艮为山", "tri": "上艮下艮", "bits": [0, 0, 1, 0, 0, 1], "judgment": "艮：艮其背，不获其身，行其庭，不见其人，无咎。", "image": "兼山，艮；君子以思不出其位。", "plain": "山叠着山，止。该停就停，心安静下来，不想太远。"}, {"n": 53, "full": "风山渐", "tri": "上巽下艮", "bits": [0, 0, 1, 0, 1, 1], "judgment": "渐：女归吉，利贞。", "image": "山上有木，渐；君子以居贤德，善俗。", "plain": "山上的树慢慢长高。一步一步来，像大雁一站一站地飞。"}, {"n": 54, "full": "雷泽归妹", "tri": "上震下兑", "bits": [1, 1, 0, 1, 0, 0], "judgment": "归妹：征凶，无攸利。", "image": "泽上有雷，归妹；君子以永终知敝。", "plain": "泽上有雷，像出嫁。到了新的关系和位置，先摆正自己，看得长远一点。"}, {"n": 55, "full": "雷火丰", "tri": "上震下离", "bits": [1, 0, 1, 1, 0, 0], "judgment": "丰：亨。王假之，勿忧，宜日中。", "image": "雷电皆至，丰；君子以折狱致刑。", "plain": "雷电一起来，丰盛。最亮的时候像正午，好好享受，也知道太阳会西斜。"}, {"n": 56, "full": "火山旅", "tri": "上离下艮", "bits": [0, 0, 1, 1, 0, 1], "judgment": "旅：小亨，旅贞吉。", "image": "山上有火，旅；君子以明慎用刑，而不留狱。", "plain": "山上有火，人在路上。出门在外，谨慎谦和，带一颗轻轻的心。"}, {"n": 57, "full": "巽为风", "tri": "上巽下巽", "bits": [0, 1, 1, 0, 1, 1], "judgment": "巽：小亨。利有攸往。利见大人。", "image": "随风，巽；君子以申命行事。", "plain": "风一阵阵吹进来。柔和地、反复地说，慢慢渗进去。"}, {"n": 58, "full": "兑为泽", "tri": "上兑下兑", "bits": [1, 1, 0, 1, 1, 0], "judgment": "兑：亨。利贞。", "image": "丽泽，兑；君子以朋友讲习。", "plain": "两片泽水相连，喜悦。和朋友一起聊、一起学，快乐会互相滋养。"}, {"n": 59, "full": "风水涣", "tri": "上巽下坎", "bits": [0, 1, 0, 0, 1, 1], "judgment": "涣：亨，王假有庙，利涉大川，利贞。", "image": "风行水上，涣；先王以享于帝立庙。", "plain": "风吹过水面，散开。把心里的郁结吹散，让人重新聚到一起。"}, {"n": 60, "full": "水泽节", "tri": "上坎下兑", "bits": [1, 1, 0, 0, 1, 0], "judgment": "节：亨。苦节不可贞。", "image": "泽上有水，节；君子以制数度，议德行。", "plain": "泽上有水，有节制。有分寸，留余地，也不要苦着自己。"}, {"n": 61, "full": "风泽中孚", "tri": "上巽下兑", "bits": [1, 1, 0, 0, 1, 1], "judgment": "中孚：豚鱼吉，利涉大川，利贞。", "image": "泽上有风，中孚；君子以议狱缓死。", "plain": "泽上有风，诚信在心。真心是能被感受到的，连小猪和小鱼都能被打动。"}, {"n": 62, "full": "雷山小过", "tri": "上震下艮", "bits": [0, 0, 1, 1, 0, 0], "judgment": "小过：亨。利贞。可小事，不可大事。飞鸟遗之音，不宜上宜下，大吉。", "image": "山上有雷，小过；君子以行过乎恭，丧过乎哀，用过乎俭。", "plain": "山上有雷，小有过之。小事可以多做一点，大事要低一点、稳一点。"}, {"n": 63, "full": "水火既济", "tri": "上坎下离", "bits": [1, 0, 1, 0, 1, 0], "judgment": "既济：亨小。利贞。初吉终乱。", "image": "水在火上，既济；君子以思患而豫防之。", "plain": "水在火上，事情办成了。完成的时候想想以后，防着松懈。"}, {"n": 64, "full": "火水未济", "tri": "上离下坎", "bits": [0, 1, 0, 1, 0, 1], "judgment": "未济：亨。小狐汔济，濡其尾，无攸利。", "image": "火在水上，未济；君子以慎辨物居方。", "plain": "火在水上，还没完成。还在路上，看清每一步，慢慢渡过去。"}];
  const guaUI = document.getElementById('guaUI'), gTube = document.getElementById('gTube'), stick = document.getElementById('gStick'), gCard = document.getElementById('gCard');
  let shakes = 0, need = 3, drawn = null;
  const rattle = () => {
    if (!actx) return;
    const now = actx.currentTime;
    for (let k = 0; k < 7; k++) {
      const o = actx.createOscillator(), g = actx.createGain(), t0 = now + k * 0.035 + Math.random() * 0.02;
      o.type = 'triangle'; o.frequency.setValueAtTime(900 + Math.random() * 900, t0);
      g.gain.setValueAtTime(0.05, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
      o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + 0.05);
    }
  };
  const cnNum = (n) => { const d = '〇一二三四五六七八九'; if (n < 10) return d[n]; if (n < 20) return '十' + (n % 10 ? d[n % 10] : ''); return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : ''); };
  // ================= 摇签 by shaking the phone (platform gyroscope, client 9.50+) =================
  let gyroOn = false, lastShakeAt = 0, shakeHook = null;
  const onGyro = (f) => { if (!f) return; const m = Math.hypot(f.x || 0, f.y || 0, f.z || 0); if (m > 5 && performance.now() - lastShakeAt > 300 && shakeHook) shakeHook(); };
  const gyroApi = () => !!MT && ['startGyroscope', 'stopGyroscope', 'onGyroscopeChange', 'offGyroscopeChange'].every((n) => typeof MT[n] === 'function');
  const startGyro = () => getBuild().then((b) => {
    if (gyroOn || !gyroApi() || !atLeast(b, 9500)) return false;
    gyroOn = true;
    try { MT.onGyroscopeChange(onGyro); return Promise.resolve(MT.startGyroscope({ interval: 'ui' })).then(() => true, () => { try { MT.offGyroscopeChange(onGyro); } catch (e) { /* fine */ } gyroOn = false; return false; }); } catch (e) { gyroOn = false; return false; }
  }, () => false);
  const stopGyro = () => { if (!gyroOn) return; gyroOn = false; try { Promise.resolve(MT.stopGyroscope()).catch(() => {}).then(() => { try { MT.offGyroscopeChange(onGyro); } catch (e) { /* fine */ } }); } catch (e) { /* fine */ } };
  // 解签 as four steps (崽 11-11): 默念 (what you're asking about, optional) — 摇签 — 落签 — 读签.
  // The text is only our verified 卦辞 / 大象 and our 白话; the topic line is a quiet reflection, never a fortune.
  let gStep = 0, gTopic = '', holdT = 0;
  const setStep = (k) => {
    gStep = k;
    document.querySelectorAll('#gSteps span').forEach((sp) => { const n = +sp.dataset.s; sp.className = n === k ? 'on' : n < k ? 'done' : ''; });
    guaUI.classList.toggle('ask', k === 0);
    if (k === 1) startGyro().then((on) => { if (on && gStep === 1 && !drawn) document.getElementById('gTip').textContent = '点住签筒摇一摇，或者晃一晃手机'; });
    else stopGyro();
  };
  const openGua = () => {
    if (!GUA.length) { say('签还没装好，等一等。'); return; }
    shakes = 0; need = 3 + Math.floor(Math.random() * 3); drawn = null; gTopic = '';
    stick.classList.remove('out'); gCard.classList.remove('on'); gTube.classList.remove('shake');
    document.querySelectorAll('#gTopics button').forEach((b) => b.classList.remove('on')); topicBtn();
    ziMode = false; coinMode = false; coinBian = null; guaUI.classList.remove('jiao', 'coinmode'); setLabels(false);
    setStep(0);
    guaUI.classList.add('on');
  };
  const toShake = () => {
    setStep(1);
    document.getElementById('gTip').textContent = gTopic ? '心里想着「' + gTopic + '」，点住签筒摇一摇' : '心里想着那件事，点住签筒摇一摇';
  };
  // 求签解卦: a topic chip goes straight on to 摇签; 「不选，直接摇签」 is the plain reading
  const gSkip = document.getElementById('gSkip');
  const topicBtn = () => {};
  document.querySelectorAll('#gTopics button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); gTopic = b.dataset.t;
    document.querySelectorAll('#gTopics button').forEach((x2) => x2.classList.toggle('on', x2 === b));
    setTimeout(toShake, 260);
  }));
  gSkip.addEventListener('click', (e) => { e.stopPropagation(); gTopic = ''; toShake(); });
  const closeGua = () => { guaUI.classList.remove('on'); stopGyro(); clearInterval(holdT); holdT = 0; };
  const shakeOnce = () => {
    if (gStep !== 1 || drawn) return;
    lastShakeAt = performance.now();
    startAmbient(); rattle();
    gTube.classList.remove('shake'); void gTube.getBoundingClientRect(); gTube.classList.add('shake');
    shakes++;
    document.getElementById('gTip').textContent = shakes < need ? '再摇一摇……' : '掉出来一支签';
    if (shakes >= need) {
      clearInterval(holdT); holdT = 0;
      drawn = GUA[Math.floor(Math.random() * GUA.length)];
      document.getElementById('gNum').textContent = '第' + cnNum(drawn.n) + '签';
      setTimeout(() => { setStep(2); stick.classList.add('out'); document.getElementById('gTip').textContent = '落下一支签。点签子，翻开看看'; }, 380);
    }
  };
  shakeHook = shakeOnce;
  // tap to shake once, or keep a finger on the tube to keep shaking
  gTube.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); shakeOnce(); clearInterval(holdT); holdT = setInterval(shakeOnce, 330); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => gTube.addEventListener(ev, () => { clearInterval(holdT); holdT = 0; }));
  gTube.addEventListener('click', (e) => e.stopPropagation());
  const drawLines = (bits, vals) => {
    // bits: bottom line first; draw top line at the top; vals (coins): 9 老阳 gets a ○, 6 老阴 an ×, to the right
    let svg = '';
    for (let k = 5; k >= 0; k--) {
      const y = 6 + (5 - k) * 14;
      svg += bits[k] ? '<rect x="4" y="' + y + '" width="72" height="8" rx="2"/>' : '<rect x="4" y="' + y + '" width="31" height="8" rx="2"/><rect x="45" y="' + y + '" width="31" height="8" rx="2"/>';
      if (vals && vals[k] === 9) svg += '<circle cx="88" cy="' + (y + 4) + '" r="4.5" fill="none" stroke="#a8261c" stroke-width="2"/>';
      if (vals && vals[k] === 6) svg += '<path d="M84 ' + y + ' l8 8 M92 ' + y + ' l-8 8" stroke="#a8261c" stroke-width="2"/>';
    }
    return svg;
  };
  // per-topic readings (gua_topic.json, inlined by build.py: 64 entries in gua.json order, 财运/事业/健康/感情/学业/出行)
  const GUA_TOPIC = [{"idx": 1, "name": "乾为天", "财运": "势头正旺的时候，一步一步挣，别因为顺手就把步子迈得太大。", "事业": "像龙慢慢升起，该潜的时候潜，该出头时再出头，靠的是不停地做。", "健康": "精力足也别天天连轴转，天也有昼夜，留出睡觉的时间。", "感情": "主动、坦荡地去靠近，但别太强势，给对方留一点说话的地方。", "学业": "每天都学一点，不停歇，比哪一天突然猛学要走得远。", "出行": "适合自己拿主意、走在前头，只是别逞强赶路，到了高处记得收一收。"}, {"idx": 2, "name": "坤为地", "财运": "像大地一样厚厚地攒，不抢先，跟着靠谱的路子慢慢来。", "事业": "这会儿适合做承托的人，配合、跟随，把基础活做扎实。", "健康": "身体要像土地那样养，吃得规律、睡得踏实，别透支。", "感情": "多包容、多承接，温柔地陪着，比争个谁对谁错更有力量。", "学业": "先别求快，把底子打厚，跟着好老师一步步走。", "出行": "不用抢着带路，跟着熟路的人走，脚踏实地走平坦的路。"}, {"idx": 3, "name": "水雷屯", "财运": "刚起步手头紧是常事，先扎根，别急着往外铺开。", "事业": "万事开头难，像草芽顶土，先把班底和帮手找好再说。", "健康": "身体像刚破土的苗，还嫩，慢慢养，不要一上来就猛练。", "感情": "刚开始难免磕磕绊绊，不急着定下来，多一点耐心相处。", "学业": "入门的时候最乱最难，理一理头绪，不懂就找人带一带。", "出行": "路还不太顺，不急着走远，先把准备做足、找好同伴。"}, {"idx": 4, "name": "山水蒙", "财运": "不懂的钱不乱碰，先老老实实学明白，再谈别的。", "事业": "还在摸索的阶段，承认自己不会，找对的人诚心请教。", "健康": "对身体的信号别装糊涂，不明白就问明白人，问了要听。", "感情": "彼此还没看清，带着真心慢慢了解，别反复试探。", "学业": "正是启蒙的时候，像山下的泉水，认真问、认真听，一点点流出去。", "出行": "去不熟的地方，先问清楚路，不懂就开口，别闷头乱闯。"}, {"idx": 5, "name": "水天需", "财运": "雨还在云里，钱的事等一等，这段时间先把日子过安稳。", "事业": "时机没到不用硬闯，一边养精蓄锐一边等，心里有底就不慌。", "健康": "好好吃饭、好好休息就是眼下的正事，别拿焦虑熬自己。", "感情": "缘分像没落下的雨，急不来，先把自己照顾好，耐心等等。", "学业": "成果来得慢一点没关系，守着节奏学，吃好睡好再接着来。", "出行": "前面有水要过，等天气和条件合适再动身，路上吃好歇好。"}, {"idx": 6, "name": "天水讼", "财运": "钱上的事开头就说清楚，有分歧早点谈开，别拖成纠纷。", "事业": "和人意见相左时，退一步把道理想明白，不争那口气。", "健康": "心里憋着火最伤神，把气放一放，别让争执占满你的觉。", "感情": "各说各的理只会越走越远，停下来听听对方，见好就收。", "学业": "别在争辩输赢上耗力气，回到问题的开头，把根子弄清楚。", "出行": "同行前先把安排商量好，这时候不适合冒险走远路。"}, {"idx": 7, "name": "地水师", "财运": "花钱要像带队伍，有章法、有纪律，别东一笔西一笔。", "事业": "适合带团队或跟着好的带头人干，规矩立清楚，心往一处使。", "健康": "给自己的作息定个规矩并守住，身体也要有纪律地养。", "感情": "两个人像一支小队，方向一致、互相包容，才走得齐。", "学业": "学习要有计划、有步骤，找个稳重的老师领着更省力。", "出行": "人多出门要有人牵头，行程安排好，大家听一个调度。"}, {"idx": 8, "name": "水地比", "财运": "钱的事找信得过的人互相帮衬，合作先看对方是否真诚。", "事业": "靠近值得跟的人和团队，真心投入，别站在一边观望太久。", "健康": "别一个人扛着，有人陪着吃饭、散步，身心都松一些。", "感情": "水贴着地，亲近是自然的事，想靠近就真心靠近，别犹豫。", "学业": "找几个合得来的同伴一起学，互相靠着比单打独斗好。", "出行": "结伴而行比独自上路安心，早点约好，别临时才凑人。"}, {"idx": 9, "name": "风天小畜", "财运": "云密了雨还没下，眼下只能小小地攒，积少也是积。", "事业": "力量还不够推动大事，先打磨自己的本事和口碑。", "健康": "小疲劳别攒着不管，日常一点点调养，比累垮了再歇要好。", "感情": "感觉在酝酿但还没到时候，温柔相待，别急着要个结果。", "学业": "每天积累一点，暂时看不出成果也别泄气，修养在慢慢长。", "出行": "天阴着还没下雨，走近处、带把伞，远行可以再等等。"}, {"idx": 10, "name": "天泽履", "财运": "像跟在老虎后面走，钱上的每一步都看清楚再踩下去。", "事业": "身边有强势的人和事，守好分寸、礼数到位，稳稳地走过去。", "健康": "别拿身体去试探底线，小心一点、规矩一点地过日子。", "感情": "相处要有礼有敬，知道哪些话不能踩，关系才安全。", "学业": "踏踏实实照着步骤来，把该守的规范守好，不走险路。", "出行": "路上多留神、守规矩，脚下看清了再走，谨慎就是护身符。"}, {"idx": 11, "name": "地天泰", "财运": "进出通畅的时候，珍惜着用，也顾一顾身边需要的人。", "事业": "上下沟通顺畅，是做事的好光景，趁着通达把该办的办好。", "健康": "身心通畅的时候别挥霍，顺着这份舒展保持好的习惯。", "感情": "两个人的心意能交流、能通，多说说话，珍惜这份和气。", "学业": "老师讲的你听得进，学得顺手，趁势多学，也帮帮同学。", "出行": "天地相通的气象，出门放宽心，也照应好同行的人。"}, {"idx": 12, "name": "天地否", "财运": "不通的时候收紧一点过，俭省着，不为眼前的好处动心。", "事业": "上下说不到一块儿，先收着，守住自己的原则，不凑热闹。", "健康": "气不顺的日子别硬顶，少折腾，安静地把自己护好。", "感情": "话递不过去的时候先不强求，各自静一静，别委屈自己迎合。", "学业": "学不进去的阶段别慌，低调地守着基本功，等通了再往前。", "出行": "路不通就不勉强走，收着点，在家把自己安顿好也行。"}, {"idx": 13, "name": "天火同人", "财运": "和志同道合的人一起做，账目公开，心里敞亮才长久。", "事业": "找到同路人，把话摆在明处，公正相待，能一起走得远。", "健康": "约上合得来的人一起活动，有人同行，习惯更容易坚持。", "感情": "心意相通是最难得的，坦诚敞开，别藏着小算盘。", "学业": "和有共同目标的同学一起学，各有所长，互相看得更清。", "出行": "适合和朋友一起到开阔的地方走走，同心结伴，远路也好走。"}, {"idx": 14, "name": "火天大有", "财运": "手里宽裕的时候，别张扬，拿出一些分享，多做点好事。", "事业": "像太阳照在天上，被看见的时候更要谦和，把光分给别人。", "健康": "拥有得多也容易操心多，别被事情压着，留点清闲给自己。", "感情": "彼此拥有的已经很多，大方地给、真心地谢，别计较。", "学业": "积累丰厚的时候，把会的讲给别人听，自己也更明白。", "出行": "光亮照得远，出门大大方方，对路上遇到的人多些善意。"}, {"idx": 15, "name": "地山谦", "财运": "有也不显摆，多的匀一点给少的，钱上讲个平衡。", "事业": "山藏在地下，本事不用喊出来，低着头把事情做到底。", "健康": "别高估自己的体力，谦虚地听身体说话，量力而行。", "感情": "把自己放低一点，多看对方的好，相处就平和了。", "学业": "学得越多越知道自己不够，虚心请教，善始善终。", "出行": "出门在外姿态放低，多让一步，不争先也能走得舒坦。"}, {"idx": 16, "name": "雷地豫", "财运": "高兴的时候最容易手松，开心可以，花钱留个心眼。", "事业": "士气正高，顺势把人组织起来做事，只是别沉在安逸里。", "健康": "让自己乐一乐、听听音乐是好事，但别玩到忘了休息。", "感情": "在一起的欢喜要珍惜，快乐的时候也别忘了用心。", "学业": "有兴致的时候学得快，趁着这股劲多做些，别松懈下来。", "出行": "是出去走走、热闹一下的心情，玩得开心，行前准备别省。"}, {"idx": 17, "name": "泽雷随", "财运": "顺着时机走，不硬拗，到了该收手的时候就收手歇着。", "事业": "跟对人、跟对时势比自己硬冲省力，放下成见去跟随。", "健康": "天黑了就休息，跟着昼夜的节奏走，别和睡意对着干。", "感情": "愿意随着对方的步子调一调自己，但随的是真心，不是迁就。", "学业": "跟着好的老师和节奏学，白天用功，晚上就好好睡。", "出行": "随着合适的人和时间出发，不强求行程，天晚了就住下。"}, {"idx": 18, "name": "山风蛊", "财运": "旧账、烂摊子该动手理了，前因后果想清楚再整顿。", "事业": "积下的老问题别再拖，下决心整治，动手前先想好步骤。", "健康": "拖了很久的坏习惯像放坏的东西，该清一清、改一改了。", "感情": "压着不说的旧疙瘩会生虫，找个时候好好摊开来理。", "学业": "以前落下的漏洞回头补上，把乱了的方法重新整理。", "出行": "出发前把搁置的事和行李先收拾利落，想周全了再上路。"}, {"idx": 19, "name": "地泽临", "财运": "势头在往上，趁好时候多做些，也想到好景会有转的时候。", "事业": "主动走到一线去，亲自看、亲自关心，带人要宽厚。", "健康": "状态好的时候多照顾身体，别等走下坡了才想起来。", "感情": "主动靠近去关心，居高的那一方多俯下身来听。", "学业": "亲自下功夫去接近难题，有人教就多问，学了也教教别人。", "出行": "想去的地方就亲自去看看，趁天气和心情都好时动身。"}, {"idx": 20, "name": "风地观", "财运": "先不动，停下来看清楚局面和自己的需要，再做打算。", "事业": "多观察少出手，看看别人怎么做，也照照自己做得怎样。", "健康": "静下来留意身体的细微变化，观察比忙着折腾有用。", "感情": "用心看对方真实的样子，也看看自己在关系里的样子。", "学业": "多看、多观摩，学别人的长处，带着恭敬的心去看。", "出行": "适合走走看看各地的风土人情，慢慢游，认真看。"}, {"idx": 21, "name": "火雷噬嗑", "财运": "有卡住的账目或纠葛，别含糊，咬开来算清楚。", "事业": "中间有东西梗着，该按规矩处理就处理，是非分明才通。", "健康": "像嘴里咬着硬物，心里卡着的事别硬咽，吃饭也细嚼慢咽。", "感情": "两人之间有隔阂就说破它，把是非理清，别含在嘴里。", "学业": "遇到啃不动的难点别绕开，一口一口咬下去，弄明白为止。", "出行": "路上遇到阻碍，按规则办，把手续和规定弄清楚再走。"}, {"idx": 22, "name": "山火贲", "财运": "花在装点门面上的钱适可而止，实在的东西才是底子。", "事业": "包装和形象可以添彩，但小事讲修饰，大事还得靠真本事。", "健康": "气色好看是其次，别只顾表面，里头的调养更要紧。", "感情": "打扮和仪式感是锦上添花，打动人的还是本来的你。", "学业": "字迹文采修饰一下可以，别让花哨盖过了真正的理解。", "出行": "适合去近处看看风景、赏赏美，小走一段就很好。"}, {"idx": 23, "name": "山地剥", "财运": "东西在一层层剥落的时候，不往外投，先守住根基。", "事业": "旧的在脱落，这时不适合出击，把底下的人和基础厚待好。", "健康": "消耗大的阶段别硬撑，安安静静养着，把底子护住。", "感情": "关系在消磨时别用力去拽，静下来，看看还剩下什么是真的。", "学业": "状态下滑别逞强赶进度，回到最基础的地方稳一稳。", "出行": "这会儿不太适合往外跑，把家里安顿稳当更要紧。"}, {"idx": 24, "name": "地雷复", "财运": "亏过、走偏过都可以回头，从小处重新开始，慢慢回暖。", "事业": "一点阳气刚回来，别急着大干，护着这点新苗头慢慢长。", "健康": "元气刚恢复的时候最要静养，别一见好就马上折腾。", "感情": "走远了的心可以回来，从一句问候、一件小事重新开始。", "学业": "丢下的功课捡回来不晚，回到正路上，每天恢复一点。", "出行": "出去走了一圈也该回来了，往返都从容些，朋友来了就见见。"}, {"idx": 25, "name": "天雷无妄", "财运": "不是自己该得的不去想，真诚做事，意外的得失都看淡些。", "事业": "不耍花样、不存非分之想，按本分去做，别妄动。", "健康": "别胡乱折腾身体，顺着时令过日子，遇到意外也别乱了心。", "感情": "用真心相待，不算计、不强求，心里没有杂念才踏实。", "学业": "学习没有捷径可妄想，老老实实按着时令和进度来。", "出行": "没想清楚就别乱跑，顺着时节，该走的时候再走。"}, {"idx": 26, "name": "山天大畜", "财运": "先大大地蓄，不急着花出去，蓄够了再用在大地方。", "事业": "像山把天的力量蓄在里面，沉住气积累，蓄足了再走出家门做事。", "健康": "把体力和精神存起来，别零零碎碎地耗掉。", "感情": "把感情养厚一点再往前走，多了解对方的过去和为人。", "学业": "多读书、多学前人说过做过的，肚子里有货再出发。", "出行": "准备充足之后，适合走出家门去远一点的地方见世面。"}, {"idx": 27, "name": "山雷颐", "财运": "靠自己的本事吃饭，花在吃喝上的钱也有个节制。", "事业": "看看自己在养活什么、靠什么立身，说话谨慎些。", "健康": "这一卦像一张嘴，吃东西有节制，好好养自己。", "感情": "话出口前想一想，用心滋养对方，也看对方怎么养你。", "学业": "学问也是往里吃的东西，挑好的吃，嚼透了再咽。", "出行": "路上管住嘴，吃得干净适量，话也少说两句。"}, {"idx": 28, "name": "泽风大过", "财运": "担子已经压弯了梁，别再往上加码，先把负担减一减。", "事业": "责任重得超出平常，这时候要敢担当，一个人站着也不怕。", "健康": "撑得太过了梁会弯，先卸下一些，别拿身体硬顶。", "感情": "一个人扛得太多，关系会被压弯，说出来分担，独处时也别闷着。", "学业": "给自己压的分量过头了，挑要紧的先做，不被吓住。", "出行": "行李和行程都别塞太满，独自上路也不用怕，稳着走。"}, {"idx": 29, "name": "坎为水", "财运": "一道坎接着一道坎的时候，不冒险，守住信用慢慢流过去。", "事业": "难关重叠也别停，像水一样一直流，照常把分内的事做好。", "健康": "身处低洼的日子，心别先垮，保持平常的作息就是在过坎。", "感情": "一起掉进难处时，心是通的就不怕，守着真诚陪彼此过。", "学业": "难题一重又一重，反复练习就是办法，心里别丢了信心。", "出行": "路上有险阻，多加小心，熟悉了路况再走，别贸然涉水。"}, {"idx": 30, "name": "离为火", "财运": "钱要附在正当的事上才亮得久，看清楚自己依靠的是什么。", "事业": "火得有柴才烧得起来，找对平台和依托，持续地发光。", "健康": "火旺容易烧得快，别太亢奋，柔和一点，多添柴少耗柴。", "感情": "互相依附不是软弱，温顺一点、亮堂一点，彼此照着。", "学业": "把心附在值得学的东西上，一天接一天地明白下去。", "出行": "往明亮的地方去，找好落脚和依靠之处，心里才稳。"}, {"idx": 31, "name": "泽山咸", "财运": "别带着成见看机会，虚心听听别人的想法，再用心判断。", "事业": "用真心去打动同事和合作的人，自己先空出位置来接纳。", "健康": "多感受身体的细微感觉，别麻木地过，心放空一些。", "感情": "山上有泽，是心动的卦，放下架子去感受对方，彼此相应。", "学业": "把自己当成空杯子，才装得进新的东西，用心去体会。", "出行": "带着一颗敞开的心出门，让路上的人和景来触动你。"}, {"idx": 32, "name": "雷风恒", "财运": "认定的方式长久地做下去，不三天两头换路子。", "事业": "站定方向不轻易改，把一件事做久，比到处试探强。", "健康": "好习惯贵在天天做，不求猛，求一个长长久久。", "感情": "雷和风一直相伴，感情也在日复一日的守着里变深。", "学业": "定下的方向别摇摆，每天坚持一点，贵在不断。", "出行": "定好了目的地就照着走，别半路改主意，稳稳走完。"}, {"idx": 33, "name": "天山遯", "财运": "该收手时退一步，离不靠谱的人和局远一点。", "事业": "形势不对就先退，保持距离不是认输，态度严正，不出恶语。", "健康": "从消耗你的环境里退出来歇一歇，躲开也是在养。", "感情": "让你难受的关系可以拉开距离，不用恨，守住自己的界线。", "学业": "避开干扰你的人和事，退到安静的地方专心做小目标。", "出行": "适合离开喧闹，去山里清静处待一待，远离是非。"}, {"idx": 34, "name": "雷天大壮", "财运": "手头有力量的时候更要守规矩，不合理的钱不伸手。", "事业": "声势正大，别仗着强硬去顶撞，力气用在正道上。", "健康": "身体壮也别逞强蛮干，用力过猛容易伤着自己。", "感情": "感情里别用强，气势越足越要讲尊重，不越界。", "学业": "劲头很足是好事，按规矩一步步来，别横冲直撞。", "出行": "精力旺盛也守着规则走，不合规矩的路不踏上去。"}, {"idx": 35, "name": "火地晋", "财运": "像太阳升出地面，光明正大地去挣，让自己的好被看见。", "事业": "正是往上走、被赏识的时候，靠的是把自己的长处亮出来。", "健康": "跟着日出起来活动，白天多晒晒太阳，让自己明亮些。", "感情": "大方地让对方看到你的心意，关系在明处才往前走。", "学业": "一步步在进步，别藏着不敢表现，把自己擦亮一点。", "出行": "适合白天出门，向着有光的地方去，坦坦荡荡地走。"}, {"idx": 36, "name": "地火明夷", "财运": "光被遮住的时候不露财、不张扬，艰难里守着就好。", "事业": "环境昏暗时把锋芒收起来，外面低调，心里清楚方向。", "健康": "受了伤、累了就承认，藏起来静静养，熬过这一段暗的。", "感情": "被误解时不急着辩白，把光留在心里，守着真心等天亮。", "学业": "不被看好的时候默默用功，心里明白就够，不用给谁看。", "出行": "天色暗就少赶路，行事低调些，照看好自己。"}, {"idx": 37, "name": "风火家人", "财运": "把家里的账理好，过日子的钱用在实处，说了的要做到。", "事业": "先把身边和内部理顺，说话有内容，做事有常性。", "健康": "回家吃饭、按时作息，家里的规律就是养身体的底。", "感情": "像一家人那样相处，各在其位，话要实在，做要持久。", "学业": "从手边的小事和每天的功课做起，言之有物，持之以恒。", "出行": "出门前安顿好家里，走得不远，记得常跟家里报个平安。"}, {"idx": 38, "name": "火泽睽", "财运": "和人想法不一致时，大的先放放，小处能合作就合作。", "事业": "火往上泽往下，意见不同很正常，在小事上先找共同点。", "健康": "身心有点拧着的时候，别跟自己较劲，先顺一顺小处。", "感情": "两个人不一样不等于不合，保留各自的不同，找相通处。", "学业": "不同的观点正好拿来对照，先从小问题上弄通。", "出行": "同行的人想去的地方不同，各让一步，小范围走走就好。"}, {"idx": 39, "name": "水山蹇", "财运": "前面路难走，不硬闯，回头看看自己哪里可以调整。", "事业": "山上又有水，进不得就停下来反省，找有经验的人商量。", "健康": "走不动就别勉强走，停下来歇一歇，问问懂的人。", "感情": "相处卡住了先别怪对方，回头想想自己，再一起想办法。", "学业": "学到难处停一停，检查自己的方法，向高手请教。", "出行": "路险难行，挑平坦好走的方向，不行就先停下等一等。"}, {"idx": 40, "name": "雷水解", "财运": "紧绷的局面松开了，欠的结的该了就了，轻装再走。", "事业": "难题化开之后别再揪着旧事，没事就安顿下来，有事就早点办。", "健康": "雷雨过后万物舒展，让绷了很久的身心松下来。", "感情": "过去的错就原谅了吧，放下心结，两个人都轻松。", "学业": "压力解开的时候，别再怪自己以前的失误，早点重新上手。", "出行": "困住的事松动了，想出门就早点动身，轻装简行。"}, {"idx": 41, "name": "山泽损", "财运": "减掉不要紧的开销，少一点欲望，简单的也够用。", "事业": "把多余的事和脾气都减一减，舍掉一些，才腾得出空来。", "健康": "少生气、少贪口腹之欲，做减法就是这时候的养法。", "感情": "收一收火气，少要求一点，心诚的话简单的心意就够了。", "学业": "删掉杂七杂八的，专注少数几样，学得更干净。", "出行": "行程和行李都做减法，简简单单出门，心诚就好。"}, {"idx": 42, "name": "风雷益", "财运": "有余力的时候多帮一把别人，益人的事也在益自己。", "事业": "风雷相助的势头，适合往前做事，见到好的做法马上学。", "健康": "看到好的习惯就跟着学，发现不对的就改，一点点添益。", "感情": "多为对方添一点好，有错就认就改，感情是这样增厚的。", "学业": "见到比自己好的就学过来，错题及时改，进步是这么来的。", "出行": "适合出门走动、去远处，路上多学多看，给自己添点东西。"}, {"idx": 43, "name": "泽天夬", "财运": "该断的拖累下决心断掉，有了收获分一些给身边人。", "事业": "到了要决断的时候，把话公开说明白，不靠硬来。", "健康": "坏习惯该下决心戒了，态度坚决，方式不用太狠。", "感情": "该说清的坦荡说出来，决定要果断，但别动粗动气。", "学业": "拖着的难题一口气了结它，先说清计划再动手。", "出行": "去留做个决定就出发，别犹豫，路上不和人起冲突。"}, {"idx": 44, "name": "天风姤", "财运": "突然撞上来的机会，先看清来路，不急着接。", "事业": "不期而遇的人和事来势不小，看明白了再决定走多近。", "健康": "小苗头刚冒出来时就留意，别等它长大了才管。", "感情": "偶然的相遇很动人，但先看清楚，别一下子就定终身。", "学业": "偶然碰到的新东西可以看看，别让它带偏了主线。", "出行": "路上的偶遇是缘分，聊聊可以，多留一分清醒。"}, {"idx": 45, "name": "泽地萃", "财运": "钱和人都往一处聚的时候，备好规矩，防着意外和散乱。", "事业": "人心聚拢了，要有个让大家信服的中心，也提前防备变故。", "健康": "人多热闹的场合别累着自己，事情聚成堆时先有准备。", "感情": "聚在一起是福气，郑重对待，也把可能的磕碰先想到。", "学业": "把零散的知识聚拢成体系，考前备足，防着没想到的题。", "出行": "去人多聚集的地方，东西带齐，留心安全，以防万一。"}, {"idx": 46, "name": "地风升", "财运": "像树从地里往上长，小钱慢慢积，不用发愁。", "事业": "在往上走的路上，顺着来，去见该见的人，别担忧。", "健康": "体力是一点一点养上来的，每天多一点就好，不急。", "感情": "感情像小树慢慢长高，顺着它长，别拔苗。", "学业": "积小成高，每天长一点点，回头看已经高了一截。", "出行": "适合向着明亮暖和的方向去，一段一段往上走。"}, {"idx": 47, "name": "泽水困", "财运": "泽里没水的时候，少说多守，不靠说好话去换钱。", "事业": "被困住了，辩解也没人信，守住志向，沉默着做。", "健康": "精力干涸的时候别再挤，少说话、多歇着，等水回来。", "感情": "这时候说什么对方都不太听得进，少解释，用行动守着心。", "学业": "学得枯竭了先别硬挤，记得自己当初为什么要学。", "出行": "行动受限就不强出门，安心待着，心里的方向不丢。"}, {"idx": 48, "name": "水风井", "财运": "像一口井，不大起大落，把自己这口井修好就有水用。", "事业": "地方换了井不换，守着根本的本事，持续地供养别人。", "健康": "像淘井一样定期清理自己，水要常打才新鲜。", "感情": "感情像井水，不显眼却天天养人，常去打水别让它荒了。", "学业": "往深处挖，绳子要够长，差一点没打上来就白费了功夫。", "出行": "走到哪里都记得自己的根，路上多帮人、多互相照应。"}, {"idx": 49, "name": "泽火革", "财运": "旧的理财方式该换了，看准时机，先让自己信服再改。", "事业": "到了变革的时候，先取得大家的信任，再动手改。", "健康": "该换一种过法了，照着季节时令重新排排作息。", "感情": "关系需要改变旧的相处方式，先说到对方信了，再去变。", "学业": "方法不对就换，重新排个时间表，看清什么时候做什么。", "出行": "换个环境、换条路线也好，挑对时间再动身。"}, {"idx": 50, "name": "火风鼎", "财运": "像用鼎慢慢煮，生的要时间才熟，守好自己的位置。", "事业": "把旧的煮成新的，是立新局的时候，位置站正，担起使命。", "健康": "饭要煮熟了吃，三餐认真对待，身体才端得稳。", "感情": "感情像一锅慢火炖的汤，添柴看火，别急着揭盖。", "学业": "把生涩的知识慢慢煮熟，坐端正，专心在自己的本分上。", "出行": "出门安排得稳稳当当，像鼎三足立地，吃住都别将就。"}, {"idx": 51, "name": "震为雷", "财运": "突然的波动吓人一跳，别慌，手里的要紧东西握稳。", "事业": "一阵阵的震动是在提醒你，惊过之后检查自己，再照常做事。", "健康": "受了惊先稳住呼吸，把它当成提醒，回头看看平时的习惯。", "感情": "吵得像打雷也别丢了根本，惊过以后还能相视一笑。", "学业": "被一次失误吓到没关系，借这一下警醒，查漏补缺。", "出行": "路上有突发状况别乱，心里有敬畏，手上不丢东西。"}, {"idx": 52, "name": "艮为山", "财运": "像山一样停住，该收手就收手，不去想超出自己范围的钱。", "事业": "山叠着山，守在自己的位置上，不越位，也不想太远。", "健康": "让身体和心都停下来，背靠着安静一会儿，什么也不追。", "感情": "先别往前赶，停在当下，安安静静陪着，不多想以后。", "学业": "一次只想眼前这一页，心静下来，停在该停的地方。", "出行": "这会儿适合停下来不走，或去山里静坐，止步也是一种走法。"}, {"idx": 53, "name": "风山渐", "财运": "像山上的树慢慢长，一点一点攒，不走一步登天的路。", "事业": "按次序一级一级来，像大雁一站一站飞，不跳步。", "健康": "恢复和锻炼都要循序渐进，今天比昨天多一点就够。", "感情": "感情按着礼数和次序慢慢走，一步一步到该到的地方。", "学业": "由浅入深，一层一层学上去，别跳过中间的台阶。", "出行": "行程分成几站慢慢走，像大雁那样歇一站飞一站。"}, {"idx": 54, "name": "雷泽归妹", "财运": "一时冲动的投入先缓缓，想想长远，看到它可能的毛病。", "事业": "到了新位置先摆正自己，别急着冒进，眼光放到最后。", "健康": "别凭一时高兴乱来，想想长久下去身体受不受得了。", "感情": "心动归心动，先看清彼此的位置，想到长久再往前。", "学业": "别图一时痛快抢进度，想清楚最后要学成什么样。", "出行": "一时兴起的远行先放一放，不急着走，想周全了再说。"}, {"idx": 55, "name": "雷火丰", "财运": "丰盛像正午的太阳，好好享用，也记得太阳会偏西。", "事业": "正是最亮的时候，不用忧虑，趁着光明把事情断清楚。", "健康": "精力最盛的时候别挥霍，正午过后给自己留个午休。", "感情": "感情正浓就尽情珍惜当下，不为以后的盈亏发愁。", "学业": "状态最好的时段拿来做最要紧的事，果断不拖。", "出行": "适合白天日头正好时出门，趁着亮堂把事办完。"}, {"idx": 56, "name": "火山旅", "财运": "人在路上，钱带得轻、花得谨慎，不在外头摆阔。", "事业": "像客居在外，位置不稳就谦和些，事情不积压，办完就走。", "健康": "在外奔波容易累，吃住别太凑合，累了就歇一晚再走。", "感情": "像旅途里的相遇，珍惜但不强留，心放轻一点。", "学业": "求学像旅行，走一处学一处，问题当下解决不拖欠。", "出行": "这本就是行旅的卦，出门谨慎谦和，行李和心都带轻一点。"}, {"idx": 57, "name": "巽为风", "财运": "钱的事像风一点点吹进去，柔和地慢慢来，不求一下子大进。", "事业": "柔和地反复沟通，把要求讲清楚再去做，跟着明白人走。", "健康": "调养要像风一样轻而持久，顺着身体来，别下猛劲。", "感情": "话轻轻地说、多说几遍，心意是慢慢吹进对方心里的。", "学业": "一遍听不懂就再听一遍，像风反复吹，慢慢渗进去。", "出行": "顺风而行，随和一点，往有人指路的方向去。"}, {"idx": 58, "name": "兑为泽", "财运": "开开心心地挣和花都好，只是别为了讨人喜欢乱许诺。", "事业": "和同事像两片相连的泽水，多交流切磋，气氛好事也好做。", "健康": "心情舒畅本身就养人，多笑笑，找朋友说说话。", "感情": "喜悦是相互滋养出来的，好好说话，说真心的甜话。", "学业": "和朋友一起讨论、互相讲解，学得高兴也记得牢。", "出行": "约上朋友去水边走走，边走边聊，高兴最要紧。"}, {"idx": 59, "name": "风水涣", "财运": "钱散出去一些不用太心疼，散在该散的地方，把人心聚回来。", "事业": "人心散了的时候，找一个共同的念想把大家重新拢起来。", "健康": "把心里堵着的郁结吹散，出去吹吹风，让气顺一些。", "感情": "隔阂像冰被风吹化，把憋着的说开，心重新靠拢。", "学业": "注意力散了就先放下，散散心，再回到那个最初的目标。", "出行": "风吹在水面上，适合乘船过水、出去散散心。"}, {"idx": 60, "name": "水泽节", "财运": "花钱定个度，留有余地，但也别省到苦了自己。", "事业": "给事情立个限度和规矩，有所为有所不为，别过分苛刻。", "健康": "饮食起居讲节制，可太苛刻的规矩守不久，适度就好。", "感情": "相处有分寸、留空间，但别克制到委屈了心。", "学业": "给学习定好量和节奏，像竹子一节一节，别把自己逼太紧。", "出行": "行程有个限度，不贪多，量力安排，留点余裕。"}, {"idx": 61, "name": "风泽中孚", "财运": "钱上的往来靠一个信字，诚心待人，遇事宽缓一点。", "事业": "心里实在，别人感受得到，凭诚信做事，不急着下结论。", "健康": "对自己诚实，累了就承认累，别骗自己还撑得住。", "感情": "真心是藏不住的，像风吹在泽面上，水会轻轻回应。", "学业": "老老实实地学，不自欺，懂就是懂，不懂就是不懂。", "出行": "带着诚意出门，以诚待人，过大河走远路心里也踏实。"}, {"idx": 62, "name": "雷山小过", "财运": "用度上宁可俭省过头一点，小笔的可以做，大的先不碰。", "事业": "这时候做小事合适，大事放低姿态，像鸟往下飞不往高处冲。", "健康": "小地方多注意一点不算过分，别做超出身体负荷的大动作。", "感情": "多一点恭敬和体贴不嫌多，小事上用心，不搞大阵仗。", "学业": "小处多下一点功夫，目标别定太高，脚踏实地往下扎。", "出行": "短途小走可以，不往高处险处去，低调、稳当些。"}, {"idx": 63, "name": "水火既济", "财运": "事情成了、钱到手了，正是该想想以后、防着松懈的时候。", "事业": "水在火上各归其位，完成之后更要留心，把隐患先想到。", "健康": "状态都对了也别大意，好的时候就预防着，维持住平衡。", "感情": "在一起了不是终点，安稳的时候多用心，别以为就此不用管。", "学业": "考完学成也别丢下，趁着熟把容易忘的再巩固一下。", "出行": "到了目的地也别松劲，回程和收尾同样要想周全。"}, {"idx": 64, "name": "火水未济", "财运": "事还没成，钱的位置先别放错，分清楚再一步步来。", "事业": "还差最后一段，像小狐狸过河，快到岸时最要小心。", "健康": "还在恢复的路上，别以为快好了就放松，慢慢走完。", "感情": "还没到岸的关系不用急着定论，看清彼此，慢慢渡。", "学业": "还没学完很正常，分清每样东西该放哪儿，一步一步来。", "出行": "路还没走完，过水过桥看清楚脚下，别在最后一段着急。"}];
  const topicInfo = () => {
    if (!gTopic || !drawn) return null;
    const e = GUA_TOPIC[GUA.indexOf(drawn)] || GUA_TOPIC.find((q) => q.idx === drawn.n);
    return e && e[gTopic] ? { label: '所问：' + gTopic, text: e[gTopic] } : null;
  };
  const askLine = () => { const ti = topicInfo(); return ti ? ti.label + '　' + ti.text : ''; };
  const showGuaCard = () => {
    if (!drawn) return;
    const d = drawn;
    document.getElementById('gLines').innerHTML = drawLines(d.bits, coinMode ? coinVals : null);
    document.getElementById('gLines').setAttribute('viewBox', coinMode ? '0 0 96 90' : '0 0 80 90'); document.getElementById('gLines').setAttribute('width', coinMode ? '96' : '80');
    const gb = document.getElementById('gBian'); gb.innerHTML = '';
    if (coinMode && coinBian) {
      const h1 = document.createElement('b'); h1.textContent = '本卦 ' + d.full + ' → 变卦 ' + coinBian.full; gb.appendChild(h1);
      const l1 = document.createElement('div'); l1.textContent = coinBian.tri + ' · ' + coinBian.judgment; gb.appendChild(l1);
      const l2 = document.createElement('div'); l2.textContent = coinBian.plain; gb.appendChild(l2);
    } else if (coinMode) { const h1 = document.createElement('div'); h1.textContent = '六爻皆静，无变卦。'; gb.appendChild(h1); }
    document.getElementById('gAgain2').textContent = coinMode ? '再起一卦' : '再求一签';
    document.getElementById('gName').textContent = d.full;
    document.getElementById('gTri').textContent = d.tri + ' · 第' + d.n + '卦';
    document.getElementById('gJudg').textContent = d.judgment;
    document.getElementById('gImg').textContent = '象曰：' + d.image;
    document.getElementById('gPlain').textContent = d.plain;
    const ti = topicInfo(), al = document.getElementById('gAskLine');
    al.innerHTML = '';
    if (ti) { const l = document.createElement('div'); l.className = 'gAskLab'; l.textContent = ti.label; const tx = document.createElement('div'); tx.textContent = ti.text; al.appendChild(l); al.appendChild(tx); }
    document.querySelector('#gCard .gSrc').textContent = ti ? '《周易》原文 · 白话与解读为大意' : '《周易》原文 · 白话为大意';
    setStep(3);
    gCard.classList.add('on');
    ring(784, 1.4);
  };
  stick.addEventListener('click', (e) => { e.stopPropagation(); showGuaCard(); });
  gCard.addEventListener('click', (e) => { e.stopPropagation(); });
  document.getElementById('gAgain').addEventListener('click', (e) => { e.stopPropagation(); openGua(); });
  document.getElementById('gAgain2').addEventListener('click', (e) => { e.stopPropagation(); if (coinMode) { gCard.classList.remove('on'); openCoin(); } else openGua(); });
  document.getElementById('gDone').addEventListener('click', (e) => { e.stopPropagation(); closeGua(); });
  document.getElementById('gClose').addEventListener('click', (e) => { e.stopPropagation(); closeGua(); });
  document.getElementById('gSave').addEventListener('click', (e) => { e.stopPropagation(); if (drawn) showGuaShareCard(drawn, askLine()); });
  // ================= 问可否 (崽 11-11): a small tube with three slips 「可」「缓」「止」 — 遇事不决，摇签速问可否行事; no topic, no 卦 =================
  // (all the wording lives here, so it's one place to change)
  const YIZI = [['可', '去做吧。'], ['缓', '不急，再看看。'], ['止', '先停一停。']];
  const YIZI_TEXT = { tip: '心里想着那件事，点住签筒摇一摇', tipTopic: (t) => '心里想着「' + t + '」，点住签筒摇一摇', more: '再摇一摇……', fell: '落下一支签', ask: (t) => '所问：' + t };
  const zTube = document.getElementById('zTube'), zStick = document.getElementById('zStick'), zTip = document.getElementById('zTip'), zResult = document.getElementById('zResult');
  let ziMode = false, ziShakes = 0, ziNeed = 3, ziGot = null, ziHold = 0;
  const setLabels = (zi) => {
    const sp = document.querySelectorAll('#gSteps span'), sep = document.querySelectorAll('#gSteps i');
    const L = zi ? ['默念', '摇签', '得字', ''] : ['默念', '摇签', '落签', '读签'];
    sp.forEach((s2, k) => { s2.textContent = L[k]; s2.classList.toggle('hide', !L[k]); });
    sep[2].classList.toggle('hide', zi);
  };
  const openZi = () => {
    ziMode = true; coinMode = false; coinBian = null; guaUI.classList.remove('coinmode'); setLabels(true); guaUI.classList.add('jiao'); setStep(1); guaUI.classList.remove('ask');
    ziShakes = 0; ziNeed = 2 + Math.floor(Math.random() * 3); ziGot = null;
    zStick.classList.remove('out'); zResult.classList.remove('on'); zTip.style.display = '';
    zTip.textContent = gTopic ? YIZI_TEXT.tipTopic(gTopic) : YIZI_TEXT.tip;
    if (gyroOn) zTip.textContent += '（也可以晃晃手机）';
  };
  const showZi = () => {
    if (!ziGot || zResult.classList.contains('on')) return;
    setStep(2);
    document.getElementById('zBig').textContent = ziGot[0];
    document.getElementById('zMean').textContent = ziGot[1];
    document.getElementById('zAsk').textContent = gTopic ? YIZI_TEXT.ask(gTopic) : '';
    zTip.style.display = 'none'; zResult.classList.add('on'); ring(784, 1.2);
  };
  const shakeZi = () => {
    if (!ziMode || gStep !== 1 || ziGot) return;
    lastShakeAt = performance.now(); startAmbient(); rattle();
    zTube.classList.remove('shake'); void zTube.getBoundingClientRect(); zTube.classList.add('shake');
    ziShakes++; zTip.textContent = ziShakes < ziNeed ? YIZI_TEXT.more : YIZI_TEXT.fell;
    if (ziShakes >= ziNeed) {
      clearInterval(ziHold); ziHold = 0;
      ziGot = YIZI[Math.floor(Math.random() * YIZI.length)];   // equal odds
      document.getElementById('zChar').textContent = ziGot[0];
      setTimeout(() => { zStick.classList.add('out'); }, 380);
      setTimeout(showZi, 1200);
    }
  };
  zTube.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); shakeZi(); clearInterval(ziHold); ziHold = setInterval(shakeZi, 330); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => zTube.addEventListener(ev, () => { clearInterval(ziHold); ziHold = 0; }));
  zTube.addEventListener('click', (e) => e.stopPropagation());
  zStick.addEventListener('click', (e) => { e.stopPropagation(); showZi(); });
  shakeHook = () => { if (coinMode) tossCoins(); else if (ziMode) shakeZi(); else shakeOnce(); };
  document.getElementById('gJiao').addEventListener('click', (e) => { e.stopPropagation(); gTopic = ''; openZi(); });
  document.getElementById('zAgain').addEventListener('click', (e) => { e.stopPropagation(); openZi(); });
  document.getElementById('jClose').addEventListener('click', (e) => { e.stopPropagation(); clearInterval(ziHold); closeGua(); });
  // ================= 铜钱起卦 (v0.3): three coins, six tosses, lines from the bottom up; 老阳 ○ / 老阴 × change =================
  // 背 (the plain side) counts 3, 字 (the side with characters) counts 2: three backs 9 老阳, three 字 6 老阴, one back 7 少阳, two backs 8 少阴
  const TRI_BITS = { 乾: [1, 1, 1], 兑: [1, 1, 0], 离: [1, 0, 1], 震: [1, 0, 0], 巽: [0, 1, 1], 坎: [0, 1, 0], 艮: [0, 0, 1], 坤: [0, 0, 0] };   // bottom line first
  const TRI_NAT = { 乾: '天', 兑: '泽', 离: '火', 震: '雷', 巽: '风', 坎: '水', 艮: '山', 坤: '地' };
  const guaByBits = (bits) => GUA.find((g) => g.bits.join('') === bits.join(''));
  // self-check: every one of the 8 × 8 trigram pairs gives exactly one 卦, whose bits, upper/lower trigrams and name all agree
  const guaSelfTest = () => {
    const errs = [], names = Object.keys(TRI_BITS); let n = 0;
    names.forEach((up) => names.forEach((lo) => {
      n++;
      const bits = TRI_BITS[lo].concat(TRI_BITS[up]), hits = GUA.filter((g) => g.bits.join('') === bits.join(''));
      if (hits.length !== 1) { errs.push(up + '/' + lo + ': ' + hits.length + ' matches'); return; }
      const g = hits[0];
      if (g.tri !== '上' + up + '下' + lo) errs.push(g.full + ': tri ' + g.tri);
      const want = up === lo ? up + '为' + TRI_NAT[up] : TRI_NAT[up] + TRI_NAT[lo];
      if (g.full.indexOf(want) !== 0) errs.push(g.full + ': name should start ' + want);
    }));
    return { combos: n, gua: GUA.length, errors: errs };
  };
  const coinSvg = (back) => '<svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="33" fill="' + (back ? '#9c7a3c' : '#b48a42') + '" stroke="#6b4e1e" stroke-width="3"/><circle cx="36" cy="36" r="27" fill="none" stroke="#7a5a26" stroke-width="1.5"/><rect x="28" y="28" width="16" height="16" fill="#3a2a14" stroke="#6b4e1e" stroke-width="2"/>'
    + (back ? '<path d="M50 20 Q56 26 52 32" stroke="#6b4e1e" stroke-width="2.4" fill="none"/><circle cx="20" cy="52" r="2.2" fill="#6b4e1e"/>'
      : '<g fill="#3a2410" font-size="13" font-family="serif" text-anchor="middle"><text x="36" y="22">太</text><text x="36" y="60">平</text><text x="55" y="41">通</text><text x="17" y="41">宝</text></g>')
    + '</svg>';
  const coins = [0, 1, 2].map((k) => document.getElementById('c' + k));
  const setCoin = (el, back) => { if (el.userData !== back) { el.userData = back; el.innerHTML = coinSvg(back); } };
  const YAO = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
  let coinMode = false, coinVals = [], coinBusy = false, coinBian = null;
  const coinLabels = () => {
    const sp = document.querySelectorAll('#gSteps span'), sep = document.querySelectorAll('#gSteps i');
    ['默念', '掷钱', '成卦', '读卦'].forEach((L, k) => { sp[k].textContent = L; sp[k].classList.remove('hide'); });
    sep.forEach((s2) => s2.classList.remove('hide'));
  };
  const renderLines = () => {
    const box = document.getElementById('cLines'); box.innerHTML = '';
    coinVals.forEach((v, k) => {
      const row = document.createElement('div'); row.className = 'cl';
      const no = document.createElement('span'); no.className = 'no'; no.textContent = YAO[k];
      const bar = document.createElement('span'); bar.className = 'bar';
      if (v === 7 || v === 9) { const i1 = document.createElement('i'); i1.style.width = '120px'; bar.appendChild(i1); }
      else { [0, 1].forEach(() => { const i1 = document.createElement('i'); i1.style.width = '52px'; bar.appendChild(i1); }); }
      const mk = document.createElement('span'); mk.className = 'mk'; mk.textContent = v === 9 ? '○' : v === 6 ? '×' : '';
      row.appendChild(no); row.appendChild(bar); row.appendChild(mk); if (k === coinVals.length - 1 && !coinVals.done) row.className = 'cl fresh'; box.appendChild(row);
    });
  };
  const ting = (at) => { if (!actx) return; try { const t0 = actx.currentTime + at, o = actx.createOscillator(), g2 = actx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(2300 + Math.random() * 900, t0); g2.gain.setValueAtTime(0.06, t0); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25); o.connect(g2); g2.connect(actx.destination); o.start(t0); o.stop(t0 + 0.27); } catch (e) { /* fine */ } };
  const openCoin = () => {
    if (!GUA.length) return;
    coinMode = true; ziMode = false; coinVals = []; coinBian = null; coinBusy = false;
    guaUI.classList.remove('ask', 'jiao'); guaUI.classList.add('coinmode'); coinLabels(); setStep(0); guaUI.classList.remove('ask');
    gTopic = ''; document.querySelectorAll('#cTopics button').forEach((b) => b.classList.remove('on')); document.getElementById('cTopics').classList.remove('locked');
    coins.forEach((el, k) => setCoin(el, k === 1));
    document.getElementById('cRes').textContent = ''; document.getElementById('cHint').textContent = '先选所问之事（可不选），再掷铜钱';
    document.getElementById('cToss').textContent = '掷铜钱（1/6）'; renderLines();
  };
  document.querySelectorAll('#cTopics button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); if (coinVals.length) return;   // the question is fixed once the first toss is made
    gTopic = gTopic === b.dataset.t ? '' : b.dataset.t;
    document.querySelectorAll('#cTopics button').forEach((x2) => x2.classList.toggle('on', x2.dataset.t === gTopic));
  }));
  const tossCoins = () => {
    if (coinBusy) return;
    if (coinVals.length >= 6) { showCoinGua(); return; }
    coinBusy = true; startAmbient(); setStep(1); document.getElementById('cTopics').classList.add('locked');
    const backs = coins.map(() => Math.random() < 0.5);
    coins.forEach((el, k) => {
      const turns = 3 + k, kf = [{ transform: 'translateY(0) rotateY(0deg)' }, { transform: 'translateY(-70px) rotateY(' + turns * 180 + 'deg)', offset: 0.45 }, { transform: 'translateY(0) rotateY(' + turns * 360 + 'deg)', offset: 0.85 }, { transform: 'translateY(-8px) rotateY(' + turns * 360 + 'deg)', offset: 0.92 }, { transform: 'translateY(0) rotateY(' + turns * 360 + 'deg)' }];
      if (el.animate) el.animate(kf, { duration: 900 + k * 80, easing: 'ease-out' });
      let f = 0; const spin = setInterval(() => setCoin(el, (f++ % 2) === 0), 70);
      setTimeout(() => { clearInterval(spin); setCoin(el, backs[k]); ting(0); }, 760 + k * 70);
    });
    setTimeout(() => {
      const nb = backs.filter((b) => b).length, v = nb === 3 ? 9 : nb === 0 ? 6 : nb === 1 ? 7 : 8;
      coinVals.push(v); renderLines();
      document.getElementById('cRes').textContent = (nb === 3 ? '三背 · 老阳 ○' : nb === 0 ? '三字 · 老阴 ×' : nb === 1 ? '一背两字 · 少阳' : '两背一字 · 少阴') + '　' + YAO[coinVals.length - 1];
      coinBusy = false;
      if (coinVals.length < 6) document.getElementById('cToss').textContent = '掷铜钱（' + (coinVals.length + 1) + '/6）';
      else {
        setStep(2); document.getElementById('cToss').textContent = '看卦';
        const ben = guaByBits(coinVals.map((v) => (v === 7 || v === 9 ? 1 : 0))), moving = coinVals.filter((v) => v === 6 || v === 9).length;
        document.getElementById('cHint').textContent = '六爻已成：' + (ben ? ben.full : '') + (moving ? '（' + moving + ' 个变爻）' : '（六爻皆静）');
      }
    }, 1150);
  };
  const showCoinGua = () => {
    const ben = coinVals.map((v) => (v === 7 || v === 9 ? 1 : 0)), bian = coinVals.map((v) => (v === 9 ? 0 : v === 6 ? 1 : (v === 7 ? 1 : 0)));
    drawn = guaByBits(ben); if (!drawn) return;
    coinBian = coinVals.some((v) => v === 6 || v === 9) ? guaByBits(bian) : null;
    showGuaCard();
  };
  document.getElementById('gCoin').addEventListener('click', (e) => { e.stopPropagation(); openCoin(); });
  document.getElementById('cToss').addEventListener('click', (e) => { e.stopPropagation(); tossCoins(); });
  coins.forEach((el) => el.addEventListener('click', (e) => { e.stopPropagation(); if (coinVals.length < 6) tossCoins(); }));   // the coins themselves can be tapped too
  document.getElementById('cClose').addEventListener('click', (e) => { e.stopPropagation(); closeGua(); });



  // 进门领道号: a name from the Dao De Jing and Zhuangzi, three re-draws a day, and a card to share
  const NAMES = [
    ['抱朴', '见素抱朴', '《道德经》第十九章'], ['见素', '见素抱朴', '《道德经》第十九章'], ['虚静', '致虚极，守静笃', '《道德经》第十六章'],
    ['归根', '归根曰静', '《道德经》第十六章'], ['观复', '万物并作，吾以观复', '《道德经》第十六章'], ['玄览', '涤除玄览', '《道德经》第十章'],
    ['抱一', '载营魄抱一', '《道德经》第十章'], ['若水', '上善若水', '《道德经》第八章'], ['知白', '知其白，守其黑', '《道德经》第二十八章'],
    ['希声', '大音希声', '《道德经》第四十一章'], ['若拙', '大巧若拙', '《道德经》第四十五章'], ['谷神', '谷神不死', '《道德经》第六章'],
    ['冲和', '冲气以为和', '《道德经》第四十二章'], ['守中', '多言数穷，不如守中', '《道德经》第五章'], ['知足', '知足者富', '《道德经》第三十三章'],
    ['希夷', '视之不见名曰夷，听之不闻名曰希', '《道德经》第十四章'], ['混成', '有物混成，先天地生', '《道德经》第二十五章'], ['无为', '为无为，则无不治', '《道德经》第三章'],
    ['坐忘', '离形去知，同于大通，此谓坐忘', '《庄子·大宗师》'], ['朝彻', '朝彻，而后能见独', '《庄子·大宗师》'], ['心斋', '虚者，心斋也', '《庄子·人间世》'],
    ['逍遥', '逍遥游', '《庄子》'], ['齐物', '齐物论', '《庄子》'], ['梦蝶', '昔者庄周梦为胡蝶', '《庄子·齐物论》'],
    ['天籁', '女闻地籁而未闻天籁夫', '《庄子·齐物论》'], ['濠梁', '庄子与惠子游于濠梁之上', '《庄子·秋水》'], ['无己', '至人无己', '《庄子·逍遥游》'],
    ['云水', '行云流水，云游四方', '道门称云游为云水'], ['清风', '清风徐来，水波不兴', '苏轼《前赤壁赋》'], ['明月', '惟江上之清风，与山间之明月', '苏轼《前赤壁赋》'],
  ];
  // storage: xhs.miniTool Storage (client 9.46+), localStorage only as a fallback; values cached in memory
  const MT = window.xhs && window.xhs.miniTool;
  const readBuild = (o) => Number(o && o.miniToolEnv && o.miniToolEnv.buildVersion) || 0;
  const getBuild = () => {
    const b = readBuild(window.xhs && window.xhs.launchOptions);
    if (b || !MT || typeof MT.getLaunchOptions !== 'function') return Promise.resolve(b);
    try { return MT.getLaunchOptions().then(readBuild, () => 0); } catch (e) { return Promise.resolve(0); }
  };
  const atLeast = (b, v) => Math.floor(b / 1000) >= v;
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem('daoguan.' + k)); } catch (e) { return null; } };
  const mem = {};
  let xhsStore = false;
  const store = {
    get: (k) => (k in mem ? mem[k] : lsGet(k)),
    set: (k, v) => {
      mem[k] = v;
      const data = JSON.stringify(v);
      if (xhsStore) { try { MT.setStorage({ key: 'daoguan.' + k, data }).catch(() => {}); } catch (e) { /* keep the memory copy */ } } else { try { localStorage.setItem('daoguan.' + k, data); } catch (e) { /* private mode: fine */ } }
    },
  };
  const storeReady = getBuild().then((b) => {
    xhsStore = atLeast(b, 9460) && !!MT && typeof MT.setStorage === 'function' && typeof MT.getStorage === 'function';
    if (!xhsStore) return;
    return Promise.all(['name', 'rerolls', 'xianghuo', 'gongde', 'gdDay', 'gdWeek', 'muted', 'wishTags', 'wellCoins', 'wellLine', 'xhSeen', 'joy', 'zhai', 'bag', 'umb', 'fu', 'ddj'].map((k) => MT.getStorage({ key: 'daoguan.' + k }).then((r) => {
      let v = null;
      try { v = r && r.data != null ? JSON.parse(r.data) : null; } catch (e) { v = null; }
      if (v == null) { v = lsGet(k); if (v != null) store.set(k, v); }   // one-time migration from an older client
      mem[k] = v;
    }, () => { mem[k] = lsGet(k); })));
  }).catch(() => {});
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  let myName = null;
  const nameUI = document.getElementById('nameUI'), nameChip = document.getElementById('nameChip');
  const rerollsLeft = () => { const r = store.get('rerolls'); return r && r.day === today() ? 3 - r.used : 3; };
  const showName = () => {
    const n = NAMES[myName];
    document.getElementById('nmBig').textContent = n[0];
    document.getElementById('nmSrc').textContent = '“' + n[1] + '”　' + n[2];
    const left = rerollsLeft();
    const btn = document.getElementById('nmAgain'); btn.textContent = left > 0 ? '换一个（今天还能换 ' + left + ' 次）' : '今天换完了，明天再来';
    btn.disabled = left <= 0;
    nameChip.textContent = n[0];
    drawTag(n[0]); tagShownAt = performance.now();
  };
  const pickName = () => { let k; do { k = Math.floor(Math.random() * NAMES.length); } while (k === myName); myName = k; store.set('name', k); };
  const openName = (first) => { document.getElementById('nmHead').textContent = first ? '进 门 领 道 号' : '我 的 道 号'; showName(); nameUI.classList.add('on'); if (first) ring(784, 2); };
  storeReady.then(() => { myName = store.get('name'); if (myName == null || !NAMES[myName]) { pickName(); setTimeout(() => openName(true), 1200); } else { showName(); setTimeout(() => { say('山脚下的石阶，往上就是山门。'); setTimeout(startIntro, 1400); }, 600); } });
  nameChip.addEventListener('click', (e) => { e.stopPropagation(); if (myName != null) openName(false); });
  document.getElementById('nmAgain').addEventListener('click', (e) => {
    e.stopPropagation();
    if (rerollsLeft() <= 0) return;
    const r = store.get('rerolls'); store.set('rerolls', { day: today(), used: r && r.day === today() ? r.used + 1 : 1 });
    pickName(); showName(); ring(659, 1.4);
  });
  document.getElementById('nmOk').addEventListener('click', (e) => { e.stopPropagation(); nameUI.classList.remove('on'); say('道号：' + NAMES[myName][0] + '。进山门吧。'); setTimeout(startIntro, 900); });
  // the share card: name, source, today's line from the Dao De Jing, the date
  document.getElementById('nmCard').addEventListener('click', (e) => {
    e.stopPropagation();
    fontReady.then(() => {
    const n = NAMES[myName], d = new Date(), line = DDJ[ddjToday()];
    const W = 720, Hh = 1080, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const x = c.getContext('2d');
    const INK = '#2b2a26', PINE = '#4f6b5e', GREY = '#77776f', PALE = '#cfd0c6';
    // rice paper: warm off-white with a faint fibre
    x.fillStyle = '#f3f1ea'; x.fillRect(0, 0, W, Hh);
    for (let n = 0; n < 2600; n++) { x.fillStyle = 'rgba(120,118,100,' + (0.03 + Math.random() * 0.05) + ')'; x.fillRect(Math.random() * W, Math.random() * Hh, 1 + Math.random() * 2, 1); }
    // distant hills in pale ink across the foot of the card
    [[0.10, '#e3e5dc', 860], [0.16, '#d6dad0', 900]].forEach((L) => {
      x.fillStyle = L[1]; x.beginPath(); x.moveTo(0, Hh);
      for (let px = 0; px <= W; px += 12) x.lineTo(px, L[2] + Math.sin(px * 0.011 + L[0] * 40) * 34 + Math.sin(px * 0.031 + L[0] * 9) * 14);
      x.lineTo(W, Hh); x.closePath(); x.fill();
    });
    x.strokeStyle = 'rgba(43,42,38,.55)'; x.lineWidth = 1.5; x.strokeRect(36, 36, W - 72, Hh - 72);
    // a small ink taiji
    const tx = W / 2, ty = 140, R = 30;
    x.fillStyle = '#f3f1ea'; x.beginPath(); x.arc(tx, ty, R, 0, 7); x.fill();
    x.fillStyle = INK; x.beginPath(); x.arc(tx, ty, R, -Math.PI / 2, Math.PI / 2); x.fill(); x.beginPath(); x.arc(tx, ty + R / 2, R / 2, 0, 7); x.fill();
    x.fillStyle = '#f3f1ea'; x.beginPath(); x.arc(tx, ty - R / 2, R / 2, 0, 7); x.fill(); x.beginPath(); x.arc(tx, ty + R / 2, R / 7, 0, 7); x.fill();
    x.fillStyle = INK; x.beginPath(); x.arc(tx, ty - R / 2, R / 7, 0, 7); x.fill();
    x.strokeStyle = INK; x.lineWidth = 1.5; x.beginPath(); x.arc(tx, ty, R, 0, 7); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = PINE; x.font = '26px ' + FONT; x.fillText('山 中 道 观 · 道 号', W / 2, 216);
    x.fillStyle = INK; x.font = '176px ' + FONT; x.fillText(n[0], W / 2, 384);
    x.fillStyle = GREY; x.font = '28px ' + FONT; x.fillText('“' + n[1] + '”', W / 2, 516); x.font = '22px ' + FONT; x.fillText(n[2], W / 2, 558);
    x.strokeStyle = PALE; x.lineWidth = 1; x.beginPath(); x.moveTo(150, 618); x.lineTo(W - 150, 618); x.stroke();
    x.fillStyle = PINE; x.font = '22px ' + FONT; x.fillText('今 日 一 句', W / 2, 664);
    const wrap = (text, y, size, color, maxW) => {
      x.font = size + 'px ' + FONT; x.fillStyle = color;
      let lineStr = '', yy = y;
      for (const ch of text) { if (x.measureText(lineStr + ch).width > maxW) { x.fillText(lineStr, W / 2, yy); lineStr = ch; yy += size * 1.5; } else lineStr += ch; }
      x.fillText(lineStr, W / 2, yy); return yy;
    };
    // (0.5.1: with all 81 chapters some lines are long; step the type down until the line and its note sit above the date)
    const rowsOf = (text, size, maxW) => { x.font = size + 'px ' + FONT; let n2 = 1, ls = ''; for (const ch of text) { if (x.measureText(ls + ch).width > maxW) { n2++; ls = ch; } else ls += ch; } return n2; };
    const fit = [[36, 24], [32, 22], [28, 21], [25, 20]].find((q) => 722 + (rowsOf(line[1], q[0], 560) - 1) * q[0] * 1.5 + 60 + (rowsOf(line[2], q[1], 540) - 1) * q[1] * 1.5 <= 940) || [25, 20];
    let y2 = wrap(line[1], 722, fit[0], INK, 560);
    wrap(line[2], y2 + 60, fit[1], GREY, 540);
    x.fillStyle = GREY; x.font = '20px ' + FONT; x.fillText('《道德经》' + line[0] + ' · ' + d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(), W / 2, Hh - 84);
    // a pine-green seal in the corner
    x.save(); x.translate(W - 112, Hh - 150); x.rotate(-0.04);
    x.fillStyle = 'rgba(79,107,94,.88)'; x.fillRect(0, 0, 56, 56);
    x.fillStyle = '#f3f1ea'; x.font = '22px ' + FONT; x.fillText('山', 28, 16); x.fillText('中', 28, 41);
    x.restore();
    document.getElementById('shareImg').src = c.toDataURL('image/png');
    shSave.disabled = false; shSave.textContent = '保存到相册';
    document.getElementById('shareUI').classList.add('ddj');   // (shows 读这一章: today's line opens in the reading card)
    document.getElementById('shareUI').classList.add('on');
    });
  });
  { const shRead = document.getElementById('shRead'); if (shRead) shRead.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('shareUI').classList.remove('on');
    if (document.getElementById('nmHead').textContent.indexOf('我') === 0) nameUI.classList.remove('on');   // (on the first visit the 道号 card stays underneath: 进山门 is still to be tapped)
    showChapter(ddjToday());
  }); }
  const showWishCard = (word, line) => fontReady.then(() => {
    const d = new Date(), W = 720, Hh = 1080, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const x = c.getContext('2d');
    const INK = '#2b2a26', PINE = '#4f6b5e', GREY = '#77776f', PALE = '#cfd0c6';
    x.fillStyle = '#f3f1ea'; x.fillRect(0, 0, W, Hh);
    for (let n = 0; n < 2600; n++) { x.fillStyle = 'rgba(120,118,100,' + (0.03 + Math.random() * 0.05) + ')'; x.fillRect(Math.random() * W, Math.random() * Hh, 1 + Math.random() * 2, 1); }
    [[0.10, '#e3e5dc', 860], [0.16, '#d6dad0', 900]].forEach((L) => {
      x.fillStyle = L[1]; x.beginPath(); x.moveTo(0, Hh);
      for (let px = 0; px <= W; px += 12) x.lineTo(px, L[2] + Math.sin(px * 0.011 + L[0] * 40) * 34 + Math.sin(px * 0.031 + L[0] * 9) * 14);
      x.lineTo(W, Hh); x.closePath(); x.fill();
    });
    x.strokeStyle = 'rgba(43,42,38,.55)'; x.lineWidth = 1.5; x.strokeRect(36, 36, W - 72, Hh - 72);
    // a well curb seen from above, with rings on the water
    const cx = W / 2, cy = 150;
    x.strokeStyle = INK; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, 36, 0, 7); x.stroke();
    x.strokeStyle = PINE; x.lineWidth = 1.2; [10, 18, 26].forEach((r) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); });
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = PINE; x.font = '26px ' + FONT; x.fillText('山 中 道 观 · 今 日 许 愿', W / 2, 232);
    const big = word || '许愿', size = big.length <= 2 ? 168 : big.length === 3 ? 140 : 118;
    x.fillStyle = INK; x.font = size + 'px ' + FONT; x.fillText(big, W / 2, 390);
    x.strokeStyle = PALE; x.lineWidth = 1; x.beginPath(); x.moveTo(150, 520); x.lineTo(W - 150, 520); x.stroke();
    x.fillStyle = GREY; x.font = '22px ' + FONT; x.fillText('一颗石子落进井里，咕咚', W / 2, 566);
    let lineStr = '', yy = 650; x.font = '34px ' + FONT; x.fillStyle = INK;
    for (const ch of line) { if (x.measureText(lineStr + ch).width > 560) { x.fillText(lineStr, W / 2, yy); lineStr = ch; yy += 52; } else lineStr += ch; }
    x.fillText(lineStr, W / 2, yy);
    x.fillStyle = GREY; x.font = '20px ' + FONT; x.fillText(NAMES[myName] ? NAMES[myName][0] + ' · ' + d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate() : '', W / 2, Hh - 84);
    x.save(); x.translate(W - 112, Hh - 150); x.rotate(-0.04);
    x.fillStyle = 'rgba(79,107,94,.88)'; x.fillRect(0, 0, 56, 56);
    x.fillStyle = '#f3f1ea'; x.font = '22px ' + FONT; x.fillText('山', 28, 16); x.fillText('中', 28, 41);
    x.restore();
    document.getElementById('shareUI').classList.remove('ddj');
    document.getElementById('shareImg').src = c.toDataURL('image/png');
    shSave.disabled = false; shSave.textContent = '保存到相册';
    document.getElementById('shareUI').classList.add('on');
  });
  // the 签卡 for a drawn 卦: lines, name, the original 卦辞 and 大象, our 白话, and the quiet line about what was asked
  const showGuaShareCard = (g, ask) => fontReady.then(() => {
    const d = new Date(), W = 720, Hh = 1180, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const x = c.getContext('2d');
    const INK = '#2b2a26', PINE = '#4f6b5e', GREY = '#77776f', PALE = '#cfd0c6';
    x.fillStyle = '#f3f1ea'; x.fillRect(0, 0, W, Hh);
    for (let n = 0; n < 2800; n++) { x.fillStyle = 'rgba(120,118,100,' + (0.03 + Math.random() * 0.05) + ')'; x.fillRect(Math.random() * W, Math.random() * Hh, 1 + Math.random() * 2, 1); }
    [[0.10, '#e3e5dc', Hh - 220], [0.16, '#d6dad0', Hh - 180]].forEach((L) => {
      x.fillStyle = L[1]; x.beginPath(); x.moveTo(0, Hh);
      for (let px = 0; px <= W; px += 12) x.lineTo(px, L[2] + Math.sin(px * 0.011 + L[0] * 40) * 34 + Math.sin(px * 0.031 + L[0] * 9) * 14);
      x.lineTo(W, Hh); x.closePath(); x.fill();
    });
    x.strokeStyle = 'rgba(43,42,38,.55)'; x.lineWidth = 1.5; x.strokeRect(36, 36, W - 72, Hh - 72);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = PINE; x.font = '26px ' + FONT; x.fillText('山 中 道 观 · 周 易 一 卦', W / 2, 96);
    // the six lines, bottom line first in the data
    x.fillStyle = INK;
    for (let k = 5; k >= 0; k--) { const y = 140 + (5 - k) * 24; if (g.bits[k]) x.fillRect(W / 2 - 70, y, 140, 13); else { x.fillRect(W / 2 - 70, y, 60, 13); x.fillRect(W / 2 + 10, y, 60, 13); } }
    x.font = '84px ' + FONT; x.fillText(g.full, W / 2, 352);
    x.fillStyle = PINE; x.font = '24px ' + FONT; x.fillText(g.tri + ' · 第' + g.n + '卦', W / 2, 420);
    if (coinMode && coinBian && g === drawn) { x.fillStyle = '#a8261c'; x.font = '22px ' + FONT; x.fillText('铜钱起卦 · 变卦 ' + coinBian.full, W / 2, 452); }
    const wrap = (text, y, size, color, maxW, lh) => {
      x.font = size + 'px ' + FONT; x.fillStyle = color;
      let lineStr = '', yy = y;
      for (const ch of text) { if (x.measureText(lineStr + ch).width > maxW) { x.fillText(lineStr, W / 2, yy); lineStr = ch; yy += size * (lh || 1.5); } else lineStr += ch; }
      x.fillText(lineStr, W / 2, yy); return yy;
    };
    let y = wrap(g.judgment, 486, 34, INK, 560);
    y = wrap('象曰：' + g.image, y + 62, 28, '#4e4e48', 560);
    x.strokeStyle = PALE; x.lineWidth = 1; x.beginPath(); x.moveTo(150, y + 44); x.lineTo(W - 150, y + 44); x.stroke();
    y = wrap(g.plain, y + 92, 24, GREY, 540, 1.6);
    const ti = topicInfo();
    if (ti) { x.fillStyle = PINE; x.font = '20px ' + FONT; x.fillText(ti.label, W / 2, y + 58); wrap(ti.text, y + 96, 23, PINE, 540, 1.6); }
    x.fillStyle = GREY; x.font = '20px ' + FONT;
    x.fillText((topicInfo() ? '《周易》原文 · 白话与解读为大意 · ' : '《周易》原文 · 白话为大意 · ') + (NAMES[myName] ? NAMES[myName][0] + ' · ' : '') + d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(), W / 2, Hh - 84);
    x.save(); x.translate(W - 112, Hh - 150); x.rotate(-0.04);
    x.fillStyle = 'rgba(79,107,94,.88)'; x.fillRect(0, 0, 56, 56);
    x.fillStyle = '#f3f1ea'; x.font = '22px ' + FONT; x.fillText('山', 28, 16); x.fillText('中', 28, 41);
    x.restore();
    document.getElementById('shareImg').src = c.toDataURL('image/png');
    shSave.disabled = false; shSave.textContent = '保存到相册';
    document.getElementById('shareUI').classList.add('on');
  });
  const shSave = document.getElementById('shSave');
  shSave.addEventListener('click', (e) => {
    e.stopPropagation();
    if (shSave.disabled) return;
    getBuild().then((b) => {
      if (!MT || typeof MT.saveImageToPhotosAlbum !== 'function' || !atLeast(b, 9420)) { say('请在新版小红书 App 里打开再保存'); return; }
      const data = document.getElementById('shareImg').src;
      shSave.disabled = true; shSave.textContent = '保存中…';
      const toFile = typeof MT.writeTempFile === 'function' ? MT.writeTempFile({ data }).then((r) => r.filePath, () => data) : Promise.resolve(data);
      return toFile.then((filePath) => MT.saveImageToPhotosAlbum({ filePath }))
        .then(() => { shSave.textContent = '已保存到相册'; }, () => { shSave.disabled = false; shSave.textContent = '没存上，再点一次'; });
    });
  });
  document.getElementById('shareUI').addEventListener('click', (e) => { if (e.target.id !== 'shareImg') document.getElementById('shareUI').classList.remove('on'); });

  // the Dao De Jing on bamboo slips, read chapter by chapter
  // 0.5.1: all 81 chapters (ddj81.js; text copied from the 王弼 edition, see source-check-wangbi-ddj.txt). [chapter, line, plain words]
  const DDJ = [
  ['第一章', '道可道，非常道；名可名，非常名。', '能说出来的道，就不是那个恒常的道。'],
  ['第二章', '天下皆知美之为美，斯恶已。', '大家都认定什么是美，丑也就跟着出现了。'],
  ['第三章', '不见可欲，使民心不乱。', '不老是把诱人的东西摆在眼前，心就不乱。'],
  ['第四章', '挫其锐，解其纷，和其光，同其尘。', '磨掉锋芒，解开纠结，收着光，和尘土待在一起。'],
  ['第五章', '多言数穷，不如守中。', '话说得越多越容易走到头，不如守住中间。'],
  ['第六章', '谷神不死，是谓玄牝。', '山谷空着，所以永远在；空，是生出万物的地方。'],
  ['第七章', '天长地久。天地所以能长且久者，以其不自生，故能长生。', '天地长久，是因为它们不只为自己活着。'],
  ['第八章', '上善若水。水善利万物而不争。', '最好的样子像水，滋养万物，却不去争。'],
  ['第九章', '功遂身退，天之道。', '事情做成了，就退一步，这是天道。'],
  ['第十章', '生而不有，为而不恃，长而不宰，是谓玄德。', '生养了不占有，做成了不居功，带着走不控制。'],
  ['第十一章', '三十辐共一毂，当其无，有车之用。', '车轮中间空着，车才能用。空，也是有用的。'],
  ['第十二章', '五色令人目盲，五音令人耳聋。', '颜色太多看花了眼，声音太多听不清了。'],
  ['第十三章', '宠辱若惊，贵大患若身。', '被宠和被辱都让人心惊，因为太把自己当回事。'],
  ['第十四章', '视之不见名曰夷，听之不闻名曰希。', '看不见的叫“夷”，听不到的叫“希”，道就是这样。'],
  ['第十五章', '孰能浊以静之徐清？', '谁能让浑水静下来，慢慢变清？'],
  ['第十六章', '致虚极，守静笃。', '把心放空到底，安安静静地守着。'],
  ['第十七章', '功成事遂，百姓皆谓：我自然。', '事情做成了，大家都说：是我们自己这样的。'],
  ['第十八章', '大道废，有仁义；智慧出，有大伪。', '大道没了才要讲仁义，机巧多了才有大的虚假。'],
  ['第十九章', '见素抱朴，少私寡欲。', '保持本色，守住朴实，少一点私心和欲望。'],
  ['第二十章', '众人皆有余，而我独若遗。', '别人好像什么都多，只有我像丢了点什么。'],
  ['第二十一章', '道之为物，惟恍惟惚。', '道这个东西，恍恍惚惚，抓不住。'],
  ['第二十二章', '曲则全，枉则直。', '肯弯一弯的，反而能保全。'],
  ['第二十三章', '飘风不终朝，骤雨不终日。', '狂风刮不了一早上，暴雨下不了一整天。'],
  ['第二十四章', '企者不立，跨者不行。', '踮着脚站不稳，跨大步走不远。'],
  ['第二十五章', '人法地，地法天，天法道，道法自然。', '人学地，地学天，天学道，道学的是自然。'],
  ['第二十六章', '重为轻根，静为躁君。', '稳重是轻浮的根，安静能管住急躁。'],
  ['第二十七章', '善行无辙迹，善言无瑕讁。', '真会走路的不留车辙，真会说话的挑不出毛病。'],
  ['第二十八章', '知其雄，守其雌，为天下谿。', '知道怎么刚强，却守着柔和，像山谷里的溪。'],
  ['第二十九章', '是以圣人去甚，去奢，去泰。', '所以明白的人，不过分，不奢侈，不骄纵。'],
  ['第三十章', '物壮则老，是谓不道，不道早已。', '太逞强就老得快，不合道的走不长。'],
  ['第三十一章', '胜而不美，而美之者，是乐杀人。', '打赢了也不值得赞美，赞美的人是在乐于伤人。'],
  ['第三十二章', '知止所以不殆。', '知道停在哪里，就不会有危险。'],
  ['第三十三章', '知人者智，自知者明。', '了解别人是聪明，了解自己才是明白。'],
  ['第三十四章', '以其终不自为大，故能成其大。', '从不把自己当大，所以才真的大。'],
  ['第三十五章', '道之出口，淡乎其无味。', '道说出口，平平淡淡，没什么味道。'],
  ['第三十六章', '柔弱胜刚强。', '柔软的，能胜过刚硬的。'],
  ['第三十七章', '道常无为而无不为。', '道从不刻意去做，却什么都成了。'],
  ['第三十八章', '处其实，不居其华。', '待在实在的地方，不待在花哨的表面。'],
  ['第三十九章', '贵以贱为本，高以下为基。', '贵以贱为根本，高以低为地基。'],
  ['第四十章', '反者道之动，弱者道之用。', '往回走是道在动，柔弱是道在起作用。'],
  ['第四十一章', '大器晚成，大音希声，大象无形。', '大器慢慢成，大音听不见，大象没有形状。'],
  ['第四十二章', '道生一，一生二，二生三，三生万物。', '道生出一，一生出二，二生出三，三生出万物。'],
  ['第四十三章', '天下之至柔，驰骋天下之至坚。', '天下最柔的东西，能穿过天下最硬的东西。'],
  ['第四十四章', '知足不辱，知止不殆，可以长久。', '知道够了、知道停下，才走得长久。'],
  ['第四十五章', '清静为天下正。', '清清静静，才是天下的正道。'],
  ['第四十六章', '知足之足，常足矣。', '懂得知足的那种满足，才是一直够的。'],
  ['第四十七章', '不出户，知天下。', '不出门，也能知道天下的事。'],
  ['第四十八章', '为学日益，为道日损。', '求学是一天天加，求道是一天天减。'],
  ['第四十九章', '圣人无常心，以百姓心为心。', '明白的人没有固定的心思，把大家的心当作自己的心。'],
  ['第五十章', '出生入死。', '从出生走到死，人人都在这条路上。'],
  ['第五十一章', '道生之，德畜之。', '道生出万物，德养育万物。'],
  ['第五十二章', '见小曰明，守柔曰强。', '能看见细小的是明白，守得住柔软的是坚强。'],
  ['第五十三章', '大道甚夷，而民好径。', '大路很平坦，人们却偏爱抄小道。'],
  ['第五十四章', '修之于身，其德乃真。', '先在自己身上修，德才是真的。'],
  ['第五十五章', '含德之厚，比于赤子。', '德行深厚的人，像刚出生的婴儿。'],
  ['第五十六章', '知者不言，言者不知。', '真懂的不多说，多说的未必懂。'],
  ['第五十七章', '我无为而民自化，我好静而民自正。', '我不折腾，大家自己就变好；我好静，大家自己就端正。'],
  ['第五十八章', '祸兮福之所倚，福兮祸之所伏。', '坏事里靠着好事，好事里藏着坏事。'],
  ['第五十九章', '是谓深根固柢，长生久视之道。', '根扎得深、扎得稳，才是活得长、看得久的道理。'],
  ['第六十章', '治大国，若烹小鲜。', '管一个大国，像煎小鱼，别老翻。'],
  ['第六十一章', '大者宜为下。', '越大的，越该放低自己。'],
  ['第六十二章', '道者万物之奥。', '道是万物最深处藏着的东西。'],
  ['第六十三章', '天下难事，必作于易；天下大事，必作于细。', '难事从容易处做起，大事从细小处做起。'],
  ['第六十四章', '合抱之木，生于毫末；九层之台，起于累土；千里之行，始于足下。', '再大的树也从一点嫩芽长起，再远的路也从脚下开始。'],
  ['第六十五章', '玄德深矣，远矣。', '深藏的德，又深又远。'],
  ['第六十六章', '江海所以能为百谷王者，以其善下之。', '江海能让百川流进来，是因为它甘愿在最低处。'],
  ['第六十七章', '我有三宝，持而保之。一曰慈，二曰俭，三曰不敢为天下先。', '我有三件宝贝：慈爱，节俭，不抢在前面。'],
  ['第六十八章', '善战者不怒。', '真正会打仗的人，不轻易发怒。'],
  ['第六十九章', '祸莫大于轻敌。', '最大的祸，是看轻了对手。'],
  ['第七十章', '吾言甚易知，甚易行。', '我说的话很好懂，也很好做。'],
  ['第七十一章', '知不知上，不知知病。', '知道自己有不知道的，最好；不知道却以为知道，是毛病。'],
  ['第七十二章', '自知不自见，自爱不自贵。', '了解自己但不炫耀，爱惜自己但不自抬身价。'],
  ['第七十三章', '天网恢恢，疏而不失。', '天的网又宽又大，看着稀疏，却什么都漏不掉。'],
  ['第七十四章', '民不畏死，奈何以死惧之？', '人都不怕死了，还拿死去吓唬他做什么？'],
  ['第七十五章', '民之饥，以其上食税之多，是以饥。', '百姓挨饿，是因为上面收的税太多。'],
  ['第七十六章', '人之生也柔弱，其死也坚强。', '活着的东西是柔软的。'],
  ['第七十七章', '天之道，损有余而补不足。', '天的道理，是拿多的去补少的。'],
  ['第七十八章', '天下莫柔弱于水，而攻坚强者，莫之能胜。', '天下没有比水更柔的，可攻坚克硬，什么都比不过它。'],
  ['第七十九章', '天道无亲，常与善人。', '天道不偏谁，常常站在好人这边。'],
  ['第八十章', '甘其食，美其服，安其居，乐其俗。', '吃得香，穿得好，住得安，过得乐。'],
  ['第八十一章', '信言不美，美言不信。', '真话不一定好听，好听的话不一定真。'],
];
  // today's line (the share card), by the calendar date
  const ddjToday = () => { const d = new Date(); return (d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) % DDJ.length; };
  // which chapters you've read, and where you stopped: one store key, { r: [chapter indexes], at: the last one shown }
  const ddjGot = () => { const v = store.get('ddj'), r = v && Array.isArray(v.r) ? v.r : []; return r.filter((q, k) => Number.isInteger(q) && q >= 0 && q < DDJ.length && r.indexOf(q) === k); };
  let ddjAt = -1;
  const ddjToc = document.getElementById('ddjToc'), dtGrid = document.getElementById('dtGrid'), dtSub = document.getElementById('dtSub');
  // one chapter on the card. Showing it is reading it: it gets its red seal in the 目录.
  const showChapter = (i) => {
    i = ((i % DDJ.length) + DDJ.length) % DDJ.length; ddjAt = i;
    const c = DDJ[i], L = card.querySelector('.line');
    card.querySelector('.tag').textContent = '读 经';
    L.textContent = c[1]; L.style.fontSize = c[1].length > 45 ? '17px' : c[1].length > 24 ? '20px' : '';   // (the long chapters still fit a small phone)
    card.querySelector('.note').textContent = c[2];
    card.querySelector('.src').textContent = '《道德经》' + c[0] + ' · ' + (i + 1) + ' / ' + DDJ.length + (earn(5, 'read', 30000) ? ' · 香火 +5' : '');
    const r = ddjGot(); if (r.indexOf(i) < 0) r.push(i);
    store.set('ddj', { r, at: i });
    card.classList.add('read');
    card.classList.add('on');
  };
  // dir: +1 next chapter (default), -1 previous. The card gets .read so the × and ‹ › buttons show (0.4.2, players got stuck on the page)
  // The first one of a visit carries on from where you stopped last time.
  const readSlips = (dir) => {
    if (ddjAt < 0) { const v = store.get('ddj'); if (v && Number.isInteger(v.at) && v.at >= 0 && v.at < DDJ.length) ddjAt = v.at; }
    showChapter(ddjAt + (dir === -1 ? DDJ.length - 1 : 1));
  };
  // 目录: 81 small cells, a red seal on the ones you've read; tap one to read it
  const tocOpen = () => {
    if (!ddjToc) return;
    const r = ddjGot();
    if (!dtGrid.firstChild) { let h = ''; for (let k = 0; k < DDJ.length; k++) h += '<button data-i="' + k + '">' + (k + 1) + '</button>'; dtGrid.innerHTML = h; }
    for (let k = 0; k < DDJ.length; k++) { const b = dtGrid.children[k]; b.classList.toggle('rd', r.indexOf(k) >= 0); b.classList.toggle('cur', k === ddjAt && card.classList.contains('on')); }
    dtSub.innerHTML = '已读 <b>' + r.length + '</b> / ' + DDJ.length;
    ddjToc.classList.add('on');
  };
  const tocClose = () => { if (ddjToc) ddjToc.classList.remove('on'); };
  if (ddjToc) ddjToc.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && b.dataset.i != null) { tocClose(); showChapter(+b.dataset.i); return; }
    if (b || !(e.target.closest && e.target.closest('.dtBox'))) tocClose();   // the ×, or anywhere off the paper
  });

  world.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) { o.castShadow = true; o.receiveShadow = true; } });
  terrain.castShadow = false;

  // stars for the night
  const starPos = new Float32Array(420 * 3);
  for (let n = 0; n < 420; n++) { const a = rnd() * Math.PI * 2, e = 0.12 + rnd() * 1.3, r = 78; starPos[n * 3] = Math.cos(a) * Math.cos(e) * r; starPos[n * 3 + 1] = Math.sin(e) * r; starPos[n * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6 * renderer.getPixelRatio(), transparent: true, opacity: 0, sizeAttenuation: false, fog: false, depthWrite: false }));
  stars.renderOrder = -1;
  scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 18), new THREE.MeshBasicMaterial({ color: 0xf3ecd8, transparent: true, opacity: 0, fog: false }));
  moon.position.set(-38, 42, -30);
  scene.add(moon);
  const moonGlow = sprite(0xf3ecd8, 16, 0, true); moonGlow.material.fog = false;
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  // ---------------- times of day ----------------
  const TIMES = {
    dawn: { sky: 0xe9c9b4, fog: 0xa08a74, hemi: 0.5, light: 0.8, lightColor: 0xffc79a, mist: 0xffe2d0, night: 0, word: '卯时，山门刚开，林子里还有雾。' },
    day: { sky: 0xb4cde0, fog: 0x8a8a6c, hemi: 0.4, light: 1.5, lightColor: 0xffdcae, mist: 0xffffff, night: 0, word: '午时，松影正短。' },
    dusk: { sky: 0xd9a27a, fog: 0x8c6c58, hemi: 0.45, light: 0.75, lightColor: 0xff9e60, mist: 0xf3c7a8, night: 0.15, word: '酉时，晚霞落到松林后面。' },
    night: { sky: 0x1d2433, fog: 0x2a3142, hemi: 0.3, light: 0.24, lightColor: 0xaec2e6, mist: 0x6d7790, night: 1, word: '子时，灯亮着，山很静。' },
  };
  const ORDER = ['dawn', 'day', 'dusk', 'night'];
  let time = 'day', timeAt = 0, t = 0, timeAtMs = performance.now();
  const TIME_STEP_MS = 4 * 60 * 1000; // time of day moves on every four minutes
  let rain = 0, rainTarget = 0;
  const rainBtn = document.getElementById('wx');
  const setRain = (on, quiet) => { rainTarget = on ? 1 : 0; if (rainBtn) rainBtn.textContent = on ? '☀️' : '🌧'; if (!quiet) say(on ? '下雨了，山里的雨是斜着下的。' : '雨停了，石板还湿着。'); };
  if (rainBtn) rainBtn.addEventListener('click', (e) => { e.stopPropagation(); startAmbient(); setRain(rainTarget < 0.5); });
  const RAIN_N = 1500, rainPos = new Float32Array(RAIN_N * 6), rainV = [];
  for (let n = 0; n < RAIN_N; n++) rainV.push({ x: (Math.random() - 0.5) * 13, y: Math.random() * 9 - 1, z: (Math.random() - 0.5) * 13, s: 0.16 + Math.random() * 0.08 });
  // the rain falls in a 13 x 13 patch that follows you (and is stretched over the whole mountain in the overview)
  const rainAt = { x: 0, z: 0, k: 1 };
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xf4f8fc, transparent: true, opacity: 0 });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  world.add(rainLines);
  // [centre x, centre z, half-width x, half-width z, eave height]
  const ROOFS = [[ZT[0], ZT[1] + 0.08, 1.8, 1.1, ZT_H + 1.2], [HX, HZ - 0.05 * HS, 2.6 * HS, 1.8 * HS, COURT + (HTOP + HPH + 0.1) * HS], [BELL[0], BELL[1], 0.85, 0.85, H(BELL[0], BELL[1]) + 1.6], [PAV[0], PAV[1], 0.95, 0.95, H(PAV[0], PAV[1]) + 1.15], [GATE[0], GATE[1], 0.5, 0.5, H(GATE[0], GATE[1]) + 1.7]];
  const pondDrops = [];
  for (let n = 0; n < 8; n++) {
    const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    rg.rotation.x = -Math.PI / 2;
    rg.userData.life = Math.random();
    pond.add(rg);
    pondDrops.push(rg);
  }
  const rainGrey = new THREE.Color(0x8d959e);
  // open at the hour it really is where you are: an evening visit starts in the evening
  { const hr = new Date().getHours(); time = hr >= 5 && hr < 8 ? 'dawn' : hr >= 8 && hr < 17 ? 'day' : hr >= 17 && hr < 19 ? 'dusk' : 'night'; }
  const cur = { sky: new THREE.Color(TIMES[time].sky), fog: new THREE.Color(TIMES[time].fog), lightColor: new THREE.Color(TIMES[time].lightColor), mist: new THREE.Color(TIMES[time].mist), hemi: TIMES[time].hemi, light: TIMES[time].light, night: TIMES[time].night };
  const tmp = new THREE.Color();

  // ---------------- sound: a bell made of sine partials, no files ----------------
  let actx = null;
  const ring = (base, len) => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const now = actx.currentTime;
      const out = actx.createGain();
      out.gain.value = 0.22;
      out.connect(actx.destination);
      [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12], [0.5, 0.35]].forEach((p) => {
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = base * p[0];
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(p[1], now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + len / Math.sqrt(p[0]));
        o.connect(g); g.connect(out);
        o.start(now); o.stop(now + len);
      });
    } catch (e) { /* no audio, fine */ }
  };

  // ---------------- ambient sound (崽 11-10: real field recordings instead of synthesized noise) ----------------
  // Five looping beds, all CC0 recordings from freesound.org (sources in taoist-tex/AUDIO_LICENSE.txt): a breeze in the pines,
  // a small mountain stream, birds by day, crickets by night, gentle rain. Each loop lives on two <audio> elements that hand over
  // to each other with a slow crossfade, so the seam is never heard; the mix follows the hour, the rain and how near you are to
  // the water. If a phone can't play the files (or plays them silently), the old synthesized ambience takes over by itself.
  // 崽 11-11: the first version streamed the loops through <audio> elements and stuttered on a phone outdoors; and the
  // mini-tool package allows no audio file types anyway. Now the five loops (baked seamless offline, with half a second of
  // wrap-around on both ends) ride in one package script as base64 MP3, are decoded once into AudioBuffers, and loop
  // gaplessly on AudioBufferSourceNodes: nothing streams, no timers, no handovers.
  const MASTER = 0.9, BEDS = ['wind', 'water', 'night', 'rain'];   // (birds are single calls now, not a bed: 崽 11-11)
  const amb = { on: false, muted: false, files: null, synthOn: false, loading: false, birdBuf: null, birdCalls: null, nextBird: 4 };
  const soundBtn = document.getElementById('snd');
  const b64ToBuf = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
  const decode = (ab) => new Promise((res, rej) => { try { const p = actx.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); } catch (e) { rej(e); } });
  const loadBeds = () => {
    if (amb.loading || amb.files) return;
    amb.loading = true;
    const go = () => {
      const D = window.__DAOGUAN_AMB;
      if (!D) { amb.loading = false; startSynth(); return; }
      amb.files = {};
      // one at a time, so a small phone never holds five half-decoded copies at once
      let chain = Promise.resolve();
      BEDS.forEach((k) => {
        const f = { ok: false, bed: actx.createGain(), src: null }; f.bed.gain.value = 0; f.bed.connect(amb.master); amb.files[k] = f;
        chain = chain.then(() => decode(b64ToBuf(D[k].b64))).then((buf) => {
          // MP3 doesn't keep the waveform exactly, so blend the last 80 ms before loopEnd into what precedes loopStart:
          // the jump back then lands on the very next sample, with no click
          for (let c = 0; c < buf.numberOfChannels; c++) {
            const ch = buf.getChannelData(c), sr = buf.sampleRate, s0 = Math.round(D[k].pad * sr), e0 = Math.min(ch.length, Math.round((D[k].pad + D[k].loop) * sr)), F = Math.min(Math.round(0.08 * sr), s0);
            for (let i = 0; i < F; i++) { const q = (i + 1) / F; ch[e0 - F + i] = ch[e0 - F + i] * Math.cos(q * Math.PI / 2) + ch[s0 - F + i] * Math.sin(q * Math.PI / 2); }
          }
          const s2 = actx.createBufferSource(); s2.buffer = buf; s2.loop = true;
          s2.loopStart = D[k].pad; s2.loopEnd = Math.min(buf.duration, D[k].pad + D[k].loop);
          s2.connect(f.bed); s2.start(0, D[k].pad + Math.random() * D[k].loop * 0.9);
          f.src = s2; f.ok = true;
        }, () => { f.ok = false; });
      });
      // the birds: a handful of separate calls in one buffer, played one (or two) at a time now and then
      chain = chain.then(() => decode(b64ToBuf(D.birds.b64))).then((buf) => { amb.birdBuf = buf; amb.birdCalls = D.birds.calls; }, () => { amb.birdBuf = null; });
      chain.then(() => { amb.loading = false; window.__DAOGUAN_AMB = null; if (BEDS.some((k) => !amb.files[k].ok)) startSynth(); });
    };
    if (window.__DAOGUAN_AMB) { go(); return; }
    const sc = document.createElement('script'); sc.src = 'taoist-tex/amb-data.js';
    sc.onload = go; sc.onerror = () => { amb.loading = false; startSynth(); };
    document.head.appendChild(sc);
  };
  const bedsDo = (fn) => { if (amb.files) BEDS.forEach((k) => { if (amb.files[k]) fn(amb.files[k]); }); };
  // the old synthesized ambience: the fallback when the recordings can't play
  const startSynth = () => {
    if (amb.synthOn) return;
    amb.synthOn = true;
    // 7 s of soft (pink-ish) noise; a 3 s loop of bright noise was the steady 沙沙 hiss you could hear repeating
    const sr = actx.sampleRate, buf = actx.createBuffer(1, sr * 7, sr), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      last = (last + 0.02 * w) / 1.02;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11 + last * 2.5;
    }
    const fade = Math.floor(sr * 0.25);   // blend the loop seam so it never clicks
    for (let i = 0; i < fade; i++) { const q = i / fade; d[d.length - fade + i] = d[d.length - fade + i] * (1 - q) + d[i] * q; }
    const noise = () => { const n = actx.createBufferSource(); n.buffer = buf; n.loop = true; n.start(0, Math.random() * 6); return n; };
    amb.synth = actx.createGain(); amb.synth.gain.value = 0.55; amb.synth.connect(amb.master);
    amb.windF = actx.createBiquadFilter(); amb.windF.type = 'bandpass'; amb.windF.frequency.value = 380; amb.windF.Q.value = 0.7;
    amb.wind = actx.createGain(); amb.wind.gain.value = 0.025;
    amb.windLP = actx.createBiquadFilter(); amb.windLP.type = 'lowpass'; amb.windLP.frequency.value = 800;
    noise().connect(amb.windF); amb.windF.connect(amb.windLP); amb.windLP.connect(amb.wind); amb.wind.connect(amb.synth);
    amb.brook = actx.createGain(); amb.brook.gain.value = 0.012;
    amb.brookLP = actx.createBiquadFilter(); amb.brookLP.type = 'lowpass'; amb.brookLP.frequency.value = 1400;
    amb.brookF = [0, 1, 2].map(() => { const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 2.2; noise().connect(f); f.connect(amb.brookLP); return f; });
    amb.brookLP.connect(amb.brook); amb.brook.connect(amb.synth);
    amb.rainHP = actx.createBiquadFilter(); amb.rainHP.type = 'highpass'; amb.rainHP.frequency.value = 900;
    amb.rainLP = actx.createBiquadFilter(); amb.rainLP.type = 'lowpass'; amb.rainLP.frequency.value = 4200;
    amb.rain = actx.createGain(); amb.rain.gain.value = 0;
    noise().connect(amb.rainHP); amb.rainHP.connect(amb.rainLP); amb.rainLP.connect(amb.rain); amb.rain.connect(amb.synth);
  };
  const startAmbient = () => {
    if (amb.on || amb.muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      amb.master = actx.createGain(); amb.master.gain.value = 0; amb.master.connect(actx.destination);
      amb.master.gain.linearRampToValueAtTime(MASTER, actx.currentTime + 3);
      amb.bubbles = actx.createGain(); amb.bubbles.gain.value = 0.6; amb.bubbles.connect(amb.master);   // for the 咕咚 at the well
      loadBeds();
      amb.on = true;
    } catch (e) { /* no audio, fine */ }
  };
  // a small bird far off: each call has its own shape, so it never sounds like a loop
  const chirp = (vol) => {
    if (!amb.on) return;
    const now = actx.currentTime, n = 1 + Math.floor(Math.random() * 4), base = 2200 + Math.random() * 1800, kind = Math.floor(Math.random() * 3);
    const pan = actx.createStereoPanner ? actx.createStereoPanner() : null;
    const bus = actx.createGain(); bus.gain.value = vol;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; bus.connect(pan); pan.connect(amb.master); } else bus.connect(amb.master);
    let t0 = now;
    for (let k = 0; k < n; k++) {
      const o = actx.createOscillator(), g = actx.createGain(), dur = 0.05 + Math.random() * 0.1, f = base * (0.9 + Math.random() * 0.25);
      o.type = 'sine';
      if (kind === 0) { o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 1.4, t0 + dur); }
      else if (kind === 1) { o.frequency.setValueAtTime(f * 1.3, t0); o.frequency.exponentialRampToValueAtTime(f * 0.8, t0 + dur); }
      else { o.frequency.setValueAtTime(f, t0); o.frequency.linearRampToValueAtTime(f * 1.25, t0 + dur * 0.5); o.frequency.linearRampToValueAtTime(f * 0.95, t0 + dur); }
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + 0.02);
      t0 += dur + 0.03 + Math.random() * 0.15;
    }
  };
  const cricket = (vol) => {
    if (!amb.on) return;
    const now = actx.currentTime, f = 4200 + Math.random() * 600;
    for (let k = 0; k < 3; k++) {
      const o = actx.createOscillator(), g = actx.createGain(), t0 = now + k * 0.07;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.008); g.gain.linearRampToValueAtTime(0, t0 + 0.045);
      o.connect(g); g.connect(amb.master); o.start(t0); o.stop(t0 + 0.06);
    }
  };
  // a little water bubble: a sine that slides up fast, like a drop popping in a brook
  const bubble = (vol) => {
    const now = actx.currentTime + Math.random() * 0.08, f0 = 450 + Math.random() * 900;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.5 + Math.random() * 0.8), now + 0.04);
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    o.connect(g); g.connect(amb.bubbles); o.start(now); o.stop(now + 0.06);
  };
  const drip = (vol) => {
    const now = actx.currentTime + Math.random() * 0.1, f0 = 1800 + Math.random() * 2500;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(f0 * 0.6, now + 0.03);
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    o.connect(g); g.connect(amb.master); o.start(now); o.stop(now + 0.04);
  };
  let nextChirp = 0, nextCricket = 0;
  // how near you are to running water: the pond, or anywhere along the stream down from the spring
  const waterNear = () => {
    let d = pondD(me.position.x, me.position.z) * PRX - PRX;
    for (let q = 0; q <= 1.001; q += 0.1) { const p = streamCurve.getPointAt(Math.min(q, 1)); d = Math.min(d, Math.hypot(me.position.x - p.x, me.position.z - p.z)); }
    return Math.max(0, 1 - Math.max(0, d) / 7);
  };
  const ambientTick = () => {
    if (!amb.on || amb.muted) return;
    const now = actx.currentTime;
    const gust = 0.5 + 0.5 * Math.sin(now * 0.21) * Math.sin(now * 0.067 + 1);
    const nearWater = waterNear();
    if (amb.files) {
      const want = {
        wind: 0.2 + 0.08 * gust + 0.06 * cur.night + 0.3 * rain,   // in the background; the recording's own gusts do the swelling (崽 11-11)
        water: 0.9 * Math.pow(nearWater, 1.6),                      // only when you're near the pond or the stream
        night: cur.night * (1 - 0.6 * rain) * 0.5,
        rain: 0.62 * rain,
      };
      // a bird now and then by day: one call, sometimes a short exchange, somewhere off to one side
      if (amb.birdBuf && now > amb.nextBird) {
        if (cur.night < 0.4 && rain < 0.3) {
          const calls = amb.birdCalls, n = Math.random() < 0.3 ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const c = calls[Math.floor(Math.random() * calls.length)], src = actx.createBufferSource(), g2 = actx.createGain();
            src.buffer = amb.birdBuf; src.playbackRate.value = 0.94 + Math.random() * 0.12;
            g2.gain.value = (0.18 + Math.random() * 0.22) * (time === 'dawn' ? 1.3 : 1);
            if (actx.createStereoPanner) { const pn = actx.createStereoPanner(); pn.pan.value = Math.random() * 1.6 - 0.8; src.connect(g2); g2.connect(pn); pn.connect(amb.master); } else { src.connect(g2); g2.connect(amb.master); }
            src.start(now + k * (0.4 + Math.random() * 0.6), c[0], c[1]);
          }
        }
        amb.nextBird = now + 10 + Math.random() * 20;
      }
      BEDS.forEach((k) => { const f = amb.files[k]; if (f) f.bed.gain.setTargetAtTime(f.ok ? want[k] : 0, now, 0.6); });
    }
    if (amb.synthOn) {
      // the synthesized fallback (only the layers whose recordings can't play)
      const fOk = (k) => amb.files && amb.files[k] && amb.files[k].ok;
      amb.wind.gain.setTargetAtTime(fOk('wind') ? 0 : 0.02 + 0.036 * gust + 0.012 * cur.night + 0.02 * rain, now, 0.5);
      amb.windF.frequency.setTargetAtTime(300 + 260 * gust, now, 0.8);
      amb.brookF.forEach((f) => { if (Math.random() < 0.2) f.frequency.setTargetAtTime(380 + Math.random() * 650, now, 0.18); });
      amb.brook.gain.setTargetAtTime(fOk('water') ? 0 : 0.005 + 0.022 * nearWater, now, 0.6);
      if (!fOk('water') && Math.random() < 0.05) { const k = 1 + Math.floor(Math.random() * 3); for (let b = 0; b < k; b++) bubble(0.006 + Math.random() * 0.006); }
      amb.rain.gain.setTargetAtTime(fOk('rain') ? 0 : 0.042 * rain, now, 0.8);
      if (!fOk('rain') && rain > 0.3 && Math.random() < rain * 0.8) drip(0.01 * rain);
      if (now > nextChirp) { if (!amb.birdBuf && cur.night < 0.5 && rain < 0.3) chirp(0.012 + Math.random() * 0.018); nextChirp = now + 5 + Math.random() * 14 + (Math.random() < 0.3 ? 15 : 0); }
      if (now > nextCricket) { if (!fOk('night') && cur.night > 0.5 && rain < 0.3) cricket(0.006 + Math.random() * 0.01); nextCricket = now + 0.8 + Math.random() * 3 + (Math.random() < 0.25 ? 4 : 0); }
    }
  };
  if (soundBtn) soundBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    amb.muted = !amb.muted; amb.muteSet = true;
    soundBtn.textContent = amb.muted ? '🔇' : '🔊';
    store.set('muted', amb.muted);   // remembered for next time
    if (amb.on) { amb.master.gain.setTargetAtTime(amb.muted ? 0 : MASTER, actx.currentTime, 0.3); if (!amb.muted && actx.state === 'suspended') actx.resume(); }
    else if (!amb.muted) startAmbient();
  });
  // 崽 11-11: sound starts on the very first touch of anything (the 道号 button, the ground, any button), not only on 🔊.
  // Phones only let audio start inside a real gesture (touchend / click / keydown — not touchstart on iOS), so every one of
  // those gestures tries again until the AudioContext is actually running; a one-sample silent buffer wakes iOS up.
  const unlockAudio = () => {
    if (amb.muted) return;
    startAmbient();
    if (!actx) return;
    if (actx.state !== 'running') { try { actx.resume(); } catch (e) { /* fine */ } }
    if (!amb.unlocked) { try { const b = actx.createBuffer(1, 1, actx.sampleRate), sN = actx.createBufferSource(); sN.buffer = b; sN.connect(actx.destination); sN.start(0); amb.unlocked = true; } catch (e) { /* fine */ } }
    if (actx.state === 'running' && amb.unlocked) ['touchend', 'pointerup', 'click', 'keydown'].forEach((ev) => document.removeEventListener(ev, unlockAudio, true));
  };
  ['touchend', 'pointerup', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, unlockAudio, true));
  storeReady.then(() => { if (store.get('muted') === true && !amb.muteSet) { amb.muted = true; if (soundBtn) soundBtn.textContent = '🔇'; if (amb.on) amb.master.gain.setTargetAtTime(0, actx.currentTime, 0.1); } });

  // ---------------- words ----------------
  const LOTS = [
    ['上善若水。', '水帮了万物，却不跟谁争。'],
    ['知足者富。', '觉得够了的人，就已经富了。'],
    ['致虚极，守静笃。', '心放空到底，安静守住。'],
    ['大器晚成。', '大的东西，慢慢成。'],
    ['柔弱胜刚强。', '软的东西，常常赢过硬的。'],
    ['千里之行，始于足下。', '再远的路，也从脚下这一步开始。'],
    ['知人者智，自知者明。', '看懂别人是聪明，看懂自己才是明白。'],
    ['少则得，多则惑。', '要得少，反而得到；要得多，就乱了。'],
    ['为学日益，为道日损。', '学东西是一天天加，悟道是一天天减。'],
    ['天下难事，必作于易。', '再难的事，都从容易的地方做起。'],
    ['道法自然。', '顺着它本来的样子。'],
    ['见素抱朴，少私寡欲。', '活得素一点，朴一点，想要的少一点。'],
    ['合抱之木，生于毫末。', '一抱粗的树，是从一根细芽长起来的。'],
    ['曲则全，枉则直。', '肯弯一下，反而能保全。'],
    ['不自见，故明。', '不总想着让人看见，反而清楚。'],
    ['祸兮福之所倚，福兮祸之所伏。', '坏事里藏着好事，好事里也藏着坏事。'],
  ];
  const SAY = {
    hallOld: ['正殿匾上两个字：清静。'],
    gate: ['山门。进了这道门，外面的事先放一放。'],
    catSign: ['小木牌上写着：停猫处。'], dogSign: ['小木牌上写着：停狗处。'],
    bell: null,
    burner: ['心香一炷，烟往上走。', '香炉里三炷香，慢慢烧。'],
    taiji: ['太极，一半黑一半白，各自含着对方一点。'],
    tea: ['松下一壶茶，水快开了。', '石桌上三只杯子，等人来。'],
    pine: ['风过松林，沙沙的。', '这棵松长了很多年。'],
    pavilion: ['半山的小亭子，风从四面过。', '亭子里有一张卧榻，躺一会儿吧。'],
    pavLamp: ['一盏油灯，旁边几卷没读完的书。', '灯芯剪过，火苗很稳。'],
    autumn: ['叶子红了，再过些日子就落了。', '秋天在山上走得慢一点。'],
    crane: ['白鹤飞过云海。', '鹤唳一声，山更静了。'],
    craneRest: ['鹤落在池边，低头喝水。', '它歇一会儿，还要回云里去。', '单脚站着，水没过脚踝。'],
    pond: ['放生池，水清见底。', '荷叶上停着一滴水。', '鹤飞累了，会来这里歇脚。', '几尾红鲤在荷叶底下游。'],
    lotus: ['一朵荷花，开在初冬的山上。', '出淤泥而不染。'],
    spring: ['山泉从石缝里冒出来，一路流进池子。', '上善若水。水善利万物而不争。', '泉水凉，捧一口能看见手心。'],
    bench: ['石凳，坐一会儿，看鹤喝水。', '石凳被太阳晒得有点暖。'],
    daotong: ['小道童：福生无量天尊。', '小道童在院子里慢慢走。', '小道童跑去看鹤了。', '小道童打了个哈欠。'],
    dog: ['大黄摇着尾巴跑过来。', '田园犬在门口巡逻。', '汪。'],
    cat: ['橘猫在石凳上打盹。', '喵。', '猫换了个晒太阳的地方。'],
    sparrow: ['麻雀蹦了两下。', '叽叽喳喳。'],
    dao: ['太极图，一半黑一半白，各自含着对方一点。万物负阴而抱阳。'],
    altar: ['供桌上一盏长明灯，一炉香。', '灯一直亮着，没有人添油它也亮着。'],
    hall: ['正殿匾上两个字：清静。走进去看看。'],
    cypress: ['两棵老柏树守在正殿两边，比殿还老。', '柏叶一层压一层，冬天也是绿的。'],
    osmanthus: ['桂花树。花期过了，叶子还是油亮的。', '风一吹，桂叶翻出浅色的背面。'],
    ginkgo: ['银杏，叶子像一把把小扇子，正在变黄。', '这棵银杏站在溪边，落叶顺水漂走。'],
    bamboo: ['竹林。风一过，满林子都在响。', '竹子一节一节往上长，不着急。', '竹影落在石头上，晃来晃去。'],
    lookout: ['观云台。往外看，云在脚下。', '栏杆外面就是山崖，云从这里一直铺到远山。'],
    couplet: ['楹联：道法自然，上善若水。'],
    sq_daode: ['道德天尊。白发长须，手执宝扇。', '道德天尊，又称太上老君。'],
    sq_yuanshi: ['元始天尊。居中而坐，双手捧着混元宝珠。'],
    sq_lingbao: ['灵宝天尊。手持如意，静坐神台。'],
    daoChar: ['一个“道”字。道可道，非常道。'],
    dais: ['三清端坐神台之上。', '神台前是供桌，烛火和长明灯一直亮着。'],
  };
  const idx = {};
  let capTimer = 0;
  const say = (text) => { caption.textContent = text; caption.classList.add('on'); clearTimeout(capTimer); capTimer = setTimeout(() => caption.classList.remove('on'), 3600); };
  let bellSwing = 0, smokeBoost = 0, lotShake = 0;
  const drawLot = () => {
    const l = LOTS[Math.floor(Math.random() * LOTS.length)];
    card.querySelector('.tag').textContent = '抽 签';
    card.querySelector('.src').textContent = '《道德经》 · 点一下收起';
    card.querySelector('.line').textContent = l[0];
    card.querySelector('.line').style.fontSize = '';
    card.querySelector('.note').textContent = l[1];
    card.classList.remove('read'); card.classList.add('on');
  };
  const cardClose = () => { card.classList.remove('on'); card.classList.remove('read'); };
  card.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && b.classList.contains('cpv')) { e.stopPropagation(); readSlips(-1); return; }
    if (b && b.classList.contains('cnx')) { e.stopPropagation(); readSlips(1); return; }
    if (b && b.classList.contains('ctoc')) { e.stopPropagation(); tocOpen(); return; }
    cardClose();   // the × and a tap anywhere else on the page both put it away
  });
  // ---------------- little surprises with the animals (盲盒) ----------------
  const heartTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#e8708a'; x.beginPath(); x.moveTo(32, 54); x.bezierCurveTo(4, 34, 10, 8, 32, 22); x.bezierCurveTo(54, 8, 60, 34, 32, 54); x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const hearts = [];
  const popHeart = (pos) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthTest: false }));
    m.scale.set(0.12, 0.12, 1); m.position.copy(pos); m.position.y += 0.35; world.add(m); hearts.push({ m, t: 0 });
  };
  const gifts = [];
  const dropGift = (kind) => {
    const g = new THREE.Group();
    if (kind === 'leaf') { const l = new THREE.Mesh(new THREE.CircleGeometry(0.045, 5), std(0xc0502a, 0.8, { side: THREE.DoubleSide })); l.rotation.x = -Math.PI / 2; l.scale.set(1, 1.4, 1); g.add(l); }
    else { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.22, 6), barkMat); st.rotation.z = Math.PI / 2; st.rotation.y = 0.6; g.add(st); }
    const a = me.rotation.y; g.position.set(me.position.x + Math.cos(a) * 0.2, groundAt(me.position.x, me.position.z) + 0.012, me.position.z - Math.sin(a) * 0.2);
    world.add(g); gifts.push({ g, t: 0 });
  };
  let petTrick = null, rareSeen = 0;
  const pick = (opts) => { let r = Math.random() * opts.reduce((a, o) => a + o[0], 0); for (const o of opts) { r -= o[0]; if (r <= 0) return o; } return opts[0]; };
  const petBox = (k) => {
    startAmbient();
    if (k === 'cat') {
      const o = pick([[30, 'rub', '橘猫绕着你的腿蹭了一圈。'], [25, 'roll', '它翻过来，露出肚皮让你摸。'], [25, 'yawn', '猫打了个大哈欠，又睡了。'], [10, 'leaf', '今日偶遇：橘猫叼来一片红叶，放在你脚边。'], [10, 'putuan', '今日偶遇：橘猫跳上了你的蒲团，霸占了。']]);
      petsTapped('cat', o[1]);
      cat.rotation.y = Math.atan2(-(me.position.z - cat.position.z), me.position.x - cat.position.x);
      petTrick = { who: 'cat', kind: o[1], t: 0 };
      if (o[1] === 'leaf') dropGift('leaf');
      if (o[1] === 'putuan' && !catTrip) { startCatTrip(CAT_HALL); catWait = 1500; }
      if (o[1] === 'leaf' || o[1] === 'putuan') { popHeart(cat.position); rareSeen++; }
      say(o[2]); return;
    }
    if (k === 'dog') {
      const o = pick([[30, 'spin', '大黄摇着尾巴，原地转了三圈。'], [25, 'paw', '大黄坐下，抬起一只爪子给你。'], [20, 'run', '汪！它一溜烟跑开了。'], [15, 'belly', '大黄躺倒，四脚朝天让你摸肚子。'], [10, 'stick', '今日偶遇：大黄叼来一根树枝，放在你面前。']]);
      petsTapped('dog', o[1]);
      dogW.path = null; dogW.wait = o[1] === 'run' ? 0 : 160; dogW.moving = false;
      dog.rotation.y = Math.atan2(-(me.position.z - dog.position.z), me.position.x - dog.position.x);
      petTrick = { who: 'dog', kind: o[1], t: 0 };
      if (o[1] === 'run') { const p = WALK[Math.floor(Math.random() * WALK.length)]; dogW.path = route(dog.position.x, dog.position.z, p[0], p[1]); dogW.arrive = { wait: 200 }; }
      if (o[1] === 'stick') { dropGift('stick'); popHeart(dog.position); rareSeen++; }
      if (o[1] === 'spin' || o[1] === 'run') bark();
      say(o[2]); return;
    }
    // sparrows
    petsTapped('sparrow');
    const b = birds.reduce((best, bb) => (bb.g.position.distanceTo(me.position) < best.g.position.distanceTo(me.position) ? bb : best), birds[0]);
    const o = pick([[60, 'rice', '你摊开手，麻雀蹦过来啄了两粒米。'], [30, 'fly', '扑棱一下，它飞上了松树。'], [10, 'circle', '今日偶遇：麻雀在你头顶绕了两圈。']]);
    if (o[1] === 'rice') { b.mode = 'ground'; b.home.set(me.position.x + 0.18, 0, me.position.z + 0.08); b.hop = 1; b.modeT = 900; if (amb.on) chirp(0.02); }
    if (o[1] === 'fly') { b.mode = 'up'; b.modeT = 180; b.from.copy(b.g.position); b.to.set(PINE_TOP.x, PINE_TOP.y, PINE_TOP.z); if (amb.on) chirp(0.02); }
    if (o[1] === 'circle') { birdCircle(b, me.position, 420); popHeart(me.position); rareSeen++; }
    say(o[2]);
  };
  const birdCircle = (b, centre, frames) => { b.mode = 'circle'; b.modeT = frames; b.ang = Math.random() * 6; b.centre = centre.clone(); b.from.copy(b.g.position); };
  const bark = () => {
    if (!actx || !amb.on || amb.muted) return;
    const now = actx.currentTime;
    [0, 0.18].forEach((dt) => {
      const o2 = actx.createOscillator(), g2 = actx.createGain();
      o2.type = 'sawtooth'; o2.frequency.setValueAtTime(520, now + dt); o2.frequency.exponentialRampToValueAtTime(260, now + dt + 0.09);
      g2.gain.setValueAtTime(0.0001, now + dt); g2.gain.exponentialRampToValueAtTime(0.03, now + dt + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.12);
      o2.connect(g2); g2.connect(amb.master || actx.destination); o2.start(now + dt); o2.stop(now + dt + 0.14);
    });
  };
  // the daybed in the hill pavilion: lie down and listen to the wind
  const restOnBed = () => {
    const feet = pavLocal(0.2, -0.12), front = pavLocal(-0.05, 0.3);
    const lie = () => {
      // lying on your back along the bed, feet at the open end, head on the pillow
      sitDown('rest', { x: feet[0], z: feet[1], y: H(PAV[0], PAV[1]) + 0.56, ry: PAV_RY });
      say('在卧榻上躺下。风从亭子四面过，松针沙沙的。');
    };
    if (Math.hypot(me.position.x - front[0], me.position.z - front[1]) < 0.25) lie(); else { walkTo(front[0], front[1], lie); say('上山，去小亭子里歇一会儿。'); }
  };
  // the wishing well: walk up, choose a stone (each one a wish, or write your own), toss it in — 咕咚 — and hear a blessing
  const WISH_WORDS = {
    平安: ['愿你出入平安，归家有灯。', '愿你和你爱的人，岁岁平安。'],
    顺遂: ['愿你心想事成，诸事顺遂。', '愿你走的每一步，都踩在实处。'],
    好眠: ['愿你今夜一觉到天亮，梦里有风有月。', '愿你睡得香，醒来天是晴的。'],
    相逢: ['愿你想见的人，都在来的路上。', '愿久别的人，终会重逢。'],
    自在: ['愿你不慌不忙，自在如云。', '愿你像水一样，柔软，也走得远。'],
  };
  const wishUI = document.getElementById('wishUI'), wInputRow = document.getElementById('wInputRow'), wInput = document.getElementById('wInput');
  let pebble = null, wishAt = -1, wishWord = '';
  const plunk = () => {   // 咕咚: a short hollow drop, then the deeper one, with a splash
    if (!actx || !amb.on || amb.muted) return;
    const now = actx.currentTime, out = amb.master || actx.destination;
    [[0, 260, 120, 0.05, 0.12], [0.11, 170, 60, 0.07, 0.32]].forEach((q) => {
      const o2 = actx.createOscillator(), g2 = actx.createGain();
      o2.type = 'sine'; o2.frequency.setValueAtTime(q[1], now + q[0]); o2.frequency.exponentialRampToValueAtTime(q[2], now + q[0] + q[4]);
      g2.gain.setValueAtTime(0.0001, now + q[0]); g2.gain.exponentialRampToValueAtTime(q[3], now + q[0] + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, now + q[0] + q[4]);
      o2.connect(g2); g2.connect(out); o2.start(now + q[0]); o2.stop(now + q[0] + q[4] + 0.02);
    });
    setTimeout(() => { bubble(0.015); bubble(0.01); }, 160);
  };
  const tossStone = (word) => {
    wishWord = word;
    wishUI.classList.remove('on'); wInputRow.classList.remove('on'); wInput.blur();
    me.rotation.y = Math.atan2(-(WELL[1] - me.position.z), WELL[0] - me.position.x);
    if (pebble) return;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), rockMat); world.add(m);
    const from = me.position.clone(); from.y += 0.3; const to = new THREE.Vector3(WELL[0], well.position.y + 0.2, WELL[1]);
    pebble = { m, from, to, t: 0 }; player.pose = 'strike'; player.poseT = 24;
    say(word ? '握着写了「' + word + '」的石头，投进井里——' : '捡一颗石子，投进井里——');
  };
  const wishLine = (w) => {
    if (WISH_WORDS[w]) { const arr = WISH_WORDS[w]; return arr[Math.floor(Math.random() * arr.length)]; }
    if (w) return '愿你「' + w + '」，如愿以偿。';
    return '愿你今天也遇到一件小小的好事。';
  };
  const openWish = () => {
    const front = [WELL[0] - 0.62, WELL[1] + 0.2];
    const arrive = () => { me.rotation.y = Math.atan2(-(WELL[1] - me.position.z), WELL[0] - me.position.x); wishUI.classList.add('on'); };
    if (Math.hypot(me.position.x - front[0], me.position.z - front[1]) < 0.3) arrive(); else { walkTo(front[0], front[1], arrive); say('去井边，许个愿。'); }
  };
  const tossWish = openWish;
  document.querySelectorAll('#wStones button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (b.dataset.w) tossStone(b.dataset.w);
    else { wInputRow.classList.add('on'); wInput.value = ''; wInput.focus(); }
  }));
  document.getElementById('wGo').addEventListener('click', (e) => { e.stopPropagation(); const v = (wInput.value || '').trim().slice(0, 4); if (v) tossStone(v); else wInput.focus(); });
  wInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') document.getElementById('wGo').click(); });
  wInput.addEventListener('click', (e) => e.stopPropagation());
  wishUI.addEventListener('click', () => { wishUI.classList.remove('on'); wInputRow.classList.remove('on'); });
  // ================= 香火 (崽 11-11): small chores earn incense credit, kept on this phone through the storage wrapper =================
  const xhChip = document.getElementById('xhChip'), xhPop = document.getElementById('xhPop');
  const lastEarn = {};
  const showXH = () => { if (xhChip) xhChip.textContent = '香火 ' + (store.get('xianghuo') || 0); };
  const earn = (n, key, cdMs) => {
    const now = performance.now();
    if (key && cdMs && lastEarn[key] && now - lastEarn[key] < cdMs) return false;
    if (key) lastEarn[key] = now;
    store.set('xianghuo', (store.get('xianghuo') || 0) + n); showXH();
    if (xhPop) { xhPop.textContent = '+' + n + ' 香火'; xhPop.classList.remove('go'); void xhPop.getBoundingClientRect(); xhPop.classList.add('go'); }
    return true;
  };
  storeReady.then(showXH);
  // ================= 上香: walk to the courtyard burner, light three sticks, bow three times, set them in the ash =================
  const handSticks = new THREE.Group(); handSticks.visible = false; me.userData.fig.body.add(handSticks); handSticks.position.set(0.15, 0.3, 0); handSticks.rotation.z = -0.25;
  const stickMat = std(0x7a3a24, 0.8), emberMat = new THREE.MeshBasicMaterial({ color: 0xff6a2a });
  [-0.02, 0, 0.02].forEach((z) => { const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 5), stickMat); s2.position.set(0, 0.08, z); handSticks.add(s2); const e2 = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 4), emberMat); e2.position.set(0, 0.19, z); handSticks.add(e2); });
  const offered = new THREE.Group(); offered.visible = false; burner.add(offered);
  const offerTips = [-0.09, 0, 0.09].map((x) => {
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.44, 6), stickMat); s2.position.set(x, 0.66, 0.08); s2.rotation.x = 0.06; offered.add(s2);
    const e2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a2a })); e2.position.set(x, 0.885, 0.093); offered.add(e2);
    return e2;
  });
  const offerSmoke = [];
  for (let n = 0; n < 24; n++) { const m = sprite(0xf2f4f6, 0.08, 0.25, false); m.userData = { life: n / 18, k: n % 3 }; offered.add(m); offerSmoke.push(m); }
  let incense = null, offeredUntil = 0;
  const INCENSE_SPOT = [HX, 0.55 + 0.62];
  actions.incense = () => {
    const begin = () => {
      me.rotation.y = Math.atan2(-(0.55 - me.position.z), HX - me.position.x);
      incense = { phase: 'light', t: 0, bows: 0 }; handSticks.visible = true;
      say('取三炷香，就着香炉里的火点燃。');
    };
    if (Math.hypot(me.position.x - INCENSE_SPOT[0], me.position.z - INCENSE_SPOT[1]) < 0.2) begin();
    else { walkTo(INCENSE_SPOT[0], INCENSE_SPOT[1], begin); say('往院中的香炉走去，上一炷香。'); }
  };
  const stepIncense = () => {
    if (!incense) return;
    const ic = incense; ic.t++;
    if (ic.phase === 'light') {
      player.pose = 'stand';
      if (ic.t > 100) { ic.phase = 'bow'; ic.t = 0; }
    } else if (ic.phase === 'bow') {
      if (player.pose !== 'bow') {
        if (ic.bows < 3) { ic.bows++; player.pose = 'bow'; player.poseT = 90; say(['一拜。', '二拜。', '三拜。'][ic.bows - 1]); }
        else { ic.phase = 'plant'; ic.t = 0; }
      }
    } else if (ic.phase === 'plant') {
      if (ic.t === 20) {
        handSticks.visible = false; offered.visible = true; offeredUntil = performance.now() + 3 * 60 * 1000; smokeBoost = 0.6;
        const got = earn(3, 'incense', 45000);
        say('把三炷香插进香炉。青烟细细地往上走。' + (got ? '（香火 +3）' : ''));
      }
      if (ic.t > 40) incense = null;
    }
  };
  const stepOffered = () => {
    if (!offered.visible) return;
    const left = offeredUntil - performance.now();
    if (left <= 0) { offered.visible = false; return; }
    const fade = Math.min(1, left / 20000);
    offerTips.forEach((e2, n) => { e2.material.color.setRGB(1, 0.35 + 0.2 * Math.sin(t * 0.13 + n * 2), 0.12); });
    offerSmoke.forEach((m) => {
      m.userData.life = (m.userData.life + 0.004) % 1;
      const q = m.userData.life, tip = offerTips[m.userData.k].position;
      m.position.set(tip.x + Math.sin(q * 6 + t * 0.012 + m.userData.k) * 0.05 * q, tip.y + 0.02 + q * 1.4, tip.z + Math.cos(q * 4 + m.userData.k) * 0.03 * q);
      m.scale.setScalar(0.05 + q * 0.3);
      m.material.opacity = (1 - q) * 0.5 * fade;
    });
  };
  // ================= 扫地: a broom by the courtyard; sweep the fallen leaves into a pile =================
  const BROOM = [HX - 2.05, 1.05], LEAF_C = [HX - 0.9, 1.75], LEAF_PILE = [HX - 1.6, 2.15];
  const broom = new THREE.Group(); broom.position.set(BROOM[0], groundAt(BROOM[0], BROOM[1]), BROOM[1]); world.add(broom);
  const broomStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), wood); broomStick.position.y = 0.36; broom.add(broomStick);
  const broomHead = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 10, 1, true), std(0xc8a860, 0.95, { side: THREE.DoubleSide })); broomHead.position.y = 0.08; broom.add(broomHead);
  broom.rotation.z = 0.28; broom.rotation.y = 0.6;
  broom.traverse((o) => { if (o.isMesh) o.userData.tap = 'broom'; });
  const leafN = 46, leafBase = [];
  const leafMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 5).rotateX(-Math.PI / 2), std(0xffffff, 0.9, { side: THREE.DoubleSide }), leafN);
  {
    const col = new THREE.Color(), cols = [0xb8542e, 0xc9873a, 0x9a6a34, 0xd2a648, 0x8a4a2a];
    for (let n = 0; n < leafN; n++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1.15;
      leafBase.push([LEAF_C[0] + Math.cos(a) * r * 1.3, LEAF_C[1] + Math.sin(a) * r * 0.8, rnd() * 6, 0.8 + rnd() * 0.6]);
      leafMesh.setColorAt(n, col.setHex(cols[n % cols.length]).convertSRGBToLinear());
    }
  }
  leafMesh.userData.tap = 'leaves'; leafMesh.frustumCulled = false; leafMesh.receiveShadow = true; leafMesh.userData.noShadowSet = true; leafMesh.material.userData.lin = 1; world.add(leafMesh);
  let leavesSwept = 0, sweptAt = -1e9, sweep = null;   // 0 = all lying about, 1 = all in the pile
  const placeLeaves = () => {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    leafBase.forEach((b, n) => {
      const k = Math.min(1, Math.max(0, leavesSwept * 1.3 - (n % 7) * 0.05));
      const x = b[0] + (LEAF_PILE[0] + Math.cos(n) * 0.12 - b[0]) * k, z = b[1] + (LEAF_PILE[1] + Math.sin(n * 1.7) * 0.1 - b[1]) * k;
      p.set(x, groundAt(x, z) + 0.012 + k * 0.03 * ((n % 5) / 5), z); q.setFromAxisAngle(up, b[2] + k * 2); sc.setScalar(b[3]);
      M.compose(p, q, sc); leafMesh.setMatrixAt(n, M);
    });
    leafMesh.instanceMatrix.needsUpdate = true;
  };
  placeLeaves();
  const SWEEP_CD = 90000;
  const startSweep = () => {
    if (performance.now() - sweptAt < SWEEP_CD && leavesSwept > 0.5) { say('院子刚扫过，干干净净的。过一会儿落叶又会飘下来。'); return; }
    const pick = () => {
      // (11-19 fix) the broom is in your hand only while you're sweeping or on the way to the leaves (broomGo pending);
      // stepSweep puts it back the moment neither is true (a tap elsewhere, the joystick, another action, a failed walk).
      // A drink from the 自在柜 is finished/put away first: one thing in the hand at a time.
      endSip();
      const go = () => { broomGo = null; sweep = { t: 0 }; say('拿起扫帚，沙——沙——把落叶扫到一起。'); };
      broomGo = go;
      if (walkTo(LEAF_C[0] + 0.5, LEAF_C[1] - 0.2, go) === false) { broomGo = null; return; }
      broom.visible = false; handBroom.visible = true;
    };
    if (Math.hypot(me.position.x - BROOM[0], me.position.z - BROOM[1]) < 0.45) pick(); else { walkTo(BROOM[0] + 0.3, BROOM[1] + 0.05, pick); say('去拿墙边的扫帚。'); }
  };
  const handBroom = broom.clone(); handBroom.visible = false; handBroom.position.set(0.17, 0.02, 0); handBroom.rotation.set(0, 0, -0.5); me.userData.fig.body.add(handBroom);
  handBroom.traverse((o) => { o.userData.tap = null; });
  let broomGo = null;
  const stepSweep = () => {
    if (!sweep) {
      if (handBroom.visible && !(broomGo && player.then === broomGo)) { broomGo = null; handBroom.visible = false; broom.visible = true; }
      // the leaves drift back slowly once the cooldown is over
      if (leavesSwept > 0 && performance.now() - sweptAt > SWEEP_CD) { leavesSwept = Math.max(0, leavesSwept - 0.002); if (t % 4 === 0) placeLeaves(); }
      return;
    }
    sweep.t++;
    player.pose = 'stand';
    const sw = Math.sin(sweep.t * 0.18);
    handBroom.rotation.z = -0.55 + sw * 0.45; handBroom.rotation.x = sw * 0.2;
    me.rotation.y += Math.sin(sweep.t * 0.09) * 0.012;
    leavesSwept = Math.min(1, sweep.t / 240); if (sweep.t % 3 === 0) placeLeaves();
    if (sweep.t % 30 === 1 && actx && amb.on && !amb.muted) {   // 沙: a short soft burst of noise
      try { const n = actx.createBufferSource(), b2 = actx.createBuffer(1, actx.sampleRate * 0.25, actx.sampleRate), d = b2.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(i / d.length * Math.PI) * 0.5; n.buffer = b2; const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800; const g2 = actx.createGain(); g2.gain.value = 0.05; n.connect(f); f.connect(g2); g2.connect(amb.master); n.start(); } catch (e) { /* fine */ }
    }
    if (sweep.t >= 260) {
      sweep = null; sweptAt = performance.now(); handBroom.visible = false; broom.visible = true;
      const got = earn(3, 'sweep', SWEEP_CD - 1000);
      say('落叶扫成了一小堆。' + (got ? '（香火 +3）' : ''));
    }
  };
  // ================= 功德箱 and 功德簿 (排行榜, client 9.51+; local-only otherwise) =================
  const gdUI = document.getElementById('gdUI'), gdList = document.getElementById('gdList'), gdMine = document.getElementById('gdMine');
  const LB = { ok: false, web: !MT, denied: false, cache: {}, pending: {}, view: 'day' };
  const lbReady = getBuild().then((b) => { LB.ok = !!MT && ['submitScore', 'getRankList', 'getMyRank'].every((f) => typeof MT[f] === 'function') && atLeast(b, 9510); return LB.ok; }, () => false);
  const lbCode = (e) => (e && typeof e.errCode === 'number' ? e.errCode : null);
  const lbDenied = (e) => { const c = lbCode(e); if (c === 1005 || c === 1006) { LB.denied = true; return true; } return false; };
  // 2002 = the board isn't ready yet: wait 0.5 / 1 / 2 / 4 s, then give up (never treat it as an empty board)
  const withBackoff = (fn) => { const waits = [500, 1000, 2000, 4000]; let k = 0; const once = () => Promise.resolve().then(fn).catch((e) => { if (lbCode(e) === 2002 && k < waits.length) return new Promise((r) => setTimeout(r, waits[k++])).then(once); throw e; }); return once(); };
  const lbFetch = (period) => {
    const c = LB.cache[period];
    if (c && performance.now() - c.at < 45000) return Promise.resolve(c);   // results cached 45 s
    if (LB.pending[period]) return LB.pending[period];
    const board = READ_BOARD[period] || 1;
    const p = Promise.all([withBackoff(() => MT.getRankList({ board, period })), withBackoff(() => MT.getMyRank({ board, period }))])
      .then((r) => { const v = { at: performance.now(), list: (r[0] && r[0].data) || [], my: r[1] || null }; LB.cache[period] = v; return v; });
    LB.pending[period] = p;
    const clear = () => { LB.pending[period] = null; };
    p.then(clear, clear);
    return p;
  };
  // v0.4: three boards. 1 = all the 香火 ever given (总, period all); 2 = given today (今日, period day); 3 = given this week
  // (本周, period week). Today / this week are kept on the phone as { k: Beijing date or ISO week, n }, and start again from 0
  // once the key changes; each board keeps the best score sent in its period, and these only ever grow inside one, so the
  // running sum is always the right thing to send.
  // DO NOT renumber or repurpose these boards in later versions: players' history lives on them (Ada 2026-11-12). New boards only for new rankings; migrate before switching what a tab reads.
  const BOARD = { all: 1, day: 2, week: 3 };
  // What each tab READS. 0.4.1 (Ada 2026-11-12): 今日/本周 keep reading board 1 by period so the people already on it stay visible;
  // boards 2/3 keep collecting per-day/per-week amounts in the background. Switch day->2, week->3 in the Sunday update, after telling Ada.
  // 0.5.0 (Ada 2026-11-15): switched. 今日 reads board 2, 本周 reads board 3 (both written since 0.4.0); 总 stays on board 1.
  const READ_BOARD = { all: 1, day: 2, week: 3 };
  const bjNow = () => new Date(Date.now() + 8 * 3600000);   // Beijing wall clock, read with getUTC*
  const bjDayKey = () => { const d = bjNow(); return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate(); };
  const bjWeekKey = () => {   // ISO 8601 week (Monday first; week 1 holds the year's first Thursday)
    const d = bjNow(), th = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7)), w1 = new Date(Date.UTC(th.getUTCFullYear(), 0, 4));
    return th.getUTCFullYear() + '-W' + (1 + Math.round(((th - w1) / 86400000 - 3 + (w1.getUTCDay() + 6) % 7) / 7));
  };
  const PERIOD_KEY = { day: ['gdDay', bjDayKey], week: ['gdWeek', bjWeekKey] };
  const periodAmt = (period) => { const pk = PERIOD_KEY[period]; if (!pk) return store.get('gongde') || 0; const r = store.get(pk[0]); return r && r.k === pk[1]() ? Number(r.n) || 0 : 0; };
  const addPeriodAmt = (period, n) => { const pk = PERIOD_KEY[period], v = periodAmt(period) + n; store.set(pk[0], { k: pk[1](), n: v }); return v; };
  const lbScore = (v) => Math.max(0, Math.min(1000000, Math.round(Number(v) || 0)));   // the platform takes ±1,000,000
  // one after another (all, day, week), each with the same 2002 backoff as reading; 1005/1006 stops the rest
  const lbSubmit = (total, dayN, weekN) => lbReady.then((ok) => {
    if (!ok || LB.denied) return null;
    const sends = [[BOARD.all, total], [BOARD.day, dayN], [BOARD.week, weekN]];
    let best = null;
    const next = (i) => {
      if (i >= sends.length || LB.denied) return Promise.resolve(best);
      const sc = sends[i];
      return withBackoff(() => MT.submitScore({ board: sc[0], score: lbScore(sc[1]) })).then((r) => { if (i === 0) best = r; }, (e) => { lbDenied(e); }).then(() => next(i + 1));
    };
    return next(0).then((r) => { LB.cache = {}; return r; });
  });
  const row = (rank, name, score, cls) => {
    const d = document.createElement('div'); d.className = 'gdRow' + (cls ? ' ' + cls : '');
    const a = document.createElement('span'); a.className = 'r'; a.textContent = rank;
    const b = document.createElement('span'); b.className = 'n'; b.textContent = name;
    const c2 = document.createElement('span'); c2.className = 's'; c2.textContent = score;
    d.appendChild(a); d.appendChild(b); d.appendChild(c2); return d;
  };
  const note = (text) => { gdList.innerHTML = ''; const d = document.createElement('div'); d.className = 'gdNote'; d.textContent = text; gdList.appendChild(d); };
  const fmt = (v) => Math.round(Number(v) || 0) + ' 香火';
  const PNAME = { day: '今日', week: '本周', all: '总' };
  const renderBook = (period) => {
    LB.view = period;
    document.querySelectorAll('#gdTabs button').forEach((b) => b.classList.toggle('on', b.dataset.p === period));
    const total = store.get('gongde') || 0, xh = store.get('xianghuo') || 0, myName2 = NAMES[myName] ? NAMES[myName][0] : '我';
    const mineLocal = '我的功德：' + total + ' 香火' + (xh ? ' · 身上还有 ' + xh + ' 香火' : '');
    gdMine.textContent = mineLocal;
    lbReady.then((ok) => {
      if (LB.view !== period) return;
      if (!ok || LB.denied) {
        gdList.innerHTML = '';
        if (LB.web) {
          // web preview only: a few sample rows, clearly marked, so the page can be looked at
          [['1', '云游道友（示例）', 108], ['2', '清风（示例）', 72], ['3', '明月（示例）', 36]].forEach((r) => gdList.appendChild(row(r[0], r[1], fmt(r[2]), 'sample')));
          gdList.appendChild(row('我', myName2, fmt(total)));
          const d = document.createElement('div'); d.className = 'gdNote'; d.textContent = '网页预览：上面三行是示例。在小红书里打开，这里是大家的功德榜。'; gdList.appendChild(d);
        } else {
          gdList.appendChild(row('我', myName2, fmt(total)));
          const d = document.createElement('div'); d.className = 'gdNote'; d.textContent = '功德记在这台手机上。'; gdList.appendChild(d);
        }
        return;
      }
      note('翻开功德簿……');
      lbFetch(period).then((v) => {
        if (LB.view !== period) return;
        gdList.innerHTML = '';
        if (!v.list.length) note(PNAME[period] + '这一页还空着，第一笔功德等你来写。');
        else v.list.forEach((r) => gdList.appendChild(row(String(r.rank), r.nickname || '无名道友', fmt(r.score))));
        const my = v.my || {};
        // 今日 / 本周: anything but a real rank reads 今日还没投 / 本周还没投 unless this phone has given in that period
        const mineN = periodAmt(period);
        let st;
        if (my.status === 'EXACT') st = PNAME[period] + '：第 ' + my.rank + ' 名 · ' + fmt(my.score);
        else if (period === 'all') st = my.status === 'OVER_LIMIT' ? '总：500 名开外' : mineN ? '总：还没有记上' : '还没有投过功德';
        else st = mineN ? PNAME[period] + '投了 ' + fmt(mineN) + (my.status === 'OVER_LIMIT' ? ' · 500 名开外' : '') : PNAME[period] + '还没投';
        gdMine.textContent = mineLocal + '　' + st;
      }, (e) => {
        if (LB.view !== period) return;
        if (lbDenied(e)) { renderBook(period); return; }
        note(lbCode(e) === 2002 ? '功德簿还在整理，过一会儿再翻。' : '这会儿没翻开，过一会儿再看。');
      });
    });
  };
  const openBook = () => { renderBook(LB.view || 'day'); gdUI.classList.add('on'); };
  document.querySelectorAll('#gdTabs button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); renderBook(b.dataset.p); }));
  document.getElementById('gdClose').addEventListener('click', (e) => { e.stopPropagation(); gdUI.classList.remove('on'); });
  gdUI.addEventListener('click', (e) => { if (e.target === gdUI) gdUI.classList.remove('on'); });
  // 香火 (v0.3, Ada: a clue, not a guide): tap the chip for one line; the first time in, the chip just glows a little
  const xhCard = document.getElementById('xhCard');
  const openXH = () => { xhCard.classList.add('on'); };
  if (xhChip) xhChip.addEventListener('click', (e) => { e.stopPropagation(); store.set('xhSeen', 1); openXH(); });
  xhCard.addEventListener('click', () => xhCard.classList.remove('on'));
  const xhHint = () => {
    if (store.get('xhSeen')) return;
    store.set('xhSeen', 1);
    xhChip.classList.add('blink'); setTimeout(() => xhChip.classList.remove('blink'), 4000);
  };
  storeReady.then(() => setTimeout(xhHint, 25000));   // (if the walk in was cut short, the hint still comes once)
  const donate = () => {
    const xh = store.get('xianghuo') || 0;
    if (xh <= 0) { say('身上还没有香火。扫扫地、上上香、敲敲钟，攒一些再来。'); openBook(); return; }
    const total = (store.get('gongde') || 0) + xh, dayN = addPeriodAmt('day', xh), weekN = addPeriodAmt('week', xh);
    store.set('gongde', total); store.set('xianghuo', 0); showXH();
    coinsIntoBox(Math.min(8, 2 + Math.floor(xh / 3)));
    fudePop(xh);
    say('把 ' + xh + ' 香火投进功德箱。功德累计 ' + total + ' 香火。');
    // the book opens once the three boards are written, or after 3 s at most (a board still settling retries for a few s more)
    let opened = false;
    const open = () => { if (opened) return; opened = true; setTimeout(() => { openBook(); bumpBook(total - xh, total); }, 1500); };
    lbSubmit(total, dayN, weekN).then(() => { if (opened) { if (gdUI.classList.contains('on')) setTimeout(() => renderBook(LB.view), 2600); } else open(); });
    setTimeout(open, 3000);
  };
  // the feedback: a gold 「福德 +N」 rising off the box, coins clinking in one after another, the total ticking up in the book
  const fudeEl = document.getElementById('fudePop');
  const fudePop = (n) => {
    toWorldLocal(gdBox, v3); v3.y += 0.5; world.localToWorld(v3); v3.project(activeCam);
    const r = canvas.getBoundingClientRect();
    fudeEl.style.left = ((v3.x + 1) / 2 * r.width + r.left) + 'px'; fudeEl.style.top = ((1 - v3.y) / 2 * r.height + r.top - 30) + 'px';
    fudeEl.textContent = '福德 +' + n; fudeEl.classList.remove('go'); void fudeEl.getBoundingClientRect(); fudeEl.classList.add('go');
  };
  const coinsIntoBox = (k) => {
    if (!actx) return;
    for (let i = 0; i < k; i++) {
      const t0 = actx.currentTime + 0.05 + i * (0.11 + Math.random() * 0.07);
      [[1, 0.06], [2.6, 0.03], [4.1, 0.015]].forEach((pp) => { try { const o = actx.createOscillator(), g2 = actx.createGain(), f = (1900 + Math.random() * 700) * pp[0]; o.type = 'sine'; o.frequency.setValueAtTime(f, t0); g2.gain.setValueAtTime(0.0001, t0); g2.gain.exponentialRampToValueAtTime(pp[1], t0 + 0.004); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22 / pp[0] + 0.05); o.connect(g2); g2.connect(actx.destination); o.start(t0); o.stop(t0 + 0.4); } catch (e2) { /* fine */ } });
    }
    const tl = actx.currentTime + 0.05 + k * 0.15; try { const o = actx.createOscillator(), g2 = actx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(260, tl); o.frequency.exponentialRampToValueAtTime(140, tl + 0.12); g2.gain.setValueAtTime(0.05, tl); g2.gain.exponentialRampToValueAtTime(0.0001, tl + 0.2); o.connect(g2); g2.connect(actx.destination); o.start(tl); o.stop(tl + 0.22); } catch (e2) { /* fine */ }   // the soft thud at the bottom of the box
  };
  const bumpBook = (from, to) => {
    // count the total up in 我的功德 (and in the sample/me row of the book), with a little bump
    const steps = Math.min(24, Math.max(1, to - from)); let k = 0;
    const mine = document.getElementById('gdMine'), meRow = Array.from(document.querySelectorAll('#gdList .gdRow')).find((rw) => rw.querySelector('.r').textContent === '我');
    const tick = setInterval(() => {
      k++; const v = Math.round(from + (to - from) * k / steps);
      mine.textContent = mine.textContent.replace(/我的功德：\d+/, '我的功德：' + v);
      if (meRow) meRow.querySelector('.s').textContent = v + ' 香火';
      if (k >= steps) { clearInterval(tick); [mine, meRow].forEach((el) => { if (el) { el.classList.remove('bump'); void el.getBoundingClientRect(); el.classList.add('bump'); } }); }
    }, 45);
    mine.textContent = mine.textContent.replace(/我的功德：\d+/, '我的功德：' + from);
    if (meRow) meRow.querySelector('.s').textContent = from + ' 香火';
  };
  const goDonate = () => {
    toWorldLocal(gdBox, v3); const fx = v3.x, fz = v3.z + 0.42;
    const at = () => { me.rotation.y = Math.atan2(-(v3.z - me.position.z), v3.x - me.position.x); donate(); };
    if (Math.hypot(me.position.x - fx, me.position.z - fz) < 0.25) at(); else { walkTo(fx, fz, () => { toWorldLocal(gdBox, v3); at(); }); say('走到功德箱前。'); }
  };
  // ================= 茶 (崽 11-11): choose which tea before you drink, and pour more yourself from the pot =================
  const TEAS = [
    ['明前绿茶', 0xb9c46a, '明前绿茶，汤色嫩绿，一口豆香，清清爽爽。'],
    ['白茶', 0xe4cf8c, '白茶，汤色浅杏，淡淡的毫香，回口有一点蜜甜。'],
    ['武夷岩茶', 0xb0622a, '武夷岩茶，汤色橙红，焙火香里带一点岩石的韵。'],
    ['熟普洱', 0x5e2c16, '熟普洱，汤色红浓，醇厚温润，一口暖到胃里。'],
    ['桂花茶', 0xd9b04c, '桂花茶，花是院里桂树上收的，甜香一直到鼻尖。'],
  ];
  const myTeaTop = me.userData.fig.cup.children[1]; myTeaTop.material = myTeaTop.material.clone();
  const teaUI = document.getElementById('teaUI');
  let teaPick = -1;
  const pickTea = (k) => {
    teaPick = k; teaUI.classList.remove('on');
    myTeaTop.material.color.setHex(TEAS[k][1]).convertSRGBToLinear(); pourStream.material.color.copy(myTeaTop.material.color);
    const got = earn(1, 'tea', 60000);
    say(TEAS[k][2] + (got ? '（香火 +1）' : ''));
    player.sipAt = performance.now() - 4200;   // the first sip comes straight away
  };
  document.querySelectorAll('#tList button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); pickTea(+b.dataset.t); }));
  teaUI.addEventListener('click', () => teaUI.classList.remove('on'));
  // pouring: the pot lifts, tips toward a cup, a thin stream of tea, steam
  const pourStream = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 1, 6), new THREE.MeshBasicMaterial({ color: 0xb08a3a, transparent: true, opacity: 0 }));
  pourStream.material.userData.lin = 1; pourStream.visible = false; tea.add(pourStream);
  const potRest = pot.position.clone();
  let pour = null;
  const pourTea = () => {
    const at = () => { pour = { t: 0 }; say('提起茶壶，给杯子续上热茶。'); };
    if (player.pose === 'tea' || Math.hypot(me.position.x - TEA.x, me.position.z - TEA.z) < 0.5) at();
    else { walkTo(TEA.x, TEA.z, () => { me.rotation.y = Math.atan2(-(TEA_AT[1] - me.position.z), TEA_AT[0] - me.position.x); at(); }); say('走到茶桌边，给自己倒一杯。'); }
  };
  const stepPour = () => {
    if (!pour) return;
    const q = Math.min(1, ++pour.t / 150), lift = Math.sin(Math.min(1, q * 1.25) * Math.PI);
    pot.position.set(potRest.x + 0.1 * lift, potRest.y + 0.09 * lift, potRest.z + 0.04 * lift);
    pot.rotation.z = -0.95 * lift;
    const flowing = q > 0.25 && q < 0.7;
    pourStream.visible = flowing;
    if (flowing) {
      // from the lip of the tipped pot down into the cup at (0.22, 0.485, 0.1)
      const sx = pot.position.x + 0.07, sy = pot.position.y + 0.06, ex = 0.22, ey = 0.5, ez = 0.1;
      pourStream.position.set((sx + ex) / 2, (sy + ey) / 2, (pot.position.z + ez) / 2);
      pourStream.scale.set(1, Math.max(0.01, Math.hypot(sx - ex, sy - ey)), 1);
      pourStream.rotation.z = Math.atan2(ex - sx, sy - ey);
      pourStream.material.opacity = 0.85;
    }
    if (q >= 1) { pour = null; pot.position.copy(potRest); pot.rotation.z = 0; pourStream.visible = false; say(teaPick >= 0 ? TEAS[teaPick][0] + '续上了，热气一下子起来了。' : '茶续上了，热气一下子起来了。'); if (player.pose === 'tea') player.sipAt = performance.now() - 4200; }
  };
  // ================= 许愿树 (v0.3 r2): draw on a blank wooden tag (朱红/墨黑, undo, clear), and/or write a line; it hangs on the tree =================
  // kept on this phone through the storage wrapper: the last WISH_KEEP tags, each as a small JPEG data URL (≈8 KB; xhs setStorage allows 1 MB per key)
  const treeUI = document.getElementById('treeUI'), tInput = document.getElementById('tInput'), tPost = document.getElementById('tPost'), tPostRow = document.getElementById('tPostRow'), tPostNote = document.getElementById('tPostNote');
  const tCanvas = document.getElementById('tCanvas'), tcx = tCanvas.getContext('2d');
  const WISH_KEEP = 12;
  let myTags = [], strokes = [], penCur = null, penColor = '#b0281c', canPost = false;
  const FREE_ANCHORS = WISH_ANCHORS.filter((a, i) => i % 3 !== 1);
  const nextAnchor = (k) => { const a = FREE_ANCHORS[(k * 5 + 1) % FREE_ANCHORS.length].clone(), lap = Math.floor(k / FREE_ANCHORS.length); if (lap) { a.x += Math.cos(k * 2.1) * 0.09 * lap; a.z += Math.sin(k * 2.1) * 0.09 * lap; } return a; };
  const canComment = () => getBuild().then((b) => !!MT && typeof MT.interactionOpenApi === 'function' && atLeast(b, 9490), () => false);
  const saveTags = () => {
    let list = myTags.map((q) => ({ text: q.text, img: q.img }));
    while (list.length && JSON.stringify(list).length > 600000) list.shift();   // well inside the 1 MB per key
    store.set('wishTags', list);
  };
  storeReady.then(() => {
    const saved = store.get('wishTags');
    if (Array.isArray(saved)) saved.slice(-WISH_KEEP).forEach((w, k) => { if (w && (w.text || w.img)) myTags.push(hangTag(nextAnchor(k), { text: String(w.text || '').slice(0, 20), img: typeof w.img === 'string' && w.img.indexOf('data:image/') === 0 ? w.img : '' }, 100 + k, false)); });
  });
  // the drawing pad
  const redraw = () => {
    woodTag(tcx, 256, 512);
    tcx.lineCap = 'round'; tcx.lineJoin = 'round'; tcx.lineWidth = 9;
    strokes.forEach((st) => { tcx.strokeStyle = st.c; tcx.beginPath(); st.p.forEach((q, k) => (k ? tcx.lineTo(q[0], q[1]) : tcx.moveTo(q[0], q[1]))); if (st.p.length === 1) tcx.lineTo(st.p[0][0] + 0.1, st.p[0][1]); tcx.stroke(); });
  };
  const padXY = (e) => { const r = tCanvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 256, (e.clientY - r.top) / r.height * 512]; };
  tCanvas.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { tCanvas.setPointerCapture(e.pointerId); } catch (e2) { /* fine */ } penCur = { c: penColor, p: [padXY(e)] }; strokes.push(penCur); redraw(); updPost(); });
  tCanvas.addEventListener('pointermove', (e) => { if (!penCur) return; e.preventDefault(); const q = padXY(e), l = penCur.p[penCur.p.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 2) { penCur.p.push(q); tcx.strokeStyle = penCur.c; tcx.beginPath(); tcx.moveTo(l[0], l[1]); tcx.lineTo(q[0], q[1]); tcx.stroke(); } });
  ['pointerup', 'pointercancel'].forEach((ev) => tCanvas.addEventListener(ev, () => { penCur = null; }));
  tCanvas.addEventListener('click', (e) => e.stopPropagation());
  document.querySelectorAll('#treeUI .pen').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); penColor = b.dataset.c; document.querySelectorAll('#treeUI .pen').forEach((x2) => x2.classList.toggle('on', x2 === b)); }));
  document.getElementById('tUndo').addEventListener('click', (e) => { e.stopPropagation(); strokes.pop(); redraw(); updPost(); });
  document.getElementById('tClear').addEventListener('click', (e) => { e.stopPropagation(); strokes = []; redraw(); updPost(); });
  // the comment box only carries words: no words, no comment (and only where the container really has it, client 9.49+)
  const updPost = () => {
    const hasText = !!(tInput.value || '').trim();
    const ok = canPost && hasText;
    if (!ok) tPost.checked = false;
    tPost.disabled = !ok; tPostRow.classList.toggle('off', !ok);
    tPostNote.textContent = !canPost ? (MT ? '（需要新版小红书）' : '（在小红书里打开可用）') : !hasText ? '写一句话才能发到评论区' : tPost.checked ? '挂好后会打开评论区，并带上这句话；发不发由你在评论区确认。' : '';
  };
  const tCount = () => { document.getElementById('tCount').textContent = Array.from(tInput.value || '').length + '/20'; updPost(); };
  tInput.addEventListener('input', tCount);
  tInput.addEventListener('click', (e) => e.stopPropagation());
  tInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') tInput.blur(); });
  tPost.addEventListener('click', (e) => { e.stopPropagation(); updPost(); });
  tPostRow.addEventListener('click', (e) => e.stopPropagation());
  const openTree = () => {
    tInput.value = ''; strokes = []; redraw(); tPost.checked = false; canPost = false; tCount();
    canComment().then((ok) => { canPost = ok; updPost(); });
    treeUI.classList.add('on');
  };
  const goTree = () => {
    const at = () => { me.rotation.y = Math.atan2(-(WISHTREE[1] - me.position.z), WISHTREE[0] - me.position.x); openTree(); };
    if (Math.hypot(me.position.x - WISHTREE_FRONT[0], me.position.z - WISHTREE_FRONT[1]) < 0.35) at();
    else { walkTo(WISHTREE_FRONT[0], WISHTREE_FRONT[1], at); say('走到许愿树下。'); }
  };
  document.getElementById('tCancel').addEventListener('click', (e) => { e.stopPropagation(); treeUI.classList.remove('on'); tInput.blur(); });
  treeUI.addEventListener('click', (e) => { if (e.target === treeUI) { treeUI.classList.remove('on'); tInput.blur(); } });
  const exportTag = () => {   // the drawing, shrunk to 128 x 256 and saved as a small JPEG
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; c.getContext('2d').drawImage(tCanvas, 0, 0, 128, 256);
    return c.toDataURL('image/jpeg', 0.72);
  };
  document.getElementById('tHang').addEventListener('click', (e) => {
    e.stopPropagation();
    const text = Array.from((tInput.value || '').replace(/\s+/g, ' ').trim()).slice(0, 20).join('');
    if (!text && !strokes.length) { say('先在木牌上画一笔，或者写一句。'); return; }
    const post = tPost.checked && !tPost.disabled && !!text;
    const img = strokes.length ? exportTag() : '';
    treeUI.classList.remove('on'); tInput.blur();
    const k = myTags.length;
    const w = hangTag(nextAnchor(k), { text, img }, 100 + k, true);
    w.to = w.piv.position.clone(); w.from = me.position.clone(); w.from.y += 0.45; w.piv.position.copy(w.from);
    myTags.push(w);
    while (myTags.length > WISH_KEEP) { const old = myTags.shift(); world.remove(old.piv); wishTags.splice(wishTags.indexOf(old), 1); }
    saveTags();
    player.pose = 'strike'; player.poseT = 24;
    say(text ? '把写着「' + text + '」的木牌系上红绳，挂上枝头。' : '把画好的木牌系上红绳，挂上枝头。');
    if (post) setTimeout(() => {
      say('正在打开评论区……');
      try {
        Promise.resolve(MT.interactionOpenApi({ payload: { action: 'post_comment', content: '我在山中道观的许愿树上挂了一块木牌：「' + text + '」', miniToolSnapshotInfo: JSON.stringify({ page: 'wishtree' }) }, saveToAlbum: false }))
          .then((r) => { if (r && r.routed === false) say('评论区没打开，木牌已经挂好了。'); }, () => say('评论区没打开，木牌已经挂好了。'));
      } catch (e2) { say('评论区没打开，木牌已经挂好了。'); }
    }, 1800);
  });
  // tap a hanging tag to look at it up close
  const tagView = document.getElementById('tagView');
  const viewTag = (w) => {
    if (!w) return;
    document.getElementById('tagImg').src = w.img || (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const t4 = wishTagTex(w.text); c.getContext('2d').drawImage(t4.image, 0, 0); return c.toDataURL('image/png'); })();
    document.getElementById('tagText').textContent = w.text ? '「' + w.text + '」' : '';
    tagView.classList.add('on');
  };
  tagView.addEventListener('click', () => tagView.classList.remove('on'));
  // ================= 许愿井 (v0.3 r2): the old well by the lookout path, now with a windlass; toss a 太平通宝 in, 咚, rings, a soft glow =================
  // twelve quiet lines, gone through in turn before any comes back (no promises, just a word to take away)
  const WELL_LINES = ['心愿已落井底，静水深流。', '一枚铜钱，一圈涟漪，慢慢散开。', '井水很深，也很静。愿你心里也是。', '话不必说出口，水都听见了。', '涟漪散尽，井面又平了。', '放下一枚，脚步轻一点。', '水往低处，心往宽处。', '铜钱沉下去了，光还在水面上。', '一念清净，便是好时节。', '不急，井水也是一点一点满的。', '愿你今天也过得安安稳稳。', '山风过井口，带走一点心事。'];
  // the windlass (辘轳): two posts, a drum wound with rope, a crank handle
  {
    const wl = new THREE.Group(); well.add(wl);
    [-1, 1].forEach((sd) => { const p = rbox(0.06, 0.62, 0.06, 0.015, wood, sd * 0.42, 0.31, -0.02, wl); p.rotation.z = -sd * 0.04; });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.74, 14), wood); drum.rotation.z = Math.PI / 2; drum.position.set(0, 0.58, -0.02); wl.add(drum);
    for (let k = 0; k < 5; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 6, 14), ropeMat); r.rotation.y = Math.PI / 2; r.position.set(-0.18 + k * 0.06, 0.58, -0.02); wl.add(r); }
    const ax = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), bronze); ax.rotation.z = Math.PI / 2; ax.position.set(0.5, 0.58, -0.02); wl.add(ax);
    rbox(0.03, 0.16, 0.03, 0.008, wood, 0.57, 0.52, -0.02, wl);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 5), ropeMat); rope.position.set(0.06, 0.4, -0.02); wl.add(rope);
    wl.traverse((o) => { if (o.isMesh) { o.userData.tap = 'well'; o.castShadow = true; } });
  }
  const wellGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloGlowTex, color: 0xffe0a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  wellGlow.scale.set(0.9, 0.9, 1); wellGlow.position.set(0, 0.26, 0); wellGlow.visible = false; well.add(wellGlow);
  let wellGlowT = 0;
  const coinTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c9a050'; x.beginPath(); x.arc(32, 32, 31, 0, 7); x.fill(); x.strokeStyle = '#7a5a26'; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 27, 0, 7); x.stroke(); x.fillStyle = '#3a2a14'; x.fillRect(25, 25, 14, 14); x.fillStyle = '#5a3e18'; x.font = '12px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('太', 32, 14); x.fillText('平', 32, 51); x.fillText('通', 50, 32); x.fillText('宝', 14, 32); const t5 = new THREE.CanvasTexture(c); t5.encoding = THREE.sRGBEncoding; return t5; })();
  const wellUI = document.getElementById('wellUI'), wlInput = document.getElementById('wlInput'), wishChoose = document.getElementById('wishChoose');
  const wellCountText = () => { const n = store.get('wellCoins') || 0; document.getElementById('wlCount').textContent = n ? '已投入 ' + n + ' 枚铜钱' : ''; };
  const openWell = () => { wlInput.value = ''; wellCountText(); wellUI.classList.add('on'); };
  const goWell = () => {
    const front = [WELL[0] - 0.62, WELL[1] + 0.2];
    const at = () => { me.rotation.y = Math.atan2(-(WELL[1] - me.position.z), WELL[0] - me.position.x); openWell(); };
    if (Math.hypot(me.position.x - front[0], me.position.z - front[1]) < 0.3) at(); else { walkTo(front[0], front[1], at); say('走到许愿井边。'); }
  };
  const tossCoin = () => {
    const word = Array.from((wlInput.value || '').replace(/\s+/g, ' ').trim()).slice(0, 20).join('');
    wellUI.classList.remove('on'); wlInput.blur();
    if (pebble) return;
    me.rotation.y = Math.atan2(-(WELL[1] - me.position.z), WELL[0] - me.position.x);
    const cm = new THREE.MeshStandardMaterial({ map: coinTex, color: 0xffffff, metalness: 0.6, roughness: 0.35 }); cm.userData.lin = 1;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.005, 16), cm); world.add(m);
    const from = me.position.clone(); from.y += 0.32; const to = new THREE.Vector3(WELL[0], well.position.y + 0.2, WELL[1]);
    pebble = { m, from, to, t: 0, coin: true, word }; player.pose = 'strike'; player.poseT = 24;
    say(word ? '心里默念着「' + word + '」，把一枚太平通宝抛向井口——' : '默念心愿，把一枚太平通宝抛向井口——');
  };
  const coinLanded = (pb) => {
    const n = (store.get('wellCoins') || 0) + 1; store.set('wellCoins', n);
    const k = (store.get('wellLine') || 0) % WELL_LINES.length; store.set('wellLine', k + 1);
    wellGlow.visible = true; wellGlowT = 1;
    say('咚。' + WELL_LINES[k] + '（第 ' + n + ' 枚）');
  };
  document.getElementById('wlToss').addEventListener('click', (e) => { e.stopPropagation(); startAmbient(); tossCoin(); });
  document.getElementById('wlCancel').addEventListener('click', (e) => { e.stopPropagation(); wellUI.classList.remove('on'); wlInput.blur(); });
  wlInput.addEventListener('click', (e) => e.stopPropagation());
  wlInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') document.getElementById('wlToss').click(); });
  wellUI.addEventListener('click', (e) => { if (e.target === wellUI) { wellUI.classList.remove('on'); wlInput.blur(); } });
  // the 许愿 button asks first: the well or the tree
  document.getElementById('wcWell').addEventListener('click', (e) => { e.stopPropagation(); wishChoose.classList.remove('on'); goWell(); });
  document.getElementById('wcTree').addEventListener('click', (e) => { e.stopPropagation(); wishChoose.classList.remove('on'); goTree(); });
  wishChoose.addEventListener('click', (e) => { if (e.target === wishChoose || e.target.className === 'wcClose') wishChoose.classList.remove('on'); });
  const stepWellGlow = () => { if (!wellGlow.visible) return; wellGlowT -= 0.006; wellGlow.material.opacity = Math.max(0, Math.sin(Math.min(1, (1 - wellGlowT) * 4) * Math.PI / 2)) * Math.max(0, wellGlowT) * 0.7; if (wellGlowT <= 0) wellGlow.visible = false; };
  // ================= 斋堂 · 诚信小卖部 (崽 11-15): the cards, eating, buying =================
  // One paper card (#zsUI, built here so the page shell stays as it is) shows three things: today's menu, the 斋饭图鉴, the stall.
  const sayLong = (text, ms) => { say(text); clearTimeout(capTimer); capTimer = setTimeout(() => caption.classList.remove('on'), ms || 6500); };
  const spend = (n) => { store.set('xianghuo', Math.max(0, (store.get('xianghuo') || 0) - n)); showXH(); if (xhPop) { xhPop.textContent = '−' + n + ' 香火'; xhPop.classList.remove('go'); void xhPop.getBoundingClientRect(); xhPop.classList.add('go'); } };
  const GOODS = [
    { id: 'water', n: '矿泉水', s: '矿泉水', d: '山泉水灌的，凉丝丝', p: 2, k: 'drink', line: '拧开喝一口。山泉水灌的，凉丝丝。' },
    { id: 'suanmei', n: '酸梅汤', s: '酸梅汤', d: '观里自己熬的，乌梅山楂陈皮', p: 4, k: 'drink', line: '酸梅汤是观里自己熬的，乌梅、山楂、陈皮，酸得人眯眼睛。' },
    { id: 'bingun', n: '绿豆冰棍', s: '绿豆冰棍', d: '咬一口全是豆沙', p: 3, k: 'drink', line: '绿豆冰棍，咬一口全是豆沙，冰得牙一酸。' },
    { id: 'cola', n: '可乐', s: '可乐', d: '在道观里喝，气泡一样足', p: 5, k: 'drink', line: '“呲”的一声。在道观里喝可乐，气泡一样足。' },
    { id: 'xueli', n: '冰糖雪梨', s: '冰糖雪梨', d: '梨肉炖得透明，润嗓子', p: 6, k: 'drink', line: '冰糖雪梨，梨肉炖得透明，一路润到嗓子眼里。' },
    { id: 'americano', n: '冰美式', s: '冰美式', d: '早课前来一杯，提神', p: 8, k: 'drink', line: '冰美式，苦得人一下子清醒。早课前来一杯的师兄不少。' },
    { id: 'latte', n: '热拿铁', s: '热拿铁', d: '捧在手里暖暖的', p: 10, k: 'drink', line: '热拿铁捧在手里暖暖的，奶泡上不知是谁拉了一朵祥云。' },
    { id: 'milktea', n: '珍珠奶茶', s: '珍珠奶茶', d: '珍珠一颗一颗滚上来', p: 12, k: 'drink', line: '珍珠奶茶，吸管一戳，珍珠一颗一颗滚上来。福生无量。' },
    { id: 'catcan', n: '金枪鱼猫罐头', s: '猫罐头', d: '收进袖子，喂猫时开一罐放在碗边', p: 6, k: 'pet', who: 'cat', give: '开了一罐金枪鱼罐头，放在猫碗旁边，里面是一整块肉酱。' },
    { id: 'dogcan', n: '狗罐头', s: '狗罐头', d: '收进袖子，喂狗时开一罐放在碗边', p: 6, k: 'pet', who: 'dog', give: '开了一罐狗罐头，放在狗碗旁边，里面是一整块肉酱。' },
    { id: 'chew', n: '狗咬胶', s: '咬胶', d: '收进袖子，喂狗时搁在碗上', p: 3, k: 'pet', who: 'dog', give: '把一根咬胶搁在狗碗上。' },
    { id: 'donggan', n: '冻干', s: '冻干', p: 8, k: 'pet', who: 'both', give: '抓了一把冻干撒进碗里。', d: '猫狗都爱吃，喂哪个都行' },
    { id: 'goatmilk', n: '宠物羊奶', s: '羊奶', p: 3, k: 'pet', who: 'both', give: '撕开一袋羊奶，淋在粮上。', d: '猫狗都能喝，喂哪个都行' },   // (11-16: takes 猫条's slot and price)
    { id: 'umb', n: '雨伞', s: '雨伞', p: 10, k: 'own', d: '油纸伞，下雨天在外面自己撑开' },
    { id: 'fu', n: '平安符', s: '平安符', p: 30, k: 'own', d: '红布小符，系在腰间' },
  ];
  const own = { umb: ZHAI_OPEN && !!store.get('umb'), fu: ZHAI_OPEN && !!store.get('fu') };
  storeReady.then(() => { own.umb = ZHAI_OPEN && !!store.get('umb'); own.fu = ZHAI_OPEN && !!store.get('fu'); });
  // (11-16 山中自在柜) the panel is the machine Ada chose: lemon-yellow body with a few small white paw prints, no awning; the name sits on
  // the body, under it a dark glass with the fifteen cards (the painted products are the picture, code small in the corner), the dark
  // strip with what you picked and the 投香火 key, then the pickup door.
  const VM_PAW = (rot) => 'url(\"data:image/svg+xml;charset=utf8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cg fill=%27%23fff%27 transform=%27rotate(' + rot + ' 12 12)%27%3E%3Cellipse cx=%2712%27 cy=%2716.2%27 rx=%275.4%27 ry=%274.3%27/%3E%3Ccircle cx=%275.4%27 cy=%2710.8%27 r=%272.2%27/%3E%3Ccircle cx=%279.5%27 cy=%276.6%27 r=%272.3%27/%3E%3Ccircle cx=%2714.5%27 cy=%276.6%27 r=%272.3%27/%3E%3Ccircle cx=%2718.6%27 cy=%2710.8%27 r=%272.2%27/%3E%3C/g%3E%3C/svg%3E\")';
  const zsStyle = document.createElement('style');
  zsStyle.textContent = '#zsUI{position:fixed;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;justify-content:center;background:rgba(22,26,32,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;pointer-events:none;transition:opacity .35s;z-index:21}'
    + '#zsUI.on{opacity:1;pointer-events:auto}'
    + '.zsBook{width:86vw;max-width:340px;max-height:80vh;display:flex;flex-direction:column;box-sizing:border-box;background:#f2f0e8;border:1px solid #a3ada4;border-radius:6px;box-shadow:0 12px 40px rgba(0,0,0,.35);padding:20px 18px 14px;color:#2b2a26}'
    + '.zsHead{text-align:center;border-bottom:1px solid #cfd4cc;padding-bottom:10px}'
    + '.zsTitle{font-size:22px;letter-spacing:.3em;color:#4f6b5e}'
    + '.zsSub{font-size:12px;color:#7d867f;margin-top:6px;line-height:1.5}'
    + '#zsList{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;margin-top:4px;min-height:60px}'
    + '.zsRow{display:flex;align-items:center;width:100%;box-sizing:border-box;border:0;border-bottom:1px dashed #cfd4cc;background:none;padding:10px 4px;font-family:inherit;font-size:16px;color:#2b2a26;text-align:left;cursor:pointer}'
    + '.zsRow .n{flex:1;letter-spacing:.06em}'
    + '.zsRow .d{display:block;font-size:11px;color:#8a8a80;margin-top:3px;letter-spacing:0}'
    + '.zsRow .p{color:#b8742e;font-size:14px;white-space:nowrap;margin-left:8px}'
    + '.zsRow .tg{display:inline-block;font-style:normal;font-size:10px;color:#f2f0e8;background:#8a3a2a;border-radius:3px;padding:1px 4px;margin-left:6px;vertical-align:2px;letter-spacing:.1em}'
    + '.zsRow .own{font-style:normal;font-size:11px;color:#4f6b5e;margin-left:6px}'
    + '.zsSeal{display:inline-block;width:24px;height:24px;line-height:23px;text-align:center;box-sizing:border-box;border:1.5px solid #4f6b5e;border-radius:4px;color:#4f6b5e;font-size:13px;margin-left:8px;-webkit-transform:rotate(-8deg);transform:rotate(-8deg);flex:none}'
    + '.zsSeal.no{border:1px dashed #cfd4cc;color:transparent;-webkit-transform:none;transform:none}'
    + '.zsSec{font-size:12px;color:#4f6b5e;letter-spacing:.3em;margin:12px 0 0;text-align:center}'
    + '#zsFoot{font-size:12px;color:#5c5c55;text-align:center;line-height:1.6;margin-top:8px;min-height:19px}'
    + '.zsBtns{display:flex;justify-content:center;margin-top:10px}'
    + '.zsBtns button{border:1px solid #a3ada4;border-radius:16px;background:#ebe8de;color:#4f6b5e;font-size:13px;padding:8px 16px;font-family:inherit;letter-spacing:.08em;margin:0 5px;cursor:pointer}'
    + '.zsBtns #zsClose{background:#4f6b5e;color:#f3efe2;border-color:#4f6b5e}'
    + '.zsGrid{display:flex;flex-wrap:wrap;margin-top:6px}'
    + '.zsCell{width:33.33%;box-sizing:border-box;padding:8px 1px 7px;text-align:center;font-size:12px;line-height:1.4;min-height:76px;white-space:nowrap;color:#2b2a26}'
    + '.zsCell .ic{display:block;position:relative;width:44px;height:44px;margin:0 auto 4px;color:#4f6b5e}'
    + '.zsCell .ic svg{display:block;width:44px;height:44px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}'
    + '.zsCell .ic svg .f{fill:currentColor;stroke:none}'
    + '.zsCell .ic i{position:absolute;right:-9px;top:-3px;width:15px;height:15px;line-height:15px;border-radius:3px;background:#b5402f;color:#f6efe0;font-style:normal;font-size:10px;text-align:center;-webkit-transform:rotate(-9deg);transform:rotate(-9deg);box-shadow:0 0 0 1px rgba(181,64,47,.25)}'
    + '.zsCell.no{color:#a3a69e}.zsCell.no .ic{color:#8f958c;opacity:.42}'
    + '@media (max-height:600px){.zsCell{padding:5px 1px 4px;min-height:0}.zsCell .ic,.zsCell .ic svg{width:36px;height:36px}.zsCell .ic{margin-bottom:2px}}'   // (a 320x568 phone: all four rows without scrolling)
    + '.zsBook.vm{position:relative;border:0;border-radius:18px;padding:12px 10px 10px;color:#2b2a26;max-height:94vh;width:90vw;max-width:356px;box-shadow:0 14px 44px rgba(0,0,0,.45),inset 0 -5px 0 rgba(190,150,0,.28),inset 0 2px 0 rgba(255,255,255,.5);background:#fde352;background:' + VM_PAW(-20) + ' 47% 9px/15px no-repeat,' + VM_PAW(16) + ' 56% 24px/11px no-repeat,' + VM_PAW(-14) + ' left 9% bottom 66px/17px no-repeat,' + VM_PAW(22) + ' left 5% bottom 46px/11px no-repeat,' + VM_PAW(18) + ' right 8% bottom 62px/16px no-repeat,' + VM_PAW(-24) + ' right 6% bottom 14px/12px no-repeat,' + VM_PAW(12) + ' left 8% bottom 13px/13px no-repeat,#fde352}'
    + '.zsBook.vm .zsHead{position:relative;text-align:left;border:0;padding:0 4px 9px}'
    + '.zsBook.vm .zsTitle{font-size:19px;letter-spacing:.14em;color:#4a3608}'
    + '.zsBook.vm .zsSub{color:#7a5d0c;font-size:10px;margin-top:2px;letter-spacing:.02em;line-height:1.4}'
    + '.vmXh{position:absolute;right:2px;top:3px;background:#fffdf2;border-radius:13px;padding:3px 10px;font-size:12px;color:#8a5a12;box-shadow:0 1px 0 rgba(160,120,0,.35)}'
    + '.vmXh b{font-weight:normal;font-size:16px;color:#b8641e;margin-left:4px}'
    + '.zsBook.vm #zsList{background:#22262c;border-radius:13px;margin-top:0;padding:6px 4px 0;min-height:150px;box-shadow:inset 0 2px 6px rgba(0,0,0,.6),0 0 0 2px rgba(255,255,255,.55)}'
    + '.vmRow{display:flex}'
    + '.vmSlot{flex:1 1 0;min-width:0;position:relative;margin:0 2px 5px;border:0;border-radius:9px;background:#fbf7ea;padding:7px 0 4px;font-family:inherit;color:#2b2a26;text-align:center;cursor:pointer;-webkit-tap-highlight-color:transparent}'
    + '.vmSlot img{display:block;width:50px;height:50px;margin:0 auto 1px}'
    + '.vmSlot .no{position:absolute;left:3px;top:1px;font-style:normal;font-size:8px;line-height:11px;color:#a39c86;letter-spacing:.02em}'
    + '.vmSlot .nm{display:block;font-size:10px;line-height:14px;white-space:nowrap;color:#3d3a30;letter-spacing:-.01em}'
    + '.vmSlot .tag{display:block;font-size:9px;line-height:14px;white-space:nowrap;color:#a8842a}'
    + '.vmSlot .tag b{color:#b8641e;font-weight:normal;font-size:12px;margin-right:2px}'
    + '.vmSlot.sel{background:#fffdf4;box-shadow:0 0 0 2.5px #ffd21f,0 0 10px rgba(255,214,40,.55)}'
    + '.vmSlot .bd{position:absolute;top:1px;right:1px;font-style:normal;font-size:9px;line-height:13px;background:#4f6b5e;color:#f3efe2;border-radius:7px;padding:0 4px;white-space:nowrap}'
    + '.vmSlot.has img{opacity:.35}'
    + '.vmCtl{position:-webkit-sticky;position:sticky;bottom:0;z-index:2;display:flex;align-items:stretch;margin:0 -4px;padding:6px 8px 8px;background:#22262c;border-top:1px solid #3a4048;border-radius:0 0 13px 13px}'
    + '.vmLed{flex:1;min-width:0;box-sizing:border-box;padding:1px 2px;font-size:11px;line-height:1.45;color:#b9c0c6;min-height:46px;text-align:left}'
    + '.vmLed b{display:block;font-weight:normal;font-size:14px;color:#ffe98a;letter-spacing:.03em}'
    + '#vmPay{flex:none;margin-left:6px;width:76px;border:0;border-radius:10px;background:#fde352;color:#4a3608;font-family:inherit;font-size:15px;letter-spacing:.1em;cursor:pointer;padding:0;box-shadow:0 2px 0 #b8960a}'
    + '#vmPay[disabled]{background:#3f454d;color:#8b929a;box-shadow:none}'
    + '.zsBook.vm #zsFoot{margin-top:0;min-height:0}'
    + '.vmTray{position:relative;height:44px;margin:9px auto 0;width:56%;background:#22262c;border:3px solid #fffdf2;border-radius:10px;overflow:hidden;box-shadow:inset 0 8px 10px rgba(0,0,0,.55)}'
    + '.vmTray:before{content:"取 货 口";position:absolute;left:0;right:0;top:12px;text-align:center;font-size:11px;color:#6f757d}'
    + '.vmTray img{position:absolute;left:50%;bottom:-2px;width:42px;height:42px;margin-left:-21px}'
    + '.vmTray img.land{-webkit-animation:vmLand .38s ease-out;animation:vmLand .38s ease-out}'
    + '.vmDong{position:absolute;left:70%;top:7px;font-size:19px;color:#fde352;opacity:0}'
    + '.vmDong.go{-webkit-animation:vmDong .8s ease-out;animation:vmDong .8s ease-out}'
    + '.vmFly{position:absolute;z-index:3;width:50px;height:50px;pointer-events:none;-webkit-transition:-webkit-transform .5s cubic-bezier(.6,0,.9,.5);transition:transform .5s cubic-bezier(.6,0,.9,.5)}'
    + '@-webkit-keyframes vmLand{0%{-webkit-transform:translateY(-12px) rotate(-14deg)}50%{-webkit-transform:translateY(0) rotate(4deg)}72%{-webkit-transform:translateY(-4px)}100%{-webkit-transform:none}}'
    + '@keyframes vmLand{0%{transform:translateY(-12px) rotate(-14deg)}50%{transform:translateY(0) rotate(4deg)}72%{transform:translateY(-4px)}100%{transform:none}}'
    + '@-webkit-keyframes vmDong{0%{opacity:0;-webkit-transform:scale(.4)}22%{opacity:1;-webkit-transform:scale(1.3) rotate(-9deg)}70%{opacity:1}100%{opacity:0;-webkit-transform:translateY(-7px)}}'
    + '@keyframes vmDong{0%{opacity:0;transform:scale(.4)}22%{opacity:1;transform:scale(1.3) rotate(-9deg)}70%{opacity:1}100%{opacity:0;transform:translateY(-7px)}}'
    + '.zsBook.vm .zsBtns{margin-top:8px}'
    + '@media (max-width:350px){.vmSlot img,.vmFly{width:44px;height:44px}.zsBook.vm .zsTitle{font-size:17px}}'
    + '@media (max-height:600px){.vmSlot{padding-top:6px}.vmSlot img,.vmFly{width:40px;height:40px}.zsBook.vm{padding-top:10px}.vmLed{min-height:42px}.vmTray{height:38px;margin-top:7px}.vmTray:before{top:9px}.zsBook.vm .zsBtns{margin-top:6px}}'
    + '.zsBook.vm .zsBtns #zsClose{background:#fffdf2;border-color:#d9b112;color:#6a5210;padding:5px 20px}';
  document.head.appendChild(zsStyle);
  const zsUI = document.createElement('div'); zsUI.id = 'zsUI';
  zsUI.innerHTML = '<div class="zsBook"><div class="zsHead"><div class="zsTitle" id="zsTitle"></div><div class="zsSub" id="zsSub"></div></div><div id="zsList"></div><div id="zsFoot"></div><div class="zsBtns"><button id="zsAlt"></button><button id="zsClose">合上</button></div></div>';
  document.body.appendChild(zsUI);
  let zsView = null, zsNote = '';
  // ---- the vending machine's panel (崽 11-15 晚): not a list any more but the machine's own touchscreen, in a black bezel on
  // the yellow body — your 香火 at the top, three rows of five, each a little drawing with its slot code (A1..C5) and price.
  // Tap one, press 投香火, the thing drops into the pickup door under the screen with a 咚, and you take it from the door. Icons are drawn once on small canvases and kept as data URLs.
  const VM_ROWS = [['water', 'cola', 'suanmei', 'xueli', 'bingun'], ['americano', 'latte', 'milktea', 'umb', 'fu'], ['catcan', 'dogcan', 'chew', 'donggan', 'goatmilk']];
  const VM_NO = {}; VM_ROWS.forEach((row, r) => row.forEach((id, c) => { VM_NO[id] = 'ABC'[r] + (c + 1); }));
  // (11-16) the pictures are our own watercolour products: taoist-tex/zz-<name>.webp, 128px cutouts made by mkzizai.py from
  // store-art/shop/zizai-icons/<name>.png. VM_ART says which picture each slot shows. To change one: put the new png in that
  // folder, run `python3 mkzizai.py <name>`, and point the slot at it here.
  const VM_ART = {
    water: 'water', cola: 'cola', suanmei: 'suanmei', xueli: 'pear', bingun: 'mungbean',
    americano: 'americano', latte: 'latte', milktea: 'boba', umb: 'umbrella', fu: 'fu',
    catcan: 'catcan', dogcan: 'dogcan', chew: 'chew', donggan: 'freezedried', goatmilk: 'goatmilk',   // (11-19 catcan/dogcan: the MIAO tins, blue / orange)
  };
  const vmIcon = (id) => 'taoist-tex/zz-' + VM_ART[id] + '.webp';
  const vmPre = {};
  let vmSel = null, vmBusy = false, vendTake = null;
  const vmThunk = () => {
    try {
      if (!amb.on || amb.muted) return;
      const now = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(190, now); o.frequency.exponentialRampToValueAtTime(64, now + 0.17);
      g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.5, now + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      o.connect(g); g.connect(amb.master); o.start(now); o.stop(now + 0.28);
    } catch (e2) { /* no sound, no matter */ }
  };
  const vmHTML = (xh, bag) => {
    const q = vmSel ? GOODS.find((g) => g.id === vmSel) : null;
    const shelf = VM_ROWS.map((row) => '<div class="vmRow">' + row.map((id) => {
      const g = GOODS.find((k) => k.id === id), has = g.k === 'own' && own[id], n = g.k === 'pet' ? bag[id] || 0 : 0;
      return '<button class="vmSlot' + (vmSel === id ? ' sel' : '') + (has ? ' has' : '') + '" data-slot="' + id + '"><i class="no">' + VM_NO[id] + '</i><img src="' + vmIcon(id) + '" alt="">' + (has ? '<i class="bd">已有</i>' : n ? '<i class="bd">袖里' + n + '</i>' : '') + '<span class="nm">' + g.s + '</span><span class="tag"><b>' + g.p + '</b>香火</span></button>';
    }).join('') + '</div>').join('');
    const led = zsNote ? '<b>' + (q ? VM_NO[q.id] + ' ' + q.n : '山中自在柜') + '</b>' + zsNote : q ? '<b>' + VM_NO[q.id] + ' ' + q.n + ' · ' + q.p + ' 香火</b>' + (q.d || '') : '<b>请选货</b>点一样看看，再按“投香火”。';
    return [shelf + '<div class="vmCtl"><div class="vmLed">' + led + '</div><button id="vmPay"' + (q && !vmBusy ? '' : ' disabled') + '>投香火</button></div>', '<div class="vmTray" id="vmTray"><span class="vmDong" id="vmDong">咚</span></div>'];
  };
  // the purchase is made (香火 spent, things stored) the moment you press; what you see next is the drop, then you bending to the flap
  const vmBuy = () => {
    if (vmBusy || !vmSel) return;
    const id = vmSel; if (buyGood(id, true) !== 'ok') return;
    vmBusy = true; zsRender();
    const book = zsUI.firstChild, from = zsUI.querySelector('.vmSlot.sel img'), tray = document.getElementById('vmTray'), dong = document.getElementById('vmDong');
    if (from && tray) {
      const b = book.getBoundingClientRect(), a = from.getBoundingClientRect(), c = tray.getBoundingClientRect(), fly = document.createElement('img');
      fly.src = vmIcon(id); fly.className = 'vmFly'; fly.style.left = (a.left - b.left) + 'px'; fly.style.top = (a.top - b.top) + 'px'; book.appendChild(fly);
      from.style.visibility = 'hidden';
      void fly.getBoundingClientRect();
      fly.style.transform = fly.style.webkitTransform = 'translate(' + (c.left + c.width / 2 - a.left - a.width / 2) + 'px,' + (c.bottom - a.bottom - 2) + 'px) rotate(' + (Math.random() < 0.5 ? -24 : 24) + 'deg)';
      setTimeout(() => { if (fly.parentNode) fly.parentNode.removeChild(fly); if (!vmBusy) return; const im = document.createElement('img'); im.src = vmIcon(id); im.className = 'land'; tray.appendChild(im); if (dong) dong.classList.add('go'); vmThunk(); }, 520);
    }
    setTimeout(() => { if (vmBusy) zsCloseUI(); }, 1500);
  };
  const zhaiGot = () => (store.get('zhai') || []).filter((q) => DISH[q]);
  // 斋饭图鉴 (崽 11-16: like a menu): one small line drawing per dish, 40x40, a handful of round-capped strokes in the seal's pine
  // green. Not eaten yet = the same drawing in pale grey; eaten = green, with a little red 尝 seal on its corner.
  const ICON_BOWL = '<path d="M6 21h28"/><path d="M8 21c.6 6.6 4.6 10.5 12 10.5S31.4 27.6 32 21"/><path d="M15.5 34.5h9"/>';
  const DISH_ICON = {
    zhou: ICON_BOWL + '<path d="M15.5 16c-2-2.4 2-3.8 0-6.6"/><path d="M24.5 16c-2-2.4 2-3.8 0-6.6"/>',
    mantou: '<path d="M3 31c0-6.2 3-9.6 7.2-9.6s7.2 3.4 7.2 9.6z"/><path d="M13.6 22.6c1.2-2.5 3.1-3.8 5.3-3.8 4 0 6.7 3.4 6.7 9.4V31h-8.2"/><path d="M28.6 20.5h8.4l-1 10.5h-6.4z"/><path d="M32.8 16.6c-1.2-1.5 1.2-2.5 0-4.2"/>',
    mian: ICON_BOWL + '<path d="M12 24.6c2-1.5 4 1.5 6 0s4 1.5 6 0 3 .9 4.2 .3"/><path d="M14.5 28c1.8-1.2 3.6 1.2 5.5 0s3.6 1 5.2 .2"/><path d="M21.5 20.5 32 6.5"/><path d="M25.5 20.5 35.5 8.5"/>',
    bao: '<path d="M5 31.5c0-9 6-15.5 15-15.5s15 6.5 15 15.5z"/><path d="M20 16c-1 3-3.6 5.2-7 6.6"/><path d="M20 16v7.2"/><path d="M20 16c1 3 3.6 5.2 7 6.6"/><path d="M17.8 13.6c.8-2.4 3.6-2.4 4.4 0"/>',
    caifan: ICON_BOWL + '<path d="M10.5 20.5c1.4-4.6 5-6.8 9.5-6.8s8.1 2.2 9.5 6.8"/><path d="M14.5 18.5c1.8-4 5.5-5.8 10.5-5.3-1.2 4-4.8 6.3-10.5 5.3z"/><path d="M15.5 18.2l7.5-3.8"/>',
    taocan: '<rect x="5" y="8" width="30" height="24" rx="4"/><path d="M18.5 8v24"/><path d="M18.5 20h16.5"/><circle cx="11.7" cy="20" r="3.6"/><path d="M23 14.2h7"/><path d="M23.5 26h6"/>',
    luohan: ICON_BOWL + '<path d="M8.5 15.2c0-4.2 2.6-6.7 6.2-6.7s6.2 2.5 6.2 6.7z"/><path d="M14.7 15.2V21"/><rect x="24" y="12.5" width="8" height="8" rx="1"/>',
    sue: '<path d="M12 13h17.5a7 7 0 0 1 0 14H12"/><ellipse cx="12" cy="20" rx="4.6" ry="7"/><path d="M12.2 16.6c-1.5 0-2.3 1.5-2.3 3.4 0 1.7.8 2.9 2 2.9 1 0 1.6-1 1.6-2.2"/><path d="M20.5 13.5c1.4 2.2 1.4 10.8 0 13"/><path d="M27 13.5c1.4 2.2 1.4 10.8 0 13"/>',
    ou: '<circle cx="20" cy="20" r="13.5"/><circle cx="20" cy="20" r="1.7"/><circle cx="20" cy="12.4" r="2.3"/><circle cx="26.6" cy="16.2" r="2.3"/><circle cx="26.6" cy="23.8" r="2.3"/><circle cx="20" cy="27.6" r="2.3"/><circle cx="13.4" cy="23.8" r="2.3"/><circle cx="13.4" cy="16.2" r="2.3"/>',
    babao: '<path d="M9.5 24c0-8 4.3-13 10.5-13s10.5 5 10.5 13"/><path d="M4 24h32"/><path d="M8 24c1 4.2 4.5 6.5 12 6.5s11-2.3 12-6.5"/><circle class="f" cx="20" cy="15" r="1.3"/><circle class="f" cx="15.2" cy="19.5" r="1.3"/><circle class="f" cx="24.8" cy="19.5" r="1.3"/><circle class="f" cx="20" cy="20.8" r="1.3"/>',
    yuanzi: ICON_BOWL + '<circle cx="13.5" cy="17.3" r="3"/><circle cx="20.3" cy="15.8" r="3"/><circle cx="27" cy="17.3" r="3"/><circle class="f" cx="16.5" cy="10.5" r="1"/><circle class="f" cx="24.5" cy="9.5" r="1"/>',
    jiaozi: '<path d="M3 31c1-6.8 4.8-10.3 9.7-10.3S21 24.2 22 31z"/><path d="M8.3 25.2l1 1.9M12.6 23.6v2.2M17 25.2l-1 1.9"/><path d="M14 19.5c1-5.8 4.3-8.7 8.5-8.7s7.5 2.9 8.5 8.7z"/><path d="M19.7 14.6l.7 1.8M22.5 13.5v2M25.3 14.6l-.7 1.8"/><path d="M25.5 28.7c0-3.3 2.1-5.2 5.2-5.2s5.2 1.9 5.2 5.2z"/><path d="M30.7 28.7v4.8"/>',
  };
  const dishIcon = (id) => '<svg viewBox="0 0 40 40" aria-hidden="true">' + (DISH_ICON[id] || ICON_BOWL) + '</svg>';
  const zsRender = () => {
    const xh = store.get('xianghuo') || 0, T = document.getElementById('zsTitle'), S2 = document.getElementById('zsSub'), L = document.getElementById('zsList'), F = document.getElementById('zsFoot'), A = document.getElementById('zsAlt');
    const got = zhaiGot();
    zsUI.firstChild.classList.toggle('vm', zsView === 'shop');
    if (zsView === 'menu') {
      const m = menuOf(bjDay());
      T.textContent = '今 日 斋 饭'; S2.textContent = '一天四样，明日换新 · 手上香火 ' + xh;
      L.innerHTML = m.ids.map((id, i) => '<button class="zsRow" data-eat="' + i + '"><span class="n">' + DISH[id].n + (i === 3 ? '<i class="tg">今日特供</i>' : '') + '<span class="d">' + dishDesc(id, m) + '</span></span><span class="p">' + DISH[id].p + ' 香火</span><span class="zsSeal' + (got.indexOf(id) < 0 ? ' no' : '') + '">' + DISH[id].s + '</span></button>').join('');
      F.textContent = zsNote || '点一样，到窗口取了，坐下慢慢吃。'; A.style.display = ''; A.textContent = '斋饭图鉴 ' + got.length + '/' + DISH_ALL.length;
    } else if (zsView === 'book') {
      T.textContent = '斋 饭 图 鉴'; S2.textContent = '吃过一样，盖一枚朱印 · ' + got.length + '/' + DISH_ALL.length;
      L.innerHTML = '<div class="zsGrid">' + DISH_ALL.map((id) => { const has = got.indexOf(id) >= 0; return '<div class="zsCell' + (has ? '' : ' no') + '" data-dish="' + id + '"><span class="ic">' + dishIcon(id) + (has ? '<i>尝</i>' : '') + '</span>' + DISH[id].n + '</div>'; }).join('') + '</div>';
      F.textContent = got.length >= DISH_ALL.length ? '十二样斋饭都尝过了。灶上的师兄说：以后你来，多给你盛半勺。' : '还有 ' + (DISH_ALL.length - got.length) + ' 样没尝过。菜单一天一换，特供六天一轮。';
      A.style.display = ''; A.textContent = '今日斋饭';
    } else {
      const hh = vmHTML(xh, store.get('bag') || {}), top = L.scrollTop;
      T.textContent = '山中自在柜'; S2.innerHTML = '自取 · 投香火 · 山里没人看柜<span class="vmXh">香火<b>' + xh + '</b></span>';
      L.innerHTML = hh[0]; L.scrollTop = top; F.innerHTML = hh[1]; A.style.display = 'none';
    }
  };
  const zsOpen = (view) => { if (!ZHAI_OPEN) return; zsView = view; zsNote = ''; vmSel = null; vmBusy = false; zsRender(); document.getElementById('zsList').scrollTop = 0; zsUI.classList.add('on'); };
  const zsCloseUI = () => { zsUI.classList.remove('on'); vmBusy = false; if (vendTake && !vendTake.go) { vendTake.go = true; if (near(SHOP_STAND[0], SHOP_STAND[1], 0.4) && !player.to) me.rotation.y = Math.PI; } };
  zsUI.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!b) { if (e.target === zsUI) zsCloseUI(); return; }
    startAmbient();
    if (b.id === 'zsClose') { zsCloseUI(); return; }
    if (b.id === 'zsAlt') { zsNote = ''; zsView = zsView === 'menu' ? 'book' : 'menu'; zsRender(); return; }
    if (b.dataset.eat != null) orderDish(+b.dataset.eat);
    else if (b.dataset.slot) { if (!vmBusy) { vmSel = b.dataset.slot; zsNote = ''; zsRender(); } }
    else if (b.id === 'vmPay') vmBuy();
  });
  // ---- eating in the 斋堂. The building stays solid for ordinary walking; from the door you are walked in by hand: to the
  // window for your bowl, round the table end onto the bench, and (when you tap somewhere else, or push the stick) back out
  // the same way. dine.phase: in -> serve -> seat -> eat -> rest, and out from any of them.
  let dine = null, npcDiner = null;
  const ZW = (lx, lz) => [ZT[0] + lx, ZT[1] + lz];
  const ZSEAT = { x: ZT[0] + 0.66, z: ZT[1] - 0.33, y: ZT_H + 0.243, ry: -Math.PI / 2 }, ZNPC = { x: ZT[0] - 0.8, z: ZT[1] - 0.33, y: ZT_H + 0.243, ry: -Math.PI / 2 };
  const zFloor = (z) => { const lz = z - ZT[1]; return ZT_H + (lz < 0.76 ? 0.12 : lz < 0.96 ? 0.08 : 0); };
  const stepTo = (g, q, sp) => { const dx = q[0] - g.position.x, dz = q[1] - g.position.z, d = Math.hypot(dx, dz); if (d <= sp) { g.position.x = q[0]; g.position.z = q[1]; return true; } g.position.x += dx / d * sp; g.position.z += dz / d * sp; g.rotation.y = Math.atan2(-dz, dx); return false; };
  const dineMoving = () => !!dine && !dine.rise && (dine.phase === 'in' || dine.phase === 'seat' || dine.phase === 'out');
  // getting up from the bench (崽 11-16: he came out still cross-legged, gliding): whoever leaves a seat stays where he is until the
  // sitting pose has eased out (legs uncrossed, robe full length, down from bench height to the floor), and only then walks.
  const riseDone = (g, D, seatY) => {
    const sit = g.userData.fig.a.sit, fl = zFloor(g.position.z);
    if (sit < 0.06 || ++D.rise > 45) { D.rise = 0; g.position.y = fl; return true; }
    g.position.y = fl + (seatY - fl) * sit; return false;
  };
  // head down to the bowl, a chew or two, up again (the same idea as the pets' stepEat): added on top of the pose each frame
  const dipFig = (g, d) => { const f = g.userData.fig, chew = d > 0.8 ? Math.sin(t * 0.55) * 0.05 : 0; f.headG.rotation.z -= 0.42 * d + chew; f.body.rotation.z -= 0.13 * d; f.arms.forEach((sh) => { sh.rotation.z += 0.45 * d; }); };
  const mealClear = () => { mealSlot.children.slice().forEach((c) => { mealSlot.remove(c); c.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }); };
  const mealEat = (p) => {
    const d = mealSlot.children[0]; if (!d) return;
    const e = d.userData.eat, n = Math.floor(p * (e.length + 0.999));
    e.forEach((m, i) => { m.visible = i >= n; });
    d.userData.lvl.forEach((l) => { l.m.position.y = l.y0 + (l.y1 - l.y0) * p; const k = 1 + (l.r1 - 1) * p; l.m.scale.set(k, k, 1); l.m.visible = p < 0.97; });
  };
  const poorLine = (n) => '香火还差 ' + n + '。去扫扫落叶、敲敲钟、上一炷香，攒够了再来，灶上给你留着热的。';
  const serveDish = (again) => {
    const D = dine; mealClear(); mealSlot.add(mkDish(D.id, D.menu));
    D.phase = 'eat'; D.t = 0; D.dur = 84 * 6 + 30; D.camT = again ? 0 : 150; if (!again) pitchTo = 0.42;
    say(again ? '又添了一份' + DISH[D.id].n + '。' : DISH[D.id].n + '摆上桌，坐下慢慢吃。');
  };
  const finishDish = (D) => {
    const got = zhaiGot(); let extra = '';
    if (got.indexOf(D.id) < 0) {
      got.push(D.id); store.set('zhai', got); extra = '（斋饭图鉴 +1 · ' + got.length + '/' + DISH_ALL.length + '）';
      if (got.length === DISH_ALL.length) setTimeout(() => zsOpen('book'), 5200);   // the last seal: the book opens on its own
    }
    sayLong(dishLine(D.id, D.menu) + extra, 7000);
  };
  const dineLeave = (after) => {
    const D = dine; if (!D) { if (after) after(); return; }
    if (D.phase === 'out') { if (after) D.after = after; return; }
    if (D.phase === 'in' || D.phase === 'serve' || D.phase === 'seat') { store.set('xianghuo', (store.get('xianghuo') || 0) + DISH[D.id].p); showXH(); say('没等到上桌就走了，香火退了回来。'); }   // left before it was served
    if (D.seat && player.seat === D.seat) { player.seat = null; if (player.pose === 'dine') player.pose = 'stand'; }
    D.rise = D.phase === 'eat' || D.phase === 'rest' ? 1 : 0;   // (seated: stand up first)
    D.pts = D.trail.slice().reverse(); D.phase = 'out'; D.after = after || null; D.dipTo = 0;
  };
  const orderDish = (i) => {
    if (!ZHAI_OPEN) return 'closed';
    const m = menuOf(bjDay()), id = m.ids[i], d = DISH[id]; if (!d) return 'none';
    const open = zsUI.classList.contains('on') && zsView === 'menu';
    if (dine && dine.phase !== 'rest') { zsNote = '这一份还没吃完呢，慢慢来。'; if (open) zsRender(); else say(zsNote); return 'busy'; }
    const xh = store.get('xianghuo') || 0;
    if (xh < d.p) { zsNote = poorLine(d.p - xh); if (open) zsRender(); say(zsNote); return 'poor'; }
    zsCloseUI();
    const begin = () => {
      const have = store.get('xianghuo') || 0;
      if (have < d.p) { say(poorLine(d.p - have)); return; }
      spend(d.p);
      if (dine && dine.phase === 'rest') { dine.id = id; dine.menu = m; serveDish(true); return; }
      me.rotation.y = Math.PI / 2;
      dine = { id, menu: m, phase: 'in', pts: [ZW(0.04, 0.42), ZW(0.04, -0.2)], trail: [[me.position.x, me.position.z]], t: 0, dip: 0 };
      say('投了 ' + d.p + ' 香火。进斋堂，到窗口取' + d.n + '。');
    };
    if (dine || near(ZT_FRONT[0], ZT_FRONT[1], 0.3)) begin(); else { say('去斋堂。'); walkTo(ZT_FRONT[0], ZT_FRONT[1], begin); }
    return 'ok';
  };
  const goZhai = () => {
    if (!ZHAI_OPEN) {   // closed for now: up to the door, one line, nothing else
      const closed = () => { me.rotation.y = Math.PI / 2; say('斋堂还在收拾，过几天开张。'); };
      if (near(ZT_FRONT[0], ZT_FRONT[1], 0.5)) closed(); else { walkTo(ZT_FRONT[0], ZT_FRONT[1], closed); say('绕到正殿后面，去斋堂看看。'); }
      return;
    }
    if (dine) { if (dine.phase !== 'out') zsOpen('menu'); return; }
    const open = () => { me.rotation.y = Math.PI / 2; zsOpen('menu'); };
    if (near(ZT_FRONT[0], ZT_FRONT[1], 0.5)) open(); else { walkTo(ZT_FRONT[0], ZT_FRONT[1], open); say('绕到正殿后面，去斋堂。'); }
  };
  const stepDine = () => {
    const D = dine; if (!D) return;
    if ((D.phase === 'eat' || D.phase === 'rest') && (player.pose !== 'dine' || player.seat !== D.seat)) dineLeave();   // something else stood you up
    if (D.rise) { if (riseDone(me, D, ZSEAT.y)) me.position.y = zFloor(me.position.z); D.dip += (0 - D.dip) * 0.14; return; }
    if (D.phase === 'in' || D.phase === 'seat' || D.phase === 'out') {
      if (stepTo(me, D.pts[0], 0.018)) {
        const q = D.pts.shift(); if (D.phase !== 'out') D.trail.push(q);
        if (!D.pts.length) {
          if (D.phase === 'in') { D.phase = 'serve'; D.t = 0; me.rotation.y = Math.PI / 2; player.pose = 'bow'; player.poseT = 64; say('在窗口接过' + DISH[D.id].n + '，道一声谢。'); }
          else if (D.phase === 'seat') { D.seat = { x: ZSEAT.x, z: ZSEAT.z, y: ZSEAT.y, ry: ZSEAT.ry }; sitDown('dine', D.seat); me.position.set(D.seat.x, D.seat.y, D.seat.z); me.rotation.y = D.seat.ry; serveDish(false); }
          else { dine = null; mealClear(); me.position.y = groundAt(me.position.x, me.position.z); const f = D.after; if (f) f(); return; }
        }
      } else player.phase += 0.4;
    } else if (D.phase === 'serve') { if (++D.t > 72) { D.phase = 'seat'; D.pts = [ZW(0.3, -0.3), [ZSEAT.x, ZSEAT.z]]; } }
    else if (D.phase === 'eat') {
      D.t++; const c = D.t % 84; D.dipTo = c > 28 && c < 66 ? 1 : 0;   // a mouthful every 1.4 s
      mealEat(Math.min(1, D.t / D.dur));
      if (D.camT > 0 && !dragging) { D.camT--; camYaw += Math.atan2(Math.sin(0.5 - camYaw), Math.cos(0.5 - camYaw)) * 0.05; }   // the camera comes round to the door side, unless you're steering it
      if (D.t >= D.dur) { D.phase = 'rest'; D.dipTo = 0; finishDish(D); }
    }
    D.dip += ((D.dipTo || 0) - D.dip) * 0.14;
    if (D.phase !== 'eat' && D.phase !== 'rest') me.position.y = zFloor(me.position.z) + (dineMoving() ? Math.abs(Math.sin(player.phase)) * 0.012 : 0);
  };
  // one of the little daoists, at the left-hand table (planWalker sends him to the door; from there he's walked in like you)
  const stepNpcDine = (w) => {
    const D = w.dine, g = w.g; w.moving = false;
    if (D.rise) { riseDone(g, D, ZNPC.y); D.dip += (0 - D.dip) * 0.14; return; }
    if (D.phase === 'in' || D.phase === 'seat' || D.phase === 'out') {
      w.moving = true;
      if (stepTo(g, D.pts[0], w.speed * 1.5)) {
        const q = D.pts.shift(); if (D.phase !== 'out') D.trail.push(q);
        if (!D.pts.length) {
          if (D.phase === 'in') { D.phase = 'serve'; D.t = 0; g.rotation.y = Math.PI / 2; w.bow = 60; }
          else if (D.phase === 'seat') { D.phase = 'eat'; D.t = 0; D.dur = 900 + Math.random() * 900; npcMeal.visible = true; }
          else { w.dine = null; npcDiner = null; w.wait = 40; w.path = null; g.position.y = groundAt(g.position.x, g.position.z); return; }
        }
      }
      g.position.y = zFloor(g.position.z);
    } else if (D.phase === 'serve') { g.position.y = zFloor(g.position.z); if (++D.t > 70) { D.phase = 'seat'; D.pts = [ZW(-0.34, -0.3), [ZNPC.x, ZNPC.z]]; } }
    else if (D.phase === 'eat') {
      g.position.set(ZNPC.x, ZNPC.y, ZNPC.z); g.rotation.y = ZNPC.ry;
      D.t++; const c = (D.t + 40) % 130; D.dipTo = c > 60 && c < 104 ? 1 : 0;
      if (D.t >= D.dur) { D.dipTo = 0; npcMeal.visible = false; D.phase = 'out'; D.rise = 1; D.pts = D.trail.slice().reverse(); }
    }
    D.dip += ((D.dipTo || 0) - D.dip) * 0.14;
  };
  // ---- the 诚信小卖部: drinks are drunk on the spot (the prop sits where the tea cup does, so the hold/sip pose carries it);
  // tins and treats wait in your sleeve for the next time you feed (takeTreat); the umbrella and the 平安符 are kept (store 'umb', 'fu').
  const mkDrink = (id) => {
    const g = new THREE.Group(), A = (m) => { g.add(m); return m; };
    if (id === 'water') { A(fCyl(0.013, 0.013, 0.056, 0xcfe8f2, 0, 0.01, 0, 0.15)); A(fCyl(0.0135, 0.0135, 0.018, 0x6fa8d0, 0, 0.008, 0, 0.5)); A(fCyl(0.008, 0.008, 0.01, 0x3a78b8, 0, 0.043, 0)); }
    else if (id === 'cola') { A(fCyl(0.0155, 0.0155, 0.046, 0xc4261e, 0, 0.005, 0, 0.3)); A(fCyl(0.013, 0.0155, 0.004, 0xcfd3d6, 0, 0.03, 0, 0.3)); }
    else if (id === 'americano') { A(fCyl(0.018, 0.014, 0.052, 0x3a2416, 0, 0.008, 0, 0.2)); A(fCyl(0.019, 0.019, 0.005, 0xf2f2ee, 0, 0.0365, 0)); A(fCyl(0.002, 0.002, 0.05, 0x2f6b4f, 0.004, 0.058, 0)); }
    else if (id === 'latte') { A(fCyl(0.018, 0.014, 0.05, 0xf4efe4, 0, 0.007, 0)); A(fCyl(0.0172, 0.0152, 0.02, 0xa8703a, 0, 0.004, 0)); A(fCyl(0.019, 0.019, 0.005, 0x4a3426, 0, 0.0345, 0)); }
    else if (id === 'milktea') { A(fCyl(0.019, 0.015, 0.056, 0xd8b58a, 0, 0.01, 0, 0.3)); for (let k = 0; k < 6; k++) A(fBlob(0.004, 0x1a1210, Math.cos(k * 1.05) * 0.0155, -0.012 + (k % 2) * 0.007, Math.sin(k * 1.05) * 0.0155)); A(fCyl(0.02, 0.02, 0.005, 0xf2f2ee, 0, 0.0405, 0)); A(fCyl(0.0035, 0.0035, 0.05, 0xd85a6a, 0.004, 0.062, 0)); }
    else if (id === 'suanmei' || id === 'xueli') { const b = bowlOf(0.026, 0.026); b.position.y = -0.0175; A(b); A(fDisc(0.022, id === 'suanmei' ? 0x5a1420 : 0xead9a0, 0.003, 0.2)); if (id === 'xueli') A(fBlob(0.009, 0xfbf6e6, 0.004, 0.004, 0, 1, 0.6, 1)); }
    else if (id === 'bingun') { A(fChunk(0.012, 0.05, 0.026, 0x8fb86a, 0, 0.034, 0)); A(fChunk(0.004, 0.034, 0.007, 0xd9c49a, 0, -0.004, 0)); }
    // (崽 11-19) what's in your hand is the same painted picture the 自在柜 shows (zz-<art>.webp, a camera-facing sprite standing
    // on the hand); the little built model above stays only until the picture has loaded
    const sm = handArt(id);
    if (sm) { const sp = new THREE.Sprite(sm); sp.center.set(0.5, 0); sp.scale.set(HAND_ART, HAND_ART, 1); sp.position.set(0, -0.022, 0.004); sp.userData.handArt = 1; g.add(sp);
      const swap = () => { const ok = !!sm.map && !!sm.map.image; g.children.forEach((c) => { c.visible = c.userData.handArt ? ok : !ok; }); return ok; };
      if (!swap()) sm.userData.wait.push(swap); }
    return g;
  };
  const HAND_ART = 0.085, handMats = {};
  const handArt = (id) => {
    const art = VM_ART[id]; if (!art) return null;
    let m = handMats[art]; if (m) return m;
    m = handMats[art] = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.08, depthWrite: true }); m.userData.wait = [];
    texLoader.load(vmIcon(id), (tx) => { tx.encoding = THREE.sRGBEncoding; m.map = tx; m.needsUpdate = true; m.userData.wait.splice(0).forEach((f) => f()); });
    return m;
  };
  let sipItem = null;
  const cupOwn = me.userData.fig.cup.children.slice();   // the tea cup's own parts: put away while you hold something from the stall
  const endSip = () => { if (!sipItem) return; me.userData.fig.cup.remove(sipItem.prop); sipItem.prop.traverse((o) => { if (o.geometry && !o.isSprite) o.geometry.dispose(); }); cupOwn.forEach((m) => { m.visible = true; }); sipItem = null; };
  const startSip = (q) => {
    endSip(); const pr = mkDrink(q.id);
    cupOwn.forEach((m) => { m.visible = q.id === 'latte' && !!m.isSprite; }); me.userData.fig.cup.add(pr);
    sipItem = { id: q.id, t: 0, prop: pr }; sayLong('投了 ' + q.p + ' 香火，取货口“咚”的一声。' + q.line, 6000);
  };
  // hold: bought at the panel — the 香火 is spent and the thing is yours at once, but what shows of it (the drink in your hand,
  // the line, the umbrella, the charm) waits until you've bent to the flap and taken it (vendTake, played in gearPose)
  const buyGood = (id, hold) => {
    if (!ZHAI_OPEN) return 'closed';
    const q = GOODS.find((x) => x.id === id); if (!q) return 'none';
    const xh = store.get('xianghuo') || 0, note = (txt) => { zsNote = txt; if (zsUI.classList.contains('on') && zsView === 'shop') zsRender(); say(txt); };
    if (vendTake) { vendTake.fx(); vendTake = null; }   // (still reaching for the last thing: it's in your hand now)
    if (q.k === 'own' && own[id]) { note(id === 'umb' ? '伞已经有一把了，这把留给别人。' : '平安符已经系在腰上了，一枚就够。'); return 'have'; }
    if (xh < q.p) { note('香火还差 ' + (q.p - xh) + '。自在柜不赊账，去扫扫落叶、敲敲钟再来。'); return 'poor'; }
    spend(q.p);
    let fx;
    if (q.k === 'drink') fx = () => startSip(q);
    else if (q.k === 'pet') {
      const bag = Object.assign({}, store.get('bag') || {}); bag[id] = (bag[id] || 0) + 1; store.set('bag', bag);
      const txt = '投了 ' + q.p + ' 香火，' + q.n + '收进袖子里。去' + (q.who === 'cat' ? '停猫处点猫碗' : q.who === 'dog' ? '停狗处点狗碗' : '停猫处或停狗处点碗') + '，就拿给它吃。';
      fx = () => (hold ? sayLong(txt, 5500) : note(txt));
    } else {
      own[id] = true; store.set(id, true);
      const txt = id === 'umb' ? '投了 10 香火，取了一把油纸伞。下雨天走在外面，它自己会撑开。' : '投了 30 香火，请了一枚平安符，系在腰间。出入平安。';
      fx = () => (hold ? sayLong(txt, 5500) : note(txt));
    }
    if (hold) { zsNote = ''; vendTake = { q, t: 0, go: false, fx }; return 'ok'; }
    if (q.k === 'drink') zsCloseUI();
    fx(); return 'ok';
  };
  const goShop = () => {
    if (!ZHAI_OPEN) return;
    VM_ROWS.forEach((row) => row.forEach((id) => { if (!vmPre[id]) (vmPre[id] = new Image()).src = vmIcon(id); }));   // the pictures are in memory by the time the panel opens
    const open = () => { me.rotation.y = Math.PI; zsOpen('shop'); };   // (facing the machine: it looks east, you look west)
    if (!dine && near(SHOP_STAND[0], SHOP_STAND[1], 0.35)) open(); else { walkTo(SHOP_STAND[0], SHOP_STAND[1], open); say('斋堂东墙边立着一台“山中自在柜”，观里唯一的电器。'); }
  };
  // the umbrella (opens over you when it rains and you're out of doors) and the 平安符 at your waist
  const umbrella = new THREE.Group(); umbrella.position.set(0.09, 0.2, 0.08); umbrella.rotation.set(-0.14, 0, 0.13); umbrella.visible = false; me.userData.fig.body.add(umbrella);
  umbrella.add(fCyl(0.005, 0.005, 0.64, 0x5a3a22, 0, 0.26, 0)); umbrella.add(fCyl(0.004, 0.019, 0.02, 0x4f6b5e, 0, 0.608, 0)); umbrella.add(fCyl(0.0055, 0.0045, 0.02, 0x5a3a22, 0, 0.627, 0)); umbrella.add(fBlob(0.0075, 0x5a3a22, 0, 0.64, 0));
  // 崽 11-15: a proper 油纸伞. The oiled paper is drawn on a canvas (fibres, each panel a little lighter between its ribs, a 朱红
  // band round the rim, plum blossom and curling cloud in 朱红 and 松青); under it the bamboo ribs, the short stretchers down to
  // the runner on the shaft, and a little cap on top. Three meshes in all: paper, bamboo, shaft.
  const UMB_N = 28, UMB_R = 0.28, UMB_H = 0.09;
  const umbTex = (() => {
    const W = 1024, Hh = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const x = cv.getContext('2d');   // across: once round the canopy; down: from the tip (0) to the rim (Hh)
    const g = x.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, '#d9a84a'); g.addColorStop(0.35, '#e9bf5e'); g.addColorStop(1, '#f0cd74'); x.fillStyle = g; x.fillRect(0, 0, W, Hh);
    let sd = 11; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 70; k++) { const px = R() * W, py = R() * Hh, r = 14 + R() * 40, gr = x.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, k % 2 ? 'rgba(255,238,170,.16)' : 'rgba(150,96,24,.1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(px - r, py - r, r * 2, r * 2); }
    for (let k = 0; k < 1100; k++) { const px = R() * W, py = R() * Hh, a = R() * 6.283, l = 5 + R() * 22; x.strokeStyle = k % 3 ? 'rgba(128,84,22,' + (0.05 + R() * 0.09) + ')' : 'rgba(255,244,200,' + (0.08 + R() * 0.12) + ')'; x.lineWidth = 0.6 + R() * 0.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l * 0.5); x.stroke(); }
    const pw = W / UMB_N;
    for (let i = 0; i < UMB_N; i++) {   // each panel sags a little between its ribs: lighter in the middle, the rib a dark line showing through the paper
      const x0 = i * pw, gp = x.createLinearGradient(x0, 0, x0 + pw, 0); gp.addColorStop(0, 'rgba(96,58,14,.3)'); gp.addColorStop(0.22, 'rgba(96,58,14,0)'); gp.addColorStop(0.5, 'rgba(255,246,200,.1)'); gp.addColorStop(0.78, 'rgba(96,58,14,0)'); gp.addColorStop(1, 'rgba(96,58,14,.3)');
      x.fillStyle = gp; x.fillRect(x0, 0, pw, Hh);
    }
    x.fillStyle = 'rgba(82,50,16,.62)'; for (let i = 0; i <= UMB_N; i++) x.fillRect(i * pw - 1.3, 0, 2.6, Hh);
    // the threads that tie the stretchers on, two faint rings
    x.fillStyle = 'rgba(110,70,20,.28)'; x.fillRect(0, 118, W, 1.6); x.fillRect(0, 124, W, 1.2);
    // 松青 at the tip, 朱红 round the rim
    x.fillStyle = '#4f6b5e'; x.fillRect(0, 0, W, 30); x.fillStyle = '#b0281c'; x.fillRect(0, 30, W, 5);
    x.fillStyle = '#4f6b5e'; x.fillRect(0, Hh - 52, W, 4); x.fillStyle = '#b0281c'; x.fillRect(0, Hh - 42, W, 26); x.fillStyle = '#e9bf5e'; x.fillRect(0, Hh - 31, W, 3); x.fillStyle = '#6a4420'; x.fillRect(0, Hh - 7, W, 7);
    // plum blossom and cloud, turn and turn about, one to every two panels
    x.lineCap = x.lineJoin = 'round';
    for (let i = 0; i < UMB_N / 2; i++) {
      const cx = (i * 2 + 1) * pw, cy = 150 + (i % 2 ? -14 : 8);
      if (i % 2 === 0) {
        x.strokeStyle = '#5a3a22'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx - 30, cy + 26); x.quadraticCurveTo(cx - 12, cy + 16, cx - 2, cy + 2); x.moveTo(cx - 14, cy + 15); x.lineTo(cx + 14, cy + 22); x.stroke();
        [[0, 0, 1], [21, 17, 0.62], [-25, 21, 0.5]].forEach((b) => {
          x.fillStyle = '#b0281c'; for (let p = 0; p < 5; p++) { const a = p * 1.2566 - 1.57; x.beginPath(); x.arc(cx + b[0] + Math.cos(a) * 9.5 * b[2], cy + b[1] + Math.sin(a) * 9.5 * b[2], 7.6 * b[2], 0, 7); x.fill(); }
          x.fillStyle = '#f6e2a0'; x.beginPath(); x.arc(cx + b[0], cy + b[1], 4.2 * b[2], 0, 7); x.fill();
        });
      } else {
        x.strokeStyle = '#4f6b5e'; x.lineWidth = 4.2; x.beginPath();
        x.arc(cx - 12, cy + 4, 9, Math.PI * 0.9, Math.PI * 2.05); x.arc(cx + 4, cy - 3, 11, Math.PI * 1.05, Math.PI * 2.1); x.arc(cx + 19, cy + 6, 8, Math.PI * 1.3, Math.PI * 2.6);
        x.stroke(); x.beginPath(); x.moveTo(cx + 15, cy + 13); x.quadraticCurveTo(cx - 6, cy + 17, cx - 30, cy + 12); x.stroke();
        x.beginPath(); x.arc(cx + 3, cy + 1, 4.5, Math.PI * 0.2, Math.PI * 1.7); x.stroke();
      }
    }
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4; return tx;
  })();
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(UMB_R, UMB_H, UMB_N, 1, true), new THREE.MeshStandardMaterial({ map: umbTex, roughness: 0.6, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: umbTex, emissiveIntensity: 0.14 }));
  canopy.position.y = 0.555; canopy.castShadow = true; umbrella.add(canopy);
  {
    const geos = [], rod = (r0, y0, r1, y1, th, ang) => {   // a thin bamboo from (r0, y0) to (r1, y1) in the plane at angle ang round the shaft
      const dx = r1 - r0, dy = y1 - y0, g = new THREE.CylinderGeometry(th, th, Math.hypot(dx, dy), 4, 1);
      g.rotateZ(Math.atan2(-dx, dy)); g.translate((r0 + r1) / 2, (y0 + y1) / 2, 0); g.rotateY(ang - Math.PI / 2); geos.push(g);
    };
    for (let i = 0; i < UMB_N; i++) {
      const a = i / UMB_N * Math.PI * 2;
      rod(0.012, UMB_H / 2 - 0.008, UMB_R - 0.002, -UMB_H / 2 - 0.003, 0.0017, a);            // the long ribs, just under the paper
      if (i % 2 === 0) rod(0.013, -0.128, UMB_R * 0.52, -0.004, 0.0014, a);                    // the stretchers, from the runner up to the ribs
    }
    const runner = new THREE.CylinderGeometry(0.013, 0.015, 0.026, 10); runner.translate(0, -0.134, 0); geos.push(runner);
    const crown = new THREE.CylinderGeometry(0.016, 0.014, 0.022, 10); crown.translate(0, UMB_H / 2 - 0.017, 0); geos.push(crown);
    const cord = new THREE.TorusGeometry(UMB_R - 0.001, 0.0028, 4, UMB_N); cord.rotateX(Math.PI / 2); cord.translate(0, -UMB_H / 2, 0); geos.push(cord);
    const ribs = new THREE.Mesh(mergeGeo(geos), std(0x7a5228, 0.7)); geos.forEach((g) => g.dispose()); canopy.add(ribs);
  }
  let umbK = 0;
  const fuCharm = new THREE.Group(); fuCharm.position.set(Math.cos(0.85) * 0.102, 0.17, Math.sin(0.85) * 0.102); fuCharm.rotation.y = -0.85; fuCharm.visible = false; me.userData.fig.body.add(fuCharm);
  fuCharm.add(fCyl(0.0015, 0.0015, 0.03, 0x8a2a22, 0, -0.015, 0)); fuCharm.add(fChunk(0.006, 0.038, 0.026, 0xb0281c, 0.002, -0.049, 0)); fuCharm.add(fChunk(0.008, 0.016, 0.012, 0xd9b45a, 0.003, -0.047, 0)); fuCharm.add(fCyl(0.003, 0.004, 0.026, 0xd9b45a, 0.002, -0.081, 0));
  // (called right after you're posed each frame)
  const gearPose = () => {
    const f = me.userData.fig;
    if (dine && dine.dip > 0.002) dipFig(me, dine.dip);
    // taking something from the vending machine's flap: bend to it, and at the bottom of the bow it's in your hand
    if (vendTake && vendTake.go) {
      const V = vendTake; V.t++;
      const d = V.t < 24 ? V.t / 24 : Math.max(0, 1 - (V.t - 36) / 22), e = d * d * (3 - 2 * d);
      if (!player.to) { f.headG.rotation.z -= 0.3 * e; f.body.rotation.z -= 0.24 * e; f.arms.forEach((sh) => { sh.rotation.z += 0.95 * e; }); }
      if (V.t === 30) V.fx();
      if (V.t >= 58) vendTake = null;
    }
    const held = vendTake && vendTake.t < 30 ? vendTake.q.id : '';
    const want = own.umb && held !== 'umb' && rain > 0.3 && !dine && !INSIDE(me.position.x, me.position.z) ? 1 : 0;
    umbK += (want - umbK) * 0.07; umbrella.visible = umbK > 0.02;
    if (umbrella.visible) { const k = 0.18 + 0.82 * umbK; canopy.scale.set(k, 1 + (1 - umbK) * 1.8, k); f.arms.forEach((sh) => { if (sh.userData.side > 0) sh.rotation.z += 0.75 * umbK; }); }
    fuCharm.visible = own.fu && held !== 'fu'; if (own.fu) fuCharm.position.y = 0.17 - 0.05 * f.a.sit;
  };
  const takeTreat = (who) => {
    if (!ZHAI_OPEN) return null;   // (free kibble only while the machine is away; what's in the sleeve keeps)
    const bag = Object.assign({}, store.get('bag') || {}); if (bag.catstick) { bag.goatmilk = (bag.goatmilk || 0) + bag.catstick; delete bag.catstick; }   // (猫条 from the preview builds: it's 羊奶 now)
    const id = (who === 'cat' ? ['catcan', 'donggan', 'goatmilk'] : ['dogcan', 'donggan', 'chew', 'goatmilk']).find((k) => bag[k] > 0);
    if (!id) return null;
    bag[id]--; store.set('bag', bag); return GOODS.find((q) => q.id === id);
  };
  const treatClear = (f) => { if (f.treatG) f.treatG.children.slice().forEach((c) => { f.treatG.remove(c); if (c.geometry) c.geometry.dispose(); }); };
  // what you brought goes on top of the kibble in the food bowl; the pet gets a heart when it puts its head down to it
  const tinLabelMat = {};
  const showTreat = (who, q) => {
    const f = FEED[who]; if (!f.treatG) { f.treatG = new THREE.Group(); f.treatG.position.set(-0.13, 0, 0.09); f.g.add(f.treatG); }
    treatClear(f);
    const G = f.treatG, A = (m) => { m.userData.tap = who + 'Bowl'; G.add(m); return m; };
    if (q.id === 'catcan' || q.id === 'dogcan') {
      // (崽 11-18) a tin is its own dish: opened and set down beside the bowls (in front, between food and water), solid pâté inside,
      // the ring-pull lid peeled back and standing up behind it. Not poured over the kibble.
      const cat2 = q.id === 'catcan', CX = 0.065, CZ = 0.085, R = 0.03, HT = 0.032;
      A(fCyl(R, R, HT, 0xc9ccd1, CX, HT / 2, CZ, 0.35));                                     // the tin wall (brushed metal)
      { // (崽 11-19) the paper label: Codex's MIAO tin art (cat = blue 海鱼, dog = orange 金枪鱼), wrapped twice round so the MIAO face shows whichever way you look
        const key = cat2 ? 'cat' : 'dog', lm = tinLabelMat[key] || (tinLabelMat[key] = new THREE.MeshStandardMaterial({ color: cat2 ? 0x3f7fb8 : 0xe08a2a, roughness: 0.6 }));
        if (!lm.map && !lm.userData.loading) { lm.userData.loading = 1; texLoader.load('taoist-tex/zz-tin-' + key + '.webp', (tx) => { tx.encoding = THREE.sRGBEncoding; tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(2, 1); tx.offset.set(0.5, 0); tx.anisotropy = renderer.capabilities.getMaxAnisotropy(); lm.map = tx; lm.color.setRGB(1, 1, 1); lm.needsUpdate = true; }); }
        const lb = A(new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, HT * 0.82, 32, 1, true), lm)); lb.position.set(CX, HT * 0.5, CZ); }
      A(fCyl(R * 1.02, R * 1.02, 0.003, 0xb7bbc1, CX, HT, CZ, 0.3));                          // the rim
      const pate = A(fDisc(R * 0.9, cat2 ? 0xd7a58e : 0x8c5a3c, HT + 0.0022, 0.8)); pate.position.set(CX, HT + 0.0022, CZ);   // the pâté, flat and firm (just above the rim's solid top cap, or it's hidden)
      A(fBlob(0.011, cat2 ? 0xcf987f : 0x7f4f33, CX + 0.006, HT + 0.003, CZ - 0.004, 1, 0.35, 1));    // a spoon-dug lump, so it reads as meat
      const lid = A(new THREE.Mesh(new THREE.CircleGeometry(R * 0.96, 16), fm(0xd4d7dc, 0.3))); lid.material.side = THREE.DoubleSide;
      lid.position.set(CX, HT + R * 0.85, CZ - R * 0.9); lid.rotation.x = -0.35;              // peeled back, leaning
      const ring = A(new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0015, 5, 12), fm(0xb0b4ba, 0.3))); ring.position.set(CX, HT + R * 1.55, CZ - R * 1.15); ring.rotation.x = -0.35;
    } else if (q.id === 'donggan') { for (let k = 0; k < 7; k++) { const a = k * 0.9; A(fChunk(0.012, 0.011, 0.012, k % 2 ? 0xe9d9b8 : 0xd9b48a, k ? Math.cos(a) * 0.022 : 0, k ? 0.048 : 0.058, k ? Math.sin(a) * 0.022 : 0, a * 1.7)); } }
    else if (q.id === 'goatmilk') { A(fBlob(0.024, 0xfbf7ec, 0, 0.047, 0, 1, 0.3, 0.85)); A(fBlob(0.011, 0xfbf7ec, 0.02, 0.046, 0.012, 1, 0.3, 1)); A(fBlob(0.008, 0xfbf7ec, -0.02, 0.046, -0.01, 1, 0.3, 1)); }   // a splash of milk over the kibble
    else { const bn = A(fCyl(0.006, 0.006, 0.07, 0xe9dcc0, 0, 0.054, 0)); bn.rotation.z = Math.PI / 2; [-1, 1].forEach((sd) => [-1, 1].forEach((s2) => A(fBlob(0.0085, 0xe9dcc0, sd * 0.037, 0.054, s2 * 0.006)))); }
    f.treatT = 1500; f.heartDue = true;
  };
  const stepZhai = () => {
    ztSteam.forEach((m, n) => { m.userData.life = (m.userData.life + 0.006) % 1; const q = m.userData.life; m.position.set(0.05 + Math.sin(q * 5 + n * 2) * 0.03, 0.46 + q * 0.3, -0.6 + q * 0.07); m.material.opacity = Math.sin(q * Math.PI) * 0.34; m.scale.setScalar(0.08 + q * 0.14); });
    if (t % 600 === 77 && bjDay() !== menuDay) drawMenuBoard();
    const under = !!dine && me.position.z < ZT[1] + 0.6;   // you're inside: lift the roof off, as the main hall does
    if (ztRoof.visible === under) ztRoof.visible = !under;
    if (sipItem && ++sipItem.t > 470) endSip();
    for (const k in FEED) {
      const f = FEED[k]; if (!f.treatT) continue;
      f.treatT--;
      if (f.heartDue && EAT[k].dip > 0.9 && !EAT[k].to) { f.heartDue = false; f.treatT = Math.min(f.treatT, 260); popHeart((k === 'cat' ? cat : dog).position); say(k === 'cat' ? '橘猫埋头就吃，尾巴尖一抖一抖。' : '大黄三两口就吃完了，尾巴摇成一朵花。'); }
      if (f.treatT <= 0) { f.treatT = 0; treatClear(f); }
    }
  };
  // ---------------- feeding the cat and the dog: tap a bowl, walk over, top up the food and the water ----------------
  // (11-15) the kibble stays free; tins, 猫条, 咬胶 and 冻干 bought at the 小卖部 wait in your sleeve and go into the bowl the next time you feed
  // TODO: 长按摸摸（呼噜声 / 尾巴拍地）— not in this cut
  const feedPet = (who) => {
    const f = FEED[who], name = who === 'cat' ? '橘猫' : '大黄';
    const pour = () => {
      me.rotation.y = Math.PI / 2;   // facing the bowls
      if (f.treatT > 0) { say(name + '还在吃刚才那一份，等它吃完再给。'); return; }
      const tr = takeTreat(who);   // something from the 小卖部 in your sleeve goes in first
      if (!tr && f.want > 0.6) { say('碗里还满着，' + name + '慢慢吃。'); return; }
      player.pose = 'bow'; player.poseT = 70; f.want = 1;
      if (tr) { showTreat(who, tr); say(tr.give + name + '闻着味儿就来。'); } else say('添了一把粮，换了一碗清水。' + name + '闻着味儿就来。');
      if (who === 'cat') { if (!catTrip && !catAct && catSpot !== CAT_FEED) { startCatTrip(CAT_FEED); catWait = 1500; } }
      else if (dogFree()) { dogW.path = route(dog.position.x, dog.position.z, f.eat[0], f.eat[1]); dogW.wait = 0; dogW.arrive = { wait: 700, face: DOG_FACE }; }
    };
    if (near(f.stand[0], f.stand[1], 0.2)) pour(); else { walkTo(f.stand[0], f.stand[1], pour); say(who === 'cat' ? '去檐下的停猫处，看看猫碗。' : '去檐下的停狗处，看看狗碗。'); }
  };
  // the bowls fill as you pour and go down slowly afterwards (about five minutes)
  const stepFeed = () => { for (const k in FEED) { const f = FEED[k]; f.lvl += (f.want - f.lvl) * 0.05; f.want = Math.max(0, f.want - 1 / 18000); const on = f.lvl > 0.04; f.food.visible = f.water.visible = on; if (on) { const n = Math.ceil(f.food.children.length * Math.min(1, 0.3 + f.lvl * 0.7)); f.food.children.forEach((c, i) => { c.visible = i < n; }); f.water.position.y = 0.012 + f.lvl * 0.024; } } };
  const tap = (k) => {
    if (k === 'catBowl' || k === 'dogBowl') { feedPet(k === 'catBowl' ? 'cat' : 'dog'); return; }
    if (k === 'zhaitang' || k === 'zhaiMenu') { goZhai(); return; }
    if (k === 'shop') { goShop(); return; }
    if (k === 'slips') { readSlips(); return; }
    if (k === 'putuan') { actions.sit(); return; }
    if (k === 'bench' || k === 'lookBench' || k === 'bambooBench') {
      let best = benchSpots[0];
      benchSpots.forEach((b) => { if (b.distanceTo(me.position) < best.distanceTo(me.position)) best = b; });
      const ax = Math.cos(best.userData.ry), az = -Math.sin(best.userData.ry);
      const sx = best.x - ax * 0.16, sz = best.z - az * 0.16;
      sitDown('bench', { x: sx, z: sz, y: best.y - 0.03, ry: Math.atan2(-(best.userData.look[1] - sz), best.userData.look[0] - sx) });
      say(k === 'lookBench' ? '在观云台的石凳上坐下。云从脚下慢慢过去，远处的山一层淡过一层。' : k === 'bambooBench' ? '在竹林里的石凳上坐下。竹叶沙沙的，光一点一点漏下来。' : '在石凳上坐下，看池子里的荷叶。');
      return;
    }
    if (k === 'bell' || k === 'bellStep') {
      // 崽 11-10: walk up the steps onto the bell platform and stand beside the bell to strike it
      const strike = () => { me.rotation.y = Math.atan2(-(BELL[1] - me.position.z), BELL[0] - me.position.x); player.pose = 'strike'; player.poseT = 24; bellSwing = 1; ring(196, 6); say('咚——' + (earn(1, 'bell', 8000) ? '（香火 +1）' : '')); };
      if (Math.hypot(me.position.x - BELL_STAND[0], me.position.z - BELL_STAND[1]) < 0.2) strike(); else { walkTo(BELL_STAND[0], BELL_STAND[1], strike); say('走上钟亭的台阶，到钟旁边去。'); }
      return;
    }
    if (k === 'cat' || k === 'dog' || k === 'sparrow') { petBox(k); return; }
    if (k === 'gdBox') { goDonate(); return; }
    if (k === 'wishtree') { goTree(); return; }
    if (k === 'teapot') { pourTea(); return; }
    if (k === 'broom' || k === 'leaves') { startSweep(); return; }
    if (k === 'daybed') { restOnBed(); return; }
    if (k === 'well') { goWell(); return; }
    if (k === 'lots') { lotShake = 1; openGua(); return; }
    if (k === 'burner') smokeBoost = 1;
    if (k === 'crane' && craneMode !== 'fly') k = 'craneRest';
    const arr = SAY[k];
    if (!arr) return;
    idx[k] = ((idx[k] == null ? -1 : idx[k]) + 1) % arr.length;
    say(arr[idx[k]]);
  };
  // tiny hook for testing: where a thing is on screen
  let dbgDist = 0, dbgCam = null;
  window.__daoguan = {
    broomState: () => [handBroom.visible, broom.visible, !!sweep, sipItem ? sipItem.id : null, BROOM, LEAF_C],
    tapK: (k) => tap(k),
    wishCard: (w, l) => showWishCard(w, l),
    peb: () => [pebble ? pebble.t : -1, t, wishAt],
    dbg: () => [backdrop.visible, !!backdrop.material.map, skyDome.visible, backdropReady, outerLand.visible, follow],
    backdropSrc: (n) => texLoader.load('taoist-tex/' + n + '.jpg', (tx) => { backdrop.material.map = bandTex(tx); backdrop.material.needsUpdate = true; }),
    showMe: (v) => { me.visible = v; },
    hour: (k) => { time = k; const w = TIMES[k]; cur.sky.setHex(w.sky); cur.fog.setHex(w.fog); cur.lightColor.setHex(w.lightColor); cur.mist.setHex(w.mist); ['hemi', 'light', 'night'].forEach((key) => { cur[key] = w[key]; }); },
    pitch: (v, y) => { camPitch = v; if (y != null) camYaw = y; },
    tone: (m, e) => { renderer.toneMapping = m; renderer.toneMappingExposure = e; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); },
    crane: () => craneMode,
    me: () => [me.position.x, me.position.z, INSIDE(me.position.x, me.position.z), player.pose, me.position.y],
    intro: () => (intro ? intro.phase : 'done'),
    startIntro: () => startIntro(),
    holdIntro: () => { if (intro) intro.phase = 'hold'; },
    // what a tap at screen (x, y) would pick: with the old rule (first tapped thing, see-through leaf cards included) and the new one
    tapProbe: (sx, sy) => {
      const r = canvas.getBoundingClientRect(), p2 = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(p2, activeCam);
      const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
      const isMine = (o) => { for (let q = o; q; q = q.parent) if (q === me) return true; return false; };
      const hits = ray.intersectObjects(world.children, true).filter((h) => shown(h.object) && h.object !== rainLines && !h.object.isSprite && !isMine(h.object));
      const want = (h) => h.object.userData.tap || h.object === terrain || h.object === outerLand || h.object === water;
      const oldH = hits.find(want), newH = hits.find((h) => (foliageMeshes.indexOf(h.object) >= 0 ? tapSolid(h) : true) && h.distance > 0.3 && want(h)), gH = hits.find((h) => h.object === terrain || h.object === outerLand);
      const pt = (h) => (h ? (() => { const v = world.worldToLocal(h.point.clone()); return [+v.x.toFixed(2), +v.z.toFixed(2), h.object.userData.tap || 'ground', +h.distance.toFixed(2)]; })() : null);
      return { old: pt(oldH), now: pt(newH), ground: pt(gH), me: [+me.position.x.toFixed(2), +me.position.z.toFixed(2)] };
    },
    hallMeshes: () => { const c = {}; hall.traverse((o) => { if (!o.isMesh) return; const k = (o.parent === hall ? 'hall' : o.parent === inside ? 'inside' : o.parent.parent === inside ? 'inside>' + (o.parent.userData.tap || o.parent.type) : o.parent.type + '<' + (o.parent.parent ? o.parent.parent.type : '')) + '|' + (o.userData.tap || '-') + '|' + o.geometry.type + '|nattr' + Object.keys(o.geometry.attributes).length + '|' + (o.material.visible === false ? 'inv' : ''); c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 25); },
    drawList: () => { const fr = new THREE.Frustum(), M = new THREE.Matrix4(); activeCam.updateMatrixWorld(); M.multiplyMatrices(activeCam.projectionMatrix, activeCam.matrixWorldInverse); fr.setFromProjectionMatrix(M); const cnt = {}; const vis = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }; scene.traverse((o) => { if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine) || !vis(o) || (o.material && o.material.visible === false)) return; if (o.frustumCulled && !fr.intersectsObject(o)) return; let top = o; while (top.parent && top.parent !== world && top.parent !== scene) top = top.parent; const name = top === hall ? 'hall' : top === world ? 'world' : (top.userData.tap || top.type) + (top.isSprite ? '' : ''); const key = name + (o.isSprite ? ':sprite' : '') + (o.castShadow ? ':cs' : ''); cnt[key] = (cnt[key] || 0) + 1; }); return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 30); },
    meshCount: () => { const out = []; world.children.forEach((c) => { let n = 0; c.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) n++; }); out.push([c.type + (c.userData.tap ? ':' + c.userData.tap : '') + (c === hall ? ':HALL' : '') + (c.name || ''), n]); }); let sc = 0; scene.children.forEach((c) => { if (c !== world) c.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints) sc++; }); }); out.push(['scene-other', sc]); return out; },
    perf: () => { renderer.render(scene, activeCam); const i = renderer.info; let inst = 0, tri = 0; world.traverse((o) => { if (o.isInstancedMesh && o.visible) inst += o.count; }); return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, instances: inst, foliage: foliageMeshes.map((m) => [m.userData.tap, m.count]), shadowMap: sunLight.shadow.mapSize.x, shadowType: renderer.shadowMap.type, dpr: renderer.getPixelRatio(), terrainVerts: tGeo.attributes.position.count, outerVerts: oGeo.attributes.position.count, woodTris: woodMesh.geometry.index.count / 3, perfLvl, programs: i.programs ? i.programs.length : null, merged: window.__daoguanMerged }; },
    setXH: (n, g) => { store.set('xianghuo', n); if (g != null) store.set('gongde', g); showXH(); },
    xh: (n) => { if (n != null) { store.set('xianghuo', n); showXH(); } return [store.get('xianghuo') || 0, store.get('gongde') || 0, LB.ok, LB.web, LB.denied]; },
    // 斋堂 · 小卖部 (11-15): menu() opens today's card, eat(i) orders dish i, shop() opens the stall, buy(id) buys one thing
    menu: () => { zsOpen('menu'); const m = menuOf(bjDay()); return { day: m.day, ids: m.ids, names: m.ids.map((id) => DISH[id].n + ' ' + DISH[id].p), set: dishDesc('taocan', m) }; },
    eat: (i) => orderDish(i),
    dine: () => (dine ? { phase: dine.phase, id: dine.id, t: dine.t, dip: +(dine.dip || 0).toFixed(2), at: [+me.position.x.toFixed(2), +me.position.z.toFixed(2), +me.position.y.toFixed(3)], pose: player.pose, food: mealSlot.children.length } : null),
    dineSeat: () => ({ seat: ZSEAT, npc: ZNPC, zt: ZT, zh: ZT_H, vend: VEND, vendY: ZT_H + 0.12, stand: SHOP_STAND }),
    zhaiBook: () => { zsOpen('book'); return (store.get('zhai') || []).slice(); },
    zhaiSet: (ids) => { store.set('zhai', ids || []); return ids; },
    dayShift: (n) => { dayShift = n || 0; drawMenuBoard(); return menuOf(bjDay()).ids; },
    showDish: (id) => { if (!ZHAI_OPEN) return 0; mealClear(); const m = menuOf(bjDay()); mealSlot.add(mkDish(id, m)); return mealSlot.children[0].userData.eat.length; },
    shop: () => { zsOpen('shop'); return GOODS.map((q) => q.id + ':' + q.p); },
    buy: (id) => buyGood(id), vmPick: (id) => { if (!ZHAI_OPEN) return; vmSel = id; zsNote = ''; zsRender(); }, vmPay: () => vmBuy(), vmIcon: (id) => vmIcon(id),
    bag: () => ({ bag: Object.assign({}, store.get('bag') || {}), umb: !!own.umb, fu: !!own.fu, take: vendTake ? [vendTake.q.id, vendTake.t, vendTake.go] : null, sip: sipItem ? [sipItem.id, sipItem.t] : null, umbK: +umbK.toFixed(2), treat: { cat: FEED.cat.treatT || 0, dog: FEED.dog.treatT || 0 } }),
    zsClose: () => zsCloseUI(), zsText: () => document.getElementById('zsUI').innerText,
    meFig: () => { const f = me.userData.fig, a = f.a, p = me.position; return { dine: dine ? dine.phase : null, rise: dine ? dine.rise | 0 : 0, pose: player.pose, sit: +a.sit.toFixed(3), walk: +a.walk.toFixed(3), lap: f.lap.visible, feet: f.feet[0].visible, x: +p.x.toFixed(3), z: +p.z.toFixed(3), y: +p.y.toFixed(3), lift: +(p.y - (dine ? zFloor(p.z) : groundAt(p.x, p.z))).toFixed(3) }; },
    npcFig: () => walkers.filter((w) => w.kind === 'person').map((w) => { const f = w.g.userData.fig, a = f.a, p = w.g.position; return { dine: w.dine ? w.dine.phase : null, rise: w.dine ? w.dine.rise | 0 : 0, sit: +a.sit.toFixed(3), walk: +a.walk.toFixed(3), lap: f.lap.visible, feet: f.feet[0].visible, robeY: +f.robeM.scale.y.toFixed(3), headY: +f.headG.position.y.toFixed(3), x: +p.x.toFixed(3), z: +p.z.toFixed(3), y: +p.y.toFixed(3), lift: +(p.y - (w.dine ? zFloor(p.z) : groundAt(p.x, p.z))).toFixed(3), moving: !!w.moving, seat: !!w.seat, wait: w.wait | 0 }; }),   // (test hook: is he standing when he walks?)
    npcDine: (go) => { if (go && ZHAI_OPEN) { const w = walkers.find((q) => q.kind === 'person' && !q.dine); if (w && !npcDiner) { npcDiner = w; releaseSeat(w); w.path = null; w.wait = 0; w.g.position.set(ZT_FRONT[0] - 0.12, groundAt(ZT_FRONT[0] - 0.12, ZT_FRONT[1]), ZT_FRONT[1] + 0.04); w.dine = { phase: 'in', pts: [ZW(-0.06, 0.42), ZW(-0.06, -0.2)], trail: [[w.g.position.x, w.g.position.z]], t: 0, dip: 0 }; } } return npcDiner && npcDiner.dine ? [npcDiner.dine.phase, npcDiner.dine.t, +npcDiner.g.position.x.toFixed(2), +npcDiner.g.position.z.toFixed(2)] : null; },
    rainNow: (v) => { setRain(!!v, true); rain = v ? 1 : 0; },
    place: (x, z, ry) => { player.to = null; player.wps = null; me.position.set(x, groundAt(x, z), z); if (ry != null) me.rotation.y = ry; camAim.copy(me.position); camAim.y += 0.36; },
    book: (p) => { openBook(); if (p) renderBook(p); },
    r2: () => ({ incense: incense ? incense.phase + ':' + incense.bows : null, offered: offered.visible, sweep: sweep ? sweep.t : null, swept: +leavesSwept.toFixed(2), gStep, drawn: drawn ? drawn.full : null, pose: player.pose }),
    gua: () => openGua(),
    coin: () => openCoin(),
    coinForce: (vals, topic) => { openCoin(); gTopic = topic || ''; coinVals = vals.slice(); renderLines(); showCoinGua(); },
    guaSelfTest: () => guaSelfTest(),
    tree: () => goTree(),
    well: () => goWell(),
    xhHint: () => xhHint(),
    xhOpen: () => openXH(),
    donateNow: () => donate(),
    fudeTest: (n) => { fudePop(n); const el = document.getElementById('fudePop'); el.style.animation = 'none'; el.style.opacity = 1; el.style.transform = 'translate(-50%,-40px) scale(1.05)'; },
    wellToss: (w) => { document.getElementById('wlInput').value = w || ''; tossCoin(); },
    wellState: () => [store.get('wellCoins') || 0, store.get('wellLine') || 0, wellGlow.visible],
    viewLast: () => viewTag(myTags[myTags.length - 1]),
    drawTest: () => { const c = document.getElementById('tCanvas'), r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; },
    lastTag: () => { const w = myTags[myTags.length - 1]; return w ? [w.piv.position.x, w.piv.position.y, w.piv.position.z] : null; },
    wishCount: () => [myTags.length, wishTags.length, WISH_ANCHORS.length, JSON.stringify(store.get('wishTags'))],
    guaWith: (n, topic) => { openGua(); gTopic = topic || ''; drawn = GUA.find((q) => q.n === n); setStep(2); document.getElementById('gNum').textContent = '第' + cnNum(drawn.n) + '签'; stick.classList.add('out'); showGuaCard(); },
    zi: (k) => { if (k != null) { const orig = Math.random; Math.random = () => k / 3 + 0.01; openZi(); for (let n = 0; n < 6; n++) shakeZi(); Math.random = orig; } else openZi(); },
    showZi: () => showZi(),
    pour: () => pourTea(),
    tea: (k) => pickTea(k),
    teaState: () => [teaPick, pour ? pour.t : null, +pot.rotation.z.toFixed(2), pourStream.visible, player.pose],
    rainOff: () => { setRain(false, true); rain = 0; },
    vis: (k, v) => { if (k === 'fol') foliageMeshes.forEach((m) => { m.visible = v; }); if (k === 'wood') woodMesh.visible = v; },
    folInfo: () => foliageMeshes.map((m) => { const b = new THREE.Box3(), M = new THREE.Matrix4(), P = new THREE.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); P.setFromMatrixPosition(M); b.expandByPoint(P); } return [m.userData.tap, m.count, b.min.toArray().map((v) => +v.toFixed(1)), b.max.toArray().map((v) => +v.toFixed(1))]; }),
    capHold: (txt) => { caption.textContent = txt; caption.classList.add('on'); clearTimeout(capTimer); },
    face: (x, z) => { me.rotation.y = Math.atan2(-(z - me.position.z), x - me.position.x); },
    yaw: (y, p) => { camYaw = y; if (p != null) camPitch = p; pitchTo = null; camAim.copy(me.position); camAim.y += 0.36; },
    // walkability check: n trips between random places and every point of interest, moved exactly like you are
    sim: (n) => {
      const res = { trips: 0, gaveUp: 0, water: 0, bellJump: 0, hallBack: 0, far: 0, frames: 0, bad: [] };
      const pois = [BELL_STAND, [STOOL.x - 0.3, STOOL.z], [LOOK[0] + 0.3, LOOK[1]], [7.3, -7.3], [WELL[0] - 0.62, WELL[1] + 0.2], pavLocal(-0.05, 0.3), [HX, HZ + 0.4], [HX - 0.5 * HS, HZ + 0.3 * HS], [HX + 1.62 * HS, HZ - 0.25 * HS], [PX + 0.1 * PS, PZ - 1.25 * PS], START, [GATE[0], GATE[1]], [-7.5, 2.0], [0.5, -8.5]];
      const p = new THREE.Vector3(START[0], 0, START[1]); let R2 = 12345; const rr = () => { R2 = (R2 * 16807) % 2147483647; return (R2 - 1) / 2147483646; };
      for (let k = 0; k < n; k++) {
        let tx, tz;
        if (rr() < 0.5) { const q = pois[Math.floor(rr() * pois.length)]; tx = q[0]; tz = q[1]; } else { tx = (rr() - 0.5) * 19.2; tz = (rr() - 0.5) * 19.2; }
        if (pondD(tx, tz) < 0.88) { const a = Math.atan2((tz - PZ) / PRZ, (tx - PX) / PRX); tx = PX + Math.cos(a) * PRX * 0.9; tz = PZ + Math.sin(a) * PRZ * 0.9; }
        const wps = route(p.x, p.z, tx, tz), end = wps[wps.length - 1];
        let best = null, stall = 0, f = 0, done = false;
        while (f++ < 8000) {
          const to = wps[0], dx = to[0] - p.x, dz = to[1] - p.z, d = Math.hypot(dx, dz), sp = 0.022;
          if (d < sp * 1.5) { best = null; stall = 0; if (wps.length > 1) { wps.shift(); continue; } done = true; break; }
          const wasBell = onBell(p.x, p.z), wasHall = onHall(p.x, p.z);
          p.x += dx / d * sp; p.z += dz / d * sp; steer(p);
          if (pondD(p.x, p.z) < 0.95) res.water++;
          if (!wasBell && onBell(p.x, p.z) && bellLocal(p.x, p.z)[0] < 0.5) res.bellJump++;
          if (onHall(p.x, p.z) && (p.z - HZ) / HS < HBZ - 0.08 && !wasHall) { /* stepping onto the back strip behind the wall is fine */ }
          if (onHall(p.x, p.z) && (p.z - HZ) / HS > HBZ + 0.05 && wasHall && false) res.hallBack++;
          if (best == null || d < best - 0.01) { best = d; stall = 0; } else if (++stall > 90) { best = null; stall = 0; if (wps.length > 1) wps.shift(); else break; }
        }
        res.frames += f; res.trips++;
        const miss = Math.hypot(p.x - end[0], p.z - end[1]);
        if (!done) { res.gaveUp++; if (res.bad.length < 12) res.bad.push([+tx.toFixed(2), +tz.toFixed(2), +p.x.toFixed(2), +p.z.toFixed(2), +miss.toFixed(2)]); }
        if (Math.hypot(p.x - tx, p.z - tz) > 0.8) res.far++;
      }
      return res;
    },
    fps: () => perfLvl,
    hall: () => [HX, HZ, HS],
    feed: () => ({ cat: [FEED.cat.want, FEED.cat.lvl, FEED.cat.stand], dog: [FEED.dog.want, FEED.dog.lvl, FEED.dog.stand], slots: Object.keys(HI3D), zt: ZT_FRONT, h: [ZT_H, H(ZT[0] - 1.5, ZT[1] - 0.8), H(ZT[0] + 1.5, ZT[1] + 0.8)] }),
    spots: () => ({ start: START, gate: GATE, bell: BELL_STAND, bellFoot: BELL_FOOT, look: LOOK, bamboo: BAMBOO, tea: TEA_AT, well: WELL, pav: PAV, pond: [PX, PZ] }),
    ground: (x, z) => groundAt(x, z),
    obst: () => OBST.map((o) => [o.x, o.z, o.r, o.nav ? 1 : 0, o.edge ? 1 : 0]),
    grid: () => ({ GC, GN, HALF, free: Array.from(gridFree), caps: CAPS }),
    version: VERSION,
    lotSpot: () => ({ at: LOT_AT, stand: LOT_STAND, ry: LOT_RY }),
    ddj: () => ({ at: ddjAt, read: ddjGot(), n: DDJ.length, today: ddjToday(), raw: store.get('ddj') }),
    ddjOpen: (i) => showChapter(i), ddjToc: () => tocOpen(), ddjTocClose: () => tocClose(), ddjAll: () => DDJ,
    route: (fx, fz, tx, tz) => route(fx, fz, tx, tz),
    shadow: () => [sunLight.target.position.x, sunLight.target.position.z, sunLight.shadow.camera.right],
    amb: () => ({ birds: amb.birdCalls ? amb.birdCalls.length : 0, nextBird: +amb.nextBird.toFixed(1), on: amb.on, muted: amb.muted, state: actx ? actx.state : null, loading: amb.loading, files: amb.files ? BEDS.map((k) => { const f = amb.files[k]; return [k, f.ok, f.src ? +f.src.buffer.duration.toFixed(2) : 0, f.src ? [f.src.loopStart, +f.src.loopEnd.toFixed(2)] : null, +f.bed.gain.value.toFixed(3)]; }) : null, synth: !!amb.synthOn, ctxTime: actx ? +actx.currentTime.toFixed(1) : 0 }),
    zoomOut: () => { if (follow) document.getElementById('zoom').click(); },
    ticks: (n) => { for (let k = 0; k < n; k++) stepWorld(); },
    pets: () => ({ cat: catAct ? catAct.kind + ':' + (catAct.phase || '') + ':' + catAct.t : null, catTrip: catTrip ? catTrip.phase : null, catSpot, catAt: [+cat.position.x.toFixed(2), +cat.position.z.toFixed(2), +(cat.position.y - groundAt(cat.position.x, cat.position.z)).toFixed(3)], dog: dogB ? dogB.kind + ':' + (dogB.phase || '') + ':' + dogB.t : null, dogAt: [+dog.position.x.toFixed(2), +dog.position.z.toFixed(2), +dog.rotation.z.toFixed(2)], stick: dogStick.visible, eat: { cat: [EAT.cat.ph, +EAT.cat.dip.toFixed(2), +EAT.cat.off.toFixed(2), EAT.cat.to], dog: [EAT.dog.ph, +EAT.dog.dip.toFixed(2), +EAT.dog.off.toFixed(2), EAT.dog.to] }, idleT, lure: fishLure, fish: fishes.map((f) => [+f.g.position.x.toFixed(2), +f.g.position.z.toFixed(2)]), birds: birds.map((b) => b.mode + (b.watched ? '*' : '')), gifts: gifts.length }),
    petGo: (k, a, b) => { if (k !== 'dogMe' && k !== 'pair') catEnd(); const f = { hunt: catHunt, pond: catPond, catMe: catToMe, dogMe: dogToMe, pair: pairPlay }[k]; return f ? f(a, b) : 'no such'; },   // (debug: start one now)
    camDist: (v) => { dbgDist = v || 0; }, camFree: (a) => { dbgCam = a || null; },   // (debug: a closer follow camera / a fixed camera [ex,ey,ez, ax,ay,az] for screenshots; 0 / null = normal)
    occDump: () => occluders.map((o, n) => { const out = []; o.updateMatrixWorld(true); o.traverse((m) => { if (!(m.isMesh || m.isSprite) || (m.material && m.material.visible === false)) return; const b = new THREE.Box3().setFromObject(m); let p = '', u = 0; for (let q = m.parent; q && q !== world; q = q.parent) { p += q === o ? '' : '>'; if (q.userData.occUnit) u = 1; } out.push([p + (m.isSprite ? 'spr' : m.material.color ? m.material.color.getHexString() : '?'), +b.min.x.toFixed(2), +b.min.y.toFixed(2), +b.min.z.toFixed(2), +b.max.x.toFixed(2), +b.max.y.toFixed(2), +b.max.z.toFixed(2), u, noOccOf(m) ? 1 : 0, m.visible ? 1 : 0]); }); return [n, out]; }),
    occHidden: () => hiddenOcc.map((m) => (m.isMesh ? 'mesh:' + (m.material.color ? m.material.color.getHexString() : '') : 'unit:' + m.children.length)),
    eatState: () => EAT, feedSpots: () => ({ cat: FEED.cat, dog: FEED.dog }),
    petPlace: (who, x, z) => { const g = who === 'dog' ? dog : cat; if (who === 'cat') { catTrip = null; catSpot = -1; } else { dogW.path = null; dogW.wait = 600; } g.position.set(x, groundAt(x, z), z); },
    go: (x, z) => walkTo(x, z),
    joy: (x, y, on) => { if (on != null) joyShow(!!on); joySet(x || 0, y || 0); return [joy.on, joy.x, joy.y]; },
    place: (x, z) => { player.to = null; standUp(); me.position.set(x, groundAt(x, z), z); camAim.set(x, groundAt(x, z) + 0.36, z); },
    act: (n) => actions[n](),
    npc: () => walkers.map((w) => [w.kind, w.act || null, w.seat ? w.seat.kind : null, +w.g.position.x.toFixed(2), +w.g.position.z.toFixed(2), w.wait | 0, w.path ? w.path.length : 0]),
    hurry: () => walkers.forEach((w) => { w.speed *= 6; w.wait = Math.min(w.wait, 5); }),
    cam: () => [eye.position.x, eye.position.y, eye.position.z, camAim.x, camAim.y, camAim.z, follow],
    meAt: () => { const v = new THREE.Vector3(); me.getWorldPosition(v); v.y += 0.25; v.project(activeCam); const r = canvas.getBoundingClientRect(); return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top]; },
    land: () => { craneMode = 'down'; modeT = 0; craneFrom.copy(crane.position); },
    stand: () => { craneMode = 'stand'; modeT = 0; },
    where: (name) => {
      let found = null;
      world.traverse((o) => { if (!found && o.userData.tap === name) found = o; });
      if (!found) return null;
      const v = new THREE.Vector3(); found.getWorldPosition(v); v.project(activeCam);
      const r = canvas.getBoundingClientRect();
      return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top];
    },
  };
  const nextTime = () => { time = ORDER[(ORDER.indexOf(time) + 1) % ORDER.length]; timeAt = t; timeAtMs = performance.now(); say(TIMES[time].word); };

  const ray = new THREE.Raycaster();
  const pt = new THREE.Vector2();
  let dragging = false, moved = 0, lastX = 0, spin = 0;
  canvas.addEventListener('pointerdown', (e) => { startAmbient(); dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; spin = 0; canvas.setPointerCapture(e.pointerId); });
  let camYaw = Math.atan2(START[0] - GATE[0], START[1] - GATE[1]), camPitch = 0.14;   // behind you and low, looking up the stairway at the gate
  const occRay = new THREE.Raycaster(), camDir = new THREE.Vector3(), hiddenOcc = [];
  const occluders = [hall, bellHouse, gate, burner, pavilion, well, lookout, tea, zhaitang].concat(ZHAI_OPEN ? [vend] : [], lanterns, pathLamps);
  // every solid piece of those buildings, with a bounding sphere, so anything right in front of the lens can step aside too
  let occMeshes = null;
  const occSph = new THREE.Sphere(), occV = new THREE.Vector3();
  const noOccOf = (o) => { for (let q = o; q && q !== world; q = q.parent) if (q.userData.noOcc) return true; return false; };
  // 崽 11-15: the tea table stepped aside for the camera and left its cups hanging in the air. Things that stand on one another
  // go together now: a group marked occUnit is hidden and shown as one piece (the table with its pot, cups and steam; the well
  // with its bucket and rope; the burner with its incense; a lantern; the vending machine).
  const teaSet = new THREE.Group(); teaSet.userData.occUnit = 1;
  tea.children.slice().forEach((c) => { if (!(c.material && c.material.visible === false) && Math.hypot(c.position.x, c.position.z) < 0.5) teaSet.add(c); });   // (the four stools stay their own)
  tea.add(teaSet);
  [well, burner, vend].concat(lanterns, pathLamps).forEach((g) => { g.userData.occUnit = 1; });
  const occUnitOf = (o) => { for (let q = o; q && q !== world; q = q.parent) if (q.userData.occUnit) return q; return o; };
  const occShown = (o) => { for (let q = o; q && q !== world; q = q.parent) if (!q.visible) return false; return true; };
  const occHide = (m) => { const u = occUnitOf(m); if (u.visible) { u.visible = false; hiddenOcc.push(u); } };
  const getOccMeshes = () => {
    if (occMeshes) return occMeshes;
    occMeshes = [];
    occluders.forEach((o) => o.traverse((m) => { if (m.isMesh && m.material && m.material.visible !== false && m !== hallRoof && !m.userData.noOcc) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); occMeshes.push(m); } }));
    return occMeshes;
  };
  let lastY = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (follow) { camYaw -= dx * 0.008; camPitch = Math.max(0.08, Math.min(0.9, camPitch + dy * 0.004)); pitchTo = null; }
    else world.rotation.y += dx * 0.008;
  });
  const tapSolid = (h) => {
    if (h.distance < 1.6) return false;
    const img = h.object.material.map && h.object.material.map.image; if (!img || !h.uv) return true;
    if (!img.__alpha) { try { img.__alpha = img.getContext('2d').getImageData(0, 0, img.width, img.height); } catch (e2) { return true; } }
    const A = img.__alpha, px = Math.min(A.width - 1, Math.max(0, Math.floor(h.uv.x * A.width))), py = Math.min(A.height - 1, Math.max(0, Math.floor((1 - h.uv.y) * A.height)));
    return A.data[(py * A.width + px) * 4 + 3] > 127;
  };
  canvas.addEventListener('pointerup', (e) => {
    dragging = false;
    if (moved > 14) return;   // (a finger wobbles a few pixels on a tap; it was being read as a drag)
    if (card.classList.contains('on')) { card.classList.remove('on'); card.classList.remove('read'); return; }
    const r = canvas.getBoundingClientRect();
    pt.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pt.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(pt, activeCam);
    const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const isMine = (o) => { for (let q = o; q; q = q.parent) if (q === me) return true; return false; };
    const inHall = INSIDE(me.position.x, me.position.z);
    const hits = ray.intersectObjects(world.children, true).filter((h) => shown(h.object) && h.object !== rainLines && h.object !== me && !h.object.isSprite && !isMine(h.object));
    // leaves are cards: a tap through the see-through part of a card, or through the cards that dissolve right in front of the
    // lens, used to count as tapping that tree — and you'd walk off toward a point beside (or behind) the camera. Skip those.
    const isFol = (o) => foliageMeshes.indexOf(o) >= 0;
    const solidLeaf = tapSolid;
    const hit = hits.find((h) => (isFol(h.object) ? solidLeaf(h) : true) && h.distance > 0.3 && (h.object.userData.tap || h.object === terrain || h.object === outerLand || h.object === water));
    if (!hit) { nextTime(); return; }
    const lp = world.worldToLocal(hit.point.clone());
    let k = hit.object.userData.tap;
    if (k === 'tree') k = treeAt(lp.x, lp.z);
    if (k === 'wish') k = 'wishtree';
    if (k === 'wishtag') { viewTag(hit.object.userData.wish); return; }
    if (k === 'wishtree') { tap(k); return; }
    if (k === 'stairs') k = null;   // the stairway is just ground to walk on
    if (k === 'tea' && Math.hypot(lp.x - TEA_AT[0], lp.z - TEA_AT[1]) < 0.22 && lp.y > H(TEA_AT[0], TEA_AT[1]) + 0.42) k = 'teapot';   // the pot itself, not the table
    if (k === 'bell' || k === 'bellStep' || k === 'gdBox' || k === 'broom' || k === 'leaves' || k === 'teapot' || k === 'catBowl' || k === 'dogBowl') { tap(k); return; }
    if (k === 'lookout') { walkTo(lp.x, lp.z, () => tap('lookout')); return; }
    if (k === 'zhaitang' || k === 'zhaiMenu' || k === 'shop') { tap(k); return; }
    if (k === 'lots') { actions.lots(); return; }   // (0.5.1: always to the standing place in front of the table, never to a point beside or behind it)
    if (k === 'hall') { walkTo(HX, HZ + 0.4, () => say('走进正殿。里面很安静。')); say('往正殿里走。'); return; }
    if (k && k !== 'pond') {
      const dx = lp.x - me.position.x, dz = lp.z - me.position.z, d = Math.hypot(dx, dz);
      if (d > 0.7 && !['crane', 'sparrow', 'dao'].includes(k)) walkTo(lp.x - dx / d * 0.35, lp.z - dz / d * 0.35, () => tap(k));
      else tap(k);
      return;
    }
    if (k === 'pond') tap('pond');
    tapAt(lp.x, lp.z);
    walkTo(lp.x, lp.z);
  });

  const OV_HALF = 8.9 * N / 12.5;   // the overview frames the whole (bigger) mountain
  let fullHalf = OV_HALF, zoomHalf = OV_HALF, follow = true, aspectNow = 1;
  const camAim = new THREE.Vector3(0, -0.6, 0), camOff = new THREE.Vector3(26, 21, 26);
  const applyZoom = () => { Object.assign(camera, { left: -zoomHalf * aspectNow, right: zoomHalf * aspectNow, top: zoomHalf, bottom: -zoomHalf }); camera.updateProjectionMatrix(); };
  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(dprCap, Math.sqrt(2e6 / Math.max(1, w * h))));
    renderer.setSize(w, h, false);
    aspectNow = w / h;
    fullHalf = Math.max(OV_HALF / aspectNow, OV_HALF);
    applyZoom();
    eye.aspect = aspectNow; eye.fov = aspectNow < 0.75 ? 62 : 52; eye.updateProjectionMatrix();
  };
  const zoomBtn = document.getElementById('zoom');
  if (zoomBtn) zoomBtn.addEventListener('click', (e) => {
    e.stopPropagation(); follow = !follow; zoomBtn.textContent = follow ? '🗺' : '🧍';
    if (follow) { camYaw -= world.rotation.y; world.rotation.y = 0; }
    say(follow ? '回到你身边。' : '看看整座山。');
  });
  window.addEventListener('resize', resize);
  resize();

  // ---------------- the walking stick (崽 11-14, a player asked for buttons): optional, off until you switch it on at the top
  // right, remembered. It walks you by the same ground rules as a tap: steer() for water and obstacles, the walk grid for walls
  // and edges, the bell platform only by its steps. Direction is relative to the camera; speed follows how far the stick is pushed.
  const joy = { on: false, x: 0, y: 0, id: null, m: 0 }, joyP = { x: 0, z: 0 };
  const joyEl = document.getElementById('joy'), joyNub = document.getElementById('joyNub'), joyBtn = document.getElementById('joyBtn');
  const joySet = (x, y) => { const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } joy.x = x; joy.y = y; if (joyNub) joyNub.style.transform = joyNub.style.webkitTransform = 'translate(' + x * 32 + 'px,' + y * 32 + 'px)'; };
  const joyShow = (on) => { joy.on = on; joy.id = null; joySet(0, 0); if (joyEl) joyEl.classList.toggle('on', on); if (joyBtn) joyBtn.classList.toggle('on', on); };
  if (joyEl) {
    // (11-17 v26) stuck-knob fix (iPhone: knob stayed at the edge after letting go and you kept running): the stick follows only its
    // own pointer, captured; any way that pointer can end (up, cancel, lost capture, touchend/cancel, blur, hidden, context menu)
    // lets go; and a move with no button held, lets go too (a still finger is a real hold, so no timer).
    let joyT = 0, joyHeld = 0;
    const rel = () => { if (joy.id != null) { const id = joy.id; joy.id = null; try { joyEl.releasePointerCapture(id); } catch (e2) { /* fine */ } } joyHeld = 0; joySet(0, 0); };
    const mv = (e) => { if (e.pointerId !== joy.id) return; if (e.pointerType !== 'touch' && e.buttons === 0) { rel(); return; } joyT = performance.now(); const r = joyEl.getBoundingClientRect(); joySet((e.clientX - r.left - r.width / 2) / 32, (e.clientY - r.top - r.height / 2) / 32); };
    const up = (e) => { if (e.pointerId === joy.id) rel(); };
    joyEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (joy.id != null && joy.id !== e.pointerId) return; startAmbient(); joy.id = e.pointerId; joyHeld = 1; joyT = performance.now(); try { joyEl.setPointerCapture(e.pointerId); } catch (e2) { /* fine */ } mv(e); });
    joyEl.addEventListener('pointermove', mv); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => joyEl.addEventListener(t, up));
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
    const tEnd = (e) => { if (joy.id == null) return; const ts = e.touches; if (!ts || !ts.length) { rel(); return; } let ours = false; for (let k = 0; k < ts.length; k++) { const r = joyEl.getBoundingClientRect(), t = ts[k]; if (t.clientX > r.left - 40 && t.clientX < r.right + 40 && t.clientY > r.top - 40 && t.clientY < r.bottom + 40) ours = true; } if (!ours) rel(); };
    window.addEventListener('touchend', tEnd, true); window.addEventListener('touchcancel', tEnd, true);
    window.addEventListener('blur', rel); document.addEventListener('visibilitychange', () => { if (document.hidden) rel(); }); joyEl.addEventListener('contextmenu', (e) => { e.preventDefault(); rel(); });
    window.addEventListener('pointermove', (e) => { if (joy.id != null && e.pointerId === joy.id) joyT = performance.now(); }, true);
  }
  if (joyBtn) joyBtn.addEventListener('click', (e) => { e.stopPropagation(); joyShow(!joy.on); store.set('joy', joy.on); say(joy.on ? '摇杆开了，在右下角。点地面也还能走。' : '摇杆收起来了。'); });
  storeReady.then(() => { if (store.get('joy') === true) joyShow(true); });
  const joyStep = () => {
    let m = joy.on ? Math.hypot(joy.x, joy.y) : 0;
    if (m < 0.18) { joy.m = 0; return 0; }
    const ux = joy.x / m, uy = joy.y / m;
    joy.m = m = Math.min(1, (m - 0.18) / 0.82);
    if (dine) { dineLeave(); return 0; }   // (seated in the 斋堂: out by the door first, then the stick is yours)
    // your hand on the stick takes over from a tap-walk, the opening walk, a seat or a pose: stand up first
    if (player.to || intro || player.pose !== 'stand' || player.seat) { player.to = null; player.wps = null; player.then = null; intro = null; standUp(); }
    if (incense) { incense = null; handSticks.visible = false; }
    if (sweep) { sweep = null; handBroom.visible = false; broom.visible = true; }
    if (hintEl && !hintEl.classList.contains('gone')) hintEl.classList.add('gone');
    const a = (follow ? camYaw : Math.PI / 4) - world.rotation.y;   // where the camera looks from, in the mountain's own frame
    const dx = Math.cos(a) * ux + Math.sin(a) * uy, dz = -Math.sin(a) * ux + Math.cos(a) * uy;
    const p = me.position, ox = p.x, oz = p.z, sp = 0.022 * m, L = HALF - 0.4, k0 = gIdx(ox, oz), b0 = onBell(ox, oz);
    if (k0 < 0 || !gridFree[k0]) {
      // standing in something's margin (just up from a stool, a cushion, the daybed): step out on the side the stick points to
      const q = nearestFree(ox, oz, ox + dx, oz + dz), tx = gX(q % GN) - ox, tz = gX((q / GN) | 0) - oz, d = Math.hypot(tx, tz) || 1;
      p.x += tx / d * sp; p.z += tz / d * sp;
    } else {
      // straight if the way is open, else slide along whatever is in the way
      for (const r of [0, 0.6, -0.6, 1.2, -1.2]) {
        const c = Math.cos(r), s = Math.sin(r), q = r ? sp * c : sp;
        joyP.x = Math.max(-L, Math.min(L, ox + (dx * c - dz * s) * q)); joyP.z = Math.max(-L, Math.min(L, oz + (dx * s + dz * c) * q));
        steer(joyP);
        const k = gIdx(joyP.x, joyP.z);
        if (k >= 0 && gridFree[k] && (onBell(joyP.x, joyP.z) === b0 || ptSeg(joyP.x, joyP.z, BELL_FOOT[0], BELL_FOOT[1], BELL_LIP[0], BELL_LIP[1]) < 0.3)) { p.x = joyP.x; p.z = joyP.z; break; }
      }
    }
    me.rotation.y = Math.atan2(-dz, dx); player.phase += 0.4 * m;
    return m;
  };

  let theta = 0.5;
  let craneMode = 'fly', modeT = 900, dripAt = -1e9;   // first landing comes ~10 s after opening
  const craneFrom = new THREE.Vector3(), craneTo = new THREE.Vector3();
  const flyAt = (th, v) => {
    const R = 8.5 + Math.sin(th * 0.6) * 2.2;
    return v.set(Math.cos(th) * R, 4.2 + Math.sin(th * 1.3) * 0.9, Math.sin(th) * R * 0.9);
  };
  const setCrane = (v) => {
    const dx = v.x - crane.position.x, dz = v.z - crane.position.z;
    crane.position.copy(v);
    if (Math.abs(dx) + Math.abs(dz) > 1e-4) crane.rotation.y = Math.atan2(-dz, dx);
  };
  // the sun's shadow box follows you up close (sharp shadows where you are), and covers the whole mountain from above
  scene.add(sunLight.target);
  const SUN_OFF = new THREE.Vector3(-9, 16, 8);
  let shadowMode = '';
  const aimShadow = () => {
    const mode = follow ? 'near' : 'far', sc2 = sunLight.shadow.camera;
    if (mode !== shadowMode) { shadowMode = mode; const e = follow ? 8 : 15; Object.assign(sc2, { left: -e, right: e, top: e, bottom: -e, far: follow ? 40 : 60 }); sc2.updateProjectionMatrix(); }
    if (follow) { const cx = Math.round(me.position.x * 4) / 4, cz = Math.round(me.position.z * 4) / 4; sunLight.target.position.set(cx, 0.5, cz); }
    else sunLight.target.position.set(0, 0, 0);
    sunLight.position.copy(sunLight.target.position).add(SUN_OFF);
  };
  // ================= v0.4: the cat and 大黄 a little more alive, and a little clingier =================
  // Three red carp just under the pond's surface (only their backs break it), so the cat has something to watch. Fixed
  // numbers, not rnd(): the seeded layout of everything else stays where it was.
  const fishes = [];
  {
    const koi = [std(0xe0703a, 0.5), std(0xf0e8dc, 0.5), std(0xd65a32, 0.5)];
    [[0.3, -0.2, 0.4], [-0.35, 0.15, 2.2], [0.1, 0.45, 4.1]].forEach((p, n) => {
      const g = new THREE.Group(); g.scale.set(1.25, 1, 1.25);   // (a little bigger, same height in the water)
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6), koi[n]); body.scale.set(1.7, 0.3, 0.62); g.add(body);
      if (n === 1) { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 5), koi[0]); sp.scale.set(1.3, 0.4, 0.9); sp.position.set(0.03, 0.006, 0); g.add(sp); }
      const tail = new THREE.Group(); tail.position.x = -0.075; g.add(tail);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.06, 4), koi[n]); fin.rotation.z = -Math.PI / 2; fin.scale.set(0.25, 1, 1); fin.position.x = -0.022; tail.add(fin);
      g.traverse((o) => { if (o.isMesh) o.userData.tap = 'pond'; });
      g.position.set(p[0], 0.017, p[1]); g.rotation.y = p[2];
      pond.add(g);
      fishes.push({ g, tail, h: p[2], tx: p[0], tz: p[1], sp: 0.0022 + n * 0.0004, ph: n * 2 });
    });
  }
  const FISH_RX = 0.86, FISH_RZ = 0.68;   // where they swim, in pond units: inside the water, clear of the rim stones
  let fishLure = null;   // a point by the rim (pond units) one carp keeps drifting back to while the cat sits there
  const stepFish = () => {
    fishes.forEach((f, n) => {
      const g = f.g, lured = fishLure && n === 0 && catAct && catAct.kind === 'pond';
      let tx = f.tx, tz = f.tz;
      if (lured) { tx = fishLure[0] + Math.sin(t * 0.02) * 0.06; tz = fishLure[1] + Math.cos(t * 0.017) * 0.05; }
      const dx = tx - g.position.x, dz = tz - g.position.z, d = Math.hypot(dx, dz);
      if (!lured && d < 0.08) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()); f.tx = Math.cos(a) * r * FISH_RX; f.tz = Math.sin(a) * r * FISH_RZ; }
      let turn = Math.atan2(-dz, dx) - f.h; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      f.h += Math.max(-0.03, Math.min(0.03, turn));
      const sp = lured ? Math.min(f.sp, d * 0.02) : f.sp;
      g.position.x += Math.cos(f.h) * sp; g.position.z -= Math.sin(f.h) * sp;
      const e = Math.hypot(g.position.x / FISH_RX, g.position.z / FISH_RZ); if (e > 1.05) { g.position.x *= 1.05 / e; g.position.z *= 1.05 / e; }
      g.rotation.y = f.h;
      f.tail.rotation.y = Math.sin(t * 0.25 + f.ph) * (0.25 + sp * 120);
    });
  };
  // a line about the animals only when you're near enough to see it, nothing else is being said or open, and not too often
  const PET_PANELS = '#card.on,#ddjToc.on,#gCard.on,#gdUI.on,#guaUI.on,#nameUI.on,#qingUI.on,#shareUI.on,#tagView.on,#teaUI.on,#treeUI.on,#wellUI.on,#wishChoose.on,#wishUI.on,#xhCard.on';
  let petSaidAt = -1e9;
  const petSay = (text, at) => {
    if (intro || player.pose === 'sit' || caption.classList.contains('on')) return false;
    if (Math.hypot(me.position.x - at.x, me.position.z - at.z) > 3.2 || performance.now() - petSaidAt < 20000) return false;
    if (document.querySelector(PET_PANELS)) return false;
    petSaidAt = performance.now(); say(text); return true;
  };
  const turnTo = (g, x, z, k) => { let d = Math.atan2(-(z - g.position.z), x - g.position.x) - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * k; };
  const freeAt = (p) => gridFree[gIdx(p[0], p[1])] === 1 && !onBell(p[0], p[1]);
  // a free place right beside you (side 1 = your right, -1 = your left), else in front or behind; null if there's none
  const besideMe = (side) => {
    const a = me.rotation.y, fx = Math.cos(a), fz = -Math.sin(a), lx = -fz, lz = fx;
    const tries = [[side * 0.3, 0.12], [-side * 0.3, 0.12], [side * 0.28, -0.2], [0, 0.4], [0, -0.38]];
    for (const q of tries) {
      const p = clear([me.position.x + lx * q[0] + fx * q[1], me.position.z + lz * q[0] + fz * q[1]], 0.03);
      if (freeAt(p) && Math.hypot(p[0] - me.position.x, p[1] - me.position.z) < 0.75) return p;
    }
    return null;
  };
  let idleT = 0, catAct = null, catActAt = -1e9, catNearAt = -1e9, dogB = null, dogNearAt = -1e9, pairAt = -1e9, dogPitch = 0, dogDrop = 0;
  const catOnGround = () => cat.position.y - groundAt(cat.position.x, cat.position.z) < 0.05;
  const catEnd = (wait) => {
    const c = catAct; if (!c) return;
    if (c.b) c.b.watched = false;
    if (c.kind === 'pond') fishLure = null;
    if (c.kind === 'near') catNearAt = t; else catActAt = t;   // (the next one is counted from when this one ends)
    cat.rotation.x = 0; catAct = null; catWait = wait != null ? wait : 240 + Math.random() * 360;   // then back to one of its spots
  };
  // ---- 大黄: walks by the walker paths (route), with a call back on arrival; dogB is what he's up to ----
  const dogGo = (x, z) => {
    const b = dogB;
    dogW.path = route(dog.position.x, dog.position.z, x, z); dogW.wait = 0; dogW.best = null; dogW.stall = 0;
    dogW.arrive = { wait: 1e6, then: () => { if (dogB === b) b.arrived = true; } };
    b.arrived = false; b.going = true; b.arr = dogW.arrive; b.at = [x, z];
  };
  const dogEnd = () => {
    if (!dogB) return;
    if (dogB.kind === 'me') dogNearAt = t;
    dogStick.visible = false; dogB = null;
    dogW.path = null; dogW.arrive = null; dogW.wait = 90 + Math.random() * 200;
    dog.userData.legs.forEach((l) => { l.rotation.z = 0; });
  };
  const dogFree = () => !dogB && !(petTrick && petTrick.who === 'dog') && !dogW.sheltering;
  const fetchSpot = () => {
    for (let k = 0; k < 6; k++) { const a = Math.random() * 6.283, r = 1.3 + Math.random() * 0.7, p = clear([dog.position.x + Math.cos(a) * r, dog.position.z + Math.sin(a) * r], 0.03); if (freeAt(p)) return p; }
    return null;
  };
  // comes to keep you company: sits by you, or brings a stick first, or runs rings round you wagging, and follows if you move off
  const dogToMe = (force) => {
    const p = besideMe(1); if (!p) return false;
    dogNearAt = t;
    const r = Math.random(), kind = force || (r < 0.18 && cur.night < 0.5 ? 'stick' : r < 0.5 ? 'circle' : 'sit');
    dogB = { kind: 'me', phase: 'go', t: 0, dur: 1500 + Math.random() * 1200, follows: 0, stick: kind === 'stick', circle: kind === 'circle' };
    if (dogB.stick) { const f = fetchSpot(); if (f) { dogGo(f[0], f[1]); dogB.phase = 'fetch'; return true; } dogStick.visible = true; }
    dogGo(p[0], p[1]); return true;
  };
  const stepDog = () => {
    const b = dogB;
    let tp = 0, td = 0;   // pose: pitch (+ sits up) and drop (lies down)
    if (b) {
      b.t++; b.selfMove = false;
      const md = Math.hypot(me.position.x - dog.position.x, me.position.z - dog.position.z);
      if (rain > 0.5 || b.t > b.dur || (b.going && !b.arrived && dogW.arrive !== b.arr)) dogEnd();   // (rain, done, or the way got lost)
      else if (b.kind === 'me') {
        if (b.phase === 'fetch') {
          if (b.arrived) { dogStick.visible = true; const p = besideMe(1); if (p) { b.phase = 'go'; dogGo(p[0], p[1]); } else dogEnd(); }
        } else if (b.phase === 'go') {
          if (b.arrived) {
            dog.rotation.y = Math.atan2(-(me.position.z - dog.position.z), me.position.x - dog.position.x);
            if (b.stick) { b.stick = false; dogStick.visible = false; dropGift('stick'); popHeart(dog.position); petSay('大黄叼来一根树枝，放在你脚边。', dog.position); b.phase = 'sit'; }
            else if (b.circle) { b.circle = false; b.phase = 'circle'; b.ang = Math.atan2(-(dog.position.z - me.position.z), dog.position.x - me.position.x); b.spun = 0; petSay('大黄绕着你转圈，尾巴摇个不停。', dog.position); }
            else { b.phase = 'sit'; if (!b.said) b.said = petSay('大黄跑过来，挨着你坐下。', dog.position); }
          } else if (b.t % 60 === 0 && Math.hypot(b.at[0] - me.position.x, b.at[1] - me.position.z) > 0.8) { const p = besideMe(1); if (p) dogGo(p[0], p[1]); else dogEnd(); }   // you moved: aim for where you are now
        } else if (b.phase === 'circle') {
          b.selfMove = true; dogW.wait = Math.max(dogW.wait, 2);
          b.ang += 0.045; b.spun += 0.045;
          const tx = me.position.x + Math.cos(b.ang) * 0.42, tz = me.position.z - Math.sin(b.ang) * 0.42, dx = tx - dog.position.x, dz = tz - dog.position.z, d = Math.hypot(dx, dz);
          if (d > 0.002) { const s = Math.min(0.016, d); dog.position.x += dx / d * s; dog.position.z += dz / d * s; steer(dog.position); dog.rotation.y = Math.atan2(-dz, dx); }
          dogW.phase += 0.5;
          dog.position.y = groundAt(dog.position.x, dog.position.z) + Math.abs(Math.sin(dogW.phase)) * 0.015;
          dog.userData.legs.forEach((l, n) => { l.rotation.z = Math.sin(dogW.phase + (n % 2) * Math.PI) * 0.5; });
          dog.userData.tail.rotation.x = Math.sin(t * 0.8) * 0.7;
          if (b.spun > Math.PI * 4) { b.phase = 'sit'; dog.userData.legs.forEach((l) => { l.rotation.z = 0; }); }
        } else if (b.phase === 'sit') {
          tp = 0.32; td = -0.012; turnTo(dog, me.position.x, me.position.z, 0.08);
          if (md > 1.0) { const p = b.follows++ < 2 ? besideMe(1) : null; if (p) { b.phase = 'go'; dogGo(p[0], p[1]); } else dogEnd(); }   // you walked off: trot after you, a few times
        }
      } else if (b.kind === 'sniff') {
        if (b.phase === 'go') {
          if (b.arrived) { if (catTrip || catAct || Math.hypot(cat.position.x - dog.position.x, cat.position.z - dog.position.z) > 0.7) dogEnd(); else { b.phase = 'sniff'; b.t2 = 0; } }
        } else if (b.phase === 'sniff') {
          turnTo(dog, cat.position.x, cat.position.z, 0.15); tp = -0.16 + Math.sin(t * 0.5) * 0.05;   // nose down, snuffling
          if (++b.t2 > 80) {
            if (catTrip || catAct) dogEnd();
            else if (b.outcome === 'nap' || (!b.outcome && catOnGround() && Math.random() < 0.5)) {
              b.kind = 'lie'; b.dur = b.t + 1800 + Math.random() * 900;
              catAct = { kind: 'nap', t: 0, dur: 1700 + Math.random() * 800 }; catActAt = t;
              petSay('大黄闻了闻打盹的橘猫，挨着它趴下，一起睡了。', dog.position);
            } else {
              catAct = { kind: 'swat', t: 0, fx: dog.position.x, fz: dog.position.z }; catActAt = t;
              petSay('大黄凑过去闻橘猫，挨了一爪子。', dog.position);
              const dx = dog.position.x - cat.position.x, dz = dog.position.z - cat.position.z, d = Math.hypot(dx, dz) || 1;
              b.phase = 'back'; b.t2 = 0; b.from = dog.position.clone(); b.to = new THREE.Vector3(dog.position.x + dx / d * 0.3, 0, dog.position.z + dz / d * 0.3);
            }
          }
        } else if (b.phase === 'back') {
          // a little hop backwards, then off he trots
          b.selfMove = true;
          const q = Math.min(++b.t2 / 14, 1);
          dog.position.x = b.from.x + (b.to.x - b.from.x) * q; dog.position.z = b.from.z + (b.to.z - b.from.z) * q; steer(dog.position);
          dog.position.y = groundAt(dog.position.x, dog.position.z) + Math.sin(q * Math.PI) * 0.06;
          if (q >= 1) { dogEnd(); const w = WALK[Math.floor(Math.random() * WALK.length)]; dogW.path = route(dog.position.x, dog.position.z, w[0], w[1]); dogW.arrive = { wait: 200 }; dogW.wait = 0; }
        }
      } else if (b.kind === 'lie') {
        td = -0.075;
      }
    }
    if (!(petTrick && petTrick.who === 'dog')) {
      dogPitch += (tp - dogPitch) * 0.1; dogDrop += (td - dogDrop) * 0.08;
      if (Math.abs(dogPitch) > 1e-4 || Math.abs(dogDrop) > 1e-4) {
        dog.rotation.z = dogPitch;
        if (!dogW.moving && !(dogB && dogB.selfMove)) dog.position.y = groundAt(dog.position.x, dog.position.z) + dogDrop * DOG_S;
      }
    }
  };
  // ---- the cat: catAct is what it's up to; its walks are ground trips (startCatTrip with a place) ----
  const catToMe = () => {
    const p = besideMe(-1); if (!p) return false;
    catNearAt = t; catAct = { kind: 'near', phase: 'go', t: 0, dur: 1500 + Math.random() * 1200, follows: 0 }; startCatTrip(-1, p); return true;
  };
  const catHunt = () => {
    let b = null, bd = 7;
    birds.forEach((bb) => { if (bb.mode !== 'ground') return; const d = Math.hypot(bb.g.position.x - cat.position.x, bb.g.position.z - cat.position.z); if (d < bd) { bd = d; b = bb; } });
    if (!b) return false;
    const bp = b.g.position, dx = cat.position.x - bp.x, dz = cat.position.z - bp.z, d = Math.hypot(dx, dz) || 1;
    const p = clear([bp.x + dx / d * 0.6, bp.z + dz / d * 0.6], 0.02);
    if (!freeAt(p)) return false;
    b.watched = true; b.modeT = Math.max(b.modeT, 2400);
    catActAt = t; catAct = { kind: 'hunt', phase: 'go', t: 0, b }; startCatTrip(-1, p); return true;
  };
  const catPond = () => {
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * 6.283, p = clear([PX + Math.cos(a) * PRX * 1.07, PZ + Math.sin(a) * PRZ * 1.07], 0.03);
      if (freeAt(p) && pondD(p[0], p[1]) < 1.3) { catActAt = t; catAct = { kind: 'pond', phase: 'go', t: 0, dur: 1100 + Math.random() * 1100 }; startCatTrip(-1, p); return true; }
    }
    return false;
  };
  // the two of them: 大黄 goes to sniff the cat (a swat, or he lies down beside it), or the cat goes and curls up against him
  const pairPlay = (force, outcome) => {
    pairAt = t; catWait = Math.max(catWait, 900);   // (the cat stays put while he comes over)
    if (force === 'sniff' || (!force && Math.random() < 0.6)) {
      const dx = dog.position.x - cat.position.x, dz = dog.position.z - cat.position.z, d = Math.hypot(dx, dz) || 1;
      const p = clear([cat.position.x + dx / d * 0.3 * DOG_S, cat.position.z + dz / d * 0.3 * DOG_S], 0.02);
      if (!freeAt(p)) return false;
      dogB = { kind: 'sniff', phase: 'go', t: 0, dur: 2400, outcome }; dogGo(p[0], p[1]); return true;
    }
    const a = dog.rotation.y, p = clear([dog.position.x + Math.sin(a) * 0.28 * DOG_S, dog.position.z + Math.cos(a) * 0.28 * DOG_S], 0.02);
    if (!freeAt(p)) return false;
    dogW.path = null; dogW.arrive = null; dogW.wait = 1e6;
    dogB = { kind: 'lie', t: 0, dur: 2000 + Math.random() * 1200 };
    catAct = { kind: 'curl', t: 0, dur: dogB.dur - 200 }; catActAt = t; startCatTrip(-1, p); return true;
  };
  const stepCatAct = () => {
    const c = catAct; if (!c) return;
    c.t++;
    if (rain > 0.5) { catEnd(0); return; }   // (then off to the hall doorstep, as before)
    if (c.kind === 'hunt') {
      const b = c.b, bp = b.g.position;
      if (b.mode !== 'ground' && c.phase !== 'pounce' && c.phase !== 'miss') { catEnd(); return; }
      if (c.phase === 'go') {
        if (catTrip) { if (c.t > 1800) catEnd(); return; }
        if (Math.hypot(bp.x - cat.position.x, bp.z - cat.position.z) > 1.0) { catEnd(); return; }
        c.phase = 'stalk'; c.t = 0;
      }
      if (c.phase === 'stalk') {   // belly low, one slow paw after another
        const dx = bp.x - cat.position.x, dz = bp.z - cat.position.z, d = Math.hypot(dx, dz) || 1;
        cat.rotation.y = Math.atan2(-dz, dx);
        if (d < 0.3 || c.t > 240) { c.phase = 'crouch'; c.t = 0; return; }
        cat.position.x += dx / d * 0.0035; cat.position.z += dz / d * 0.0035; steer(cat.position); cat.position.y = groundAt(cat.position.x, cat.position.z);
      } else if (c.phase === 'crouch') {   // the wiggle before the jump
        cat.rotation.x = Math.sin(c.t * 0.7) * 0.07;
        if (c.t > 55) {
          cat.rotation.x = 0; c.phase = 'pounce'; c.t = 0; c.from = cat.position.clone();
          const dx = bp.x - c.from.x, dz = bp.z - c.from.z, d = Math.hypot(dx, dz) || 1;
          c.to = new THREE.Vector3(bp.x + dx / d * 0.06, 0, bp.z + dz / d * 0.06); c.to.y = groundAt(c.to.x, c.to.z);
        }
      } else if (c.phase === 'pounce') {
        const q = Math.min(c.t / 18, 1);
        cat.position.lerpVectors(c.from, c.to, q); cat.position.y += Math.sin(q * Math.PI) * 0.13;
        if (c.t === 4) { b.watched = false; b.mode = 'up'; b.modeT = 180; b.from.copy(bp); b.to.set(PINE_TOP.x + (Math.random() - 0.5) * 0.4, PINE_TOP.y + Math.random() * 0.2, PINE_TOP.z + (Math.random() - 0.5) * 0.4); if (amb.on) chirp(0.02); }
        if (q >= 1) { steer(cat.position); cat.position.y = groundAt(cat.position.x, cat.position.z); c.phase = 'miss'; c.t = 0; petSay('橘猫盯上了一只鸟，扑了个空。', cat.position); }
      } else if (c.phase === 'miss') {   // sits and looks up after it
        turnTo(cat, PINE_TOP.x, PINE_TOP.z, 0.08);
        if (c.t > 150) catEnd();
      }
      return;
    }
    if (c.kind === 'pond') {
      if (c.phase === 'go') {
        if (catTrip) { if (c.t > 2400) catEnd(); return; }
        cat.rotation.y = Math.atan2(-(PZ - cat.position.z), PX - cat.position.x);
        const lx = (cat.position.x - PX) / PS, lz = (cat.position.z - PZ) / PS, e = Math.hypot(lx / FISH_RX, lz / FISH_RZ) || 1;
        fishLure = [lx / e * 0.8, lz / e * 0.8];
        c.phase = 'watch'; c.t = 0;
        petSay('橘猫蹲在池边，盯着鱼看。', cat.position);
      } else if (c.t > c.dur) catEnd();
      else if (c.t % 200 === 100 && Math.random() < 0.4) c.dab = 16;   // now and then a paw lifts toward the water, and thinks better of it
      return;
    }
    if (c.kind === 'near') {
      if (c.t > c.dur) { catEnd(); return; }
      if (c.phase === 'go') {
        if (catTrip) {
          if (c.t % 60 === 0 && Math.hypot(catTrip.g1.x - me.position.x, catTrip.g1.z - me.position.z) > 0.8) { const p = besideMe(-1); if (p) startCatTrip(-1, p); else catEnd(); }
          return;
        }
        c.phase = 'sit';
        if (!c.said) c.said = petSay('橘猫踱过来，挨着你坐下。', cat.position);
      }
      turnTo(cat, me.position.x, me.position.z, 0.08);
      if (Math.hypot(me.position.x - cat.position.x, me.position.z - cat.position.z) > 1.0) {   // you walked off: it follows, a few times
        const p = c.follows++ < 2 ? besideMe(-1) : null;
        if (p) { c.phase = 'go'; startCatTrip(-1, p); } else catEnd();
      }
      return;
    }
    if (c.kind === 'swat') { turnTo(cat, c.fx, c.fz, 0.3); if (c.t > 70) catEnd(400 + Math.random() * 600); return; }
    if (c.kind === 'curl') {
      if (catTrip) { if (c.t > 1500) catEnd(); return; }
      c.kind = 'nap'; c.t = 0; turnTo(cat, dog.position.x, dog.position.z, 1);
      petSay('橘猫走过去，挨着大黄蜷成一团。', cat.position);
      return;
    }
    if (c.kind === 'nap' && c.t > c.dur) catEnd();
  };
  const stepCatPose = () => {
    const c = catAct, tr = catTrip;
    let st = 0, pitch = 0, walking = false, flick = false;
    if (tr && tr.phase === 'walk') { st = 1; walking = true; }
    else if (c && !tr) {
      const ph = c.phase;
      if (c.kind === 'hunt') {
        if (ph === 'stalk') { st = 0.45; pitch = -0.1; walking = 'slow'; flick = true; }
        else if (ph === 'crouch') { st = 0.35; pitch = -0.14; flick = true; }
        else if (ph === 'pounce') { st = 1; pitch = 0.12; }
        else if (ph === 'miss') { st = 0.62; pitch = 0.38; }
      } else if (c.kind === 'pond' || c.kind === 'near') { st = 0.62; pitch = 0.3; flick = c.kind === 'pond'; }
      else if (c.kind === 'swat') { st = 0.75; pitch = 0.22; }
    }
    const ce = EAT.cat;
    if (!c && !tr) { if (ce.stepping) { st = 1; walking = 'slow'; } else if (ce.dip > 0.001) { st = 0.12 * ce.dip; pitch = -0.2 * ce.dip; } }   // padding round to the water / head down in a bowl
    cat.userData.tail.rotation.y = flick ? Math.sin(t * 0.16) * 0.45 + Math.sin(t * 0.41) * 0.15 : Math.sin(t * 0.03) * 0.6;   // the tip twitches when it's watching something
    poseCat(st, walking, pitch);
    { const hg = cat.userData.headG; hg.rotation.z = -(1.0 * ce.dip + ce.bob); hg.position.y -= 0.022 * ce.dip; hg.position.x = 0.085 + 0.012 * ce.dip; }
    if (c && c.kind === 'swat' && c.t > 8 && c.t < 34) cat.userData.legs[0].rotation.z = Math.sin((c.t - 8) / 26 * Math.PI) * 1.3;   // one quick swipe
    if (c && c.kind === 'pond' && c.dab > 0) { c.dab--; cat.userData.legs[0].rotation.z = Math.sin(c.dab / 16 * Math.PI) * 0.8; }
  };
  // a tap on one of them ends what it was up to (the cat keeps sitting with you, or napping, through a stroke)
  const petsTapped = (k, kind) => {
    if (k === 'dog') { dogEnd(); dogPitch = 0; dogDrop = 0; dog.rotation.z = 0; }
    if (k === 'cat' && catAct && (kind === 'putuan' || (catAct.kind !== 'near' && catAct.kind !== 'nap'))) catEnd();
    if (k === 'sparrow' && catAct && catAct.kind === 'hunt' && catAct.phase !== 'pounce' && catAct.phase !== 'miss') catEnd();
  };
  // ---- eating (11-15): at its bowls with food in them, a pet puts its head down into the food bowl, chews a moment, looks up,
  // and does it again at its own pace; now and then it steps round for a drink (not while you're standing in that spot).
  // dip 0..1 is how far the head is down (a damped spring, so nothing pops); off 0..1 is how far round to the water it has stepped.
  const mkEat = () => ({ ph: 'up', t: 40, dip: 0, dv: 0, off: 0, to: 0, n: 0, bob: 0, amp: 0, stepping: false, walk: 0 });
  const EAT = { cat: mkEat(), dog: mkEat() };
  const stepEat = () => {
    ['cat', 'dog'].forEach((who) => {
      const e = EAT[who], f = FEED[who], isCat = who === 'cat', g = isCat ? cat : dog, hg = g.userData.headG;
      const s = e.off * e.off * (3 - 2 * e.off), px = f.eat[0] + (f.sip[0] - f.eat[0]) * s, pz = f.eat[1] + (f.sip[1] - f.eat[1]) * s;
      const idle = isCat ? (catSpot === CAT_FEED && !catTrip && !catAct) : (!dogB && !dogW.moving && dogW.wait > 0 && !dogStick.visible);
      const here = idle && Math.hypot(g.position.x - px, g.position.z - pz) < 0.1, paused = !!(petTrick && petTrick.who === who);
      const food = f.lvl > 0.04, was = e.stepping;
      let want = 0; e.stepping = false;
      if (!here) { e.ph = 'up'; e.t = 20 + Math.random() * 70; e.off = 0; e.to = 0; }   // it's off somewhere else (or on its way): start afresh next time
      else if (!paused) {
        if (!food) { e.ph = 'up'; e.t = 40; e.to = 0; }                                  // the bowl's empty: head up, back to its place
        else if (e.ph === 'up') {
          if (--e.t <= 0) {
            const meFar = Math.hypot(me.position.x - f.sip[0], me.position.z - f.sip[1]) > 0.36;
            e.to = e.to === 0 && e.n >= 2 && meFar && Math.random() < 0.28 ? 1 : 0;      // a drink after a few mouthfuls, then back to the food
            e.ph = 'go';
          }
        } else if (e.ph === 'go') { if (Math.abs(e.off - e.to) < 0.005 && Math.abs(Math.sin((g.rotation.y - (e.to ? f.faceSip : f.faceEat)) / 2)) < 0.06) { e.ph = 'down'; e.t = 36 + Math.random() * 84; } }   // head down for 0.6-2 s
        else if (e.ph === 'down') {
          want = 1;
          if (e.dip > 0.9 && --e.t <= 0) { e.ph = 'up'; e.t = 30 + Math.random() * 90; if (e.to) e.n = 0; else e.n++; }        // then up for 0.5-2 s
        }
        // stepping round between the two bowls, only with its head up
        if (e.off !== e.to && e.dip < 0.08) {
          const d = e.to - e.off, r = isCat ? 1 / 60 : 1 / 50; e.off = Math.abs(d) <= r ? e.to : e.off + Math.sign(d) * r; e.stepping = true;
        }
      }
      e.dv = e.dv * 0.72 + (want - e.dip) * 0.028; e.dip = Math.max(0, Math.min(1.06, e.dip + e.dv)); if (!want && e.dip < 0.002 && Math.abs(e.dv) < 0.002) { e.dip = 0; e.dv = 0; }
      e.amp += ((want && e.dip > 0.85 ? 1 : 0) - e.amp) * 0.12;
      e.bob = e.amp * (e.to ? Math.sin(t * 0.62) * 0.05 : Math.sin(t * 0.47) * 0.075 + Math.sin(t * 0.23) * 0.03);   // lapping / chewing
      if (here && !paused && (food || e.off > 0 || e.dip > 0.01)) {
        // keep it on its place, turned to the bowl it's at, leaning in a little as the head goes down
        const s2 = e.off * e.off * (3 - 2 * e.off);
        let fa = f.faceEat + Math.atan2(Math.sin(f.faceSip - f.faceEat), Math.cos(f.faceSip - f.faceEat)) * s2;
        if (isCat && e.stepping) fa = Math.atan2(-(f.sip[1] - f.eat[1]), f.sip[0] - f.eat[0]) + (e.to ? 0 : Math.PI);   // the cat turns the way it's going (the dog just shuffles over and backs up)
        const ry = g.rotation.y + Math.atan2(Math.sin(fa - g.rotation.y), Math.cos(fa - g.rotation.y)) * 0.14, lean = (isCat ? 0.022 : 0) * e.dip;
        g.rotation.y = ry;
        const tx = f.eat[0] + (f.sip[0] - f.eat[0]) * s2 + Math.cos(ry) * lean, tz = f.eat[1] + (f.sip[1] - f.eat[1]) * s2 - Math.sin(ry) * lean;
        g.position.x += (tx - g.position.x) * 0.3; g.position.z += (tz - g.position.z) * 0.3;
        if (isCat) g.position.y = HALL_Y + (CAT_EAT.y - HALL_Y) * (1 - s2);   // down off the cushion to drink, and back up onto it
      }
      if (!isCat) {
        hg.rotation.z = -(0.85 * e.dip + e.bob); hg.position.set(0.14 + 0.02 * e.dip, 0.27 - 0.07 * e.dip, 0);
        if (e.stepping) { e.walk += 0.5; g.userData.legs.forEach((l, n) => { l.rotation.z = Math.sin(e.walk + (n % 2) * Math.PI) * 0.4; }); }
        else if (was || (here && !paused && food)) g.userData.legs.forEach((l) => { l.rotation.z *= 0.8; });   // four feet down while it eats
      }
    });
  };
  const stepPets = () => {
    if (player.to || intro || joy.m) idleT = 0; else idleT++;
    stepFeed();
    stepFish();
    stepDog();
    stepCatAct();
    stepEat();
    if (rain > 0.3 || intro) return;
    const catBusy = !!(catAct || catTrip || (petTrick && petTrick.who === 'cat'));
    const meCat = Math.hypot(me.position.x - cat.position.x, me.position.z - cat.position.z), meDog = Math.hypot(me.position.x - dog.position.x, me.position.z - dog.position.z);
    // stand about for a few seconds and 大黄 may come over (then not again for a while)
    if (t % 120 === 7 && idleT > 900 && meDog < 6 && t - dogNearAt > 7200 && t - catNearAt > 3600 && !(catAct && catAct.kind === 'near') && dogFree() && Math.random() < 0.2) dogToMe();
    if (t % 90 === 31 && !catBusy) {
      if (idleT > 1080 && meCat < 5 && t - catNearAt > 7200 && t - dogNearAt > 3600 && !(dogB && dogB.kind === 'me') && Math.random() < 0.2) catToMe();
      else if (meCat < 6 && t - catActAt > 3000 && Math.random() < 0.06) { if (!(cur.night < 0.5 && Math.random() < 0.55 && catHunt())) catPond(); }
    }
    if (t % 300 === 150 && t - pairAt > 5400 && !catBusy && dogFree() && meCat < 5 && Math.hypot(cat.position.x - dog.position.x, cat.position.z - dog.position.z) < 5 && Math.random() < 0.1) pairPlay();
  };
  const stepWorld = () => {
    t += 1;
    windU.value = t * 0.016;
    stepIncense(); stepOffered(); stepSweep(); stepPour(); stepMarks(); stepWishTags(); stepWellGlow(); stepZhai();
    altarFlames.forEach((f, n) => { f.scale.set(1, 1.8 + Math.sin(t * 0.3 + n * 2) * 0.25, 1); });
    if (pitchTo != null) { camPitch += (pitchTo - camPitch) * 0.02; if (Math.abs(pitchTo - camPitch) < 0.005) pitchTo = null; }
    if (intro && intro.phase === 'walk' && !intro.gateSaid && Math.hypot(me.position.x - GATE[0], me.position.z - GATE[1]) < 0.6) { intro.gateSaid = true; say('山门。进了这道门，外面的事先放一放。'); }
    aimShadow();
    world.rotation.y += spin;
    if (performance.now() - timeAtMs > TIME_STEP_MS) { time = ORDER[(ORDER.indexOf(time) + 1) % ORDER.length]; timeAt = t; timeAtMs = performance.now(); setRain(Math.random() < 0.35, true); }
    rain += (rainTarget - rain) * 0.01;
    const w = TIMES[time], k = 0.02;
    cur.sky.lerp(tmp.setHex(w.sky), k); cur.fog.lerp(tmp.setHex(w.fog), k); cur.lightColor.lerp(tmp.setHex(w.lightColor), k); cur.mist.lerp(tmp.setHex(w.mist), k);
    ['hemi', 'light', 'night'].forEach((key) => { cur[key] += (w[key] - cur[key]) * k; });
    tmp.copy(cur.sky).lerp(rainGrey, rain * (0.45 - cur.night * 0.3));
    renderer.setClearColor(tmp);
    scene.fog.color.copy(cur.fog).lerp(rainGrey, rain * 0.4).convertSRGBToLinear();
    if (t % 8 === 1) {
      if (backdrop.visible) skyHaze.copy(BAND_TOP).multiply(backdrop.material.color); else skyHaze.copy(tmp).lerp(tmp2.setRGB(1, 1, 1), 0.45 * (1 - cur.night)).convertSRGBToLinear();
      paintSky(tmp, skyHaze); tintFar(scene.fog.color);
    }
    sunLight.color.copy(cur.lightColor);
    sunLight.intensity = cur.light * (1 - 0.45 * rain);
    hemi.intensity = cur.hemi;
    stars.material.opacity = cur.night; stars.visible = cur.night > 0.01;
    waterU.uT.value = t * 0.016; waterU.uSky.value.copy(cur.sky).convertSRGBToLinear().lerp(tmp2.setRGB(1, 1, 1), 0.15 * (1 - cur.night)).multiplyScalar(0.85 - 0.45 * cur.night).lerp(rainGrey, rain * 0.3);   // (perf: nothing invisible gets drawn)
    clouds.rotation.y += 0.00012;
    // the forest photo takes the light of the hour: warm at dusk, dark blue at night, grey in rain
    backdrop.material.color.copy(cur.lightColor).lerp(tmp.setRGB(1, 1, 1), 0.6).multiplyScalar(1 - 0.5 * cur.night).lerp(rainGrey, rain * 0.35);
    if (cur.night > 0.5) backdrop.material.color.multiply(tmp.setRGB(0.8, 0.9, 1.15));   // moonlit, not a black hole
    // clouds catch the light of the hour: white by day, warm at dusk, dim at night, grey in rain
    clouds.material.color.copy(cur.lightColor).lerp(tmp.setRGB(1, 1, 1), 0.5).multiplyScalar(1 - 0.72 * cur.night).lerp(rainGrey, rain * 0.5);
    clouds.material.opacity = 0.9 + 0.1 * rain;
    const glowAmt = Math.max(cur.night, rain * 0.4);
    lightPools.forEach((m) => { m.material.opacity = m.userData.strength * glowAmt; m.visible = glowAmt > 0.01; });
    hallLight.intensity = 0.3 + 0.8 * cur.night;   // (a warm light on the altar by day too, so the gilding shows)
    haloGlows.forEach((g2, n) => { g2.material.opacity = 0.42 + 0.08 * Math.sin(t * 0.03 + n * 2); });
    moon.material.opacity = cur.night; moonGlow.material.opacity = cur.night * 0.6; moon.visible = moonGlow.visible = cur.night > 0.01;
    document.body.classList.toggle('night', cur.night > 0.5);
    lanternLights.forEach((l) => { l.material.color.setRGB(1, 0.75, 0.44).multiplyScalar(0.35 + cur.night * 0.9); });

    mist.forEach((m) => {
      const u = m.userData;
      u.a += u.sp;
      m.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(t * 0.003 + u.a * 3) * 0.15, Math.sin(u.a) * u.r);
      m.material.color.copy(cur.mist);
    });

    smokeBoost = Math.max(0, smokeBoost - 0.004);
    smoke.forEach((m) => {
      m.userData.life = (m.userData.life + 0.003 + smokeBoost * 0.004) % 1;
      const q = m.userData.life;
      m.position.set(Math.sin(q * 7 + t * 0.01) * 0.08 * q, 0.95 + q * 2.0, Math.cos(q * 5) * 0.05 * q);
      const s = 0.12 + q * (0.7 + smokeBoost * 0.6);
      m.scale.set(s, s, 1);
      m.material.opacity = (1 - q) * (0.35 + smokeBoost * 0.3);
    });
    sticks.forEach((e, n) => { e.material.color.setRGB(1, 0.35 + 0.15 * Math.sin(t * 0.1 + n), 0.15); });
    teaSteam.forEach((m) => {
      m.userData.life = (m.userData.life + 0.004) % 1;
      const q = m.userData.life;
      m.position.set(Math.sin(q * 6) * 0.03, 0.66 + q * 0.6, 0);
      m.scale.setScalar(0.08 + q * 0.25);
      m.material.opacity = (1 - q) * 0.4;
    });

    if (bellSwing > 0) { bellSwing -= 0.006; }
    const sw = Math.max(bellSwing, 0);
    bell.rotation.z = Math.sin(t * 0.15) * 0.12 * sw;
    mallet.position.x = 0.35 - Math.max(0, Math.sin((1 - sw) * Math.PI * 4)) * 0.12 * (sw > 0.9 ? 1 : 0);
    if (lotShake > 0) { lotShake -= 0.03; }
    const ls = Math.max(lotShake, 0);
    tube.rotation.z = Math.sin(t * 0.9) * 0.25 * ls;
    lotSticks.forEach((s, n) => { s.position.y = 0.78 + Math.abs(Math.sin(t * 0.8 + n)) * 0.05 * ls; });
    pines.forEach((g, n) => { g.rotation.z = Math.sin(t * 0.02 + n) * 0.015; });

    // the crane drifts in wide loops over the cloud sea, and now and then comes down to the pond
    modeT++;
    let fold = 0, legs = 0, pitch = 0, flap = true, glide = false;
    if (craneMode === 'fly') {
      theta += 0.004;
      flyAt(theta, craneTo);
      setCrane(craneTo);
      glide = Math.sin(theta * 1.7) > 0.3;
      if (modeT > 1500) { craneMode = 'down'; modeT = 0; craneFrom.copy(crane.position); }
    } else if (craneMode === 'down') {
      const q = Math.min(modeT / 300, 1), e = q * q * (3 - 2 * q);
      craneTo.lerpVectors(craneFrom, LAND, e);
      craneTo.y = Math.max(craneTo.y, LAND.y + 2.4 * (1 - sstep(0.7, 1, q)));
      setCrane(craneTo);
      legs = sstep(0.6, 0.95, q); glide = q < 0.7;
      if (q >= 1) { craneMode = 'stand'; modeT = 0; }
    } else if (craneMode === 'stand') {
      flap = false; fold = 1; legs = 1;
      crane.position.copy(LAND);
      crane.rotation.y = Math.PI;   // faces the middle of the pond
      const sip = Math.max(0, Math.sin(modeT * 0.012)) ** 6;   // dips its beak now and then
      pitch = -0.75 * sip;
      if (sip > 0.9) dripAt = t;
      if (modeT > 1100) { craneMode = 'up'; modeT = 0; craneFrom.copy(LAND); theta += 0.6; }
    } else {
      const q = Math.min(modeT / 300, 1), e = q * q * (3 - 2 * q);
      flyAt(theta, craneTo);
      craneTo.lerpVectors(craneFrom, craneTo, e);
      craneTo.y = Math.max(craneTo.y, LAND.y + 2.4 * sstep(0, 0.3, q));
      setCrane(craneTo);
      legs = 1 - sstep(0.05, 0.35, q); fold = 1 - sstep(0, 0.15, q);
      if (q >= 1) { craneMode = 'fly'; modeT = 0; }
    }
    crane.rotation.z = pitch;
    cWings.forEach((p) => {
      p.scale.z = 1 - fold * 0.72;
      p.rotation.x = flap ? p.userData.side * (glide ? -0.08 : Math.sin(t * 0.12) * 0.55) : p.userData.side * 0.15;
    });
    cLegs.forEach((l) => { l.visible = legs > 0.05; l.scale.y = Math.max(legs, 0.05); });
    {
      // lotus lamps: glow by night, reflections turned to face the camera
      const glowN = Math.max(cur.night, rain * 0.3);
      lotusHeart.emissive.setRGB(1, 0.62, 0.25).multiplyScalar(0.9 * glowN); lotusPink.emissive.setRGB(0.6, 0.3, 0.2).multiplyScalar(0.5 * glowN);
      v3.copy(activeCam.position); pond.worldToLocal(v3);
      lotusLights.forEach((st, n) => {
        st.rotation.y = Math.atan2(v3.x - st.position.x, v3.z - st.position.z);
        const m = st.children[0]; m.material.opacity = 0.55 * glowN * (0.85 + 0.15 * Math.sin(t * 0.05 + n * 1.7)); st.visible = glowN > 0.01; m.scale.x = 1 + 0.15 * Math.sin(t * 0.04 + n);
      });
    }
    ripples.forEach((rg) => {
      const live = t - dripAt < 240;
      rg.userData.life = (rg.userData.life + 0.008) % 1;
      const q = rg.userData.life;
      rg.position.set((LAND.x - PX) / PS - 0.4, 0.03, (LAND.z - PZ) / PS);
      rg.scale.setScalar(0.04 + q * 0.32);
      rg.material.opacity = live ? (1 - q) * 0.55 : Math.max(0, rg.material.opacity - 0.01); rg.visible = rg.material.opacity > 0.005;
    });

    // rain
    rainLines.visible = rain > 0.02;
    if (follow) { rainAt.x = me.position.x; rainAt.z = me.position.z; rainAt.k = 1; } else { rainAt.x = 0; rainAt.z = 0; rainAt.k = 1.6; }
    rainLines.position.set(rainAt.x, 0, rainAt.z); rainLines.scale.set(rainAt.k, 1, rainAt.k);
    if (rainLines.visible) {
      rainMat.opacity = 0.9 * rain;
      rainV.forEach((d, n) => {
        d.y -= d.s; d.x += 0.03;
        if (d.y < -1) { d.y = 8; d.x = (Math.random() - 0.5) * 13; d.z = (Math.random() - 0.5) * 13; }
        const o = n * 6, wx = rainAt.x + d.x * rainAt.k, wz = rainAt.z + d.z * rainAt.k;
        // no rain under a roof: the hall, the bell house, the hill pavilion, the gate
        let dry = false;
        for (let r = 0; r < ROOFS.length; r++) { const R = ROOFS[r]; if (Math.abs(wx - R[0]) < R[2] && Math.abs(wz - R[1]) < R[3] && d.y < R[4]) { dry = true; break; } }
        if (dry) { rainPos[o] = rainPos[o + 3] = 0; rainPos[o + 1] = rainPos[o + 4] = -80; rainPos[o + 2] = rainPos[o + 5] = 0; return; }
        rainPos[o] = d.x; rainPos[o + 1] = d.y; rainPos[o + 2] = d.z;
        rainPos[o + 3] = d.x - 0.08; rainPos[o + 4] = d.y + 0.55; rainPos[o + 5] = d.z;
      });
      rainGeo.attributes.position.needsUpdate = true;
    }
    pondDrops.forEach((rg) => {
      rg.userData.life += 0.02 + Math.random() * 0.01;
      if (rg.userData.life > 1) { rg.userData.life = 0; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.8; rg.position.set(Math.cos(a) * r * 1.1, 0.031, Math.sin(a) * r * 0.85); }
      const q = rg.userData.life;
      rg.scale.setScalar(0.02 + q * 0.12);
      rg.material.opacity = rain * (1 - q) * 0.6; rg.visible = rain > 0.02;
    });

    // spring water runs downhill
    streamTex.offset.y -= 0.012;
    sprayM.forEach((m) => {
      m.userData.life = (m.userData.life + 0.02) % 1;
      const q = m.userData.life;
      m.position.set(springAt.x + 0.24 + q * 0.12, springAt.y + 0.24 - q * q * 0.28, springAt.z + 0.24 + q * 0.06);
      m.material.opacity = (1 - q) * 0.7;
    });
    // wanderers: little daoists go meditate, drink tea, watch the pond, or just stroll; the dog strolls and sometimes trots after you
    walkers.forEach((w, wi) => {
      const g = w.g;
      if (w.dine) { stepNpcDine(w); return; }
      if (rain > 0.5 && !w.sheltering && !(w.seat && w.seat.indoor)) { w.wait = 0; w.path = null; releaseSeat(w); }
      w.moving = false;
      if (w.wait > 0) {
        w.wait--;
        if (w.kind === 'dog') g.userData.tail.rotation.x = Math.sin(t * 0.4) * 0.6;
        if (w.seat) { g.position.set(w.seat.x, w.seat.y, w.seat.z); g.rotation.y = w.seat.ry; }
        // (11-16: this used to test `=== 0`, but a seat's wait is 900 + rnd() * 1200, a fraction, so it stepped over zero and the seat
        // was never let go: it stayed booked, and w.seat stayed set. Harmless-looking until he next stopped anywhere with wait > 0,
        // e.g. the whole 斋堂 trip, where 'has a seat and is waiting' posed him cross-legged while he walked: 盘着腿飘出来.)
        if (w.wait <= 0) { const up = !!w.seat; releaseSeat(w); w.wait = up ? 22 : 0; }   // up on his feet first (22 frames), then off
        return;
      }
      if (!w.path || !w.path.length) planWalker(w, wi);
      if (!w.path || !w.path.length) { w.path = null; w.wait = 60; return; }
      const to = w.path[0];
      const dx = to[0] - g.position.x, dz = to[1] - g.position.z, d = Math.hypot(dx, dz);
      if (d < w.speed * 2) {
        w.path.shift(); w.best = null; w.stall = 0;
        if (!w.path.length) {
          const a = w.arrive || {};
          w.wait = a.wait || 200; w.arrive = null;
          if (a.seat && a.seat.by === w) { w.seat = a.seat; w.act = a.act; }
          else if (a.seat) w.wait = 60;   // someone (you) sat there first
          else if (a.face != null) g.rotation.y = a.face;
          if (a.then) a.then();
          if (rain < 0.5) w.sheltering = false;
          g.position.y = groundAt(g.position.x, g.position.z);
        }
        return;
      }
      g.position.x += dx / d * w.speed; g.position.z += dz / d * w.speed; w.moving = true;
      steer(g.position);
      // no headway for ~2 s: drop this turn point (or give up on the trip) instead of pacing on the spot
      if (w.best == null || d < w.best - 0.01) { w.best = d; w.stall = 0; }
      else if (++w.stall > 120) { w.best = null; w.stall = 0; if (w.path.length > 1) w.path.shift(); else { w.path = null; releaseSeat(w); w.arrive = null; w.wait = 60; } return; }
      g.rotation.y = Math.atan2(-dz, dx);
      w.phase += w.kind === 'dog' ? 0.5 : 0.35;
      g.position.y = groundAt(g.position.x, g.position.z) + (w.kind === 'dog' ? Math.abs(Math.sin(w.phase)) * 0.015 : 0);
      if (w.kind === 'dog') {
        g.userData.tail.rotation.x = Math.sin(t * 0.6) * 0.5;
        g.userData.legs.forEach((l, n) => { l.rotation.z = Math.sin(w.phase + (n % 2) * Math.PI) * 0.5; });
      }
    });
    // the cat and 大黄's own business (v0.4): coming to sit by you, the birds, the pond, each other
    stepPets();
    // the cat moves between its favourite spots now and then
    stepCatPose();
    // the cat hops down, pads along the ground, and only jumps at the end
    if (catTrip) {
      const c = catTrip, to = c.to;
      c.t++;
      if (c.phase === 'down') {
        const q = Math.min(c.t / 20, 1);
        cat.position.lerpVectors(c.from, c.g0, q); cat.position.y += Math.sin(q * Math.PI) * 0.08;
        if (q >= 1) { c.phase = 'walk'; c.t = 0; }
      } else if (c.phase === 'walk') {
        if (!c.wps) c.wps = gridPath(cat.position.x, cat.position.z, c.g1.x, c.g1.z);
        if (!c.wps.length) c.wps = [[c.g1.x, c.g1.z]];
        const wp = c.wps[0], dx = wp[0] - cat.position.x, dz = wp[1] - cat.position.z, d = Math.hypot(dx, dz), sp = 0.012;
        const arrived = () => { if (c.ground) catTrip = null; else { c.phase = 'up'; c.t = 0; c.from.copy(cat.position); } };
        if (d < sp * 1.5) { c.wps.shift(); c.best = null; c.stall = 0; if (!c.wps.length) arrived(); }
        else {
          cat.position.x += dx / d * sp; cat.position.z += dz / d * sp; steer(cat.position); cat.position.y = groundAt(cat.position.x, cat.position.z); cat.rotation.y = Math.atan2(-dz, dx);
          // no headway for ~2 s (something in the way): skip that turn point, as the walkers do
          if (c.best == null || d < c.best - 0.01) { c.best = d; c.stall = 0; } else if (++c.stall > 120) { c.best = null; c.stall = 0; c.wps.shift(); if (!c.wps.length) arrived(); }
        }
      } else {
        const q = Math.min(c.t / 22, 1);
        cat.position.lerpVectors(c.from, to, q); cat.position.y += Math.sin(q * Math.PI) * 0.12;
        cat.rotation.y = Math.atan2(-(to.z - c.from.z), to.x - c.from.x);
        if (q >= 1) catTrip = null;
      }
    } else if (catAct) {
      // busy with something of its own (stepPets)
    } else if (rain > 0.5 && catSpot !== CAT_FEED) {
      startCatTrip(CAT_FEED); catWait = 1200;
    } else if (--catWait <= 0) {
      startCatTrip(catSpot !== CAT_FEED && rnd() < 0.35 ? CAT_FEED : (catSpot + 1 + Math.floor(rnd() * (catSpots.length - 1))) % catSpots.length);
      catWait = 1800 + rnd() * 2400;
    }
    // pet tricks
    if (petTrick) {
      const pt = petTrick; pt.t++;
      const q = pt.t;
      if (pt.who === 'dog') {
        if (pt.kind === 'spin') dog.rotation.y += 0.22;
        if (pt.kind === 'paw') { dog.rotation.z = Math.min(0.55, q * 0.04); dog.userData.legs[0].rotation.z = -0.9 * Math.min(1, q / 15) + Math.sin(q * 0.3) * 0.15; }
        if (pt.kind === 'belly') { dog.rotation.x = Math.min(Math.PI * 0.95, q * 0.12); dog.position.y = groundAt(dog.position.x, dog.position.z) + 0.18 * DOG_S * Math.min(1, q / 20); dog.userData.legs.forEach((l, n) => { l.rotation.z = Math.sin(q * 0.25 + n) * 0.4; }); }
        dog.userData.tail.rotation.x = Math.sin(q * 0.9) * 0.8;
        if (q > 150 || pt.kind === 'run' || pt.kind === 'stick') {
          if (q > 150 || pt.kind !== 'stick') { dog.rotation.x = 0; dog.rotation.z = 0; dog.position.y = groundAt(dog.position.x, dog.position.z); dog.userData.legs.forEach((l) => { l.rotation.z = 0; }); if (q > 150 || pt.kind === 'run') petTrick = null; }
        }
      } else {
        if (pt.kind === 'roll') cat.rotation.x = Math.sin(Math.min(q / 110, 1) * Math.PI) * 2.6;
        if (pt.kind === 'yawn') { cat.scale.set(1, 1 + Math.sin(Math.min(1, q / 60) * Math.PI) * 0.15, 1); }
        if (pt.kind === 'rub' && q < 60) cat.rotation.y += Math.sin(q * 0.15) * 0.05;
        if (q > 130) { cat.rotation.x = 0; cat.scale.set(1, 1, 1); petTrick = null; }
      }
    }
    for (let n = hearts.length - 1; n >= 0; n--) { const h = hearts[n]; h.t++; h.m.position.y += 0.004; h.m.material.opacity = 1 - h.t / 90; if (h.t > 90) { world.remove(h.m); hearts.splice(n, 1); } }
    for (let n = gifts.length - 1; n >= 0; n--) { const gf = gifts[n]; if (++gf.t > 3600) { world.remove(gf.g); gifts.splice(n, 1); } }
    if (pebble) {
      const pb = pebble; pb.t++;
      const q = Math.min(pb.t / 40, 1);
      pb.m.position.lerpVectors(pb.from, pb.to, q); pb.m.position.y += Math.sin(q * Math.PI) * (pb.coin ? 0.5 : 0.35); pb.m.rotation.x += pb.coin ? 0.45 : 0.3;
      if (q >= 1) {
        world.remove(pb.m); pebble = null; wishAt = t;
        drops.forEach((d) => { const a = Math.random() * 6.28, sp = 0.004 + Math.random() * 0.006; d.m.position.set(0, 0.21, 0); d.v.set(Math.cos(a) * sp, 0.02 + Math.random() * 0.015, Math.sin(a) * sp); d.life = 40; });
        plunk();
        if (pb.coin) coinLanded(pb);
        else { const line = wishLine(wishWord), word = wishWord; say('咕咚。' + line); setTimeout(() => showWishCard(word, line), 1300); }
      }
    }
    wellRipples.forEach((r) => { r.visible = wishAt >= 0; }); drops.forEach((d) => { d.m.visible = wishAt >= 0; });
    if (wishAt >= 0) {
      // three rings spreading one after another, and a few drops thrown up and falling back
      const age = t - wishAt;
      wellRipples.forEach((r, n) => { const q = (age - n * 22) / 110; if (q < 0 || q > 1) r.material.opacity = 0; else { r.scale.setScalar(1 + q * 4.2); r.material.opacity = 0.75 * (1 - q) * (1 - q); } });
      drops.forEach((d) => { if (d.life > 0) { d.life--; d.v.y -= 0.0022; d.m.position.add(d.v); if (d.m.position.y < 0.2) { d.life = 0; } d.m.material.opacity = d.life > 0 ? Math.min(1, d.life / 10) : 0; } });
      if (age > 22 * 2 + 110) { wishAt = -1; }
    }
    // sit with a cup of tea (or on a bench) for a while and a sparrow may come and wheel about overhead
    if ((player.pose === 'tea' || player.pose === 'bench') && t % 600 === 300 && Math.random() < 0.45) {
      const free = birds.find((bb) => bb.mode === 'ground' || bb.mode === 'perch');
      if (free) { const c2 = me.position.clone(); if (player.pose === 'tea') c2.set(TEA_AT[0], H(TEA_AT[0], TEA_AT[1]) + 0.2, TEA_AT[1]); birdCircle(free, c2, 480); free.landAt = player.pose === 'tea' ? new THREE.Vector3(TEA_AT[0] + 0.25, H(TEA_AT[0], TEA_AT[1]) + 0.47, TEA_AT[1] + 0.1) : null; if (amb.on) chirp(0.02); }
    }
    // sparrows
    birds.forEach((b) => {
      b.modeT--;
      const g = b.g;
      if (b.mode === 'circle') {
        b.ang += 0.045;
        const tx2 = b.centre.x + Math.cos(b.ang) * 0.38, tz2 = b.centre.z + Math.sin(b.ang) * 0.38, ty2 = b.centre.y + 0.55 + Math.sin(b.ang * 2.3) * 0.06;
        g.position.x += (tx2 - g.position.x) * 0.08; g.position.y += (ty2 - g.position.y) * 0.08; g.position.z += (tz2 - g.position.z) * 0.08;
        g.rotation.y = -b.ang - Math.PI;
        if (b.modeT <= 0) {
          b.from.copy(g.position);
          if (b.landAt) { b.mode = 'up'; b.modeT = 120; b.to.copy(b.landAt); b.landAt = null; }   // lands on the tea table, then perches there a while
          else { b.mode = 'down'; b.modeT = 180; b.to.set(b.home.x, groundAt(b.home.x, b.home.z) + 0.035, b.home.z); }
        }
        return;
      }
      if (b.mode === 'ground') {
        b.hop--;
        if (b.hop <= 0) { if (b.watched) b.hop = 50 + Math.random() * 60; else { g.position.x = b.home.x + (rnd() - 0.5) * 0.5; g.position.z = b.home.z + (rnd() - 0.5) * 0.5; g.rotation.y = rnd() * 6.28; b.hop = 40 + rnd() * 120; } }   // (one the cat is stalking hops on the spot)
        g.position.y = groundAt(g.position.x, g.position.z) + 0.035 + (b.hop > 30 && b.hop < 40 ? 0.03 : 0);
        if (b.modeT <= 0 && !b.watched) { b.mode = 'up'; b.modeT = 180; b.from.copy(g.position); b.to.set(PINE_TOP.x + (rnd() - 0.5) * 0.4, PINE_TOP.y + rnd() * 0.2, PINE_TOP.z + (rnd() - 0.5) * 0.4); }
      } else if (b.mode === 'up' || b.mode === 'down') {
        const q = 1 - b.modeT / 180;
        g.position.lerpVectors(b.from, b.to, q);
        g.position.y += Math.sin(q * Math.PI) * 0.5;
        g.rotation.y = Math.atan2(-(b.to.z - b.from.z), b.to.x - b.from.x);
        if (b.modeT <= 0) {
          if (b.mode === 'up') { b.mode = 'perch'; b.modeT = 600 + rnd() * 900; }
          else { b.mode = 'ground'; b.modeT = 1200 + rnd() * 1800; }
        }
      } else if (b.modeT <= 0) {
        b.mode = 'down'; b.modeT = 180; b.from.copy(g.position);
        b.to.set(b.home.x, groundAt(b.home.x, b.home.z) + 0.035, b.home.z);
      }
    });

    // you
    if (player.to) {
      const dx = player.to.x - me.position.x, dz = player.to.z - me.position.z, d = Math.hypot(dx, dz), sp = 0.022;
      if (d < sp * 1.5) {
        player.best = null; player.stall = 0;
        if (player.wps && player.wps.length > 1) { player.wps.shift(); player.to.set(player.wps[0][0], 0, player.wps[0][1]); }
        else { player.to = null; player.wps = null; const f = player.then; player.then = null; if (f) f(); }
      }
      else {
        me.position.x += dx / d * sp; me.position.z += dz / d * sp; steer(me.position); me.rotation.y = Math.atan2(-dz, dx); player.phase += 0.4;
        if (player.best == null || d < player.best - 0.01) { player.best = d; player.stall = 0; }
        else if (++player.stall > 90 && (gIdx(me.position.x, me.position.z) < 0 || !gridFree[gIdx(me.position.x, me.position.z)])) {
          // 0.5.1: no way forward and you're standing inside something (two overlapping obstacles can push you back and forth
          // between them): step out to the nearest open ground on the side you were heading, and take the way from there
          const q = nearestFree(me.position.x, me.position.z, player.to.x, player.to.z), g2 = player.wps && player.wps.length ? player.wps[player.wps.length - 1] : [player.to.x, player.to.z];
          player.best = null; player.stall = 0;
          if (gridFree[q]) { me.position.x = gX(q % GN); me.position.z = gX((q / GN) | 0); }
          const w2 = gridFree[q] ? route(me.position.x, me.position.z, g2[0], g2[1]) : [];
          if (w2.length) { player.wps = w2; player.to.set(w2[0][0], 0, w2[0][1]); } else { player.to = null; player.wps = null; player.then = null; }
        }
        else if (player.stall > 90) { player.best = null; player.stall = 0; if (player.wps && player.wps.length > 1) { player.wps.shift(); player.to.set(player.wps[0][0], 0, player.wps[0][1]); } else { player.to = null; player.wps = null; player.then = null; } }
      }
    }
    const going = joyStep() || player.to || dineMoving();
    me.position.y = groundAt(me.position.x, me.position.z) + (going ? Math.abs(Math.sin(player.phase)) * 0.012 : 0);
    let bowNow = 0, gongNow = 0, strikeNow = 0;
    if (player.pose === 'bow') {
      const q = 1 - player.poseT / 90;
      gongNow = q < 0.85 ? 1 : 0; bowNow = q > 0.25 && q < 0.7 ? 1 : 0;
      if (--player.poseT <= 0) player.pose = 'stand';
    } else if (player.pose === 'strike') {
      strikeNow = player.poseT > 12 ? 1 : 0;
      if (--player.poseT <= 0) player.pose = 'stand';
    }
    if (player.seat && !player.to) { me.position.set(player.seat.x, player.seat.y, player.seat.z); me.rotation.y = player.seat.ry; }
    stepDine();
    // on the daybed you lie on your back, head on the pillow
    if (player.pose === 'rest' && player.seat && !player.to) { me.rotation.set(0, player.seat.ry, Math.PI / 2); } else if (me.rotation.z !== 0) { me.rotation.x = 0; me.rotation.z = 0; }
    const holding = player.pose === 'tea' || !!sipItem;
    const sipping = sipItem ? sipItem.t % 150 > 96 : holding && ((performance.now() - player.sipAt) % 6000) > 4600;
    poseFig(me, { walk: going ? 1 : 0, sit: ['sit', 'tea', 'bench', 'rest', 'dine'].includes(player.pose) ? 1 : 0, gong: gongNow, bow: bowNow, strike: strikeNow, hold: holding ? 1 : 0, sip: sipping ? 1 : 0 });
    gearPose();

    if (player.pose === 'sit') {
      const n = Math.floor((performance.now() - player.breathAt) / 4500);
      if (n > player.breath) { player.breath = n; say(n % 2 ? '呼—— · 静坐第 ' + Math.ceil(n / 2) + ' 息' : '吸——'); }
      const mins = Math.floor((performance.now() - player.breathAt) / 60000);
      if (mins > (player.sitPaid || 0)) { player.sitPaid = mins; earn(5); say('静坐满 ' + mins + ' 分钟。（香火 +5）'); }
      me.position.y += Math.sin(performance.now() * 0.0007) * 0.006;
    }
    walkers.forEach((w) => {
      if (w.kind !== 'person') return;
      let gong = 0, bow = 0;
      if (w.bow > 0) { const q = 1 - w.bow / 90; gong = q < 0.85 ? 1 : 0; bow = q > 0.25 && q < 0.7 ? 1 : 0; w.bow--; }
      poseFig(w.g, { walk: w.moving ? 1 : 0, gong, bow, sit: (w.dine ? w.dine.phase === 'eat' && !w.dine.rise : w.seat && w.wait > 0) ? 1 : 0, hold: !w.dine && w.seat && w.act === 'tea' && w.wait > 0 ? 1 : 0, sip: !w.dine && w.act === 'tea' && (t + w.phase * 100) % 360 > 300 ? 1 : 0 });
      if (w.dine && w.dine.dip > 0.002) dipFig(w.g, w.dine.dip);
    });
    // the hall opens up when you're inside
    const inHallNow = INSIDE(me.position.x, me.position.z);
    meTag.scale.set(follow ? 0.24 : 0.36, follow ? 0.075 : 0.1125, 1);
    meTag.material.opacity += ((performance.now() - tagShownAt < 5000 ? 0.9 : 0) - meTag.material.opacity) * 0.08;
    const hideRoof = inHallNow && !follow;   // from above you need the roof lifted to see in; from behind you, it's a roof over your head
    const hideFront = inHallNow && follow;
    if (hallFront[0] && hallFront[0].userData.away !== hideFront) hallFront.forEach((m) => { m.userData.away = hideFront; m.visible = !hideFront; });
    if (hallRoof.visible === hideRoof) hallRoof.visible = !hideRoof;
    lampGlows.forEach((g, n) => { g.material.opacity = 0.75 + Math.sin(t * 0.08 + n * 2) * 0.15; });
    // camera: follow you close, or step back to see the whole mountain
    if (follow) {
      // close behind you, a little above, looking past your shoulder into the world
      activeCam = eye;
      if (backdropReady && !backdrop.visible) { backdrop.visible = true; }
      if (!outerLand.visible) { outerLand.visible = true; skirts.forEach((m) => { m.visible = false; }); mist.forEach((m) => { m.visible = false; }); }
      me.getWorldPosition(v3); v3.y += 0.36;
      camAim.lerp(v3, 0.12);
      // 崽 11-11: the forest band and the sky travel with you, so the bigger island never walks you out of (or past the far plane of) them
      backdrop.position.set(eye.position.x, 7.1, eye.position.z); skyDome.position.set(eye.position.x, 0, eye.position.z);
      let dist = dbgDist || (inHallNow ? 3.0 : 2.9);   // (崽 11-11: pulled back inside the hall so the 三清 and the room read)
      const pch = inHallNow ? Math.min(camPitch, 0.16) : camPitch;   // and level, looking at them rather than at the floor
      // in the yard behind the hall (the 斋堂's forecourt) the camera stops at the hall's back wall instead of ending up among the 三清
      const cz = Math.cos(camYaw) * Math.cos(pch);
      if (camAim.z < HZ - HD * HS && cz > 0.05) { const room = (HZ - (HD - 0.12) * HS - camAim.z) / cz; if (room < dist && Math.abs(camAim.x + Math.sin(camYaw) * Math.cos(pch) * room - HX) < HW * HS + 0.4) dist = Math.max(0.9, room); }
      const baseFov = aspectNow < 0.75 ? 62 : 52, wantFov = inHallNow ? baseFov + 12 : baseFov;   // a wider lens inside, so all three 三清 fit a phone screen
      if (Math.abs(eye.fov - wantFov) > 0.05) { eye.fov += (wantFov - eye.fov) * 0.08; eye.updateProjectionMatrix(); }
      eye.position.set(camAim.x + Math.sin(camYaw) * Math.cos(pch) * dist, camAim.y + Math.sin(pch) * dist, camAim.z + Math.cos(camYaw) * Math.cos(pch) * dist);
      // anything between the camera and you (a pillar, a roof, the gate) is hidden while it's in the way
      if (t % 2 === 0) {
        hiddenOcc.forEach((m) => { if (!m.userData.away) m.visible = true; }); hiddenOcc.length = 0;
        camDir.copy(eye.position).sub(camAim); const want = camDir.length(); camDir.normalize();
        occRay.set(camAim, camDir); occRay.far = want; occRay.camera = eye;
        occRay.intersectObjects(occluders, true).forEach((h) => { if (h.object.isMesh && occShown(h.object) && h.object !== hallRoof && !noOccOf(h.object)) occHide(h.object); });
        // a pillar or post just beside the lens fills half the screen even when it isn't on the line to you
        getOccMeshes().forEach((m) => {
          if (!occShown(m)) return;
          occSph.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
          if (occSph.radius >= 1.0) return;
          // right beside the lens, or close to the line from the lens to you
          const tt = occV.copy(occSph.center).sub(camAim).dot(camDir);
          if (occSph.distanceToPoint(eye.position) < 0.55 || (tt > 0.25 && tt < want + 0.4 && occRay.ray.distanceToPoint(occSph.center) < 0.3 + occSph.radius * 0.55)) occHide(m);
        });
      }
      const gy = H(eye.position.x, eye.position.z) + 0.15;
      if (eye.position.y < gy) eye.position.y = gy;
      eye.lookAt(camAim);
      if (dbgCam) { hiddenOcc.forEach((m) => { if (!m.userData.away) m.visible = true; }); hiddenOcc.length = 0; eye.position.set(dbgCam[0], dbgCam[1], dbgCam[2]); eye.lookAt(dbgCam[3], dbgCam[4], dbgCam[5]); }   // (debug: a fixed camera for screenshots)
      scene.fog.near = 12; scene.fog.far = 70;
    } else {
      activeCam = camera;
      if (backdrop.visible) { backdrop.visible = false; skyDome.visible = true; }
      skyDome.position.set(0, 0, 0);
      if (outerLand.visible) { outerLand.visible = outerTrees.visible = farGroup.visible = false; skirts.forEach((m) => { m.visible = true; }); mist.forEach((m) => { m.visible = true; }); }
      if (Math.abs(zoomHalf - fullHalf) > 0.005) { zoomHalf += (fullHalf - zoomHalf) * 0.08; applyZoom(); }
      camAim.lerp(v3.set(0, -0.6, 0), 0.08);
      camera.position.copy(camAim).add(camOff);
      camera.lookAt(camAim);
      scene.fog.near = 40; scene.fog.far = 75;
    }

    if (t % 6 === 0) ambientTick();
  };
  const tick = () => {
    stepWorld();
    renderer.render(scene, activeCam);
    perfSample();
    if (!paused && !glLost) rafId = requestAnimationFrame(tick);
  };
  // performance-budget 4-5: step down when frames are slow (DPR 1 -> no shadows -> half rain), pause when hidden, survive context loss
  let rafId = 0, paused = false, glLost = false, hiddenAt = 0, perfLvl = 0, perfAcc = 0, perfN = 0, perfLast = 0;
  const perfSample = () => {
    const now = performance.now(), dt = now - perfLast; perfLast = now;
    if (dt <= 0 || dt > 250) return;
    perfAcc += dt; perfN++;
    if (perfN < 50) return;
    if (perfAcc / perfN > 32 && perfLvl < 3) {   // (perf 11-11: steps down sooner, below ~30 fps)
      perfLvl++;
      if (perfLvl === 1) { dprCap = 1; resize(); } else if (perfLvl === 2) sunLight.castShadow = false; else rainGeo.setDrawRange(0, RAIN_N);
    }
    perfAcc = 0; perfN = 0;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (paused) return;
      paused = true; hiddenAt = performance.now(); cancelAnimationFrame(rafId);
      if (qingAuto) { clearInterval(qingAuto); qingAuto = 0; document.getElementById('qAuto').textContent = '▷ 自动敲'; }
      if (actx && actx.state === 'running') actx.suspend();
    } else if (paused) {
      paused = false; timeAtMs += performance.now() - hiddenAt; perfLast = 0;
      if (actx && actx.state === 'suspended' && amb.on && !amb.muted) actx.resume();
      if (!glLost) rafId = requestAnimationFrame(tick);
    }
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; cancelAnimationFrame(rafId); say('画面歇一会儿，马上回来。'); }, false);
  canvas.addEventListener('webglcontextrestored', () => { glLost = false; perfLast = 0; if (!paused) rafId = requestAnimationFrame(tick); }, false);
  // every colour above was picked by eye as an sRGB swatch; hand the renderer their linear values so the picture
  // comes out as rich as the swatches instead of washed pale (the 寡淡 look on phones)
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    ms.forEach((m) => { if (m.color && !m.isSpriteMaterial && !m.userData.lin) { m.color.convertSRGBToLinear(); m.userData.lin = 1; } });
    const g = o.geometry;
    if (g && g.attributes && g.attributes.color && o !== skyDome && !g.userData.lin) {
      const a = g.attributes.color.array; for (let n = 0; n < a.length; n++) a[n] = Math.pow(a[n], 2.2);
      g.attributes.color.needsUpdate = true; g.userData.lin = 1;
    }
  });
  farMats.forEach((m) => m.userData.base.convertSRGBToLinear());
  linPass = true;
  getSeats();
  // (perf) tiny parts don't need to cast shadows: hands, feet, pins, eyes, collars, lamp flames…
  world.traverse((o) => { if (o.isMesh && o.castShadow && !o.isInstancedMesh && o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const sc = o.getWorldScale(v3); if (o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z) < 0.05) o.castShadow = false; } });
  // ---------------- perf 11-11: merge static pieces that share a material (and a tap, and a small patch of space) ----------------
  // Hundreds of little meshes (pillars, posts, rocks, statue parts, lamp caps…) were 300–800 draw calls a frame. Anything
  // that moves, hides on its own or is looked up by position stays as it was.
  {
    const keep = new Set([bell, mallet, tube, miniBurner, pot, pourStream, handSticks, handBroom, me, crane, dog, cat, tapRing, goalMark].concat(lotSticks, altarFlames, hallFront, putuans, sticks, offerTips, drops.map((d) => d.m), wellRipples, ripples, pondDrops, walkers.map((w) => w.g), birds.map((b) => b.g), lanternLights));
    const skipSub = (o) => { for (let q = o; q; q = q.parent) if (keep.has(q)) return true; return false; };
    const ok = (m) => m.isMesh && !m.isInstancedMesh && !m.children.length && m.visible && m.material && !Array.isArray(m.material) && m.material.visible !== false && !m.material.vertexColors
      && m.geometry.attributes.position && m.geometry.attributes.normal && m.geometry.attributes.uv && Object.keys(m.geometry.attributes).length === 3 && !m.geometry.morphAttributes.position && !skipSub(m);
    const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
    // materials made fresh in a loop (a plate, a peach, a bamboo slip each) count as one when they're alike in every way
    const sigs = {};
    const matSig = (mt) => {
      const k = [mt.type, mt.color ? mt.color.getHexString() : '', mt.roughness, mt.metalness, mt.emissive ? mt.emissive.getHexString() : '', mt.map ? mt.map.uuid : '', mt.side, mt.transparent, mt.opacity, mt.depthWrite, mt.alphaTest, mt.flatShading].join(',');
      if (!sigs[k]) sigs[k] = mt;
      return k;
    };
    let before = 0, after = 0;
    const mergeKids = (parent, cell) => {
      const buckets = {};
      parent.children.forEach((m) => {
        if (!ok(m)) return;
        const k = matSig(m.material) + '|' + (m.userData.tap || '') + '|' + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0) + '|' + Math.floor(m.position.x / cell) + ',' + Math.floor(m.position.z / cell) + '|' + (m.renderOrder || 0);
        (buckets[k] = buckets[k] || []).push(m);
      });
      Object.keys(buckets).forEach((k) => {
        const list = buckets[k]; if (list.length < 2) return;
        before += list.length; after++;
        parent.updateMatrixWorld(true); inv.copy(parent.matrixWorld).invert();
        const geos = list.map((m) => { rel.multiplyMatrices(inv, m.matrixWorld); const g = m.geometry.clone().applyMatrix4(rel); return g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); });
        const mm = new THREE.Mesh(mergeGeo(geos), sigs[matSig(list[0].material)]);
        mm.castShadow = list[0].castShadow; mm.receiveShadow = list[0].receiveShadow; mm.userData.tap = list[0].userData.tap; mm.renderOrder = list[0].renderOrder;
        list.forEach((m) => { parent.remove(m); m.geometry.dispose(); });
        geos.forEach((g) => g.dispose());
        parent.add(mm);
      });
    };
    const groupsUnder = (root, cell) => { const ps = []; root.traverse((o) => { if (!o.isMesh && !skipSub(o)) ps.push(o); }); ps.forEach((p2) => mergeKids(p2, cell)); };
    groupsUnder(hall, 2.4);
    [bellHouse, gate, burner, pavilion, well, tea, pond, lookout, broom].concat(lanterns, pathLamps).forEach((g) => groupsUnder(g, 99));
    world.children.forEach((c) => { if (c.isGroup && c.children.length && !skipSub(c) && c.children.every((m) => m.isMesh) && c.children.length <= 6) mergeKids(c, 99); });   // benches
    mergeKids(world, 4);   // loose rocks and pebbles, in 4 m patches
    [ZP].forEach((gp) => { mergeKids(gp, 99); gp.userData.noOcc = 1; gp.traverse((o) => { o.userData.noOcc = 1; }); });   // 斋堂 furniture
    [mealSlot, npcMeal].forEach((gp) => { gp.userData.noOcc = 1; });
    window.__daoguanMerged = [before, after];
  }
  tick();
})();

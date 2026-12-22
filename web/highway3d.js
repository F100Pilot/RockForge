// Rocksmith-style 3D note highway for the Partitura page ("Pista 3D").
//
// A classic script (like app.js) that exposes window.Highway3D. three.js is
// vendored under /vendor/three/ and imported only when the highway is first
// shown, so the page pays nothing for it until then and it works offline.
//
// It knows nothing about sync: app.js hands it the notes already mapped to the
// DISPLAY clock the score draws them on (warp(previewScale(t)), so pending
// tempo/anchor edits show here live) and a getNow() callback that answers the
// playhead in that same clock. Only the notes inside the visible window are
// turned into meshes, and geometries/materials are shared, so a song with
// thousands of notes costs the same as a short one.
(() => {
  "use strict";

  const THREE_URL = "/vendor/three/three.module.js";
  // three.js's own add-ons for the glow and the reflections; they import "three" by name, which
  // the page's import map points at THREE_URL (one module, one THREE).
  const ADDON_URLS = [
    "/vendor/three/addons/postprocessing/EffectComposer.js",
    "/vendor/three/addons/postprocessing/RenderPass.js",
    "/vendor/three/addons/postprocessing/UnrealBloomPass.js",
    "/vendor/three/addons/postprocessing/OutputPass.js",
    "/vendor/three/addons/environments/RoomEnvironment.js",
  ];
  let THREE = null;
  let addons = null; // null when they could not be loaded: the glow and reflections stay off
  let loading = null;

  // --- Look (the approved sketch) ---------------------------------------------------------------
  // string 0 = low E: red and drawn on top, as in Rocksmith.
  const STRING_COLORS = [0xe8363a, 0xf5d130, 0x2f8ff0, 0xf7862a, 0x3fbf4a, 0xa955e0];
  const STANDARD = [40, 45, 50, 55, 59, 64];
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FRETS = 24;
  const GAP = 0.44;
  const SPEED = 9; // highway units per second of song
  const AHEAD = 5.2; // seconds of notes in view
  const FAR = SPEED * AHEAD;
  // The neck stands upright behind the strings, facing the camera as in Rocksmith: its face is
  // NECK_FACE behind the strings' plane (z = 0), the highway floor starts at NECK_FAR.
  const NECK_FACE = -0.08;
  const NECK_DEPTH = 0.12;
  const NECK_FAR = NECK_FACE - NECK_DEPTH;
  const NECK_BOTTOM = 0; // the floor; the fret numbers sit on the neck under the strings
  // Two passes: the BACK layer (floor, lane, neck, frets, inlays, fret numbers, scenery) first,
  // then the depth is cleared and everything else drawn over it — the upright neck stands where
  // the notes come from, and must never hide one.
  const BACK = 1;
  const NECK_OPACITY = 0.14;
  const INLAY_OPACITY = 0.4;
  const FLOOR_AHEAD = 30; // how far the dark floor reaches in front of the neck
  const toBack = (obj) => { obj.traverse((o) => o.layers.set(BACK)); return obj; };
  const NUT_W = 0.55;
  const HOLD_MIN = 0.32; // a struck note stays on the string at least this long
  // A note comes tilted NOTE_ROLL_DEG (its right side up) and, over its last NOTE_ROLL_S before
  // the strings, turns clockwise at a constant rate to lie level as it strikes (30°, 3 s,
  // constant). Only single notes turn: a chord (its notes and frame) and an open string (the bar
  // across the hand's frets) always lie level.
  const NOTE_ROLL_DEG = 30;
  const NOTE_ROLL_S = 3;
  const SLIDE_BLEND = 0.25; // share of a slide's trail each curved end takes…
  const SLIDE_BLEND_MAX = 0.6; // …at most this long on the highway (a small curve)
  const comesLevel = (n) => n.fret === 0 || Boolean(n.chord);
  const noteRoll = (remaining) => remaining <= 0 ? 0
    : (NOTE_ROLL_DEG * Math.PI / 180) * Math.min(1, remaining / NOTE_ROLL_S);
  const FADE = 0.25;
  const CHORD_EPS = 0.005;
  // Only the strings about to be played (this far ahead, or still sounding) stand out; the
  // others are almost transparent, as in Rocksmith. app.js uses the same on the 2D neck.
  const STRING_AHEAD = 1.5;
  const STRING_FAINT = 0.1;
  const GHOST_OPACITY = 0.3; // the shape of a chord played one string at a time, under its notes
  const ANCHOR_AHEAD = 1.6; // the hand window covers the notes this far ahead
  const INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
  const stringY = (s) => 0.55 + (5 - s) * GAP;
  const fretX = (f) => f - 0.5; // centre of the space behind fret wire f
  const pegX = (s) => -1.25 - (5 - s) * 0.34; // staggered like a 6-in-line head
  const hex = (c) => `#${c.toString(16).padStart(6, "0")}`;

  // Rocksmith's notehead symbols (its "Notehead and tail guide"), drawn on a 128 px canvas:
  // hammer-on ▼ and pull-off ▲ (on the note's face), and above the note palm mute (a bow tie),
  // harmonic (a ring with a dot), pinch harmonic (an eye), tap (a wide V), slap (a block with a
  // notch), pop (a block with a peak) and a bend's strength as stacked chevrons.
  const ring = (ctx, radius) => { ctx.moveTo(64 + radius, 64); ctx.arc(64, 64, radius, 0, 2 * Math.PI); };
  const ICONS = {
    hammerOn: (ctx) => { ctx.moveTo(24, 34); ctx.lineTo(104, 34); ctx.lineTo(64, 100); ctx.closePath(); },
    pullOff: (ctx) => { ctx.moveTo(24, 96); ctx.lineTo(104, 96); ctx.lineTo(64, 30); ctx.closePath(); },
    harmonic: (ctx) => { ring(ctx, 42); ring(ctx, 30); ring(ctx, 12); },
    pinchHarmonic: (ctx) => {
      ctx.moveTo(10, 64); ctx.quadraticCurveTo(64, 6, 118, 64); ctx.quadraticCurveTo(64, 122, 10, 64); ctx.closePath();
      ring(ctx, 22); ring(ctx, 11);
    },
    tap: (ctx) => { ctx.moveTo(14, 36); ctx.lineTo(64, 100); ctx.lineTo(114, 36); ctx.lineTo(90, 36); ctx.lineTo(64, 70); ctx.lineTo(38, 36); ctx.closePath(); },
    slap: (ctx) => { ctx.moveTo(10, 44); ctx.lineTo(64, 74); ctx.lineTo(118, 44); ctx.lineTo(118, 96); ctx.lineTo(10, 96); ctx.closePath(); },
    pluck: (ctx) => { ctx.moveTo(10, 72); ctx.lineTo(64, 36); ctx.lineTo(118, 72); ctx.lineTo(118, 96); ctx.lineTo(10, 96); ctx.closePath(); },
  };
  // `count` chevrons stacked upwards, 16 px thick: a bend of a half step, a whole step, more.
  const chevrons = (count) => (ctx) => {
    const start = 104 - (3 - count) * 14; // centre the stack
    for (let i = 0; i < count; i += 1) {
      const arms = start - i * 28, tip = arms - 30;
      ctx.moveTo(24, arms); ctx.lineTo(64, tip); ctx.lineTo(104, arms);
      ctx.lineTo(104, arms + 16); ctx.lineTo(64, tip + 16); ctx.lineTo(24, arms + 16);
      ctx.closePath();
    }
  };
  // Symbols above the note, in this order (side by side when there are several).
  const ABOVE = ["tap", "harmonic", "pinchHarmonic", "slap", "pluck"]; // palm mute: a cross in the note
  const LEGATO = ["hammerOn", "pullOff"];
  const FRET_RAMP = 2; // seconds before its note in which a fret number of the neck lights up
  const AMBER = 0xffb43a;
  // A bend in teal: its trail rises along the bend's curve and, on the string, the note rises as
  // it is bent, into a frame at the height it has to reach. BEND_Y per semitone, so a full step
  // rises one string gap (as far as a finger pushes the string), at most BEND_MAX semitones.
  const TEAL = 0x3ddcc4;
  const BEND_Y = GAP / 2;
  const BEND_MAX = 3;
  // "Tocar" (practice-core.js judges, app.js hands the verdicts over): a ring flashes around the
  // note on the strings and its label (the ms off, the note heard) rises from it.
  const JUDGE_COLORS = { good: "#3fdc8a", off: "#ffd479", bad: "#ff5a5f", miss: "#ff5a5f" };
  const JUDGE_LIFE = 0.9; // seconds a verdict stays on the strings
  const JUDGE_LATE = 2; // a verdict for a note further than this from the playhead is not drawn

  let stage = null; // renderer, scene, camera and everything static
  let song = null; // the current notes and their live meshes
  let getNow = () => ({ t: 0, playing: false });
  // The camera turns around a point between the strings and the notes about to arrive: up to
  // YAW_MAX degrees to either side, from level with the highway (0) to straight above it (90),
  // nearer or further. The default is the view from before the camera could turn.
  const CAMERA_DEFAULT = { yaw: 0, pitch: 15, dist: 15 };
  const YAW_MAX = 120;
  const PITCH_MAX = 90;
  const DIST_MIN = 6;
  const DIST_MAX = 40;
  const PIVOT_Y = 2;
  const PIVOT_Z = -4;
  let options = { numbers: false, ...CAMERA_DEFAULT };
  // "Gráficos": each look switched on and off on its own, all off to begin with (app.js remembers
  // the choice).
  //   bloom      light that spreads around what glows (notes, strings, hits, the stage's lamps)
  //   materials  reflections: metal frets and tuners, wound low strings, wood with relief, pearl
  //   vibrate    a struck string vibrates from its fret to the end; a bend pulls it at the finger
  //   gems       notes as solid bevelled gems, with a soft shadow on the highway
  //   stage      a stage behind the highway: lights that change colour per section and flash
  //   camera     follows the hand on a spring, sways a little, leans in on a chord
  const FX_DEFAULT = { bloom: false, materials: false, vibrate: false, gems: false, stage: false, camera: false };
  let fx = { ...FX_DEFAULT };
  const BG = 0x06080d;
  const ENV_INTENSITY = 0.32; // the reflections are a sheen: at 1 the room's light washes the colours out
  const BLOOM = { strength: 0.55, radius: 0.4, threshold: 0.88 };
  // The stage's light colours, a pair per section of the song, in turn.
  const STAGE_COLORS = [[0xff3d78, 0x6a5cff], [0x19c6ff, 0xffa526], [0x3fdc7a, 0xff5ad1], [0xffc23d, 0x3d7bff]];
  // More pixels than this per CSS pixel cost much and show little.
  const MAX_PIXEL_RATIO = 1.5;
  const SETTLE_MS = 1800; // drawn for this long after the last change: strings and glows die away
  // What is see-through is drawn in this order (the strings are -1, the hits 0): the pieces of all
  // the notes in view go out batched by kind, so their order is by kind and not by distance.
  const ORDER = { trail: -0.95, shadow: -0.9, stem: -0.8, fill: -0.7, halo: -0.6, ring: -0.5, cross: -0.45, accent: -0.4, mark: -0.3, face: -0.2 };
  const HIDDEN = 30; // a layer no camera sees: the pieces drawn through a batch
  const WIDE_ASPECT = 2.8; // wider than this, the lens narrows instead of showing more of the sides
  const MIN_FOV = 34; // but never past the point where the six strings and the fret numbers fit
  const BRIDGE_X = FRETS + 0.3; // where the strings end
  const reduceMotion = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  let onCamera = null; // told when the camera is turned on the canvas
  let raf = 0;
  let lastNow = null;
  let wasPlaying = false; // the last frame's: a note at the paused position strikes on Play
  let lastFrame = 0;

  function load() {
    if (THREE) return Promise.resolve(THREE);
    if (!loading) {
      loading = import(THREE_URL).then(
        async (module) => {
          THREE = module;
          try {
            const [c, r, b, o, e] = await Promise.all(ADDON_URLS.map((url) => import(url)));
            addons = { EffectComposer: c.EffectComposer, RenderPass: r.RenderPass, UnrealBloomPass: b.UnrealBloomPass, OutputPass: o.OutputPass, RoomEnvironment: e.RoomEnvironment };
          } catch {
            addons = null; // the highway still works, as it did before the graphics options
          }
          return THREE;
        },
        (error) => { loading = null; throw error; },
      );
    }
    return loading;
  }

  // --- Shared resources ---------------------------------------------------------------------------
  let res = null;
  function canvasTexture(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
  function textTexture(text, color = "#ffffff", { size = 96, outline = 14, width = 128 } = {}) {
    return canvasTexture(width, 128, (ctx, w, h) => {
      ctx.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`;
      const fit = (w - 16) / ctx.measureText(text).width;
      if (fit < 1) ctx.font = `700 ${Math.floor(size * fit)}px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = outline;
      ctx.strokeStyle = "rgba(0,0,0,0.9)";
      ctx.strokeText(text, w / 2, h / 2 + 4);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h / 2 + 4);
    });
  }
  // A notehead symbol: white (or `color`) with a dark outline, filled even-odd (rings, the eye).
  function iconTexture(key) {
    const [name, color] = key.split("|");
    return canvasTexture(128, 128, (ctx) => {
      ctx.beginPath();
      (name.startsWith("bend") ? chevrons(Number(name.slice(4))) : ICONS[name])(ctx);
      ctx.lineJoin = "round";
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#000000";
      ctx.stroke();
      ctx.fillStyle = color || "#ffffff";
      ctx.fill("evenodd");
    });
  }
  function roundedRect(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  // A note is see-through: a glowing outline in the string's colour around a faint fill
  // (Rocksmith's look), not a solid gem.
  function outlineGeometries(w, h) {
    const r = Math.min(0.12, h / 2 - 0.01), t = 0.055;
    const ring = roundedRect(w, h, r);
    ring.holes.push(roundedRect(w - 2 * t, h - 2 * t, Math.max(0.02, r - t)));
    const halo = roundedRect(w + 0.14, h + 0.14, r + 0.07);
    halo.holes.push(roundedRect(w - 0.02, h - 0.02, r));
    return {
      ring: new THREE.ShapeGeometry(ring, 8),
      halo: new THREE.ShapeGeometry(halo, 8),
      fill: new THREE.ShapeGeometry(roundedRect(w - t, h - t, Math.max(0.02, r - t / 2)), 8),
    };
  }
  function addOutline(group, shapes, mats) {
    const fill = new THREE.Mesh(shapes.fill, mats.fill); fill.position.z = -0.01;
    const halo = new THREE.Mesh(shapes.halo, mats.halo); halo.position.z = -0.005;
    const ring = new THREE.Mesh(shapes.ring, mats.ring);
    fill.renderOrder = ORDER.fill; halo.renderOrder = ORDER.halo; ring.renderOrder = ORDER.ring;
    group.add(fill, halo, ring);
  }
  // Palm mute: a translucent cross from corner to corner inside the note's outline, in the string's
  // colour. Two bars, each clipped to the inner rectangle.
  function crossGeometry(key) {
    const [width, height] = key.split(":").map(Number);
    const a = width / 2 - 0.05; // inside the ring
    const b = height / 2 - 0.05;
    const slope = b / a;
    const dx = (0.03 * Math.hypot(1, slope)) / slope; // half a bar 0.06 wide, measured along x
    const bar = (sign) => {
      const shape = new THREE.Shape();
      shape.moveTo(-a, -sign * b);
      shape.lineTo(-a + dx, -sign * b);
      shape.lineTo(a, sign * (b - dx * slope));
      shape.lineTo(a, sign * b);
      shape.lineTo(a - dx, sign * b);
      shape.lineTo(-a, -sign * (b - dx * slope));
      shape.closePath();
      return shape;
    };
    return new THREE.ShapeGeometry([bar(1), bar(-1)]);
  }
  function addPalmMute(group, n, width, material) {
    if (!n.techniques.includes("palmMute") || n.techniques.includes("mute")) return;
    const size = n.fret === 0 ? `${(Math.round((width - 0.15) * 4) / 4).toFixed(2)}:0.26` : "0.82:0.4";
    const cross = new THREE.Mesh(resources().cross(size), material);
    cross.position.z = fx.gems ? 0.1 : 0.002; // on a gem: on its front
    cross.renderOrder = ORDER.cross;
    group.add(cross);
  }
  function outlineMats(color, clip, lit = false) {
    return {
      ring: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false, clippingPlanes: clip }),
      halo: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: lit ? 0.55 : 0.3, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: clip }),
      fill: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: lit ? 0.3 : 0.12, depthWrite: false, clippingPlanes: clip }),
    };
  }

  // Grain along the neck, the same strokes for the colour and for the relief.
  function woodGrain(ctx, w, h, base, stroke) {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 140; i += 1) {
      ctx.strokeStyle = stroke(rnd);
      ctx.lineWidth = 1 + rnd() * 2;
      const y = rnd() * h;
      ctx.beginPath(); ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 12, w * 0.7, y + (rnd() - 0.5) * 12, w, y + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
  }
  // A texture read as numbers (a bump map), not as colour; repeated.
  function dataTexture(texture) {
    texture.colorSpace = THREE.NoColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }

  function resources() {
    if (res) return res;
    const clip = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.02)];
    const cache = (fn) => { const m = new Map(); return (k) => { if (!m.has(k)) m.set(k, fn(k)); return m.get(k); }; };
    res = {
      clip,
      noteOutline: outlineGeometries(0.82, 0.4),
      openOutline: cache((w) => outlineGeometries(w, 0.26)),
      outlineMats: STRING_COLORS.map((c) => outlineMats(c, clip)),
      mutedOutlineMats: outlineMats(0x8a90a0, clip),
      cross: cache(crossGeometry),
      crossMats: STRING_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, depthWrite: false, clippingPlanes: clip })),
      square: new THREE.PlaneGeometry(1, 1),
      stemMats: STRING_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, depthWrite: false, clippingPlanes: clip })),
      bendTrailMat: new THREE.MeshStandardMaterial({ color: TEAL, emissive: TEAL, emissiveIntensity: 0.75, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip }),
      // The frame a bent note rises into on the string: the height its bend reaches.
      bendTargetTex: canvasTexture(256, 128, (ctx) => {
        ctx.strokeStyle = "#3ddcc4";
        ctx.shadowColor = "#3ddcc4";
        ctx.shadowBlur = 12;
        ctx.lineWidth = 8;
        ctx.setLineDash([22, 12]);
        ctx.beginPath(); ctx.roundRect(10, 10, 236, 108, 20); ctx.stroke();
      }),
      trailMats: STRING_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip })),
      ghostTex: cache((key) => {
        const [color, text, wide] = key.split("|");
        return canvasTexture(256, 128, (ctx) => {
          ctx.strokeStyle = color; ctx.lineWidth = 12;
          ctx.fillStyle = "rgba(255,255,255,0.12)";
          ctx.beginPath(); ctx.roundRect(10, 10, 236, 108, 30); ctx.fill(); ctx.stroke();
          if (wide) return; // an open string: a bar across the hand, too stretched for a number
          ctx.fillStyle = "#ffffff";
          ctx.font = `700 78px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`;
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(text, 128, 68);
        });
      }),
      frameGeo: cache((key) => { // the frame around a chord (width:height)
        const [w, h] = key.split(":").map(Number);
        const outer = roundedRect(w, h, 0.12);
        outer.holes.push(roundedRect(w - 0.09, h - 0.09, 0.08));
        return new THREE.ShapeGeometry(outer, 8);
      }),
      frameMat: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, clippingPlanes: clip }),
      barMat: new THREE.MeshBasicMaterial({ color: 0xaab6e0, transparent: true, opacity: 0.85, depthWrite: false }),
      beatMat: new THREE.MeshBasicMaterial({ color: 0x4a5a85, transparent: true, opacity: 0.6, depthWrite: false }),
      faceMat: cache((text) => new THREE.MeshBasicMaterial({ map: textTexture(text, "#ffffff", { size: 92, outline: 16 }), transparent: true, depthWrite: false, clippingPlanes: clip })),
      markMat: cache((text) => new THREE.MeshBasicMaterial({ map: textTexture(text, "#ffffff", { width: 256, size: 84 }), transparent: true, depthWrite: false, clippingPlanes: clip })),
      iconMat: cache((key) => new THREE.MeshBasicMaterial({ map: iconTexture(key), transparent: true, depthWrite: false, clippingPlanes: clip })),
      // Accent: a glowing double frame around the note (Rocksmith's).
      accentMat: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, clippingPlanes: clip, map: canvasTexture(256, 128, (ctx) => {
        ctx.strokeStyle = "#ffffff";
        ctx.shadowColor = "#ffd54f";
        ctx.shadowBlur = 10;
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.roundRect(8, 8, 240, 112, 18); ctx.stroke();
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.roundRect(22, 22, 212, 84, 12); ctx.stroke();
      }) }),
      // Amber halo behind a lit fret number of the neck.
      fretGlowTex: cache((text) => canvasTexture(128, 128, (ctx, w, h) => {
        ctx.font = `700 96px "Barlow Condensed", "Arial Narrow", system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "#ff9d00";
        ctx.shadowBlur = 30;
        ctx.fillStyle = "#ffb43a";
        for (let pass = 0; pass < 4; pass += 1) ctx.fillText(text, w / 2, h / 2 + 4); // stacked: a stronger halo
      })),
      labelMat: cache((key) => {
        const [color, text] = key.split("|");
        return new THREE.MeshBasicMaterial({ map: textTexture(text, color, { width: 512, size: 80 }), transparent: true, depthWrite: false });
      }),
      glowTex: canvasTexture(128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.25, "rgba(255,255,255,0.75)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }),
      lineGlowTex: canvasTexture(8, 64, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(0.5, "rgba(255,255,255,1)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }),
      // "Tocar": the ring around a note just judged — green in time, yellow early/late, red wrong,
      // dashed red missed (the colours of the marks on the score).
      judgeTex: cache((kind) => canvasTexture(256, 128, (ctx) => {
        const color = JUDGE_COLORS[kind];
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = kind === "miss" ? 8 : 11;
        if (kind === "miss") ctx.setLineDash([20, 12]);
        ctx.beginPath(); ctx.roundRect(12, 12, 232, 104, 26); ctx.stroke();
      })),
      // A gem: the note's rounded rectangle, solid, with a bevelled edge (w:h).
      gemGeo: cache((key) => {
        const [w, h] = key.split(":").map(Number);
        const r = Math.min(0.1, h / 2 - 0.04);
        const g = new THREE.ExtrudeGeometry(roundedRect(w - 0.07, h - 0.07, Math.max(0.02, r)), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3, curveSegments: 6 });
        g.center();
        return g;
      }),
      shadowMat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, clippingPlanes: clip, map: canvasTexture(128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, "rgba(0,0,0,0.85)"); g.addColorStop(0.5, "rgba(0,0,0,0.4)"); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }) }),
      // The relief of the wood, and the winding of a low string (grey levels: a bump map).
      woodBump: dataTexture(canvasTexture(1024, 128, (ctx, w, h) => woodGrain(ctx, w, h, "#9a9a9a", (rnd) => { rnd(); rnd(); rnd(); return `rgba(0,0,0,${0.3 + rnd() * 0.4})`; }))),
      woundTex: dataTexture(canvasTexture(32, 32, (ctx) => {
        ctx.fillStyle = "#d0d0d0"; ctx.fillRect(0, 0, 32, 32);
        ctx.fillStyle = "#202020";
        for (let y = -32; y < 64; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(32, y + 6); ctx.lineTo(32, y + 9); ctx.lineTo(0, y + 3); ctx.fill(); }
      })),
      beamTex: canvasTexture(4, 128, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(0.25, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }),
      backdropTex: canvasTexture(4, 256, (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#000000"); g.addColorStop(0.55, "#3a3a3a"); g.addColorStop(0.85, "#9a9a9a"); g.addColorStop(1, "#4a4a4a");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }),
      woodTex: canvasTexture(1024, 128, (ctx, w, h) => woodGrain(ctx, w, h, "#2a170e",
        (rnd) => `rgba(${60 + rnd() * 40},${30 + rnd() * 20},${16 + rnd() * 10},${0.25 + rnd() * 0.3})`)),
    };
    return res;
  }

  // --- Stage --------------------------------------------------------------------------------------
  function clampCamera(o) {
    const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return {
      yaw: clamp(o.yaw, -YAW_MAX, YAW_MAX, CAMERA_DEFAULT.yaw),
      pitch: clamp(o.pitch, 0, PITCH_MAX, CAMERA_DEFAULT.pitch),
      dist: clamp(o.dist, DIST_MIN, DIST_MAX, CAMERA_DEFAULT.dist),
    };
  }
  function turnCamera(next) {
    options = { ...options, ...clampCamera({ ...options, ...next }) };
    wake();
    if (onCamera) onCamera({ yaw: options.yaw, pitch: options.pitch, dist: options.dist });
  }
  // Drag to turn (sideways = around, up/down = from above or below), the wheel for the
  // distance, a double click for the default view. The wheel only zooms once the canvas
  // has been clicked (it holds the focus until a click elsewhere or Esc): scrolling the
  // page over the highway used to zoom it instead.
  function wireCamera(el) {
    el.title = T("Clica na pista para a controlar · arrasta: rodar a câmara · roda do rato: distância · duplo clique: repor · Esc: largar");
    el.tabIndex = 0;
    let drag = null;
    el.addEventListener("pointerdown", (e) => {
      el.focus({ preventScroll: true });
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, yaw: options.yaw, pitch: options.pitch };
      el.setPointerCapture(e.pointerId);
      el.classList.add("turning");
    });
    el.addEventListener("pointermove", (e) => {
      if (!drag) return;
      turnCamera({ yaw: drag.yaw - (e.clientX - drag.x) * 0.4, pitch: drag.pitch + (e.clientY - drag.y) * 0.3 });
    });
    const end = () => { drag = null; el.classList.remove("turning"); };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("wheel", (e) => {
      if (document.activeElement !== el) return;  // not clicked yet: the page scrolls
      e.preventDefault();
      turnCamera({ dist: options.dist * Math.exp(e.deltaY * 0.001) });
    }, { passive: false });
    el.addEventListener("dblclick", () => turnCamera(CAMERA_DEFAULT));
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") el.blur(); });
  }

  function createStage(host) {
    const r = resources();
    // Each surface in two looks, today's and the reflective one ("Gráficos" → materials).
    const swaps = [];
    const swap = (mesh, mats, geos = null) => { swaps.push({ mesh, mats, geos }); return mesh; };
    let renderer;
    try {
      // A laptop with two graphics cards gives a page the slow one unless it asks.
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      throw new Error(T("Este browser não tem WebGL (aceleração gráfica) ativo: a pista 3D não está disponível."));
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = "hw3d-canvas";
    host.prepend(renderer.domElement);
    wireCamera(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06080d);
    scene.matrixWorldAutoUpdate = false; // once a frame, in drawStage, for both passes
    renderer.info.autoReset = false;
    scene.fog = new THREE.Fog(0x06080d, FAR * 0.5, FAR * 1.02);
    const hemi = new THREE.HemisphereLight(0xbfd2ff, 0x1a1208, 0.9);
    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(3, 9, 7);
    for (const light of [hemi, key]) { light.layers.enable(BACK); scene.add(light); }

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, FAR + 30);
    const backCamera = new THREE.PerspectiveCamera(); // the same view, seeing only the BACK layer
    let built = null; // this stage, once made: resize also sizes its glow (made later, when asked)
    // Sized by the canvas itself, not its panel: the panel can give part of its height to what
    // sits under the highway (the difficulty graph of the .sng).
    const canvasEl = renderer.domElement;
    const resize = () => {
      const w = canvasEl.clientWidth || host.clientWidth || 800, h = canvasEl.clientHeight || host.clientHeight || 450;
      renderer.setSize(w, h, false);
      if (built && built.composer) built.composer.setSize(w, h);
      camera.aspect = w / h;
      // A tall panel needs a wider lens to keep a few frets and the headstock in view.
      // A low, wide one a narrower lens, or the neck shrinks into the middle of an empty stage.
      camera.fov = camera.aspect < 1 ? 50 + 22 * (1 - camera.aspect) : camera.aspect > WIDE_ASPECT
        ? Math.max(MIN_FOV, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(23)) * WIDE_ASPECT / camera.aspect))) : 46;
      camera.updateProjectionMatrix();
      wake();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    observer.observe(canvasEl);
    resize();

    // Highway into the distance, with a faint line per fret.
    const highway = swap(new THREE.Mesh(new THREE.PlaneGeometry(FRETS + 2, FAR + 2), new THREE.MeshStandardMaterial({ color: 0x0d1220, roughness: 1 })), [
      new THREE.MeshStandardMaterial({ color: 0x0d1220, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x0b101c, roughness: 0.55, metalness: 0.3, envMapIntensity: 0.12 }),
    ]);
    highway.rotation.x = -Math.PI / 2;
    // It reaches forward under the camera too: with the neck upright nothing else covers the
    // ground in front of it, and the stage's scenery would show there.
    highway.scale.set(4, (FAR + 2 + FLOOR_AHEAD) / (FAR + 2), 1); // and to the sides
    highway.position.set(FRETS / 2, -0.02, NECK_FAR + FLOOR_AHEAD - (FAR + 2 + FLOOR_AHEAD) / 2);
    scene.add(toBack(highway));
    const pts = [];
    for (let f = 0; f <= FRETS; f += 1) pts.push(f, 0, NECK_FAR, f, 0, -FAR);
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    scene.add(toBack(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x27304a }))));

    // The neck upright behind the strings, its face to the camera (Rocksmith's): rosewood, nickel
    // frets across it, pearl inlays between the middle strings, fret numbers under the strings.
    // It is BACK-layer scenery (see toBack): drawn before the rest, so a note coming down the
    // highway is never hidden by it on its way to the strings.
    const neckTop = stringY(0) + 0.38;
    const neckH = neckTop - NECK_BOTTOM;
    const neckY = (NECK_BOTTOM + neckTop) / 2;
    // See-through, as in Rocksmith: the highway and the stage show through it, only a hint of
    // the wood is left (NECK_OPACITY).
    const neckMats = [
      new THREE.MeshStandardMaterial({ map: r.woodTex, roughness: 0.75, transparent: true, opacity: NECK_OPACITY, depthWrite: false }),
      new THREE.MeshStandardMaterial({ map: r.woodTex, bumpMap: r.woodBump, bumpScale: 2.5, roughness: 0.6, envMapIntensity: 0.35, transparent: true, opacity: NECK_OPACITY, depthWrite: false }),
    ];
    const neck = swap(new THREE.Mesh(new THREE.BoxGeometry(FRETS, neckH, NECK_DEPTH), neckMats[0]), neckMats);
    neck.position.set(FRETS / 2, neckY, NECK_FACE - NECK_DEPTH / 2);
    scene.add(toBack(neck));
    const wireMats = [
      new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.28 }),
      new THREE.MeshStandardMaterial({ color: 0xd8dce3, metalness: 1, roughness: 0.24 }),
    ];
    const wireGeos = [ // a square bar today, a rounded wire with reflections (upright, across the neck)
      new THREE.BoxGeometry(0.05, neckH, 0.05),
      new THREE.CylinderGeometry(0.038, 0.038, neckH, 16),
    ];
    const place = new THREE.Matrix4();
    const many = (geometry, material, spots) => {
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      spots.forEach((at, i) => mesh.setMatrixAt(i, place.makeTranslation(...at)));
      return mesh;
    };
    const wires = Array.from({ length: FRETS }, (_, i) => [i + 1, neckY, NECK_FACE + 0.01]);
    scene.add(toBack(swap(many(wireGeos[0], wireMats[0], wires), wireMats, wireGeos)));
    const pearlMats = [
      new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.35, emissive: 0x2a2822, transparent: true, opacity: INLAY_OPACITY }),
      new THREE.MeshPhysicalMaterial({ color: 0xf4f0e6, roughness: 0.12, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 820], emissive: 0x1e1c18, transparent: true, opacity: INLAY_OPACITY }),
    ];
    const dotGeo = new THREE.CircleGeometry(0.13, 28);
    // Between the middle strings; the 12ths two, between the next pairs.
    const dots = [...INLAYS].flatMap((f) => (f % 12 === 0 ? [-1, 1] : [0]).map((ds) => [fretX(f), stringY(2.5 + ds), NECK_FACE + 0.005]));
    scene.add(toBack(swap(many(dotGeo, pearlMats[0], dots), pearlMats)));
    // Fret numbers: as in Rocksmith they light up (amber, with a halo; same place and size) as a
    // note on their fret comes — see lightFrets.
    const fretLabels = [];
    for (let f = 1; f <= FRETS; f += 1) {
      const material = new THREE.SpriteMaterial({ map: textTexture(String(f)), transparent: true, depthWrite: false, opacity: 0.55 });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(0.5, 0.5, 1);
      sprite.scale.set(0.4, 0.4, 1);
      sprite.position.set(fretX(f), NECK_BOTTOM + 0.24, 0.02);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: r.fretGlowTex(String(f)), transparent: true, depthWrite: false, opacity: 0 }));
      halo.scale.set(0.6, 0.6, 1);
      halo.scale.set(0.5, 0.5, 1);
      halo.position.set(fretX(f), NECK_BOTTOM + 0.24, 0.01);
      scene.add(toBack(halo), toBack(sprite));
      fretLabels[f] = { sprite, halo, lit: -1 };
    }

    // The anchor: the frets the hand is in, lit along the highway.
    const anchor = new THREE.Mesh(new THREE.PlaneGeometry(1, FAR), new THREE.MeshBasicMaterial({ color: 0x3a5cff, transparent: true, opacity: 0.16, depthWrite: false }));
    anchor.rotation.x = -Math.PI / 2;
    anchor.position.set(2.5, 0.012, NECK_FAR - FAR / 2);
    anchor.scale.x = 4;
    scene.add(toBack(anchor));
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x7c98ff, transparent: true, opacity: 0.55, depthWrite: false });
    const edges = [0, 1].map(() => {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.05, FAR), edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(0, 0.014, anchor.position.z);
      scene.add(toBack(edge));
      return edge;
    });

    // The hand window at the strings: a frame that lights up when a note strikes (Rocksmith's
    // "hit box"), around the frets of the hand window and every string — see flashWindow.
    const windowFrame = new THREE.Group();
    windowFrame.position.z = 0.07;
    const windowFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x5f7cff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const windowCore = new THREE.MeshBasicMaterial({ color: 0xdfe6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const windowHalo = new THREE.MeshBasicMaterial({ map: r.lineGlowTex, color: 0x7c98ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    // Four sides, each a thin bright core over a soft halo; unit-sized, placed by placeWindow.
    const windowSides = [0, 1, 2, 3].map((i) => {
      const vertical = i >= 2;
      const core = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), windowCore);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), windowHalo);
      if (vertical) halo.rotation.z = Math.PI / 2;
      windowFrame.add(halo, core);
      return { core, halo, vertical };
    });
    windowFrame.add(windowFill);
    windowFrame.visible = false;
    scene.add(windowFrame);

    // Headstock: wooden six-in-line head, bone nut with the tuning written on it, a tuner per string.
    const headstock = new THREE.Group();
    scene.add(headstock);
    const top = stringY(0) + 0.38, bottom = stringY(5) - 0.38;
    const shape = new THREE.Shape();
    shape.moveTo(-NUT_W, bottom);
    shape.lineTo(-3.35, bottom - 0.08);
    shape.quadraticCurveTo(-4.05, bottom + 0.1, -3.95, (top + bottom) / 2);
    shape.quadraticCurveTo(-3.85, top + 0.42, -2.9, top + 0.34);
    shape.lineTo(-NUT_W, top);
    shape.closePath();
    const headMats = [
      new THREE.MeshStandardMaterial({ map: r.woodTex, color: 0xa0673c, roughness: 0.5 }),
      new THREE.MeshPhysicalMaterial({ map: r.woodTex, bumpMap: r.woodBump, bumpScale: 2, color: 0xa0673c, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    ];
    const head = swap(new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 4 }),
      headMats[0],
    ), headMats);
    head.position.z = -0.42;
    headstock.add(head);
    const nutMats = [
      new THREE.MeshStandardMaterial({ color: 0xece4cf, roughness: 0.38 }),
      new THREE.MeshPhysicalMaterial({ color: 0xf2ead6, roughness: 0.25, clearcoat: 0.6, sheen: 0.4 }),
    ];
    const nut = swap(new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRect(NUT_W, top - bottom, 0.06), { depth: 0.22, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 }),
      nutMats[0],
    ), nutMats);
    nut.position.set(-NUT_W / 2, (top + bottom) / 2, -0.2);
    headstock.add(nut);
    const pegMats = [
      new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.9, roughness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: 0xeef1f5, metalness: 1, roughness: 0.1 }),
    ];
    const bushing = new THREE.CylinderGeometry(0.13, 0.13, 0.1, 28).rotateX(Math.PI / 2);
    const post = new THREE.CylinderGeometry(0.055, 0.055, 0.3, 16).rotateX(Math.PI / 2);
    const pegs = [[bushing, -0.22], [post, -0.08]].map(([geometry, z]) =>
      swap(many(geometry, pegMats[0], [0, 1, 2, 3, 4, 5].map((s) => [pegX(s), stringY(s), z])), pegMats));
    headstock.add(...pegs);

    // Strings from each tuner to the end of the neck, with a glow band that lights on a hit. Many
    // segments along the length, so a string can vibrate and bend ("Gráficos" → vibrate); the
    // four lowest are wound (a spiral in relief, with the reflections on).
    const strings = [];
    for (let s = 0; s <= 5; s += 1) {
      const x0 = pegX(s), x1 = BRIDGE_X, length = x1 - x0, radius = 0.045 - s * 0.005;
      const material = new THREE.MeshStandardMaterial({ transparent: true, color: STRING_COLORS[s], emissive: STRING_COLORS[s], emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.35 });
      const wound = s <= 3;
      const winding = r.woundTex.clone();
      winding.repeat.set(1, length * 26);
      const real = new THREE.MeshStandardMaterial({
        transparent: true, color: STRING_COLORS[s], emissive: STRING_COLORS[s], emissiveIntensity: 0.18,
        metalness: wound ? 0.8 : 0.95, roughness: wound ? 0.3 : 0.16, bumpMap: wound ? winding : null, bumpScale: 1.2,
      });
      const geometry = new THREE.CylinderGeometry(radius, radius, length, 12, 96).rotateZ(Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set((x0 + x1) / 2, stringY(s), 0);
      mesh.renderOrder = -1; // see-through, but still drawn before the notes, as when it was solid
      scene.add(mesh);
      const glowMat = new THREE.MeshBasicMaterial({ map: r.lineGlowTex, color: STRING_COLORS[s], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(FRETS + 1, 0.42), glowMat);
      glow.position.set((FRETS + 1) / 2 - 0.5, stringY(s), 0.03);
      scene.add(glow);
      strings.push({
        material, today: material, real, glowMat, glow: 0, mesh, glowMesh: glow,
        geometry, base: Float32Array.from(geometry.attributes.position.array), flat: true,
        amp: 0, phase: s * 1.3, from: 0, bend: 0, bendTarget: 0, bendX: 0, shown: STRING_FAINT,
      });
    }

    const lane = new THREE.Group(); // notes, chord frames, bar lines: everything that moves
    scene.add(lane);
    built = {
      host, renderer, scene, camera, backCamera, observer, pegs, batches: new Map(), anchor, edges, headstock, strings, fretLabels, lane,
      nutLabels: [], effects: [], cameraX: 2.5, anchorFirst: 1, anchorWidth: 4, stringCount: 6,
      window: { group: windowFrame, fill: windowFill, core: windowCore, halo: windowHalo, sides: windowSides, glow: 0, first: 1, width: 4 },
      swaps, composer: null, bloom: null, env: null, gemMats: null, scenery: null,
      camVel: 0, kick: 0, clock: 0, gems: null, judgements: [],
    };
    return built;
  }

  // A bass has four strings: the two it does not have (and their tuners) are hidden.
  function setStringCount(count) {
    stage.stringCount = count;
    stage.strings.forEach((str, s) => {
      const on = s < count;
      str.mesh.visible = on;
      str.glowMesh.visible = false; // until it lights (updateEffects)
    });
    for (const m of stage.pegs) m.count = count;
  }

  function setTuning(offsets, count = 6) {
    for (const m of stage.nutLabels) { stage.headstock.remove(m); m.material.map.dispose(); m.material.dispose(); }
    stage.nutLabels = [];
    // Pitch classes only: a bass's E1 A1 D2 G2 name like the guitar's four lowest strings.
    const names = STANDARD.map((midi, s) => NOTE_NAMES[(((midi + (offsets[s] || 0)) % 12) + 12) % 12]);
    if (count === 6 && names[0] === names[5]) names[5] = names[5].toLowerCase(); // "E … e", as guitarists write it
    setStringCount(count);
    for (let s = 0; s < count; s += 1) {
      const material = new THREE.MeshBasicMaterial({ map: textTexture(names[s], hex(STRING_COLORS[s]), { size: 104, outline: 16 }), transparent: true, depthWrite: false });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), material);
      label.position.set(-NUT_W / 2, stringY(s), 0.054);
      stage.headstock.add(label);
      stage.nutLabels.push(label);
    }
  }

  // --- Song ---------------------------------------------------------------------------------------
  // First index whose time is >= t, in a list sorted by time.
  function lowerBound(list, t, key) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (key(list[mid]) < t) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  // The fret window the hand is in around time t: the chart's fret-hand position (FHP) there,
  // as the game shows it — else the frets of the notes about to be played.
  function anchorAt(t) {
    const fhps = song.fhps;
    if (fhps.length) {
      const h = fhps[Math.max(0, lowerBound(fhps, t + 0.005, (x) => x.t) - 1)];
      return { first: h.fret, width: h.width };
    }
    const notes = song.notes;
    let first = Infinity, last = -Infinity;
    for (let i = lowerBound(notes, t - 0.1, (n) => n.t); i < notes.length && notes[i].t <= t + ANCHOR_AHEAD; i += 1) {
      const f = notes[i].fret;
      if (f > 0) { first = Math.min(first, f); last = Math.max(last, f); }
    }
    if (first === Infinity) return null;
    return { first, width: Math.max(4, last - first + 1) };
  }

  // A bend's curve as [seconds after the attack, semitones], starting from the attack: a curve
  // whose first point comes later starts unbent (a plain bend is one point at the note's end).
  function bendPoints(n) {
    if (!(n.bend > 0)) return [];
    let curve = (Array.isArray(n.bendCurve) ? n.bendCurve : [])
      .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map((p) => [Math.max(0, p[0]), Math.max(0, Math.min(BEND_MAX, p[1]))])
      .sort((a, b) => a[0] - b[0]);
    if (!curve.length) curve = [[Math.max(n.sustain || 0, 0.1), Math.min(BEND_MAX, n.bend)]];
    if (curve[0][0] > 0.005) curve.unshift([0, 0]);
    return curve;
  }
  // Semitones bent `dt` seconds after the attack: straight between the points, held after the last.
  function bendAt(curve, dt) {
    if (!curve.length) return 0;
    if (dt <= curve[0][0]) return curve[0][1];
    for (let i = 1; i < curve.length; i += 1) {
      const [t1, v1] = curve[i];
      if (dt <= t1) {
        const [t0, v0] = curve[i - 1];
        return t1 > t0 ? v0 + ((v1 - v0) * (dt - t0)) / (t1 - t0) : v1;
      }
    }
    return curve[curve.length - 1][1];
  }

  function disposeSong() {
    if (!song) return;
    for (const obj of song.live.values()) dropLive(obj);
    for (const obj of song.liveLines.values()) stage.lane.remove(obj);
    song = null;
  }

  // A note or chord frame leaving the view takes the geometry made for it
  // (a trail, a frame): it used to be kept until the song changed, so an A–B
  // loop re-made it on every pass and the GPU memory grew loop after loop.
  function dropLive(obj) {
    stage.lane.remove(obj.group);
    for (const g of obj.owned) g.dispose();
  }

  function buildSong(data) {
    disposeSong();
    const count = data.strings === 4 ? 4 : 6;
    const notes = (data.notes || []).filter((n) => n.string >= 0 && n.string < count && Number.isFinite(n.t))
      .map((n) => ({ ...n, bendCurve: bendPoints(n) }))
      .sort((a, b) => a.t - b.t || a.string - b.string);
    // Chords: notes struck together (the score's own grouping), with the name it derived.
    const chords = [];
    for (let i = 0; i < notes.length;) {
      let j = i + 1;
      while (j < notes.length && notes[j].t - notes[i].t < CHORD_EPS) j += 1;
      if (j - i >= 2) {
        const chord = { t: notes[i].t, members: notes.slice(i, j), name: notes.slice(i, j).map((n) => n.chordName).find(Boolean) || "" };
        for (const n of chord.members) n.chord = chord;
        chords.push(chord);
      }
      i = j;
    }
    const lines = [
      ...(data.beats || []).map((t) => ({ t, bar: false })),
      ...(data.bars || []).map((b) => ({ t: b.t, bar: true, measure: b.measure })),
      ...(data.sections || []).map((s) => ({ t: s.t, section: s.name })),
    ].filter((l) => Number.isFinite(l.t)).sort((a, b) => a.t - b.t);
    const maxSustain = notes.reduce((m, n) => Math.max(m, n.sustain || 0), 0);
    const fhps = (data.fhps || []).filter((h) => Number.isFinite(h.t)).slice().sort((a, b) => a.t - b.t);
    const sectionTimes = (data.sections || []).map((x) => x.t).filter(Number.isFinite).sort((a, b) => a - b);
    const beatTimes = lines.filter((l) => !l.section).map((l) => l.t);
    const arpeggios = (data.arpeggios || [])
      .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.end) && Array.isArray(x.frets))
      .map((x) => ({ ...x, frets: x.frets.slice(0, count) })).sort((x, y) => x.t - y.t);
    song = { notes, chords, arpeggios, lines, fhps, sectionTimes, beatTimes, live: new Map(), liveLines: new Map(), back: Math.min(8, maxSustain) + 0.8 };
    setTuning(data.tuning || [0, 0, 0, 0, 0, 0], count);
    lastNow = null;
    wake();
  }

  // The note's face: the fret number (only with "Fret on the note"; Rocksmith lights the neck's
  // fret number instead), X for a fret-hand mute, the hammer-on / pull-off arrow beside the number
  // — on the face, so it reads while the note strikes the string however fast the passage — and
  // the accent's double frame around the note.
  function addFace(group, n, width, materials = null) {
    const r = resources();
    const own = (material) => {
      if (!materials) return material;
      const copy = material.clone(); // a held note fades its own copy
      copy.clippingPlanes = null;
      materials.push(copy);
      return copy;
    };
    const muted = n.techniques.includes("mute");
    if (n.fret > 0) {
      const decal = new THREE.Mesh(r.square, own(r.faceMat(muted ? "X" : String(n.fret))));
      decal.scale.set(0.34, 0.34, 1);
      decal.position.z = 0.125;
      decal.userData.number = !muted; // X always shows
      decal.visible = muted || options.numbers;
      decal.renderOrder = ORDER.face;
      group.add(decal);
    }
    const legato = LEGATO.find((tech) => n.techniques.includes(tech));
    if (legato) {
      const arrow = new THREE.Mesh(r.square, own(r.iconMat(legato)));
      arrow.scale.set(0.24, 0.24, 1);
      arrow.position.z = 0.126;
      arrow.userData.arrow = true;
      arrow.renderOrder = ORDER.face;
      group.add(arrow);
    }
    if (n.techniques.includes("accent")) {
      const frame = new THREE.Mesh(r.square, own(r.accentMat));
      frame.scale.set(n.fret > 0 ? 1.1 : width + 0.35, 0.6, 1);
      frame.position.z = 0.124;
      frame.renderOrder = ORDER.accent;
      group.add(frame);
    }
    layoutFace(group);
  }
  // The arrow sits beside a shown number, or in the middle of the face.
  function layoutFace(group) {
    const shown = group.children.some((o) => o.userData.number && o.visible) ||
      group.children.some((o) => o.userData.number === false); // an X
    for (const o of group.children) {
      if (o.userData.arrow) o.position.x = shown ? 0.2 : 0;
      else if (o.userData.number !== undefined) o.position.x = group.children.some((c) => c.userData.arrow) ? -0.09 : 0;
    }
  }

  // Symbols above the note (side by side) and a bend's chevrons above them.
  function addMarks(group, n) {
    const r = resources();
    const kinds = ABOVE.filter((tech) => n.techniques.includes(tech));
    kinds.forEach((kind, k) => {
      const icon = new THREE.Mesh(r.square, r.iconMat(kind));
      icon.scale.set(0.34, 0.34, 1);
      icon.position.set((k - (kinds.length - 1) / 2) * 0.38, 0.38, 0);
      icon.renderOrder = ORDER.mark;
      group.add(icon);
    });
    let y = kinds.length ? 0.74 : 0.38;
    if (n.bend > 0) {
      const icon = new THREE.Mesh(r.square, r.iconMat(`bend${n.bend <= 1 ? 1 : n.bend <= 2 ? 2 : 3}|#3ddcc4`));
      icon.scale.set(0.34, 0.34, 1);
      icon.position.set(0, y, 0);
      icon.renderOrder = ORDER.mark;
      group.add(icon);
      y += 0.36;
    }
    if (n.techniques.includes("letRing")) {
      const label = new THREE.Mesh(r.square, r.markMat("LR"));
      label.scale.set(0.8, 0.4, 1);
      label.position.set(0, y, 0);
      label.renderOrder = ORDER.mark;
      group.add(label);
    }
  }

  // How far along its slide a trail is at `u` (0…1 of its `length` on the highway): straight in the
  // middle, with a small curve at each end (the trail leaves its note, and meets the note it slides
  // to, running along the highway), so it flows into them instead of meeting them at a corner.
  // The curves take SLIDE_BLEND of the length each, at most SLIDE_BLEND_MAX highway units.
  function slideShare(u, length) {
    const b = Math.min(SLIDE_BLEND, SLIDE_BLEND_MAX / Math.max(length, 1e-6));
    const m = 1 / (1 - b); // the slope of the straight middle
    if (u < b) return (m * u * u) / (2 * b);
    if (u > 1 - b) return 1 - (m * (1 - u) * (1 - u)) / (2 * b);
    return m * (u - b / 2);
  }

  // A sustain trail lying on the string's plane, one unit long (scaled to the sustain): flat, wavy
  // with vibrato, a zigzag with tremolo picking; a slide runs it to the fret it ends on; a bend
  // lifts it along the bend's curve over its `span` seconds.
  function trailGeometry(n, length, dx, span = 0) {
    const tremolo = n.techniques.includes("tremolo");
    const vibrato = !tremolo && n.techniques.includes("vibrato");
    const bent = n.bendCurve && n.bendCurve.length > 0;
    const hw = tremolo || vibrato ? 0.08 : 0.12;
    let steps = tremolo ? Math.max(2, Math.round(length / 0.3)) : vibrato ? Math.max(2, Math.round(length / 0.06)) : 1;
    if (bent) steps = Math.max(steps, 32);
    if (dx) steps = Math.max(steps, 24); // a slide: room for its curved ends
    const positions = [], index = [];
    for (let k = 0; k <= steps; k += 1) {
      const u = k / steps;
      let side = 0;
      if (tremolo && k > 0) side = k % 2 ? 0.16 : -0.16;
      if (vibrato) side = 0.12 * Math.sin(u * length * 4);
      const x = dx * slideShare(u, length) + side;
      const y = bent ? BEND_Y * bendAt(n.bendCurve, u * span) : 0;
      positions.push(x - hw, y, -u, x + hw, y, -u);
      if (k) index.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  function makeNote(n) {
    const r = resources();
    const owned = [];  // geometry made for this note alone, disposed with it
    const group = new THREE.Group();
    // The note itself (outline, face, marks) turns as it comes; its drop line and trail do not.
    const head = new THREE.Group();
    group.add(head);
    group.userData.head = head;
    const s = n.string;
    const muted = n.techniques.includes("mute");
    const mats = muted ? r.mutedOutlineMats : r.outlineMats[s];
    let x = fretX(n.fret), width = 1;
    if (n.fret === 0) {
      // Open string: a bar across the hand's window, as Rocksmith draws it.
      const a = anchorAt(n.t) || { first: stage.anchorFirst, width: stage.anchorWidth };
      width = a.width;
      x = a.first - 1 + a.width / 2;
      const w = Math.round((a.width - 0.15) * 4) / 4;
      if (fx.gems) addGem(head, `${w}:0.26`, muted ? 6 : s); else addOutline(head, r.openOutline(w), mats);
      addPalmMute(head, n, a.width, r.crossMats[s]);
      if (fx.gems) addShadow(group, s, w + 0.3);
    } else {
      if (fx.gems) addGem(head, "0.82:0.4", muted ? 6 : s); else addOutline(head, r.noteOutline, mats);
      addPalmMute(head, n, 1, r.crossMats[s]);
      if (fx.gems) addShadow(group, s, 1.05);
      // Drop line to the highway, under the fret it is played on.
      const h = stringY(s) - 0.15;
      const stem = new THREE.Mesh(r.square, r.stemMats[s]);
      stem.scale.set(0.035, h, 1);
      stem.position.set(0, -0.15 - h / 2, -0.02);
      stem.renderOrder = ORDER.stem;
      group.add(stem);
    }
    addFace(head, n, width);
    addMarks(head, n);
    let trail = null;
    // A short note with vibrato, tremolo picking or a bend still gets a trail, to show it; a
    // bend's runs as long as its curve.
    const wavy = n.techniques.includes("vibrato") || n.techniques.includes("tremolo");
    const bent = n.bendCurve.length > 0;
    const span = Math.max(n.sustain || 0, wavy ? 0.4 : 0, bent ? n.bendCurve[n.bendCurve.length - 1][0] : 0);
    const trailLength = span * SPEED;
    if (trailLength > 0.05 * SPEED) {
      const dx = n.slideTo >= 0 && n.fret > 0 ? fretX(n.slideTo) - x : 0;
      const g = trailGeometry(n, trailLength, dx, span);
      owned.push(g);
      trail = new THREE.Mesh(g, bent ? r.bendTrailMat : r.trailMats[s]);
      trail.renderOrder = ORDER.trail;
      group.add(trail);
    }
    stage.lane.add(group);
    return batched({ group, head, trail, trailLength, x, width, note: n, owned });
  }

  // "Gráficos" → gems: the note as a solid bevelled gem in the string's colour (index 6 = a muted
  // note's grey), varnished, with the room's reflections; the face sits in front of it.
  function gemMats() {
    if (stage.gemMats) return stage.gemMats;
    const clip = resources().clip;
    stage.gemMats = [...STRING_COLORS, 0x8a90a0].map((color) => new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity: fx.bloom ? 0.55 : 0.3, roughness: 0.35, metalness: 0,
      clearcoat: 1, clearcoatRoughness: 0.05, envMap: stage.env, envMapIntensity: 0.22, clippingPlanes: clip,
    }));
    return stage.gemMats;
  }
  function addGem(group, size, index, material = null) {
    const gem = new THREE.Mesh(resources().gemGeo(size), material || gemMats()[index]);
    gem.position.z = 0.03; // its front stays behind the face (0.125)
    group.add(gem);
    return gem;
  }
  // A soft shadow on the highway under a coming note, larger and fainter the higher its string.
  function addShadow(group, s, width) {
    const shadow = new THREE.Mesh(resources().square, resources().shadowMat);
    const y = stringY(s), spread = 1 + y * 0.18;
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(width * spread * 1.2, 0.75 * spread, 1);
    shadow.position.set(0, 0.006 - y, 0);
    shadow.renderOrder = ORDER.shadow;
    group.add(shadow);
  }

  // The box around a chord's notes: its frame, and the centre the chord turns around.
  function chordBox(c) {
    const frets = c.members.map((n) => n.fret).filter((f) => f > 0);
    const ys = c.members.map((n) => stringY(n.string));
    let left = frets.length ? Math.min(...frets) - 1 - 0.08 : Infinity;
    let right = frets.length ? Math.max(...frets) + 0.08 : -Infinity;
    if (c.members.some((n) => n.fret === 0)) { // an open string spans the whole hand position
      const a = anchorAt(c.t) || { first: stage.anchorFirst, width: stage.anchorWidth };
      left = Math.min(left, a.first - 1 - 0.08); right = Math.max(right, a.first - 1 + a.width + 0.08);
    }
    const top = Math.max(...ys) + 0.3, bottom = Math.min(...ys) - 0.3;
    return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  }
  function makeChordFrame(c) {
    const r = resources();
    const { left, right, top, bottom, cx, cy } = c.box || (c.box = chordBox(c));
    const group = new THREE.Group();
    const frame = new THREE.Mesh(r.frameGeo(`${(right - left).toFixed(2)}:${(top - bottom).toFixed(2)}`), r.frameMat);
    frame.renderOrder = ORDER.ring;
    group.add(frame);
    if (c.name) {
      const label = new THREE.Mesh(r.square, r.markMat(c.name));
      label.scale.set(1.8, 0.9, 1);
      label.position.set(0, (top - bottom) / 2 + 0.36, 0);
      label.renderOrder = ORDER.mark;
      group.add(label);
    }
    group.position.set(cx, cy, 0);
    stage.lane.add(group);
    return batched({ group, trail: null, owned: [] });
  }

  // The notes in view are made of a few shared shapes in a few shared materials: each such pair is
  // drawn once for all of them (an InstancedMesh) instead of once per note. The pieces themselves
  // stay in the scene, on a layer no camera sees, for their place and for what looks them up.
  function batched(obj) {
    obj.pieces = [];
    obj.group.traverse((o) => {
      if (!o.isMesh || obj.owned.includes(o.geometry)) return;
      o.layers.set(HIDDEN);
      obj.pieces.push(o);
    });
    return obj;
  }
  function fillBatches() {
    const { batches, scene } = stage;
    for (const b of batches.values()) b.count = 0;
    const all = [...(song ? song.live.values() : []), ...(stage.warm && stage.warm.fresh ? stage.warm.notes : [])];
    for (const obj of all) if (obj.pieces) for (const piece of obj.pieces) {
      if (!piece.visible) continue;
      const key = piece.geometry.id * 1e6 + piece.material.id;
      let batch = batches.get(key);
      const capacity = batch ? batch.instanceMatrix.count : 0;
      if (!batch || batch.count === capacity) {
        const bigger = new THREE.InstancedMesh(piece.geometry, piece.material, Math.max(32, capacity * 2));
        bigger.frustumCulled = false;
        bigger.renderOrder = piece.renderOrder;
        bigger.count = 0;
        if (batch) {
          bigger.instanceMatrix.array.set(batch.instanceMatrix.array);
          bigger.count = capacity;
          scene.remove(batch);
          batch.dispose();
        }
        scene.add(bigger);
        batches.set(key, batch = bigger);
      }
      piece.matrixWorld.toArray(batch.instanceMatrix.array, batch.count * 16);
      batch.count += 1;
    }
    for (const b of batches.values()) {
      b.visible = b.count > 0;
      if (!b.visible) continue;
      b.instanceMatrix.clearUpdateRanges();
      b.instanceMatrix.addUpdateRange(0, b.count * 16);
      b.instanceMatrix.needsUpdate = true;
    }
  }

  // A chord played one string at a time: the outline of its shape, almost invisible, comes with
  // its first note and stays at the strings until its last, so the hand can form the chord while
  // the notes light up over it.
  function makeArpeggio(ap) {
    const r = resources();
    const group = new THREE.Group(), materials = [];
    const add = (map, x, y, w, h, z, opacity) => {
      const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false });
      material.userData.base = opacity;
      materials.push(material);
      const mesh = new THREE.Mesh(r.square, material);
      mesh.scale.set(w, h, 1);
      mesh.position.set(x, y, z);
      group.add(mesh);
    };
    const a = anchorAt(ap.t) || { first: stage.anchorFirst, width: stage.anchorWidth };
    const xs = [], ys = [];
    ap.frets.forEach((fret, s) => {
      if (fret < 0) return;
      const open = fret === 0, y = stringY(s), x = open ? a.first - 1 + a.width / 2 : fretX(fret);
      add(r.ghostTex(`${hex(STRING_COLORS[s])}|${fret}${open ? "|wide" : ""}`), x, y, open ? a.width - 0.15 : 0.86, open ? 0.2 : 0.42, 0.04, GHOST_OPACITY);
      xs.push(x); ys.push(y);
    });
    if (ap.name && xs.length) {
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      add(r.markMat(ap.name).map, cx, Math.max(...ys) + 0.55, 1.4, 0.7, 0.04, 0.5);
    }
    stage.lane.add(group);
    return { group, trail: null, owned: materials, materials };
  }

  // How much of each string shows now: whole when a note is about to be played on it (or still
  // sounds, or a chord played apart holds it), almost nothing otherwise.
  function showStrings(now, dt, jumped) {
    const active = new Set();
    const notes = song.notes;
    for (let i = lowerBound(notes, now - song.back, (n) => n.t); i < notes.length && notes[i].t <= now + STRING_AHEAD; i += 1) {
      if (notes[i].t + Math.max(HOLD_MIN, notes[i].sustain || 0) >= now) active.add(notes[i].string);
    }
    for (const ap of song.arpeggios) {
      if (ap.t > now + STRING_AHEAD) break;
      if (ap.end > now) ap.frets.forEach((f, s) => { if (f >= 0) active.add(s); });
    }
    stage.strings.forEach((st, s) => {
      const target = active.has(s) ? 1 : STRING_FAINT;
      st.shown = jumped ? target : st.shown + (target - st.shown) * Math.min(1, dt * 9);
      st.material.opacity = st.shown;
      st.material.depthWrite = st.shown > 0.6; // a faint string hides nothing behind it
    });
  }

  function makeLine(l) {
    const r = resources();
    if (l.section) {
      const label = new THREE.Mesh(r.square, r.labelMat(`#3ddcc4|${l.section}`));
      label.scale.set(3.2, 0.8, 1);
      label.rotation.x = -Math.PI / 2;
      label.position.set(-2.2, 0.02, 0);
      stage.lane.add(label);
      return label;
    }
    const group = new THREE.Group();
    const line = new THREE.Mesh(r.square, l.bar ? r.barMat : r.beatMat);
    // Lying on the floor, a line is seen almost edge-on: thin ones vanish below a pixel.
    line.scale.set(FRETS, l.bar ? 0.3 : 0.13, 1);
    line.rotation.x = -Math.PI / 2;
    line.position.set(FRETS / 2, 0.01, 0);
    group.add(line);
    if (l.bar) {
      const number = new THREE.Mesh(r.square, r.labelMat(`#8d97ad|${l.measure}`));
      number.scale.set(1.6, 0.4, 1);
      number.rotation.x = -Math.PI / 2;
      number.position.set(-0.9, 0.02, 0);
      group.add(number);
    }
    stage.lane.add(group);
    return group;
  }

  // --- Hits: a little glow, and the note stays on the string ------------------------------------------
  function heldNote(obj) {
    const r = resources();
    const n = obj.note;
    const group = new THREE.Group();
    const color = n.techniques.includes("mute") ? 0x8a90a0 : STRING_COLORS[n.string];
    // Lit on the string: the same outline, brighter, with its own materials so it can fade.
    const mats = outlineMats(color, null, true);
    let materials = [mats.ring, mats.halo, mats.fill];
    const w = Math.round((obj.width - 0.15) * 4) / 4;
    if (fx.gems) {
      // Its own copy of the gem's material, lit, so it can glow and fade alone.
      const lit = gemMats()[n.techniques.includes("mute") ? 6 : n.string].clone();
      lit.clippingPlanes = null;
      lit.transparent = true;
      lit.emissiveIntensity = fx.bloom ? 1.1 : 0.7;
      addGem(group, n.fret === 0 ? `${w}:0.26` : "0.82:0.4", 0, lit);
      for (const m of materials) m.dispose();
      materials = [lit];
    } else {
      addOutline(group, n.fret === 0 ? r.openOutline(w) : r.noteOutline, mats);
    }
    const crossMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false });
    addPalmMute(group, n, obj.width, crossMat);
    materials.push(crossMat);
    addFace(group, n, obj.width, materials);
    group.position.set(obj.x, stringY(n.string), 0.02);
    stage.scene.add(group);
    let bend = null;
    if (n.bendCurve.length) {
      // A bend: a teal line from the string to the note as it rises, and the frame it rises into.
      const peak = Math.max(...n.bendCurve.map((p) => p[1]));
      const pushMat = new THREE.MeshBasicMaterial({ map: r.lineGlowTex, color: TEAL, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const push = new THREE.Mesh(r.square, pushMat);
      push.rotation.z = Math.PI / 2; // the glow runs across the texture's height: along the line
      const targetMat = new THREE.MeshBasicMaterial({ map: r.bendTargetTex, transparent: true, opacity: 0.9, depthWrite: false });
      const target = new THREE.Mesh(r.square, targetMat);
      target.scale.set(Math.max(0.95, obj.width + 0.2), 0.5, 1);
      target.position.set(obj.x, stringY(n.string) + BEND_Y * peak, 0.01);
      stage.scene.add(push, target);
      materials.push(pushMat, targetMat);
      bend = { push, pushMat, target, curve: n.bendCurve, t0: n.t, dy: 0 };
    }
    return { group, materials, bend };
  }

  // The frame around the hand window lights up as a note (or chord) strikes: the window of that
  // moment — the chart's FHP there, else the frets being played — over every string.
  function flashWindow(t) {
    const w = stage.window;
    const a = anchorAt(t) || { first: stage.anchorFirst, width: stage.anchorWidth };
    w.first = a.first;
    w.width = a.width;
    w.glow = 1;
    placeWindow();
  }
  function placeWindow() {
    const w = stage.window;
    const top = stringY(0) + 0.3, bottom = stringY(stage.stringCount - 1) - 0.3;
    const left = w.first - 1, right = w.first - 1 + w.width;
    const cx = (left + right) / 2, cy = (top + bottom) / 2, wd = right - left, ht = top - bottom;
    const CORE = 0.05, HALO = 0.42;
    w.fill.position.set(cx, cy, -0.01);
    w.fill.scale.set(wd, ht, 1);
    w.sides.forEach((side, i) => {
      if (side.vertical) {
        const x = i === 2 ? left : right;
        side.core.position.set(x, cy, 0);
        side.core.scale.set(CORE, ht + CORE, 1);
        side.halo.position.set(x, cy, -0.005);
        side.halo.scale.set(ht + HALO, HALO, 1); // rotated a quarter turn: x is its height
      } else {
        const y = i === 0 ? top : bottom;
        side.core.position.set(cx, y, 0);
        side.core.scale.set(wd + CORE, CORE, 1);
        side.halo.position.set(cx, y, -0.005);
        side.halo.scale.set(wd + HALO, HALO, 1);
      }
    });
  }

  function hit(obj) {
    const n = obj.note, s = n.string, color = STRING_COLORS[s];
    const st = stage.strings[s];
    st.glow = 1;
    st.amp = n.chord ? 0.075 : 0.095; // "Gráficos" → vibrate: from the fret played to the end
    st.from = Math.max(0, n.fret);
    if (n.chord) stage.kick = 1;
    flashBeam(obj.x, color);
    flashWindow(n.t);
    stage.effects.push(makeEffect(obj));
  }
  // What a hit shows: the flash, its white core, the sparks and the note held on the string.
  function makeEffect(obj) {
    const r = resources();
    const n = obj.note, s = n.string, color = STRING_COLORS[s];
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: r.glowTex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: r.glowTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.position.set(obj.x, stringY(s), 0.08);
    core.position.copy(flash.position);
    stage.scene.add(flash, core);
    const count = 14, positions = new Float32Array(count * 3), velocities = [];
    for (let i = 0; i < count; i += 1) {
      positions.set([obj.x + (Math.random() - 0.5) * 0.5 * obj.width, stringY(s), 0.05], i * 3);
      velocities.push([(Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 2.4, 0.6 + Math.random() * 1.2]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.09, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    stage.scene.add(sparks);
    return {
      flash, core, sparks, velocities, age: 0, width: obj.width, hold: n.sustain || 0, string: s,
      held: heldNote(obj), keep: Math.max(HOLD_MIN, n.sustain || 0),
    };
  }

  // The graphics card compiles a program the first time a kind of material is drawn, and three.js
  // throws it away with the last material that used it: a note struck after a rest stopped the
  // picture for that. One of each kind is drawn once, too small to see, when the stage opens or
  // its looks change, and then kept.
  function warmUp() {
    const old = stage.warm;
    const note = { t: 0, sustain: 1, string: 1, fret: 5, bend: 1, bendCurve: [[0, 0], [1, 1]], slideTo: -1, techniques: ["palmMute", "accent", LEGATO[0], ABOVE[0]] };
    const notes = [note, { ...note, bendCurve: [], bend: 0, techniques: ["letRing"] }].map(makeNote);
    const effect = makeEffect(notes[0]);
    const shown = [...notes.map((o) => o.group), effect.flash, effect.core, effect.sparks, effect.held.group, effect.held.bend.push, effect.held.bend.target];
    for (const o of shown) {
      o.scale.setScalar(1e-4);
      o.position.set(stage.cameraX, 1, 0);
      o.traverse((x) => { x.frustumCulled = false; });
    }
    for (const st of stage.strings) st.glowMesh.visible = true;
    stage.window.group.visible = true;
    stage.warm = { notes, effect, fresh: true };
    if (old) removeEffect(old.effect);
  }
  function warmedUp() {
    stage.warm.fresh = false;
    for (const o of stage.warm.notes) stage.lane.remove(o.group);
    const e = stage.warm.effect;
    stage.scene.remove(e.flash, e.core, e.sparks, e.held.group, e.held.bend.push, e.held.bend.target);
  }

  // A verdict of "Tocar" on the strings: for each note judged a ring around it, in the colour of
  // the verdict, growing and fading, and its label rising from it. Notes are where the highway
  // strikes them (an open string: across the hand's window at that moment).
  function judge(v) {
    if (!song || lastNow === null || !Number.isFinite(v.t) || Math.abs(lastNow - v.t) > JUDGE_LATE) return;
    const r = resources();
    for (const m of v.marks || []) {
      if (!(m.string >= 0 && m.string < stage.stringCount) || !JUDGE_COLORS[m.kind]) continue;
      let x = fretX(m.fret), width = 1;
      if (!(m.fret > 0)) {
        const a = anchorAt(v.t) || { first: stage.anchorFirst, width: stage.anchorWidth };
        width = a.width; x = a.first - 1 + a.width / 2;
      }
      const group = new THREE.Group();
      const mats = [];
      const ringMat = new THREE.MeshBasicMaterial({ map: r.judgeTex(m.kind), transparent: true, depthWrite: false });
      mats.push(ringMat);
      const ringMesh = new THREE.Mesh(r.square, ringMat);
      ringMesh.scale.set(width + 0.3, 0.62, 1);
      group.add(ringMesh);
      let label = null;
      if (m.label) {
        // Its own texture (the ms differ note to note: a shared cache would grow without end).
        const labelMat = new THREE.MeshBasicMaterial({ map: textTexture(String(m.label), JUDGE_COLORS[m.kind], { width: 512, size: 80 }), transparent: true, depthWrite: false });
        mats.push(labelMat);
        label = new THREE.Mesh(r.square, labelMat);
        label.scale.set(2.2, 0.55, 1);
        label.position.set(0, 0.5, 0.06);
        group.add(label);
      }
      group.position.set(x, stringY(m.string), 0.14);
      stage.scene.add(group);
      stage.judgements.push({ group, ring: ringMesh, label, mats, age: 0, kind: m.kind, string: m.string, width });
    }
  }
  function removeJudgement(j) {
    stage.scene.remove(j.group);
    if (j.label) j.mats[1].map.dispose();
    for (const m of j.mats) m.dispose();
  }
  function updateJudgements(dt) {
    const list = stage.judgements;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const j = list[i];
      j.age += dt;
      const k = Math.min(1, j.age / JUDGE_LIFE);
      const grow = j.kind === "miss" ? 1 : 1 + 0.35 * Math.min(1, j.age / 0.25);
      j.ring.scale.set((j.width + 0.3) * grow, 0.62 * grow, 1);
      j.mats[0].opacity = j.age < 0.35 ? 1 : Math.max(0, 1 - (j.age - 0.35) / (JUDGE_LIFE - 0.35));
      if (j.label) {
        j.label.position.y = 0.5 + 0.6 * Math.sqrt(k);
        j.mats[1].opacity = j.age < 0.5 ? 1 : Math.max(0, 1 - (j.age - 0.5) / (JUDGE_LIFE - 0.5));
      }
      if (j.age >= JUDGE_LIFE) { removeJudgement(j); list.splice(i, 1); }
    }
  }

  function clearEffects() {
    for (const e of stage.effects) removeEffect(e);
    stage.effects = [];
    for (const j of stage.judgements) removeJudgement(j);
    stage.judgements = [];
    for (const st of stage.strings) { st.amp = 0; st.bend = 0; st.bendTarget = 0; }
    stage.kick = 0;
    stage.window.glow = 0;
    stage.window.group.visible = false;
  }
  function removeEffect(e) {
    stage.scene.remove(e.flash, e.core, e.sparks, e.held.group);
    if (e.held.bend) stage.scene.remove(e.held.bend.push, e.held.bend.target);
    e.flash.material.dispose(); e.core.material.dispose(); e.sparks.material.dispose(); e.sparks.geometry.dispose();
    for (const m of e.held.materials) m.dispose();
  }

  function updateEffects(dt, now) {
    const effects = stage.effects;
    for (const st of stage.strings) st.bendTarget = 0;
    for (let i = effects.length - 1; i >= 0; i -= 1) {
      const e = effects[i];
      e.age += dt;
      const k = Math.min(e.age / 0.45, 1);
      const holding = e.age < e.hold;
      const pulse = holding ? 0.75 + 0.25 * Math.sin(e.age * 30) : 1 - k;
      e.flash.scale.set((0.9 + 1.6 * k) * e.width, 0.9 + 1.2 * k, 1);
      e.flash.material.opacity = holding ? 0.55 * pulse : 0.9 * (1 - k);
      e.core.scale.set(0.45 * e.width + 0.2, 0.45, 1);
      e.core.material.opacity = holding ? 0.8 * pulse : 1 - k;
      if (holding) {
        stage.strings[e.string].glow = Math.max(stage.strings[e.string].glow, 0.55 + 0.2 * pulse);
        stage.window.glow = Math.max(stage.window.glow, 0.45 + 0.15 * pulse);
        stage.strings[e.string].amp = Math.max(stage.strings[e.string].amp, 0.04); // it still rings
      }
      const pos = e.sparks.geometry.attributes.position;
      for (let j = 0; j < e.velocities.length; j += 1) {
        const v = e.velocities[j];
        v[1] -= 6 * dt;
        pos.array[j * 3] += v[0] * dt; pos.array[j * 3 + 1] += v[1] * dt; pos.array[j * 3 + 2] += v[2] * dt;
      }
      pos.needsUpdate = true;
      e.sparks.material.opacity = Math.max(0, 1 - e.age / 0.6);
      const pop = 1 + 0.18 * Math.max(0, 1 - e.age / 0.12);
      e.held.group.scale.set(pop, pop, pop);
      const fade = e.age <= e.keep ? 1 : Math.max(0, 1 - (e.age - e.keep) / FADE);
      for (const m of e.held.materials) {
        if (m.userData.base === undefined) m.userData.base = m.opacity;
        m.opacity = m.userData.base * fade * (holding ? 0.8 + 0.2 * pulse : 1);
      }
      const b = e.held.bend;
      if (b) {
        // The note rises on the string as it is bent, in the song's own clock (a pause holds it).
        const dy = BEND_Y * bendAt(b.curve, Math.max(0, now - b.t0));
        b.dy = dy;
        const st = stage.strings[e.string];
        if (fade > 0 && dy > st.bendTarget) { st.bendTarget = dy; st.bendX = e.held.group.position.x; }
        const y = stringY(e.string);
        e.held.group.position.y = y + dy;
        e.flash.position.y = y + dy;
        e.core.position.y = y + dy;
        b.push.visible = dy > 0.01;
        b.push.scale.set(Math.max(dy, 0.01), 0.28, 1);
        b.push.position.set(e.held.group.position.x, y + dy / 2, 0.015);
        b.pushMat.opacity = 0.95 * fade;
        b.target.material.opacity = 0.9 * fade;
      }
      if (!holding && e.age >= Math.max(0.6, e.keep + FADE)) {
        removeEffect(e);
        effects.splice(i, 1);
      }
    }
    for (const st of stage.strings) {
      st.glow = Math.max(0, st.glow - dt * 2.2);
      st.material.emissiveIntensity = (fx.materials ? 0.18 : 0.35) + (fx.bloom ? 1.4 : 2.2) * st.glow;
      st.glowMat.opacity = 0.85 * st.glow;
      st.glowMesh.visible = st.glow > 0;
      st.amp *= Math.exp(-dt * 2.6);
      st.phase += dt * Math.PI * 2 * 17;
      st.bend += (st.bendTarget - st.bend) * Math.min(1, dt * 20);
      if (fx.vibrate) shapeString(st); else flattenString(st);
    }
    const w = stage.window;
    w.glow = Math.max(0, w.glow - dt * 1.8);
    w.group.visible = w.glow > 0.01;
    w.core.opacity = 0.95 * w.glow;
    w.halo.opacity = 0.9 * w.glow;
    w.fill.material.opacity = 0.14 * w.glow;
  }

  // "Gráficos" → vibrate. A struck string vibrates between the fret it is played at and the end
  // (its fundamental and a little of the second harmonic, flickering faster than the eye follows),
  // dying away unless the note is still held; a bend pulls it at the finger in a straight line
  // from the nut and from the end, as a real string bends.
  function shapeString(st) {
    if (st.amp < 0.002 && st.bend < 0.002) { flattenString(st); return; }
    const pos = st.geometry.attributes.position.array, base = st.base, cx = st.mesh.position.x;
    const a = st.from, span = Math.max(0.5, BRIDGE_X - a), bx = Math.min(BRIDGE_X - 0.5, Math.max(0.5, st.bendX));
    for (let i = 0; i < pos.length; i += 3) {
      const x = cx + base[i];
      let dy = 0, dz = 0;
      if (x > a && st.amp >= 0.002) {
        const u = (x - a) / span, hump = Math.sin(Math.PI * u);
        dy = st.amp * (hump * Math.sin(st.phase) + 0.35 * Math.sin(2 * Math.PI * u) * Math.sin(2.03 * st.phase));
        dz = st.amp * 0.5 * hump * Math.cos(st.phase * 1.07);
      }
      if (st.bend >= 0.002 && x > 0) dy += st.bend * (x < bx ? x / bx : Math.max(0, (BRIDGE_X - x) / (BRIDGE_X - bx)));
      pos[i + 1] = base[i + 1] + dy;
      pos[i + 2] = base[i + 2] + dz;
    }
    st.geometry.attributes.position.needsUpdate = true;
    st.flat = false;
  }
  function flattenString(st) {
    if (st.flat) return;
    st.geometry.attributes.position.array.set(st.base);
    st.geometry.attributes.position.needsUpdate = true;
    st.flat = true;
  }

  // "Gráficos" → stage: a backdrop, a truss of lights whose beams sway and change colour with each
  // section of the song and flash in a string's colour when a note strikes under them, side
  // lights along the highway that pulse with the beat, and haze in the air. Made the first time
  // it is switched on.
  function buildScenery() {
    const r = resources();
    const group = new THREE.Group();
    const backdropMat = new THREE.MeshBasicMaterial({ map: r.backdropTex, color: 0x221133, fog: false });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(420, 60), backdropMat);
    backdrop.position.set(FRETS / 2, 12, -FAR - 8);
    group.add(backdrop);
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.8, roughness: 0.4 });
    for (const dy of [0, 0.7]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(70, 0.12, 0.12), trussMat);
      bar.position.set(FRETS / 2, 15 + dy, -24);
      group.add(bar);
    }
    const coneGeo = new THREE.CylinderGeometry(0.15, 4.2, 26, 32, 1, true).translate(0, -13, 0);
    const lampGeo = new THREE.SphereGeometry(0.32, 16, 12);
    const beams = [];
    for (let i = 0; i < 9; i += 1) {
      const pivot = new THREE.Group();
      pivot.position.set(-8 + i * 5, 15, -24);
      const mat = new THREE.MeshBasicMaterial({ map: r.beamTex, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
      pivot.add(new THREE.Mesh(coneGeo, mat), new THREE.Mesh(lampGeo, lampMat));
      group.add(pivot);
      beams.push({ pivot, mat, lampMat, flash: 0, flashColor: new THREE.Color(), i });
    }
    const sideMats = [-0.25, FRETS + 0.25].map((x) => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, FAR).rotateX(-Math.PI / 2), mat);
      strip.position.set(x, 0.015, -FAR / 2);
      group.add(strip);
      return mat;
    });
    const count = 500, positions = new Float32Array(count * 3);
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < count; i += 1) positions.set([-12 + rnd() * 48, rnd() * 15, -32 + rnd() * 30], i * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({ size: 0.07, map: r.glowTex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    group.add(new THREE.Points(dustGeo, dustMat));
    toBack(group);
    group.traverse((o) => { if (o.isLight) o.layers.enable(0); });
    stage.scene.add(group);
    stage.scenery = {
      group, backdropMat, beams, sideMats, dustMat,
      colors: [new THREE.Color(STAGE_COLORS[0][0]), new THREE.Color(STAGE_COLORS[0][1])],
      target: [new THREE.Color(), new THREE.Color()], bg: new THREE.Color(BG), mix: new THREE.Color(),
    };
  }
  function flashBeam(x, color) {
    const sc = stage.scenery;
    if (!sc || !fx.stage) return;
    const beam = sc.beams.reduce((best, b) => (Math.abs(b.pivot.position.x - x) < Math.abs(best.pivot.position.x - x) ? b : best));
    beam.flash = 1;
    beam.flashColor.setHex(color);
  }
  function updateScenery(dt, now) {
    const sc = stage.scenery;
    if (!sc || !fx.stage) return;
    let section = 0, beat = 0;
    if (song) {
      section = Math.max(0, lowerBound(song.sectionTimes, now + 0.001, (t) => t) - 1);
      const i = lowerBound(song.beatTimes, now + 0.001, (t) => t) - 1;
      if (i >= 0) beat = Math.exp(-(now - song.beatTimes[i]) * 7);
    }
    const pair = STAGE_COLORS[section % STAGE_COLORS.length];
    const ease = Math.min(1, dt * 2.5);
    sc.target[0].setHex(pair[0]); sc.target[1].setHex(pair[1]);
    sc.colors[0].lerp(sc.target[0], ease); sc.colors[1].lerp(sc.target[1], ease);
    const sway = reduceMotion() ? 0 : 1;
    for (const b of sc.beams) {
      b.flash = Math.max(0, b.flash - dt * 2.4);
      sc.mix.copy(sc.colors[b.i % 2]).lerp(b.flashColor, b.flash);
      b.mat.color.copy(sc.mix);
      b.mat.opacity = 0.08 + 0.04 * beat + 0.22 * b.flash;
      b.lampMat.color.copy(sc.mix).multiplyScalar(fx.bloom ? 2 : 1.2);
      b.pivot.rotation.z = sway * Math.sin(stage.clock * 0.55 + b.i * 0.9) * 0.32;
      b.pivot.rotation.x = 0.55 + sway * Math.sin(stage.clock * 0.4 + b.i) * 0.12;
    }
    sc.backdropMat.color.copy(sc.colors[0]).multiplyScalar(0.35);
    sc.sideMats[0].color.copy(sc.colors[0]);
    sc.sideMats[1].color.copy(sc.colors[1]);
    for (const m of sc.sideMats) m.opacity = 0.25 + 0.25 * beat;
    sc.dustMat.color.copy(sc.colors[1]).lerp(new THREE.Color(0xffffff), 0.6);
    stage.scene.fog.color.copy(sc.bg).lerp(sc.colors[0], 0.08);
    stage.scene.background.copy(sc.bg).lerp(sc.colors[0], 0.04);
  }

  // The reflections of a room, made once (three.js's RoomEnvironment): what the metal, the
  // varnish and the gems reflect.
  function ensureEnv() {
    if (stage.env || !addons) return stage.env;
    const pmrem = new THREE.PMREMGenerator(stage.renderer);
    stage.env = pmrem.fromScene(new addons.RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    if (stage.gemMats) for (const m of stage.gemMats) { m.envMap = stage.env; m.needsUpdate = true; }
    return stage.env;
  }
  // "Gráficos" → bloom: the scene drawn into a buffer that keeps light above white, the glow
  // spread from what is brighter than BLOOM.threshold, then tone-mapped as the plain render is.
  function ensureComposer() {
    if (stage.composer || !addons) return stage.composer;
    const host = stage.host, w = host.clientWidth || 800, h = host.clientHeight || 450;
    const composer = new addons.EffectComposer(stage.renderer);
    composer.addPass(new addons.RenderPass(stage.scene, stage.backCamera));
    const front = new addons.RenderPass(stage.scene, stage.camera);
    front.clear = false;
    front.clearDepth = true;
    composer.addPass(front);
    stage.bloom = new addons.UnrealBloomPass(new THREE.Vector2(w, h), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    // At half the size: a glow is a blur, and what it costs is its pixels.
    const bloomSize = stage.bloom.setSize;
    stage.bloom.setSize = (width, height) => bloomSize.call(stage.bloom, width / 2, height / 2);
    composer.addPass(stage.bloom);
    composer.addPass(new addons.OutputPass());
    composer.setSize(w, h);
    stage.composer = composer;
    return composer;
  }
  // Puts the chosen looks on the stage (and on the notes, which are made again for gems).
  function applyFx() {
    if (!stage) return;
    wake();
    stage.toWarm = true;
    const r = resources();
    if (fx.materials || fx.gems) ensureEnv();
    stage.scene.environment = fx.materials ? stage.env : null;
    stage.scene.environmentIntensity = ENV_INTENSITY;
    for (const sw of stage.swaps) {
      sw.mesh.material = sw.mats[fx.materials ? 1 : 0];
      if (sw.geos) sw.mesh.geometry = sw.geos[fx.materials ? 1 : 0];
    }
    for (const st of stage.strings) {
      st.material = fx.materials ? st.real : st.today;
      st.mesh.material = st.material;
      if (!fx.vibrate) { st.amp = 0; st.bend = 0; flattenString(st); }
    }
    // With the glow on, the outlines are a little brighter than white can be, so they glow too.
    r.outlineMats.forEach((m, s) => m.ring.color.setHex(STRING_COLORS[s]).multiplyScalar(fx.bloom ? 1.25 : 1));
    for (const m of r.trailMats) m.emissiveIntensity = fx.bloom ? 1.1 : 0.6;
    if (stage.gemMats) for (const m of stage.gemMats) m.emissiveIntensity = fx.bloom ? 0.55 : 0.3;
    if (fx.bloom) ensureComposer();
    if (fx.stage && !stage.scenery) buildScenery();
    if (stage.scenery) stage.scenery.group.visible = fx.stage;
    if (!fx.stage) { stage.scene.background.setHex(BG); stage.scene.fog.color.setHex(BG); }
    if (!fx.camera) { stage.camVel = 0; stage.kick = 0; }
    if (stage.gems !== fx.gems && song) {
      // The notes in view were made in the other look: drop them, the next frame makes them again.
      for (const obj of song.live.values()) dropLive(obj);
      song.live.clear();
      clearEffects();
    }
    stage.gems = fx.gems;
  }

  // A fret number of the neck lights up (amber, with a halo) as a note on that fret comes —
  // faint FRET_RAMP seconds before, fully when it strikes — stays lit while the note sounds, then
  // fades. It never moves or changes size.
  let fretShades = null; // [white, amber], made once three.js is loaded
  function lightFrets(now) {
    if (!fretShades) fretShades = [new THREE.Color(0xffffff), new THREE.Color(AMBER)];
    const light = new Array(FRETS + 1).fill(0);
    if (song) {
      const notes = song.notes;
      for (let i = lowerBound(notes, now - song.back, (n) => n.t); i < notes.length && notes[i].t <= now + FRET_RAMP; i += 1) {
        const n = notes[i];
        if (n.fret < 1 || n.fret > FRETS || n.techniques.includes("mute")) continue;
        let level;
        if (n.t > now) level = (1 - (n.t - now) / FRET_RAMP) ** 2;
        else {
          const end = n.t + Math.max(n.sustain || 0, HOLD_MIN);
          level = now <= end ? 1 : 1 - (now - end) / FADE;
        }
        if (level > light[n.fret]) light[n.fret] = level;
      }
    }
    for (let f = 1; f <= FRETS; f += 1) {
      const l = stage.fretLabels[f];
      const level = Math.max(0, Math.min(1, light[f]));
      if (Math.abs(level - l.lit) < 0.005) continue;
      l.lit = level;
      l.sprite.material.opacity = 0.55 + 0.45 * level;
      l.sprite.material.color.lerpColors(fretShades[0], fretShades[1], level);
      l.halo.material.opacity = level;
      l.halo.visible = level > 0;
    }
  }

  // Turn a single note's head by `angle`, around its own centre.
  function rollNote(obj, angle) {
    const head = obj.head;
    if (!head) return;
    head.rotation.z = angle;
  }

  // Still — paused, and everything at rest — nothing is drawn: the last picture stays.
  let awakeUntil = 0;
  function wake() { awakeUntil = performance.now() + SETTLE_MS; }

  // --- Frame --------------------------------------------------------------------------------------
  // The cap on frames per second (Definições → Geral, window.RF_MAX_FPS: 0 = the display's own
  // rate). A frame the cap does not want is skipped by its rAF timestamp, never by a timer.
  const frameGate = { next: 0 };
  function frameDue(ms) {
    const cap = window.RF_MAX_FPS || 0;
    if (!cap) { frameGate.next = 0; return true; }
    const period = 1000 / cap;
    if (ms + 1.5 < frameGate.next) return false;
    frameGate.next = (frameGate.next && ms - frameGate.next < period ? frameGate.next : ms) + period;
    return true;
  }
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (!stage.host.getClientRects().length) return; // its page or panel is not shown: nothing to draw
    if (!frameDue(ms)) return;
    let now = 0, playing = false;
    try { ({ t: now, playing } = getNow()); } catch { /* keep the last frame's time */ }
    if (!Number.isFinite(now)) now = 0;
    if (playing || now !== lastNow || stage.effects.length || stage.judgements.length) wake();
    else if (ms > awakeUntil) {
      // The stage's lights and the live camera go on, at 30 a second.
      if (!(fx.camera || fx.stage) || reduceMotion() || ms - lastFrame < 32) return;
    }
    const dt = lastFrame ? Math.min((ms - lastFrame) / 1000, 0.1) : 0;
    lastFrame = ms;

    if (song) {
      // A jump (seek, a new sync preview) must not fire a burst of old hits.
      const jumped = lastNow === null || now < lastNow - 0.05 || now > lastNow + 0.5;
      if (jumped) clearEffects();
      const from = now - song.back, to = now + AHEAD + 0.4;
      // Notes and chord frames in view: create what just came into view, drop what left it.
      const tick = song.tick = (song.tick || 0) + 1; // what is wanted this frame carries it
      const notes = song.notes;
      for (let i = lowerBound(notes, from, (n) => n.t); i < notes.length && notes[i].t <= to; i += 1) {
        const n = notes[i];
        if (n.t + (n.sustain || 0) < now - 0.1) continue;
        const key = `n${i}`;
        let obj = song.live.get(key);
        if (!obj) { obj = makeNote(n); song.live.set(key, obj); }
        obj.tick = tick;
        obj.group.position.set(obj.x, stringY(n.string), -(n.t - now) * SPEED);
        rollNote(obj, comesLevel(n) ? 0 : noteRoll(n.t - now));
        if (obj.trail) obj.trail.scale.z = obj.trailLength;
        const since = wasPlaying ? lastNow < n.t : lastNow <= n.t; // paused right on it: it strikes now
        if (!jumped && playing && since && n.t <= now && now - n.t < 0.25) hit(obj);
      }
      const chords = song.chords;
      for (let i = lowerBound(chords, now - 0.3, (c) => c.t); i < chords.length && chords[i].t <= to; i += 1) {
        const key = `c${i}`;
        let obj = song.live.get(key);
        if (!obj) { obj = makeChordFrame(chords[i]); song.live.set(key, obj); }
        obj.tick = tick;
        obj.group.position.z = -(chords[i].t - now) * SPEED;
      }
      for (let i = 0; i < song.arpeggios.length && song.arpeggios[i].t <= to; i += 1) {
        const ap = song.arpeggios[i];
        if (ap.end + FADE < now) continue;
        const key = `a${i}`;
        let obj = song.live.get(key);
        if (!obj) { obj = makeArpeggio(ap); song.live.set(key, obj); }
        obj.tick = tick;
        obj.group.position.z = -Math.max(0, ap.t - now) * SPEED;
        const left = Math.min(1, Math.max(0, (ap.end + FADE - now) / FADE));
        for (const m of obj.materials) m.opacity = m.userData.base * left;
      }
      showStrings(now, dt, jumped);
      for (const [key, obj] of song.live) {
        if (obj.tick !== tick) { dropLive(obj); song.live.delete(key); }
      }
      const lines = song.lines;
      for (let i = lowerBound(lines, now - 0.2, (l) => l.t); i < lines.length && lines[i].t <= to; i += 1) {
        let obj = song.liveLines.get(i);
        if (!obj) { obj = makeLine(lines[i]); song.liveLines.set(i, obj); }
        obj.userData.tick = tick;
        obj.position.z = -(lines[i].t - now) * SPEED;
      }
      for (const [i, obj] of song.liveLines) {
        if (obj.userData.tick !== tick) { stage.lane.remove(obj); song.liveLines.delete(i); }
      }
      // The hand window, a little ahead of the notes, and the camera following it.
      const a = anchorAt(now + 0.15);
      if (a) { stage.anchorFirst = a.first; stage.anchorWidth = a.width; }
      const targetX = stage.anchorFirst - 1 + stage.anchorWidth / 2;
      const ease = jumped ? 1 : Math.min(1, dt * 6);
      stage.anchor.scale.x += (stage.anchorWidth - stage.anchor.scale.x) * ease;
      stage.anchor.position.x += (targetX - stage.anchor.position.x) * ease;
      stage.edges[0].position.x = stage.anchor.position.x - stage.anchor.scale.x / 2;
      stage.edges[1].position.x = stage.anchor.position.x + stage.anchor.scale.x / 2;
      if (fx.camera && !jumped && dt > 0) {
        // "Gráficos" → camera: a critically damped spring — no lurch when the hand jumps, no overshoot.
        const omega = 2 / 0.55, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
        const change = stage.cameraX - (targetX - 0.4), temp = (stage.camVel + omega * change) * dt;
        stage.camVel = (stage.camVel - omega * temp) * decay;
        stage.cameraX = targetX - 0.4 + (change + temp) * decay;
      } else {
        stage.cameraX += (targetX - 0.4 - stage.cameraX) * (jumped ? 1 : Math.min(1, dt * 2.5));
        stage.camVel = 0;
      }
      lastNow = now;
      wasPlaying = playing;
    }
    stage.clock += dt;
    let yawDeg = options.yaw, pitchDeg = options.pitch, dist = options.dist, lookY = PIVOT_Y;
    stage.kick = Math.max(0, stage.kick - dt * 2.5);
    if (fx.camera && !reduceMotion()) {
      // A slow sway, and a lean in on a chord.
      const c = stage.clock;
      yawDeg += Math.sin(c * 0.23) * 1.4;
      pitchDeg = Math.max(0, pitchDeg + Math.sin(c * 0.31) * 0.7);
      dist += Math.sin(c * 0.17) * 0.35 - stage.kick * stage.kick * 0.55;
      lookY += Math.sin(c * 0.27) * 0.08;
    }
    // Short of 90: straight down, "up" would be undefined and the view would spin.
    const yaw = (yawDeg * Math.PI) / 180, pitch = (Math.min(pitchDeg, 89.9) * Math.PI) / 180;
    const px = stage.cameraX + 0.2, flat = dist * Math.cos(pitch);
    stage.camera.position.set(px + flat * Math.sin(yaw), lookY + dist * Math.sin(pitch), PIVOT_Z + flat * Math.cos(yaw));
    stage.camera.lookAt(px, lookY, PIVOT_Z);
    updateEffects(dt, now);
    updateJudgements(dt);
    updateScenery(dt, now);
    lightFrets(now);
    drawStage(dt);
  }

  // The BACK layer first, then the rest over it with the depth cleared. A Color background
  // would clear the colour on every render call, so it is the clear colour for the first pass
  // and set aside while the passes run.
  function drawStage(dt) {
    const { renderer, scene, camera, backCamera } = stage;
    renderer.info.reset();
    if (!stage.warm || stage.toWarm) { stage.toWarm = false; if (song) warmUp(); }
    scene.updateMatrixWorld();
    fillBatches();
    backCamera.copy(camera);
    backCamera.layers.set(BACK);
    const background = scene.background;
    scene.background = null;
    const clearColor = renderer.getClearColor(new THREE.Color());
    // The composer draws into a linear buffer, but three.js hands the clear colour over already
    // encoded for the screen: undone here, or the empty stage comes out several times brighter.
    if (background && background.isColor) renderer.setClearColor(fx.bloom && stage.composer ? background.clone().convertSRGBToLinear() : background, 1);
    const autoClear = renderer.autoClear;
    try {
      if (fx.bloom && stage.composer) {
        stage.composer.render(dt);
      } else {
        renderer.autoClear = false;
        renderer.clear();
        renderer.render(scene, backCamera);
        renderer.clearDepth();
        renderer.render(scene, camera);
      }
    } finally {
      renderer.autoClear = autoClear;
      scene.background = background;
      renderer.setClearColor(clearColor, 1);
    }
    if (stage.warm && stage.warm.fresh) warmedUp();
  }

  let openGen = 0;  // each open/close; an open that finds it moved on gives up

  // --- Public -------------------------------------------------------------------------------------
  window.Highway3D = {
    // Show the highway in `host`; getNow() answers {t, playing} in the notes' clock;
    // cameraChanged({yaw, pitch, dist}) hears when the camera is turned on the canvas.
    async open(host, now, cameraChanged = null) {
      getNow = now;
      onCamera = cameraChanged;
      const opening = ++openGen;
      await load();
      // closed while three.js was still loading (toggled off, project left):
      // starting now would draw on a hidden panel for good
      if (opening !== openGen) return;
      if (!stage || stage.host !== host) { stage = createStage(host); applyFx(); }
      if (!raf) { lastFrame = 0; raf = requestAnimationFrame(frame); }
    },
    // Stop drawing (the panel was hidden); the scene is kept for a quick reopen.
    close() {
      openGen++;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (stage) clearEffects();
      lastNow = null;
    },
    get ready() { return !!stage; },
    // What the last picture cost, and on what (for "Medir desempenho").
    info() {
      if (!stage) return null;
      const gl = stage.renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
      const { calls, triangles } = stage.renderer.info.render, canvas = stage.renderer.domElement;
      return { calls, triangles, width: canvas.width, height: canvas.height, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
    },
    // What is on the highway right now (for checking it from the console).
    stats() {
      return song ? {
        notes: song.notes.length, lines: song.lines.length, liveNotes: song.live.size, liveLines: song.liveLines.size,
        geometries: stage.renderer.info.memory.geometries,
        effects: { ...fx, glow: Boolean(fx.bloom && stage.composer), reflections: Boolean(stage.scene.environment), scenery: Boolean(stage.scenery && stage.scenery.group.visible) },
        arpeggios: [...song.live].filter(([k]) => k[0] === "a").map(([k, o]) => ({ name: song.arpeggios[Number(k.slice(1))].name, z: o.group.position.z })),
        strings: stage.strings.map((st) => ({ shown: Math.round(st.shown * 100) / 100, amp: Math.round(st.amp * 1000) / 1000, bend: Math.round(st.bend * 1000) / 1000 })),
        window: { glow: stage.window.glow, first: stage.window.first, width: stage.window.width },
        bends: stage.effects.filter((e) => e.held.bend).map((e) => ({ string: e.string, rise: e.held.bend.dy / BEND_Y })),
        judgements: stage.judgements.map((j) => ({ kind: j.kind, string: j.string, label: j.label ? true : false, age: Math.round(j.age * 1000) / 1000 })),
        rolls: [...song.live.values()].filter((o) => o.head).map((o) => ({ t: o.note.t, string: o.note.string, deg: o.head.rotation.z * 180 / Math.PI })),
      } : null;
    },
    // notes: [{t, sustain, string, fret, techniques, bend, bendCurve, slideTo, chordName}] in the
    // display clock (bendCurve: [[seconds after the attack, semitones]…], optional); bars: [{t, measure}]; beats: [t]; sections: [{t, name}]; tuning: 6 offsets;
    // arpeggios: [{t, end, frets, name}], a chord played one string at a time (frets: -1 unused);
    // strings: 6, or 4 for a bass.
    setSong(data) {
      if (!stage) return;
      buildSong(data);
    },
    // "Tocar": a note or chord just judged. t in the display clock; marks: [{string, fret, kind:
    // "good"|"off"|"bad"|"miss", label}] — one per note to mark.
    judge(verdict) {
      if (!stage || !raf) return;
      judge(verdict);
    },
    get cameraDefault() { return { ...CAMERA_DEFAULT }; },
    get effectsDefault() { return { ...FX_DEFAULT }; },
    // "Gráficos": {bloom, materials, vibrate, gems, stage, camera}, each true or false. Glow and
    // reflections need three.js's add-ons; `effectsAvailable` is false when they would not load.
    setEffects(next) {
      for (const key of Object.keys(FX_DEFAULT)) if (typeof next[key] === "boolean") fx[key] = next[key];
      applyFx();
    },
    get effectsAvailable() { return addons !== null; },
    // numbers: the fret on the note; yaw/pitch (degrees) and dist: the camera.
    setOptions(next) {
      options = { ...options, ...next };
      options = { ...options, ...clampCamera(options) };
      wake();
      if (!stage) return;
      const show = (obj) => {
        obj.traverse((o) => { if (o.userData.number) o.visible = options.numbers; });
        layoutFace(obj.userData.head || obj);
      };
      stage.lane.children.forEach(show);
      for (const e of stage.effects) show(e.held.group);
    },
    fullscreen() {
      if (!stage) return;
      const el = stage.host;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    },
  };
})();

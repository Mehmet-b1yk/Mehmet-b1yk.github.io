/* ==========================================================================
   UCM.lab — Interactive Uniform Circular Movement Engine
   ========================================================================== */

(() => {
  "use strict";

  const TWO_PI = Math.PI * 2;
  const G_ACCEL = 9.81;

  // ---------- Global Simulation State ----------
  const state = {
    radius: 2.5,       // meters (0.5 - 4.5)
    omega: 1.8,        // rad/s (-6.0 - 6.0)
    mass: 2.0,         // kg (0.5 - 10.0)
    phi0Deg: 0,        // degrees (0 - 360)
    t: 0,              // elapsed simulation time (s)
    speedScale: 1,     // playback multiplier
    playing: true,
    dragging: false,
    layers: {
      pos: true,
      vel: true,
      acc: true,
      force: false,
      proj: true,
      trail: true,
    },
    trail: [],
    waveMode: "pos",   // pos | vel | acc | derivatives
    waveHistory: [],   // ring buffer of { theta, x, y, vx, vy, ax, ay }
  };

  const PRESETS = {
    standard: { radius: 2.5, omega: 1.8, mass: 2.0, phi0Deg: 0 },
    satellite: { radius: 3.8, omega: 0.9, mass: 4.5, phi0Deg: 35 },
    centrifuge: { radius: 1.2, omega: 5.5, mass: 0.8, phi0Deg: 0 },
    banked: { radius: 3.2, omega: 2.4, mass: 3.0, phi0Deg: 20 },
    clockwise: { radius: 2.8, omega: -2.2, mass: 2.0, phi0Deg: 90 },
  };

  // Experiment A: Tangential Release ("Cut the Tether")
  const tetherExp = {
    theta: 0.4,
    omega: 2.1,
    radiusNorm: 0.62,
    released: false,
    releasePos: { x: 0, y: 0 },
    releaseVel: { x: 0, y: 0 },
    releaseTime: 0,
    elapsedSinceRelease: 0,
    ghostTheta: 0.4,
    ballPos: { x: 0, y: 0 },
    tangentTrail: [],
  };

  // Experiment B: Concentric Dual Orbit Comparator
  const dualExp = {
    mode: "omega", // "omega" (locked ω1=ω2) or "speed" (locked v1=v2)
    theta1: 0,
    theta2: 0,
    baseOmega: 1.7,
    r1: 0.36,
    r2: 0.72, // R2 = 2 * R1
  };

  // ---------- DOM References ----------
  const $ = (id) => document.getElementById(id);

  const els = {
    mainCanvas: $("mainSimCanvas"),
    mainCanvasWrap: $("mainCanvasWrapper"),
    waveCanvas: $("waveCanvas"),
    tetherCanvas: $("tetherCanvas"),
    dualCanvas: $("dualOrbitCanvas"),

    miniTheta: $("miniCanvasTheta"),
    miniPos: $("miniCanvasPos"),
    miniVel: $("miniCanvasVel"),
    miniAcc: $("miniCanvasAcc"),
    miniCycle: $("miniCanvasCycle"),
    miniForce: $("miniCanvasForce"),

    playPauseBtn: $("playPauseBtn"),
    stepBtn: $("stepBtn"),
    resetBtn: $("resetBtn"),
    simTimeBadge: $("simTimeBadge"),

    radiusSlider: $("radiusSlider"),
    omegaSlider: $("omegaSlider"),
    massSlider: $("massSlider"),
    phaseSlider: $("phaseSlider"),
    radiusValue: $("radiusValue"),
    omegaValue: $("omegaValue"),
    massValue: $("massValue"),
    phaseValue: $("phaseValue"),

    togglePos: $("togglePos"),
    toggleVel: $("toggleVel"),
    toggleAcc: $("toggleAcc"),
    toggleForce: $("toggleForce"),
    toggleProj: $("toggleProj"),
    toggleTrail: $("toggleTrail"),

    heroAngleVal: $("heroAngleVal"),
    heroSpeedVal: $("heroSpeedVal"),
    heroAccelVal: $("heroAccelVal"),

    orthoCheck: $("orthoCheck"),
    telAngle: $("telAngle"),
    telAngleDeg: $("telAngleDeg"),
    telSpeed: $("telSpeed"),
    telAccel: $("telAccel"),
    telGForce: $("telGForce"),
    telForce: $("telForce"),
    telPeriod: $("telPeriod"),
    telFreq: $("telFreq"),
    telRPM: $("telRPM"),

    fnThetaLive: $("fnThetaLive"),
    fnArcLive: $("fnArcLive"),
    fnXLive: $("fnXLive"),
    fnYLive: $("fnYLive"),
    fnVelLive: $("fnVelLive"),
    fnSpeedLive: $("fnSpeedLive"),
    fnAccLive: $("fnAccLive"),
    fnAccMagLive: $("fnAccMagLive"),
    fnPeriodLive: $("fnPeriodLive"),
    fnRevsLive: $("fnRevsLive"),
    fnForceLive: $("fnForceLive"),
    fnGLoadLive: $("fnGLoadLive"),

    waveLegend: $("waveLegend"),

    cutTetherBtn: $("cutTetherBtn"),
    resetTetherBtn: $("resetTetherBtn"),
    tetherStatus: $("tetherStatus"),

    lockOmegaBtn: $("lockOmegaBtn"),
    lockSpeedBtn: $("lockSpeedBtn"),
    dualOrbitDesc: $("dualOrbitDesc"),
    ratioSpeed: $("ratioSpeed"),
    ratioAccel: $("ratioAccel"),
    ratioPeriod: $("ratioPeriod"),

    themeToggleBtn: $("themeToggleBtn"),
    codeDisplay: $("codeDisplay"),
    copyCodeBtn: $("copyCodeBtn"),

    galleryGrid: $("galleryGrid"),
    lightboxModal: $("lightboxModal"),
    lightboxImg: $("lightboxImg"),
    lightboxCaption: $("lightboxCaption"),
    closeLightboxBtn: $("closeLightboxBtn"),

    addModal: $("addShowcaseModal"),
    openAddModalBtn: $("openAddModalBtn"),
    openAddModalBtn2: $("openAddModalBtn2"),
    closeAddModalBtn: $("closeAddModalBtn"),
    cancelAddModalBtn: $("cancelAddModalBtn"),
    addForm: $("addShowcaseForm"),
    customImage: $("customImage"),
    customImagePreview: $("customImagePreview"),
    customImagePreviewImg: $("customImagePreviewImg"),
  };

  // ---------- Theme & CSS Colors Helper ----------
  function getPalette() {
    const cs = getComputedStyle(document.documentElement);
    return {
      bg: cs.getPropertyValue("--canvas-bg").trim() || "#ffffff",
      grid: cs.getPropertyValue("--canvas-grid").trim() || "#e8edf5",
      axis: cs.getPropertyValue("--canvas-axis").trim() || "#94a3b8",
      text: cs.getPropertyValue("--canvas-text").trim() || "#334155",
      r: cs.getPropertyValue("--color-r").trim() || "#2563eb",
      v: cs.getPropertyValue("--color-v").trim() || "#059669",
      a: cs.getPropertyValue("--color-a").trim() || "#e11d48",
      f: cs.getPropertyValue("--color-f").trim() || "#7c3aed",
      w: cs.getPropertyValue("--color-w").trim() || "#d97706",
      surface: cs.getPropertyValue("--surface").trim() || "#ffffff",
      ink: cs.getPropertyValue("--text").trim() || "#0f172a",
    };
  }

  // ---------- Canvas HiDPI Helper ----------
  function prepCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: rect.width, h: rect.height };
  }

  // ---------- Vector Arrow Drawing Helper ----------
  function drawArrow(ctx, x1, y1, x2, y2, color, lineWidth = 2.4, label = "") {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 3) return;

    const angle = Math.atan2(dy, dx);
    const headLen = Math.min(11, Math.max(7, len * 0.24));

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.65), y2 - Math.sin(angle) * (headLen * 0.65));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6.5), y2 - headLen * Math.sin(angle - Math.PI / 6.5));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6.5), y2 - headLen * Math.sin(angle + Math.PI / 6.5));
    ctx.closePath();
    ctx.fill();

    if (label) {
      ctx.font = "700 12px 'JetBrains Mono', Consolas, monospace";
      const offsetX = Math.cos(angle) * 12;
      const offsetY = Math.sin(angle) * 12;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x2 + offsetX, y2 + offsetY);
    }
    ctx.restore();
  }

  // ---------- Physics Kinematics Calculator ----------
  function computeKinematics() {
    const R = state.radius;
    const w = state.omega;
    const m = state.mass;
    const phi0 = (state.phi0Deg * Math.PI) / 180;

    const thetaUnwrapped = w * state.t + phi0;
    const thetaWrapped = ((thetaUnwrapped % TWO_PI) + TWO_PI) % TWO_PI;

    const cosT = Math.cos(thetaUnwrapped);
    const sinT = Math.sin(thetaUnwrapped);

    const x = R * cosT;
    const y = R * sinT;

    const vx = -R * w * sinT;
    const vy = R * w * cosT;
    const speed = Math.abs(w) * R;

    const ax = -w * w * x;
    const ay = -w * w * y;
    const accel = w * w * R;

    const fx = m * ax;
    const fy = m * ay;
    const force = m * accel;

    const absW = Math.abs(w);
    const period = absW > 1e-4 ? TWO_PI / absW : Infinity;
    const freq = absW > 1e-4 ? absW / TWO_PI : 0;
    const rpm = freq * 60;
    const dotRV = x * vx + y * vy;
    const arcLength = Math.abs(w * state.t) * R;
    const revolutions = Math.abs(w * state.t) / TWO_PI;

    return {
      R, w, m, phi0,
      thetaUnwrapped, thetaWrapped,
      cosT, sinT,
      x, y, vx, vy, speed,
      ax, ay, accel,
      fx, fy, force,
      period, freq, rpm,
      dotRV, arcLength, revolutions,
    };
  }

  // ---------- Draw 1: Main Interactive Simulator ----------
  let mainGeom = { cx: 0, cy: 0, scale: 50 };

  function drawMainSimulator(k) {
    const prep = prepCanvas(els.mainCanvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxPhysR = 5.2;
    const scale = Math.min(w, h) * 0.44 / maxPhysR; // px per meter
    mainGeom = { cx, cy, scale };

    // Background
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle Cartesian Grid (1m spacing)
    ctx.save();
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    const maxSteps = Math.ceil(Math.max(w, h) / scale);
    for (let i = -maxSteps; i <= maxSteps; i++) {
      const gx = cx + i * scale;
      const gy = cy - i * scale;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Concentric reference rings (every 1m)
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = P.grid;
    for (let r = 1; r <= 5; r++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, TWO_PI);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Axes
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(16, cy);
    ctx.lineTo(w - 16, cy);
    ctx.moveTo(cx, 16);
    ctx.lineTo(cx, h - 16);
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = P.text;
    ctx.font = "600 11px 'JetBrains Mono', monospace";
    ctx.fillText("+x (m)", w - 54, cy - 8);
    ctx.fillText("+y (m)", cx + 8, 22);
    ctx.restore();

    const rPx = k.R * scale;
    const px = cx + k.x * scale;
    const py = cy - k.y * scale;

    // Active Circular Orbit Track
    ctx.save();
    ctx.strokeStyle = P.r;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();

    // Angle sweep sector θ(t)
    const arcRadius = Math.min(34, rPx * 0.45);
    ctx.save();
    ctx.fillStyle = P.w;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, arcRadius, 0, -k.thetaWrapped, true);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = P.w;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, arcRadius, 0, -k.thetaWrapped, true);
    ctx.stroke();

    const midAng = -k.thetaWrapped * 0.5;
    ctx.fillStyle = P.w;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText("θ", cx + Math.cos(midAng) * (arcRadius + 11) - 4, cy + Math.sin(midAng) * (arcRadius + 11) + 4);
    ctx.restore();

    // Orbit Trail
    if (state.layers.trail && state.trail.length > 1) {
      ctx.save();
      for (let i = 1; i < state.trail.length; i++) {
        const pt0 = state.trail[i - 1];
        const pt1 = state.trail[i];
        const alpha = (i / state.trail.length) * 0.65;
        ctx.strokeStyle = P.r;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx + pt0.x * scale, cy - pt0.y * scale);
        ctx.lineTo(cx + pt1.x * scale, cy - pt1.y * scale);
        ctx.stroke();
      }
      ctx.restore();
    }

    // X / Y SHM Projections
    if (state.layers.proj) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = P.w;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, cy);
      ctx.moveTo(px, py);
      ctx.lineTo(cx, py);
      ctx.stroke();
      ctx.setLineDash([]);

      // Projection beads on axes
      ctx.globalAlpha = 1;
      ctx.fillStyle = P.w;
      ctx.beginPath();
      ctx.arc(px, cy, 4.5, 0, TWO_PI);
      ctx.arc(cx, py, 4.5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    // Right-angle marker between r and v when both visible
    if (state.layers.pos && state.layers.vel && Math.abs(k.w) > 0.05) {
      const sign = k.w >= 0 ? 1 : -1;
      const ux = -k.cosT;
      const uy = k.sinT; // inward radial in canvas coords
      const tx = -k.sinT * sign;
      const ty = -k.cosT * sign; // tangent in canvas coords
      const s = 10;
      ctx.save();
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px + ux * s, py + uy * s);
      ctx.lineTo(px + (ux + tx) * s, py + (uy + ty) * s);
      ctx.lineTo(px + tx * s, py + ty * s);
      ctx.stroke();
      ctx.restore();
    }

    // Vector 1: Position r(t)
    if (state.layers.pos) {
      drawArrow(ctx, cx, cy, px, py, P.r, 2.6, "r");
    }

    // Vector 2: Tangential Velocity v(t) (scaled cleanly to fit canvas)
    if (state.layers.vel && k.speed > 0.02) {
      const vDisplayLen = Math.min(110, Math.max(24, k.speed * 14));
      const vxNorm = k.vx / k.speed;
      const vyNorm = k.vy / k.speed;
      drawArrow(ctx, px, py, px + vxNorm * vDisplayLen, py - vyNorm * vDisplayLen, P.v, 2.7, "v");
    }

    // Vector 3: Centripetal Acceleration a_c(t)
    if (state.layers.acc && k.accel > 0.02) {
      const aDisplayLen = Math.min(rPx * 0.88, Math.max(20, Math.sqrt(k.accel) * 20));
      const axNorm = k.ax / k.accel;
      const ayNorm = k.ay / k.accel;
      drawArrow(ctx, px, py, px + axNorm * aDisplayLen, py - ayNorm * aDisplayLen, P.a, 2.7, "ac");
    }

    // Vector 4: Centripetal Force F_c(t) (slightly offset parallel inward arrow)
    if (state.layers.force && k.force > 0.02) {
      const fDisplayLen = Math.min(rPx * 0.96, Math.max(24, Math.sqrt(k.force) * 18));
      const fxNorm = k.fx / k.force;
      const fyNorm = k.fy / k.force;
      // Offset perpendicular slightly so it doesn't hide a_c
      const offX = -fyNorm * 5;
      const offY = -fxNorm * 5;
      drawArrow(
        ctx,
        px + offX,
        py + offY,
        px + offX + fxNorm * fDisplayLen,
        py + offY - fyNorm * fDisplayLen,
        P.f,
        2.4,
        "Fc"
      );
    }

    // Center pivot
    ctx.save();
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    // Orbiting Particle Mass (radius scales subtly with mass)
    const particleR = 7 + Math.min(6, k.m * 0.65);
    ctx.save();
    ctx.shadowColor = P.r;
    ctx.shadowBlur = 12;
    ctx.fillStyle = P.surface;
    ctx.strokeStyle = P.r;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(px, py, particleR, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = P.a;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  // ---------- Draw 2: 6 Synchronized Mini Canvases inside Function Cards ----------
  function drawMiniCanvases(k) {
    const P = getPalette();

    // 1. Mini Angle Sweep
    {
      const p = prepCanvas(els.miniTheta);
      if (p) {
        const { ctx, w, h } = p;
        ctx.fillStyle = P.bg;
        ctx.fillRect(0, 0, w, h);

        // Linear ramp θ(t) on right + small circle on left
        const cx = 36, cy = h / 2, r = 22;
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TWO_PI);
        ctx.stroke();

        ctx.fillStyle = P.w;
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, 0, -k.thetaWrapped, true);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.strokeStyle = P.w;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(k.thetaWrapped) * r, cy - Math.sin(k.thetaWrapped) * r);
        ctx.stroke();

        // Sawtooth wrapped phase graph on right
        const gx0 = 76, gw = w - 88;
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1;
        ctx.strokeRect(gx0, 10, gw, h - 20);

        ctx.strokeStyle = P.w;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const prog = k.thetaWrapped / TWO_PI;
        ctx.moveTo(gx0, h - 10);
        ctx.lineTo(gx0 + prog * gw, h - 10 - prog * (h - 20));
        ctx.stroke();

        ctx.fillStyle = P.w;
        ctx.beginPath();
        ctx.arc(gx0 + prog * gw, h - 10 - prog * (h - 20), 3.5, 0, TWO_PI);
        ctx.fill();
      }
    }

    // Helper for small dual sine/cosine wave plot
    function drawMiniWave(canvas, c1, c2, fn1, fn2) {
      const p = prepCanvas(canvas);
      if (!p) return;
      const { ctx, w, h } = p;
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      const mid = h / 2;
      const amp = h * 0.34;
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
      ctx.stroke();

      const samples = 80;
      const phaseSpan = TWO_PI * 1.6;

      // Wave 2 (background)
      ctx.strokeStyle = c2;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const px = (i / samples) * w;
        const ang = k.thetaUnwrapped - (1 - i / samples) * phaseSpan;
        const py = mid - fn2(ang) * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Wave 1 (foreground)
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c1;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const px = (i / samples) * w;
        const ang = k.thetaUnwrapped - (1 - i / samples) * phaseSpan;
        const py = mid - fn1(ang) * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Active dot at right edge
      const curY = mid - fn1(k.thetaUnwrapped) * amp;
      ctx.fillStyle = c1;
      ctx.beginPath();
      ctx.arc(w - 3, curY, 3.8, 0, TWO_PI);
      ctx.fill();
    }

    // 2. Position wave (cos & sin)
    drawMiniWave(els.miniPos, P.r, P.w, (a) => Math.cos(a), (a) => Math.sin(a));

    // 3. Velocity wave (-sin & cos)
    const dir = k.w >= 0 ? 1 : -1;
    drawMiniWave(els.miniVel, P.v, P.r, (a) => dir * Math.cos(a), (a) => -dir * Math.sin(a));

    // 4. Acceleration wave (-cos & -sin)
    drawMiniWave(els.miniAcc, P.a, P.r, (a) => -Math.cos(a), (a) => Math.cos(a));

    // 5. Cycle progress bar / pulse train
    {
      const p = prepCanvas(els.miniCycle);
      if (p) {
        const { ctx, w, h } = p;
        ctx.fillStyle = P.bg;
        ctx.fillRect(0, 0, w, h);

        const pad = 12;
        const bw = w - pad * 2;
        const bh = 14;
        const by = h / 2 - bh / 2;

        ctx.fillStyle = P.grid;
        ctx.beginPath();
        ctx.roundRect(pad, by, bw, bh, 7);
        ctx.fill();

        const frac = k.thetaWrapped / TWO_PI;
        ctx.fillStyle = P.r;
        ctx.beginPath();
        ctx.roundRect(pad, by, Math.max(6, bw * frac), bh, 7);
        ctx.fill();

        ctx.fillStyle = P.text;
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.fillText("0°", pad, by - 5);
        ctx.fillText("180°", pad + bw * 0.5 - 12, by - 5);
        ctx.fillText("360°", pad + bw - 24, by - 5);
        ctx.fillText(`Döngü %${(frac * 100).toFixed(0)}`, pad, by + bh + 14);
      }
    }

    // 6. Force scaling bar vs ω²
    {
      const p = prepCanvas(els.miniForce);
      if (p) {
        const { ctx, w, h } = p;
        ctx.fillStyle = P.bg;
        ctx.fillRect(0, 0, w, h);

        // Plot parabolic F_c(ω) = m R ω² curve with current operating point
        const padL = 14, padR = 14, padT = 10, padB = 14;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const maxW = 6.0;

        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, padT + ph);
        ctx.lineTo(padL + pw, padT + ph);
        ctx.stroke();

        ctx.strokeStyle = P.f;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 50; i++) {
          const u = i / 50;
          const px = padL + u * pw;
          const py = padT + ph - (u * u) * ph;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        const curU = Math.min(1, Math.abs(k.w) / maxW);
        const dotX = padL + curU * pw;
        const dotY = padT + ph - (curU * curU) * ph;
        ctx.fillStyle = P.f;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 4.5, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = P.text;
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.fillText("Fc ∝ ω²", padL + 4, padT + 11);
      }
    }
  }

  // ---------- Draw 3: Harmonic Projection & Scrolling Oscilloscope ----------
  function drawHarmonicOscilloscope(k) {
    const prep = prepCanvas(els.waveCanvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const cy = h * 0.5;
    const circleAreaW = Math.min(270, w * 0.34);
    const circleCx = circleAreaW * 0.5;
    const circleR = Math.min(circleAreaW * 0.36, h * 0.36);

    const scopeX = circleAreaW + 24;
    const scopeW = w - scopeX - 20;

    // Divider line
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(circleAreaW + 6, 16);
    ctx.lineTo(circleAreaW + 6, h - 16);
    ctx.stroke();

    // Circle background guides
    ctx.strokeStyle = P.grid;
    ctx.beginPath();
    ctx.moveTo(circleCx - circleR - 18, cy);
    ctx.lineTo(circleCx + circleR + 18, cy);
    ctx.moveTo(circleCx, cy - circleR - 18);
    ctx.lineTo(circleCx, cy + circleR + 18);
    ctx.stroke();

    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(circleCx, cy, circleR, 0, TWO_PI);
    ctx.stroke();

    // Scope grid
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scopeX, cy);
    ctx.lineTo(scopeX + scopeW, cy);
    ctx.moveTo(scopeX, cy - circleR);
    ctx.lineTo(scopeX + scopeW, cy - circleR);
    ctx.moveTo(scopeX, cy + circleR);
    ctx.lineTo(scopeX + scopeW, cy + circleR);
    ctx.stroke();

    // Determine primary & secondary normalized values based on waveMode
    const signW = k.w >= 0 ? 1 : -1;
    let primaryColor = P.r;
    let secondaryColor = P.w;
    let primaryVal = (ang) => Math.sin(ang);
    let secondaryVal = (ang) => Math.cos(ang);
    let thirdVal = null;
    let thirdColor = P.a;

    if (state.waveMode === "vel") {
      primaryColor = P.v;
      secondaryColor = P.r;
      primaryVal = (ang) => signW * Math.cos(ang);   // vy normalized
      secondaryVal = (ang) => -signW * Math.sin(ang); // vx normalized
    } else if (state.waveMode === "acc") {
      primaryColor = P.a;
      secondaryColor = P.w;
      primaryVal = (ang) => -Math.sin(ang); // ay normalized
      secondaryVal = (ang) => -Math.cos(ang); // ax normalized
    } else if (state.waveMode === "derivatives") {
      primaryColor = P.r;    // y(t)
      secondaryColor = P.v;  // vy(t)
      thirdColor = P.a;      // ay(t)
      primaryVal = (ang) => Math.sin(ang);
      secondaryVal = (ang) => signW * Math.cos(ang);
      thirdVal = (ang) => -Math.sin(ang);
    }

    // Active dot on circle
    const cpx = circleCx + Math.cos(k.thetaUnwrapped) * circleR;
    const cpy = cy - Math.sin(k.thetaUnwrapped) * circleR;

    // Draw radius line on circle
    ctx.strokeStyle = P.r;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(circleCx, cy);
    ctx.lineTo(cpx, cpy);
    ctx.stroke();

    // Active projection target Y on oscilloscope entry
    const entryY = cy - primaryVal(k.thetaUnwrapped) * circleR;

    // Horizontal projection connector from circle to scope
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (state.waveMode === "pos" || state.waveMode === "derivatives") {
      ctx.moveTo(cpx, cpy);
      ctx.lineTo(scopeX, entryY);
    } else {
      ctx.moveTo(circleCx, entryY);
      ctx.lineTo(scopeX, entryY);
    }
    ctx.stroke();
    ctx.restore();

    // Particle on circle
    ctx.fillStyle = P.r;
    ctx.beginPath();
    ctx.arc(cpx, cpy, 6, 0, TWO_PI);
    ctx.fill();

    // Plot smooth analytical history waves across oscilloscope width
    const timeSpan = 5.5; // seconds displayed across scope
    const samples = Math.max(120, Math.floor(scopeW / 3));

    function plotChannel(fn, color, width = 2.4, alpha = 1) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const px = scopeX + u * scopeW;
        const tPast = state.t - u * timeSpan;
        const ang = k.w * tPast + k.phi0;
        const py = cy - fn(ang) * circleR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Leading dot at scopeX
      const leadY = cy - fn(k.thetaUnwrapped) * circleR;
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(scopeX, leadY, 4.5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    plotChannel(secondaryVal, secondaryColor, 2.0, 0.72);
    if (thirdVal) {
      plotChannel(thirdVal, thirdColor, 2.0, 0.85);
    }
    plotChannel(primaryVal, primaryColor, 2.8, 1);

    // Scope axis labels
    ctx.fillStyle = P.text;
    ctx.font = "600 11px 'JetBrains Mono', monospace";
    ctx.fillText("+1.0", scopeX + 6, cy - circleR - 6);
    ctx.fillText("0", scopeX + 6, cy - 5);
    ctx.fillText("-1.0", scopeX + 6, cy + circleR + 14);
    ctx.fillText("t (şimdi)", scopeX - 4, h - 10);
    ctx.fillText("geçmiş →", scopeX + scopeW - 58, h - 10);
  }

  // ---------- Draw 4: Experiment A — Cut the Tether ----------
  function updateAndDrawTether(dt) {
    const prep = prepCanvas(els.tetherCanvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const cx = w * 0.5;
    const cy = h * 0.5;
    const rPx = Math.min(w, h) * 0.32;

    if (!tetherExp.released) {
      tetherExp.theta += tetherExp.omega * dt;
      tetherExp.ghostTheta = tetherExp.theta;
      tetherExp.ballPos.x = cx + Math.cos(tetherExp.theta) * rPx;
      tetherExp.ballPos.y = cy - Math.sin(tetherExp.theta) * rPx;
    } else {
      tetherExp.ghostTheta += tetherExp.omega * dt;
      const inBounds =
        tetherExp.ballPos.x >= -80 && tetherExp.ballPos.x <= w + 80 &&
        tetherExp.ballPos.y >= -80 && tetherExp.ballPos.y <= h + 80;
      if (inBounds) {
        tetherExp.elapsedSinceRelease += dt;
        tetherExp.ballPos.x = tetherExp.releasePos.x + tetherExp.releaseVel.x * tetherExp.elapsedSinceRelease;
        tetherExp.ballPos.y = tetherExp.releasePos.y + tetherExp.releaseVel.y * tetherExp.elapsedSinceRelease;

        if (tetherExp.tangentTrail.length < 180) {
          tetherExp.tangentTrail.push({ x: tetherExp.ballPos.x, y: tetherExp.ballPos.y });
        }
      }
    }

    // Background & grid
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    // Circular track
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();

    // Pivot
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, TWO_PI);
    ctx.fill();

    if (!tetherExp.released) {
      // Taut tether string
      ctx.strokeStyle = P.r;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tetherExp.ballPos.x, tetherExp.ballPos.y);
      ctx.stroke();

      // Instantaneous tangent velocity arrow
      const vx = -Math.sin(tetherExp.theta) * rPx * tetherExp.omega;
      const vy = -Math.cos(tetherExp.theta) * rPx * tetherExp.omega;
      const vLen = Math.hypot(vx, vy) || 1;
      drawArrow(
        ctx,
        tetherExp.ballPos.x,
        tetherExp.ballPos.y,
        tetherExp.ballPos.x + (vx / vLen) * 52,
        tetherExp.ballPos.y + (vy / vLen) * 52,
        P.v,
        2.3,
        "v"
      );

      // Inward tension arrow
      const ix = cx - tetherExp.ballPos.x;
      const iy = cy - tetherExp.ballPos.y;
      const iLen = Math.hypot(ix, iy) || 1;
      drawArrow(
        ctx,
        tetherExp.ballPos.x,
        tetherExp.ballPos.y,
        tetherExp.ballPos.x + (ix / iLen) * 38,
        tetherExp.ballPos.y + (iy / iLen) * 38,
        P.a,
        2.2,
        "Fc"
      );
    } else {
      // Ghost particle showing where circular orbit would have been
      const gx = cx + Math.cos(tetherExp.ghostTheta) * rPx;
      const gy = cy - Math.sin(tetherExp.ghostTheta) * rPx;
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = P.r;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.fillStyle = P.r;
      ctx.beginPath();
      ctx.arc(gx, gy, 6.5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();

      // Release point marker + tangent trajectory line
      ctx.save();
      ctx.strokeStyle = P.v;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(tetherExp.releasePos.x, tetherExp.releasePos.y);
      ctx.lineTo(tetherExp.ballPos.x, tetherExp.ballPos.y);
      ctx.stroke();

      ctx.fillStyle = P.w;
      ctx.beginPath();
      ctx.arc(tetherExp.releasePos.x, tetherExp.releasePos.y, 4.5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();

      // Constant velocity arrow on released ball
      const vLen = Math.hypot(tetherExp.releaseVel.x, tetherExp.releaseVel.y) || 1;
      drawArrow(
        ctx,
        tetherExp.ballPos.x,
        tetherExp.ballPos.y,
        tetherExp.ballPos.x + (tetherExp.releaseVel.x / vLen) * 48,
        tetherExp.ballPos.y + (tetherExp.releaseVel.y / vLen) * 48,
        P.v,
        2.3,
        "v₀"
      );
    }

    // Ball mass
    ctx.fillStyle = tetherExp.released ? P.v : P.r;
    ctx.beginPath();
    ctx.arc(tetherExp.ballPos.x, tetherExp.ballPos.y, 8, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = P.surface;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function cutTether() {
    if (tetherExp.released) return;
    const rect = els.tetherCanvas.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    const rPx = Math.min(rect.width, rect.height) * 0.32;

    tetherExp.released = true;
    tetherExp.elapsedSinceRelease = 0;
    tetherExp.tangentTrail = [];
    tetherExp.releasePos.x = cx + Math.cos(tetherExp.theta) * rPx;
    tetherExp.releasePos.y = cy - Math.sin(tetherExp.theta) * rPx;
    // Derivative of (cos θ, -sin θ) * rPx with respect to t
    tetherExp.releaseVel.x = -Math.sin(tetherExp.theta) * rPx * tetherExp.omega;
    tetherExp.releaseVel.y = -Math.cos(tetherExp.theta) * rPx * tetherExp.omega;

    const deg = (((tetherExp.theta * 180) / Math.PI) % 360 + 360) % 360;
    els.tetherStatus.innerHTML = `Durum: İp &theta;<sub>0</sub> = ${deg.toFixed(0)}&deg; açısında KESİLDİ &middot; Eylemsiz teğetsel hareket (F<sub>c</sub> = 0)`;
  }

  function resetTether() {
    tetherExp.released = false;
    tetherExp.elapsedSinceRelease = 0;
    tetherExp.tangentTrail = [];
    els.tetherStatus.innerHTML = "Durum: Çembersel yörüngede bağlı &middot; F<sub>c</sub> etkin";
  }

  // ---------- Draw 5: Experiment B — Concentric Dual Orbit Comparator ----------
  function updateAndDrawDualOrbit(dt) {
    const prep = prepCanvas(els.dualCanvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.42;
    const r1Px = maxR * 0.48;
    const r2Px = maxR * 0.96; // Exact 2:1 radius ratio

    const w1 = dualExp.baseOmega;
    const w2 = dualExp.mode === "omega" ? w1 : w1 * 0.5; // v1=v2 => w2 = w1*(R1/R2) = 0.5*w1

    dualExp.theta1 += w1 * dt;
    dualExp.theta2 += w2 * dt;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    // Inner & Outer rings
    ctx.strokeStyle = P.r;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r1Px, 0, TWO_PI);
    ctx.stroke();

    ctx.strokeStyle = P.v;
    ctx.beginPath();
    ctx.arc(cx, cy, r2Px, 0, TWO_PI);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Spokes
    const x1 = cx + Math.cos(dualExp.theta1) * r1Px;
    const y1 = cy - Math.sin(dualExp.theta1) * r1Px;
    const x2 = cx + Math.cos(dualExp.theta2) * r2Px;
    const y2 = cy - Math.sin(dualExp.theta2) * r2Px;

    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x1, y1);
    ctx.moveTo(cx, cy);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Velocity arrows scaled proportionally
    const v1Len = 36;
    const v2Len = dualExp.mode === "omega" ? 72 : 36;

    drawArrow(ctx, x1, y1, x1 - Math.sin(dualExp.theta1) * v1Len, y1 - Math.cos(dualExp.theta1) * v1Len, P.r, 2.2, "v₁");
    drawArrow(ctx, x2, y2, x2 - Math.sin(dualExp.theta2) * v2Len, y2 - Math.cos(dualExp.theta2) * v2Len, P.v, 2.2, "v₂");

    // Pivot
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, TWO_PI);
    ctx.fill();

    // Inner & outer particles
    ctx.fillStyle = P.r;
    ctx.beginPath();
    ctx.arc(x1, y1, 7, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = P.v;
    ctx.beginPath();
    ctx.arc(x2, y2, 7.5, 0, TWO_PI);
    ctx.fill();

    // Ring labels
    ctx.fillStyle = P.text;
    ctx.font = "600 11px 'JetBrains Mono', monospace";
    ctx.fillText("R₁", cx + r1Px + 5, cy + 4);
    ctx.fillText("R₂ = 2R₁", cx + r2Px + 5, cy + 4);
  }

  function setDualOrbitMode(mode) {
    dualExp.mode = mode;
    dualExp.theta1 = 0;
    dualExp.theta2 = 0;

    if (mode === "omega") {
      els.lockOmegaBtn.className = "btn btn-primary btn-sm";
      els.lockSpeedBtn.className = "btn btn-secondary btn-sm";
      els.dualOrbitDesc.innerHTML =
        "<strong>Katı Döner Tabla (&omega; sabit):</strong> Dış kütle (<span class='mono'>R<sub>2</sub> = 2R<sub>1</sub></span>) her turu aynı periyotta tamamlar; bu yüzden çizgisel sürati ve merkezcil ivmesi <strong>2&times;</strong> daha büyüktür.";
      els.ratioSpeed.textContent = "2.00×";
      els.ratioAccel.textContent = "2.00×";
      els.ratioPeriod.textContent = "1.00×";
    } else {
      els.lockOmegaBtn.className = "btn btn-secondary btn-sm";
      els.lockSpeedBtn.className = "btn btn-primary btn-sm";
      els.dualOrbitDesc.innerHTML =
        "<strong>Sabit Çizgisel Sürat (v sabit):</strong> Her iki parçacık aynı süratle hareket eder; bu nedenle iç yörünge dış yörüngeye göre iki kat hızlı tur atar (<span class='mono'>&omega;<sub>1</sub> = 2&omega;<sub>2</sub></span>) ve <strong>2&times;</strong> daha büyük merkezcil ivme yaşar.";
      els.ratioSpeed.textContent = "1.00×";
      els.ratioAccel.textContent = "0.50×";
      els.ratioPeriod.textContent = "2.00×";
    }
  }

  // ---------- Telemetry & Function Card DOM Sync ----------
  function updateReadouts(k) {
    const deg = (k.thetaWrapped * 180) / Math.PI;
    const gForce = k.accel / G_ACCEL;

    els.simTimeBadge.textContent = `t = ${state.t.toFixed(2)} s`;

    // Hero overlay
    els.heroAngleVal.textContent = `${k.thetaWrapped.toFixed(2)} rad`;
    els.heroSpeedVal.textContent = `${k.speed.toFixed(2)} m/s`;
    els.heroAccelVal.textContent = `${k.accel.toFixed(2)} m/s²`;

    // Primary telemetry
    els.orthoCheck.textContent = `r · v = ${Math.abs(k.dotRV) < 1e-9 ? "0.000" : k.dotRV.toFixed(3)}`;
    els.telAngle.textContent = `${k.thetaWrapped.toFixed(2)} rad`;
    els.telAngleDeg.textContent = `${deg.toFixed(1)}°`;
    els.telSpeed.textContent = `${k.speed.toFixed(2)} m/s`;
    els.telAccel.textContent = `${k.accel.toFixed(2)} m/s²`;
    els.telGForce.textContent = `${gForce.toFixed(2)} g`;
    els.telForce.textContent = `${k.force.toFixed(2)} N`;
    els.telPeriod.textContent = Number.isFinite(k.period) ? `${k.period.toFixed(2)} s` : "∞ s";
    els.telFreq.textContent = `${k.freq.toFixed(2)} Hz`;
    els.telRPM.textContent = `${k.rpm.toFixed(1)} dev/dk`;

    // 6 Function Cards live values
    els.fnThetaLive.textContent = `${k.thetaUnwrapped.toFixed(2)} rad (${deg.toFixed(0)}°)`;
    els.fnArcLive.textContent = `${k.arcLength.toFixed(2)} m`;
    els.fnXLive.textContent = `${k.x >= 0 ? "+" : ""}${k.x.toFixed(2)} m`;
    els.fnYLive.textContent = `${k.y >= 0 ? "+" : ""}${k.y.toFixed(2)} m`;
    els.fnVelLive.textContent = `(${k.vx.toFixed(2)}, ${k.vy.toFixed(2)}) m/s`;
    els.fnSpeedLive.textContent = `${k.speed.toFixed(2)} m/s`;
    els.fnAccLive.textContent = `(${k.ax.toFixed(2)}, ${k.ay.toFixed(2)}) m/s²`;
    els.fnAccMagLive.textContent = `${k.accel.toFixed(2)} m/s²`;
    els.fnPeriodLive.textContent = `${Number.isFinite(k.period) ? k.period.toFixed(2) : "∞"} s · ${k.freq.toFixed(2)} Hz`;
    els.fnRevsLive.textContent = `${k.revolutions.toFixed(2)} tur`;
    els.fnForceLive.textContent = `${k.force.toFixed(2)} N`;
    els.fnGLoadLive.textContent = `${gForce.toFixed(2)} g`;
  }

  // ---------- Main Animation Loop ----------
  let lastTs = performance.now();

  function tick(ts) {
    const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    if (state.playing && !state.dragging) {
      state.t += rawDt * state.speedScale;
    }

    const k = computeKinematics();

    // Append to orbit trail
    if (state.playing && !state.dragging) {
      const last = state.trail[state.trail.length - 1];
      if (!last || Math.hypot(last.x - k.x, last.y - k.y) > 0.04) {
        state.trail.push({ x: k.x, y: k.y });
        if (state.trail.length > 90) state.trail.shift();
      }
    }

    updateReadouts(k);
    drawMainSimulator(k);
    drawMiniCanvases(k);
    drawHarmonicOscilloscope(k);
    updateAndDrawTether(rawDt);
    updateAndDrawDualOrbit(rawDt);
    drawProblem1BankedCurve(rawDt);
    drawProblem2FlatTurn(rawDt);
    drawProblem3TableHole(rawDt);
    drawProblem4Rod(rawDt);
    drawProblem5Loop(rawDt);
    drawProblem6Track(rawDt);
    drawProblem7Pendulum(rawDt);
    drawProblem8Wheel(rawDt);

    requestAnimationFrame(tick);
  }

  // ---------- Drag-to-Scrub Particle on Main Canvas ----------
  function getPointerAngle(e) {
    const rect = els.mainCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const dx = clientX - rect.left - mainGeom.cx;
    const dy = mainGeom.cy - (clientY - rect.top);
    return Math.atan2(dy, dx);
  }

  function scrubToAngle(rad) {
    const normalizedDeg = Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360);
    // Keep current t = 0 and set phi0 to exact dragged angle for clean manual inspection
    state.t = 0;
    state.phi0Deg = normalizedDeg;
    state.trail = [];
    syncSlidersFromState();
  }

  els.mainCanvasWrap.addEventListener("pointerdown", (e) => {
    state.dragging = true;
    els.mainCanvasWrap.setPointerCapture(e.pointerId);
    scrubToAngle(getPointerAngle(e));
  });

  els.mainCanvasWrap.addEventListener("pointermove", (e) => {
    if (!state.dragging) return;
    scrubToAngle(getPointerAngle(e));
  });

  els.mainCanvasWrap.addEventListener("pointerup", (e) => {
    if (!state.dragging) return;
    state.dragging = false;
    try { els.mainCanvasWrap.releasePointerCapture(e.pointerId); } catch (_) {}
  });

  // ---------- Sliders & Controls Wiring ----------
  function syncSlidersFromState() {
    els.radiusSlider.value = state.radius;
    els.omegaSlider.value = state.omega;
    els.massSlider.value = state.mass;
    els.phaseSlider.value = state.phi0Deg;

    els.radiusValue.textContent = `${state.radius.toFixed(2)} m`;
    els.omegaValue.textContent = `${state.omega.toFixed(2)} rad/s`;
    els.massValue.textContent = `${state.mass.toFixed(2)} kg`;
    const phiRad = (state.phi0Deg * Math.PI) / 180;
    els.phaseValue.textContent = `${state.phi0Deg}° (${phiRad.toFixed(2)} rad)`;
  }

  function applyPreset(presetKey, scrollToSim = false) {
    const p = PRESETS[presetKey];
    if (!p) return;
    state.radius = p.radius;
    state.omega = p.omega;
    state.mass = p.mass;
    state.phi0Deg = p.phi0Deg;
    state.t = 0;
    state.trail = [];
    syncSlidersFromState();

    document.querySelectorAll(".preset-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.preset === presetKey);
    });

    if (scrollToSim) {
      $("simulator").scrollIntoView({ behavior: "smooth" });
    }
  }

  els.radiusSlider.addEventListener("input", (e) => {
    state.radius = parseFloat(e.target.value);
    state.trail = [];
    syncSlidersFromState();
  });

  els.omegaSlider.addEventListener("input", (e) => {
    state.omega = parseFloat(e.target.value);
    syncSlidersFromState();
  });

  els.massSlider.addEventListener("input", (e) => {
    state.mass = parseFloat(e.target.value);
    syncSlidersFromState();
  });

  els.phaseSlider.addEventListener("input", (e) => {
    state.phi0Deg = parseInt(e.target.value, 10);
    state.trail = [];
    syncSlidersFromState();
  });

  els.playPauseBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    els.playPauseBtn.textContent = state.playing ? "Duraklat" : "Oynat";
  });

  els.stepBtn.addEventListener("click", () => {
    state.playing = false;
    els.playPauseBtn.textContent = "Oynat";
    const stepRad = (15 * Math.PI) / 180;
    if (Math.abs(state.omega) > 1e-4) {
      state.t += stepRad / Math.abs(state.omega);
    } else {
      state.phi0Deg = (state.phi0Deg + 15) % 360;
      syncSlidersFromState();
    }
  });

  els.resetBtn.addEventListener("click", () => {
    state.t = 0;
    state.trail = [];
  });

  document.querySelectorAll(".speed-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.speedScale = parseFloat(btn.dataset.speed);
      document.querySelectorAll(".speed-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });

  document.querySelectorAll(".preset-pill").forEach((btn) => {
    btn.addEventListener("click", () => applyPreset(btn.dataset.preset, false));
  });

  // Layer toggles
  els.togglePos.addEventListener("change", (e) => (state.layers.pos = e.target.checked));
  els.toggleVel.addEventListener("change", (e) => (state.layers.vel = e.target.checked));
  els.toggleAcc.addEventListener("change", (e) => (state.layers.acc = e.target.checked));
  els.toggleForce.addEventListener("change", (e) => (state.layers.force = e.target.checked));
  els.toggleProj.addEventListener("change", (e) => (state.layers.proj = e.target.checked));
  els.toggleTrail.addEventListener("change", (e) => {
    state.layers.trail = e.target.checked;
    if (!state.layers.trail) state.trail = [];
  });

  // Harmonic Wave Tabs
  const WAVE_LEGENDS = {
    pos: `<span class="legend-chip"><i class="dot dot-r"></i>y(t) = R sin(&theta;)</span>
          <span class="legend-chip"><i class="dot dot-w"></i>x(t) = R cos(&theta;)</span>`,
    vel: `<span class="legend-chip"><i class="dot dot-v"></i>v<sub>y</sub>(t) = R&omega; cos(&theta;)</span>
          <span class="legend-chip"><i class="dot dot-r"></i>v<sub>x</sub>(t) = &minus;R&omega; sin(&theta;)</span>`,
    acc: `<span class="legend-chip"><i class="dot dot-a"></i>a<sub>y</sub>(t) = &minus;R&omega;&sup2; sin(&theta;)</span>
          <span class="legend-chip"><i class="dot dot-w"></i>a<sub>x</sub>(t) = &minus;R&omega;&sup2; cos(&theta;)</span>`,
    derivatives: `<span class="legend-chip"><i class="dot dot-r"></i>y(t)</span>
                  <span class="legend-chip"><i class="dot dot-v"></i>v<sub>y</sub>(t) (+90&deg;)</span>
                  <span class="legend-chip"><i class="dot dot-a"></i>a<sub>y</sub>(t) (+180&deg;)</span>`,
  };

  document.querySelectorAll(".wave-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.waveMode = tab.dataset.mode;
      document.querySelectorAll(".wave-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      els.waveLegend.innerHTML = WAVE_LEGENDS[state.waveMode];
    });
  });

  // Experiments Buttons
  els.cutTetherBtn.addEventListener("click", cutTether);
  els.resetTetherBtn.addEventListener("click", resetTether);
  els.lockOmegaBtn.addEventListener("click", () => setDualOrbitMode("omega"));
  els.lockSpeedBtn.addEventListener("click", () => setDualOrbitMode("speed"));

  // ---------- Code Reference Snippets ----------
  const CODE_SNIPPETS = {
    js: `// Düzgün Çembersel Hareket (DÇH) Parametrik Hesaplayıcı — JavaScript
export function evaluateUCM(t, { radius, omega, mass = 1, phi0 = 0 }) {
  const theta = omega * t + phi0;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);

  // Konum vektörü r(t)
  const position = { x: radius * cos, y: radius * sin };

  // Teğetsel hız v(t) = dr/dt  (r vektörüne daima diktir)
  const velocity = { x: -radius * omega * sin, y: radius * omega * cos };

  // Merkezcil ivme a_c(t) = dv/dt = -omega^2 * r(t)
  const acceleration = { x: -omega * omega * position.x, y: -omega * omega * position.y };

  // Merkezcil kuvvet F_c(t) = m * a_c(t)
  const force = { x: mass * acceleration.x, y: mass * acceleration.y };

  return {
    theta,
    position,
    velocity,
    acceleration,
    force,
    speed: Math.abs(omega) * radius,
    period: omega !== 0 ? (2 * Math.PI) / Math.abs(omega) : Infinity,
  };
}`,
    py: `# Düzgün Çembersel Hareket (DÇH) Vektör Fonksiyonları — Python / NumPy
import numpy as np

def evaluate_ucm(t, radius=2.5, omega=1.8, mass=2.0, phi0=0.0):
    """t anındaki konum, hız, merkezcil ivme ve kuvvet vektörlerini döndürür."""
    theta = omega * t + phi0

    r = np.array([radius * np.cos(theta), radius * np.sin(theta)])
    v = np.array([-radius * omega * np.sin(theta), radius * omega * np.cos(theta)])
    a_c = -(omega ** 2) * r
    f_c = mass * a_c

    return {
        "theta": theta,
        "r": r,
        "v": v,
        "a_c": a_c,
        "F_c": f_c,
        "speed": abs(omega) * radius,
        "period": (2 * np.pi / abs(omega)) if omega != 0 else float("inf"),
    }`,
    cs: `// Düzgün Çembersel Hareket (DÇH) Yörünge Denetleyicisi — Unity C#
using UnityEngine;

public class UniformCircularMotion : MonoBehaviour
{
    [Header("DÇH Parametreleri")]
    public Transform centerPivot;
    public float radius = 2.5f;
    public float angularSpeed = 1.8f; // rad/s
    public float initialPhase = 0f;   // radyan

    private float _elapsed;

    private void Update()
    {
        _elapsed += Time.deltaTime;
        float theta = angularSpeed * _elapsed + initialPhase;

        // Parametrik konum r(t) = (R cos θ, R sin θ)
        Vector3 offset = new Vector3(
            radius * Mathf.Cos(theta),
            radius * Mathf.Sin(theta),
            0f
        );

        Vector3 origin = centerPivot != null ? centerPivot.position : Vector3.zero;
        transform.position = origin + offset;

        // İsteğe bağlı: nesneyi anlık teğetsel hız v(t) yönüne hizala
        float tangentAngleDeg = Mathf.Rad2Deg * theta + (angularSpeed >= 0f ? 90f : -90f);
        transform.rotation = Quaternion.Euler(0f, 0f, tangentAngleDeg);
    }
}`,
  };

  let activeCodeLang = "js";
  els.codeDisplay.textContent = CODE_SNIPPETS.js;

  document.querySelectorAll(".code-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeCodeLang = tab.dataset.lang;
      document.querySelectorAll(".code-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      els.codeDisplay.textContent = CODE_SNIPPETS[activeCodeLang];
    });
  });

  els.copyCodeBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(CODE_SNIPPETS[activeCodeLang]);
      els.copyCodeBtn.textContent = "Kopyalandı!";
      setTimeout(() => (els.copyCodeBtn.textContent = "Kodu Kopyala"), 1500);
    } catch (_) {
      els.copyCodeBtn.textContent = "Kopyalanamadı";
      setTimeout(() => (els.copyCodeBtn.textContent = "Kodu Kopyala"), 1500);
    }
  });

  // ---------- Lightbox Image Preview ----------
  function openLightbox(src, caption) {
    els.lightboxImg.src = src;
    els.lightboxImg.alt = caption || "DÇH Vitrin Görseli";
    els.lightboxCaption.textContent = caption || "";
    els.lightboxModal.hidden = false;
  }

  function closeLightbox() {
    els.lightboxModal.hidden = true;
    els.lightboxImg.src = "";
  }

  els.closeLightboxBtn.addEventListener("click", closeLightbox);
  els.lightboxModal.addEventListener("click", (e) => {
    if (e.target === els.lightboxModal) closeLightbox();
  });

  // Delegate gallery clicks (lightbox + preset loading + delete custom card)
  els.galleryGrid.addEventListener("click", (e) => {
    const imgWrap = e.target.closest(".gallery-img-wrap");
    if (imgWrap) {
      openLightbox(imgWrap.dataset.lightbox, imgWrap.dataset.caption);
      return;
    }

    const loadBtn = e.target.closest(".load-preset-btn");
    if (loadBtn) {
      if (loadBtn.dataset.preset) {
        applyPreset(loadBtn.dataset.preset, true);
      } else if (loadBtn.dataset.customR) {
        state.radius = parseFloat(loadBtn.dataset.customR);
        state.omega = parseFloat(loadBtn.dataset.customOmega);
        state.mass = parseFloat(loadBtn.dataset.customMass);
        state.phi0Deg = 0;
        state.t = 0;
        state.trail = [];
        syncSlidersFromState();
        document.querySelectorAll(".preset-pill").forEach((b) => b.classList.remove("active"));
        $("simulator").scrollIntoView({ behavior: "smooth" });
      }
      return;
    }

    const delBtn = e.target.closest(".delete-custom-btn");
    if (delBtn) {
      const id = delBtn.dataset.id;
      removeCustomShowcase(id);
    }
  });

  // ---------- Custom Showcase Builder (with localStorage) ----------
  const STORAGE_KEY = "ucm_lab_custom_cards_v1";
  let pendingImageDataUrl = "";

  function loadCustomCards() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveCustomCards(cards) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    } catch (_) {
      // Ignore quota errors gracefully
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderCustomCard(item) {
    const article = document.createElement("article");
    article.className = "card gallery-card custom-gallery-card";
    article.dataset.customId = item.id;

    article.innerHTML = `
      <div class="gallery-img-wrap" data-lightbox="${item.imageData}" data-caption="${escapeHtml(item.title)} — ${escapeHtml(item.formula)}">
        <img src="${item.imageData}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <span class="img-zoom-tag">Büyütmek için tıklayın</span>
      </div>
      <div class="gallery-body">
        <div class="gallery-meta">
          <span class="fn-badge badge-f">${escapeHtml(item.tag || "Özel Vitrin")}</span>
          <span class="mono gallery-params">R=${item.radius}m &middot; &omega;=${item.omega} rad/s</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <div class="gallery-formula mono">${escapeHtml(item.formula)}</div>
        <p>${escapeHtml(item.desc)}</p>
        <div class="gallery-card-actions">
          <button class="btn btn-outline btn-sm load-preset-btn"
            data-custom-r="${item.radius}"
            data-custom-omega="${item.omega}"
            data-custom-mass="${item.mass}"
            type="button">
            Simülatöre Yükle &rarr;
          </button>
          <button class="btn btn-secondary btn-sm delete-custom-btn" data-id="${item.id}" type="button">Kaldır</button>
        </div>
      </div>
    `;
    els.galleryGrid.appendChild(article);
  }

  function removeCustomShowcase(id) {
    const cards = loadCustomCards().filter((c) => c.id !== id);
    saveCustomCards(cards);
    const el = els.galleryGrid.querySelector(`[data-custom-id="${id}"]`);
    if (el) el.remove();
  }

  function openAddModal() {
    els.addModal.hidden = false;
  }

  function closeAddModal() {
    els.addModal.hidden = true;
    els.addForm.reset();
    pendingImageDataUrl = "";
    els.customImagePreview.hidden = true;
  }

  els.openAddModalBtn.addEventListener("click", openAddModal);
  els.openAddModalBtn2.addEventListener("click", openAddModal);
  els.closeAddModalBtn.addEventListener("click", closeAddModal);
  els.cancelAddModalBtn.addEventListener("click", closeAddModal);
  els.addModal.addEventListener("click", (e) => {
    if (e.target === els.addModal) closeAddModal();
  });

  els.customImage.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      pendingImageDataUrl = reader.result;
      els.customImagePreviewImg.src = pendingImageDataUrl;
      els.customImagePreview.hidden = false;
    };
    reader.readAsDataURL(file);
  });

  els.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendingImageDataUrl) return;

    const item = {
      id: "custom_" + Date.now(),
      title: $("customTitle").value.trim(),
      tag: $("customTag").value.trim() || "Özel Vitrin",
      formula: $("customFormula").value.trim(),
      desc: $("customDesc").value.trim(),
      radius: Math.max(0.5, Math.min(4.5, parseFloat($("customR").value) || 2.2)),
      omega: Math.max(-6, Math.min(6, parseFloat($("customOmega").value) || 2.5)),
      mass: Math.max(0.5, Math.min(10, parseFloat($("customMass").value) || 1.5)),
      imageData: pendingImageDataUrl,
    };

    const cards = loadCustomCards();
    cards.push(item);
    saveCustomCards(cards);
    renderCustomCard(item);
    closeAddModal();
    $("gallery").scrollIntoView({ behavior: "smooth" });
  });

  // Escape key closes modals
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!els.lightboxModal.hidden) closeLightbox();
      if (!els.addModal.hidden) closeAddModal();
    }
  });

  // ---------- Theme Toggle ----------
  const THEME_KEY = "ucm_lab_theme";
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.setAttribute("data-theme", savedTheme);
  }

  els.themeToggleBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
  });

  // ---------- Problem 1: Banked Curve Interactive Formula Instance ----------
  const p1State = {
    r: 120,
    tanAlpha: 0.75,
    g: 10.0,
    pulse: 0,
  };

  const p1Els = {
    canvas: $("p1BankedCanvas"),
    rSlider: $("p1RadiusSlider"),
    tanSlider: $("p1TanSlider"),
    gSlider: $("p1GravitySlider"),
    rVal: $("p1RadiusVal"),
    tanVal: $("p1TanVal"),
    gVal: $("p1GravityVal"),
    calcV: $("p1CalcV"),
    calcDeg: $("p1CalcDeg"),
    calcAc: $("p1CalcAc"),
    resetBtn: $("p1ResetBtn"),
    feedback: $("p1Feedback"),
  };

  function formatTanLabel(val) {
    if (Math.abs(val - 0.75) < 0.005) return "0.75 (3/4)";
    if (Math.abs(val - 0.5) < 0.005) return "0.50 (1/2)";
    if (Math.abs(val - 0.25) < 0.005) return "0.25 (1/4)";
    if (Math.abs(val - 1.0) < 0.005) return "1.00 (1)";
    return val.toFixed(2);
  }

  function updateProblem1UI() {
    if (!p1Els.rVal) return;
    const v = Math.sqrt(p1State.tanAlpha * p1State.r * p1State.g);
    const deg = (Math.atan(p1State.tanAlpha) * 180) / Math.PI;
    const ac = p1State.tanAlpha * p1State.g; // v²/r = g·tanα

    p1Els.rVal.textContent = `${p1State.r.toFixed(0)} m`;
    p1Els.tanVal.textContent = formatTanLabel(p1State.tanAlpha);
    p1Els.gVal.textContent = `${p1State.g.toFixed(1)} m/s²`;

    p1Els.calcV.textContent = `${v.toFixed(2)} m/s`;
    p1Els.calcDeg.textContent = `${deg.toFixed(1)}°`;
    p1Els.calcAc.textContent = `${ac.toFixed(2)} m/s²`;
  }

  function drawProblem1BankedCurve(dt) {
    if (!p1Els.canvas) return;
    const prep = prepCanvas(p1Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    p1State.pulse += dt * 2.2;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle background grid
    ctx.save();
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    for (let x = 24; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 24; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    const alpha = Math.atan(p1State.tanAlpha);
    const baseY = h * 0.82;
    const leftX = w * 0.22;
    const maxRun = w * 0.56;
    const maxRise = h * 0.52;

    // Fit right triangle nicely inside canvas while preserving true visual angle α
    let run = maxRun;
    let rise = run * Math.tan(alpha);
    if (rise > maxRise) {
      rise = maxRise;
      run = rise / Math.tan(alpha);
    }
    const rightX = leftX + run;
    const topY = baseY - rise;

    // Ground baseline
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, baseY);
    ctx.lineTo(w - 20, baseY);
    ctx.stroke();

    // Banked ramp wedge
    ctx.save();
    ctx.fillStyle = "rgba(180, 128, 82, 0.22)";
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(rightX, baseY);
    ctx.lineTo(rightX, topY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Road surface highlight along hypotenuse
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.lineTo(rightX, topY);
    ctx.stroke();

    // Right-angle symbol at bottom-right corner
    const sq = 12;
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(rightX - sq, baseY - sq, sq, sq);
    ctx.fillStyle = P.axis;
    ctx.beginPath();
    ctx.arc(rightX - sq * 0.5, baseY - sq * 0.5, 1.8, 0, TWO_PI);
    ctx.fill();

    // Angle arc α at bottom-left corner
    const arcR = Math.min(36, run * 0.28);
    ctx.fillStyle = P.w;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.arc(leftX, baseY, arcR, -alpha, 0, false);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = P.w;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(leftX, baseY, arcR, -alpha, 0, false);
    ctx.stroke();

    ctx.fillStyle = P.w;
    ctx.font = "700 12px 'JetBrains Mono', monospace";
    ctx.fillText("α", leftX + Math.cos(alpha * 0.45) * (arcR + 12), baseY - Math.sin(alpha * 0.45) * (arcR + 12) + 4);
    ctx.restore();

    // Car position centered on the banked slope (front/rear cross-section view)
    const midX = (leftX + rightX) * 0.5;
    const midY = (baseY + topY) * 0.5;
    // Outward normal unit vector from slope: (-sin α, -cos α) in canvas coords
    const nx = -Math.sin(alpha);
    const ny = -Math.cos(alpha);
    const carCenterX = midX + nx * 15;
    const carCenterY = midY + ny * 15;

    // Draw stylized red car on the incline
    ctx.save();
    ctx.translate(midX, midY);
    ctx.rotate(-alpha);
    // Wheels
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-18, -6, 8, 6);
    ctx.fillRect(10, -6, 8, 6);
    // Chassis
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.roundRect(-22, -18, 44, 13, 4);
    ctx.fill();
    // Cabin roof
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.lineTo(-9, -28);
    ctx.lineTo(9, -28);
    ctx.lineTo(14, -18);
    ctx.closePath();
    ctx.fill();
    // Windshield
    ctx.fillStyle = "#dbeafe";
    ctx.beginPath();
    ctx.moveTo(-11, -18);
    ctx.lineTo(-7, -25);
    ctx.lineTo(7, -25);
    ctx.lineTo(11, -18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Force Vectors from Car Center of Mass
    const mgLen = 54;
    const nLen = mgLen / Math.cos(alpha);
    const nClamped = Math.min(92, nLen);
    const fcLen = Math.min(82, mgLen * Math.tan(alpha));

    // Weight mg (downward)
    drawArrow(ctx, carCenterX, carCenterY, carCenterX, carCenterY + mgLen, P.w, 2.3, "mg");

    // Normal force N (perpendicular to slope)
    const nEndX = carCenterX + nx * nClamped;
    const nEndY = carCenterY + ny * nClamped;
    drawArrow(ctx, carCenterX, carCenterY, nEndX, nEndY, P.r, 2.4, "N");

    // Dashed vertical component N·cosα = mg
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.r;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(nEndX, nEndY);
    ctx.lineTo(carCenterX, nEndY);
    ctx.moveTo(nEndX, nEndY);
    ctx.lineTo(nEndX, carCenterY);
    ctx.stroke();
    ctx.restore();

    // Net horizontal centripetal force Fc = N·sinα pointing left toward curve center
    drawArrow(ctx, carCenterX, carCenterY, carCenterX - fcLen, carCenterY, P.a, 2.6, "Fc");

    // Center-of-curvature direction hint
    ctx.save();
    ctx.fillStyle = P.text;
    ctx.font = "600 11px 'JetBrains Mono', monospace";
    const v = Math.sqrt(p1State.tanAlpha * p1State.r * p1State.g);
    ctx.fillText(`← Merkeze (r = ${p1State.r.toFixed(0)} m)`, 14, 22);
    ctx.fillStyle = P.v;
    ctx.font = "700 12px 'JetBrains Mono', monospace";
    ctx.fillText(`v = √(${p1State.tanAlpha.toFixed(2)}·${p1State.r.toFixed(0)}·${p1State.g.toFixed(1)}) = ${v.toFixed(1)} m/s`, 14, 40);
    ctx.restore();
  }

  if (p1Els.rSlider) {
    p1Els.rSlider.addEventListener("input", (e) => {
      p1State.r = parseFloat(e.target.value);
      updateProblem1UI();
    });
    p1Els.tanSlider.addEventListener("input", (e) => {
      p1State.tanAlpha = parseFloat(e.target.value);
      updateProblem1UI();
    });
    p1Els.gSlider.addEventListener("input", (e) => {
      p1State.g = parseFloat(e.target.value);
      updateProblem1UI();
    });
    p1Els.resetBtn.addEventListener("click", () => {
      p1State.r = 120;
      p1State.tanAlpha = 0.75;
      p1State.g = 10.0;
      p1Els.rSlider.value = 120;
      p1Els.tanSlider.value = 0.75;
      p1Els.gSlider.value = 10.0;
      updateProblem1UI();
    });
    updateProblem1UI();
  }

  // ---------- Problem Tabs & Show-All Toggle ----------
  const problemsStack = $("problemsStack");
  const problemTabsBar = $("problemTabsBar");
  const toggleAllProblemsBtn = $("toggleAllProblemsBtn");
  let showAllProblems = false;

  if (problemTabsBar && problemsStack) {
    problemTabsBar.addEventListener("click", (e) => {
      const tab = e.target.closest(".problem-tab");
      if (!tab) return;
      const targetId = tab.dataset.problem;
      if (showAllProblems) {
        const card = $(`problem-${targetId}`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      problemTabsBar.querySelectorAll(".problem-tab").forEach((t) => t.classList.toggle("active", t === tab));
      problemsStack.querySelectorAll(".problem-card").forEach((c) => {
        c.classList.toggle("is-active", c.dataset.problem === targetId);
      });
    });
  }

  if (toggleAllProblemsBtn && problemsStack) {
    toggleAllProblemsBtn.addEventListener("click", () => {
      showAllProblems = !showAllProblems;
      problemsStack.classList.toggle("show-all", showAllProblems);
      toggleAllProblemsBtn.textContent = showAllProblems ? "Tek Tek Göster" : "Tüm 8 Problemi Göster";
    });
  }

  // ---------- Problem 2: Flat Turn (v = √(k·r·g)) ----------
  const p2State = { m: 1000, v: 18, k: 0.8, r: 50, g: 10, ang: 0, skid: 0 };
  const p2Els = {
    canvas: $("p2FlatTurnCanvas"),
    mSlider: $("p2MassSlider"), vSlider: $("p2SpeedSlider"),
    kSlider: $("p2KSlider"), rSlider: $("p2RSlider"),
    mVal: $("p2MassVal"), vVal: $("p2SpeedVal"),
    kVal: $("p2KVal"), rVal: $("p2RVal"),
    vmax: $("p2Vmax"), forces: $("p2Forces"), status: $("p2Status"),
    resetBtn: $("p2ResetBtn"),
  };

  function updateProblem2UI() {
    if (!p2Els.mVal) return;
    const vmax = Math.sqrt(p2State.k * p2State.r * p2State.g);
    const fs = p2State.k * p2State.m * p2State.g;
    const fm = (p2State.m * p2State.v * p2State.v) / p2State.r;
    const safe = p2State.v <= vmax + 1e-6;

    p2Els.mVal.textContent = `${p2State.m} kg`;
    p2Els.vVal.textContent = `${p2State.v.toFixed(1)} m/s`;
    p2Els.kVal.textContent = p2State.k.toFixed(2);
    p2Els.rVal.textContent = `${p2State.r} m`;

    p2Els.vmax.textContent = `${vmax.toFixed(1)} m/s`;
    p2Els.forces.textContent = `${fs.toFixed(0)} / ${fm.toFixed(0)} N`;
    p2Els.status.textContent = safe ? "GÜVENLİ" : "SAVRULUR!";
    p2Els.status.className = `mono ${safe ? "text-v" : "text-a"}`;
  }

  function drawProblem2FlatTurn(dt) {
    if (!p2Els.canvas) return;
    const prep = prepCanvas(p2Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const vmax = Math.sqrt(p2State.k * p2State.r * p2State.g);
    const safe = p2State.v <= vmax + 1e-6;
    const omegaVis = (p2State.v / p2State.r) * 2.4;
    p2State.ang += omegaVis * dt;
    if (safe) {
      p2State.skid = Math.max(0, p2State.skid - dt * 1.8);
    } else {
      p2State.skid = (p2State.skid + dt * 0.8) % 1.0;
    }

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.34;
    const cy = h * 0.56;
    const trackR = Math.min(w, h) * (0.26 + (p2State.r - 20) / 420);

    // Asphalt curved road band
    ctx.save();
    ctx.strokeStyle = "#64748b";
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 42;
    ctx.beginPath();
    ctx.arc(cx, cy, trackR, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    ctx.globalAlpha = 0.65;
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, trackR, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.restore();

    // Orbit center marker & radius line
    const carAngle = ((p2State.ang % (Math.PI * 0.78)) - Math.PI * 0.39);
    const skidOffset = safe ? 0 : p2State.skid * 34;
    const carR = trackR + skidOffset;
    const px = cx + Math.cos(carAngle) * carR;
    const py = cy - Math.sin(carAngle) * carR;

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.axis;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.fillStyle = P.a;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    // Top-down yellow racing car
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-carAngle);
    ctx.fillStyle = safe ? "#eab308" : "#ef4444";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-8, -15, 16, 30, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-5, -6, 10, 8);
    ctx.restore();

    // Vectors: Tangent velocity v & Inward friction Fs
    const tx = -Math.sin(carAngle);
    const ty = -Math.cos(carAngle);
    drawArrow(ctx, px, py, px + tx * 42, py + ty * 42, P.v, 2.3, "v");
    drawArrow(ctx, px, py, px - Math.cos(carAngle) * 38, py + Math.sin(carAngle) * 38, P.r, 2.3, "Fs");

    ctx.fillStyle = P.text;
    ctx.font = "700 11.5px 'JetBrains Mono', monospace";
    ctx.fillText(`v_maks = √(k·r·g) = √(${p2State.k.toFixed(2)}·${p2State.r}·10) = ${vmax.toFixed(1)} m/s`, 12, 20);
    ctx.fillStyle = safe ? P.v : P.a;
    ctx.fillText(`m = ${p2State.m} kg → kütleden bağımsız!`, 12, 38);
  }

  if (p2Els.mSlider) {
    p2Els.mSlider.addEventListener("input", (e) => { p2State.m = parseInt(e.target.value, 10); updateProblem2UI(); });
    p2Els.vSlider.addEventListener("input", (e) => { p2State.v = parseFloat(e.target.value); updateProblem2UI(); });
    p2Els.kSlider.addEventListener("input", (e) => { p2State.k = parseFloat(e.target.value); updateProblem2UI(); });
    p2Els.rSlider.addEventListener("input", (e) => { p2State.r = parseInt(e.target.value, 10); updateProblem2UI(); });
    p2Els.resetBtn.addEventListener("click", () => {
      Object.assign(p2State, { m: 1000, v: 18, k: 0.8, r: 50, skid: 0 });
      p2Els.mSlider.value = 1000; p2Els.vSlider.value = 18;
      p2Els.kSlider.value = 0.8; p2Els.rSlider.value = 50;
      updateProblem2UI();
    });
    updateProblem2UI();
  }

  // ---------- Problem 3: Table Hole & Hanging Mass ----------
  const p3State = { m1: 2.0, m2: 1.0, k: 0.4, r: 1.0, g: 10, theta: 0 };
  const p3Els = {
    canvas: $("p3TableCanvas"),
    m1Slider: $("p3M1Slider"), m2Slider: $("p3M2Slider"),
    kSlider: $("p3KSlider"), rSlider: $("p3RSlider"),
    m1Val: $("p3M1Val"), m2Val: $("p3M2Val"),
    kVal: $("p3KVal"), rVal: $("p3RVal"),
    tFs: $("p3TFs"), vmin: $("p3Vmin"), vmax: $("p3Vmax"),
    resetBtn: $("p3ResetBtn"),
  };

  function updateProblem3UI() {
    if (!p3Els.m1Val) return;
    const T = p3State.m1 * p3State.g;
    const Fs = p3State.m2 * p3State.g * p3State.k;
    const fMin = Math.max(0, T - Fs);
    const fMax = T + Fs;
    const vmin = Math.sqrt((fMin * p3State.r) / p3State.m2);
    const vmax = Math.sqrt((fMax * p3State.r) / p3State.m2);

    p3Els.m1Val.textContent = `${p3State.m1.toFixed(1)} kg`;
    p3Els.m2Val.textContent = `${p3State.m2.toFixed(1)} kg`;
    p3Els.kVal.textContent = p3State.k.toFixed(2);
    p3Els.rVal.textContent = `${p3State.r.toFixed(2)} m`;
    p3Els.tFs.textContent = `${T.toFixed(1)} / ${Fs.toFixed(1)} N`;
    p3Els.vmin.textContent = `${vmin.toFixed(2)} m/s`;
    p3Els.vmax.textContent = `${vmax.toFixed(2)} m/s`;
  }

  function drawProblem3TableHole(dt) {
    if (!p3Els.canvas) return;
    const prep = prepCanvas(p3Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const T = p3State.m1 * p3State.g;
    const Fs = p3State.m2 * p3State.g * p3State.k;
    const vmin = Math.sqrt((Math.max(0, T - Fs) * p3State.r) / p3State.m2);
    p3State.theta += Math.max(0.8, vmin * 0.7) * dt;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const tableY = h * 0.42;

    // Perspective tabletop trapezoid
    ctx.save();
    ctx.fillStyle = "rgba(217, 155, 82, 0.24)";
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, tableY - 46);
    ctx.lineTo(w * 0.82, tableY - 46);
    ctx.lineTo(w * 0.90, tableY + 40);
    ctx.lineTo(w * 0.10, tableY + 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Table legs
    ctx.fillStyle = "rgba(180, 128, 72, 0.35)";
    ctx.fillRect(w * 0.14, tableY + 40, 10, h - tableY - 46);
    ctx.fillRect(w * 0.86 - 10, tableY + 40, 10, h - tableY - 46);
    ctx.restore();

    // Elliptical orbit on table
    const rx = Math.min(w * 0.28, 42 + p3State.r * 34);
    const ry = rx * 0.34;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.r;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, tableY, rx, ry, 0, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();

    // Center hole O
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.ellipse(cx, tableY, 8, 4, 0, 0, TWO_PI);
    ctx.fill();

    // Hanging cord & m1
    const hangY = h * 0.82;
    ctx.strokeStyle = P.a;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, tableY);
    ctx.lineTo(cx, hangY);
    ctx.stroke();

    const r1Ball = 11 + p3State.m1 * 1.4;
    ctx.fillStyle = P.v;
    ctx.beginPath();
    ctx.arc(cx, hangY, r1Ball, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = P.text;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText(`m₁=${p3State.m1.toFixed(1)}kg (T=${T.toFixed(0)}N)`, cx + r1Ball + 8, hangY + 4);

    // Orbiting mass m2 on table
    const bx = cx + Math.cos(p3State.theta) * rx;
    const by = tableY + Math.sin(p3State.theta) * ry;
    ctx.strokeStyle = P.a;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, tableY);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Outward friction arrow Fs (at minimum speed)
    const dirX = Math.cos(p3State.theta);
    const dirY = Math.sin(p3State.theta) * 0.34;
    const dLen = Math.hypot(dirX, dirY) || 1;
    if (Fs > 0.1) {
      drawArrow(ctx, bx, by, bx + (dirX / dLen) * 32, by + (dirY / dLen) * 32, P.w, 2.2, "Fs");
    }

    const r2Ball = 8 + p3State.m2 * 1.8;
    ctx.fillStyle = P.r;
    ctx.beginPath();
    ctx.arc(bx, by, r2Ball, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = P.text;
    ctx.font = "700 11.5px 'JetBrains Mono', monospace";
    ctx.fillText(`T − Fs = ${(T - Fs).toFixed(1)} N  ⇒  v_min = ${vmin.toFixed(2)} m/s`, 12, 20);
  }

  if (p3Els.m1Slider) {
    p3Els.m1Slider.addEventListener("input", (e) => { p3State.m1 = parseFloat(e.target.value); updateProblem3UI(); });
    p3Els.m2Slider.addEventListener("input", (e) => { p3State.m2 = parseFloat(e.target.value); updateProblem3UI(); });
    p3Els.kSlider.addEventListener("input", (e) => { p3State.k = parseFloat(e.target.value); updateProblem3UI(); });
    p3Els.rSlider.addEventListener("input", (e) => { p3State.r = parseFloat(e.target.value); updateProblem3UI(); });
    p3Els.resetBtn.addEventListener("click", () => {
      Object.assign(p3State, { m1: 2.0, m2: 1.0, k: 0.4, r: 1.0 });
      p3Els.m1Slider.value = 2.0; p3Els.m2Slider.value = 1.0;
      p3Els.kSlider.value = 0.4; p3Els.rSlider.value = 1.0;
      updateProblem3UI();
    });
    updateProblem3UI();
  }

  // ---------- Problem 4: Rotating 5-Division Rod (3m & 2m) ----------
  const p4State = { pivot: 2.0, angle: 0 };
  const p4Els = {
    canvas: $("p4RodCanvas"),
    slider: $("p4PivotSlider"),
    val: $("p4PivotVal"),
    f1: $("p4F1"), f2: $("p4F2"), eq: $("p4Eq"),
    group: $("p4PivotGroup"),
  };

  function pivotLabel(p) {
    if (Math.abs(p - 1) < 0.05) return "1.00 birim (K)";
    if (Math.abs(p - 2) < 0.05) return "2.00 birim (L)";
    if (Math.abs(p - 3) < 0.05) return "3.00 birim (M)";
    if (Math.abs(p - 4) < 0.05) return "4.00 birim (N)";
    return `${p.toFixed(2)} birim`;
  }

  function updateProblem4UI() {
    if (!p4Els.val) return;
    const r1 = p4State.pivot;
    const r2 = 5 - r1;
    const f1 = 3 * r1;
    const f2 = 2 * r2;
    const isEq = Math.abs(f1 - f2) < 0.05;

    p4Els.val.textContent = pivotLabel(r1);
    p4Els.f1.textContent = `${f1.toFixed(1)} mω²`;
    p4Els.f2.textContent = `${f2.toFixed(1)} mω²`;
    p4Els.eq.textContent = isEq ? "EŞİT (F₁ = F₂)" : f1 > f2 ? "F₁ > F₂" : "F₂ > F₁";
    p4Els.eq.className = `mono ${isEq ? "text-v" : "text-a"}`;

    if (p4Els.group) {
      p4Els.group.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("active", Math.abs(parseFloat(b.dataset.pivot) - r1) < 0.05);
      });
    }
  }

  function drawProblem4Rod(dt) {
    if (!p4Els.canvas) return;
    const prep = prepCanvas(p4Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    p4State.angle += 1.4 * dt;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.54;
    const unitPx = Math.min(w, h) * 0.105;

    const r1 = p4State.pivot;
    const r2 = 5 - r1;
    const r1Px = r1 * unitPx;
    const r2Px = r2 * unitPx;

    // Orbit circles for 3m and 2m
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.r;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(cx, cy, r1Px, 0, TWO_PI);
    ctx.stroke();

    ctx.strokeStyle = P.v;
    ctx.beginPath();
    ctx.arc(cx, cy, r2Px, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();

    const ux = Math.cos(p4State.angle);
    const uy = -Math.sin(p4State.angle);

    // Ends: 3m at -r1, 2m at +r2
    const x1 = cx - ux * r1Px;
    const y1 = cy - uy * r1Px;
    const x2 = cx + ux * r2Px;
    const y2 = cy + uy * r2Px;

    // Rod body
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Division ticks K(1), L(2), M(3), N(4)
    const names = ["", "K", "L", "M", "N"];
    for (let i = 1; i <= 4; i++) {
      const d = (i - r1) * unitPx;
      const tx = cx + ux * d;
      const ty = cy + uy * d;
      ctx.fillStyle = P.ink;
      ctx.beginPath();
      ctx.arc(tx, ty, 3, 0, TWO_PI);
      ctx.fill();
      ctx.font = "700 10px 'JetBrains Mono', monospace";
      ctx.fillText(names[i], tx - uy * 12 - 3, ty + ux * 12 + 3);
    }

    // Pivot hub
    ctx.fillStyle = P.w;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, TWO_PI);
    ctx.fill();

    // Centripetal force arrows pointing inward toward pivot
    const f1Len = Math.min(r1Px * 0.9, 10 + 3 * r1 * 5.2);
    const f2Len = Math.min(r2Px * 0.9, 10 + 2 * r2 * 5.2);
    drawArrow(ctx, x1, y1, x1 + ux * f1Len, y1 + uy * f1Len, P.r, 2.4, "F₁");
    drawArrow(ctx, x2, y2, x2 - ux * f2Len, y2 - uy * f2Len, P.v, 2.4, "F₂");

    // 3m and 2m spheres
    ctx.fillStyle = P.r;
    ctx.beginPath();
    ctx.arc(x1, y1, 11, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 9.5px 'JetBrains Mono', monospace";
    ctx.fillText("3m", x1 - 6, y1 + 3);

    ctx.fillStyle = P.v;
    ctx.beginPath();
    ctx.arc(x2, y2, 9, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText("2m", x2 - 6, y2 + 3);

    ctx.fillStyle = P.text;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText(`r₁=${r1.toFixed(1)}, r₂=${r2.toFixed(1)} | 3m·r₁=${(3 * r1).toFixed(1)} vs 2m·r₂=${(2 * r2).toFixed(1)}`, 12, 20);
  }

  if (p4Els.slider) {
    p4Els.slider.addEventListener("input", (e) => { p4State.pivot = parseFloat(e.target.value); updateProblem4UI(); });
    if (p4Els.group) {
      p4Els.group.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        p4State.pivot = parseFloat(btn.dataset.pivot);
        p4Els.slider.value = p4State.pivot;
        updateProblem4UI();
      });
    }
    updateProblem4UI();
  }

  // ---------- Problem 5: Circular Loop K → L ----------
  const p5State = { hRatio: 2.0, phase: 0 };
  const p5Els = {
    canvas: $("p5LoopCanvas"),
    slider: $("p5HSlider"),
    hSliderVal: $("p5HSliderVal"),
    hVal: $("p5HVal"), fcVal: $("p5FcVal"), nVal: $("p5NVal"),
    resetBtn: $("p5ResetBtn"),
  };

  function updateProblem5UI() {
    if (!p5Els.hVal) return;
    const fc = 2 * p5State.hRatio; // mv²/r = 2mgh/r
    const N = 1 + fc;              // N = mg + 2(h/r)mg
    p5Els.hSliderVal.textContent = `${p5State.hRatio.toFixed(1)} r`;
    p5Els.hVal.textContent = `${p5State.hRatio.toFixed(1)} r`;
    p5Els.fcVal.textContent = `${fc.toFixed(1)} mg`;
    p5Els.nVal.textContent = `${N.toFixed(1)} mg`;
  }

  function drawProblem5Loop(dt) {
    if (!p5Els.canvas) return;
    const prep = prepCanvas(p5Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    p5State.phase = (p5State.phase + dt * 0.45) % 1;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const floorY = h * 0.84;
    const loopR = Math.min(w * 0.19, h * 0.25);
    const loopCx = w * 0.62;
    const loopCy = floorY - loopR;

    // Horizontal ground
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, floorY);
    ctx.lineTo(w - 18, floorY);
    ctx.stroke();

    // Ramp from K to bottom L
    const kY = Math.max(24, floorY - p5State.hRatio * loopR);
    const kX = loopCx - loopR * 2.1;

    // Height dashed reference line
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.w;
    ctx.beginPath();
    ctx.moveTo(kX, kY);
    ctx.lineTo(loopCx, kY);
    ctx.stroke();
    ctx.restore();

    // Ramp curve into loop
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(kX, kY);
    ctx.quadraticCurveTo(loopCx - loopR * 1.15, floorY, loopCx, floorY);
    ctx.stroke();

    // Circular loop track
    ctx.beginPath();
    ctx.arc(loopCx, loopCy, loopR, 0, TWO_PI);
    ctx.stroke();

    // Center & vertical dashed radius
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = P.axis;
    ctx.beginPath();
    ctx.moveTo(loopCx, loopCy);
    ctx.lineTo(loopCx, floorY);
    ctx.stroke();
    ctx.restore();

    // Animated block: 0..0.5 slides K -> L, 0.5..1 pauses & highlights forces at L
    let bx, by;
    const atL = p5State.phase >= 0.52;
    if (!atL) {
      const u = p5State.phase / 0.52;
      const t = u * u; // accelerating down ramp
      const cpX = loopCx - loopR * 1.15;
      const cpY = floorY;
      bx = (1 - t) * (1 - t) * kX + 2 * (1 - t) * t * cpX + t * t * loopCx;
      by = (1 - t) * (1 - t) * kY + 2 * (1 - t) * t * cpY + t * t * floorY;
    } else {
      bx = loopCx;
      by = floorY;
    }

    // Draw block
    ctx.fillStyle = P.w;
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 1.6;
    ctx.fillRect(bx - 9, by - 14, 18, 14);
    ctx.strokeRect(bx - 9, by - 14, 18, 14);

    // At L: draw N (up) and mg (down) vectors
    const fc = 2 * p5State.hRatio;
    const N = 1 + fc;
    drawArrow(ctx, loopCx, floorY - 7, loopCx, floorY - 7 - Math.min(loopR * 1.55, 16 + N * 12), P.v, 2.5, `N=${N.toFixed(1)}mg`);
    drawArrow(ctx, loopCx, floorY - 7, loopCx, floorY + 24, P.a, 2.2, "mg");

    // Labels
    ctx.fillStyle = P.text;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText("K", kX - 16, kY + 4);
    ctx.fillText("L", loopCx - 3, floorY + 15);
    ctx.fillText(`h = ${p5State.hRatio.toFixed(1)}r  ⇒  N_L = mg + 2(h/r)mg = ${N.toFixed(1)}mg`, 12, 20);
  }

  if (p5Els.slider) {
    p5Els.slider.addEventListener("input", (e) => { p5State.hRatio = parseFloat(e.target.value); updateProblem5UI(); });
    p5Els.resetBtn.addEventListener("click", () => {
      p5State.hRatio = 2.0;
      p5Els.slider.value = 2.0;
      updateProblem5UI();
    });
    updateProblem5UI();
  }

  // ---------- Problem 6: Valley K & Hill L Track ----------
  const p6State = { hx: 1.0, phase: 0 };
  const p6Els = {
    canvas: $("p6TrackCanvas"),
    slider: $("p6HxSlider"),
    hxVal: $("p6HxVal"),
    nk: $("p6NK"), nl: $("p6NL"), ratio: $("p6Ratio"),
    resetBtn: $("p6ResetBtn"),
  };

  function updateProblem6UI() {
    if (!p6Els.nk) return;
    // R = 3r at both K and L; hK = hx + 3, hL = hx (in units of r)
    const nk = 1 + (2 * (p6State.hx + 3)) / 3;
    const nl = 1 - (2 * p6State.hx) / 3;
    const ratio = nl > 0.001 ? nk / nl : Infinity;

    p6Els.hxVal.textContent = `${p6State.hx.toFixed(2)} r`;
    p6Els.nk.textContent = Math.abs(p6State.hx - 1.0) < 0.01 ? "3.67 mg (11/3)" : `${nk.toFixed(2)} mg`;
    p6Els.nl.textContent = Math.abs(p6State.hx - 1.0) < 0.01 ? "0.33 mg (1/3)" : `${Math.max(0, nl).toFixed(2)} mg`;
    p6Els.ratio.textContent = Number.isFinite(ratio) ? ratio.toFixed(2) : "Ayrılır!";
  }

  function drawProblem6Track(dt) {
    if (!p6Els.canvas) return;
    const prep = prepCanvas(p6Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    p6State.phase = (p6State.phase + dt * 0.38) % 1;

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const kX = w * 0.36;
    const kY = h * 0.78;
    const lX = w * 0.72;
    const lY = h * 0.42;
    const o1Y = lY;
    const radPx = kY - o1Y; // represents 3r
    const rUnit = radPx / 3;
    const xY = Math.max(22, lY - p6State.hx * rUnit);

    // Dashed O1-L level & X level
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.axis;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, lY);
    ctx.lineTo(w * 0.88, lY);
    ctx.moveTo(w * 0.14, xY);
    ctx.lineTo(kX, xY);
    ctx.moveTo(kX, xY);
    ctx.lineTo(kX, kY);
    ctx.moveTo(lX, lY);
    ctx.lineTo(lX, kY);
    ctx.stroke();
    ctx.restore();

    // Smooth sinusoidal-like valley K -> hill L track
    function trackY(x) {
      if (x < kX) {
        const u = (kX - x) / (kX - w * 0.14);
        return kY - (kY - xY) * Math.pow(u, 1.8);
      }
      const u = (x - kX) / (lX - kX);
      return (kY + lY) * 0.5 + ((kY - lY) * 0.5) * Math.cos(Math.PI * u);
    }

    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let x = w * 0.14; x <= w * 0.88; x += 3) {
      const y = trackY(x);
      if (x === w * 0.14) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Key points X, K, L, O1, O2
    const pts = [
      { x: w * 0.14, y: xY, label: "X", dy: -8 },
      { x: kX, y: kY, label: "K", dy: 15 },
      { x: lX, y: lY, label: "L", dy: -10 },
      { x: kX, y: o1Y, label: "O₁", dy: 12 },
      { x: lX, y: kY, label: "O₂", dy: 14 },
    ];
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    pts.forEach((pt) => {
      ctx.fillStyle = P.ink;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, TWO_PI);
      ctx.fill();
      ctx.fillText(pt.label, pt.x + 5, pt.y + pt.dy);
    });

    // Normal force arrows at K and L
    const nk = 1 + (2 * (p6State.hx + 3)) / 3;
    const nl = Math.max(0, 1 - (2 * p6State.hx) / 3);
    drawArrow(ctx, kX, kY, kX, kY - Math.min(64, nk * 15), P.r, 2.4, "N_K");
    if (nl > 0.05) {
      drawArrow(ctx, lX, lY, lX, lY - Math.max(12, nl * 30), P.w, 2.3, "N_L");
    }

    // Moving block along track
    const bx = w * 0.14 + p6State.phase * (w * 0.72);
    const by = trackY(bx);
    ctx.fillStyle = P.v;
    ctx.beginPath();
    ctx.arc(bx, by - 6, 6.5, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = P.text;
    ctx.fillText(`N_K = ${nk.toFixed(2)}mg, N_L = ${nl.toFixed(2)}mg  ⇒  Oran = ${nl > 0.01 ? (nk / nl).toFixed(1) : "∞"}`, 12, 20);
  }

  if (p6Els.slider) {
    p6Els.slider.addEventListener("input", (e) => { p6State.hx = parseFloat(e.target.value); updateProblem6UI(); });
    p6Els.resetBtn.addEventListener("click", () => {
      p6State.hx = 1.0;
      p6Els.slider.value = 1.0;
      updateProblem6UI();
    });
    updateProblem6UI();
  }

  // ---------- Problem 7: Simple Pendulum K → L ----------
  const p7State = { deg0: 37, m: 2.0, len: 5.0, g: 10, t: 0 };
  const p7Els = {
    canvas: $("p7PendulumCanvas"),
    angSlider: $("p7AngleSlider"), mSlider: $("p7MassSlider"), lenSlider: $("p7LenSlider"),
    angVal: $("p7AngleVal"), mVal: $("p7MassVal"), lenVal: $("p7LenVal"),
    mg: $("p7Mg"), fc: $("p7Fc"), T: $("p7T"),
    resetBtn: $("p7ResetBtn"),
  };

  function updateProblem7UI() {
    if (!p7Els.mg) return;
    const rad = (p7State.deg0 * Math.PI) / 180;
    const cosVal = p7State.deg0 === 37 ? 0.8 : Math.cos(rad);
    const mg = p7State.m * p7State.g;
    const fc = 2 * mg * (1 - cosVal); // mv²/l = 2mg(1 - cosθ)
    const T = mg + fc;

    p7Els.angVal.textContent = `${p7State.deg0}°`;
    p7Els.mVal.textContent = `${p7State.m.toFixed(1)} kg`;
    p7Els.lenVal.textContent = `${p7State.len.toFixed(1)} m`;
    p7Els.mg.textContent = `${mg.toFixed(1)} N`;
    p7Els.fc.textContent = `${fc.toFixed(1)} N`;
    p7Els.T.textContent = `${T.toFixed(1)} N`;
  }

  function drawProblem7Pendulum(dt) {
    if (!p7Els.canvas) return;
    const prep = prepCanvas(p7Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    const rad0 = (p7State.deg0 * Math.PI) / 180;
    const omegaPend = Math.sqrt(p7State.g / Math.max(1, p7State.len)) * 1.1;
    p7State.t += dt;
    const curTheta = rad0 * Math.cos(omegaPend * p7State.t);

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const pivX = w * 0.5;
    const pivY = 26;
    const lenPx = Math.min(h * 0.68, 86 + p7State.len * 11);

    // Ceiling support
    ctx.fillStyle = "rgba(180, 128, 72, 0.45)";
    ctx.fillRect(pivX - 46, pivY - 10, 92, 10);

    // Vertical equilibrium dashed line (to L)
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.axis;
    ctx.beginPath();
    ctx.moveTo(pivX, pivY);
    ctx.lineTo(pivX, pivY + lenPx);
    ctx.stroke();

    // Swing arc from -rad0 to +rad0
    ctx.strokeStyle = P.a;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(pivX, pivY, lenPx, Math.PI * 0.5 - rad0, Math.PI * 0.5 + rad0);
    ctx.stroke();
    ctx.restore();

    // Bob position (K is on left = +curTheta to left)
    const bx = pivX - Math.sin(curTheta) * lenPx;
    const by = pivY + Math.cos(curTheta) * lenPx;

    // String
    ctx.strokeStyle = P.a;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pivX, pivY);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Live tension vector along string & weight downward
    const cos0 = p7State.deg0 === 37 ? 0.8 : Math.cos(rad0);
    const mg = p7State.m * p7State.g;
    const Tmax = mg * (3 - 2 * cos0);
    const curCos = Math.cos(curTheta);
    const curT = mg * (3 * curCos - 2 * cos0);

    const ux = (pivX - bx) / lenPx;
    const uy = (pivY - by) / lenPx;
    drawArrow(ctx, bx, by, bx + ux * Math.min(72, 18 + curT * 1.3), by + uy * Math.min(72, 18 + curT * 1.3), P.v, 2.3, "T");
    drawArrow(ctx, bx, by, bx, by + Math.min(52, 16 + mg * 1.1), P.w, 2.2, "mg");

    // Bob mass
    ctx.fillStyle = P.f;
    ctx.beginPath();
    ctx.arc(bx, by, 8 + p7State.m * 1.1, 0, TWO_PI);
    ctx.fill();

    // Labels K & L
    ctx.fillStyle = P.text;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText("L", pivX + 6, pivY + lenPx + 12);
    ctx.fillText("K", pivX - Math.sin(rad0) * lenPx - 18, pivY + Math.cos(rad0) * lenPx);
    ctx.fillText(`T_L = mg(3 − 2cos${p7State.deg0}°) = ${Tmax.toFixed(1)} N`, 12, h - 10);
  }

  if (p7Els.angSlider) {
    p7Els.angSlider.addEventListener("input", (e) => { p7State.deg0 = parseInt(e.target.value, 10); updateProblem7UI(); });
    p7Els.mSlider.addEventListener("input", (e) => { p7State.m = parseFloat(e.target.value); updateProblem7UI(); });
    p7Els.lenSlider.addEventListener("input", (e) => { p7State.len = parseFloat(e.target.value); updateProblem7UI(); });
    p7Els.resetBtn.addEventListener("click", () => {
      Object.assign(p7State, { deg0: 37, m: 2.0, len: 5.0 });
      p7Els.angSlider.value = 37; p7Els.mSlider.value = 2.0; p7Els.lenSlider.value = 5.0;
      updateProblem7UI();
    });
    updateProblem7UI();
  }

  // ---------- Problem 8: Rolling Wheel Without Slipping ----------
  const p8State = { angleDeg: 30, spin: 0 };
  const p8Els = {
    canvas: $("p8WheelCanvas"),
    slider: $("p8AngleSlider"),
    angleVal: $("p8AngleVal"),
    angleReadout: $("p8AngleReadout"),
    betweenReadout: $("p8BetweenReadout"),
    resReadout: $("p8ResReadout"),
    resetBtn: $("p8ResetBtn"),
  };

  function updateProblem8UI() {
    if (!p8Els.angleVal) return;
    // B is at angleDeg above the left horizontal (180° - angleDeg in standard polar)
    const aRad = (p8State.angleDeg * Math.PI) / 180;
    const vx = -1 - Math.sin(aRad); // v_trans (-1,0) + v_rot (-sin a, -cos a)
    const vy = -Math.cos(aRad);
    const mag = Math.hypot(vx, vy);
    // Angle between v_trans (-1,0) and v_rot (-sin a, -cos a): cos(phi) = sin(a) => phi = acos(sin a)
    const betweenDeg = (Math.acos(Math.max(-1, Math.min(1, Math.sin(aRad)))) * 180) / Math.PI;

    p8Els.angleVal.textContent = `${p8State.angleDeg}°`;
    p8Els.angleReadout.textContent = `${p8State.angleDeg}°`;
    p8Els.betweenReadout.textContent = `${betweenDeg.toFixed(0)}°`;

    let exact = "";
    if (Math.abs(mag - Math.sqrt(3)) < 0.01) exact = " (√3v)";
    else if (Math.abs(mag - 2) < 0.01) exact = " (2v)";
    else if (Math.abs(mag - 1) < 0.01) exact = " (v)";
    else if (Math.abs(mag) < 0.01) exact = " (0)";
    p8Els.resReadout.textContent = `${mag.toFixed(3)} v${exact}`;
  }

  function drawProblem8Wheel(dt) {
    if (!p8Els.canvas) return;
    const prep = prepCanvas(p8Els.canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    const P = getPalette();

    p8State.spin += dt * 1.4; // CCW spin for rolling left

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);

    const groundY = h * 0.84;
    const wheelR = Math.min(w, h) * 0.30;
    const cx = w * 0.56;
    const cy = groundY - wheelR;

    // Ground
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(16, groundY);
    ctx.lineTo(w - 16, groundY);
    ctx.stroke();

    // Tire outer + inner rim
    ctx.save();
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR * 0.70, 0, TWO_PI);
    ctx.fill();

    // Rotating 5 spokes (counter-clockwise)
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 5; i++) {
      const sa = p8State.spin + (i * TWO_PI) / 5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sa) * wheelR * 0.68, cy - Math.sin(sa) * wheelR * 0.68);
      ctx.stroke();
    }
    ctx.restore();

    // Center A & left translation velocity arrow
    drawArrow(ctx, cx, cy, cx - 44, cy, P.a, 2.5, "v");

    // Point B at angleDeg above left horizontal
    const aRad = (p8State.angleDeg * Math.PI) / 180;
    const bx = cx - Math.cos(aRad) * wheelR;
    const by = cy - Math.sin(aRad) * wheelR;

    // Dashed left axis & radius AB
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = P.w;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - wheelR - 14, cy);
    ctx.moveTo(cx, cy);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();

    // Vectors at B: v_trans (left), v_rot (CCW tangent), and resultant v_B
    const vPx = 46;
    const rtx = -Math.sin(aRad) * vPx;
    const rty = Math.cos(aRad) * vPx; // canvas +y is down!
    drawArrow(ctx, bx, by, bx - vPx, by, P.r, 2.2, "v_öt");
    drawArrow(ctx, bx, by, bx + rtx, by + rty, P.w, 2.2, "v_dön");
    drawArrow(ctx, bx, by, bx - vPx + rtx, by + rty, P.v, 2.8, "v_B");

    // Point B marker
    ctx.fillStyle = P.v;
    ctx.beginPath();
    ctx.arc(bx, by, 5.5, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = P.text;
    ctx.font = "700 11px 'JetBrains Mono', monospace";
    ctx.fillText("A", cx + 6, cy + 12);
    ctx.fillText("B", bx + 8, by - 6);
    ctx.fillText(`← Sola kaymadan yuvarlanma (α = ${p8State.angleDeg}°)`, 12, 20);
  }

  if (p8Els.slider) {
    p8Els.slider.addEventListener("input", (e) => { p8State.angleDeg = parseInt(e.target.value, 10); updateProblem8UI(); });
    p8Els.resetBtn.addEventListener("click", () => {
      p8State.angleDeg = 30;
      p8Els.slider.value = 30;
      updateProblem8UI();
    });
    updateProblem8UI();
  }

  // Interactive multiple-choice handler for all problem cards
  document.querySelectorAll(".choice-grid").forEach((grid) => {
    const correct = grid.dataset.answer;
    const explanation = grid.dataset.explanation || "";
    const card = grid.closest(".problem-card");
    const feedback = card ? card.querySelector(".choice-feedback") : null;

    grid.addEventListener("click", (e) => {
      const btn = e.target.closest(".choice-btn");
      if (!btn) return;
      grid.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("is-correct", "is-wrong"));
      const picked = btn.dataset.choice;
      if (picked === correct) {
        btn.classList.add("is-correct");
        if (feedback) {
          feedback.innerHTML = `Tebrikler! <strong>${correct}</strong> şıkkı doğru${explanation ? ` (${explanation})` : ""}.`;
        }
      } else {
        btn.classList.add("is-wrong");
        const rightBtn = grid.querySelector(`[data-choice="${correct}"]`);
        if (rightBtn) rightBtn.classList.add("is-correct");
        if (feedback) {
          feedback.innerHTML = `<strong>${picked}</strong> şıkkı yanlış. Doğru cevap <strong>${correct}</strong>${explanation ? ` (${explanation})` : ""} &mdash; aşağıdaki çözümü inceleyin.`;
        }
      }
    });
  });

  // ---------- Initialize ----------
  syncSlidersFromState();
  loadCustomCards().forEach(renderCustomCard);
  requestAnimationFrame(tick);
})();

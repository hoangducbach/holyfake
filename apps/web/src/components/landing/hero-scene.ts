/**
 * The hero's canvas: a candle chart that plays pump → "HOLY…" → Real pump or Fake pump in a loop,
 * with Solana-world coins drifting behind it and orbiting it in 3D. Plain 2D canvas with a
 * hand-rolled perspective (scale and draw order by depth); no library.
 *
 * Cheap by construction: one requestAnimationFrame loop that runs only while the hero is on screen
 * and the tab is visible; device pixels capped at 2x; coin faces pre-rendered to sprites; layout is
 * read only on resize. With `prefers-reduced-motion`, one still frame is drawn and nothing moves.
 * Colours come from the theme's CSS variables and are re-read when the theme changes.
 */

import { canvasVars } from "./palette";

export type SceneText = {
  target: string;
  touched: string;
  holy: string;
  real: string;
  fake: string;
  change: (pct: number) => string;
};

type Palette = {
  bg: string;
  surface: string;
  border: string;
  fg: string;
  muted: string;
  success: string;
  successFg: string;
  danger: string;
  dangerFg: string;
  warning: string;
  warningFg: string;
  violet: string;
  teal: string;
  font: string;
};

type Rect = { x: number; y: number; w: number; h: number };

type Candle = { o: number; h: number; l: number; c: number; start: number; dur: number };

type Verdict = "hold" | "fake";

type Spark = { angle: number; speed: number; size: number; spin: number; color: number };

type Script = {
  verdict: Verdict;
  candles: Candle[];
  touchIndex: number;
  /** When the touching candle closes. */
  touchAt: number;
  /** When the last candle closes and the verdict lands. */
  end: number;
  /** Loop length. */
  total: number;
  sparks: Spark[];
};

/** Prices are relative to the opening price, so +50% is 1.5. */
const OPEN = 1;
const TARGET = 1.5;
const Y_MIN = 0.86;
const Y_MAX = 1.84;

const LEAD_IN = 0.4;
const VERDICT_HOLD = 2.6;
const FADE = 0.6;

const CALM = [1.0, 1.02, 0.99, 1.03, 1.01, 1.04, 1.02, 1.05, 1.06];
const PUMP = [1.14, 1.25, 1.42, 1.6];
const TOP = [1.66, 1.57, 1.63];
const ENDING: Record<Verdict, number[]> = {
  hold: [1.6, 1.68, 1.63, 1.71, 1.66],
  fake: [1.52, 1.37, 1.22, 1.12, 1.05],
};
/** The pump candle whose wick pokes above the target but closes under it: a wick never counts. */
const WICK_TEASE = CALM.length + 2;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeScript(verdict: Verdict, seed: number): Script {
  const rand = mulberry32(seed);
  const phases: [number[], number][] = [
    [CALM, 0.18],
    [PUMP, 0.42],
    [TOP, 0.3],
    [ENDING[verdict], 0.36],
  ];
  const candles: Candle[] = [];
  let prev = 0.99;
  let at = LEAD_IN;
  for (const [closes, dur] of phases) {
    for (const c of closes) {
      const o = prev;
      const index = candles.length;
      const h = index === WICK_TEASE ? TARGET + 0.04 : Math.max(o, c) + 0.006 + rand() * 0.03;
      const l = Math.min(o, c) - 0.006 - rand() * 0.03;
      candles.push({ o, h, l, c, start: at, dur });
      at += dur;
      prev = c;
    }
  }
  const touchIndex = candles.findIndex((k) => k.c >= TARGET);
  const touching = candles[touchIndex];
  const touchAt = touching ? touching.start + touching.dur : at;
  const sparks: Spark[] = Array.from({ length: 30 }, (_, i) => ({
    angle: -Math.PI / 2 + (rand() - 0.5) * Math.PI * 1.5,
    speed: 140 + rand() * 260,
    size: 3 + rand() * 5,
    spin: (rand() - 0.5) * 14,
    color: i % 4,
  }));
  return {
    verdict,
    candles,
    touchIndex,
    touchAt,
    end: at,
    total: at + VERDICT_HOLD + FADE,
    sparks,
  };
}

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};

function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim() || "gray";
  return {
    bg: v("--background"),
    surface: v("--surface"),
    border: v("--border"),
    fg: v("--foreground"),
    muted: v("--muted"),
    success: v("--success"),
    successFg: v("--success-foreground"),
    danger: v("--danger"),
    dangerFg: v("--danger-foreground"),
    warning: v("--warning"),
    warningFg: v("--warning-foreground"),
    violet: v(canvasVars.violet),
    teal: v(canvasVars.teal),
    font: css.fontFamily || "sans-serif",
  };
}

// ---------------------------------------------------------------------------------------------
// Coins

/** sol, usd, pump, dump, candle */
const KINDS = 5;
const SPRITE = 128;

type Sprites = { face: HTMLCanvasElement[]; rim: HTMLCanvasElement[]; back: HTMLCanvasElement[] };

function sprite(draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = SPRITE;
  c.height = SPRITE;
  const g = c.getContext("2d");
  if (g) draw(g);
  return c;
}

function makeSprites(p: Palette): Sprites {
  const mid = SPRITE / 2;
  const r = mid - 2;
  const fill = [p.surface, p.teal, p.success, p.danger, p.warning];
  const edge = [p.violet, p.teal, p.success, p.danger, p.warning];
  const ink = p.bg;

  const disc = (g: CanvasRenderingContext2D, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(mid, mid, r, 0, Math.PI * 2);
    g.fill();
  };
  const ring = (g: CanvasRenderingContext2D, color: string, alpha: number) => {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(mid, mid, r - 12, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  };
  const shade = (g: CanvasRenderingContext2D, alpha: number) => {
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = `rgba(0,0,0,${alpha})`;
    g.fillRect(0, 0, SPRITE, SPRITE);
    g.globalCompositeOperation = "source-over";
  };
  const bars = (g: CanvasRenderingContext2D) => {
    // The three-bar mark, drawn on a 32-unit grid like the SVG in marks.tsx.
    const s = 2.6;
    const ox = mid - 16 * s;
    const oy = mid - 16 * s;
    const bar = (pts: number[], color: string) => {
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const x = ox + (pts[i] ?? 0) * s;
        const y = oy + (pts[i + 1] ?? 0) * s;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
    };
    bar([8, 5, 28, 5, 24, 10, 4, 10], p.teal);
    bar([4, 13.5, 24, 13.5, 28, 18.5, 8, 18.5], p.violet);
    bar([8, 22, 28, 22, 24, 27, 4, 27], p.violet);
  };
  const arrow = (g: CanvasRenderingContext2D, up: boolean) => {
    const d = up ? -1 : 1;
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(mid, mid + d * 34);
    g.lineTo(mid + 28, mid + d * 2);
    g.lineTo(mid + 11, mid + d * 2);
    g.lineTo(mid + 11, mid - d * 32);
    g.lineTo(mid - 11, mid - d * 32);
    g.lineTo(mid - 11, mid + d * 2);
    g.lineTo(mid - 28, mid + d * 2);
    g.closePath();
    g.fill();
  };
  const candle = (g: CanvasRenderingContext2D) => {
    g.fillStyle = ink;
    g.fillRect(mid - 3, mid - 40, 6, 80);
    g.fillRect(mid - 15, mid - 24, 30, 46);
  };
  const dollar = (g: CanvasRenderingContext2D) => {
    g.fillStyle = ink;
    g.font = `700 76px ${p.font}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("$", mid, mid + 4);
  };
  const emblem = [
    bars,
    dollar,
    (g: CanvasRenderingContext2D) => arrow(g, true),
    (g: CanvasRenderingContext2D) => arrow(g, false),
    candle,
  ];

  const face: HTMLCanvasElement[] = [];
  const rim: HTMLCanvasElement[] = [];
  const back: HTMLCanvasElement[] = [];
  for (let k = 0; k < KINDS; k++) {
    const f = fill[k] ?? p.surface;
    const e = edge[k] ?? p.border;
    const draw = emblem[k];
    face.push(
      sprite((g) => {
        disc(g, f);
        ring(g, k === 0 ? p.violet : ink, k === 0 ? 0.9 : 0.25);
        draw?.(g);
      }),
    );
    rim.push(
      sprite((g) => {
        disc(g, e);
        shade(g, 0.45);
      }),
    );
    back.push(
      sprite((g) => {
        disc(g, e);
        shade(g, 0.2);
        ring(g, ink, 0.3);
      }),
    );
  }
  return { face, rim, back };
}

function drawCoin(
  ctx: CanvasRenderingContext2D,
  sprites: Sprites,
  kind: number,
  x: number,
  y: number,
  size: number,
  spin: number,
  alpha: number,
) {
  const cos = Math.cos(spin);
  const w = Math.max(Math.abs(cos), 0.07) * size;
  const edge = Math.sin(spin) * size * 0.09;
  const rim = sprites.rim[kind];
  const top = cos >= 0 ? sprites.face[kind] : sprites.back[kind];
  if (!rim || !top) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(rim, x - w / 2 + edge, y - size / 2, w, size);
  ctx.drawImage(rim, x - w / 2 + edge / 2, y - size / 2, w, size);
  ctx.drawImage(top, x - w / 2, y - size / 2, w, size);
}

type FarCoin = { kind: number; x: number; y: number; z: number; spin: number; spinSpeed: number };

function makeFarCoins(count: number): FarCoin[] {
  const rand = mulberry32(42);
  return Array.from({ length: count }, (_, i) => ({
    kind: i % KINDS,
    x: rand(),
    y: rand(),
    z: 1.6 + rand() * 1.6,
    spin: rand() * Math.PI * 2,
    spinSpeed: 0.6 + rand() * 1.4,
  }));
}

const ORBIT = 7;
const ORBIT_KINDS = [0, 2, 1, 4, 0, 3, 1];

// ---------------------------------------------------------------------------------------------
// The scene

export function startHeroScene(
  canvas: HTMLCanvasElement,
  section: HTMLElement,
  stage: HTMLElement,
  text: SceneText,
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let palette = readPalette(canvas);
  let sprites = makeSprites(palette);
  const scripts = [makeScript("fake", 7), makeScript("hold", 11)];
  const cycle = scripts[0]?.total ?? 10;
  const far = makeFarCoins(14);
  const orbitOrder = Array.from({ length: ORBIT }, (_, i) => i);
  const orbitDepth = new Float32Array(ORBIT);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let chart: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let onScreen = false;
  let raf = 0;
  let last = 0;
  let time = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const running = () => onScreen && !document.hidden && !reduce.matches;

  /** A still frame for reduced motion: the whole fake-pump story, verdict stamped. */
  const stillTime = () => (scripts[0]?.end ?? 0) + 1.2;

  function measure() {
    const s = section.getBoundingClientRect();
    const st = stage.getBoundingClientRect();
    width = s.width;
    height = s.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    chart = { x: st.left - s.left, y: st.top - s.top, w: st.width, h: st.height };
    if (!running()) draw(reduce.matches ? stillTime() : time);
  }

  function step(dt: number) {
    time += dt;
    const ease = Math.min(1, dt * 4);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;
    for (const c of far) {
      c.y -= (dt * 0.035) / c.z;
      if (c.y < -0.08) c.y += 1.16;
      c.spin += dt * c.spinSpeed;
    }
  }

  function drawFar(g: CanvasRenderingContext2D) {
    const base = Math.min(Math.max(width, 320), 1440) * 0.045;
    for (const c of far) {
      const size = base / c.z;
      const x = c.x * width + (pointer.x * 36) / c.z;
      const y = c.y * height + (pointer.y * 24) / c.z;
      drawCoin(g, sprites, c.kind, x, y, size, c.spin, 0.55 / c.z);
    }
  }

  function drawOrbit(g: CanvasRenderingContext2D, t: number, behind: boolean) {
    const cx = chart.x + chart.w / 2;
    const cy = chart.y + chart.h / 2;
    const rx = chart.w * 0.6;
    const ry = chart.h * 0.6 * (1 + pointer.y * 0.2);
    const yaw = pointer.x * 0.5 + Math.sin(t * 0.3) * 0.15;
    const base = Math.min(chart.w, chart.h) * 0.13;
    for (let i = 0; i < ORBIT; i++) {
      orbitDepth[i] = Math.sin(t * 0.4 + (i * Math.PI * 2) / ORBIT + yaw);
    }
    orbitOrder.sort((a, b) => (orbitDepth[b] ?? 0) - (orbitDepth[a] ?? 0));
    for (const i of orbitOrder) {
      const z = orbitDepth[i] ?? 0;
      if (behind !== z > 0) continue;
      const a = t * 0.4 + (i * Math.PI * 2) / ORBIT + yaw;
      const persp = 1 / (1 + z * 0.4);
      const x = cx + Math.cos(a) * rx * persp;
      const y = cy - z * ry * persp + Math.sin(t * 1.3 + i) * 6;
      const spin = t * (1.2 + (i % 3) * 0.4) + i;
      drawCoin(g, sprites, ORBIT_KINDS[i] ?? 0, x, y, base * persp, spin, behind ? 0.7 : 1);
    }
  }

  function pill(
    g: CanvasRenderingContext2D,
    label: string,
    x: number,
    y: number,
    fill: string,
    ink: string,
    size: number,
    align: "left" | "center",
  ) {
    g.font = `600 ${size}px ${palette.font}`;
    const w = g.measureText(label).width + size * 1.2;
    const h = size * 1.8;
    const left = align === "center" ? x - w / 2 : x;
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(left, y - h / 2, w, h, h / 2);
    g.fill();
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, left + w / 2, y + 1);
  }

  function drawChart(g: CanvasRenderingContext2D, script: Script, lt: number) {
    const p = palette;
    const shiftX = pointer.x * 8;
    const shiftY = pointer.y * 6;
    const touchAge = lt - script.touchAt;
    const shake = touchAge >= 0 ? Math.sin(touchAge * 70) * 7 * Math.exp(-touchAge * 7) : 0;
    const r = { x: chart.x + shiftX + shake, y: chart.y + shiftY, w: chart.w, h: chart.h };

    // Panel.
    g.globalAlpha = 0.94;
    g.fillStyle = p.surface;
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, 20);
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = p.border;
    g.lineWidth = 1;
    g.stroke();

    const pad = Math.max(14, r.w * 0.04);
    const tagRoom = Math.max(52, r.w * 0.12);
    const plot = {
      x: r.x + pad,
      y: r.y + pad * 1.6,
      w: r.w - pad * 2 - tagRoom,
      h: r.h - pad * 2.6,
    };
    const yOf = (v: number) => plot.y + ((Y_MAX - v) / (Y_MAX - Y_MIN)) * plot.h;
    const n = script.candles.length;
    const slot = plot.w / n;
    const xOf = (i: number) => plot.x + slot * (i + 0.5);
    const small = Math.max(11, Math.min(14, r.w * 0.026));

    // Grid and the opening line.
    g.strokeStyle = p.border;
    g.lineWidth = 1;
    g.globalAlpha = 0.6;
    for (let i = 1; i < 4; i++) {
      const y = plot.y + (plot.h * i) / 4;
      g.beginPath();
      g.moveTo(plot.x, y);
      g.lineTo(plot.x + plot.w, y);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.setLineDash([2, 5]);
    g.strokeStyle = p.muted;
    g.beginPath();
    g.moveTo(plot.x, yOf(OPEN));
    g.lineTo(plot.x + plot.w, yOf(OPEN));
    g.stroke();

    // Target line: quiet until touched, then it flashes.
    const touched = touchAge >= 0;
    const flash = touched ? Math.exp(-touchAge * 3) : 0;
    g.setLineDash([8, 6]);
    g.strokeStyle = touched ? p.warning : p.muted;
    g.lineWidth = 2 + flash * 4;
    g.beginPath();
    g.moveTo(plot.x, yOf(TARGET));
    g.lineTo(plot.x + plot.w + tagRoom * 0.2, yOf(TARGET));
    g.stroke();
    g.setLineDash([]);
    g.font = `600 ${small}px ${p.font}`;
    g.fillStyle = touched ? p.warning : p.muted;
    g.textAlign = "left";
    g.textBaseline = "bottom";
    g.fillText(text.target, plot.x, yOf(TARGET) - 6);

    // Everything below fades out at the end of the loop.
    const fadeAt = script.end + VERDICT_HOLD;
    const fade = 1 - clamp01((lt - fadeAt) / FADE);
    g.globalAlpha = fade;

    // Candles.
    const bodyW = Math.max(3, slot * 0.62);
    let current = OPEN;
    let shown = -1;
    for (let i = 0; i < n; i++) {
      const k = script.candles[i];
      if (!k || lt < k.start) break;
      const prog = clamp01((lt - k.start) / k.dur);
      const c = k.o + (k.c - k.o) * easeOutCubic(prog);
      const hi = Math.max(k.o, c) + (k.h - Math.max(k.o, k.c)) * prog;
      const lo = Math.min(k.o, c) - (Math.min(k.o, k.c) - k.l) * prog;
      const x = xOf(i);
      g.fillStyle = c >= k.o ? p.success : p.danger;
      g.fillRect(x - 1, yOf(hi), 2, Math.max(1, yOf(lo) - yOf(hi)));
      const top = yOf(Math.max(k.o, c));
      g.fillRect(x - bodyW / 2, top, bodyW, Math.max(2, yOf(Math.min(k.o, c)) - top));
      current = c;
      shown = i;
    }

    // Price tag on the right edge.
    if (shown >= 0) {
      const above = current >= TARGET;
      const fill = above ? p.success : touched ? p.danger : p.border;
      const ink = above ? p.successFg : touched ? p.dangerFg : p.fg;
      pill(
        g,
        text.change((current - OPEN) * 100),
        plot.x + plot.w + 6,
        yOf(current),
        fill,
        ink,
        small,
        "left",
      );
    }

    // Touched: a marker on the candle that closed at the target, and confetti from it.
    const tk = script.candles[script.touchIndex];
    if (touched && tk) {
      const tx = xOf(script.touchIndex);
      const ty = yOf(tk.c);
      if (touchAge < 1.6) {
        const sparkColors = [p.success, p.warning, p.violet, p.teal];
        for (const s of script.sparks) {
          const age = touchAge;
          const sx = tx + Math.cos(s.angle) * s.speed * age;
          const sy = ty + Math.sin(s.angle) * s.speed * age + 300 * age * age;
          g.globalAlpha = fade * (1 - age / 1.6);
          g.fillStyle = sparkColors[s.color] ?? p.warning;
          g.save();
          g.translate(sx, sy);
          g.rotate(s.spin * age);
          g.fillRect(-s.size / 2, -s.size / 4, s.size, s.size / 2);
          g.restore();
        }
        g.globalAlpha = fade;
      }
      const ring = clamp01(touchAge / 0.6);
      if (ring < 1) {
        g.globalAlpha = fade * (1 - ring);
        g.strokeStyle = p.warning;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(tx, ty, 6 + ring * 40, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = fade;
      }
      pill(g, text.touched, tx, ty - small * 2.2, p.warning, p.warningFg, small, "center");
    }

    // HOLY…: pops when the target is touched, gone when the verdict lands.
    if (touched && lt < script.end) {
      const pop = easeOutBack(clamp01(touchAge / 0.45));
      const out = clamp01((script.end - lt) / 0.25);
      const size = Math.min(r.w * 0.15, 80);
      g.save();
      g.globalAlpha = fade * out;
      // Upper left: empty while the calm candles sit low and the pump runs up the middle.
      g.translate(plot.x + plot.w * 0.32, plot.y + plot.h * 0.12);
      g.rotate(-0.1);
      g.scale(pop, pop);
      g.font = `700 ${size}px ${p.font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = size * 0.14;
      g.strokeStyle = p.bg;
      g.strokeText(text.holy, 0, 0);
      g.fillStyle = p.warning;
      g.fillText(text.holy, 0, 0);
      g.restore();
    }

    // The verdict, stamped.
    if (lt >= script.end) {
      const age = lt - script.end;
      const t = easeOutCubic(clamp01(age / 0.35));
      const real = script.verdict === "hold";
      const color = real ? p.success : p.danger;
      const label = real ? text.real : text.fake;
      const size = Math.min(r.w * 0.11, 52);
      g.save();
      g.globalAlpha = fade * t;
      g.translate(plot.x + plot.w * 0.42, plot.y + plot.h * 0.6);
      g.rotate(-0.14);
      const s = 1.8 - 0.8 * t;
      g.scale(s, s);
      g.font = `700 ${size}px ${p.font}`;
      const w = g.measureText(label).width + size * 0.9;
      const h = size * 1.5;
      g.fillStyle = p.surface;
      g.strokeStyle = color;
      g.lineWidth = Math.max(3, size * 0.09);
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, size * 0.3);
      g.fill();
      g.stroke();
      g.fillStyle = color;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, 0, size * 0.05);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function draw(t: number) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (chart.w < 10) return;
    const loop = Math.floor(t / cycle);
    const script = scripts[loop % scripts.length];
    if (!script) return;
    const lt = t - loop * cycle;
    drawFar(ctx);
    drawOrbit(ctx, t, true);
    ctx.globalAlpha = 1;
    drawChart(ctx, script, lt);
    drawOrbit(ctx, t, false);
    ctx.globalAlpha = 1;
  }

  function frame(now: number) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    step(dt);
    draw(time);
    if (running()) raf = requestAnimationFrame(frame);
  }

  /** Start or stop the loop to match visibility; draw a still frame when motion is reduced. */
  function sync() {
    if (running()) {
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
      return;
    }
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (reduce.matches) draw(stillTime());
  }

  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(section);
  resizeObserver.observe(stage);

  const intersection = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    sync();
  });
  intersection.observe(section);

  const repaint = () => {
    palette = readPalette(canvas);
    sprites = makeSprites(palette);
    if (!running()) draw(reduce.matches ? stillTime() : time);
  };
  const themeObserver = new MutationObserver(repaint);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "style"],
  });
  let alive = true;
  document.fonts?.ready.then(() => {
    if (alive) repaint();
  });

  const onPointer = (e: PointerEvent) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("visibilitychange", sync);
  reduce.addEventListener("change", sync);

  measure();
  sync();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    themeObserver.disconnect();
    window.removeEventListener("pointermove", onPointer);
    document.removeEventListener("visibilitychange", sync);
    reduce.removeEventListener("change", sync);
  };
}

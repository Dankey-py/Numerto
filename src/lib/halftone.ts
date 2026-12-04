// Halftone "printed photo" cut-outs, drawn procedurally: a grayscale figure is rendered off-screen,
// then re-printed as a rotated dot screen. All figures are original drawings made from canvas paths.

export type Figure = 'dicey' | 'penny' | 'combo' | 'abacus' | 'dial' | 'n1' | 'n2' | 'n3' | 'n4' | 'lock';

type Ctx = CanvasRenderingContext2D;
const gray = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

function radial(c: Ctx, x: number, y: number, r: number, stops: [number, number][], fx = x, fy = y) {
  const g = c.createRadialGradient(fx, fy, r * 0.05, x, y, r);
  for (const [o, v] of stops) g.addColorStop(o, gray(v));
  return g;
}

function linear(c: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, number][]) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [o, v] of stops) g.addColorStop(o, gray(v));
  return g;
}

function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

function poly(c: Ctx, pts: number[][], fill: string | CanvasGradient) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

function eye(c: Ctx, x: number, y: number, r: number, look = 0.25, slit = false) {
  ellipse(c, x, y, r, r * 1.05, gray(250));
  if (slit) ellipse(c, x + r * look, y, r * 0.22, r * 0.8, gray(10));
  else ellipse(c, x + r * look, y + r * 0.1, r * 0.55, r * 0.6, gray(12));
  ellipse(c, x + r * (look - 0.18), y - r * 0.3, r * 0.2, r * 0.2, gray(255));
}

const DRAW: Record<Figure, (c: Ctx, S: number, rot: number) => void> = {
  dicey(c, S) {
    const cx = S * 0.5, cy = S * 0.5, a = S * 0.3, k = 0.866;
    // legs
    roundRect(c, cx - a * 0.55, cy + a * 0.85, a * 0.22, a * 0.45, a * 0.08, gray(40));
    roundRect(c, cx + a * 0.3, cy + a * 0.85, a * 0.22, a * 0.45, a * 0.08, gray(40));
    // horns
    poly(c, [[cx - a * 0.55, cy - a * 0.62], [cx - a * 0.75, cy - a * 1.15], [cx - a * 0.3, cy - a * 0.78]], gray(50));
    poly(c, [[cx + a * 0.55, cy - a * 0.62], [cx + a * 0.75, cy - a * 1.15], [cx + a * 0.3, cy - a * 0.78]], gray(50));
    const top = [[cx, cy - a], [cx + a * k, cy - a / 2], [cx, cy], [cx - a * k, cy - a / 2]];
    const left = [[cx - a * k, cy - a / 2], [cx, cy], [cx, cy + a], [cx - a * k, cy + a / 2]];
    const right = [[cx, cy], [cx + a * k, cy - a / 2], [cx + a * k, cy + a / 2], [cx, cy + a]];
    poly(c, top, linear(c, cx - a, cy - a, cx + a, cy, [[0, 245], [1, 205]]));
    poly(c, left, linear(c, cx - a, cy, cx, cy + a, [[0, 200], [1, 150]]));
    poly(c, right, linear(c, cx, cy, cx + a, cy + a, [[0, 130], [1, 70]]));
    // pips on top and right faces
    const pip = (x: number, y: number, r: number, v = 25) => ellipse(c, x, y, r, r * 0.6, gray(v));
    pip(cx - a * 0.4, cy - a * 0.5, a * 0.1);
    pip(cx, cy - a * 0.5, a * 0.1);
    pip(cx + a * 0.4, cy - a * 0.5, a * 0.1);
    ellipse(c, cx + a * 0.3, cy + a * 0.05, a * 0.07, a * 0.11, gray(20), -0.5);
    ellipse(c, cx + a * 0.6, cy + a * 0.45, a * 0.07, a * 0.11, gray(20), -0.5);
    // face on the left face
    eye(c, cx - a * 0.62, cy + a * 0.08, a * 0.14, 0.35);
    eye(c, cx - a * 0.26, cy + a * 0.28, a * 0.14, 0.35);
    c.beginPath();
    c.moveTo(cx - a * 0.72, cy + a * 0.42);
    c.quadraticCurveTo(cx - a * 0.45, cy + a * 0.85, cx - a * 0.12, cy + a * 0.62);
    c.lineTo(cx - a * 0.16, cy + a * 0.5);
    c.quadraticCurveTo(cx - a * 0.45, cy + a * 0.62, cx - a * 0.68, cy + a * 0.32);
    c.closePath();
    c.fillStyle = gray(25);
    c.fill();
    poly(c, [[cx - a * 0.6, cy + a * 0.43], [cx - a * 0.52, cy + a * 0.55], [cx - a * 0.46, cy + a * 0.47]], gray(250));
    poly(c, [[cx - a * 0.36, cy + a * 0.53], [cx - a * 0.3, cy + a * 0.64], [cx - a * 0.24, cy + a * 0.55]], gray(250));
  },

  penny(c, S) {
    const cx = S * 0.5, cy = S * 0.55, r = S * 0.3;
    // ears
    poly(c, [[cx - r * 0.95, cy - r * 0.35], [cx - r * 0.8, cy - r * 1.15], [cx - r * 0.25, cy - r * 0.75]], gray(70));
    poly(c, [[cx + r * 0.95, cy - r * 0.35], [cx + r * 0.8, cy - r * 1.15], [cx + r * 0.25, cy - r * 0.75]], gray(70));
    poly(c, [[cx - r * 0.82, cy - r * 0.45], [cx - r * 0.75, cy - r * 0.95], [cx - r * 0.42, cy - r * 0.72]], gray(205));
    poly(c, [[cx + r * 0.82, cy - r * 0.45], [cx + r * 0.75, cy - r * 0.95], [cx + r * 0.42, cy - r * 0.72]], gray(205));
    // head + cheek fluff
    poly(c, [[cx - r * 1.12, cy + r * 0.25], [cx - r * 0.7, cy - r * 0.1], [cx - r * 0.6, cy + r * 0.55]], gray(150));
    poly(c, [[cx + r * 1.12, cy + r * 0.25], [cx + r * 0.7, cy - r * 0.1], [cx + r * 0.6, cy + r * 0.55]], gray(120));
    ellipse(c, cx, cy, r, r * 0.88, radial(c, cx, cy, r * 1.1, [[0, 200], [0.7, 150], [1, 95]], cx - r * 0.3, cy - r * 0.4));
    // forehead stripe
    poly(c, [[cx - r * 0.12, cy - r * 0.86], [cx + r * 0.12, cy - r * 0.86], [cx + r * 0.05, cy - r * 0.25], [cx - r * 0.05, cy - r * 0.25]], gray(60));
    // mask
    c.beginPath();
    c.moveTo(cx - r * 0.98, cy - r * 0.05);
    c.bezierCurveTo(cx - r * 0.7, cy - r * 0.45, cx - r * 0.2, cy - r * 0.35, cx, cy - r * 0.12);
    c.bezierCurveTo(cx + r * 0.2, cy - r * 0.35, cx + r * 0.7, cy - r * 0.45, cx + r * 0.98, cy - r * 0.05);
    c.bezierCurveTo(cx + r * 0.75, cy + r * 0.28, cx + r * 0.25, cy + r * 0.22, cx, cy + r * 0.12);
    c.bezierCurveTo(cx - r * 0.25, cy + r * 0.22, cx - r * 0.75, cy + r * 0.28, cx - r * 0.98, cy - r * 0.05);
    c.fillStyle = gray(22);
    c.fill();
    eye(c, cx - r * 0.45, cy - r * 0.05, r * 0.17, 0.2);
    eye(c, cx + r * 0.45, cy - r * 0.05, r * 0.17, 0.2);
    // muzzle + nose + mouth
    ellipse(c, cx, cy + r * 0.48, r * 0.42, r * 0.32, gray(238));
    ellipse(c, cx, cy + r * 0.32, r * 0.13, r * 0.09, gray(15));
    c.strokeStyle = gray(30);
    c.lineWidth = r * 0.04;
    c.beginPath();
    c.moveTo(cx, cy + r * 0.4);
    c.quadraticCurveTo(cx - r * 0.08, cy + r * 0.58, cx - r * 0.18, cy + r * 0.52);
    c.moveTo(cx, cy + r * 0.4);
    c.quadraticCurveTo(cx + r * 0.08, cy + r * 0.58, cx + r * 0.18, cy + r * 0.52);
    c.stroke();
  },

  combo(c, S) {
    const cx = S * 0.5, cy = S * 0.57, r = S * 0.29;
    // ears
    poly(c, [[cx - r * 0.95, cy - r * 0.2], [cx - r * 0.85, cy - r * 1.2], [cx - r * 0.2, cy - r * 0.78]], gray(70));
    poly(c, [[cx + r * 0.95, cy - r * 0.2], [cx + r * 0.85, cy - r * 1.2], [cx + r * 0.2, cy - r * 0.78]], gray(55));
    poly(c, [[cx - r * 0.82, cy - r * 0.35], [cx - r * 0.78, cy - r * 0.98], [cx - r * 0.42, cy - r * 0.75]], gray(170));
    // head
    ellipse(c, cx, cy, r * 1.02, r * 0.9, radial(c, cx, cy, r * 1.15, [[0, 150], [0.6, 105], [1, 55]], cx - r * 0.35, cy - r * 0.45));
    // flat cap
    ellipse(c, cx - r * 0.1, cy - r * 0.78, r * 0.85, r * 0.3, radial(c, cx - r * 0.1, cy - r * 0.78, r * 0.9, [[0, 120], [1, 45]], cx - r * 0.4, cy - r));
    roundRect(c, cx - r * 0.95, cy - r * 0.72, r * 1.7, r * 0.12, r * 0.05, gray(30));
    // burglar mask band
    roundRect(c, cx - r * 1.0, cy - r * 0.32, r * 2.0, r * 0.42, r * 0.2, gray(18));
    eye(c, cx - r * 0.42, cy - r * 0.1, r * 0.17, 0.05, true);
    eye(c, cx + r * 0.42, cy - r * 0.1, r * 0.17, 0.05, true);
    // monocle + chain
    c.strokeStyle = gray(245);
    c.lineWidth = r * 0.07;
    c.beginPath();
    c.arc(cx + r * 0.42, cy - r * 0.1, r * 0.29, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = r * 0.03;
    c.beginPath();
    c.moveTo(cx + r * 0.68, cy + r * 0.05);
    c.bezierCurveTo(cx + r * 0.95, cy + r * 0.5, cx + r * 0.8, cy + r * 0.9, cx + r * 0.55, cy + r * 1.05);
    c.stroke();
    // muzzle, nose, whiskers
    ellipse(c, cx, cy + r * 0.45, r * 0.36, r * 0.26, gray(205));
    poly(c, [[cx - r * 0.1, cy + r * 0.3], [cx + r * 0.1, cy + r * 0.3], [cx, cy + r * 0.42]], gray(25));
    c.strokeStyle = gray(235);
    c.lineWidth = r * 0.025;
    c.beginPath();
    for (const s of [-1, 1]) {
      c.moveTo(cx + s * r * 0.3, cy + r * 0.45);
      c.lineTo(cx + s * r * 1.1, cy + r * 0.32);
      c.moveTo(cx + s * r * 0.3, cy + r * 0.52);
      c.lineTo(cx + s * r * 1.1, cy + r * 0.58);
    }
    c.stroke();
  },

  abacus(c, S) {
    const cx = S * 0.5, cy = S * 0.55, w = S * 0.56, h = S * 0.6;
    // antenna
    c.strokeStyle = gray(60);
    c.lineWidth = S * 0.018;
    c.beginPath();
    c.moveTo(cx, cy - h * 0.5);
    c.lineTo(cx, cy - h * 0.72);
    c.stroke();
    ellipse(c, cx, cy - h * 0.75, S * 0.035, S * 0.035, radial(c, cx, cy - h * 0.75, S * 0.04, [[0, 250], [1, 70]], cx - S * 0.01, cy - h * 0.77));
    // bolts
    ellipse(c, cx - w * 0.56, cy, S * 0.035, S * 0.05, gray(80));
    ellipse(c, cx + w * 0.56, cy, S * 0.035, S * 0.05, gray(60));
    // head
    roundRect(c, cx - w / 2, cy - h / 2, w, h, S * 0.06, linear(c, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, [[0, 240], [0.45, 175], [1, 85]]));
    // lens eyes
    for (const s of [-1, 1]) {
      const ex = cx + s * w * 0.22, ey = cy - h * 0.24;
      ellipse(c, ex, ey, S * 0.07, S * 0.07, gray(30));
      ellipse(c, ex, ey, S * 0.05, S * 0.05, radial(c, ex, ey, S * 0.05, [[0, 245], [0.6, 150], [1, 60]], ex - S * 0.015, ey - S * 0.015));
      ellipse(c, ex, ey, S * 0.016, S * 0.016, gray(15));
    }
    // abacus frame
    const fx = cx - w * 0.38, fy = cy - h * 0.02, fw = w * 0.76, fh = h * 0.42;
    roundRect(c, fx, fy, fw, fh, S * 0.02, gray(35));
    const beads = [[0.15, 0.3, 0.75], [0.25, 0.5, 0.6, 0.85], [0.2, 0.4, 0.8]];
    beads.forEach((row, i) => {
      const y = fy + fh * (0.22 + i * 0.28);
      c.strokeStyle = gray(150);
      c.lineWidth = S * 0.008;
      c.beginPath();
      c.moveTo(fx + fw * 0.05, y);
      c.lineTo(fx + fw * 0.95, y);
      c.stroke();
      for (const b of row) {
        const bx = fx + fw * b;
        ellipse(c, bx, y, S * 0.03, S * 0.036, radial(c, bx, y, S * 0.04, [[0, 250], [0.5, 170], [1, 70]], bx - S * 0.01, y - S * 0.012));
      }
    });
  },

  dial(c, S, rot) {
    const cx = S / 2, cy = S / 2, R = S * 0.47;
    ellipse(c, cx, cy, R, R, radial(c, cx, cy, R, [[0, 215], [0.75, 165], [0.92, 120], [1, 70]], cx - R * 0.45, cy - R * 0.5));
    ellipse(c, cx, cy, R * 0.8, R * 0.8, radial(c, cx, cy, R * 0.8, [[0, 240], [0.85, 190], [1, 140]], cx - R * 0.35, cy - R * 0.45));
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    for (let i = 0; i < 50; i++) {
      const a = (i / 50) * Math.PI * 2;
      const long = i % 5 === 0;
      c.strokeStyle = gray(20);
      c.lineWidth = long ? S * 0.012 : S * 0.006;
      c.beginPath();
      c.moveTo(Math.sin(a) * R * 0.78, -Math.cos(a) * R * 0.78);
      c.lineTo(Math.sin(a) * R * (long ? 0.64 : 0.7), -Math.cos(a) * R * (long ? 0.64 : 0.7));
      c.stroke();
    }
    c.fillStyle = gray(20);
    c.font = `800 ${Math.round(S * 0.075)}px "Inter Tight Variable", "Helvetica Neue", Arial, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let d = 0; d < 10; d++) {
      const a = (d / 10) * Math.PI * 2;
      c.save();
      c.translate(Math.sin(a) * R * 0.53, -Math.cos(a) * R * 0.53);
      c.rotate(a);
      c.fillText(String(d), 0, 0);
      c.restore();
    }
    c.restore();
    // knob
    ellipse(c, cx + S * 0.01, cy + S * 0.015, R * 0.3, R * 0.3, gray(60, 0.6));
    ellipse(c, cx, cy, R * 0.3, R * 0.3, radial(c, cx, cy, R * 0.3, [[0, 250], [0.5, 170], [1, 60]], cx - R * 0.1, cy - R * 0.12));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      c.strokeStyle = gray(70, 0.7);
      c.lineWidth = S * 0.006;
      c.beginPath();
      c.moveTo(cx + Math.sin(a) * R * 0.22, cy - Math.cos(a) * R * 0.22);
      c.lineTo(cx + Math.sin(a) * R * 0.29, cy - Math.cos(a) * R * 0.29);
      c.stroke();
    }
    // index notch at the top
    poly(c, [[cx - S * 0.025, cy - R * 0.99], [cx + S * 0.025, cy - R * 0.99], [cx, cy - R * 0.86]], gray(10));
  },

  lock(c, S) {
    const cx = S * 0.5;
    c.strokeStyle = linear(c, cx - S * 0.2, 0, cx + S * 0.2, 0, [[0, 230], [0.5, 140], [1, 70]]);
    c.lineWidth = S * 0.09;
    c.beginPath();
    c.arc(cx, S * 0.42, S * 0.19, Math.PI, 0);
    c.lineTo(cx + S * 0.19, S * 0.5);
    c.moveTo(cx - S * 0.19, S * 0.42);
    c.lineTo(cx - S * 0.19, S * 0.5);
    c.stroke();
    roundRect(c, cx - S * 0.3, S * 0.48, S * 0.6, S * 0.42, S * 0.05, linear(c, cx - S * 0.3, S * 0.48, cx + S * 0.3, S * 0.9, [[0, 235], [0.5, 165], [1, 70]]));
    ellipse(c, cx, S * 0.64, S * 0.05, S * 0.05, gray(20));
    poly(c, [[cx - S * 0.025, S * 0.66], [cx + S * 0.025, S * 0.66], [cx + S * 0.04, S * 0.79], [cx - S * 0.04, S * 0.79]], gray(20));
  },

  n1: (c, S) => numeral(c, S, '1'),
  n2: (c, S) => numeral(c, S, '2'),
  n3: (c, S) => numeral(c, S, '3'),
  n4: (c, S) => numeral(c, S, '4')
};

function numeral(c: Ctx, S: number, ch: string) {
  c.font = `900 ${Math.round(S * 1.02)}px "Inter Tight Variable", "Helvetica Neue", Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = radial(c, S * 0.5, S * 0.5, S * 0.75, [[0, 215], [0.5, 120], [1, 25]], S * 0.25, S * 0.15);
  c.fillText(ch, S * 0.5, S * 0.86);
}

export interface HalftoneOpts {
  size: number;
  cell?: number;
  ink?: string;
  under?: string;
  angle?: number;
  rot?: number;
}

export function renderHalftone(canvas: HTMLCanvasElement, figure: Figure, o: HalftoneOpts) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(8, Math.round(o.size * dpr));
  const cell = (o.cell ?? Math.max(2, o.size / 42)) * dpr;
  const scene = document.createElement('canvas');
  scene.width = scene.height = W;
  const sc = scene.getContext('2d', { willReadFrequently: true })!;
  DRAW[figure](sc, W, o.rot ?? 0);
  const px = sc.getImageData(0, 0, W, W).data;

  canvas.width = canvas.height = W;
  const c = canvas.getContext('2d')!;
  c.clearRect(0, 0, W, W);
  // pale silhouette under the dots, like paper showing through a cut-out print
  if (o.under) {
    c.drawImage(scene, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = o.under;
    c.fillRect(0, 0, W, W);
    c.globalCompositeOperation = 'source-over';
  }
  c.fillStyle = o.ink ?? '#141414';
  const ang = ((o.angle ?? 45) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const half = W * 0.75;
  const maxR = cell * 0.62;
  c.beginPath();
  for (let u = -half; u <= half; u += cell) {
    for (let v = -half; v <= half; v += cell) {
      const x = W / 2 + u * cos - v * sin;
      const y = W / 2 + u * sin + v * cos;
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      const i = ((y | 0) * W + (x | 0)) * 4;
      const a = px[i + 3] / 255;
      if (a < 0.4) continue;
      const lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
      const dark = 1 - lum;
      const r = maxR * Math.sqrt(dark) * a;
      if (r < 0.35) continue;
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  c.fill();
}

export function figureFor(p: { kind: string; bot: string | null; seat: number }): Figure {
  if (p.kind === 'bot') return (({ random: 'dicey', noob: 'penny', pro: 'combo', mega: 'abacus' }) as Record<string, Figure>)[p.bot ?? 'pro'];
  return (['n1', 'n2', 'n3', 'n4'] as Figure[])[p.seat % 4];
}

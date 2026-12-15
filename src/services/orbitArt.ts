import { OMEGA } from "./omegaOutline";
import { tints } from "./orbitPalette";
export { tints };
import { TAU as T } from "./orbitLayout";
type Context = CanvasRenderingContext2D;
export const rand = (s: number) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
function surface(w: number, h: number, draw: (g: Context) => void, s = 1) {
  const t = document.createElement('canvas'); t.width = Math.round(w * s); t.height = Math.round(h * s);
  const g = t.getContext('2d')!; g.scale(s, s); draw(g); return t;
}
export function radial(g: Context, x: number, y: number, size: number, stops: [number, string][]) {
  const grd = g.createRadialGradient(x, y, 0, x, y, size);
  for (const [s, col] of stops) grd.addColorStop(s, col);
  g.fillStyle = grd; g.fillRect(x - size, y - size, size * 2, size * 2);
}
export function disk(g: Context, x: number, y: number, rad: number, col: string | CanvasGradient) { g.beginPath(); g.arc(x, y, rad, 0, T); g.fillStyle = col; g.fill() }
export function stroke(g: Context, p: Path2D, w: number, col: string) { g.strokeStyle = col; g.lineWidth = w; g.stroke(p) }
export function stamp(g: Context, s: CanvasImageSource, x: number, y: number, width: number, h = width) { g.drawImage(s, x - width / 2, y - h / 2, width, h) }
function sprite(color: string) {
  return surface(128, 128, g => {
    radial(g, 64, 64, 64, [[0, '#fff'], [.033, '#fff'], [.07, color], [.14, color + 'ae'], [.27, color + '46'], [.5, color + '12'], [1, color + '00']]);
    const path = new Path2D('M64 10 Q65 60 68 62 L118 64 L68 66 Q65 68 64 118 Q63 68 60 66 L10 64 L60 62 Q63 60 64 10');
    g.fillStyle = '#ffffff4f'; g.fill(path)
  })
}
export const skyLights = ['#8dbfff', '#ffb666', '#e7fbff'].map(sprite);
function marble(col: string) {
  return surface(160, 160, g => {
    radial(g, 80, 80, 80, [[0, col], [.31, col + 'b0'], [.45, col + '42'], [.7, col + '10'], [1, col + '00']]);
    const grad = g.createRadialGradient(71, 65, 1, 80, 80, 32);
    for (const [at, clr] of [[0, '#f5ffff'], [.12, col], [.38, col], [.69, '#132137'], [.86, col], [.95, '#dbfbff'], [1, col]] as const) grad.addColorStop(at, clr);
    disk(g, 80, 80, 32, grad); g.save(); g.beginPath(); g.arc(80, 80, 31, 0, T); g.clip();
    radial(g, 87, 98, 34, [[0, '#fff'], [.26, col], [1, col + '00']]);
    radial(g, 66, 63, 18, [[0, '#fff'], [.3, '#fff8'], [1, '#ffffff00']]);
    g.restore(); disk(g, 69, 63, 3.5, '#fff'); disk(g, 74, 59, 1.2, '#fff')
  })
}
export const lights = new Map(Object.values(tints).map(col => [col, { spark: sprite(col), orb: marble(col) }]));
export function createOmega() {
  const glyph = new Path2D(OMEGA);
  return surface(300, 300, g => {
    g.translate(150, 150); g.lineJoin = 'round';
    radial(g, 0, 0, 149, [[0, '#ffae3780'], [.32, '#fb84264e'], [.6, '#ff840b11'], [1, '#ff750000']]);
    g.shadowBlur = 53; g.shadowColor = '#ff7d0a'; g.fillStyle = '#ff9a33'; g.fill(glyph); g.fill(glyph); g.shadowBlur = 0;
    for (let n = 12; n > 0; n--) { g.save(); g.translate(n * .21, n * .34); g.fillStyle = n > 10 ? '#ffa239' : n > 6 ? '#7c2b05' : '#d25f0a'; g.fill(glyph); stroke(g, glyph, .9, g.fillStyle); g.restore() }
    const gold = g.createLinearGradient(-31, -50, 26, 54);
    for (const [pos, color] of [[0, '#ffac36'], [.115, '#fff8bc'], [.22, '#ffce65'], [.41, '#ee8a20'], [.61, '#ffc545'], [.72, '#fff1a1'], [.81, '#ffa42f'], [.93, '#cf6713'], [1, '#ffdc79']] as const) gold.addColorStop(pos, color);
    g.fillStyle = gold; g.fill(glyph); stroke(g, glyph, 1.25, '#f89021');
    g.save(); g.clip(glyph); const rnd = rand(4805);
    for (let k = 0; k < 5500; k++) {
      const x = rnd() * 110 - 55, y = rnd() * 110 - 55;
      g.fillStyle = rnd() < .36 ? '#8b31051c' : '#fffed447'; g.fillRect(x, y, rnd() * .68, rnd() * 1.26)
    }
    g.translate(.75, .96); stroke(g, glyph, 1.6, '#fff6b9'); g.translate(-1.25, -1.74); stroke(g, glyph, 1.1, '#9f410acc'); g.restore();
    stroke(g, glyph, .49, '#fffac1');
    stamp(g, skyLights[1], -32, -38, 47); stamp(g, skyLights[1], 44, 37, 31);
  }, 4)
}
export function background(img: HTMLImageElement, W: number, H: number, dpr: number) {
  return surface(W, H, g => {
    g.fillStyle = '#030710'; g.fillRect(0, 0, W, H);
    const bh = Math.max(H * .885, W * img.naturalHeight / img.naturalWidth), bw = bh * img.naturalWidth / img.naturalHeight;
    const y = H * .814 - bh * .715;
    g.drawImage(img, (W - bw) / 2, y, bw, bh);
    const grd = g.createLinearGradient(0, 0, 0, H);
    for (const [k, col] of [[0, '#030710'], [Math.max(.11, y / H + .01), '#030710'], [.34, '#030a1695'], [.6, '#020918ad'], [.795, '#03071482'], [.859, '#030814b9'], [.915, '#040914ec'], [1, '#02060eff']] as const) grd.addColorStop(k, col);
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    const B = rand(33);
    for (let n = 0; n < 1150; n++) {
      const x = B() * W, y = B() * H * .79;
      g.globalAlpha = B() ** 2 * .74 * (1 - y / H); disk(g, x, y, B() * .78 + .15, '#b7dcff');
    }
    g.globalAlpha = 1; g.save(); g.translate(W * .5, H * .812); g.scale(1, .078);
    radial(g, 0, 0, H * .28, [[0, '#fff6c0'], [.08, '#ffbd58ce'], [.33, '#ff991c5e'], [.85, '#cb6c0016'], [1, '#cb6c0000']]); g.restore();
    g.save(); g.translate(W * .5, H * .806); g.scale(.34, 1);
    radial(g, 0, 0, H * .145, [[0, '#ffb8454d'], [1, '#ffae1500']]); g.restore()
  }, dpr);
}
export function atmosphere() {
  return surface(1000, 1000, g => {
    radial(g, 500, 500, 500, [[0, '#010718ef'], [.29, '#02081af5'], [.59, '#081a32d9'], [.74, '#0b2543b0'], [.79, '#0f37603b'], [.865, '#1957a815'], [1, '#133a8c00']]);
    for (let i = 0; i < 9; i++) {
      g.beginPath(); g.arc(500, 500, 387 + i, 0, T); g.lineWidth = .65; g.strokeStyle = i === 4 ? '#7bd4ff47' : '#77bbff07'; g.stroke();
    }
  });
}

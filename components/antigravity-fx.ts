/**
 * «شبكة وضوء» as the owner asked (30 November 2026: «it should act like google's antigravity webpage»): the dotted grid
 * gives way around the pointer. The dots near it are pushed out into a ring that breathes and follows the pointer with a
 * little lag, drawn as short strokes in the theme's colours pointing away from it; when the pointer leaves they spring
 * back to their places. A press sends a wave through them. Only the dots that move are drawn one by one; the rest are one
 * path, and a still grid is not drawn again until something moves.
 */
export function createAntigravity() {
  const GAP = 26;
  let cols = 0, rows = 0, w = 0, h = 0;
  let hx = new Float32Array(0), hy = new Float32Array(0), x = new Float32Array(0), y = new Float32Array(0), vx = new Float32Array(0), vy = new Float32Array(0);
  let gx = -9999, gy = -9999, amp = 0, still = false;
  const seed = (W: number, H: number) => {
    w = W; h = H; cols = Math.ceil(W / GAP) + 1; rows = Math.ceil(H / GAP) + 1;
    const n = cols * rows, ox = (W - (cols - 1) * GAP) / 2, oy = (H - (rows - 1) * GAP) / 2;
    hx = new Float32Array(n); hy = new Float32Array(n); x = new Float32Array(n); y = new Float32Array(n); vx = new Float32Array(n); vy = new Float32Array(n);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) { hx[i] = x[i] = ox + c * GAP; hy[i] = y[i] = oy + r * GAP; }
    still = false;
  };
  return {
    reset() { cols = 0; still = false; },
    /** Returns false when nothing changed since the last still frame (the canvas keeps it). */
    draw(ctx: CanvasRenderingContext2D, W: number, H: number, now: number, dt: number, live: boolean, near: boolean, px: number, py: number,
      waves: { x: number; y: number; born: number }[], brand: [number, number, number], glow1: [number, number, number], glow2: [number, number, number]) {
      if (!cols || W !== w || H !== h) seed(W, H);
      if (near && gx < -9000) { gx = px; gy = py; }
      if (live) {
        gx += (px - gx) * Math.min(1, .2 * dt); gy += (py - gy) * Math.min(1, .2 * dt);
        amp += ((near ? 1 : 0) - amp) * Math.min(1, .07 * dt);
      } else amp = 0;
      const R = 74 + Math.sin(now / 650) * 9, reach = R * 2.6;
      let moving = false;
      if (live) {
        const k = Math.min(1, .11 * dt), damp = Math.pow(.8, dt);
        for (let i = 0; i < hx.length; i++) {
          let tx = hx[i], ty = hy[i];
          if (amp > .01) {
            const dx = hx[i] - gx, dy = hy[i] - gy, d = Math.hypot(dx, dy);
            if (d < reach && d > .01) { const f = amp * Math.pow(1 - d / reach, 1.6); tx += dx / d * R * 1.15 * f; ty += dy / d * R * 1.15 * f; }
          }
          for (const wv of waves) {
            const age = (now - wv.born) / 1100; if (age < 0 || age > 1) continue;
            const front = (1 - Math.pow(1 - age, 3)) * 300, dx = hx[i] - wv.x, dy = hy[i] - wv.y, d = Math.hypot(dx, dy) || 1;
            if (Math.abs(d - front) < 40) { const push = (1 - age) * 14 * (1 - Math.abs(d - front) / 40); tx += dx / d * push; ty += dy / d * push; }
          }
          vx[i] = (vx[i] + (tx - x[i]) * k) * damp; vy[i] = (vy[i] + (ty - y[i]) * k) * damp;
          x[i] += vx[i] * dt; y[i] += vy[i] * dt;
          if (!moving && (Math.abs(x[i] - hx[i]) > .05 || Math.abs(y[i] - hy[i]) > .05 || Math.abs(vx[i]) + Math.abs(vy[i]) > .02)) moving = true;
        }
      } else for (let i = 0; i < hx.length; i++) { x[i] = hx[i]; y[i] = hy[i]; vx[i] = vy[i] = 0; }
      if (!moving && amp < .01 && !waves.length) { if (still) return false; still = true; } else still = false;
      ctx.clearRect(0, 0, W, H);
      const rgb = (c: number[], a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
      // The grid at rest, in one path; fainter away from the pointer while it is there, as the light falls.
      const bands = amp > .01 ? [[0, 300, .34], [300, 620, .22], [620, 1e9, .12]] : [[0, 1e9, .22]];
      for (const [from, to, a] of bands) {
        ctx.fillStyle = rgb(brand, a * (amp > .01 ? 1 : 1)); ctx.beginPath();
        for (let i = 0; i < hx.length; i++) {
          const ox = x[i] - hx[i], oy = y[i] - hy[i];
          if (ox * ox + oy * oy > 1.2) continue;
          const d = amp > .01 ? Math.hypot(x[i] - gx, y[i] - gy) : 0;
          if (d < from || d >= to) continue;
          ctx.moveTo(x[i] + 1.2, y[i]); ctx.arc(x[i], y[i], 1.2, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      // The dots pushed away: short strokes pointing out from the pointer, coloured by where they sit around it.
      ctx.lineCap = 'round';
      for (let i = 0; i < hx.length; i++) {
        const ox = x[i] - hx[i], oy = y[i] - hy[i], off = Math.hypot(ox, oy);
        if (off * off <= 1.2) continue;
        const dx = x[i] - gx, dy = y[i] - gy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const t = (Math.atan2(dy, dx) / Math.PI + 1) / 2, c = t < .5 ? mixc(brand, glow1, t * 2) : mixc(glow1, glow2, (t - .5) * 2);
        const len = Math.min(7, 1.4 + off * .12), a = Math.min(.85, .3 + off / R * .6);
        ctx.strokeStyle = rgb(c, a); ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.moveTo(x[i] - ux * len / 2, y[i] - uy * len / 2); ctx.lineTo(x[i] + ux * len / 2, y[i] + uy * len / 2); ctx.stroke();
      }
      return true;
    },
  };
}
const mixc = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

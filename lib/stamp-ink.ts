/**
 * The court's blue stamps on a scanned page (owner, 23 November 2026: «the reader can't read stamps»). The office's
 * scanner keeps colour, and the court stamps its copies in blue over the black print: «صورة طبق الأصل … للإعلان» on a
 * copy for service, «وزارة العدل – الصيغة التنفيذية …» on an executory copy. Kept apart from the print by their colour,
 * a stamp reads as clearly as typed text. Learnt from 79 of the office's judgment scans: all 48 stamped copies carry
 * blue ink, none of the 31 plain judgments does.
 */
export type InkBox = { x: number; y: number; width: number; height: number; cells: number };

/** Blue stamp ink: clearly more blue than red and green (black print, grey paper and red signatures are not). */
export const stampInk = (r: number, g: number, b: number) => b - r > 50 && b - g > 15;

/**
 * Where the stamps are on a drawn page (RGBA pixels): the page cut into squares of `cell` pixels (40 at 300 dpi), the
 * squares with some blue in them joined into stamps, the largest first. Specks, a blue pen's tick or a few stray dots
 * are left out (fewer than 12 squares).
 */
export function inkBoxes(data: Uint8ClampedArray, width: number, height: number, cell: number): InkBox[] {
  const cw = Math.floor(width / cell), ch = Math.floor(height / cell);
  if (cw < 1 || ch < 1) return [];
  const count = new Uint32Array(cw * ch);
  for (let y = 0; y < ch * cell; y++) {
    const row = y * width * 4, at = Math.floor(y / cell) * cw;
    for (let x = 0; x < cw * cell; x++) {
      const i = row + x * 4;
      if (stampInk(data[i], data[i + 1], data[i + 2])) count[at + Math.floor(x / cell)]++;
    }
  }
  const enough = Math.max(2, cell * cell * 0.0075), seen = new Uint8Array(cw * ch), boxes: InkBox[] = [];
  for (let start = 0; start < count.length; start++) {
    if (seen[start] || count[start] <= enough) continue;
    const stack = [start]; seen[start] = 1;
    let cells = 0, x0 = cw, y0 = ch, x1 = 0, y1 = 0;
    while (stack.length) {
      const c = stack.pop()!, cx = c % cw, cy = (c - cx) / cw;
      cells++; x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy, n = ny * cw + nx;
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && !seen[n] && count[n] > enough) { seen[n] = 1; stack.push(n); }
      }
    }
    if (cells >= 12) boxes.push({ x: x0 * cell, y: y0 * cell, width: (x1 - x0 + 1) * cell, height: (y1 - y0 + 1) * cell, cells });
  }
  return boxes.sort((a, b) => b.cells - a.cells);
}

/** One stamp alone, its blue ink drawn black on white (as the reader reads best), with a margin around it. */
export function inkPicture(data: Uint8ClampedArray, width: number, height: number, box: InkBox, margin: number) {
  const x0 = Math.max(0, box.x - margin), y0 = Math.max(0, box.y - margin);
  const w = Math.min(width, box.x + box.width + margin) - x0, h = Math.min(height, box.y + box.height + margin) - y0;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y0 + y) * width + x0 + x) * 4, o = (y * w + x) * 4, v = stampInk(data[i], data[i + 1], data[i + 2]) ? 0 : 255;
    out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
  }
  return { data: out, width: w, height: h };
}

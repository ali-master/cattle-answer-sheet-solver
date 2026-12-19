import { PNG } from "pngjs";
import type { Sheet } from "./contract";

// Geometry of the printed 16PF form, not a mapping of columns to answers.
// All pixel bounds are measured again on each normalized image.
const blockSize = 40;
const questions = 187;
const columns = 4;
const maxReviewRows = 32;

function bands(values: Int32Array, threshold: number, gap: number) {
  const lines: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i] < threshold) continue;
    const start = i;
    let peak = i;
    while (values[i + 1] >= threshold) {
      i++;
      if (values[i] > values[peak]) peak = i;
    }
    const last = lines.at(-1);
    if (last !== undefined && start - last < gap) {
      if (values[peak] > values[last]) lines[lines.length - 1] = peak;
    } else lines.push(peak);
  }
  return lines;
}

function horizontalGrid(ink: Uint8Array, width: number, height: number) {
  const projection = new Int32Array(height);
  for (let i = 0; i < ink.length; i++)
    projection[Math.floor(i / width)] += ink[i];
  const lines = bands(projection, width * 0.14, height * 0.009);
  // A taller heading followed by forty regular rows. Reject ambiguous layouts.
  for (let i = lines.length - blockSize - 1; i > 0; i--) {
    const pitch = (lines[i + blockSize] - lines[i]) / blockSize;
    const heading = (lines[i] - lines[i - 1]) / pitch;
    if (
      pitch < 15 ||
      heading < 1.18 ||
      heading > 2 ||
      pitch * blockSize < height * 0.5
    )
      continue;
    const rows = lines.slice(i - 1, i + blockSize + 1);
    if (
      rows
        .slice(2)
        .every((y, j) => Math.abs(y - rows[j + 1] - pitch) < 0.24 * pitch)
    )
      return { rows, pitch };
  }
}

function verticalGrid(
  ink: Uint8Array,
  w: number,
  h: number,
  y: number,
  pitch: number,
  blocks: number,
) {
  const projection = new Int32Array(w);
  const from = Math.max(0, Math.round(y - pitch * 0.85));
  const to = Math.min(h, Math.round(y + pitch * 0.85));
  for (let row = from; row < to; row++) {
    for (let x = 0; x < w; x++) projection[x] += ink[row * w + x];
  }
  const lines = bands(projection, (to - from) * 0.69, pitch * 0.25);
  const count = columns * blocks;
  for (let i = 0; i + count <= lines.length; i++) {
    const edges = lines.slice(i, i + count);
    const step = (edges[count - 1] - edges[0]) / (count - 1);
    if (step < pitch * 0.95 || step > pitch * 1.7) continue;
    if (
      !edges
        .slice(1)
        .every((x, j) => Math.abs(x - edges[j] - step) < step * 0.2)
    )
      continue;
    const end = edges[count - 1] + step;
    const last = lines[i + count];
    // Tightly cropped sheets can lose the outside edge of the number column.
    if (last && Math.abs(last - end) < step * 0.22) edges.push(last);
    else if (Math.abs(w - end) < step * 0.22) edges.push(w - 1);
    else continue;
    return edges;
  }
}

// Refine each rule within its own block to tolerate a slightly skewed page.
function rule(
  ink: Uint8Array,
  w: number,
  x: number,
  right: number,
  y: number,
  pitch: number,
) {
  let best = 0;
  let peak = y;
  const radius = Math.round(pitch * 0.27);
  for (let line = y - radius; line <= y + radius; line++) {
    let n = 0;
    for (let col = x; col < right; col++) n += ink[line * w + col];
    if (n > best) {
      best = n;
      peak = line;
    }
  }
  return best > (right - x) * 0.48 ? peak : undefined;
}

type Rect = { left: number; top: number; width: number; height: number };
type Candidate = {
  question: number;
  row: Rect;
  priority: number;
  competing: boolean;
};
type Group = { header: Rect; candidates: Candidate[] };

export function reviewPanel(image: Buffer, sheet: Sheet) {
  const answers = new Map(sheet.answers.map((a) => [a.question, a]));
  if (
    answers.size < questions * 0.8 ||
    sheet.answers.some((a) => a.question > questions)
  )
    return;
  const page = PNG.sync.read(image);
  const { width: w, height: h, data } = page;
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) ink[i] = Number(data[i * 4 + 1] < 100);
  const grid = horizontalGrid(ink, w, h);
  if (!grid) return;
  const { rows, pitch } = grid;
  const totalBlocks = Math.ceil(questions / blockSize);
  const headings = verticalGrid(
    ink,
    w,
    h,
    (rows[0] + rows[1]) / 2,
    pitch,
    totalBlocks,
  );
  if (!headings) return;
  const groups: Group[] = [];
  for (let b = 0; b < totalBlocks; b++) {
    const start = headings.length - 1 - (b + 1) * columns;
    const left = headings[start];
    const top = Math.max(0, rows[0] - Math.round(pitch * 0.1));
    groups.push({
      header: {
        left,
        top,
        width: headings[start + columns] - left,
        height: rows[1] - top,
      },
      candidates: [],
    });
  }
  for (let r = 0; r < blockSize; r++) {
    const blocks = Math.ceil((questions - r) / blockSize);
    const edges = verticalGrid(
      ink,
      w,
      h,
      (rows[r + 1] + rows[r + 2]) / 2,
      pitch,
      blocks,
    );
    if (!edges) continue;
    for (let b = 0; b < blocks; b++) {
      const question = b * blockSize + r + 1;
      const answer = answers.get(question);
      if (!answer) continue;
      const start = (blocks - b - 1) * columns;
      const left = edges[start],
        right = edges[start + columns];
      const top = rule(ink, w, left, right, rows[r + 1], pitch);
      const bottom = rule(ink, w, left, right, rows[r + 2], pitch);
      if (
        top === undefined ||
        bottom === undefined ||
        Math.abs(bottom - top - pitch) > pitch * 0.25
      )
        continue;
      const height = bottom - top;
      // Ignore the printed borders and the tails of ticks crossing from other cells.
      const density: number[] = [];
      for (let c = start; c < start + 3; c++) {
        const width = edges[c + 1] - edges[c];
        const dx = Math.round(width * 0.14),
          dy = Math.round(height * 0.17);
        let pixels = 0;
        for (let y = top + dy; y < bottom - dy; y++)
          for (let x = edges[c] + dx; x < edges[c + 1] - dx; x++)
            pixels += ink[y * w + x];
        density.push(pixels / ((width - 2 * dx) * (height - 2 * dy)));
      }
      const [darkest, other] = density.sort((a, b) => b - a);
      const flagged =
        answer.status === "uncertain" ||
        other >= 0.04 ||
        darkest >= 0.18 ||
        (answer.status === "blank" && darkest >= 0.025);
      if (!flagged) continue;
      groups[b].candidates.push({
        question,
        row: { left, top, width: right - left, height },
        competing: other >= 0.04,
        priority:
          (answer.status === "uncertain" ? 1 : 0) + other + darkest * 0.25,
      });
    }
  }
  const ranked = groups
    .flatMap((g) => g.candidates)
    .sort((a, b) => b.priority - a.priority);
  if (!ranked.length) return;
  const selected = new Set(ranked.slice(0, maxReviewRows));
  const ids: number[] = [];
  const pieces: Rect[] = [];
  for (const { header, candidates } of groups) {
    const chosen = candidates.filter((c) => selected.has(c));
    if (!chosen.length) continue;
    pieces.push(header);
    for (const c of chosen) {
      pieces.push(c.row);
      ids.push(c.question);
    }
  }
  const width = Math.max(...pieces.map((p) => p.width));
  const gap = Math.ceil(pitch * 0.12);
  const panel = new PNG({
    width,
    height: pieces.reduce((n, p) => n + p.height + gap, 0),
  });
  panel.data.fill(255);
  let y = 0;
  for (const p of pieces) {
    PNG.bitblt(
      page,
      panel,
      p.left,
      p.top,
      p.width,
      p.height,
      Math.floor((width - p.width) / 2),
      y,
    );
    y += p.height + gap;
  }
  const competing = new Set(
    ranked.filter((c) => c.competing).map((c) => c.question),
  );
  const overflow = new Set(ranked.slice(maxReviewRows).map((c) => c.question));
  return { ids, competing, overflow, image: PNG.sync.write(panel) };
}

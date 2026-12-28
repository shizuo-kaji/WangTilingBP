// High-DPI Canvas renderer for Wang tiling grids and DOM SVG helper for mini-tiles

import { UP, LEFT, DOWN, RIGHT, edgeColor } from "./tiles.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// Creates a crisp inline SVG element for a single Wang tile [top, left, bottom, right].
export function createMiniTileSVG(tile, size = 40, options = {}) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", "mini-tile-svg");

  const polys = [
    { dir: UP, pts: "0,0 100,0 50,50" },
    { dir: LEFT, pts: "0,0 50,50 0,100" },
    { dir: DOWN, pts: "0,100 50,50 100,100" },
    { dir: RIGHT, pts: "100,0 100,100 50,50" },
  ];

  for (const { dir, pts } of polys) {
    const p = document.createElementNS(SVG_NS, "polygon");
    p.setAttribute("points", pts);
    p.setAttribute("fill", edgeColor(tile[dir]));
    if (options.onEdgeClick) {
      p.style.cursor = "pointer";
      p.setAttribute("data-edge", String(dir));
      p.addEventListener("click", (ev) => {
        ev.stopPropagation();
        options.onEdgeClick(dir);
      });
    }
    svg.appendChild(p);
  }

  for (const [x1, y1, x2, y2] of [
    [0, 0, 100, 100],
    [100, 0, 0, 100],
  ]) {
    const l = document.createElementNS(SVG_NS, "line");
    l.setAttribute("x1", String(x1));
    l.setAttribute("y1", String(y1));
    l.setAttribute("x2", String(x2));
    l.setAttribute("y2", String(y2));
    l.setAttribute("stroke", "rgba(15, 23, 42, 0.35)");
    l.setAttribute("stroke-width", "1.5");
    l.style.pointerEvents = "none";
    svg.appendChild(l);
  }

  const border = document.createElementNS(SVG_NS, "rect");
  border.setAttribute("x", "0.75");
  border.setAttribute("y", "0.75");
  border.setAttribute("width", "98.5");
  border.setAttribute("height", "98.5");
  border.setAttribute("fill", "none");
  border.setAttribute("stroke", "#334155");
  border.setAttribute("stroke-width", "1.5");
  border.style.pointerEvents = "none";
  svg.appendChild(border);

  return svg;
}

// Compute heatmap color for normalized value in [0, 1].
// Uses a restrained slate -> teal -> amber -> crimson ramp at moderate alpha.
function entropyRamp(t) {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0.001) return "rgba(15, 23, 42, 0)";
  let r, g, b;
  if (u < 0.5) {
    const f = u * 2;
    r = Math.round(30 + (245 - 30) * f);
    g = Math.round(64 + (158 - 64) * f);
    b = Math.round(175 + (11 - 175) * f);
  } else {
    const f = (u - 0.5) * 2;
    r = Math.round(245 + (185 - 245) * f);
    g = Math.round(158 + (28 - 158) * f);
    b = Math.round(11 + (28 - 11) * f);
  }
  const alpha = 0.22 + 0.52 * u;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export class WangGridRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.layout = { ox: 0, oy: 0, cell: 40, width: 400, height: 400, N: 6, M: 6 };
  }

  resize(cssWidth, cssHeight) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.max(160, Math.floor(cssWidth));
    const h = Math.max(160, Math.floor(cssHeight));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  render(solver, options = {}) {
    const {
      overlay = "entropy", // "none" | "entropy" | "maxBelief"
      showIndices = true,
      showColors = false,
      selectedCell = null, // { row, col }
      activeToOriginal = null, // maps active index -> display label index
    } = options;

    const parent = this.canvas.parentElement;
    const availW = parent ? Math.max(240, parent.clientWidth - 2) : 560;
    const N = solver.N;
    const M = solver.M;
    const pad = 16;
    const maxCanvasH = Math.min(580, Math.max(340, window.innerHeight * 0.62));
    const cell = Math.max(
      20,
      Math.floor(Math.min((availW - pad * 2) / M, (maxCanvasH - pad * 2) / N))
    );
    const gridW = cell * M;
    const gridH = cell * N;
    const cssW = Math.max(gridW + pad * 2, Math.min(availW, gridW + pad * 2));
    const cssH = gridH + pad * 2;
    const { w, h } = this.resize(cssW, cssH);

    const ox = Math.floor((w - gridW) / 2);
    const oy = Math.floor((h - gridH) / 2);
    this.layout = { ox, oy, cell, width: w, height: h, N, M };

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // Subtle canvas background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    if (solver.L === 0) {
      ctx.fillStyle = "#64748b";
      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No active tiles", w / 2, h / 2);
      return;
    }

    const maxLog = solver.L > 1 ? Math.log2(solver.L) : 1;

    // 1. Draw tiles (4 diagonal triangles matching WangTilingBP.py)
    for (let i = 1; i <= N; i++) {
      for (let j = 1; j <= M; j++) {
        const tileIdx = solver.getCellTile(i, j);
        const x = ox + (j - 1) * cell;
        const y = oy + (i - 1) * cell;
        const cx = x + cell * 0.5;
        const cy = y + cell * 0.5;

        if (tileIdx >= 0 && tileIdx < solver.tiles.length) {
          const [top, left, bottom, right] = solver.tiles[tileIdx];

          // Top triangle
          ctx.fillStyle = edgeColor(top);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + cell, y);
          ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fill();

          // Right triangle
          ctx.fillStyle = edgeColor(right);
          ctx.beginPath();
          ctx.moveTo(x + cell, y);
          ctx.lineTo(x + cell, y + cell);
          ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fill();

          // Bottom triangle
          ctx.fillStyle = edgeColor(bottom);
          ctx.beginPath();
          ctx.moveTo(x + cell, y + cell);
          ctx.lineTo(x, y + cell);
          ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fill();

          // Left triangle
          ctx.fillStyle = edgeColor(left);
          ctx.beginPath();
          ctx.moveTo(x, y + cell);
          ctx.lineTo(x, y);
          ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fill();

          // Edge color numbers inside triangles (optional)
          if (showColors && cell >= 36) {
            const fSize = Math.max(8, Math.floor(cell * 0.19));
            ctx.font = `600 ${fSize}px ui-monospace, Menlo, monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const offset = cell * 0.31;
            const drawEdgeNum = (val, tx, ty) => {
              ctx.fillStyle = val === 0 ? "#1e293b" : "#ffffff";
              ctx.fillText(String(val), tx, ty);
            };
            drawEdgeNum(top, cx, cy - offset);
            drawEdgeNum(left, cx - offset, cy);
            drawEdgeNum(bottom, cx, cy + offset);
            drawEdgeNum(right, cx + offset, cy);
          }
        } else {
          ctx.fillStyle = "#f1f5f9";
          ctx.fillRect(x, y, cell, cell);
        }

        // Diagonal guide lines
        ctx.strokeStyle = "rgba(15, 23, 42, 0.25)";
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + cell, y + cell);
        ctx.moveTo(x + cell, y);
        ctx.lineTo(x, y + cell);
        ctx.stroke();

        // 2. Heatmap overlay
        if (overlay === "entropy") {
          const normH = solver.getCellEntropy(i, j) / maxLog;
          if (normH > 0.005) {
            ctx.fillStyle = entropyRamp(normH);
            ctx.fillRect(x, y, cell, cell);
          }
        } else if (overlay === "maxBelief") {
          const idx = i * solver.stride + j;
          const maxP = solver.maxBeliefs[idx];
          const unc = Math.max(0, Math.min(1, 1 - maxP));
          if (unc > 0.005) {
            ctx.fillStyle = `rgba(15, 23, 42, ${(0.08 + 0.56 * unc).toFixed(3)})`;
            ctx.fillRect(x, y, cell, cell);
          }
        }

        // Subtle cell border
        ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
        ctx.lineWidth = 0.75;
        ctx.strokeRect(x, y, cell, cell);

        // Pinned / soft-prior constraint corner badge
        const pin = solver.isCellPinned(i, j);
        if (pin) {
          const r = Math.max(5, Math.min(9, cell * 0.16));
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + r * 1.45, y);
          ctx.lineTo(x, y + r * 1.45);
          ctx.closePath();
          if (!pin.hard && solver.mode === "bp2") {
            ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
            ctx.fill();
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1.2;
            ctx.stroke();
          } else {
            ctx.fillStyle = "#0f172a";
            ctx.fill();
          }
        }

        // Tile index pill at center
        if (showIndices && tileIdx >= 0 && cell >= 24) {
          const disp = activeToOriginal ? activeToOriginal[tileIdx] : tileIdx;
          const fSize = Math.max(9, Math.min(13, Math.floor(cell * 0.23)));
          ctx.font = `700 ${fSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const pillW = Math.max(fSize * 1.5, String(disp).length * fSize * 0.72 + 7);
          const pillH = fSize + 5;
          ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
          ctx.beginPath();
          ctx.roundRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH, 3);
          ctx.fill();
          ctx.fillStyle = "#0f172a";
          ctx.fillText(String(disp), cx, cy + 0.5);
        }
      }
    }

    // 3. Outer grid frame
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(ox, oy, gridW, gridH);

    // 4. Exact edge-conflict highlights (white halo + bold crimson stroke)
    const { hMismatches, vMismatches } = solver.mismatchStats;
    const drawConflictSegment = (x1, y1, x2, y2) => {
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.lineWidth = Math.max(5.5, cell * 0.12);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = Math.max(3, cell * 0.068);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Tiny centered X mark for extra visibility against red edges
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const cr = Math.max(3.5, Math.min(6, cell * 0.095));
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, my, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    for (const [i, j] of hMismatches) {
      const x = ox + (j - 1) * cell;
      const y = oy + i * cell;
      drawConflictSegment(x + 2, y, x + cell - 2, y);
    }
    for (const [i, j] of vMismatches) {
      const x = ox + j * cell;
      const y = oy + (i - 1) * cell;
      drawConflictSegment(x, y + 2, x, y + cell - 2);
    }

    // 5. Selected cell ring
    if (
      selectedCell &&
      selectedCell.row >= 1 &&
      selectedCell.row <= N &&
      selectedCell.col >= 1 &&
      selectedCell.col <= M
    ) {
      const sx = ox + (selectedCell.col - 1) * cell;
      const sy = oy + (selectedCell.row - 1) * cell;
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4.2;
      ctx.strokeRect(sx + 1, sy + 1, cell - 2, cell - 2);
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 2.2;
      ctx.strokeRect(sx + 1, sy + 1, cell - 2, cell - 2);
      ctx.restore();
    }
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { ox, oy, cell, N, M } = this.layout;
    const col = Math.floor((x - ox) / cell) + 1;
    const row = Math.floor((y - oy) / cell) + 1;
    if (row >= 1 && row <= N && col >= 1 && col <= M) {
      return { row, col };
    }
    return null;
  }
}

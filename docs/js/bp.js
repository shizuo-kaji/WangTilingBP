// Float64Array Belief Propagation engine based on WangTilingBP.py
// Supports:
//   - Mode "bp": max-product (or generalized l_{1/tau} soft-BP with tau > 0),
//                udlr / sync / wp updates, damping preserving hard zeros,
//                seedable init noise, tie-breaking & stack-based backtracking.
//   - Mode "bp2": log-domain min-sum BP with alternating checkerboard updates,
//                 optional damping, seedable U[-noise, 0] init, and cost shifting.
//
// Intentional differences vs. WangTilingBP.py:
//   1. Unconstrained bp assumption is uniform 1/L (equivalent for max/sum-product;
//      differs slightly from Python's sequential global sum in wp mode).
//   2. Backtracking stores { mes, assumption, tie } per stack frame and unwinds
//      exhausted frames instead of reusing the latest tie; it runs an update step
//      after popping instead of immediately tie-breaking with diff = 0.
//   3. Damping preserves exact zero entries so contradictions remain detectable.

import {
  UP,
  LEFT,
  DOWN,
  RIGHT,
  oppDir,
  adjacentCell,
  computeMismatchStats,
  createRNG,
} from "./tiles.js";

const MAX_HISTORY = 256;
const TIE_EPS = 1e-12;

export class WangTilingBPSolver {
  constructor(options = {}) {
    this.configure(options);
  }

  configure(options = {}) {
    this.tiles = (options.tiles ?? []).map((t) => [t[0], t[1], t[2], t[3]]);
    this.N = Math.max(1, Math.min(20, Math.floor(options.N ?? 6)));
    this.M = Math.max(1, Math.min(20, Math.floor(options.M ?? 6)));
    this.mode = options.mode === "bp2" ? "bp2" : "bp";
    this.update = ["sync", "udlr", "wp"].includes(options.update) ? options.update : "udlr";
    this.damping = Math.max(0, Math.min(0.95, Number(options.damping ?? 0)));
    this.temperature = Math.max(0, Math.min(5, Number(options.temperature ?? 0)));
    this.noise = Math.max(0, Math.min(1, Number(options.noise ?? (this.mode === "bp2" ? 0.1 : 0))));
    this.seed = Number.isFinite(options.seed) ? Math.floor(options.seed) : 42;
    this.maxSteps = Math.max(1, Math.floor(options.maxSteps ?? 10000));
    this.epsilon = options.epsilon != null ? Number(options.epsilon) : 0.001 * this.N * this.M;
    this.forceTieBreakEvery =
      options.forceTieBreakEvery != null
        ? Math.max(1, Math.floor(options.forceTieBreakEvery))
        : Math.max(Math.floor((this.N * this.M) / 5), 10);
    this.tieBreakEnabled = options.tieBreak !== false;
    this.initiative = Number.isFinite(options.initiative) ? Number(options.initiative) : -1.0;

    // Constraints: array of { row, col, allowed: number[], hard?: boolean }
    this.constraints = Array.isArray(options.constraints)
      ? options.constraints.map((c) => ({
          row: c.row,
          col: c.col,
          allowed: c.allowed.filter((k) => Number.isInteger(k) && k >= 0 && k < this.tiles.length),
          hard: Boolean(c.hard),
        }))
      : [];

    this.reset();
  }

  _buildCompat() {
    const L = this.L;
    this.compat = new Uint8Array(4 * L * L);
    for (let d = 0; d < 4; d++) {
      const od = oppDir(d);
      const base = d * L * L;
      for (let kk = 0; kk < L; kk++) {
        const edge = this.tiles[kk][d];
        for (let k = 0; k < L; k++) {
          if (this.tiles[k][od] === edge) {
            this.compat[base + kk * L + k] = 1;
          }
        }
      }
    }
  }

  _msgIdx(i, j, d, k) {
    return ((i * this.stride + j) * 4 + d) * this.L + k;
  }

  _cellIdx(i, j) {
    return i * this.stride + j;
  }

  reset() {
    const N = this.N;
    const M = this.M;
    const L = this.tiles.length;
    this.L = L;
    this.stride = M + 2;
    this.cellCount = (N + 2) * this.stride;
    this.msgLen = this.cellCount * 4 * L;

    this.mes = new Float64Array(this.msgLen);
    this.mesPrev = new Float64Array(this.msgLen);
    this.assumption = new Float64Array(this.cellCount * L);
    this.belief = new Float64Array(this.cellCount * L); // raw belief (prob in bp, cost in bp2)
    this.probs = new Float64Array(this.cellCount * L); // normalized prob for entropy/display
    this.assignment = new Int32Array(this.cellCount);
    this.entropies = new Float64Array(this.cellCount);
    this.maxBeliefs = new Float64Array(this.cellCount);
    this._scratchV = new Float64Array(L);
    this._scratchW = new Float64Array(L);
    this._buildCompat();

    this.stepCount = 0;
    this.lastDiff = 0;
    this.tieBreakCount = 0;
    this.backtrackCount = 0;
    this.skipForceTieBreak = false;
    this.lastEvent = { type: "init" };
    this.status = "ready";
    this.history = []; // stack of { mes, assumption, tie }
    this.lastTie = null;
    this.rng = createRNG(this.seed);

    if (L === 0) {
      this.status = "contradiction";
      this.mismatchStats = { total: 0, maxPossible: 0, validity: 0, hMismatches: [], vMismatches: [] };
      this.meanEntropy = 0;
      this.maxEntropy = 0;
      return;
    }

    if (this.mode === "bp") {
      this._initBP();
    } else {
      this._initBP2();
    }

    this._computeBeliefs();
    this._computeMetrics();
  }

  _initBP() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const invL = 1.0 / L;

    // Messages initialized to 1/L (plus optional seedable noise when noise > 0).
    for (let i = 0; i <= N + 1; i++) {
      for (let j = 0; j <= M + 1; j++) {
        for (let d = 0; d < 4; d++) {
          const base = ((i * this.stride + j) * 4 + d) * L;
          if (this.noise === 0) {
            for (let k = 0; k < L; k++) this.mes[base + k] = invL;
          } else {
            let s = 0;
            for (let k = 0; k < L; k++) {
              const val = Math.max(1e-6, 1.0 + this.noise * (this.rng() - 0.5));
              this.mes[base + k] = val;
              s += val;
            }
            for (let k = 0; k < L; k++) this.mes[base + k] /= s;
          }
        }
      }
    }

    // Assumption initialized uniformly to 1/L (mathematically equivalent to WangTilingBP.py
    // for normalized max-product messages and keeps WP values bounded in [0, 1]).
    for (let idx = 0; idx < this.cellCount * L; idx++) {
      this.assumption[idx] = invL;
    }

    for (const c of this.constraints) {
      if (c.row < 1 || c.row > N || c.col < 1 || c.col > M) continue;
      if (c.allowed.length === 0) continue;
      const base = this._cellIdx(c.row, c.col) * L;
      for (let k = 0; k < L; k++) this.assumption[base + k] = 0;
      const w = 1.0 / c.allowed.length;
      for (const k of c.allowed) this.assumption[base + k] = w;
    }
  }

  _initBP2() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const scale = this.noise;

    for (let idx = 0; idx < this.msgLen; idx++) {
      this.mes[idx] = scale > 0 ? -scale * this.rng() : 0;
    }

    this.assumption.fill(0);
    for (const c of this.constraints) {
      if (c.row < 1 || c.row > N || c.col < 1 || c.col > M) continue;
      if (c.allowed.length === 0) continue;
      const base = this._cellIdx(c.row, c.col) * L;
      if (c.hard) {
        // Strong bias to pin a user-selected tile in min-sum mode.
        for (let k = 0; k < L; k++) this.assumption[base + k] = 100.0;
        for (const k of c.allowed) this.assumption[base + k] = -1.0;
      } else {
        // Mirrors init_assumption_BP2 in WangTilingBP.py
        for (const k of c.allowed) this.assumption[base + k] = -1.0;
      }
    }
  }

  // Computes outgoing message vector into this._scratchV for cell (i, j) along direction d.
  // Returns sum of v (0 indicates contradiction in BP mode).
  _calcMessageBP(i, j, d, sourceMes, isWP) {
    const L = this.L;
    const stride = this.stride;
    const aBase = (i * stride + j) * L;
    const v = this._scratchV;
    const w = this._scratchW;
    const tau = this.temperature;
    const compatBase = d * L * L;

    // Precompute incoming product w[kk] = assumption[i,j,kk] * prod_{dd != d} m_in[dd][kk]
    for (let kk = 0; kk < L; kk++) {
      const a = this.assumption[aBase + kk];
      if (a === 0) {
        w[kk] = 0;
        continue;
      }
      let prod = a;
      for (let dd = 0; dd < 4; dd++) {
        if (dd === d) continue;
        const [ni, nj] = adjacentCell(i, j, dd);
        const mBase = ((ni * stride + nj) * 4 + oppDir(dd)) * L;
        prod *= sourceMes[mBase + kk];
      }
      w[kk] = prod;
    }

    let s = 0;
    if (isWP) {
      for (let k = 0; k < L; k++) {
        let val = 1.0;
        for (let kk = 0; kk < L; kk++) {
          if (this.compat[compatBase + kk * L + k] === 0) {
            val -= w[kk];
          }
        }
        val = val > 0 ? val : 0;
        v[k] = val;
        s += val;
      }
    } else if (tau <= 1e-6) {
      // Exact max-product (matches WangTilingBP.py)
      for (let k = 0; k < L; k++) {
        let best = 0;
        for (let kk = 0; kk < L; kk++) {
          if (this.compat[compatBase + kk * L + k] === 1) {
            if (w[kk] > best) best = w[kk];
          }
        }
        v[k] = best;
        s += best;
      }
    } else if (Math.abs(tau - 1.0) <= 1e-6) {
      // Exact sum-product BP
      for (let k = 0; k < L; k++) {
        let acc = 0;
        for (let kk = 0; kk < L; kk++) {
          if (this.compat[compatBase + kk * L + k] === 1) {
            acc += w[kk];
          }
        }
        v[k] = acc;
        s += acc;
      }
    } else {
      // Numerically stable soft-max-product: (sum_{kk ~ k} w[kk]^(1/tau))^tau
      const invTau = 1.0 / tau;
      for (let k = 0; k < L; k++) {
        let maxW = 0;
        for (let kk = 0; kk < L; kk++) {
          if (this.compat[compatBase + kk * L + k] === 1 && w[kk] > maxW) {
            maxW = w[kk];
          }
        }
        if (maxW <= 0) {
          v[k] = 0;
          continue;
        }
        const logMax = Math.log(maxW);
        let sumExp = 0;
        for (let kk = 0; kk < L; kk++) {
          if (this.compat[compatBase + kk * L + k] === 1 && w[kk] > 0) {
            const z = (Math.log(w[kk]) - logMax) * invTau;
            sumExp += z > -700 ? Math.exp(z) : 0;
          }
        }
        const val = maxW * Math.exp(tau * Math.log(Math.max(1.0, sumExp)));
        v[k] = Number.isFinite(val) ? val : maxW;
        s += v[k];
      }
    }

    return s;
  }

  _writeNormalizedMessage(target, base, s) {
    const L = this.L;
    const lam = this.damping;
    if (lam === 0) {
      const invS = 1.0 / s;
      for (let k = 0; k < L; k++) target[base + k] = this._scratchV[k] * invS;
    } else {
      const invS = 1.0 / s;
      let total = 0;
      for (let k = 0; k < L; k++) {
        const f = this._scratchV[k] * invS;
        // Preserve exact hard zeros so damping does not suppress contradiction detection.
        const nextVal = f === 0 ? 0 : (1.0 - lam) * f + lam * target[base + k];
        target[base + k] = nextVal;
        total += nextVal;
      }
      if (total > 0) {
        const invT = 1.0 / total;
        for (let k = 0; k < L; k++) target[base + k] *= invT;
      }
    }
  }

  _updateBP() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const stride = this.stride;

    if (this.update === "sync") {
      for (let i = 1; i <= N; i++) {
        for (let j = 1; j <= M; j++) {
          for (let d = 0; d < 4; d++) {
            const s = this._calcMessageBP(i, j, d, this.mesPrev, false);
            if (!(s > 0) || !Number.isFinite(s)) {
              return { ok: false, row: i, col: j };
            }
            const base = ((i * stride + j) * 4 + d) * L;
            this._writeNormalizedMessage(this.mes, base, s);
          }
        }
      }
      return { ok: true };
    }

    const isWP = this.update === "wp";
    // Order matches WangTilingBP.py: [UP, DOWN, LEFT, RIGHT]
    const order = [UP, DOWN, LEFT, RIGHT];
    for (const d of order) {
      for (let i = 1; i <= N; i++) {
        for (let j = 1; j <= M; j++) {
          const s = this._calcMessageBP(i, j, d, this.mes, isWP);
          if (!(s > 0) || !Number.isFinite(s)) {
            return { ok: false, row: i, col: j };
          }
          const base = ((i * stride + j) * 4 + d) * L;
          this._writeNormalizedMessage(this.mes, base, s);
        }
      }
    }
    return { ok: true };
  }

  _updateBP2() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const stride = this.stride;
    const init = this.initiative;
    const lam = this.damping;
    const v = this._scratchV;
    const w = this._scratchW;

    // Alternating bipartite (checkerboard) update matching update_message_BP2
    for (const parity of [1, 0]) {
      for (let i = 1; i <= N; i++) {
        for (let j = ((parity + i) % 2) + 1; j <= M; j += 2) {
          const aBase = (i * stride + j) * L;
          for (let d = 0; d < 4; d++) {
            const compatBase = d * L * L;
            for (let kk = 0; kk < L; kk++) {
              let acc = this.assumption[aBase + kk];
              for (let dd = 0; dd < 4; dd++) {
                if (dd === d) continue;
                const [ni, nj] = adjacentCell(i, j, dd);
                const mBase = ((ni * stride + nj) * 4 + oppDir(dd)) * L;
                acc += this.mes[mBase + kk];
              }
              w[kk] = acc;
            }

            let minMsg = Infinity;
            for (let k = 0; k < L; k++) {
              let best = Infinity;
              for (let kk = 0; kk < L; kk++) {
                const cost = w[kk] + (this.compat[compatBase + kk * L + k] === 1 ? init : 0.0);
                if (cost < best) best = cost;
              }
              v[k] = best;
              if (best < minMsg) minMsg = best;
            }

            // Subtract per-message minimum to keep min-sum costs bounded (leaves argmin invariant).
            const base = ((i * stride + j) * 4 + d) * L;
            if (lam === 0) {
              for (let k = 0; k < L; k++) {
                this.mes[base + k] = v[k] - minMsg;
              }
            } else {
              let shiftedMin = Infinity;
              for (let k = 0; k < L; k++) {
                const val = (1.0 - lam) * (v[k] - minMsg) + lam * this.mes[base + k];
                this.mes[base + k] = val;
                if (val < shiftedMin) shiftedMin = val;
              }
              for (let k = 0; k < L; k++) {
                this.mes[base + k] -= shiftedMin;
              }
            }
          }
        }
      }
    }
  }

  _computeBeliefs() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const stride = this.stride;

    if (this.mode === "bp") {
      for (let i = 1; i <= N; i++) {
        for (let j = 1; j <= M; j++) {
          const cIdx = i * stride + j;
          const bBase = cIdx * L;
          let s = 0;
          for (let k = 0; k < L; k++) {
            const val =
              this.assumption[bBase + k] *
              this.mes[((i - 1) * stride + j) * 4 * L + DOWN * L + k] *
              this.mes[(i * stride + (j - 1)) * 4 * L + RIGHT * L + k] *
              this.mes[((i + 1) * stride + j) * 4 * L + UP * L + k] *
              this.mes[(i * stride + (j + 1)) * 4 * L + LEFT * L + k];
            this.belief[bBase + k] = val;
            s += val;
          }
          if (s > 0 && Number.isFinite(s)) {
            const invS = 1.0 / s;
            for (let k = 0; k < L; k++) {
              const p = this.belief[bBase + k] * invS;
              this.belief[bBase + k] = p;
              this.probs[bBase + k] = p;
            }
          } else {
            for (let k = 0; k < L; k++) {
              this.belief[bBase + k] = 0;
              this.probs[bBase + k] = 0;
            }
          }
          let bestK = 0;
          let bestP = this.belief[bBase];
          for (let k = 1; k < L; k++) {
            if (this.belief[bBase + k] > bestP) {
              bestP = this.belief[bBase + k];
              bestK = k;
            }
          }
          this.assignment[cIdx] = bestK;
        }
      }
    } else {
      const tau = this.temperature;
      for (let i = 1; i <= N; i++) {
        for (let j = 1; j <= M; j++) {
          const cIdx = i * stride + j;
          const bBase = cIdx * L;
          let minCost = Infinity;
          let bestK = 0;
          for (let k = 0; k < L; k++) {
            let cost =
              this.mes[((i - 1) * stride + j) * 4 * L + DOWN * L + k] +
              this.mes[(i * stride + (j - 1)) * 4 * L + RIGHT * L + k] +
              this.mes[((i + 1) * stride + j) * 4 * L + UP * L + k] +
              this.mes[(i * stride + (j + 1)) * 4 * L + LEFT * L + k];
            if (this.assumption[bBase + k] >= 50.0) {
              cost += this.assumption[bBase + k];
            }
            this.belief[bBase + k] = cost;
            if (cost < minCost) {
              minCost = cost;
              bestK = k;
            }
          }
          this.assignment[cIdx] = bestK;

          // Probability distribution for Shannon entropy / belief heatmap
          if (tau <= 1e-6) {
            let count = 0;
            for (let k = 0; k < L; k++) {
              if (Math.abs(this.belief[bBase + k] - minCost) <= 1e-9) count++;
            }
            const pTie = count > 0 ? 1.0 / count : 0;
            for (let k = 0; k < L; k++) {
              this.probs[bBase + k] = Math.abs(this.belief[bBase + k] - minCost) <= 1e-9 ? pTie : 0;
            }
          } else {
            let s = 0;
            const invTau = 1.0 / tau;
            for (let k = 0; k < L; k++) {
              const z = -(this.belief[bBase + k] - minCost) * invTau;
              const val = z > -700 ? Math.exp(z) : 0;
              this.probs[bBase + k] = val;
              s += val;
            }
            const invS = s > 0 ? 1.0 / s : 0;
            for (let k = 0; k < L; k++) {
              this.probs[bBase + k] *= invS;
            }
          }
        }
      }
    }
  }

  _computeMetrics() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const stride = this.stride;
    const invLn2 = 1.0 / Math.LN2;
    let sumH = 0;
    let maxH = 0;

    for (let i = 1; i <= N; i++) {
      for (let j = 1; j <= M; j++) {
        const cIdx = i * stride + j;
        const pBase = cIdx * L;
        let h = 0;
        let maxP = 0;
        for (let k = 0; k < L; k++) {
          const p = this.probs[pBase + k];
          if (p > maxP) maxP = p;
          if (p > 1e-15) {
            h -= p * Math.log(p) * invLn2;
          }
        }
        if (!Number.isFinite(h) || h < 0) h = 0;
        this.entropies[cIdx] = h;
        this.maxBeliefs[cIdx] = maxP;
        sumH += h;
        if (h > maxH) maxH = h;
      }
    }

    this.meanEntropy = N * M > 0 ? sumH / (N * M) : 0;
    this.maxEntropy = maxH;
    this.mismatchStats = computeMismatchStats(this.tiles, N, M, this.assignment);
  }

  _tieBreak() {
    const N = this.N;
    const M = this.M;
    const L = this.L;
    const stride = this.stride;

    let maxTieBrf = 0.0;
    let bestRow = 0;
    let bestCol = 0;
    for (let i = 1; i <= N; i++) {
      for (let j = 1; j <= M; j++) {
        const bBase = (i * stride + j) * L;
        let maxBrf = 0.0;
        for (let k = 0; k < L; k++) {
          if (this.belief[bBase + k] > maxBrf) maxBrf = this.belief[bBase + k];
        }
        if (maxBrf < 1.0 - TIE_EPS && maxBrf > maxTieBrf) {
          maxTieBrf = maxBrf;
          bestRow = i;
          bestCol = j;
        }
      }
    }

    if (maxTieBrf === 0.0) return null;

    const bBase = (bestRow * stride + bestCol) * L;
    let bestK = 0;
    let bestV = this.belief[bBase];
    for (let k = 1; k < L; k++) {
      if (this.belief[bBase + k] > bestV) {
        bestV = this.belief[bBase + k];
        bestK = k;
      }
    }
    for (let k = 0; k < L; k++) this.assumption[bBase + k] = 0;
    this.assumption[bBase + bestK] = 1.0;
    return { row: bestRow, col: bestCol, tile: bestK };
  }

  _backtrack(reasonRow, reasonCol) {
    while (this.history.length > 0) {
      const snap = this.history.pop();
      this.backtrackCount++;
      this.mes.set(snap.mes);
      this.assumption.set(snap.assumption);
      if (snap.tie) {
        const base = this._cellIdx(snap.tie.row, snap.tie.col) * this.L;
        this.assumption[base + snap.tie.tile] = 0;
        let hasAllowed = false;
        for (let k = 0; k < this.L; k++) {
          if (this.assumption[base + k] > 0) {
            hasAllowed = true;
            break;
          }
        }
        if (hasAllowed) {
          this.lastEvent = {
            type: "backtrack",
            row: snap.tie.row,
            col: snap.tie.col,
            tile: snap.tie.tile,
            reasonRow,
            reasonCol,
          };
          return true;
        }
      }
    }
    this.status = "contradiction";
    this.lastEvent = { type: "contradiction", row: reasonRow, col: reasonCol };
    return false;
  }

  step() {
    if (
      this.status === "converged" ||
      this.status === "contradiction" ||
      this.status === "max_steps"
    ) {
      return this.getSnapshot();
    }

    if (this.stepCount >= this.maxSteps) {
      this.status = "max_steps";
      return this.getSnapshot();
    }

    this.stepCount++;
    this.status = "running";
    this.lastEvent = { type: "step" };
    this.mesPrev.set(this.mes);

    if (this.mode === "bp") {
      const res = this._updateBP();
      if (!res.ok) {
        const ok = this._backtrack(res.row, res.col);
        if (!ok) {
          this._computeBeliefs();
          this._computeMetrics();
          return this.getSnapshot();
        }
      } else {
        if (this.tieBreakEnabled) {
          if (this.stepCount % this.forceTieBreakEvery === 0) {
            if (this.skipForceTieBreak) {
              this.skipForceTieBreak = false;
            } else {
              // Save snapshot before tie-break so backtracking can undo and exclude this tile.
              const prevMes = this.mes.slice();
              const prevAssump = this.assumption.slice();
              this._computeBeliefs();
              const tie = this._tieBreak();
              if (!tie) {
                this.status = "converged";
                this.lastEvent = { type: "converged" };
              } else {
                this.history.push({ mes: prevMes, assumption: prevAssump, tie });
                if (this.history.length > MAX_HISTORY) this.history.shift();
                this.lastTie = tie;
                this.tieBreakCount++;
                this.lastEvent = { type: "tie_break", forced: true, ...tie };
              }
            }
          }

          if (this.status !== "converged") {
            const diff = this._messageDiff();
            this.lastDiff = diff;
            if (diff < this.epsilon) {
              const prevMes = this.mes.slice();
              const prevAssump = this.assumption.slice();
              this._computeBeliefs();
              const tie = this._tieBreak();
              if (!tie) {
                this.status = "converged";
                this.lastEvent = { type: "converged" };
              } else {
                this.history.push({ mes: prevMes, assumption: prevAssump, tie });
                if (this.history.length > MAX_HISTORY) this.history.shift();
                this.lastTie = tie;
                this.tieBreakCount++;
                this.skipForceTieBreak = true;
                this.lastEvent = { type: "tie_break", forced: false, ...tie };
              }
            }
          } else {
            this.lastDiff = this._messageDiff();
          }
        } else {
          const diff = this._messageDiff();
          this.lastDiff = diff;
          if (diff < this.epsilon) {
            this.status = "converged";
            this.lastEvent = { type: "converged" };
          }
        }
      }

      if (this.lastEvent.type === "backtrack") {
        this.lastDiff = this._messageDiff();
      }
      this._computeBeliefs();
      this._computeMetrics();
    } else {
      this._updateBP2();
      this.lastDiff = this._messageDiff();
      this._computeBeliefs();
      this._computeMetrics();
      if (this.mismatchStats.total === 0) {
        this.status = "converged";
        this.lastEvent = { type: "converged" };
      }
    }

    if (this.status === "running" && this.stepCount >= this.maxSteps) {
      this.status = "max_steps";
    }
    return this.getSnapshot();
  }

  _messageDiff() {
    let sumSq = 0;
    for (let idx = 0; idx < this.msgLen; idx++) {
      const d = this.mes[idx] - this.mesPrev[idx];
      sumSq += d * d;
    }
    return Math.sqrt(sumSq);
  }

  setTemperature(tau) {
    this.temperature = Math.max(0, Math.min(5, Number(tau)));
    this._computeBeliefs();
    this._computeMetrics();
  }

  getCellProbs(row, col) {
    const out = new Float64Array(this.L);
    if (row < 1 || row > this.N || col < 1 || col > this.M) return out;
    const base = this._cellIdx(row, col) * this.L;
    for (let k = 0; k < this.L; k++) out[k] = this.probs[base + k];
    return out;
  }

  getCellCosts(row, col) {
    const out = new Float64Array(this.L);
    if (row < 1 || row > this.N || col < 1 || col > this.M) return out;
    const base = this._cellIdx(row, col) * this.L;
    for (let k = 0; k < this.L; k++) out[k] = this.belief[base + k];
    return out;
  }

  getCellEntropy(row, col) {
    if (row < 1 || row > this.N || col < 1 || col > this.M) return 0;
    return this.entropies[this._cellIdx(row, col)];
  }

  getCellTile(row, col) {
    if (row < 1 || row > this.N || col < 1 || col > this.M) return -1;
    return this.assignment[this._cellIdx(row, col)];
  }

  isCellPinned(row, col) {
    for (const c of this.constraints) {
      if (c.row === row && c.col === col && c.allowed.length > 0) return c;
    }
    return null;
  }

  getSnapshot() {
    const maxLog = this.L > 1 ? Math.log2(this.L) : 1;
    return {
      step: this.stepCount,
      diff: this.lastDiff,
      conflicts: this.mismatchStats.total,
      maxEdges: this.mismatchStats.maxPossible,
      validity: this.mismatchStats.validity,
      meanEntropy: this.meanEntropy,
      maxEntropy: this.maxEntropy,
      maxPossibleEntropy: maxLog,
      tieBreaks: this.tieBreakCount,
      backtracks: this.backtrackCount,
      status: this.status,
      lastEvent: this.lastEvent,
    };
  }
}

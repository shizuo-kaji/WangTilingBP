// Main UI controller for the Wang Tiling Belief Propagation web demo

import {
  TILE_PRESETS,
  EDGE_COLOR_MAP,
  EDGE_COLOR_NAMES,
  cloneTiles,
} from "./tiles.js";
import { WangTilingBPSolver } from "./bp.js";
import { WangGridRenderer, createMiniTileSVG } from "./render.js";
import { t } from "./i18n.js";

const state = {
  lang: "en",
  presetId: "culik",
  tileEntries: [], // [{ tuple: [t,l,b,r], enabled: true, origIndex: 0 }]
  activeToOriginal: [],
  originalToActive: new Map(),
  nextOrigIndex: 0,
  userPins: new Map(), // "row,col" -> origIndex
  usePresetPin: true,
  mode: "bp",
  update: "udlr",
  N: 6,
  M: 6,
  damping: 0.0,
  temperature: 0.0,
  noise: 0.0,
  initiative: -1.0,
  seed: 42,
  tieBreak: true,
  overlay: "entropy",
  showIndices: true,
  showColors: false,
  speed: 8, // steps per second
  selectedCell: { row: 1, col: 1 },
  playing: false,
  rafId: null,
  lastFrameTime: 0,
  stepAccum: 0,
};

const els = {};
let solver = null;
let renderer = null;

function cacheElements() {
  const ids = [
    "page-title",
    "page-subtitle",
    "repo-link",
    "lang-toggle",
    "stat-step",
    "stat-delta",
    "stat-conflicts",
    "stat-validity",
    "stat-entropy",
    "stat-backtracks",
    "btn-play",
    "btn-step",
    "btn-reset",
    "btn-export",
    "input-speed",
    "val-speed",
    "status-badge",
    "grid-canvas",
    "select-overlay",
    "chk-indices",
    "chk-colors",
    "legend-ramp-wrap",
    "legend-ramp",
    "legend-low",
    "legend-high",
    "inspector-badge",
    "inspector-tile-preview",
    "inspector-cell-title",
    "inspector-entropy-text",
    "btn-unpin-cell",
    "belief-list",
    "select-preset",
    "preset-desc",
    "chk-preset-pin",
    "select-mode",
    "field-update",
    "select-update",
    "input-rows",
    "val-rows",
    "input-cols",
    "val-cols",
    "input-damping",
    "val-damping",
    "input-temp",
    "val-temp",
    "temp-hint",
    "input-noise",
    "val-noise",
    "field-initiative",
    "input-initiative",
    "val-initiative",
    "input-seed",
    "btn-rand-seed",
    "field-tiebreak",
    "chk-tiebreak",
    "active-tile-count",
    "tile-list",
    "add-edge-0",
    "add-edge-1",
    "add-edge-2",
    "add-edge-3",
    "btn-add-tile",
    "editor-error",
    "eq-bp",
    "eq-belief",
    "eq-bp2",
    "eq-belief-note",
  ];
  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
}

function populateStaticSelects() {
  // Preset selector
  els["select-preset"].replaceChildren();
  for (const preset of Object.values(TILE_PRESETS)) {
    const opt = document.createElement("option");
    opt.value = preset.id;
    opt.textContent = preset.name[state.lang];
    els["select-preset"].appendChild(opt);
  }
  els["select-preset"].value = state.presetId;

  // Add-tile edge color selectors (0..7)
  for (let d = 0; d < 4; d++) {
    const sel = els[`add-edge-${d}`];
    const prev = sel.value || String(d % 5);
    sel.replaceChildren();
    for (let c = 0; c < EDGE_COLOR_MAP.length; c++) {
      const opt = document.createElement("option");
      opt.value = String(c);
      opt.textContent = `${c}: ${EDGE_COLOR_NAMES[c][state.lang]}`;
      sel.appendChild(opt);
    }
    sel.value = prev;
  }
}

function loadPreset(presetId) {
  const preset = TILE_PRESETS[presetId] || TILE_PRESETS.culik;
  state.presetId = preset.id;
  state.tileEntries = cloneTiles(preset.tiles).map((tuple, idx) => ({
    tuple,
    enabled: true,
    origIndex: idx,
  }));
  state.nextOrigIndex = state.tileEntries.length;
  state.userPins.clear();
  state.usePresetPin = Boolean(preset.defaultConstraint);
  els["chk-preset-pin"].checked = state.usePresetPin;
  els["chk-preset-pin"].disabled = !preset.defaultConstraint;
  els["preset-desc"].textContent = preset.shortDesc[state.lang];
  els["editor-error"].textContent = "";
  rebuildSolver();
  renderTileEditor();
}

function buildActiveTilesAndConstraints() {
  const activeTiles = [];
  const activeToOriginal = [];
  const originalToActive = new Map();

  for (const entry of state.tileEntries) {
    if (!entry.enabled) continue;
    originalToActive.set(entry.origIndex, activeTiles.length);
    activeToOriginal.push(entry.origIndex);
    activeTiles.push([entry.tuple[0], entry.tuple[1], entry.tuple[2], entry.tuple[3]]);
  }

  state.activeToOriginal = activeToOriginal;
  state.originalToActive = originalToActive;

  const constraints = [];
  const preset = TILE_PRESETS[state.presetId];
  const presetConstraint =
    state.mode === "bp2" && preset.defaultBP2Constraint
      ? preset.defaultBP2Constraint
      : preset.defaultConstraint;

  if (state.usePresetPin && presetConstraint) {
    const mapped = presetConstraint.allowed
      .map((origK) => originalToActive.get(origK))
      .filter((k) => k !== undefined);
    if (mapped.length > 0 && presetConstraint.row <= state.N && presetConstraint.col <= state.M) {
      constraints.push({
        row: presetConstraint.row,
        col: presetConstraint.col,
        allowed: mapped,
        hard: false,
      });
    }
  }

  // User pins override any preset constraint at the same cell.
  for (const [key, origIdx] of state.userPins.entries()) {
    const [rStr, cStr] = key.split(",");
    const row = Number(rStr);
    const col = Number(cStr);
    const mapped = originalToActive.get(origIdx);
    if (mapped === undefined || row < 1 || row > state.N || col < 1 || col > state.M) continue;
    const existingIdx = constraints.findIndex((c) => c.row === row && c.col === col);
    if (existingIdx >= 0) constraints.splice(existingIdx, 1);
    constraints.push({ row, col, allowed: [mapped], hard: true });
  }

  return { activeTiles, constraints };
}

function rebuildSolver() {
  stopAnimation();
  const { activeTiles, constraints } = buildActiveTilesAndConstraints();

  // Clamp selected cell inside grid
  if (state.selectedCell) {
    state.selectedCell.row = Math.max(1, Math.min(state.N, state.selectedCell.row));
    state.selectedCell.col = Math.max(1, Math.min(state.M, state.selectedCell.col));
  }

  const opts = {
    tiles: activeTiles,
    N: state.N,
    M: state.M,
    mode: state.mode,
    update: state.update,
    damping: state.damping,
    temperature: state.temperature,
    noise: state.noise,
    seed: state.seed,
    tieBreak: state.tieBreak,
    initiative: state.initiative,
    constraints,
    maxSteps: state.mode === "bp2" ? 2000 : 10000,
  };

  if (!solver) {
    solver = new WangTilingBPSolver(opts);
  } else {
    solver.configure(opts);
  }

  updateModeVisibility();
  updateAllViews();
}

function updateModeVisibility() {
  const isBP = state.mode === "bp";
  const isWP = isBP && state.update === "wp";
  els["field-update"].style.display = isBP ? "" : "none";
  els["field-tiebreak"].style.display = isBP ? "" : "none";
  els["field-initiative"].style.display = isBP ? "none" : "";
  els["input-temp"].disabled = isWP;
  const hintKey = isWP ? "tempHintWP" : isBP ? "tempHintBP" : "tempHintBP2";
  els["temp-hint"].textContent = t(state.lang, hintKey);
}

function applyLanguage() {
  const lang = state.lang;
  document.documentElement.lang = lang;
  document.title = t(lang, "pageTitle");
  els["page-title"].textContent = t(lang, "pageTitle");
  els["page-subtitle"].textContent = t(lang, "subtitle");
  els["repo-link"].textContent = t(lang, "repoLink");
  els["lang-toggle"].textContent = t(lang, "langToggle");

  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = t(lang, key);
  });

  populateStaticSelects();
  const preset = TILE_PRESETS[state.presetId];
  els["preset-desc"].textContent = preset.shortDesc[lang];
  updateModeVisibility();
  updateLegend();
  updatePlayButton();
  renderTileEditor();
  updateAllViews();
}

function updateLegend() {
  const ov = state.overlay;
  if (ov === "none") {
    els["legend-ramp-wrap"].style.display = "none";
  } else {
    els["legend-ramp-wrap"].style.display = "";
    if (ov === "entropy") {
      els["legend-ramp"].className = "ramp-swatch ramp-entropy";
      els["legend-low"].textContent = t(state.lang, "legendLow");
      els["legend-high"].textContent = t(state.lang, "legendHighEntropy");
    } else {
      els["legend-ramp"].className = "ramp-swatch ramp-belief";
      els["legend-low"].textContent = "0.0";
      els["legend-high"].textContent = t(state.lang, "legendHighBelief");
    }
  }
}

function updatePlayButton() {
  els["btn-play"].textContent = state.playing ? t(state.lang, "pause") : t(state.lang, "play");
}

function statusDisplayText(snap) {
  if (snap.status === "ready") return t(state.lang, "statusReady");
  if (snap.status === "converged") {
    return snap.conflicts > 0
      ? t(state.lang, "statusConvergedConflicts")
      : t(state.lang, "statusConverged");
  }
  if (snap.status === "contradiction") return t(state.lang, "statusContradiction");
  if (snap.status === "max_steps") return t(state.lang, "statusMaxSteps");
  if (snap.lastEvent && snap.lastEvent.type === "tie_break") {
    return `${t(state.lang, "statusTieBreak")} (${snap.lastEvent.row},${snap.lastEvent.col})`;
  }
  if (snap.lastEvent && snap.lastEvent.type === "backtrack") {
    return `${t(state.lang, "statusBacktrack")} (${snap.lastEvent.row},${snap.lastEvent.col})`;
  }
  return t(state.lang, "statusRunning");
}

function updateTelemetry() {
  const snap = solver.getSnapshot();
  els["stat-step"].textContent = String(snap.step);
  els["stat-delta"].textContent = snap.diff < 1e-3 && snap.diff > 0
    ? snap.diff.toExponential(1)
    : snap.diff.toFixed(4);
  els["stat-conflicts"].textContent = `${snap.conflicts} / ${snap.maxEdges}`;
  els["stat-conflicts"].className = `metric-value ${snap.conflicts === 0 && snap.maxEdges > 0 ? "ok" : snap.conflicts > 0 ? "err" : ""}`;
  els["stat-validity"].textContent = `${snap.validity.toFixed(1)}%`;
  els["stat-validity"].className = `metric-value ${snap.conflicts === 0 && snap.maxEdges > 0 ? "ok" : ""}`;
  els["stat-entropy"].textContent = snap.meanEntropy.toFixed(2);
  els["stat-backtracks"].textContent = `${snap.tieBreaks} / ${snap.backtracks}`;

  const badge = els["status-badge"];
  badge.textContent = statusDisplayText(snap);
  const visualStatus =
    snap.status === "converged" && snap.conflicts > 0 ? "max_steps" : snap.status;
  badge.className = `status-badge ${visualStatus}`;

  const maxLogText = solver.L > 1 ? Math.log2(solver.L).toFixed(2) : "0.00";
  const beliefKind =
    state.mode === "bp2"
      ? state.temperature <= 1e-6
        ? "argmin ties"
        : `Boltzmann τ=${state.temperature.toFixed(2)}`
      : state.update === "wp"
        ? "WP scores"
        : state.temperature <= 1e-6
          ? "max-marginals at τ=0"
          : state.temperature === 1
            ? "approx. marginals at τ=1"
            : `soft-BP τ=${state.temperature.toFixed(2)}`;
  els["eq-belief-note"].textContent =
    `H(b_u) ∈ [0, log₂(${solver.L}) = ${maxLogText}] ${t(state.lang, "bitsUnit")} (${beliefKind}).`;
}

function renderInspector() {
  const cell = state.selectedCell;
  const listEl = els["belief-list"];
  const previewEl = els["inspector-tile-preview"];
  listEl.replaceChildren();
  previewEl.replaceChildren();

  if (!cell || solver.L === 0) {
    els["inspector-badge"].textContent = "—";
    els["inspector-cell-title"].textContent = t(state.lang, "noCellSelected");
    els["inspector-entropy-text"].textContent = "";
    els["btn-unpin-cell"].disabled = true;
    return;
  }

  const { row, col } = cell;
  const pin = solver.isCellPinned(row, col);
  const key = `${row},${col}`;
  const hasUserPin = state.userPins.has(key);
  const chosenActive = solver.getCellTile(row, col);
  const h = solver.getCellEntropy(row, col);
  const probs = solver.getCellProbs(row, col);
  const costs = state.mode === "bp2" ? solver.getCellCosts(row, col) : null;

  const pinLabel = pin
    ? !pin.hard && state.mode === "bp2"
      ? t(state.lang, "softPriorBadge")
      : t(state.lang, "pinnedBadge")
    : "";
  els["inspector-badge"].textContent = `(${row}, ${col})${pinLabel ? " • " + pinLabel : ""}`;
  if (chosenActive >= 0 && chosenActive < solver.tiles.length) {
    previewEl.appendChild(createMiniTileSVG(solver.tiles[chosenActive], 38));
  }
  const origChosen = chosenActive >= 0 ? state.activeToOriginal[chosenActive] : -1;
  els["inspector-cell-title"].textContent =
    `${t(state.lang, "cellLabel")} (${row}, ${col}) → #${origChosen}`;
  els["inspector-entropy-text"].textContent =
    `${t(state.lang, "entropyBits")}: ${h.toFixed(3)} ${t(state.lang, "bitsUnit")}`;

  const preset = TILE_PRESETS[state.presetId];
  const isPresetPinCell =
    state.usePresetPin &&
    preset.defaultConstraint &&
    preset.defaultConstraint.row === row &&
    preset.defaultConstraint.col === col;
  els["btn-unpin-cell"].disabled = !hasUserPin && !isPresetPinCell;

  // Sort tile indices by probability descending (then index ascending)
  const order = Array.from({ length: solver.L }, (_, k) => k);
  order.sort((a, b) => probs[b] - probs[a] || a - b);

  for (const k of order) {
    const origIdx = state.activeToOriginal[k];
    const p = probs[k];
    const rowEl = document.createElement("div");
    rowEl.className = `belief-row${k === chosenActive ? " is-active" : ""}`;

    const idxEl = document.createElement("div");
    idxEl.className = "belief-idx";
    idxEl.textContent = String(origIdx);

    const svgEl = createMiniTileSVG(solver.tiles[k], 26);

    const barWrap = document.createElement("div");
    barWrap.className = "belief-bar-wrap";
    const bar = document.createElement("div");
    bar.className = "belief-bar";
    bar.style.width = `${Math.max(0, Math.min(100, p * 100)).toFixed(1)}%`;
    barWrap.appendChild(bar);

    const valEl = document.createElement("div");
    valEl.className = "belief-val";
    if (costs) {
      valEl.textContent = `${costs[k].toFixed(1)}`;
      valEl.title = `p=${p.toFixed(3)}, ${t(state.lang, "costPrefix")}=${costs[k].toFixed(3)}`;
    } else {
      valEl.textContent = p.toFixed(3);
    }

    const pinBtn = document.createElement("button");
    pinBtn.type = "button";
    pinBtn.className = "btn-sm";
    pinBtn.style.padding = "2px 6px";
    pinBtn.style.fontSize = "0.7rem";
    pinBtn.textContent = t(state.lang, "pinTile");
    pinBtn.addEventListener("click", () => {
      state.userPins.set(key, origIdx);
      rebuildSolver();
    });

    rowEl.appendChild(idxEl);
    rowEl.appendChild(svgEl);
    rowEl.appendChild(barWrap);
    rowEl.appendChild(valEl);
    rowEl.appendChild(pinBtn);
    listEl.appendChild(rowEl);
  }
}

function renderTileEditor() {
  const listEl = els["tile-list"];
  listEl.replaceChildren();
  const enabledCount = state.tileEntries.filter((e) => e.enabled).length;
  els["active-tile-count"].textContent = `${t(state.lang, "activeCount")}: ${enabledCount} / ${state.tileEntries.length}`;

  for (let i = 0; i < state.tileEntries.length; i++) {
    const entry = state.tileEntries[i];
    const item = document.createElement("div");
    item.className = `tile-item${entry.enabled ? "" : " disabled"}`;

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = entry.enabled;
    chk.setAttribute("aria-label", `Enable tile ${entry.origIndex}`);
    chk.addEventListener("change", () => {
      if (!chk.checked && enabledCount <= 1) {
        chk.checked = true;
        els["editor-error"].textContent = t(state.lang, "minOneTile");
        return;
      }
      els["editor-error"].textContent = "";
      entry.enabled = chk.checked;
      rebuildSolver();
      renderTileEditor();
    });

    const svg = createMiniTileSVG(entry.tuple, 36, {
      onEdgeClick: (dir) => {
        const cur = entry.tuple[dir];
        const mod = cur >= 6 ? 8 : 6;
        entry.tuple[dir] = (cur + 1) % mod;
        els["editor-error"].textContent = "";
        rebuildSolver();
        renderTileEditor();
      },
    });

    const info = document.createElement("div");
    info.className = "tile-item-info";

    const topRow = document.createElement("div");
    topRow.className = "tile-item-top";
    const idxSpan = document.createElement("span");
    idxSpan.className = "tile-item-idx";
    idxSpan.textContent = `#${entry.origIndex}`;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "tile-remove";
    removeBtn.textContent = "×";
    removeBtn.title = t(state.lang, "removeTile");
    removeBtn.disabled = state.tileEntries.length <= 1;
    removeBtn.addEventListener("click", () => {
      if (entry.enabled && enabledCount <= 1) {
        els["editor-error"].textContent = t(state.lang, "minOneTile");
        return;
      }
      state.tileEntries.splice(i, 1);
      for (const [key, orig] of Array.from(state.userPins.entries())) {
        if (orig === entry.origIndex) state.userPins.delete(key);
      }
      els["editor-error"].textContent = "";
      rebuildSolver();
      renderTileEditor();
    });

    topRow.appendChild(idxSpan);
    topRow.appendChild(removeBtn);

    const tupleSpan = document.createElement("div");
    tupleSpan.className = "tile-tuple";
    tupleSpan.textContent = `(${entry.tuple.join(",")})`;

    info.appendChild(topRow);
    info.appendChild(tupleSpan);

    item.appendChild(chk);
    item.appendChild(svg);
    item.appendChild(info);
    listEl.appendChild(item);
  }
}

function updateAllViews() {
  renderer.render(solver, {
    overlay: state.overlay,
    showIndices: state.showIndices,
    showColors: state.showColors,
    selectedCell: state.selectedCell,
    activeToOriginal: state.activeToOriginal,
  });
  updateTelemetry();
  renderInspector();
}

function stepOnce() {
  const snap = solver.step();
  updateAllViews();
  if (
    snap.status === "converged" ||
    snap.status === "contradiction" ||
    snap.status === "max_steps"
  ) {
    stopAnimation();
  }
}

function tick(now) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (now - state.lastFrameTime) / 1000);
  state.lastFrameTime = now;
  state.stepAccum += dt * state.speed;

  const stepsToRun = Math.min(5, Math.floor(state.stepAccum));
  if (stepsToRun > 0) {
    state.stepAccum -= stepsToRun;
    let snap = null;
    for (let s = 0; s < stepsToRun; s++) {
      snap = solver.step();
      if (
        snap.status === "converged" ||
        snap.status === "contradiction" ||
        snap.status === "max_steps"
      ) {
        stopAnimation();
        break;
      }
    }
    updateAllViews();
  }

  if (state.playing) {
    state.rafId = requestAnimationFrame(tick);
  }
}

function startAnimation() {
  if (state.playing) return;
  if (
    solver.status === "converged" ||
    solver.status === "contradiction" ||
    solver.status === "max_steps"
  ) {
    solver.reset();
  }
  state.playing = true;
  state.lastFrameTime = performance.now();
  state.stepAccum = 0;
  updatePlayButton();
  state.rafId = requestAnimationFrame(tick);
}

function stopAnimation() {
  state.playing = false;
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  updatePlayButton();
}

function renderEquations() {
  if (!window.katex || typeof window.katex.render !== "function") return;
  const equations = [
    [
      els["eq-bp"],
      "m_{u \\to d}(k) \\propto \\left( \\sum_{k' \\sim_d k} \\left[ a_u(k') \\prod_{d' \\neq d} m_{\\mathrm{adj}(u,d') \\to \\bar{d'}}(k') \\right]^{1/\\tau} \\right)^{\\tau}",
    ],
    [
      els["eq-belief"],
      "b_u(k) \\propto a_u(k) \\prod_{d \\in \\{U,L,D,R\\}} m_{\\mathrm{in},d}(k), \\quad H(b_u) = -\\sum_{k} b_u(k) \\log_2 b_u(k)",
    ],
    [
      els["eq-bp2"],
      "m_{u \\to d}(k) = \\min_{k'} \\left[ c(k', k, d) + a_u(k') + \\sum_{d' \\neq d} m_{\\mathrm{adj}(u,d') \\to \\bar{d'}}(k') \\right]",
    ],
  ];
  for (const [el, tex] of equations) {
    try {
      window.katex.render(tex, el, { displayMode: true, throwOnError: false });
    } catch {
      // Keep plain-text fallback already inside el.
    }
  }
}

function bindEvents() {
  els["lang-toggle"].addEventListener("click", () => {
    state.lang = state.lang === "en" ? "ja" : "en";
    applyLanguage();
  });

  els["btn-play"].addEventListener("click", () => {
    if (state.playing) stopAnimation();
    else startAnimation();
  });

  els["btn-step"].addEventListener("click", () => {
    stopAnimation();
    stepOnce();
  });

  els["btn-reset"].addEventListener("click", () => {
    stopAnimation();
    solver.reset();
    updateAllViews();
  });

  els["btn-export"].addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = `wang-tiling-${state.presetId}-${state.N}x${state.M}.png`;
    link.href = els["grid-canvas"].toDataURL("image/png");
    link.click();
  });

  els["input-speed"].addEventListener("input", () => {
    state.speed = Number(els["input-speed"].value);
    els["val-speed"].textContent = String(state.speed);
  });

  els["select-overlay"].addEventListener("change", () => {
    state.overlay = els["select-overlay"].value;
    updateLegend();
    updateAllViews();
  });

  els["chk-indices"].addEventListener("change", () => {
    state.showIndices = els["chk-indices"].checked;
    updateAllViews();
  });

  els["chk-colors"].addEventListener("change", () => {
    state.showColors = els["chk-colors"].checked;
    updateAllViews();
  });

  els["grid-canvas"].addEventListener("click", (ev) => {
    const cell = renderer.hitTest(ev.clientX, ev.clientY);
    if (cell) {
      state.selectedCell = cell;
      updateAllViews();
    }
  });

  els["btn-unpin-cell"].addEventListener("click", () => {
    if (!state.selectedCell) return;
    const key = `${state.selectedCell.row},${state.selectedCell.col}`;
    const hadUser = state.userPins.delete(key);
    const preset = TILE_PRESETS[state.presetId];
    if (
      !hadUser &&
      state.usePresetPin &&
      preset.defaultConstraint &&
      preset.defaultConstraint.row === state.selectedCell.row &&
      preset.defaultConstraint.col === state.selectedCell.col
    ) {
      state.usePresetPin = false;
      els["chk-preset-pin"].checked = false;
    }
    rebuildSolver();
  });

  els["select-preset"].addEventListener("change", () => {
    loadPreset(els["select-preset"].value);
  });

  els["chk-preset-pin"].addEventListener("change", () => {
    state.usePresetPin = els["chk-preset-pin"].checked;
    rebuildSolver();
  });

  els["select-mode"].addEventListener("change", () => {
    state.mode = els["select-mode"].value;
    // Match Python defaults when switching modes.
    if (state.mode === "bp2" && state.noise === 0) {
      state.noise = 0.1;
      els["input-noise"].value = "0.10";
      els["val-noise"].textContent = "0.10";
    } else if (state.mode === "bp" && state.noise === 0.1) {
      state.noise = 0.0;
      els["input-noise"].value = "0";
      els["val-noise"].textContent = "0.00";
    }
    rebuildSolver();
  });

  els["select-update"].addEventListener("change", () => {
    state.update = els["select-update"].value;
    rebuildSolver();
  });

  els["input-rows"].addEventListener("input", () => {
    state.N = Number(els["input-rows"].value);
    els["val-rows"].textContent = String(state.N);
    rebuildSolver();
  });

  els["input-cols"].addEventListener("input", () => {
    state.M = Number(els["input-cols"].value);
    els["val-cols"].textContent = String(state.M);
    rebuildSolver();
  });

  els["input-damping"].addEventListener("input", () => {
    state.damping = Number(els["input-damping"].value);
    els["val-damping"].textContent = state.damping.toFixed(2);
    solver.damping = state.damping;
  });

  els["input-temp"].addEventListener("input", () => {
    state.temperature = Number(els["input-temp"].value);
    els["val-temp"].textContent = state.temperature.toFixed(2);
    solver.setTemperature(state.temperature);
    updateAllViews();
  });

  els["input-noise"].addEventListener("input", () => {
    state.noise = Number(els["input-noise"].value);
    els["val-noise"].textContent = state.noise.toFixed(2);
    rebuildSolver();
  });

  els["input-initiative"].addEventListener("input", () => {
    state.initiative = Number(els["input-initiative"].value);
    els["val-initiative"].textContent = state.initiative.toFixed(1);
    solver.initiative = state.initiative;
  });

  els["input-seed"].addEventListener("change", () => {
    const v = parseInt(els["input-seed"].value, 10);
    state.seed = Number.isFinite(v) ? v : 42;
    els["input-seed"].value = String(state.seed);
    rebuildSolver();
  });

  els["btn-rand-seed"].addEventListener("click", () => {
    state.seed = Math.floor(Math.random() * 100000);
    els["input-seed"].value = String(state.seed);
    rebuildSolver();
  });

  els["chk-tiebreak"].addEventListener("change", () => {
    state.tieBreak = els["chk-tiebreak"].checked;
    solver.tieBreakEnabled = state.tieBreak;
  });

  els["btn-add-tile"].addEventListener("click", () => {
    const tuple = [0, 1, 2, 3].map((d) => Number(els[`add-edge-${d}`].value));
    state.tileEntries.push({
      tuple,
      enabled: true,
      origIndex: state.nextOrigIndex++,
    });
    els["editor-error"].textContent = "";
    rebuildSolver();
    renderTileEditor();
  });

  window.addEventListener("resize", () => {
    updateAllViews();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.playing) stopAnimation();
  });

  els["belief-list"].addEventListener("pointerdown", () => {
    // Pause playback so rebuilding the inspector list never drops a Pin click.
    if (state.playing) stopAnimation();
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = ev.target && ev.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") return;
    if (ev.code === "Space") {
      ev.preventDefault();
      if (state.playing) stopAnimation();
      else startAnimation();
    } else if (ev.key === ".") {
      ev.preventDefault();
      stopAnimation();
      stepOnce();
    } else if (ev.key === "r" || ev.key === "R") {
      ev.preventDefault();
      stopAnimation();
      solver.reset();
      updateAllViews();
    }
  });
}

function init() {
  cacheElements();
  renderer = new WangGridRenderer(els["grid-canvas"]);
  populateStaticSelects();
  bindEvents();
  loadPreset("culik");
  updateLegend();
  updatePlayButton();
  renderEquations();
  // In case KaTeX deferred script finishes slightly after module init
  window.addEventListener("load", renderEquations, { once: true });
}

init();

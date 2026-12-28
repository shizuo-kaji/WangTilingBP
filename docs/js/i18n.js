// Bilingual UI dictionary (English / Japanese)

export const I18N = {
  en: {
    pageTitle: "Wang Tiling by Belief Propagation",
    subtitle: "Interactive Solver for Edge-Matching Constraints",
    repoLink: "GitHub Repository",
    langToggle: "日本語",

    // Telemetry
    statStep: "Iteration",
    statDelta: "Message Δ",
    statConflicts: "Conflicts",
    statValidity: "Validity",
    statEntropy: "Mean H(b)",
    statBacktracks: "Tie-breaks / BT",
    statusReady: "Ready",
    statusRunning: "Running",
    statusConverged: "Converged",
    statusConvergedConflicts: "Converged (conflicts)",
    statusContradiction: "Contradiction",
    statusMaxSteps: "Max steps",
    statusTieBreak: "Tie-break",
    statusBacktrack: "Backtrack",

    // Controls
    play: "Play",
    pause: "Pause",
    step: "Step",
    reset: "Reset",
    exportPng: "Save PNG",
    speed: "Speed",
    overlayLabel: "Overlay",
    overlayNone: "None",
    overlayEntropy: "Entropy H(b)",
    overlayMaxBelief: "Max belief",
    showIndices: "Tile indices",
    showColors: "Edge color IDs",

    // Legend
    legendLow: "0.0 (certain)",
    legendHighEntropy: "log₂ L (uniform)",
    legendHighBelief: "1.0 (certain)",
    legendConflict: "Edge conflict",
    legendPinned: "Pinned cell",

    // Settings sidebar
    secPreset: "Tile Set",
    secSolver: "Solver Parameters",
    modeLabel: "Algorithm",
    modeBP: "bp — Max-Product / Soft-BP",
    modeBP2: "bp2 — Min-Sum Log-Domain",
    updateLabel: "Message Schedule",
    updateUDLR: "udlr — Async U→D→L→R",
    updateSync: "sync — Synchronous",
    updateWP: "wp — Warning Propagation",
    rowsLabel: "Rows (N)",
    colsLabel: "Columns (M)",
    dampingLabel: "Damping λ",
    tempLabel: "Temperature τ",
    tempHintBP: "0 = exact max-product; 1 = sum-product; >1 weights high-degree extensions",
    tempHintWP: "Not used in Warning Propagation (wp)",
    tempHintBP2: "0 = hard argmin ties; >0 = Boltzmann entropy",
    noiseLabel: "Init Noise σ",
    seedLabel: "PRNG Seed",
    randomizeSeed: "Random",
    tieBreakLabel: "Tie-breaking & backtracking (bp)",
    presetPinLabel: "Apply default (1,1) constraint",
    initiativeLabel: "Match reward (bp2)",

    // Tile editor
    secTiles: "Tile Set Editor",
    tilesHint: "Click an edge triangle to cycle its color. Toggle checkboxes to enable/disable tiles.",
    addTile: "Add Tile",
    removeTile: "Remove",
    minOneTile: "At least one tile must remain enabled.",
    activeCount: "Active",
    edgeT: "Top",
    edgeL: "Left",
    edgeB: "Bottom",
    edgeR: "Right",

    // Inspector
    secInspector: "Cell Belief Inspector",
    inspectorHint: "Click any cell in the grid to inspect its belief distribution or pin a tile.",
    cellLabel: "Cell",
    entropyBits: "Entropy",
    bitsUnit: "bits",
    pinTile: "Pin",
    unpinCell: "Unpin cell",
    pinnedBadge: "Pinned",
    softPriorBadge: "Soft prior",
    beliefColTile: "Tile",
    beliefColVal: "Belief / Cost",
    costPrefix: "cost",
    noCellSelected: "No cell selected",

    // Math section
    secMath: "Formulation & Scheme",
    schemeCaption:
      "Figure: (1) Each Wang tile is represented by the 4-tuple (top, left, bottom, right) with matching condition t[k'][d] = t[k][opp(d)]. (2) On the grid factor graph, the outgoing message from (i,j) along direction d combines the local assumption a_{i,j} and the three incoming messages excluding d. (3) Iterative message updates alternate with belief evaluation, tie-breaking, and backtracking.",
    eqMaxProductTitle: "Max-Product / Soft-BP (mode bp)",
    eqBeliefTitle: "Belief & Shannon Entropy",
    eqMinSumTitle: "Min-Sum Log-Domain BP (mode bp2)",
    eqNoteBP:
      "When τ → 0⁺, the generalized ℓ_{1/τ} update reduces to the exact max-product update in WangTilingBP.py; at τ = 1 it yields exact sum-product BP, while τ > 1 amplifies high-degree compatible extensions. Damping λ ∈ [0, 1) blends new and old normalized messages while preserving exact zeros.",
    eqNoteBP2:
      "Alternating checkerboard sweeps pass costs with reward c = −1 for matching edges and 0 for mismatches. Per-message minimum shifting preserves argmin while preventing unbounded drift.",
    secRefs: "References",
    footerNote: "Zero-build ES2022 implementation based on WangTilingBP.py. All computation runs locally in the browser.",
  },
  ja: {
    pageTitle: "確率伝播法による Wang タイリング",
    subtitle: "辺色一致制約の対話的ソルバー",
    repoLink: "GitHub リポジトリ",
    langToggle: "EN",

    // Telemetry
    statStep: "反復回数",
    statDelta: "メッセージ差 Δ",
    statConflicts: "辺衝突",
    statValidity: "適合率",
    statEntropy: "平均 H(b)",
    statBacktracks: "タイ解消 / 戻し",
    statusReady: "待機",
    statusRunning: "実行中",
    statusConverged: "収束",
    statusConvergedConflicts: "収束（衝突あり）",
    statusContradiction: "矛盾",
    statusMaxSteps: "上限到達",
    statusTieBreak: "タイ解消",
    statusBacktrack: "バックトラック",

    // Controls
    play: "再生",
    pause: "一時停止",
    step: "1ステップ",
    reset: "リセット",
    exportPng: "PNG保存",
    speed: "速度",
    overlayLabel: "オーバーレイ",
    overlayNone: "なし",
    overlayEntropy: "エントロピー H(b)",
    overlayMaxBelief: "最大信念値",
    showIndices: "タイル番号",
    showColors: "辺色ID",

    // Legend
    legendLow: "0.0（確定）",
    legendHighEntropy: "log₂ L（一様）",
    legendHighBelief: "1.0（確定）",
    legendConflict: "辺の不一致",
    legendPinned: "固定セル",

    // Settings sidebar
    secPreset: "タイル集合",
    secSolver: "ソルバー設定",
    modeLabel: "アルゴリズム",
    modeBP: "bp — Max-Product / Soft-BP",
    modeBP2: "bp2 — Min-Sum 対数領域",
    updateLabel: "更新順序",
    updateUDLR: "udlr — 非同期 U→D→L→R",
    updateSync: "sync — 同期更新",
    updateWP: "wp — 警告伝播 (WP)",
    rowsLabel: "行数 (N)",
    colsLabel: "列数 (M)",
    dampingLabel: "減衰係数 λ",
    tempLabel: "温度パラメータ τ",
    tempHintBP: "0 = 厳密 max-product / 1 = sum-product / >1 = 高次数拡張を強調",
    tempHintWP: "警告伝播 (wp) では未使用",
    tempHintBP2: "0 = argmin 同点一様 / >0 = ボルツマン分布",
    noiseLabel: "初期ノイズ σ",
    seedLabel: "乱数シード",
    randomizeSeed: "乱数生成",
    tieBreakLabel: "タイ解消とバックトラック (bp)",
    presetPinLabel: "既定の (1,1) 制約を適用",
    initiativeLabel: "一致報酬 (bp2)",

    // Tile editor
    secTiles: "タイル編集",
    tilesHint: "各辺の三角形をクリックすると色が切り替わります。チェックボックスで有効・無効を切り替えられます。",
    addTile: "タイル追加",
    removeTile: "削除",
    minOneTile: "有効なタイルが少なくとも1枚必要です。",
    activeCount: "有効数",
    edgeT: "上",
    edgeL: "左",
    edgeB: "下",
    edgeR: "右",

    // Inspector
    secInspector: "セル信念分布インスペクタ",
    inspectorHint: "格子内のセルをクリックすると、信念分布の確認やタイルの固定ができます。",
    cellLabel: "セル",
    entropyBits: "エントロピー",
    bitsUnit: "bits",
    pinTile: "固定",
    unpinCell: "固定解除",
    pinnedBadge: "固定中",
    softPriorBadge: "ソフト事前",
    beliefColTile: "タイル",
    beliefColVal: "信念値 / コスト",
    costPrefix: "コスト",
    noCellSelected: "セル未選択",

    // Math section
    secMath: "定式化と概略図",
    schemeCaption:
      "図: (1) 各 Wang タイルは (上, 左, 下, 右) の4つ組で表され、隣接条件は t[k'][d] = t[k][opp(d)]。(2) 格子ファクターグラフ上で、セル (i,j) から方向 d へ送るメッセージは、局所事前重み a_{i,j} と d を除く3方向からの入力メッセージのみを用いる。(3) メッセージ更新・信念評価・タイ解消・バックトラックを反復する。",
    eqMaxProductTitle: "Max-Product / Soft-BP (bp モード)",
    eqBeliefTitle: "信念値と Shannon エントロピー",
    eqMinSumTitle: "Min-Sum 対数領域 BP (bp2 モード)",
    eqNoteBP:
      "τ → 0⁺ のとき一般化 ℓ_{1/τ} 更新は WangTilingBP.py の厳密な max-product 更新に一致し、τ = 1 では sum-product BP になります（τ > 1 では適合隣接数の多いタイルが強調されます）。減衰係数 λ ∈ [0, 1) は厳密なゼロを保ったまま新旧の正規化メッセージを補間します。",
    eqNoteBP2:
      "市松模様の交互更新でコストを伝播します（一致エッジに報酬 c = −1、不一致に 0）。各メッセージから最小値を引くことで argmin を不変に保ったまま発散を防ぎます。",
    secRefs: "参考文献",
    footerNote: "WangTilingBP.py に基づくゼロビルド ES2022 実装。計算はすべてブラウザ内で実行されます。",
  },
};

export function t(lang, key) {
  return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
}

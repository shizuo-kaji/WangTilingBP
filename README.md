# Wang Tiling Solver with Belief Propagation

> **Interactive Web Demo:** Try the zero-build browser solver directly at [shizuo-kaji.github.io/WangTilingBP](https://shizuo-kaji.github.io/WangTilingBP/) (bilingual EN / 日本語). Supports live max-product / soft-BP / min-sum message passing, Shannon entropy heatmaps, edge-conflict highlighting, cell belief inspection and pinning, preset aperiodic sets (Culik 13, Jeandel–Rao 11) and periodic sets, and an inline tile editor.

## Overview

This repository contains a **Python implementation of a Wang Tiling solver based on Belief Propagation (BP)**, together with a companion browser implementation under [`docs/`](docs/). Wang tiling is a classic constraint satisfaction problem (CSP) where the goal is to tile a finite grid with square tiles such that adjacent tile edges share matching "colors." The project demonstrates how probabilistic inference techniques can be applied to combinatorial tiling problems.

The primary tile set used in the Python script is the **Culik tile set**, an aperiodic set of 13 Wang tiles (isomorphic to that of Culik 1996), which admits only non-periodic tilings of the plane.

![Belief propagation factor graph and edge-matching scheme](docs/assets/scheme.svg)

![Tiling example](tiling.png)


## Tile Set: Culik Tiles

The solver uses the following 13 tiles, where each tuple is `(top, left, bottom, right)`:

```
0  (0,1,2,0)
1  (0,1,0,2)
2  (0,0,2,2)
3  (1,0,0,1)
4  (1,2,2,1)
5  (1,2,0,0)
6  (3,3,1,3)
7  (2,3,0,3)
8  (0,3,1,4)
9  (0,3,3,4)
10 (3,4,1,4)
11 (2,4,0,4)
12 (0,4,0,3)
```

Because the Culik set is aperiodic, finding a valid tiling even on a modest grid is non-trivial and makes for a good benchmark of the BP solver.

## Requirements

- Python 3
- NumPy
- **Matplotlib** (optional — only needed for `--visualize` / `-o`)

## Quick Start

```bash
# Default: max-product BP with asynchronous UDLR updates
python WangTilingBP.py

# Min-sum log-domain BP
python WangTilingBP.py --mode bp2

# Smaller grid with synchronous updates
python WangTilingBP.py --N 4 --M 4 --update sync

# Note: main() hardcodes the Culik constraint {0,1,3,11} at (1,1);
# to run TEST_TILES in Python, call WangTiling_BP(..., constraints=[]).
# In the browser demo above, select "Test (4 tiles, periodic)" directly.

# Solve and display the colored tiling with mismatch stats
python WangTilingBP.py --N 4 --M 4 --visualize

# Solve and save a PNG (implies --visualize)
python WangTilingBP.py --N 4 --M 4 -o tiling.png
```

## Solver Modes

### Mode `bp` (default)

Max-product belief propagation with tie-breaking and backtracking.

- **Message update strategies**
  - `udlr` — asynchronous update in UP→DOWN→LEFT→RIGHT order (**default**, empirically fastest).
  - `sync` — synchronous update (uses the previous timestep for all cells).
  - `wp` — asynchronous **warning propagation** variant.
- **Tie-breaking & backtracking**
  - When messages converge but beliefs are still ambiguous, the solver forces a *tie-break* by fixing the most probable tile at the most certain ambiguous cell.
  - If a tie-break leads to a contradiction (zero probability), the solver backtracks, removes that assumption, and tries again.
- **Constraint support**
  - Specific cells can be pinned to a subset of allowed tiles via the internal `constraints` list.

### Mode `bp2`

Min-sum log-domain belief propagation with alternating (checkerboard) message updates.

- Messages encode **costs** (log probabilities); the solver picks the tile with the *minimum* total cost at each cell.
- Employs an **alternating bipartite update** pattern for faster parallel-like convergence.
- Simpler loop structure: runs for a fixed number of steps and prints the board after each iteration.

## Visualization

When `--visualize` (or `-o`) is provided, the script renders the final board as an image where:

- **Each tile is a square divided by both diagonals** into four triangles.
- **Each triangle is colored according to the corresponding edge** (top / left / bottom / right), making it easy to see which colors meet at a boundary.
- **Tile indices are printed at the centre** of each square.
- **Mismatched edges are highlighted with thick red lines** so you can instantly spot invalid adjacencies.
- **Statistics are printed** both to the terminal and as the figure title:
  - Number of mismatched edges vs. total possible edges
  - Validity percentage (e.g., `100.0%` for a perfect tiling)

## Command-Line Options

| Option | Description |
|--------|-------------|
| `--mode {bp,bp2}` | Select solver mode. `bp` = max-product with tie-breaking (default). `bp2` = min-sum log-domain. |
| `--update {sync,udlr,wp}` | BP message-update rule (`bp` mode only). Default: `udlr`. |
| `--N` | Number of rows. Default: `6`. |
| `--M` | Number of columns. Default: `6`. |
| `--max-steps` | Maximum number of BP iterations. Default: `10000`. |
| `--epsilon` | Convergence threshold for message difference. Default: `0.001 * N * M`. |
| `--force-tie-break` | Force a tie-break every *N* steps if convergence hasn't occurred (`bp` mode only). Default: `max(N*M/5, 10)`. |
| `--consistency-initiative` | Reward value for a matching edge color (`bp2` mode only). Default: `-1.0`. |
| `--tiles {culik,test}` | Tile set to use. Default: `culik`. |
| `-v`, `--visualize` | Render the final tiling as an image with colored tiles and mismatch annotations. |
| `-o`, `--output PATH` | Save the rendered figure to the given path. Implies `--visualize`. |

## Tuning Tips

- If the `bp` solver seems to get stuck or produces many faults, try adjusting `--force-tie-break` (a lower value forces decisions more aggressively).
- For large grids, `--update udlr` is usually much faster than `sync`.
- The `bp2` mode is more experimental; it may not always converge to a perfect tiling on difficult instances.

## Web Demo (`docs/`)

The interactive web version lives in [`docs/`](docs/) as zero-build ES2022 modules (`index.html`, `css/style.css`, `js/tiles.js`, `js/bp.js`, `js/render.js`, `js/i18n.js`, `js/main.js`) with no bundler or server-side runtime required. To preview locally:

```bash
python -m http.server -d docs 8000
```

## References

- H. Wang, *Proving theorems by pattern recognition — II*, Bell System Technical Journal 40(1): 1–41, 1961.
- K. Culik II, *An aperiodic set of 13 Wang tiles*, Discrete Mathematics 160(1–3): 245–251, 1996.
- E. Jeandel and M. Rao, *An aperiodic set of 11 Wang tiles*, Advances in Combinatorics, 2021 ([arXiv:1506.06492](https://arxiv.org/abs/1506.06492)).
- S. Labbé, *slabbe* Wang tile definitions ([github.com/seblabbe/slabbe](https://github.com/seblabbe/slabbe)).

## Acknowledgments

The interactive web demonstration (`docs/`), factor-graph schematic (`docs/assets/scheme.svg`), GitHub Pages workflow, and associated README updates were developed with AI coding assistance and reviewed before publication.

## License

MIT License. See [LICENSE](LICENSE).

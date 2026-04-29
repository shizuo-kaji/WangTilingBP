#!/usr/bin/env python3
# Wang Tiling Solver based on Belief Propagation
# 2014-2015
# S. Kaji
#
# Unified script supporting both max-product BP (with tie-breaking / backtracking)
# and min-sum log-domain BP (with bipartite updates).
# Select the solver mode and parameters via command-line arguments.

import argparse
import numpy as np

# Optional visualization (requires matplotlib)
try:
    import matplotlib
    import matplotlib.pyplot as plt
    _HAS_MATPLOTLIB = True
except ImportError:  # pragma: no cover
    _HAS_MATPLOTLIB = False

# ==============================================================================
# Tile definitions
# ==============================================================================
CULIK_TILES = [
    (0, 1, 2, 0),
    (0, 1, 0, 2),
    (0, 0, 2, 2),
    (1, 0, 0, 1),
    (1, 2, 2, 1),
    (1, 2, 0, 0),
    (3, 3, 1, 3),
    (2, 3, 0, 3),
    (0, 3, 1, 4),
    (0, 3, 3, 4),
    (3, 4, 1, 4),
    (2, 4, 0, 4),
    (0, 4, 0, 3),
]

TEST_TILES = [
    (0, 1, 0, 0),
    (0, 0, 1, 1),
    (1, 1, 1, 0),
    (1, 1, 0, 1),
]

# ==============================================================================
# Common utilities
# ==============================================================================
UP = 0
LEFT = 1
DOWN = 2
RIGHT = 3
DIRECTIONS = {UP, LEFT, DOWN, RIGHT}

EDGE_COLOR_MAP = {
    0: "#E8E8E8",   # light gray (almost white)
    1: "#E41A1C",   # red
    2: "#4DAF4A",   # green
    3: "#377EB8",   # blue
    4: "#FF7F00",   # orange
}


def adjacent(i, j, direction):
    if direction == UP:
        return (i - 1, j)
    elif direction == LEFT:
        return (i, j - 1)
    elif direction == DOWN:
        return (i + 1, j)
    elif direction == RIGHT:
        return (i, j + 1)


def valid_dirs(N, M, i, j):
    check = DIRECTIONS.copy()
    if i == 1:
        check -= {UP}
    if i == N:
        check -= {DOWN}
    if j == 1:
        check -= {LEFT}
    if j == M:
        check -= {RIGHT}
    return check


# ==============================================================================
# Visualization
# ==============================================================================
def compute_mismatch_stats(tiles, N, M, result):
    """Return total mismatches, max possible, and lists of horizontal / vertical mismatches."""
    h_mismatches = []
    for i in range(1, N):
        for j in range(1, M + 1):
            if tiles[result[i, j]][DOWN] != tiles[result[i + 1, j]][UP]:
                h_mismatches.append((i, j))

    v_mismatches = []
    for i in range(1, N + 1):
        for j in range(1, M):
            if tiles[result[i, j]][RIGHT] != tiles[result[i, j + 1]][LEFT]:
                v_mismatches.append((i, j))

    total = len(h_mismatches) + len(v_mismatches)
    max_possible = (N - 1) * M + N * (M - 1)
    return total, max_possible, h_mismatches, v_mismatches


def visualize_solution(tiles, N, M, result, output_path=None, mode_name=""):
    if not _HAS_MATPLOTLIB:
        print("Warning: matplotlib is not installed; skipping visualization.")
        return None

    total, max_possible, h_mismatches, v_mismatches = compute_mismatch_stats(tiles, N, M, result)

    fig, ax = plt.subplots(figsize=(max(4, M * 1.2), max(4, N * 1.2)))
    font_size = max(6, 10 - max(N, M) // 2)

    # Draw mismatch annotations first (so they appear behind tile borders)
    for (i, j) in h_mismatches:
        x0, y = j - 1, N - i
        ax.plot([x0, x0 + 1], [y, y], color="red", linewidth=4, zorder=2)
    for (i, j) in v_mismatches:
        x, y0 = j, N - i
        ax.plot([x, x], [y0, y0 + 1], color="red", linewidth=4, zorder=2)

    # Draw each tile
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            tile_idx = result[i, j]
            x = j - 1
            y = N - i
            top, left, bottom, right = tiles[tile_idx]
            cx, cy = x + 0.5, y + 0.5

            # Four triangles formed by the two diagonals
            ax.fill([x, x + 1, cx], [y + 1, y + 1, cy],
                    color=EDGE_COLOR_MAP.get(top, "gray"), edgecolor="none", zorder=1)
            ax.fill([x + 1, x + 1, cx], [y + 1, y, cy],
                    color=EDGE_COLOR_MAP.get(right, "gray"), edgecolor="none", zorder=1)
            ax.fill([x + 1, x, cx], [y, y, cy],
                    color=EDGE_COLOR_MAP.get(bottom, "gray"), edgecolor="none", zorder=1)
            ax.fill([x, x, cx], [y, y + 1, cy],
                    color=EDGE_COLOR_MAP.get(left, "gray"), edgecolor="none", zorder=1)

            # Diagonal guide lines (subtle)
            ax.plot([x, x + 1], [y + 1, y], color="black", linewidth=0.3, alpha=0.4, zorder=3)
            ax.plot([x + 1, x], [y + 1, y], color="black", linewidth=0.3, alpha=0.4, zorder=3)

            # Tile index at centre
            ax.text(cx, cy, str(tile_idx), ha="center", va="center",
                    fontsize=font_size, color="black", alpha=0.85,
                    fontweight="bold", zorder=4)

    # Outer grid border
    ax.plot([0, M, M, 0, 0], [0, 0, N, N, 0], color="black", linewidth=1.0, zorder=3)

    # Title with statistics
    stats = (
        f"Mode: {mode_name}  |  Grid: {N}×{M}  |  "
        f"Mismatches: {total} / {max_possible}  |  "
        f"Validity: {(max_possible - total) / max_possible * 100:.1f}%"
    )
    ax.set_title(stats, fontsize=max(10, 12 - max(N, M) // 4), pad=10)

    ax.set_xlim(-0.3, M + 0.3)
    ax.set_ylim(-0.3, N + 0.6)
    ax.set_aspect("equal")
    ax.axis("off")
    plt.tight_layout()

    if output_path:
        plt.savefig(output_path, dpi=200, bbox_inches="tight")
        print("Visualization saved to: %s" % output_path)
    else:
        plt.show()

    plt.close(fig)
    return total


# ==============================================================================
# Mode A: Max-Product Belief Propagation (from WangTilingBP.py / BrickTiling.py)
# ==============================================================================
def init_message_BP(N, M, L):
    mes = np.ones([N + 2, M + 2, 4, L])
    for i in range(N + 2):
        for j in range(M + 2):
            for d in DIRECTIONS:
                mes[i, j, d] /= mes[i, j, d].sum()
    return mes


def init_assumption_BP(N, M, L, constraints):
    assumption = np.ones([N + 2, M + 2, L])
    for i in range(N + 2):
        for j in range(M + 2):
            assumption[i, j] /= assumption.sum()
    for c in constraints:
        v = np.zeros(L)
        for k in c[1]:
            v[k] = 1.0 / len(c[1])
        assumption[c[0]] = v
    return assumption


def consistent(tiles, k, kk, direction):
    return tiles[kk][(direction + 2) % 4] == tiles[k][direction]


def belief_BP(N, M, L, mes, assumption):
    b = np.zeros([N + 2, M + 2, L])
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            for k in range(L):
                b[i, j, k] = (
                    assumption[i, j, k]
                    * mes[i - 1, j, DOWN, k]
                    * mes[i, j - 1, RIGHT, k]
                    * mes[i + 1, j, UP, k]
                    * mes[i, j + 1, LEFT, k]
                )
            s = b[i, j].sum()
            if s > 0:
                b[i, j] /= s
    return b


def most_probable_BP(N, M, L, b):
    res = np.ndarray([N + 2, M + 2], dtype=int)
    for i in range(N + 2):
        for j in range(M + 2):
            res[i, j] = np.argmax(b[i, j])
    return res


def update_message_BP_sync(N, M, L, tiles, cur, prev, assumption):
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            for d in DIRECTIONS:
                v = np.zeros(L)
                for k in range(L):
                    for kk in range(L):
                        if consistent(tiles, kk, k, d) and assumption[i, j, kk] > 0:
                            val = assumption[i, j, kk]
                            for dd in DIRECTIONS - {d}:
                                val *= prev[adjacent(i, j, dd)][(dd + 2) % 4][kk]
                            v[k] = max(v[k], val)
                s = v.sum()
                if s == 0.0:
                    print("No solution at [%d,%d]" % (i, j))
                    return False
                else:
                    cur[i, j, d] = v / s
    return True


def update_message_BP_UDLR(N, M, L, tiles, cur, prev, assumption):
    for d in [UP, DOWN, LEFT, RIGHT]:
        for i in range(1, N + 1):
            for j in range(1, M + 1):
                v = np.zeros(L)
                for k in range(L):
                    for kk in range(L):
                        if consistent(tiles, kk, k, d) and assumption[i, j, kk] > 0:
                            val = assumption[i, j, kk]
                            for dd in DIRECTIONS - {d}:
                                val *= cur[adjacent(i, j, dd)][(dd + 2) % 4][kk]
                            v[k] = max(v[k], val)
                s = v.sum()
                if s == 0.0:
                    print("No solution at [%d,%d]" % (i, j))
                    return False
                else:
                    cur[i, j, d] = v / s
    return True


def update_message_WP_UDLR(N, M, L, tiles, cur, prev, assumption):
    for d in [UP, DOWN, LEFT, RIGHT]:
        for i in range(1, N + 1):
            for j in range(1, M + 1):
                v = np.ones(L)
                for k in range(L):
                    for kk in range(L):
                        if not consistent(tiles, kk, k, d):
                            val = assumption[i, j, kk]
                            for dd in DIRECTIONS - {d}:
                                val *= cur[adjacent(i, j, dd)][(dd + 2) % 4][kk]
                            v[k] -= val
                s = v.sum()
                if s == 0.0:
                    print("No solution at [%d,%d]" % (i, j))
                    return False
                else:
                    cur[i, j, d] = v / s
    return True


def fault_at_BP(tiles, N, M, board, i, j):
    flt = set()
    for d in valid_dirs(N, M, i, j):
        if not consistent(tiles, board[i, j], board[adjacent(i, j, d)], d):
            flt.add((i, j))
    return flt


def print_faults_BP(tiles, N, M, board, blf):
    gflt = set()
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            gflt |= fault_at_BP(tiles, N, M, board, i, j)
    if len(gflt) > 0:
        print("Number of faults: %d" % len(gflt))
        for g in gflt:
            print(g, np.round(blf[g], 2))
    return len(gflt)


def tie_break(N, M, L, b, assumption):
    max_tie_brf = 0.0
    max_tie_pos = (0, 0)
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            max_brf = np.max(b[i, j])
            if max_brf < 1.0 and max_brf > max_tie_brf:
                max_tie_brf = max_brf
                max_tie_pos = (i, j)
    if max_tie_brf == 0.0:
        return ((0, 0), 0)
    else:
        k = np.argmax(b[max_tie_pos])
        assumption[max_tie_pos] = np.zeros(L)
        assumption[max_tie_pos][k] = 1
        return (max_tie_pos, k)


def print_message(N, M, L, mes):
    for d in DIRECTIONS:
        for i in range(1, N + 1):
            print("direction: %d - row: %d" % (d, i))
            for j in range(1, M + 1):
                print(np.round(mes[i, j, d], 2))


def print_incoming_message(mes, i, j):
    for d in DIRECTIONS:
        print(np.round(mes[adjacent(i, j, d)][(d + 2) % 4], 2))


def WangTiling_BP(N, M, tiles, constraints, update_name, max_steps, epsilon,
                  force_tie_break_every):
    L = len(tiles)
    updaters = {
        "sync": update_message_BP_sync,
        "udlr": update_message_BP_UDLR,
        "wp": update_message_WP_UDLR,
    }
    update_func = updaters[update_name]

    print("Size %d x %d (BP mode: %s)\n" % (N, M, update_name))
    mes = init_message_BP(N, M, L)
    assumption = init_assumption_BP(N, M, L, constraints)

    NO_TIE = ((0, 0), 0)
    mes_history = [mes.copy()]
    assump_history = [assumption.copy()]
    skip_force_tie_break = False
    last_tie = NO_TIE

    for step in range(1, max_steps):
        mes_prev = mes.copy()
        if not update_func(N, M, L, tiles, mes, mes_prev, assumption):
            print("re-do last tie_break at %s having forced %d" % (last_tie[0], last_tie[1]))
            assumption = assump_history.pop()
            mes_prev = mes = mes_history.pop()
            assumption[last_tie[0]][last_tie[1]] = 0

        if step % force_tie_break_every == 0:
            if skip_force_tie_break:
                skip_force_tie_break = False
            else:
                mes_history.append(mes.copy())
                assump_history.append(assumption.copy())
                b = belief_BP(N, M, L, mes, assumption)
                last_tie = tie_break(N, M, L, b, assumption)
                if last_tie == NO_TIE:
                    break
                else:
                    print("force tie break at %s in %d-th iteration" % (last_tie[0], step))

        diff = np.linalg.norm(mes - mes_prev)
        if diff < epsilon:
            mes_history.append(mes.copy())
            assump_history.append(assumption.copy())
            b = belief_BP(N, M, L, mes, assumption)
            last_tie = tie_break(N, M, L, b, assumption)
            if last_tie == NO_TIE:
                break
            else:
                print("tie break at %s in %d-th iteration" % (last_tie[0], step))
                skip_force_tie_break = True

    final_belief = belief_BP(N, M, L, mes, assumption)
    result = most_probable_BP(N, M, L, final_belief)
    print(result[1:N + 1, 1:M + 1])
    print("Number of iteration: %d" % step)
    print_faults_BP(tiles, N, M, result, final_belief)
    return result


# ==============================================================================
# Mode B: Log-Domain Min-Sum BP (from WangTilingBP2.py)
# ==============================================================================
def init_message_BP2(N, M, L):
    return np.random.uniform(-0.1, 0.0, (N + 2, M + 2, 4, L))


def init_assumption_BP2(N, M, L, constraints):
    assumption = np.zeros([N + 2, M + 2, L])
    for c in constraints:
        for k in c[1]:
            assumption[c[0]][k] = -1
    return assumption


def consistency_BP2(tiles, initiative, k, kk, direction):
    if tiles[kk][(direction + 2) % 4] == tiles[k][direction]:
        return initiative
    else:
        return 0


def belief_BP2(N, M, L, mes):
    b = np.zeros([N + 2, M + 2, L])
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            for k in range(L):
                b[i, j, k] = (
                    mes[i - 1, j, DOWN, k]
                    + mes[i, j - 1, RIGHT, k]
                    + mes[i + 1, j, UP, k]
                    + mes[i, j + 1, LEFT, k]
                )
    return b


def most_probable_BP2(N, M, L, b):
    res = np.ndarray([N + 2, M + 2], dtype=int)
    for i in range(N + 2):
        for j in range(M + 2):
            res[i, j] = np.argmin(b[i, j])
    return res


def normalise(N, M, cur):
    """Log-domain normalisation (unused by default but available)."""
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            for d in DIRECTIONS:
                v = cur[i, j, d]
                cur[i, j, d] -= np.full_like(v, np.log(np.exp(v).sum()))


def update_message_BP2(N, M, L, tiles, initiative, cur, assumption):
    for step in [1, 0]:  # alternating bipartite update
        for i in range(1, N + 1):
            for j in range((step + i) % 2 + 1, M + 1, 2):
                for d in DIRECTIONS:
                    for k in range(L):
                        v = np.zeros(L)
                        for kk in range(L):
                            v[kk] = consistency_BP2(tiles, initiative, kk, k, d) + assumption[i, j, kk]
                            for dd in DIRECTIONS - {d}:
                                v[kk] += cur[adjacent(i, j, dd)][(dd + 2) % 4][kk]
                        cur[i, j, d, k] = min(v)
    return True


def fault_at_BP2(tiles, N, M, board, i, j):
    flt = set()
    for d in valid_dirs(N, M, i, j):
        if consistency_BP2(tiles, -1, board[i, j], board[adjacent(i, j, d)], d) == 0:
            flt.add((i, j))
    return flt


def print_faults_BP2(tiles, N, M, board, blf):
    gflt = set()
    for i in range(1, N + 1):
        for j in range(1, M + 1):
            gflt |= fault_at_BP2(tiles, N, M, board, i, j)
    if len(gflt) > 0:
        print("Number of faults: %d" % len(gflt))
        return len(gflt)
    else:
        print("No Faults")
        return 0


def WangTiling_BP2(N, M, tiles, constraints, max_steps, epsilon,
                   consistency_initiative):
    L = len(tiles)
    print("Size %d x %d (BP2 min-sum mode)\n" % (N, M))
    mes = init_message_BP2(N, M, L)
    assumption = init_assumption_BP2(N, M, L, constraints)

    step = 1
    while step < max_steps:
        print(step)
        update_message_BP2(N, M, L, tiles, consistency_initiative, mes, assumption)
        final_belief = belief_BP2(N, M, L, mes)
        result = most_probable_BP2(N, M, L, final_belief)
        print(result[1:N + 1, 1:M + 1])
        num_faults = print_faults_BP2(tiles, N, M, result, final_belief)
        if num_faults == 0:
            break
        step += 1

    print("Number of iteration: %d" % step)
    return result


# ==============================================================================
# Command-line interface
# ==============================================================================
def main():
    parser = argparse.ArgumentParser(
        description="Wang Tiling Solver using Belief Propagation"
    )
    parser.add_argument(
        "--mode",
        choices=["bp", "bp2"],
        default="bp",
        help="Solver mode: 'bp' = max-product with tie-breaking (default), "
             "'bp2' = min-sum log-domain BP",
    )
    parser.add_argument(
        "--update",
        choices=["sync", "udlr", "wp"],
        default="udlr",
        help="BP message update strategy (bp mode only): "
             "sync, udlr (default), or wp",
    )
    parser.add_argument(
        "--N", type=int, default=6, help="Number of rows (default: 6)"
    )
    parser.add_argument(
        "--M", type=int, default=6, help="Number of columns (default: 6)"
    )
    parser.add_argument(
        "--max-steps",
        type=int,
        default=10000,
        help="Maximum BP iterations (default: 10000)",
    )
    parser.add_argument(
        "--epsilon",
        type=float,
        default=None,
        help="Convergence threshold (default: 0.001 * N * M)",
    )
    parser.add_argument(
        "--force-tie-break",
        type=int,
        default=None,
        help="Force tie-break every N steps (bp mode only, "
             "default: max(N*M/5, 10))",
    )
    parser.add_argument(
        "--consistency-initiative",
        type=float,
        default=-1.0,
        help="Reward for a matching edge in bp2 mode (default: -1)",
    )
    parser.add_argument(
        "--tiles",
        choices=["culik", "test"],
        default="culik",
        help="Tile set to use (default: culik)",
    )
    parser.add_argument(
        "-v", "--visualize",
        action="store_true",
        default=False,
        help="Render the final tiling with colored tiles and mismatch highlights",
    )
    parser.add_argument(
        "-o", "--output",
        type=str,
        default=None,
        help="Save the rendered figure to the given path (implies --visualize)",
    )

    args = parser.parse_args()

    tiles = CULIK_TILES if args.tiles == "culik" else TEST_TILES
    epsilon = args.epsilon if args.epsilon is not None else 0.001 * args.N * args.M
    force_tie = (
        args.force_tie_break
        if args.force_tie_break is not None
        else max(args.N * args.M // 5, 10)
    )
    should_visualize = args.visualize or (args.output is not None)

    # Default constraints mirror the original scripts
    constraints = [((1, 1), {0, 1, 3, 11})] if args.mode == "bp" else [((1, 1), {1, 3, 11})]

    if args.mode == "bp":
        result = WangTiling_BP(
            args.N,
            args.M,
            tiles,
            constraints,
            args.update,
            args.max_steps,
            epsilon,
            force_tie,
        )
        mode_name = "bp-%s" % args.update
    else:
        result = WangTiling_BP2(
            args.N,
            args.M,
            tiles,
            constraints,
            args.max_steps,
            epsilon,
            args.consistency_initiative,
        )
        mode_name = "bp2"

    if should_visualize:
        total, max_possible, _, _ = compute_mismatch_stats(tiles, args.N, args.M, result)
        print("Mismatch statistics: %d / %d edges mismatch  (%.1f%% valid)" % (
            total, max_possible, (max_possible - total) / max_possible * 100))
        visualize_solution(
            tiles, args.N, args.M, result,
            output_path=args.output, mode_name=mode_name
        )


if __name__ == "__main__":
    main()

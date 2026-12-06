/**
 * A tiny deterministic pseudo-random generator (mulberry32).
 *
 * Determinism is the whole point: a bot with the same seed must make the same
 * decisions, so a search run can be reproduced later and two candidates can be
 * compared on identical matchups.
 */
export function makeRng(seed: number): () => number {
    let state = seed >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;

        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

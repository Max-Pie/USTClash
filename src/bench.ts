/**
 * The bench: plays whole matches with no rendering, then prints the numbers.
 *
 * Open `/bench.html` for the matchup table, or `/bench.html?search=1` to run
 * the parameter search. Nothing here is part of the game - it exists so a
 * parameter change can be judged by a scoreboard instead of a feeling.
 *
 * Every match is 1v1 on a FLAT floor: the bots cannot navigate platforms yet,
 * so a real map would add "who got stuck upstairs" to every result. Bots carry
 * a seeded random stream, which is what turns the table into percentages
 * instead of only 0% and 100%.
 */

import { Bot, DEFAULT_TUNING, EASY_REACTION, EASY_STRATEGY, EASY_TUNING } from './bot/bot';
import { Delayed } from './bot/delay';
import { makeRng } from './bot/rng';
import { Game } from './core/game';
import { PLAYERS, WEAPONS, WORLD } from './data';
import { buildPlayers } from './match';
import type { WeaponOverrides } from './match';

/** Matches per pair in table mode. Below ~30 the noise hides the signal. */
const MATCHES = 30;

/** Matches per pair for one search candidate. Fewer than this is too noisy. */
const SEARCH_MATCHES = 6;


/** A match undecided by this simulated time counts as a draw, s. */
const TIME_LIMIT = 600;

interface Side {
    id: string;
    wins: number;
    kills: number;
    deaths: number;
    dealt: number;
    taken: number;
    shots: number;
    hits: number;
    /** Deaths with no damage left: the map killed them. */
    fallDeaths: number;
    fallX: number;
    /** Per attack slot: shots, hits, damage. Index 0 = primary. */
    slotShots: [number, number];
    slotHits: [number, number];
    slotDamage: [number, number];
}

interface PairTotals {
    a: Side;
    b: Side;
    draws: number;
    matches: number;
    time: number;
}

function playMatch(
    indices: readonly number[],
    overrides: WeaponOverrides | undefined,
    seed: number,
): { game: Game; finished: boolean } {
    const game = new Game({
        game: WORLD.game,
        // The real map, platforms and all: the bots can now drop down and
        // avoid walking off an edge, so measuring on the actual arena is again
        // meaningful.
        platforms: WORLD.platforms,
        players: buildPlayers(indices, overrides),
        deathY: WORLD.deathY,
    });

    const easy = new URLSearchParams(location.search).has('easy');
    const bots = game.players.map((_, i) => {
        if (!easy) return new Bot(game, i, DEFAULT_TUNING, makeRng(seed + i * 7919));
        const slow = new Bot(game, i, EASY_TUNING, makeRng(seed + i * 7919), EASY_STRATEGY);
        return new Delayed(slow, EASY_REACTION);
    });

    const limit = Math.round(TIME_LIMIT / WORLD.game.dt);
    let steps = 0;
    while (!game.finished && steps < limit) {
        game.step(bots.map((bot) => bot.read()));
        steps += 1;
    }

    return { game, finished: game.finished };
}

function side(id: string): Side {
    return {
        id,
        wins: 0,
        kills: 0,
        deaths: 0,
        dealt: 0,
        taken: 0,
        shots: 0,
        hits: 0,
        fallDeaths: 0,
        fallX: 0,
        slotShots: [0, 0],
        slotHits: [0, 0],
        slotDamage: [0, 0],
    };
}

function runPair(
    indices: readonly number[],
    overrides: WeaponOverrides | undefined,
    matches: number,
    seedBase: number,
): PairTotals {
    const ids = indices.map((i) => PLAYERS[i]?.id ?? `#${i}`);
    const totals: PairTotals = {
        a: side(ids[0] ?? 'A'),
        b: side(ids[1] ?? 'B'),
        draws: 0,
        matches: 0,
        time: 0,
    };

    for (let m = 0; m < matches; m++) {
        const { game, finished } = playMatch(indices, overrides, seedBase + m * 131);

        totals.matches += 1;
        totals.time += game.time;
        if (!finished) totals.draws += 1;

        const sides = [totals.a, totals.b];
        for (let i = 0; i < 2; i++) {
            const stats = game.stats[i];
            const s = sides[i];
            if (stats === undefined || s === undefined) continue;

            if (stats.place === 1) s.wins += 1;
            s.kills += stats.kills;
            s.deaths += stats.deaths;
            s.dealt += stats.damageDealt;
            s.taken += stats.damageTaken;
            s.shots += stats.shots;
            s.hits += stats.hits;
            s.fallDeaths += stats.fallDeaths;
            s.fallX += stats.fallX;
            for (let k = 0; k < 2; k++) {
                s.slotShots[k] = (s.slotShots[k] ?? 0) + (stats.slotShots[k] ?? 0);
                s.slotHits[k] = (s.slotHits[k] ?? 0) + (stats.slotHits[k] ?? 0);
                s.slotDamage[k] = (s.slotDamage[k] ?? 0) + (stats.slotDamage[k] ?? 0);
            }
        }
    }

    return totals;
}

function percent(part: number, whole: number): string {
    if (whole <= 0) return '-';
    return `${((part / whole) * 100).toFixed(0)}%`;
}

function row(s: Side, matches: number): Record<string, string> {
    const n = Math.max(1, matches);
    return {
        student: s.id,
        wins: percent(s.wins, matches),
        kills: (s.kills / n).toFixed(2),
        deaths: (s.deaths / n).toFixed(2),
        falls: (s.fallDeaths / n).toFixed(2),
        'fall x': s.fallDeaths === 0 ? '-' : (s.fallX / s.fallDeaths).toFixed(1),
        'deal/match': (s.dealt / n).toFixed(0),
        'take/match': (s.taken / n).toFixed(0),
        accuracy: percent(s.hits, s.shots),
        'main acc': percent(s.slotHits[0] ?? 0, s.slotShots[0] ?? 0),
        'main shots': ((s.slotShots[0] ?? 0) / n).toFixed(0),
        'main dmg': ((s.slotDamage[0] ?? 0) / n).toFixed(0),
        'sec acc': percent(s.slotHits[1] ?? 0, s.slotShots[1] ?? 0),
        'sec shots': ((s.slotShots[1] ?? 0) / n).toFixed(0),
        'sec dmg': ((s.slotDamage[1] ?? 0) / n).toFixed(0),
    };
}

function pairs(): [number, number][] {
    const out: [number, number][] = [];
    for (let a = 0; a < PLAYERS.length; a++) {
        for (let b = a + 1; b < PLAYERS.length; b++) out.push([a, b]);
    }
    return out;
}

function runTable(): void {
    const lines: string[] = [];

    for (const [a, b] of pairs()) {
        const r = runPair([a, b], undefined, MATCHES, 1000 + a * 10 + b);
        const label =
            `${r.a.id} vs ${r.b.id} | avg length: ${(r.time / r.matches).toFixed(0)} s` +
            ` | draws: ${r.draws}`;

        console.log(label);
        console.table([row(r.a, r.matches), row(r.b, r.matches)]);
        lines.push(label, JSON.stringify([row(r.a, r.matches), row(r.b, r.matches)], null, 2), '');
    }

    const out = document.querySelector<HTMLPreElement>('#out');
    if (out !== null) out.textContent = lines.join('\n');
}
// ======================================================================
// SEARCH | tune EVERY weapon at once, by coordinate descent
// ======================================================================
//
// Tuning one weapon at a time is whack-a-mole: raising the bayonet moves the
// PHY-CHM pair, which then needs a benzene change, which moves CHM-CS... So
// the search treats all weapons as one vector of numbers and walks it
// downhill: for each knob, try a step up and a step down, keep whichever
// makes the three matchups most even. The step halves every pass, so it turns
// from a broad sweep into a fine comb.

interface Candidate {
    vecbltDamage: number;
    vecbltInterval: number;
    benzeneDamage: number;
    benzeneReload: number;
    benzeneVel: number;
    dumbDamage: number;
    homerDamage: number;
    tntDamage: number;
    bayonetDamage: number;
    bayonetInterval: number;
}

function overridesOf(c: Candidate): WeaponOverrides {
    return {
        vecblt: { damage: c.vecbltDamage, interval: c.vecbltInterval },
        benzene: {
            damage: c.benzeneDamage,
            reload: c.benzeneReload,
            projVel: c.benzeneVel,
        },
        dumb: { damage: c.dumbDamage },
        homer: { damage: c.homerDamage },
        tnt: { damage: c.tntDamage },
        bayonet: { damage: c.bayonetDamage, interval: c.bayonetInterval },
    };
}

/** Where each knob may move. Also the range a hand-edit should stay inside. */
const BOUNDS = {
    vecbltDamage: [8, 40],
    vecbltInterval: [0.08, 0.30],
    benzeneDamage: [5, 30],
    benzeneReload: [0.3, 1.2],
    benzeneVel: [8, 22],
    dumbDamage: [4, 25],
    homerDamage: [8, 40],
    tntDamage: [20, 90],
    bayonetDamage: [10, 60],
    bayonetInterval: [0.15, 0.5],
} as const;

type Knob = keyof typeof BOUNDS;

const KNOBS = Object.keys(BOUNDS) as Knob[];

function clampKnob(knob: Knob, v: number): number {
    const [lo, hi] = BOUNDS[knob];
    return Math.min(hi, Math.max(lo, v));
}

/** The numbers currently in `data/weapons.json`, as the search's starting point. */
function currentCandidate(): Candidate {
    const cfg = (id: string) => WEAPONS[id]?.config;

    return {
        vecbltDamage: cfg('vecblt')?.damage ?? 20,
        vecbltInterval: cfg('vecblt')?.interval ?? 0.2,
        benzeneDamage: cfg('benzene')?.damage ?? 10,
        benzeneReload: cfg('benzene')?.reload ?? 0.6,
        benzeneVel: cfg('benzene')?.projVel ?? 14,
        dumbDamage: cfg('dumb')?.damage ?? 9,
        homerDamage: cfg('homer')?.damage ?? 15,
        tntDamage: cfg('tnt')?.damage ?? 40,
        bayonetDamage: cfg('bayonet')?.damage ?? 30,
        bayonetInterval: cfg('bayonet')?.interval ?? 0.28,
    };
}

/** Lower is better: 0 means every pair is a perfect 50/50 with no draws. */
function scoreOf(c: Candidate): { score: number; detail: string } {
    const overrides = overridesOf(c);
    const details: string[] = [];
    let total = 0;

    for (const [a, b] of pairs()) {
        const r = runPair([a, b], overrides, SEARCH_MATCHES, 5000 + a * 10 + b);
        const rate = r.a.wins / Math.max(1, r.matches);
        total += Math.abs(rate - 0.5) + (r.draws / Math.max(1, r.matches)) * 0.5;
        details.push(`${r.a.id}-${r.b.id} ${(rate * 100).toFixed(0)}%`);
    }

    return { score: total / pairs().length, detail: details.join(' ') };
}

interface Result {
    c: Candidate;
    score: number;
    detail: string;
}

function evaluate(c: Candidate): Result {
    const { score, detail } = scoreOf(c);
    return { c, score, detail };
}

function runSearch(passes: number): void {
    let best = evaluate(currentCandidate());
    let evaluations = 1;
    const notes: string[] = [`start: ${best.score.toFixed(3)} (${best.detail})`];

    let step = 0.3;

    for (let pass = 0; pass < passes; pass++) {
        for (const knob of KNOBS) {
            const base = best.c[knob];

            for (const direction of [1, -1]) {
                const trial = { ...best.c };
                trial[knob] = clampKnob(knob, base * (1 + direction * step));
                if (trial[knob] === base) continue;

                const r = evaluate(trial);
                evaluations += 1;

                if (r.score < best.score) {
                    best = r;
                }
            }
        }

        notes.push(`pass ${pass + 1}: ${best.score.toFixed(3)} (${best.detail})`);
        step *= 0.5;
    }

    const c = best.c;
    const out = document.querySelector<HTMLPreElement>('#out');
    const text =
        `evaluations: ${evaluations}\n` +
        `${notes.join('\n')}\n` +
        `best score: ${best.score.toFixed(3)} (0 = every pair 50/50)\n` +
        `${best.detail}\n\n` +
        `vecblt.damage     ${c.vecbltDamage.toFixed(2)}\n` +
        `vecblt.interval   ${c.vecbltInterval.toFixed(3)}\n` +
        `benzene.damage    ${c.benzeneDamage.toFixed(2)}\n` +
        `benzene.reload    ${c.benzeneReload.toFixed(3)}\n` +
        `benzene.vel       ${c.benzeneVel.toFixed(1)}\n` +
        `dumb.damage       ${c.dumbDamage.toFixed(1)}\n` +
        `homer.damage      ${c.homerDamage.toFixed(1)}\n` +
        `tnt.damage        ${c.tntDamage.toFixed(1)}\n` +
        `bayonet.damage    ${c.bayonetDamage.toFixed(1)}\n` +
        `bayonet.interval  ${c.bayonetInterval.toFixed(3)}\n`;

    console.log(text);
    if (out !== null) out.textContent = text;
}

// ======================================================================

const params = new URLSearchParams(location.search);

if (params.has('probe')) {
    // Two easy bots, logging every death: when it happened and from where.
    const game = new Game({
        game: WORLD.game,
        platforms: WORLD.platforms,
        players: buildPlayers([0, 1]),
        deathY: WORLD.deathY,
    });

    const bots = game.players.map(
        (_, i) => new Delayed(
            new Bot(game, i, EASY_TUNING, makeRng(7 + i * 7919), EASY_STRATEGY),
            EASY_REACTION,
        ),
    );

    const lines: string[] = [];
    const lives = game.players.map((p) => p.state.life);

    for (let i = 0; i < 60 * 60; i++) {
        const before = game.players.map((p) => ({
            x: p.state.pos.x,
            y: p.state.pos.y,
            vy: p.state.vel.y,
            support: p.state.support === null ? null : p.state.support.yTop,
        }));

        game.step(bots.map((bot) => bot.read()));

        game.players.forEach((p, index) => {
            if (p.state.life !== lives[index]) {
                const b = before[index];
                lines.push(
                    `t=${(game.time).toFixed(2)} p${index} ` +
                        `x=${b?.x.toFixed(2)} y=${b?.y.toFixed(2)} vy=${b?.vy.toFixed(1)} ` +
                        `support=${b?.support}`,
                );
                lives[index] = p.state.life;
            }
        });
        if (lines.length >= 40) break;
    }

    const out = document.querySelector<HTMLPreElement>('#out');
    if (out !== null) out.textContent = lines.join('\n');
} else if (params.get('search') !== null) {
    const passes = Math.max(1, Number(params.get('search')) || 1);
    runSearch(passes);
} else {
    runTable();
}
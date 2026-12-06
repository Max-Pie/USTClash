/**
 * The game: owns every entity and advances them by a fixed step.
 *
 * This is the entry point of the core layer. The browser and Node both
 * call Game.step(); the only difference is who feeds input and who draws.
 */

import { Arena } from './arena';
import { Player } from './player';
import type { Proj, ProjWorld } from './proj';
import { Weapon } from './weapon';
import type { 
    GameConfig, 
    PlatformConfig, 
    PlayerConfig, 
    PlayerInput, 
    Vect
} from './types';

/** Initial state needed to construct a game. Will come from data/*.json. */
export interface GameInit {
    readonly game: GameConfig;
    readonly platforms: readonly PlatformConfig[];

    /** One config per player, in player order. */
    readonly players: readonly PlayerConfig[];

    /** Falling below this height (u) kills a player. */
    readonly deathY: number;
}

/**
 * One player's numbers for the whole match.
 *
 * Damage is measured by the game, not by the weapon: `resolveHits` compares HP
 * before and after a hit, so every weapon is accounted the same way and a
 * weapon that changes its own damage cannot lie about it.
 */
export interface PlayerStats {
    /** Damage this player dealt to OTHERS. */
    damageDealt: number;

    /** Damage this player took, from anyone including itself. */
    damageTaken: number;

    /** Projs this player launched. A volley counts once per proj. */
    shots: number;

    /** Hits this player landed on someone else. */
    hits: number;

    kills: number;
    deaths: number;

    /** Final place, 1 = winner. 0 while still undecided. */
    place: number;

    /** Deaths caused by falling off the map rather than by damage. */
    fallDeaths: number;

    /** Sum of the x positions where fall deaths happened (diagnostics). */
    fallX: number;

    /**
     * Per attack slot: projs launched, hits landed, damage dealt.
     *
     * Slot 0 is the primary weapon, slot 1 the secondary. Kept apart so the
     * bench can show that, say, a boomerang is at 35% of what it could do
     * while a bullet is at 80% - which is the difference between "the bot is
     * failing" and "the weapon is weak".
     */
    slotShots: number[];
    slotHits: number[];
    slotDamage: number[];
}

export class Game {
    /** Elapsed simulated time, s. */
    time: number;

    readonly game: GameConfig;
    readonly arena: Arena;
    readonly players: Player[];

    /** Every live proj on the field, in creation order. */
    readonly projs: Proj[];

    /** Attack slots, same order as `players`, each one [primary, secondary]. */
    readonly weapons: readonly (readonly (Weapon | null)[])[];

    /** Falling below this height kills a player. */
    readonly deathY: number;

    /** What every proj may see: the box it must stay in, and who is on it. */
    readonly world: ProjWorld;

    /** Match statistics, same order as `players`. */
    readonly stats: PlayerStats[];

    /** Who last hit each player, for kill credit; null = nobody. */
    private readonly lastHitBy: (Player | null)[];

    /**
     * Hits each proj has landed on each victim.
     *
     * Per victim, not per proj: a blast that catches its thrower first must
     * still be able to hurt the enemy standing next to it. A global counter
     * made the bomb harmless, because the owner's own-damage used up its one
     * allowed hit before anyone else was reached.
     */
    private readonly hitsLanded = new Map<Proj, Map<Player, number>>();

    /** When each proj last hit each victim, s. Spaces out a boomerang's passes. */
    private readonly lastHitAt = new Map<Proj, Map<Player, number>>();

    /** Projs that already counted toward the owner's shot accuracy. */
    private readonly credited = new Set<Proj>();

    /** True once the match is decided; steps are ignored after that. */
    private over: boolean;

    constructor(init: GameInit) {
        this.game = init.game;
        this.arena = new Arena(init.platforms);
        this.time = 0;
        this.players = init.players.map((config) => new Player(config));
        this.weapons = init.players.map((config) => [
            config.primary === null ? null : new Weapon(config.primary),
            config.secondary === null ? null : new Weapon(config.secondary),
        ]);
        this.projs = [];
        this.deathY = init.deathY;
        this.over = false;
        this.stats = init.players.map(() => ({
            damageDealt: 0,
            damageTaken: 0,
            shots: 0,
            hits: 0,
            kills: 0,
            deaths: 0,
            place: 0,
            fallDeaths: 0,
            fallX: 0,
            slotShots: [0, 0],
            slotHits: [0, 0],
            slotDamage: [0, 0],
        }));
        this.lastHitBy = init.players.map(() => null);

        // A proj is only gone once it is clearly off-screen, not when its
        // anchor crosses the edge: the art has width and should slide out.
        const margin = 2;
        const map = init.game.mapSize;
        this.world = {
            bounds: {
                minX: -margin,
                maxX: map.x + margin,
                minY: -margin,
                maxY: map.y + margin,
            },
            players: this.players,
            platforms: this.arena.platforms,
            gravity: init.game.gravity,
        };
    }

    /**
     * Advance one fixed step.
     *
     * @param inputs one input snapshot per player, same order as `players`.
     */
    step(inputs: readonly PlayerInput[]): void {
        if (this.over) return; /** The match is decided; nothing moves. */

        if (inputs.length !== this.players.length) {
            throw new Error(
                `input count (${inputs.length}) does not ` +
                `match player count (${this.players.length})`
            );
        }

        const dt = this.game.dt;
        const query = (pos: Vect) => this.arena.platformUnder(pos);

        for (let i = 0; i < this.players.length; i++) {
            const player = this.players[i];
            const input = inputs[i];
            if (player === undefined || input === undefined) continue;

            // An eliminated player is out of the match: no physics, no input.
            if (player.state.life <= 0) continue;

            player.step(dt, input, this.game.gravity, query, {
                minX: 0,
                maxX: this.game.mapSize.x,
            });
        }

        // Players only ever changed themselves; spawning and collisions are
        // consequences that span entities, so they are settled here.
        this.spawnAttacks(dt, inputs);

        for (const proj of this.projs) proj.step(dt, this.world);

        this.resolveHits();
        this.resolveDeaths();

        this.time += dt;
    }

    /**
     * Let every weapon decide whether it fires this step, then take whatever
     * it produced. The weapons own their timers; the game only knows the order.
     */
    private spawnAttacks(dt: number, inputs: readonly PlayerInput[]): void {
        for (let i = 0; i < this.players.length; i++) {
            const player = this.players[i];
            const input = inputs[i];
            const slots = this.weapons[i];
            if (player === undefined || input === undefined || slots === undefined) {
                continue;
            }

            // An eliminated player no longer attacks.
            if (player.state.life <= 0) continue;

            const dir: 1 | -1 = player.state.face === 'right' ? 1 : -1;
            const primary = slots[0];
            const secondary = slots[1];

            const fromPrimary =
                primary === null || primary === undefined
                    ? []
                    : primary.step(dt, input.primary, player, dir);
            const fromSecondary =
                secondary === null || secondary === undefined
                    ? []
                    : secondary.step(dt, input.secondary, player, dir);

            const fired: Proj[] = [...fromPrimary, ...fromSecondary];
            if (fired.length === 0) continue;

            this.projs.push(...fired);

            const stats = this.stats[i];
            if (stats !== undefined) {
                stats.shots += fired.length;
                stats.slotShots[0] = (stats.slotShots[0] ?? 0) + fromPrimary.length;
                stats.slotShots[1] = (stats.slotShots[1] ?? 0) + fromSecondary.length;
            }
        }
    }

    /**
     * Settle proj-versus-player hits, then clean up.
     *
     * Whether a proj reaches a player is the proj's own question (see
     * `Proj.hits`), so this loop only deals with turns and lifetimes: skip the
     * owner and the already-eliminated, stop asking once the proj died, and
     * keep the iteration going for piercing ones.
     */
    private resolveHits(): void {
        for (const proj of this.projs) {
            if (proj.dead) continue;

            for (const player of this.players) {
                // Only a weapon that deals self damage may hurt its own owner.
                if (player === proj.owner && proj.config.selfDamage <= 0) continue;
                if (player.state.life <= 0) continue;
                if (!proj.hits(player)) continue;

                const victimIndex = this.players.indexOf(player);
                const ownerIndex = this.players.indexOf(proj.owner);
                const before = player.state.hp;

                proj.hit(player);

                // Measure what the hit ACTUALLY did, so self damage, blast
                // falloff or a zero-damage touch are all credited correctly.
                const dealt = Math.max(0, before - player.state.hp);

                // A touch that deals nothing is not a hit: a bomb's fuse being
                // lit, or a blast ring passing someone it already burned. If
                // those consumed the budget, the real damage would never land.
                if (dealt <= 0) continue;

                let perVictim = this.hitsLanded.get(proj);
                if (perVictim === undefined) {
                    perVictim = new Map();
                    this.hitsLanded.set(proj, perVictim);
                }

                let perTime = this.lastHitAt.get(proj);
                if (perTime === undefined) {
                    perTime = new Map();
                    this.lastHitAt.set(proj, perTime);
                }

                perVictim.set(player, (perVictim.get(player) ?? 0) + 1);
                perTime.set(player, this.time);

                const victimStats = this.stats[victimIndex];
                if (victimStats !== undefined) victimStats.damageTaken += dealt;

                if (ownerIndex >= 0 && ownerIndex !== victimIndex) {
                    const ownerStats = this.stats[ownerIndex];
                    if (ownerStats !== undefined) {
                        ownerStats.damageDealt += dealt;

                        // Which slot produced this shot: the spawner and the
                        // weapon share one config object, so identity is enough
                        // and no extra plumbing is needed.
                        const slot = this.slotOfProj(ownerIndex, proj);
                        if (slot >= 0) {
                            ownerStats.slotDamage[slot] =
                                (ownerStats.slotDamage[slot] ?? 0) + dealt;
                            if (!this.credited.has(proj)) {
                                ownerStats.slotHits[slot] =
                                    (ownerStats.slotHits[slot] ?? 0) + 1;
                            }
                        }

                        // One shot counts as ONE hit however many bodies it
                        // catches: a blast that hits three people is still a
                        // shot that landed, not three. A second pass of the
                        // same boomerang is damage, not a second shot.
                        if (!this.credited.has(proj)) {
                            this.credited.add(proj);
                            ownerStats.hits += 1;
                        }
                    }

                    // Last hitter gets the kill if this damage finishes them.
                    this.lastHitBy[victimIndex] = proj.owner;
                }

                if (proj.dead) break;
            }
        }

        // Keep only surviving projectiles.
        for (let i = this.projs.length - 1; i >= 0; i--) {
            const proj = this.projs[i];
            if (proj === undefined || !proj.dead) continue;
            this.projs.splice(i, 1);
            this.hitsLanded.delete(proj);
            this.lastHitAt.delete(proj);
            this.credited.delete(proj);
        }
    }

    /** Which attack slot fired `proj`, or -1 when it cannot be told. */
    private slotOfProj(ownerIndex: number, proj: Proj): number {
        const slots = this.weapons[ownerIndex];
        if (slots === undefined) return -1;

        for (let i = 0; i < slots.length; i++) {
            const weapon = slots[i];
            if (weapon !== null && weapon !== undefined && weapon.spec.config === proj.config) {
                return i;
            }
        }

        return -1;
    }

    /** How many players are still in the match. */
    private aliveCount(): number {
        let alive = 0;
        for (const player of this.players) {
            if (player.state.life > 0) alive += 1;
        }
        return alive;
    }

    /** True once the match is decided; callers stop stepping it. */
    get finished(): boolean {
        return this.over;
    }

    /**
     * Spend a life on everyone who died, then respawn or eliminate them.
     *
     * A death costs exactly one life. With lives left the body comes back at
     * the spawn point with fresh weapons; out of lives the player leaves the
     * match, and their place is however many rivals were still standing.
     *
     * Falling below `deathY` counts as a death like any other, with no killer.
     */
    private resolveDeaths(): void {
        for (let i = 0; i < this.players.length; i++) {
            const player = this.players[i];
            const slots = this.weapons[i];
            const stats = this.stats[i];
            if (player === undefined) continue;

            const st = player.state;
            if (st.life <= 0) continue; /** Already eliminated. */

            const dead = st.hp <= 0 || st.pos.y < this.deathY;
            if (!dead) continue;

            st.life -= 1;
            if (stats !== undefined) {
                stats.deaths += 1;
                // No damage left when the fall itself did the killing.
                if (st.hp > 0) {
                    stats.fallDeaths += 1;
                    stats.fallX += st.pos.x;
                }
            }

            // Kill credit: the last hitter, unless the player killed itself.
            const killer = this.lastHitBy[i];
            if (killer !== null && killer !== undefined && killer !== player) {
                const killerIndex = this.players.indexOf(killer);
                const killerStats = this.stats[killerIndex];
                if (killerStats !== undefined) killerStats.kills += 1;
            }
            this.lastHitBy[i] = null;

            if (st.life > 0) {
                // Lives left: fresh body, fresh weapons, no leftover timers.
                player.respawn();
                if (slots !== undefined) {
                    for (const weapon of slots) weapon?.reset();
                }
                continue;
            }

            // Out of lives. Ranked by how many were still standing.
            if (stats !== undefined) stats.place = this.aliveCount() + 1;
            st.hp = 0;
            st.vel.x = 0;
            st.vel.y = 0;
        }

        this.checkOver();
    }

    /**
     * Decide the match once at most one player is left standing.
     *
     * A one-player match never ends: it is practice, not a contest.
     */
    private checkOver(): void {
        if (this.over || this.players.length < 2) return;
        if (this.aliveCount() > 1) return;

        this.over = true;

        // The survivor takes first place. If everyone died at once, the last
        // player out already took it when they were eliminated.
        for (let i = 0; i < this.players.length; i++) {
            const st = this.players[i]?.state;
            const stats = this.stats[i];
            if (st === undefined || stats === undefined) continue;
            if (st.life > 0 && stats.place === 0) stats.place = 1;
        }
    }
}

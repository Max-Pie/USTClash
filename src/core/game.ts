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

            player.step(dt, input, this.game.gravity, query);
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

            const dir: 1 | -1 = player.state.face === 'right' ? 1 : -1;
            const primary = slots[0];
            const secondary = slots[1];

            if (primary) this.projs.push(...primary.step(dt, input.primary, player, dir));
            if (secondary) this.projs.push(...secondary.step(dt, input.secondary, player, dir));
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

                proj.hit(player);
                if (proj.dead) break;
            }
        }

        // Keep only surviving projectiles.
        for (let i = this.projs.length - 1; i >= 0; i--) {
            const proj = this.projs[i];
            if (proj === undefined || !proj.dead) continue;
            this.projs.splice(i, 1);
        }
    }

    /**
     * Kill whoever needs killing, then respawn them.
     *
     * This is the second pass: players only ever change their own state, and
     * consequences that span entities are settled here, once, after everyone
     * has moved.
     *
     * Death will later take two stages: a death animation, then a respawn that
     * drops the player in from above the map. With no animation yet both stages
     * collapse into this single step, so the body simply vanishes and reappears
     * at the spawn point.
     */
    private resolveDeaths(): void {
        for (const player of this.players) {
            const st = player.state;

            const dead = st.hp <= 0 || st.pos.y < this.deathY;
            if (!dead) continue;

            // TEST MODE: lives are not spent, so nobody ever leaves the match.
            player.respawn();
        }
    }
}

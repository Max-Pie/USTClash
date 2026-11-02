/**
 * The game: owns every entity and advances them by a fixed step.
 *
 * This is the entry point of the core layer. The browser and Node both
 * call Game.step(); the only difference is who feeds input and who draws.
 */

import { Arena } from './arena';
import { Player } from './player';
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

    /** Falling below this height kills a player. */
    readonly deathY: number;

    constructor(init: GameInit) {
        this.game = init.game;
        this.arena = new Arena(init.platforms);
        this.time = 0;
        this.players = init.players.map((config) => new Player(config));
        this.deathY = init.deathY;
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

        this.resolveDeaths();

        this.time += dt;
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

            // No life left: a spent player stays out of the match for good.
            if (st.life <= 0) continue;

            const dead = st.hp <= 0 || st.pos.y < this.deathY;
            if (!dead) continue;

            // Stage 1: die. Stage 2 (animation) is a no-op today.
            // st.life -= 1;

            // Stage 3: only players with a life left come back.
            if (st.life > 0) player.respawn();
        }
    }
}

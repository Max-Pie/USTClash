/**
 * A scripted bot: enough to play a match, not enough to be fun to lose to.
 *
 * It is a `Controller` like the keyboard, so a player slot does not care which
 * one is plugged in. What it does is deliberately simple: pick the nearest
 * living enemy, walk at it, and fire when lined up. Every human weakness -
 * reaction delay, aim error, hesitation - is left out; those become knobs only
 * when a bot has to feel fair instead of being a measuring stick.
 */

import type { Game } from '../core/game';
import type { Player } from '../core/player';
import type { PlayerInput } from '../core/types';
import { WEAPONS } from '../data';
import type { Controller } from '../input/controller';
import { makeRng } from './rng';
import { threatsAgainst } from './threat';
import { wouldHit } from './ballistics';

/** What the bot aims at, in units. Tunable from the bench. */
export interface BotTuning {
    /** Fire only while the vertical gap is at most this, u. */
    readonly aimTolerance: number;

    /** Press jump when the target stands at least this much higher, u. */
    readonly jumpHeight: number;

    /** Never walk closer than this to a map edge, u. */
    readonly edgeMargin: number;

    /** How far from the preferred gap the bot may drift before it moves, u. */
    readonly spacing: number;

    /** Back off instead of trading when HP falls below this fraction. */
    readonly retreatHp: number;

    /** Only retreat when the enemy is also within this gap, u. */
    readonly panicRange: number;

    /**
     * How long one retreat lasts, s. Short on purpose: two bots have the same
     * top speed, so a bot that flees forever can never be caught and the match
     * would never end.
     */
    readonly retreatTime: number;

    /** After a retreat, fight on this long before panicking again, s. */
    readonly panicCooldown: number;

    /**
     * Chance per read of NOT pulling the trigger, 0..1. This is what gives a
     * bot human-like imperfection and, more importantly, what makes match
     * results vary instead of always 0% or 100%.
     */
    readonly hesitation: number;

    /** Drop through the floor when the target is at least this far below, u. */
    readonly dropHeight: number;

    /** How far ahead the bot looks before stepping to a platform's edge, u. */
    readonly edgeLookahead: number;

    /** Close in to melee when the enemy is at most this far, u. */
    readonly chargeRange: number;

    /** Only charge when the vertical gap is at most this, u. */
    readonly chargeHeight: number;

    /**
     * Only jump when the enemy is this close horizontally, u. Without it the
     * bot hops at every platform step, whatever the enemy is doing.
     */
    readonly jumpReach: number;

    /** Only drop through a floor when the enemy is this close horizontally, u. */
    readonly dropReach: number;

    /**
     * Keep at least this much room, u. Close enough to hit, far enough not to
     * be glued to the enemy's face: at 0 range the bot and the human overlap
     * and it stops being a fight.
     */
    readonly standoff: number;

    /** Back off after a melee swing instead of hugging the target, s. */
    readonly meleeBackoff: number;

    /** How long one voluntary backstep lasts, s. */
    readonly kiteTime: number;
}

export const DEFAULT_TUNING: BotTuning = {
    aimTolerance: 0.6,
    jumpHeight: 0.8,
    edgeMargin: 3.5,
    spacing: 0.8,
    retreatHp: 0.35,
    panicRange: 3,
    retreatTime: 0.35,
    panicCooldown: 1.2,
    hesitation: 0.12,
    dropHeight: 0.8,
    edgeLookahead: 0.35,
    chargeRange: 3.5,
    chargeHeight: 1.2,
    jumpReach: 1.5,
    dropReach: 1.8,
    standoff: 3,
    meleeBackoff: 0.5,
    kiteTime: 0.4,
};

/** Player half width, u: how much the body itself adds to a blade's reach. */
const BODY_HALF_X = 0.335;

const IDLE: PlayerInput = {
    up: false,
    down: false,
    left: false,
    right: false,
    primary: false,
    secondary: false,
};

/** A short-range weapon the bot is willing to walk into — or with — a fight. */
interface Melee {
    readonly slot: number;
    readonly min: number;
    readonly max: number;
    readonly ready: boolean;
}

/**
 * The bot's "personality": the handful of numbers that make two bots with the
 * same weapon feel like different players.
 *
 * Kept separate from `BotTuning` on purpose. Tuning is how the bot operates
 * (aim tolerance, edge caution); strategy is what it WANTS (how close to
 * fight, when to run, who to hunt). One is engineering, the other is taste.
 */
export interface Strategy {
    /** 0 = careful, 1 = all-in. Drives charge distance and hesitation. */
    readonly aggression: number;

    /** Preferred gap from the enemy, u. */
    readonly standoff: number;

    /** Back off when health falls under this fraction. */
    readonly retreatHp: number;

    /** true = hunt the weakest enemy; false = the nearest one. */
    readonly focusWeak: boolean;
}

export const STRATEGIES: Readonly<Record<string, Strategy>> = {
    cautious: { aggression: 0.2, standoff: 4, retreatHp: 0.45, focusWeak: true },
    balanced: { aggression: 0.5, standoff: 3, retreatHp: 0.35, focusWeak: true },
    aggressive: { aggression: 0.9, standoff: 1.8, retreatHp: 0.2, focusWeak: false },
    /** For demos: stands far away, panics early, never finishes anyone. */
    easy: { aggression: 0.1, standoff: 5, retreatHp: 0.6, focusWeak: false },
};

export const DEFAULT_STRATEGY: Strategy = STRATEGIES['balanced'] as Strategy;

/**
 * The demo bot's numbers: it still walks and shoots, but hesitates nearly half
 * the time, aims with a generous tolerance and keeps its distance.
 */
export const EASY_TUNING: BotTuning = {
    ...DEFAULT_TUNING,
    hesitation: 0.45,
    aimTolerance: 1.2,
    jumpReach: 0.6,
    dropReach: 0.8,
    edgeMargin: 3,
};

export const EASY_STRATEGY: Strategy = STRATEGIES['easy'] as Strategy;

/** Reads between two glances of the easy bot. 8 frames is roughly 0.13 s. */
export const EASY_REACTION = 8;

export class Bot implements Controller {
    /** Counts reads, so the bot can release a key between two presses. */
    private tick = 0;

    /** Seconds left in the current retreat burst. */
    private retreatLeft = 0;

    /** Seconds left before another retreat may start. */
    private panicLeft = 0;

    /** Seconds left in the current voluntary backstep. */
    private kiteLeft = 0;

    /** Seconds before another backstep may be started. */
    private kiteRest = 0;

    constructor(
        private readonly game: Game,
        private readonly index: number,
        private readonly tuning: BotTuning = DEFAULT_TUNING,
        private readonly rng: () => number = makeRng(1),
        private readonly strategy: Strategy = DEFAULT_STRATEGY,
    ) {}

    read(): PlayerInput {
        this.tick += 1;

        const me = this.game.players[this.index];
        if (me === undefined) return IDLE;

        const target = this.nearest(me);
        if (target === null) return IDLE;

        const tuning = this.tuning;
        const dx = target.state.pos.x - me.state.pos.x;
        const dy = target.state.pos.y - me.state.pos.y;

        // Standing on an edge is how a bot hands out free lives: never walk
        // further out, however much it wants to reach the enemy.
        const pos = me.state.pos;
        const mapW = this.game.game.mapSize.x;
        const atLeftEdge = pos.x <= tuning.edgeMargin;
        const atRightEdge = pos.x >= mapW - tuning.edgeMargin;

        // Hurt badly with someone close: back off for a MOMENT, then fight
        // again. A permanent flight would never end the match, because both
        // bots move equally fast and the chaser could never close the gap.
        const dt = this.game.game.dt;
        this.retreatLeft = Math.max(0, this.retreatLeft - dt);
        this.panicLeft = Math.max(0, this.panicLeft - dt);

        const hpLeft = me.state.hp / me.config.hpMax;
        const shouldPanic =
            hpLeft < this.strategy.retreatHp && Math.abs(dx) < tuning.panicRange;

        if (shouldPanic && this.retreatLeft <= 0 && this.panicLeft <= 0) {
            this.retreatLeft = tuning.retreatTime;
            this.panicLeft = tuning.panicCooldown;
        }

        const hurt = this.retreatLeft > 0;

        // The body only turns by walking, so a bot that holds its ground with
        // the wrong facing would stand there doing nothing. One step toward
        // the enemy is enough to turn around.
        const facing = me.state.face === (dx > 0 ? 'right' : 'left');

        // Terrain: the bot may only walk on top of what it stands on. Walking
        // past the end of a platform is a fall; dropping through one is a
        // choice, and only a safe one when something waits below.
        const support = me.state.support;
        const mayDrop = this.hasFloorBelow(me);

        // A melee weapon in the second slot is dead weight unless the bot is
        // willing to close in: a bayonet that never gets within 1.6 u is never
        // used at all. So when it is ready and the enemy is near, charge.
        const melee = this.meleeSlot();
        const charge =
            melee !== null &&
            melee.ready &&
            Math.abs(dx) <= 2 + this.strategy.aggression * 2 &&
            Math.abs(dy) <= tuning.chargeHeight;

        // What is actually coming at us, and when. This replaces "anything
        // nearby, jump" with a prediction: a shot that crosses the body in
        // 0.3 s is a threat, one that will sail over the head is not.
        const threats = threatsAgainst(me, this.game.projs);
        const threat = threats[0] ?? null;

        // Voluntary repositioning: when the enemy crowds into melee reach of a
        // ranged weapon, give up ground for a moment instead of trading at a
        // range that only helps them. Committing for a short burst is what
        // makes it read as "keeping distance" rather than fidgeting.
        this.kiteLeft = Math.max(0, this.kiteLeft - dt);
        this.kiteRest = Math.max(0, this.kiteRest - dt);

        const range = this.primaryRange();
        const crowdGap = Math.max(range.min, 1.6);
        const wantsKite =
            !hurt &&
            this.kiteLeft <= 0 &&
            this.kiteRest <= 0 &&
            Math.abs(dx) < crowdGap &&
            this.primarySpeed() > 0;

        if (wantsKite) {
            this.kiteLeft = tuning.kiteTime;
            this.kiteRest = tuning.kiteTime + 0.8;
        }

        const kiting = this.kiteLeft > 0;

        let dir = 0;
        if (hurt || kiting) {
            dir = dx > 0 ? -1 : 1;
        } else if (charge && melee !== null) {
            // Close to the blade's real reach, not to the middle of its band.
            const want = this.reach(melee.slot) * 0.7;
            const band = 0.25;
            const gap = Math.abs(dx);
            if (gap > want + band) dir = dx > 0 ? 1 : -1;
            else if (gap < want - band) dir = dx > 0 ? -1 : 1;
        } else {
            // Not being able to shoot is itself a reason to move: walk until
            // the target is roughly overhead or underfoot, which is what makes
            // the jump/drop rules above able to reach it.
            const gap = Math.abs(dx);
            const cannotShoot = Math.abs(dy) > tuning.aimTolerance;

            if (cannotShoot) {
                if (gap > 0.3) dir = dx > 0 ? 1 : -1;
            } else if (gap > range.max) {
                dir = dx > 0 ? 1 : -1;
            } else if (gap < Math.max(range.min, this.strategy.standoff)) {
                // Too close to aim properly and too close to be a fight:
                // give up a step, but only until the standoff is restored.
                dir = dx > 0 ? -1 : 1;
            }
        }

        // Dodging outranks shooting: a hit that lands costs far more than a
        // shot that waits. Jump over a shot that would reach the body; step
        // with a high one rather than across its line.
        const hitSoon =
            threat !== null && threat.time <= 0.45 && Math.abs(threat.gapY) <= 0.45;

        if (hitSoon) {
            dir = 0;
        } else if (threat !== null && threat.time <= 0.6) {
            dir = threat.dir;
        }

        // Turn in place (one step) when standing still with the wrong facing.
        if (dir === 0 && !hurt && !facing) dir = dx > 0 ? 1 : -1;

        if (dir < 0 && atLeftEdge) dir = 0;
        if (dir > 0 && atRightEdge) dir = 0;

        // Do not step off the platform we are standing on.
        if (support !== null && dir !== 0) {
            const ahead = pos.x + dir * tuning.edgeLookahead;
            if (ahead < support.xL || ahead > support.xR) dir = 0;
        }

        // Air control is what kills bots: grounded friction is the only thing
        // that stops horizontal motion, so one step taken while falling from a
        // respawn carries the bot off the map with nothing able to stop it.
        // Bots simply do not steer in the air; they still jump straight up.
        if (support === null) dir = 0;

        // Enemy far below and a floor to catch us: drop through instead of
        // running to the edge and falling off. Only when it is roughly below,
        // or the bot would rain itself through the map chasing a rumour.
        const drop =
            !hurt &&
            mayDrop &&
            dy < -tuning.dropHeight &&
            Math.abs(dx) <= tuning.dropReach;

        // Giving ground is often better done vertically: dropping a floor
        // breaks the line the enemy is holding and buys the reload. Only when
        // badly hurt, though - two bots that both keep changing floors never
        // meet, and the match turns into a 400-second draw.
        const bufferDrop =
            hurt &&
            mayDrop &&
            dy > -tuning.dropHeight &&
            Math.abs(dx) <= tuning.dropReach;

        const dist = Math.abs(dx);

        // Range first, then a dry run of the actual shot. A bomb thrown at a
        // point-blank target simply sails over its head, and the only thing
        // that knows it is the trajectory, not the distance.
        // A blade only connects inside its geometric reach; a projectile is
        // limited by its band instead. Mixing the two is what made the stab
        // swing from too far away.
        const inReach = (slot: number): boolean => {
            const weapon = this.game.weapons[this.index]?.[slot];
            if (weapon === undefined || weapon === null) return false;
            if (weapon.spec.config.projVel > 0) return true;
            return dist <= this.reach(slot);
        };

        const primaryOk =
            this.inRange(0, dist) && inReach(0) && this.shotLands(0, me, target);
        const secondaryOk =
            this.inRange(1, dist) && inReach(1) && this.shotLands(1, me, target);

        // A held key is ONE press. Non-auto weapons - every secondary, and the
        // thrown ones - only fire on a release-then-press edge, so the bot
        // alternates: press on even ticks, release on odd ones.
        const edge = (this.tick & 1) === 0;

        // Hesitation is the one source of randomness: without it every match
        // is identical and the bench can only ever report 0% or 100%. More
        // aggression means a shorter fuse, not a smarter one.
        const hesitant =
            this.rng() < tuning.hesitation * (1.4 - this.strategy.aggression);

        // Backing off turns the body away, so a shot would miss anyway.
        const canAttack = !hurt && !kiting && !hesitant;

        // Climb only when the enemy is roughly overhead; otherwise the bot
        // hops at every platform step it walks past. Dodging is a jump too:
        // shots fly horizontally, so leaving the ground is a real dodge.
        const climb =
            support !== null &&
            dy > tuning.jumpHeight &&
            Math.abs(dx) <= tuning.jumpReach;
        const dodge = support !== null && hitSoon;

        return {
            up: (climb || dodge) && edge,
            down: (drop || bufferDrop) && edge,
            left: dir < 0,
            right: dir > 0,
            primary: canAttack && facing && primaryOk && this.trigger(0, edge),
            secondary: canAttack && secondaryOk && this.trigger(1, edge),
        };
    }

    /**
     * Dry-run one slot's shot against the target as it moves now.
     *
     * Melee always "lands" here: reach is a range question and `inRange`
     * already answered it.
     */
    private shotLands(slot: number, me: Player, target: Player): boolean {
        const weapon = this.game.weapons[this.index]?.[slot];
        if (weapon === undefined || weapon === null) return false;

        const config = weapon.spec.config;
        if (config.projVel <= 0) return true;

        const data = WEAPONS[weapon.spec.id];
        const falls = data?.kind === 'bomb';
        const straight = config.accel.x === 0 && config.accel.y === 0;

        // A straight shot only needs the vertical gap at the moment it
        // arrives. Simulating it adds nothing but latency, and makes the bot
        // refuse perfectly good shots against a moving target.
        if (!falls && straight) {
            const gap = Math.abs(target.state.pos.x - me.state.pos.x);
            const travel = gap / config.projVel;
            const gapY =
                target.state.pos.y - me.state.pos.y + target.state.vel.y * travel;
            return Math.abs(gapY) <= this.tuning.aimTolerance + config.box.half.y;
        }

        const vertical = data?.kind === 'bomb' ? data.tuning.launchVy : 0;
        const dir: 1 | -1 = me.state.face === 'right' ? 1 : -1;
        const birth = config.birth;

        return wouldHit(
            {
                config,
                dir,
                origin: {
                    x: me.state.pos.x + birth.x * dir,
                    y: me.state.pos.y + birth.y,
                },
                vertical,
                falls,
                homes: data?.kind === 'shuriken' ? data.tuning : null,
                bomb: data?.kind === 'bomb' ? data.tuning : null,
            },
            { pos: target.state.pos, vel: target.state.vel },
            this.game.game.gravity,
            this.game.arena.platforms,
        );
    }

    /** Is there a platform under the bot that would catch it? */
    private hasFloorBelow(me: Player): boolean {
        const support = me.state.support;
        if (support === null) return false;

        const x = me.state.pos.x;
        for (const p of this.game.arena.platforms) {
            if (p.yTop >= support.yTop) continue;
            if (x >= p.xL && x <= p.xR) return true;
        }
        return false;
    }

    /**
     * The short-range weapon in the slots, if there is one.
     *
     * "Melee" is decided by the data, not by a hardcoded list: a weapon whose
     * recommended range ends at 2 u or less is one you have to walk into.
     */
    private meleeSlot(): Melee | null {
        for (const slot of [0, 1]) {
            const weapon = this.game.weapons[this.index]?.[slot];
            if (weapon === undefined || weapon === null) continue;

            const ai = WEAPONS[weapon.spec.id]?.ai;
            if (ai === undefined || ai.max > 2) continue;

            return {
                slot,
                min: ai.min,
                max: ai.max,
                ready: weapon.cooldown <= 0 && weapon.ammo > 0,
            };
        }

        return null;
    }

    /** Is `dist` inside the gap this slot's weapon asks for? */
    private inRange(slot: number, dist: number): boolean {
        const weapon = this.game.weapons[this.index]?.[slot];
        if (weapon === undefined || weapon === null) return false;

        const ai = WEAPONS[weapon.spec.id]?.ai;
        if (ai === undefined) return true;
        return dist >= ai.min && dist <= ai.max;
    }

    /** The band this bot's primary weapon wants to be used at, u. */
    private primaryRange(): { min: number; max: number } {
        const weapon = this.game.weapons[this.index]?.[0];
        if (weapon === undefined || weapon === null) return { min: 0, max: 99 };

        return WEAPONS[weapon.spec.id]?.ai ?? { min: 0, max: 99 };
    }

    /** How fast the primary weapon's projectile is, 0 for a blade. */
    private primarySpeed(): number {
        return this.game.weapons[this.index]?.[0]?.spec.config.projVel ?? 0;
    }

    /**
     * How far a slot can actually reach, u.
     *
     * For a blade this is geometry, not the `ai` band: the hitbox sits at
     * `box.offset.x` from the hand and is `box.half.x` wide, plus the target's
     * own half width. Swinging at the outer edge of the recommended band was
     * the whole reason a stab connected 15% of the time.
     */
    private reach(slot: number): number {
        const weapon = this.game.weapons[this.index]?.[slot];
        if (weapon === undefined || weapon === null) return 0;

        const box = weapon.spec.config.box;
        return box.offset.x + box.half.x + BODY_HALF_X;
    }

    /** Auto weapons may hold the trigger; everything else needs an edge. */
    private trigger(slot: number, edge: boolean): boolean {
        const weapon = this.game.weapons[this.index]?.[slot];
        if (weapon === undefined || weapon === null) return false;
        return weapon.spec.config.auto ? true : edge;
    }

    /**
     * Closest player still in the match, not counting the bot itself.
     *
     * Distance is weighted by the target's remaining health: a nearly dead
     * enemy is worth crossing the map for, because the kill is one hit away.
     * Without that the bot only ever grapples with whoever happens to be
     * nearest and never finishes anyone.
     */
    private nearest(me: Player): Player | null {
        let best: Player | null = null;
        let bestScore = Infinity;

        for (const other of this.game.players) {
            if (other === me) continue;
            if (other.state.life <= 0) continue;

            const dx = other.state.pos.x - me.state.pos.x;
            const dy = other.state.pos.y - me.state.pos.y;
            const dist = Math.hypot(dx, dy);
            const hp = other.state.hp / other.config.hpMax;

            const score = this.strategy.focusWeak ? dist * (0.35 + hp) : dist;

            if (score < bestScore) {
                bestScore = score;
                best = other;
            }
        }

        return best;
    }
}

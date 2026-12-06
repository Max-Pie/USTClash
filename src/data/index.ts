/**
 * The data layer: turns the JSON files in `data/` into typed objects.
 *
 * Everything here is checked once, at import time, so a bad number or a typo
 * in a key fails immediately with the path to fix. Nothing in this file knows
 * about rendering or about how a weapon is implemented: it only describes what
 * the game should contain.
 */

import artJson from '../../data/art.json';
import studentsJson from '../../data/students.json';
import weaponsJson from '../../data/weapons.json';
import worldJson from '../../data/world.json';

import type { BombTuning } from '../core/projs/bomb';
import type { HomingTuning } from '../core/projs/homing';
import type { StabTuning } from '../core/projs/stab';
import type { ShurikenTuning } from '../core/projs/shuriken';
import type {
    GameConfig,
    Hitbox,
    KeyBinding,
    PlatformConfig,
    PlayerConfig,
    PuffConfig,
    Vect,
    WeaponConfig,
} from '../core/types';
import { bool, degrees, list, num, object, oneOf, str, vect, whole } from './parse';



// ======================================================================
// TYPES | the shape every consumer sees
// ======================================================================

/** data/world.json, plus the dt derived from its tick rate. */
export interface WorldData {
    readonly game: GameConfig;
    readonly platforms: readonly PlatformConfig[];
    readonly deathY: number;
}

/** Where one student's feet midpoint sits in each drawing. */
export interface StudentArtData {
    /** Path under public/assets/students/, without the .left/.right.svg. */
    readonly art: string;

    /**
     * The hand+weapon as its own layer, same base path rules, or null for a
     * student whose art was never split.
     *
     * It MUST be exported on the same canvas as the body: then it shares the
     * body's anchors, and drawing both at `pos` lines them up exactly.
     */
    readonly arm: string | null;

    readonly anchor: Record<'left' | 'right', Vect>;
}

/** How to place a proj's art: its centre, or its tip in the travel direction. */
export type AnchorRule = 'centre' | 'tip';

/**
 * Where a proj's art is pinned.
 *
 *   "centre" / "tip"      a rule, computed from the image's own size
 *   [x, y]                one measured point, used for both facings
 *   { left, right }       one measured point per facing
 *
 * Rules exist because most art is symmetric enough that measuring by hand is
 * busywork. A measured point is for art whose visual centre is NOT the middle
 * of the bounding box - a crate with a fuse on one side, for instance.
 */
export type ProjAnchor =
    | AnchorRule
    | Vect
    | Readonly<Record<'left' | 'right', Vect>>;

/**
 * Exhaust puffs behind a flying proj: a few circles that shrink with distance.
 *
 * Purely cosmetic, so it lives with the rest of the art data. Distances and
 * radii are in u, measured backwards from the proj's anchor.
 */
export interface ExhaustData {
    /** Outer radius of a fresh puff, u. It shrinks to nothing as it ages. */
    readonly radius: number;
    /** Colour of the pale disc inside a puff. */
    readonly fill: string;
    /** Colour of the outline around it. */
    readonly stroke: string;
    /** Width of that outline, u. */
    readonly strokeWidth: number;
}

/** Everything about one proj's drawings. */
export interface ProjArtData {
    readonly art: Record<'left' | 'right', string>;
    readonly anchor: ProjAnchor;
    readonly mode: 'flip' | 'rotate';
    /** Radians. Degrees in the file, because people think in degrees. */
    readonly baseAngle: number;
    /** Trail left behind the proj, or null for none. */
    readonly exhaust: ExhaustData | null;
}

export interface ArtData {
    readonly pxPerUnit: number;
    readonly students: Readonly<Record<string, StudentArtData>>;
    readonly projs: Readonly<Record<string, ProjArtData>>;
}

/** Which proj class implements a weapon. Chosen in data, resolved in main.ts. */
export type WeaponKind =
    | 'bullet'
    | 'shuriken'
    | 'dumb-rocket'
    | 'homing-rocket'
    | 'bomb'
    | 'stab';

/** Where a bot should press a weapon: the gap it is meant to be used at, u. */
export interface AiRange {
    readonly min: number;
    readonly max: number;
}

/** One weapon: its numbers, plus the tuning only some kinds need. */
export type WeaponData =
    | {
        readonly kind: 'bullet' | 'dumb-rocket';
        readonly config: WeaponConfig;
        readonly ai: AiRange;
    }
    | {
        readonly kind: 'shuriken';
        readonly config: WeaponConfig;
        readonly ai: AiRange;
        readonly tuning: ShurikenTuning;
    }
    | {
        readonly kind: 'homing-rocket';
        readonly config: WeaponConfig;
        readonly ai: AiRange;
        readonly tuning: HomingTuning;
    }
    | {
        readonly kind: 'bomb';
        readonly config: WeaponConfig;
        readonly ai: AiRange;
        readonly tuning: BombTuning;
    }
    | {
        readonly kind: 'stab';
        readonly config: WeaponConfig;
        readonly ai: AiRange;
        readonly tuning: StabTuning;
    };

/** A player config without its weapon slots; those are filled in main.ts. */
export type PlayerBase = Omit<PlayerConfig, 'primary' | 'secondary' | 'key'>;

export interface PlayerData {
    readonly id: string;
    /** Key into `ART.students`. */
    readonly art: string;
    readonly key: KeyBinding;
    readonly config: PlayerBase;
    /** Weapon ids, or null for an empty slot. */
    readonly primary: string | null;
    readonly secondary: string | null;
}



// ======================================================================
// PARSERS | one per file
// ======================================================================

function parseWorld(): WorldData {
    const path = 'data/world.json';
    const root = object(worldJson, path);
    const tickRate = whole(root['tickRate'], `${path}.tickRate`);

    const platforms = list(root['platforms'], `${path}.platforms`).map((raw, i) => {
        const at = `${path}.platforms[${i}]`;
        const o = object(raw, at);
        return {
            yTop: num(o['yTop'], `${at}.yTop`),
            xL: num(o['xL'], `${at}.xL`),
            xR: num(o['xR'], `${at}.xR`),
            friction: num(o['friction'], `${at}.friction`),
        };
    });

    return {
        game: {
            gravity: num(root['gravity'], `${path}.gravity`),
            dt: 1 / tickRate,
            mapSize: vect(root['mapSize'], `${path}.mapSize`),
        },
        platforms,
        deathY: num(root['deathY'], `${path}.deathY`),
    };
}

function parseArt(): ArtData {
    const path = 'data/art.json';
    const root = object(artJson, path);

    const students: Record<string, StudentArtData> = {};
    const studentRoot = object(root['students'], `${path}.students`);
    for (const [id, raw] of Object.entries(studentRoot)) {
        const at = `${path}.students.${id}`;
        const o = object(raw, at);
        const anchor = object(o['anchor'], `${at}.anchor`);
        students[id] = {
            art: str(o['art'], `${at}.art`),
            arm: parseArm(o['arm'], `${at}.arm`),
            anchor: {
                right: vect(anchor['right'], `${at}.anchor.right`),
                left: vect(anchor['left'], `${at}.anchor.left`),
            },
        };
    }

    const projs: Record<string, ProjArtData> = {};
    const projRoot = object(root['projs'], `${path}.projs`);
    for (const [kind, raw] of Object.entries(projRoot)) {
        const at = `${path}.projs.${kind}`;
        const o = object(raw, at);
        projs[kind] = {
            art: parseProjArtFiles(o['art'], `${at}.art`),
            anchor: parseProjAnchor(o['anchor'], `${at}.anchor`),
            mode: oneOf(o['mode'], ['flip', 'rotate'], `${at}.mode`),
            baseAngle: degrees(o['baseAngleDeg'] ?? 0, `${at}.baseAngleDeg`),
            exhaust: parseExhaust(o['exhaust'], `${at}.exhaust`),
        };
    }

    return {
        pxPerUnit: num(root['pxPerUnit'], `${path}.pxPerUnit`),
        students,
        projs,
    };
}

/** Base path of the hand layer, or null for a student that was never split. */
function parseArm(v: unknown, path: string): string | null {
    if (v === null || v === undefined) return null;
    return str(v, path);
}

/** Either one file for both facings, or one file per facing. */
function parseProjArtFiles(
    v: unknown,
    path: string,
): Record<'left' | 'right', string> {
    if (typeof v === 'string') return { left: v, right: v };

    const o = object(v, path);
    return {
        right: str(o['right'], `${path}.right`),
        left: str(o['left'], `${path}.left`),
    };
}

/** A rule name, one measured [x, y], or one measured [x, y] per facing. */
function parseProjAnchor(v: unknown, path: string): ProjAnchor {
    if (typeof v === 'string') return oneOf<AnchorRule>(v, ['centre', 'tip'], path);
    if (Array.isArray(v)) return vect(v, path);

    const o = object(v, path);
    return {
        right: vect(o['right'], `${path}.right`),
        left: vect(o['left'], `${path}.left`),
    };
}

/** Optional exhaust puffs. Missing means "no trail". */
function parseExhaust(v: unknown, path: string): ExhaustData | null {
    if (v === null || v === undefined) return null;

    const o = object(v, path);
    return {
        radius: num(o['radius'], `${path}.radius`),
        fill: str(o['fill'], `${path}.fill`),
        stroke: str(o['stroke'], `${path}.stroke`),
        strokeWidth: num(o['strokeWidth'], `${path}.strokeWidth`),
    };
}

/** Optional smoke timing. Missing means "this proj leaves no smoke". */
function parsePuff(v: unknown, path: string): PuffConfig | null {
    if (v === null || v === undefined) return null;

    const o = object(v, path);
    return {
        interval: num(o['interval'], `${path}.interval`),
        life: num(o['life'], `${path}.life`),
        tailOffset: num(o['tailOffset'], `${path}.tailOffset`),
    };
}

function parseHitbox(v: unknown, path: string): Hitbox {
    const o = object(v, path);
    return {
        offset: vect(o['offset'], `${path}.offset`),
        half: vect(o['half'], `${path}.half`),
    };
}

function parseWeaponConfig(v: unknown, path: string): WeaponConfig {
    const o = object(v, path);
    return {
        birth: vect(o['birth'], `${path}.birth`),
        box: parseHitbox(o['box'], `${path}.box`),
        orient: oneOf(o['orient'], ['flip', 'rotate'], `${path}.orient`),
        spin: num(o['spin'], `${path}.spin`),
        auto: bool(o['auto'], `${path}.auto`),
        projVel: num(o['projVel'], `${path}.projVel`),
        accel: vect(o['accel'], `${path}.accel`),
        magazine: num(o['magazine'], `${path}.magazine`),
        interval: num(o['interval'], `${path}.interval`),
        reload: num(o['reload'], `${path}.reload`),
        recoil: vect(o['recoil'], `${path}.recoil`),
        selfDamage: num(o['selfDamage'], `${path}.selfDamage`),
        knockback: vect(o['knockback'], `${path}.knockback`),
        damage: num(o['damage'], `${path}.damage`),
        puff: parsePuff(o['puff'], `${path}.puff`),
    };
}

function parseShurikenTuning(v: unknown, path: string): ShurikenTuning {
    const o = object(v, path);
    return {
        verticalAccel: num(o['verticalAccel'], `${path}.verticalAccel`),
        verticalMax: num(o['verticalMax'], `${path}.verticalMax`),
        maxAge: num(o['maxAge'], `${path}.maxAge`),
    };
}

function parseHomingTuning(v: unknown, path: string): HomingTuning {
    const o = object(v, path);
    return {
        bufferTime: num(o['bufferTime'], `${path}.bufferTime`),
        guideTime: num(o['guideTime'], `${path}.guideTime`),
        maxTurn: degrees(o['maxTurnDeg'], `${path}.maxTurnDeg`),
    };
}

function parseBombTuning(v: unknown, path: string): BombTuning {
    const o = object(v, path);
    return {
        launchVy: num(o['launchVy'], `${path}.launchVy`),
        fuseTime: num(o['fuseTime'], `${path}.fuseTime`),
        blastRadius: num(o['blastRadius'], `${path}.blastRadius`),
        blastTime: num(o['blastTime'], `${path}.blastTime`),
        restitution: num(o['restitution'], `${path}.restitution`),
        bounceDamp: num(o['bounceDamp'], `${path}.bounceDamp`),
        spinSlowdown: num(o['spinSlowdown'], `${path}.spinSlowdown`),
        bounceSpin: num(o['bounceSpin'], `${path}.bounceSpin`),
    };
}

function parseStabTuning(v: unknown, path: string): StabTuning {
    const o = object(v, path);
    return {
        windup: num(o['windup'], `${path}.windup`),
        active: num(o['active'], `${path}.active`),
        recovery: num(o['recovery'], `${path}.recovery`),
        reach: num(o['reach'], `${path}.reach`),
        pullback: num(o['pullback'], `${path}.pullback`),
    };
}

/** Where a bot should press this weapon. Missing means "at any range". */
function parseAi(v: unknown, path: string): AiRange {
    if (v === null || v === undefined) return { min: 0, max: 99 };

    const o = object(v, path);
    return {
        min: num(o['min'], `${path}.min`),
        max: num(o['max'], `${path}.max`),
    };
}

function parseWeapons(): Readonly<Record<string, WeaponData>> {
    const path = 'data/weapons.json';
    const root = object(weaponsJson, path);
    const source = object(root['weapons'], `${path}.weapons`);
    const out: Record<string, WeaponData> = {};

    for (const [id, raw] of Object.entries(source)) {
        const at = `${path}.weapons.${id}`;
        const o = object(raw, at);
        const kind = oneOf<WeaponKind>(
            o['kind'],
            ['bullet', 'shuriken', 'dumb-rocket', 'homing-rocket', 'bomb', 'stab'],
            `${at}.kind`,
        );
        const config = parseWeaponConfig(o['config'], `${at}.config`);
        const ai = parseAi(o['ai'], `${at}.ai`);

        if (kind === 'shuriken') {
            out[id] = { kind, config, ai, tuning: parseShurikenTuning(o['tuning'], `${at}.tuning`) };
        } else if (kind === 'homing-rocket') {
            out[id] = { kind, config, ai, tuning: parseHomingTuning(o['tuning'], `${at}.tuning`) };
        } else if (kind === 'bomb') {
            out[id] = { kind, config, ai, tuning: parseBombTuning(o['tuning'], `${at}.tuning`) };
        } else if (kind === 'stab') {
            out[id] = { kind, config, ai, tuning: parseStabTuning(o['tuning'], `${at}.tuning`) };
        } else {
            out[id] = { kind, config, ai };
        }
    }

    return out;
}

/** A weapon slot: a weapon id, or null for "nothing equipped here". */
function parseSlot(v: unknown, path: string): string | null {
    if (v === null || v === undefined) return null;
    return str(v, path);
}

function parsePlayers(): readonly PlayerData[] {
    const path = 'data/students.json';
    const root = object(studentsJson, path);

    return list(root['players'], `${path}.players`).map((raw, i) => {
        const at = `${path}.players[${i}]`;
        const o = object(raw, at);
        const key = object(o['key'], `${at}.key`);
        const slots = object(o['weapons'], `${at}.weapons`);
        const cfg = object(o['config'], `${at}.config`);

        return {
            id: str(o['id'], `${at}.id`),
            art: str(o['art'], `${at}.art`),
            key: {
                up: str(key['up'], `${at}.key.up`),
                down: str(key['down'], `${at}.key.down`),
                left: str(key['left'], `${at}.key.left`),
                right: str(key['right'], `${at}.key.right`),
                primary: str(key['primary'], `${at}.key.primary`),
                secondary: str(key['secondary'], `${at}.key.secondary`),
            },
            primary: parseSlot(slots['primary'], `${at}.weapons.primary`),
            secondary: parseSlot(slots['secondary'], `${at}.weapons.secondary`),
            config: {
                box: parseHitbox(cfg['box'], `${at}.config.box`),
                spawn: vect(cfg['spawn'], `${at}.config.spawn`),
                hpMax: num(cfg['hpMax'], `${at}.config.hpMax`),
                lifeMax: num(cfg['lifeMax'], `${at}.config.lifeMax`),
                moveVel: num(cfg['moveVel'], `${at}.config.moveVel`),
                moveAcl: num(cfg['moveAcl'], `${at}.config.moveAcl`),
                jumpVel: num(cfg['jumpVel'], `${at}.config.jumpVel`),
                jumpCnt: num(cfg['jumpCnt'], `${at}.config.jumpCnt`),
                jumpRed: num(cfg['jumpRed'], `${at}.config.jumpRed`),
                fallVel: num(cfg['fallVel'], `${at}.config.fallVel`),
            },
        };
    });
}



// ======================================================================
// THE TABLES | parsed once, on import
// ======================================================================

export const WORLD: WorldData = parseWorld();
export const ART: ArtData = parseArt();
export const WEAPONS: Readonly<Record<string, WeaponData>> = parseWeapons();
export const PLAYERS: readonly PlayerData[] = parsePlayers();

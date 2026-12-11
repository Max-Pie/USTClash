/**
 * Program entry: load the data, wire the three layers, run the fixed-step loop.
 *
 * Everything about WHAT the game contains lives in `data/`. What is left here
 * is the seam between the data, the browser and the core: how art becomes
 * sprites, and the frame loop. Turning data into players is `match.ts`, shared
 * with the bench so both build a match the same way.
 */

import { Game } from './core/game';
import type { ProjEffect, ProjRenderItem } from './core/proj';
import type { Puff } from './core/puffs';
import type { PlayerState, Vect } from './core/types';
import { ART, PLAYERS, WORLD } from './data';
import type { ExhaustData, ProjArtData, StudentArtData } from './data';
import { buildFromSlots } from './match';
import { Bot, DEFAULT_STRATEGY, EASY_REACTION, EASY_STRATEGY, EASY_TUNING, STRATEGIES } from './bot/bot';
import type { Strategy } from './bot/bot';
import { Delayed } from './bot/delay';
import { runSetup } from './ui/setup';
import type { SlotChoice } from './ui/setup';
import { Keyboard } from './input/keyboard';
import type { Controller } from './input/controller';
import { Screen } from './render/canvas';
import { Camera } from './render/camera';
import { Sprite, loadImage } from './render/sprite';



// ======================================================================
// PRESENTATION | things that belong to the screen, not to the simulation
// ======================================================================

/** Sprite pixels per game unit, as the art defines it. */
const PX_PER_UNIT = ART.pxPerUnit;

const MAP_W = WORLD.game.mapSize.x;
const MAP_H = WORLD.game.mapSize.y;

/** How long a player stays washed out after taking damage, seconds. */
const FLASH_TIME = 0.18;

/** Peak brightness the hit flash adds, 0..1. Higher = closer to white. */
const FLASH_STRENGTH = 0.45;

/** Platform lines are drawn this thick, in units, so they scale with the view. */
const PLATFORM_THICK = 0.05;

/**
 * Blast look: how many rings, how thick each one is (units), and how far apart
 * they start (fraction of the blast time). Staggering is what turns one dull
 * growing circle into a series of shockwaves.
 */
const BLAST_RINGS = 3;
const BLAST_WIDTH = 0.11;
const BLAST_STAGGER = 0.2;



// ======================================================================
// ART -> SPRITES
// ======================================================================

/**
 * One student's drawings per facing.
 *
 * The body and the hand are separate images exported on the SAME canvas, so
 * they share the body's anchors: drawing both at the same `pos` puts the hand
 * exactly where the artist drew it, before any action moves it.
 */
interface StudentArt {
    readonly body: Record<'left' | 'right', Sprite>;
    readonly arm: Record<'left' | 'right', Sprite> | null;
}

/** One proj's art: the drawings plus how they are aimed. */
interface ProjArt {
    readonly sprite: Record<'left' | 'right', Sprite>;
    readonly mode: 'flip' | 'rotate';
    readonly baseAngle: number;
    /** Trail left behind the proj, or null for none. */
    readonly exhaust: ExhaustData | null;
}

/**
 * Where the anchor sits for one drawing.
 *
 * `entry.anchor` is either a rule (computed from the image's own size) or a
 * hand-measured point, shared by both facings or given per facing. A measured
 * point is what you want when the visual centre is not the middle of the
 * bounding box - a crate pinned at its ring, say.
 */
function anchorOf(
    entry: ProjArtData,
    img: HTMLImageElement,
    face: 'left' | 'right',
): Vect {
    const anchor = entry.anchor;

    if (typeof anchor === 'string') {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (anchor === 'centre') return { x: w / 2, y: h / 2 };

        // 'tip': the edge that leads the flight.
        return { x: face === 'right' ? w : 0, y: h / 2 };
    }

    return 'x' in anchor ? anchor : anchor[face];
}

/**
 * Where a file under `public/` is served from.
 *
 * Not `/assets/...`: the game is also published under a sub-path
 * (`/USTClash/`), and a root-absolute URL would look for the art on the
 * domain root and 404. `BASE_URL` is whatever `base` vite.config.ts set, and
 * it always ends with a slash.
 */
function assetUrl(path: string): string {
    return `${import.meta.env.BASE_URL}${path}`;
}

async function loadStudent(entry: StudentArtData): Promise<StudentArt> {
    const base = assetUrl(`assets/students/${entry.art}`);
    const [left, right] = await Promise.all([
        loadImage(`${base}.left.svg`),
        loadImage(`${base}.right.svg`),
    ]);

    return {
        body: {
            left: new Sprite(left, entry.anchor.left),
            right: new Sprite(right, entry.anchor.right),
        },
        arm: entry.arm === null
            ? null
            : await loadArm(assetUrl(`assets/students/${entry.arm}`), entry.anchor),
    };
}

/** The hand layer. Same canvas as the body, so it reuses the body anchors. */
async function loadArm(
    base: string,
    anchor: StudentArtData['anchor'],
): Promise<Record<'left' | 'right', Sprite>> {
    const [left, right] = await Promise.all([
        loadImage(`${base}.left.svg`),
        loadImage(`${base}.right.svg`),
    ]);

    return {
        left: new Sprite(left, anchor.left),
        right: new Sprite(right, anchor.right),
    };
}

async function loadProjArt(entry: ProjArtData): Promise<ProjArt> {
    const [right, left] = await Promise.all([
        loadImage(`${assetUrl('assets/students/')}${entry.art.right}.svg`),
        loadImage(`${assetUrl('assets/students/')}${entry.art.left}.svg`),
    ]);

    return {
        sprite: {
            right: new Sprite(right, anchorOf(entry, right, 'right')),
            left: new Sprite(left, anchorOf(entry, left, 'left')),
        },
        mode: entry.mode,
        baseAngle: entry.baseAngle,
        exhaust: entry.exhaust,
    };
}

async function loadProjArts(): Promise<Map<string, ProjArt>> {
    const entries = await Promise.all(
        Object.entries(ART.projs).map(async ([kind, entry]) => {
            const art = await loadProjArt(entry);
            return [kind, art] as const;
        }),
    );

    return new Map(entries);
}



// ======================================================================
// CANVAS | keeping the backing store in step with the window
// ======================================================================

function getCanvasElement(): HTMLCanvasElement {
    const el = document.querySelector<HTMLCanvasElement>('#game');
    if (el === null) throw new Error('canvas #game not found');
    return el;
}

/**
 * Give the canvas a backing store that matches what its CSS box really covers.
 *
 * The CSS already keeps the element 16:9 and as large as the window allows;
 * what it cannot know is how many DEVICE pixels that is. Sizing width/height
 * here means the browser never upscales the bitmap, which is what made the
 * picture look soft. Returns lambda: device pixels per game unit.
 */
function fitCanvas(canvas: HTMLCanvasElement): number {
    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.min(window.innerWidth, window.innerHeight * MAP_W / MAP_H);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(w * MAP_H / MAP_W));

    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }

    return w / MAP_W;
}

/** Resize the canvas to the window, then rebuild the unit-to-pixel mapping. */
function makeCamera(screen: Screen): Camera {
    const lambda = fitCanvas(screen.canvas);
    return new Camera(lambda, screen.height, PX_PER_UNIT);
}



// ======================================================================
// LOOP
// ======================================================================

/**
 * Evenly spaced start positions, one per slot, in the order the slots appear.
 * The setup screen decides how many players there are, so this is computed at
 * match start instead of being written into each student.
 */
function spawnPoints(count: number): Vect[] {
    const map = WORLD.game.mapSize;
    const points: Vect[] = [];

    for (let i = 0; i < count; i++) {
        points.push({ x: (map.x * (i + 0.5)) / count, y: map.y });
    }

    return points;
}

/**
 * The bot's personality, chosen from the URL: `?strategy=cautious`, `balanced`
 * (default) or `aggressive`. A taste knob, not a game rule, so it stays out of
 * the data files and out of the setup screen for now.
 */
function strategyFromUrl(): Strategy {
    const name = new URLSearchParams(location.search).get('strategy');
    if (name === null) return DEFAULT_STRATEGY;
    return STRATEGIES[name] ?? DEFAULT_STRATEGY;
}

async function main(): Promise<void> {
    const screen = new Screen(getCanvasElement());
    let cam = makeCamera(screen);

    // Only the unit-to-pixel mapping changes on resize; game state is untouched.
    window.addEventListener('resize', () => {
        cam = makeCamera(screen);
    });

    // Load every student's art up front: setup picks from these, a match only
    // draws the ones actually chosen.
    const artById = new Map<string, StudentArt>();
    await Promise.all(PLAYERS.map(async (p) => {
        const entry = ART.students[p.art];
        if (entry === undefined) throw new Error(`no student art for "${p.art}"`);
        artById.set(p.id, await loadStudent(entry));
    }));

    const setup = await runSetup(PLAYERS.map((p) => p.id));
    const chosen = setup.slots.filter(
        (slot): slot is SlotChoice & { student: string } => slot.student !== null,
    );

    const spawns = spawnPoints(chosen.length);
    const game = new Game({
        game: WORLD.game,
        platforms: WORLD.platforms,
        players: buildFromSlots(chosen.map((slot, i) => ({
            student: slot.student,
            key: slot.key,
            spawn: spawns[i] as Vect,
        }))),
        deathY: WORLD.deathY,
    });

    const strategy = strategyFromUrl();
    const controllers: Controller[] = chosen.map((slot, i) => {
        if (slot.mode === 'human') return new Keyboard(slot.key);
        if (slot.mode === 'easy') {
            return new Delayed(
                new Bot(game, i, EASY_TUNING, undefined, EASY_STRATEGY),
                EASY_REACTION,
            );
        }
        return new Bot(game, i, undefined, undefined, strategy);
    });

    const sprites = chosen.map((slot) => {
        const art = artById.get(slot.student);
        if (art === undefined) throw new Error(`no art for "${slot.student}"`);
        return art;
    });

    const projArts = await loadProjArts();

    let last = performance.now();
    let acc = 0;
    const stepMs = WORLD.game.dt * 1000;

    function frame(now: number): void {
        acc += now - last;
        last = now;

        // Read every controller once per animation frame, then feed the same
        // snapshot to every fixed step this frame needs.
        const inputs = controllers.map((c) => c.read());

        let guard = 0;
        while (acc >= stepMs && guard < 5) {
            try {
                game.step(inputs);
            } catch (err) {
                // A throw inside the loop kills rAF silently; surface it.
                console.error('step threw:', err);
                break;
            }
            acc -= stepMs;
            guard += 1;
        }
        if (guard >= 5) acc = 0;

        draw(screen, cam, game, sprites, projArts);
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}



// ======================================================================
// DRAW
// ======================================================================

function draw(
    screen: Screen,
    cam: Camera,
    game: Game,
    sprites: readonly StudentArt[],
    projArts: ReadonlyMap<string, ProjArt>,
): void {
    screen.clear('#fffdf3');

    drawArena(screen, cam, game);
    drawPlayers(screen, cam, game, sprites);
    drawProjs(screen, cam, game, projArts);
}

/** Platforms: the static part of the world. */
function drawArena(screen: Screen, cam: Camera, game: Game): void {
    for (const p of game.arena.platforms) {
        screen.fillRect(
            cam.toScreenX(p.xL),
            cam.toScreenY(p.yTop),
            cam.toScreenLen(p.xR - p.xL),
            cam.toScreenLen(PLATFORM_THICK),
            '#666666',
        );
    }
}

/** Players: body, hit flash, then the HP bar above the head. */
function drawPlayers(
    screen: Screen,
    cam: Camera,
    game: Game,
    sprites: readonly StudentArt[],
): void {
    for (let i = 0; i < game.players.length; i++) {
        const player = game.players[i];
        const art = sprites[i];
        if (player === undefined || art === undefined) continue;

        const st = player.state;

        // No lives left: the player is out of the match, so draw nothing.
        if (st.life <= 0) continue;

        const body = art.body[st.face];
        body.draw(screen, cam, st.pos);

        // The hand is its own layer. At rest it sits exactly where the body
        // art had it; a melee action pushes it along the facing direction, and
        // the pose carries that offset, so the renderer just reads it.
        const dirX = st.face === 'right' ? 1 : -1;
        const hand: Vect = { x: st.pos.x + st.armOffset * dirX, y: st.pos.y };
        if (art.arm !== null) art.arm[st.face].draw(screen, cam, hand);

        // A fresh hit washes the whole figure out for a moment, then fades.
        if (st.hurtAge < FLASH_TIME) {
            const strength = (1 - st.hurtAge / FLASH_TIME) * FLASH_STRENGTH;
            body.drawFlash(screen, cam, st.pos, strength);
            if (art.arm !== null) {
                art.arm[st.face].drawFlash(screen, cam, hand, strength);
            }
        }

        drawHpBar(screen, cam, st, player.config.hpMax);
        drawLives(screen, cam, st);
    }
}

/**
 * Projs: the renderer only ever sees snapshots, never live objects.
 *
 * A snapshot names its art by `kind`, reports an aim angle in world space, and
 * may carry one extra effect (the blast ring).
 */
function drawProjs(
    screen: Screen,
    cam: Camera,
    game: Game,
    arts: ReadonlyMap<string, ProjArt>,
): void {
    for (const item of game.projs.map((p) => p.snapshot())) {
        drawProj(screen, cam, item, arts);
    }
}

/** One proj: its art first, then whatever effect goes with it. */
function drawProj(
    screen: Screen,
    cam: Camera,
    item: ProjRenderItem,
    arts: ReadonlyMap<string, ProjArt>,
): void {
    const art = arts.get(item.kind);
    if (art !== undefined) {
        drawExhaust(screen, cam, item, art);

        const sprite = art.sprite[item.face];
        if (art.mode === 'flip') {
            sprite.draw(screen, cam, item.pos);
        } else {
            sprite.drawRotated(screen, cam, item.pos, item.angle + art.baseAngle);
        }
    }

    // The blast is drawn on top of whatever the proj itself looks like.
    if (item.effect !== null) drawEffect(screen, cam, item.pos, item.effect);
}

/**
 * Exhaust: the puffs this proj has already left behind.
 *
 * Each puff stays exactly where it was born and shrinks to nothing as it ages,
 * so a turning rocket leaves a curve rather than a straight line behind it.
 * The list comes from the core, which spawns one every fixed interval.
 *
 * Drawn before the art on purpose, so the body sits on top of its own smoke.
 */
function drawExhaust(
    screen: Screen,
    cam: Camera,
    item: ProjRenderItem,
    art: ProjArt,
): void {
    const exhaust = art.exhaust;
    if (exhaust === null) return;

    for (const puff of item.puffs) {
        drawPuff(screen, cam, puff, exhaust);
    }
}

/** One puff: grey rim around a pale disc, both shrinking as the puff ages. */
function drawPuff(
    screen: Screen,
    cam: Camera,
    puff: Puff,
    exhaust: ExhaustData,
): void {
    // Born at full size, shrinking linearly to nothing over its life.
    const size = 1 - puff.t;
    const outer = cam.toScreenLen(exhaust.radius * size);
    const width = cam.toScreenLen(exhaust.strokeWidth * size);
    const x = cam.toScreenX(puff.pos.x);
    const y = cam.toScreenY(puff.pos.y);

    // The rim is drawn just inside `outer`, and the fill inside that, so the
    // grey ring keeps its whole width instead of half of it being covered.
    screen.strokeCircle(
        x, y,
        Math.max(0, outer - width / 2),
        exhaust.stroke,
        width,
        0.95 * size,
    );
    screen.fillCircle(x, y, Math.max(0, outer - width), exhaust.fill, 0.9 * size);
}

/**
 * A blast: a few concentric rings chasing each other outward.
 *
 * Each ring starts a little later than the one before and needs the rest of the
 * blast to reach the full radius, so the eye sees successive shockwaves rather
 * than one circle that merely grows.
 */
function drawEffect(
    screen: Screen,
    cam: Camera,
    pos: Vect,
    effect: ProjEffect,
): void {
    if (effect.kind !== 'blast') return;

    const x = cam.toScreenX(pos.x);
    const y = cam.toScreenY(pos.y);
    const width = cam.toScreenLen(BLAST_WIDTH);

    for (let i = 0; i < BLAST_RINGS; i++) {
        const start = i * BLAST_STAGGER;
        const life = (effect.t - start) / (1 - start);
        if (life <= 0 || life >= 1) continue;

        const alpha = (1 - life) * 0.9;
        screen.strokeCircle(
            x,
            y,
            cam.toScreenLen(effect.radius * life),
            `rgba(240, 138, 62, ${alpha.toFixed(3)})`,
            width,
        );
    }
}

/**
 * Draw a HP bar above the player's head.
 *
 * This is "presentation only": it reads current HP against the max and turns
 * the ratio into a bar width. Nothing about the game logic lives here.
 */
function drawHpBar(
    screen: Screen,
    cam: Camera,
    st: PlayerState,
    hpMax: number,
): void {
    const barW = 1;              // full bar width, in units
    const barH = 0.16;             // bar thickness, in units
    const above = 1.5;            // how far above the feet the bar sits

    const ratio = st.hp / hpMax;
    const left = cam.toScreenX(st.pos.x - barW / 2);
    const y = cam.toScreenY(st.pos.y + above);

    // Backing (the full bar).
    screen.fillRect(
        left, 
        y, 
        cam.toScreenLen(barW), 
        cam.toScreenLen(barH), 
        '#8093b3'
    );

    // Filled portion, proportional to remaining HP.
    screen.fillRect(
        left, 
        y, 
        cam.toScreenLen(barW * ratio), 
        cam.toScreenLen(barH), 
        '#e05252'
    );
}

/**
 * Remaining lives, as a small "x N" tag just right of the HP bar.
 *
 * Simple on purpose: with 20 lives a row of pips would be wider than the
 * player, and a number stays readable at any window size.
 */
function drawLives(screen: Screen, cam: Camera, st: PlayerState): void {
    screen.fillText(
        cam.toScreenX(st.pos.x - 0.17),
        cam.toScreenY(st.pos.y + 1.53),
        `${st.life}`,
        '#444444',
        cam.toScreenLen(0.3),
    );
}

main().catch((err) => {
    console.error('Game failed to start:', err);
});

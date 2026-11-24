/**
 * Program entry: load the data, wire the three layers, run the fixed-step loop.
 *
 * Everything about WHAT the game contains lives in `data/`. What is left here
 * is the seam between the data, the browser and the core: which class builds
 * which weapon kind, how art becomes sprites, and the frame loop.
 */

import { Game } from './core/game';
import { Bullet } from './core/projs/bullet';
import { Shuriken } from './core/projs/shuriken';
import { DumbRocket } from './core/projs/dumb';
import { HomingRocket } from './core/projs/homing';
import { TntBomb } from './core/projs/bomb';
import type { ProjEffect, ProjRenderItem } from './core/proj';
import type { Puff } from './core/puffs';
import type {
    PlayerConfig,
    PlayerState,
    ProjSpawner,
    Vect,
    WeaponSpec,
} from './core/types';
import { ART, PLAYERS, WEAPONS, WORLD } from './data';
import type {
    ExhaustData,
    ProjArtData,
    StudentArtData,
    WeaponData,
} from './data';
import { Keyboard } from './input/keyboard';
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
// DATA -> RUNTIME | the only place that knows which class is which weapon
// ======================================================================

/** Which proj class implements each weapon `kind`. */
function spawnerFor(weapon: WeaponData): ProjSpawner {
    switch (weapon.kind) {
        case 'bullet':
            return Bullet.spawn(weapon.config);
        case 'shuriken':
            return Shuriken.spawn(weapon.config);
        case 'dumb-rocket':
            return DumbRocket.spawn(weapon.config);
        case 'homing-rocket':
            return HomingRocket.spawn(weapon.config, weapon.tuning);
        case 'bomb':
            return TntBomb.spawn(weapon.config, weapon.tuning);
    }

    throw new Error(`unhandled weapon kind: ${JSON.stringify(weapon)}`);
}

/** Turn a weapon id from the data into an attack slot, or null when empty. */
function slotOf(id: string | null): WeaponSpec | null {
    if (id === null) return null;

    const weapon = WEAPONS[id];
    if (weapon === undefined) throw new Error(`unknown weapon id: "${id}"`);

    return { config: weapon.config, spawn: spawnerFor(weapon) };
}

/** Build the player configs from the data, resolving their weapon slots. */
function buildPlayers(): readonly PlayerConfig[] {
    return PLAYERS.map((p) => ({
        ...p.config,
        key: p.key,
        primary: slotOf(p.primary),
        secondary: slotOf(p.secondary),
    }));
}



// ======================================================================
// ART -> SPRITES
// ======================================================================

/** One student's art per facing, each with its own measured anchor. */
type StudentSprites = Record<'left' | 'right', Sprite>;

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

async function loadStudent(entry: StudentArtData): Promise<StudentSprites> {
    const base = `/assets/students/${entry.art}`;
    const [left, right] = await Promise.all([
        loadImage(`${base}.left.svg`),
        loadImage(`${base}.right.svg`),
    ]);

    return {
        left: new Sprite(left, entry.anchor.left),
        right: new Sprite(right, entry.anchor.right),
    };
}

async function loadProjArt(entry: ProjArtData): Promise<ProjArt> {
    const [right, left] = await Promise.all([
        loadImage(`/assets/students/${entry.art.right}.svg`),
        loadImage(`/assets/students/${entry.art.left}.svg`),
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

async function main(): Promise<void> {
    const screen = new Screen(getCanvasElement());
    let cam = makeCamera(screen);

    // Only the unit-to-pixel mapping changes on resize; game state is untouched.
    window.addEventListener('resize', () => {
        cam = makeCamera(screen);
    });

    const game = new Game({
        game: WORLD.game,
        platforms: WORLD.platforms,
        players: buildPlayers(),
        deathY: WORLD.deathY,
    });

    const keyboards = game.players.map((p) => new Keyboard(p.config.key));
    const sprites = await Promise.all(PLAYERS.map((p) => {
        const entry = ART.students[p.art];
        if (entry === undefined) throw new Error(`no student art for "${p.art}"`);
        return loadStudent(entry);
    }));
    const projArts = await loadProjArts();

    let last = performance.now();
    let acc = 0;
    const stepMs = WORLD.game.dt * 1000;

    function frame(now: number): void {
        acc += now - last;
        last = now;

        // Read the keyboard once per animation frame, then feed the same
        // snapshot to every fixed step this frame needs.
        const inputs = keyboards.map((k) => k.read());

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
    sprites: readonly StudentSprites[],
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
    sprites: readonly StudentSprites[],
): void {
    for (let i = 0; i < game.players.length; i++) {
        const player = game.players[i];
        const art = sprites[i];
        if (player === undefined || art === undefined) continue;

        const st = player.state;

        // No lives left: the player is out of the match, so draw nothing.
        if (st.life <= 0) continue;

        art[st.face].draw(screen, cam, st.pos);

        // A fresh hit washes the body out for a moment, then fades.
        if (st.hurtAge < FLASH_TIME) {
            const strength = (1 - st.hurtAge / FLASH_TIME) * FLASH_STRENGTH;
            art[st.face].drawFlash(screen, cam, st.pos, strength);
        }

        drawHpBar(screen, cam, st, player.config.hpMax);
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

main().catch((err) => {
    console.error('Game failed to start:', err);
});

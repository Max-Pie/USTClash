/**
 * Program entry.
 *
 * This file only wires things together:
 *   - find the canvas and the art
 *   - build the core game from inline config
 *   - build the input layer
 *   - run the fixed-step loop, then draw
 */

import { Game } from './core/game';
import type { 
    GameConfig, 
    KeyBinding, 
    PlayerConfig, 
    PlatformConfig 
} from './core/types';
import { Keyboard } from './input/keyboard';
import { Screen } from './render/canvas';
import { Camera } from './render/camera';
import { Sprite, loadImage } from './render/sprite';

/** One unit is one body height: 251.056 sprite pixels at 96 dpi. */
const PX_PER_UNIT = 251.056;

/**
 * The map is 32 x 18 units. The canvas is 1280 x 720 pixels, which is the same
 * 16:9 shape, so one unit is exactly 40 pixels on screen.
 */
const MAP_W = 16;
const MAP_H = 9;

/** Screen pixels per unit: canvas width divided by map width. */
const LAMBDA = 1280 / MAP_W;

/**
 * Body size shared by every student: 168.176 x 251.056 px, i.e. 1 u tall.
 * The box is centred half a body above the anchor.
 */
const BODY_W = 168.176 / PX_PER_UNIT;
const BODY_H = 1;

const GAME: GameConfig = {
    gravity: 20,
    dt: 1 / 60,
    mapSize: { x: MAP_W, y: MAP_H },
};

/** Falling below this height costs a life. Well under the ground line. */
const DEATH_Y = -0.5;

const PLATFORMS: PlatformConfig[] = [
    { yTop: 0, xL: 0, xR: MAP_W, friction: 12 },
    { yTop: 1 * MAP_H / 6, xL: MAP_W * 0.1, xR: MAP_W * 0.4, friction: 12 },
    { yTop: 1 * MAP_H / 6, xL: MAP_W * 0.6, xR: MAP_W * 0.9, friction: 12 },
    { yTop: 2 * MAP_H / 6, xL: MAP_W * 0.2, xR: MAP_W * 0.8, friction: 12 },
    { yTop: 3 * MAP_H / 6, xL: MAP_W * 0.1, xR: MAP_W * 0.4, friction: 12 },
    { yTop: 3 * MAP_H / 6, xL: MAP_W * 0.6, xR: MAP_W * 0.9, friction: 12 },
    { yTop: 4 * MAP_H / 6, xL: MAP_W * 0.2, xR: MAP_W * 0.8, friction: 12 },
];

const KEYS_1: KeyBinding = {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    primary: 'KeyT',
    secondary: 'KeyY',
};

const KEYS_2: KeyBinding = {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    primary: 'Numpad1',
    secondary: 'Numpad2',
};

const KEYS_3: KeyBinding = {
    up: 'KeyI',
    down: 'KeyK',
    left: 'KeyJ',
    right: 'KeyL',
    primary: 'KeyN',
    secondary: 'KeyM',
}

const PHY: PlayerConfig = {
    box: { offset: { x: 0, y: BODY_H / 2 }, half: { x: BODY_W / 2, y: BODY_H / 2 } },
    spawn: { x: MAP_W * 0.5, y: MAP_H },
    hpMax: 100,
    lifeMax: 3,

    moveVel: 5,
    moveAcl: 60,

    jumpVel: 9,
    jumpCnt: 2,
    jumpRed: 0.8,
    fallVel: 20,

    key: KEYS_1,
};

const CHM: PlayerConfig = {
    ...PHY,
    spawn: { x: MAP_W * 0.35, y: MAP_H },
    key: KEYS_2,
};

const CS: PlayerConfig = {
    ...PHY,
    spawn: { x: MAP_W * 0.65, y: MAP_H },
    key: KEYS_3,
}

/**
 * Art paths and anchors. Anchors are in sprite pixels, origin at the art's
 * top-left corner, y down. Anchors mark each drawing's lowest point.
 */
const ART: readonly { readonly dir: string; readonly abbr: string }[] = [
    { dir: 'PHY', abbr: 'PHY' },
    { dir: 'CHM', abbr: 'CHM' },
    { dir: 'CS', abbr: 'CS' },
];

const ANCHORS: readonly Record<'left' | 'right', { x: number; y: number }>[] = [
    { right: { x:  83.61, y: 317.68054 }, left: { x: 217.08, y: 321.46170 } },
    { right: { x: 148.74, y: 309.29516 }, left: { x: 174.84, y: 307.27908 } },
    { right: { x:  61.87, y: 299.42422 }, left: { x: 298.75, y: 293.12088 } },
];

/** Art size in sprite pixels, measured from each SVG's own width/height. */
const SIZES: readonly Record<'left' | 'right', { x: number; y: number }>[] = [
    { right: { x: 302.89838, y: 317.68054 }, left: { x: 306.04575, y: 321.46170 } },
    { right: { x: 324.90876, y: 309.29516 }, left: { x: 324.90876, y: 307.27908 } },
    { right: { x: 364.32489, y: 299.42422 }, left: { x: 364.32489, y: 293.12088 } }
];

function getCanvasElement(): HTMLCanvasElement {
    const el = document.querySelector<HTMLCanvasElement>('#game');
    if (el === null) throw new Error('canvas #game not found');
    return el;
}

/** Load both facings of one student's art. */
async function loadStudent(i: number): Promise<Record<'left' | 'right', Sprite>> {
    const art = ART[i];
    const anchors = ANCHORS[i];
    const sizes = SIZES[i];
    if (art === undefined || anchors === undefined || sizes === undefined) {
        throw new Error(`missing art config for student ${i}`);
    }

    const base = `/assets/students/${art.dir}/${art.abbr}`;
    const [left, right] = await Promise.all([
        loadImage(`${base}.left.svg`),
        loadImage(`${base}.right.svg`),
    ]);

    return {
        left: new Sprite(left, sizes.left, anchors),
        right: new Sprite(right, sizes.right, anchors),
    };
}

async function main(): Promise<void> {
    const screen = new Screen(getCanvasElement());
    const cam = new Camera(LAMBDA, screen.height, PX_PER_UNIT);

    const game = new Game({
        game: GAME,
        platforms: PLATFORMS,
        players: [PHY, CHM, CS],
        deathY: DEATH_Y,
    });

    const keyboards = game.players.map((p) => new Keyboard(p.config.key));
    const sprites = await Promise.all(ART.map((_, i) => loadStudent(i)));

    let last = performance.now();
    let acc = 0;
    const stepMs = GAME.dt * 1000;

    function frame(now: number): void {
        acc += now - last;
        last = now;

        // Read the keyboard once per animation frame, then feed the same
        // snapshot to every fixed step this frame needs.
        const inputs = keyboards.map((k) => k.read());

        let guard = 0;
        while (acc >= stepMs && guard < 5) {
            game.step(inputs);
            acc -= stepMs;
            guard += 1;
        }
        if (guard >= 5) acc = 0;

        draw(screen, cam, game, sprites);
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

function draw(
    screen: Screen,
    cam: Camera,
    game: Game,
    sprites: readonly Record<'left' | 'right', Sprite>[],
): void {
    screen.clear('#fffdf3');

    for (const p of game.arena.platforms) {
        screen.fillRect(
            cam.toScreenX(p.xL),
            cam.toScreenY(p.yTop),
            cam.toScreenLen(p.xR - p.xL),
            4,
            '#585752',
        );
    }

    for (let i = 0; i < game.players.length; i++) {
        const player = game.players[i];
        const art = sprites[i];
        if (player === undefined || art === undefined) continue;

        const st = player.state;

        // No lives left: the player is out of the match, so draw nothing.
        if (st.life <= 0) continue;

        art[st.face].draw(screen, cam, st.pos, st.face);
    }
}

main();

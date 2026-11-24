/**
 * Sprites: art loaded from public/assets, positioned by an anchor point.
 *
 * A sprite knows nothing about physics. It only knows three things:
 *   - the image itself
 *   - its size in sprite pixels, read from the image's own width/height
 *   - where its anchor sits in sprite pixels
 *
 * The anchor is the point of the art that must land on `pos`. Because the left
 * and right drawings have different sizes, every facing gets its own Sprite
 * with its own anchor; the caller picks the sprite, this class never mirrors.
 */

import type { Vect } from '../core/types';
import type { Camera } from './camera';
import type { Screen } from './canvas';

export class Sprite {
    readonly img: HTMLImageElement;

    /** Size of the art in sprite pixels, taken from the image itself. */
    readonly size: Vect;

    /** The point of the art that lands on `pos`, in sprite pixels. */
    private readonly anchor: Vect;

    constructor(img: HTMLImageElement, anchor: Vect) {
        this.img = img;

        // naturalWidth/Height are integers, so a 306.04575 px art becomes 306.
        // That is 0.015% of the sprite: far below one screen pixel at any
        // scale this game uses, and it can never drift from the file.
        this.size = { x: img.naturalWidth, y: img.naturalHeight };
        this.anchor = anchor;
    }

    /**
     * Where the image lands on screen, in pixels, when the anchor is at `pos`.
     */
    private place(cam: Camera, pos: Vect): { x: number; y: number; w: number; h: number } {
        const scale = cam.spriteScale;

        // Image is `size` sprite pixels. Sprite pixels and screen pixels are
        // in a fixed ratio, so the on-screen size is size * scale directly.
        const wPx = this.size.x * scale;
        const hPx = this.size.y * scale;

        // Top-left corner in units. The anchor sits `anchor.x` sprite pixels
        // right of the left edge and `anchor.y` below the top edge, so the
        // corner is that far left and that far up (up is +y in units).
        const leftU = pos.x - (this.anchor.x * scale) / cam.lambda;
        const topU = pos.y + (this.anchor.y * scale) / cam.lambda;

        return {
            x: cam.toScreenX(leftU),
            y: cam.toScreenY(topU),
            w: wPx,
            h: hPx,
        };
    }

    /**
     * Draw the sprite so that its anchor lands on `pos` in game units.
     *
     * Everything is computed in game units first, then converted once. The
     * sprite is flipped vertically in unit space, because the screen's y grows
     * downward while units grow upward: the anchor's offset measured downward
     * in the image becomes an upward offset in units.
     */
    draw(screen: Screen, cam: Camera, pos: Vect): void {
        const at = this.place(cam, pos);
        screen.drawImage(this.img, at.x, at.y, at.w, at.h);
    }

    /**
     * Draw the sprite rotated by `angle` radians around its anchor.
     *
     * Used by projs whose art must follow the travel direction (a rocket), spin
     * on its own (a shuriken) or tumble (a crate). The anchor stays pinned to
     * `pos` while the image turns around it.
     *
     * `angle` is measured in world space: counter-clockwise, y up. Turning it
     * into the canvas's clockwise convention is `Screen.drawImageRotated`'s
     * job, so callers stay in game coordinates.
     */
    drawRotated(screen: Screen, cam: Camera, pos: Vect, angle: number): void {
        const at = this.place(cam, pos);

        screen.drawImageRotated(
            this.img,
            cam.toScreenX(pos.x),
            cam.toScreenY(pos.y),
            at.w,
            at.h,
            this.anchor.x * cam.spriteScale,
            this.anchor.y * cam.spriteScale,
            angle,
        );
    }

    /**
     * Draw the sprite again, brighter, on top of where it already is.
     *
     * `amount` is 0..1 and this is the hit flash: it only ADDS light, so it
     * must follow a `draw` at the same spot to have any effect.
     */
    drawFlash(screen: Screen, cam: Camera, pos: Vect, amount: number): void {
        const at = this.place(cam, pos);
        screen.drawGlow(this.img, at.x, at.y, at.w, at.h, amount);
    }
}

/**
 * Load one image. Resolves only when it is fully decoded, so the first frame
 * never shows a half-loaded sprite.
 */
export function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.addEventListener('load', () => resolve(img));
        img.addEventListener('error', () => reject(new Error(`load failed: ${url}`)));
        img.src = url;
    });
}

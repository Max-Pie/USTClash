/**
 * Sprites: art loaded from public/assets, positioned by an anchor point.
 *
 * A sprite knows nothing about physics. It only knows three things:
 *   - the image itself
 *   - its size in sprite pixels (the SVG's own width/height)
 *   - where its anchor sits in sprite pixels, per facing
 *
 * The anchor is the point of the art that must land on Player.pos, i.e. the
 * middle of the feet. Because the left and right drawings have different
 * sizes, the anchor is stored per facing instead of being mirrored.
 */

import type { Vect } from '../core/types';
import type { Camera } from './camera';
import type { Screen } from './canvas';

/** Which way a sprite faces. Must match the core's notion of `face`. */
export type Facing = 'left' | 'right';

export class Sprite {
    readonly img: HTMLImageElement;
    /** Size of the art in sprite pixels, (px, px). */
    readonly size: Vect;
    /** Anchor of the feet midpoint in sprite pixels, per facing. */
    private readonly anchors: Record<Facing, Vect>;

    constructor(
        img: HTMLImageElement,
        size: Vect,
        anchors: Record<Facing, Vect>,
    ) {
        this.img = img;
        this.size = size;
        this.anchors = anchors;
    }

    /**
     * Draw the sprite so that its anchor lands on (u, u) in game units.
     *
     * Everything is computed in game units first, then converted once. The
     * sprite is flipped vertically in unit space, because the screen's y grows
     * downward while units grow upward: the anchor's offset measured downward
     * in the image becomes an upward offset in units.
     */
    draw(screen: Screen, cam: Camera, pos: Vect, face: Facing): void {
        const anchor = this.anchors[face];
        const scale = cam.spriteScale;

        // Image is `size` sprite pixels. Sprite pixels and screen pixels are
        // in a fixed ratio, so the on-screen size is size * scale directly.
        const wPx = this.size.x * scale;
        const hPx = this.size.y * scale;

        // Top-left corner in units. The anchor sits `anchor.x` sprite pixels
        // right of the left edge and `anchor.y` below the top edge, so the
        // corner is that far left and that far up (up is +y in units).
        const leftU = pos.x - (anchor.x * scale) / cam.lambda;
        const topU = pos.y + (anchor.y * scale) / cam.lambda;

        screen.drawImage(
            this.img,
            cam.toScreenX(leftU),
            cam.toScreenY(topU),
            wPx,
            hPx,
        );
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

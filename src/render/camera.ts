/**
 * The only place that converts game units to screen pixels.
 *
 * Two ratios are involved and they are NOT the same thing:
 *   - pxPerUnit: how many sprite pixels one unit was drawn as (Inkscape, 96 dpi)
 *   - lambda:    how many DEVICE pixels one unit occupies on the canvas
 *
 * lambda is derived from the window (see `fitCanvas` in main.ts), so it changes
 * whenever the window does. That is why a Camera is rebuilt on resize instead
 * of being mutated: everything downstream only scales by lambda / pxPerUnit,
 * so nothing else has to know the window moved.
 *
 * The y flip also lives here, and nowhere else: the game puts the origin at
 * the bottom-left with y up, the canvas puts it at the top-left with y down.
 */
export class Camera {
    /** Device pixels per game unit. */
    readonly lambda: number;
    /** Sprite pixels per game unit, as defined by the art. */
    readonly pxPerUnit: number;
    /** Canvas height in device pixels, needed for the y flip. */
    private readonly heightPx: number;

    constructor(lambda: number, heightPx: number, pxPerUnit: number) {
        this.lambda = lambda;
        this.heightPx = heightPx;
        this.pxPerUnit = pxPerUnit;
    }

    /** Game units to screen pixels, horizontally. */
    toScreenX(u: number): number {
        return u * this.lambda;
    }

    /** Game units to screen pixels, vertically flipped. */
    toScreenY(u: number): number {
        return this.heightPx - u * this.lambda;
    }

    /** A length in units to a length in screen pixels. No flip involved. */
    toScreenLen(u: number): number {
        return u * this.lambda;
    }

    /** Sprite pixels to screen pixels. Equals 1 while lambda == pxPerUnit. */
    get spriteScale(): number {
        return this.lambda / this.pxPerUnit;
    }
}

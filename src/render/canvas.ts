/**
 * Render layer: the only place that knows how to put pixels on a canvas.
 *
 * Rules of this layer:
 *   - It knows the browser (Canvas / DOM) but knows no game rules.
 *   - It only READS game state. It never writes it.
 *
 * `core/` must never import this file. That boundary is the whole reason the
 * core can later run headless in Node for networking and training.
 */

/**
 * A thin wrapper around the 2D context.
 *
 * Why not export the raw ctx? Because anything holding it could leave
 * fillStyle or a transform behind, and later draws would silently inherit it.
 * Wrapping each call resets the style first, so draw order stays irrelevant.
 */
export class Screen {
    /** The canvas element itself. */
    readonly canvas: HTMLCanvasElement;
    /** 2D drawing context. Every instruction ultimately goes here. */
    readonly ctx: CanvasRenderingContext2D;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            /**
             * getContext only returns null when 2D is unsupported, 
             * which in practice never happens. The null case exists 
             * only because the DOM types say so.
            */
            throw new Error(
                'Cannot get 2D context; canvas is probably unsupported'
            );
        }
        this.ctx = ctx;
    }

    /** Canvas width in pixels. */
    get width(): number {
        return this.canvas.width;
    }

    /** Canvas height in pixels. */
    get height(): number {
        return this.canvas.height;
    }

    /**
     * Fill the whole canvas with one colour.
     *
     * Canvas does not move anything; it only remembers pixels. So without a
     * clear every frame, everything drawn last frame stays visible.
     */
    clear(color: string): void {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(0, 0, this.width, this.height);
    }

    /**
     * Draw an axis-aligned rectangle.
     *
     * Arguments are in SCREEN pixels: origin at the top-left, y pointing DOWN.
     * That is Canvas's native space. The game's own space (origin bottom-left,
     * y up) is converted in main.ts, before anything reaches this file.
     */
    fillRect(x: number, y: number, w: number, h: number, color: string): void {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x, y, w, h);
    }

    /**
     * Fill a circle, in SCREEN pixels.
     *
     * `alpha` is 0..1 and is applied here so callers can fade a puff without
     * building rgba() strings.
     */
    fillCircle(
        x: number,
        y: number,
        radius: number,
        color: string,
        alpha = 1,
    ): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    /**
     * Draw one line of text, in SCREEN pixels.
     *
     * `size` is the font height, (x, y) is the left-middle of the line. The
     * family is fixed: a HUD has no business picking fonts, and a system sans
     * keeps digits legible at any scale.
     */
    fillText(x: number, y: number, text: string, color: string, size: number): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.fillStyle = color;
        ctx.font = `bold ${size}px mono`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
        ctx.restore();
    }

    /**
     * Stroke a circle outline, in SCREEN pixels.
     *
     * For effects that grow over time, like a blast ring. The caller converts
     * units to pixels and fades the colour.
     */
    strokeCircle(
        x: number,
        y: number,
        radius: number,
        color: string,
        width: number,
        alpha = 1,
    ): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    /**
     * Draw an image with its top-left corner at (x, y), scaled to w x h.
     *
     * Sprite space and screen space both have y pointing down, so an image needs
     * no flip: only its scale differs. The four-argument form of drawImage does
     * that scaling without any transform state, so nothing leaks.
     */
    drawImage(
        img: HTMLImageElement,
        x: number,
        y: number,
        w: number,
        h: number,
    ): void {
        this.ctx.drawImage(img, x, y, w, h);
    }

    /**
     * Redraw an image on top of itself with additive blending.
     *
     * `amount` is 0..1. 'lighter' ADDS colours, so redrawing a sprite this way
     * washes it out toward white: a hit flash with no second bitmap and no
     * offscreen canvas.
     */
    drawGlow(
        img: HTMLImageElement,
        x: number,
        y: number,
        w: number,
        h: number,
        amount: number,
    ): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = amount;
        ctx.drawImage(img, x, y, w, h);
        ctx.restore();
    }

    /**
     * Draw an image rotated about one point of itself.
     *
     * (x, y) is where the anchor lands, in screen pixels. (ax, ay) is the
     * anchor's position inside the image, also in screen pixels.
     *
     * `angle` is measured in the GAME's space: counter-clockwise, y pointing
     * up. The canvas turns the other way for a positive angle (its y points
     * down) and the game's space is a mirror image of it, so the angle is
     * negated here. Callers never deal with the canvas convention.
     *
     * save/restore live inside this method, so the rotation can never leak
     * into a later draw call.
     */
    drawImageRotated(
        img: HTMLImageElement,
        x: number,
        y: number,
        w: number,
        h: number,
        ax: number,
        ay: number,
        angle: number,
    ): void {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-angle);
        ctx.drawImage(img, -ax, -ay, w, h);
        ctx.restore();
    }
}

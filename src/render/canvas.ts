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
      // getContext only returns null when 2D is unsupported, which in practice
      // never happens. The null case exists only because the DOM types say so.
      throw new Error('Cannot get 2D context; canvas is probably unsupported');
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
}

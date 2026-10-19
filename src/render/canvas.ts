/**
 * 渲染层：负责「把东西画到屏幕上」。
 *
 * 这一层的铁律：
 *   - 它知道浏览器（Canvas / DOM），但不知道游戏规则。
 *   - 它只「读」游戏状态，绝不「改」游戏状态。
 *
 * 为什么现在就要建这个文件？
 *   因为你的架构要求「图形与逻辑解耦」。
 *   哪怕现在只画一个方块，也要从一开始就把「画」这件事关在 render/ 里。
 *   将来 core/ 里的代码永远 import 不到这个文件——
 *   这条边界从第一天立下，比事后重构便宜一百倍。
 */

/**
 * 一个"画笔"的封装。
 *
 * 为什么不直接 export 一个 ctx 变量？
 *   因为直接暴露 ctx 的话，外面可以随便 ctx.fillStyle = 'red' 改掉状态，
 *   调用方之间会互相干扰。包成函数后，每次画之前重置样式，顺序无关。
 */
export class Screen {
  /** 画布元素本身 */
  readonly canvas: HTMLCanvasElement;
  /** 2D 绘制上下文，所有绘制指令都发给它 */
  readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      // getContext 返回 null 只可能是浏览器不支持 2D 画布，基本见不到。
      // 但 TypeScript 的类型是 CanvasRenderingContext2D | null，
      // 我们必须处理 null 的情况，否则编译器不让过（这就是 strict 模式的价值）。
      throw new Error('无法获取 2D 绘图上下文，浏览器可能不支持 Canvas');
    }
    this.ctx = ctx;
  }

  /** 宽（像素） */
  get width(): number {
    return this.canvas.width;
  }

  /** 高（像素） */
  get height(): number {
    return this.canvas.height;
  }

  /**
   * 清屏：把整块画布填成指定颜色。
   *
   * 每帧的第一步永远是清屏。
   * 因为 Canvas 不"移动"东西——它只记住像素。
   * 不清屏，上一帧画的东西会一直留在上面（这就是"残影"）。
   */
  clear(color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  /**
   * 画一个矩形。
   *
   * 参数用的是「屏幕坐标」：原点在左上角，y 向下增大。
   * 这是 Canvas 的原生坐标系。
   *
   * ⚠️ 注意：将来游戏逻辑层用的是「y 向上、原点左下」的坐标系。
   * 两者的转换只在渲染层做一次，逻辑层绝不参与。
   * 现在还没有逻辑，所以这里直接画屏幕坐标。
   */
  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }
}

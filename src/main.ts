/**
 * 程序入口。
 *
 * 这个文件的职责非常单一：把各个部分「接」起来。
 *   - 找到页面上的 canvas
 *   - 创建 Screen（渲染器）
 *   - 画一次
 *
 * 将来它会变成主循环（每秒 60 次：收输入 → 更新逻辑 → 绘制）。
 * 但现在先只画一次，让你能亲眼确认"链路通了"。
 */

import { Screen } from './render/canvas';

/** 把页面上的 canvas 取出来。找不到就报错，绝不静默失败。 */
function getCanvasElement(): HTMLCanvasElement {
  const el = document.querySelector<HTMLCanvasElement>('#game');

  if (el === null) {
    throw new Error('页面里找不到 id 为 "game" 的 canvas 元素');
  }

  return el;
}

function main(): void {
  const canvas = getCanvasElement();
  const screen = new Screen(canvas);

  // ---- 第一帧 ----
  // 1. 清屏：深色背景
  screen.clear('#22262e');

  // 2. 画一个红色方块，放在画布正中间偏下一点
  const size = 48;
  const x = (screen.width - size) / 2;
  const y = (screen.height - size) / 2;

  screen.fillRect(x, y, size, size, '#e04f5f');

  // 3. 在控制台打一行字，方便确认代码真的跑了
  console.log(`画布尺寸 ${screen.width} x ${screen.height}，方块画在 (${x}, ${y})`);
}

main();

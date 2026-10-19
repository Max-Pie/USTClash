/**
 * 第 1 步：验证 TS → JS 的编译流程。
 *
 * 这个文件存在的唯一目的，是让你亲眼看到：
 *   1. 编译器会检查类型（写错了会当场报错）
 *   2. 编译后的 .js 里，类型标注全部消失
 *
 * 它不属于游戏，验证完之后可以删掉。
 */

function add(a: number, b: number): number {
  return a + b;
}

const x: number = 1;
const y: number = 2.5;

const result: number = add(x, y);

console.log(`x = ${x}`);
console.log(`y = ${y}`);
console.log(`x + y = ${result}`);

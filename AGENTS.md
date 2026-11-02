# AGENTS.md

> **本文件是 AI 助手在本仓库的唯一入口约定，也是唯一真源。**
> 原 `docs/AGENT.md` 的内容已全部合并到这里，只留了一个重定向页。
> 修改约定时**只改这份文件**，不要在别处再写一份。

---

## 一、开发者画像

- 中国科学技术大学大一学生，本项目的作者与主要开发者。
- 掌握 C / C++ / Python 的**基本语法**，了解最简单的算法与数据结构。
- 对以下领域**零基础**：图形化界面、碰撞检测、游戏物理、状态机、
  游戏 AI、机器学习、网络联机、构建系统、版本控制、自动化测试。
- **他是通过这个项目来学习开发流程的，不是来拿现成代码的。**
  因此"过程"和"结果"同等重要。

---

## 二、硬性要求

1. **写代码/文档前必须先讲清楚**：
   - 这段代码做什么（功能）
   - 为什么这么做（取舍与替代方案）
   - 需要什么前置知识（逐个解释，不假设他懂术语）
   - 它在架构中的位置（属于哪层、依赖谁）
   - 如何验证它是对的
2. **不给大段未解释的代码**，不用"这是标准写法"搪塞。
3. **节奏放慢**：一次一小步，讲透再走。提示没懂就换方式重讲。
4. **有多个方案时摆出来让他自己选**，不要替他决定。
5. **不为了炫技引入新技术**；引入任何库/工具前先讲它解决什么问题、代价是什么。
6. **不得擅自执行安装类命令。**
7. **⭐ 写文档/代码前必须先对齐思路**：
   - 先陈述方案 → 等他确认/修改 → 意见一致 → 才动笔。
   - **不得把 AI 的假设当既定事实写入文档。**
   - 现有目录结构、命名方式**都还没定案**，是待讨论议题，
     必须标注"提案，待定"，不许用肯定语气描述。
   - 发现他的做法可能有更优解时，主动提出利弊，让他决定。
   - ❌ 反面例子：把未经讨论的 `source/students/<ABBR>/<facing>/` 写成"约定"。
   - ✅ 正确做法：写"当前素材组织方式（观察所得，非最终约定）"，再列备选方案。
8. **⭐ AI 不得自行验证**：不运行 `npm run check` / `npm run dev`，
   不截图，不代替他判断"跑起来了"。编译与运行结果一律由开发者本人反馈。

---

## 三、环境现状（2026-10 更新）

| 工具 | 状态 | 说明 |
| --- | --- | --- |
| Node.js | ✅ v22.20.0 | `D:\PgrmLanguage\nodejs\`（装在非默认路径，注意 PATH） |
| npm | ✅ | 随 Node.js 提供 |
| Git | ✅ | 仓库已初始化（根目录有 `.git`） |
| TypeScript | ✅ ^7.0.2 | 依赖里已装，走 `tsgo` |
| Vite | ✅ ^8.3.4 | 开发服务器与打包 |
| Python 3.14.7 | ✅ | `C:\Users\18203\AppData\Local\Programs\Python\Python314\` |
| g++ / gcc (MinGW64) | ✅ | `D:\PgrmLanguage\cpp\mingw64\bin\g++.exe` |
| dotnet | ✅ | `C:\Program Files\dotnet\dotnet.exe` |
| winget | ✅ | `C:\Users\18203\AppData\Local\Microsoft\WindowsApps\winget.exe` |

> ⚠️ **Python 只用于实验数据处理，与本项目无关，不得改动其环境（勿 pip install 到全局）。**
> ⚠️ 安装类命令仍需开发者同意（见第二节第 6 条）。

`package.json` 里的脚本：

| 脚本 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | `tsc --noEmit` 检查 + `vite build` 产出 `dist/` |
| `npm run preview` | 预览打包结果 |
| `npm run check` | 仅 `tsc --noEmit` 类型检查 |
| `npm run clean` | 删除 `dist/` 与 `node_modules/.vite` |

---

## 四、分层与技术约定

**图形与逻辑必须解耦。** 演进路线：

```
阶段一：本地运行的程序（standalone，双人对战）      ← 当前目标
   ↓
阶段二：电脑端网页联机（desktop web + networking）
   ↓
阶段三：移动端网页联机（mobile web）
```

因此 `core` 层必须纯逻辑、零平台依赖，可在 Node 中无窗口运行
（为联机权威模拟与 ML 训练铺路）。

| 目录 | 职责 | 依赖规则 |
| --- | --- | --- |
| `src/core/` | 纯逻辑（物理、碰撞、状态），零浏览器依赖 | 不 import 任何上层 |
| `src/render/` | 只画，只**读**状态 | 可依赖 core，绝不改 core 状态 |
| `src/input/` | 只把键盘翻译成输入快照 | 产出 core 认识的类型 |
| `src/main.ts` | 串联 + 固定步长主循环 | 唯一同时碰三层的文件 |

技术栈与编译约束：

- **TypeScript 7.0.2（tsgo）+ Vite 8.3.4**，`"type": "module"`，纯 ESM。
- `tsconfig.json` 全开严格检查：`strict`、`noUnusedLocals`、`noUnusedParameters`、
  `noImplicitReturns`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、
  `verbatimModuleSyntax`，且 `noEmit`（产出交给 Vite）。
- 因为 `verbatimModuleSyntax`，导入类型必须写 `import type { ... }`。
- 因为 `noUncheckedIndexedAccess`，`arr[i]` 的类型带 `| undefined`，取用前要判空。
- **代码注释一律纯英文，且简短**；讲解放对话里，不塞进代码。
  （`src/` 与 `index.html` 已全部英文化。）

---

## 五、文档清单

| 文件 | 作用 | 状态 |
| --- | --- | --- |
| `docs/Design.md` | 游戏策划案（设定 + 需求分析） | ✅ 已有 |
| `docs/Setting.md` | 具体设定（地图/学科/武器/技能数值） | 🔶 骨架已建，待填数值 |
| `docs/Architecture.md` | 架构设计与技术决策记录（ADR） | 🔶 仅写完第一节 |
| `docs/thinkings.md` | 推导与公式草稿 | 🔶 随时补充 |
| `README.md` | 项目门面：如何运行、如何开发 | ⬜ 待补 |
| `AGENTS.md` | 本文件：协作约定（唯一真源） | ✅ 已有 |

> `docs/` 里的文档**暂不随代码同步更新**，等核心机制稳定后一次性重写，
> 避免改两遍、也避免文档与实现互相矛盾。

---

## 六、素材与图像参数（实测现状，2026-10）

### 6.1 目录

`source/` 现只放 Inkscape 工程文件（`sketches.kra`），**不再是交付素材的位置**。
交付素材全部在：

```
public/assets/students/<ABBR>/<ABBR>.{left,right}.svg   ← 角色本体，每个朝向一张
public/assets/students/<ABBR>/<weapon>.svg              ← 武器 / 弹体
```

实测清单（宽×高，px @ 96dpi，等于各 SVG 的 width/height 与 viewBox）：

| 学科 | left | right | 武器 / 弹体 |
| --- | --- | --- | --- |
| PHY | 306.05 × 321.46 | 302.90 × 317.68 | bullet 112.03 × 17.73 |
| CHM | 324.91 × 307.28 | 324.91 × 309.30 | bomb 234.78 × 177.53；shuriken 81.74 × 86.50 |
| CS | 364.32 × 293.12 | 364.32 × 299.42 | dumb-rocket 48.16 × 63.65；homing-rocket 48.16 × 63.65 |

### 6.2 三条必须记住的事实

1. **左右尺寸不同。** 同一学科 left/right 的宽高都不一样（PHY 左高 321.46、右高 317.68）。
   因此 **anchor 必须按朝向各存一份**，不能只存一个、也不能靠镜像推出来。
2. **三个学科都已有 left 与 right。** 不需要水平镜像（`ctx.scale(-1,1)`），
   渲染时按 `face` 直接选图。
3. **所有学科 body 尺寸相同**：`168.176 × 251.056 px`。据此定义 `1 u = 251.056 px`，
   body 的逻辑尺寸为 **`0.6698744 u × 1 u`**（半宽 `0.3349372`，半高 `0.5`）。

派生常数（960 × 540 px 画布）：`MAP_W = 3.8238481 u`，`MAP_H = 2.1509145 u`，
缩放因子 `λ = 251.056`。注意 λ 数值上等于 `pxPerUnit`，是因为画布恰好是地图像素的 1:1；
一旦窗口尺寸变化，λ 必须按 `disp_px / map_u` 重算（见 `docs/thinkings.md` 式 (2)）。

### 6.3 锚点

单位 px，原点在**素材左上角**、y 向下。锚点是该图对应的「脚底中点」，即 `Player.pos`。

| 学科 | right (x, y) | left (x, y) |
| --- | --- | --- |
| PHY | (83.61, 308.56) | (217.08, 311.48) |
| CHM | (148.74, 300.25) | (174.84, 297.94) |
| CS | (61.87, 289.74) | (298.75, 283.02) |

### 6.4 已知待处理

- `docs/thinkings.md` 公式 (1) 里的 `251.26` 是笔误，应为 `251.056`。
- `docs/thinkings.md` 把画幅写成 `(disp_width px, disp_height u)`，后一项应为 `px`。
- `data/students.json` 的 `"$schema": "./students.schema.json"` 指向的文件并不存在，
  且 `students` 仍是空对象。

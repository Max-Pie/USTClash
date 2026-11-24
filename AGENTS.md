# AGENTS.md

> **本文件是 AI 助手在本仓库的唯一入口约定，也是唯一真源。**
> 原 `docs/AGENT.md` 的内容已全部合并到这里（该重定向页已于 2026-11 删除）。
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
| `src/core/projs/` | 每种弹丸一个文件（bullet / shuriken / dumb / homing / bomb） | 只实现 `core/proj.ts` 的契约 |
| `src/render/` | 只画，只**读**状态 | 可依赖 core，绝不改 core 状态 |
| `src/input/` | 只把键盘翻译成输入快照 | 产出 core 认识的类型 |
| `src/data/` | 把 `data/*.json` 读成类型化对象并逐字段校验 | 只依赖 `core` 的类型 |
| `data/` | **人填的数据**：世界 / 美术锚点 / 武器 / 人物 | 纯数据，不含逻辑 |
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
| `docs/thinkings.md` | 推导与公式草稿（目前最完整的一份） | 🔶 随时补充 |
| `README.md` | 项目门面：如何运行、如何开发 | ⬜ 待补 |
| `AGENTS.md` | 本文件：协作约定（唯一真源） | ✅ 已有 |

**已移除（2026-11，有意为之）：** `docs/Design.md`（策划案）、`docs/Setting.md`（数值设定）、
`docs/Architecture.md`（架构文档）、`docs/AGENT.md`（重定向页）。
前两份计划等核心机制稳定后再写；**不要把已删除的文档当成仍然存在的依据**。

> `docs/` 里的文档**暂不随代码同步更新**，等核心机制稳定后一次性重写，
> 避免改两遍、也避免文档与实现互相矛盾。

---

## 六、素材与图像参数（实测现状，2026-10）

### 6.1 目录

`source/` 现只放 Inkscape 工程文件（角色 `sketches.kra`、地图 `teaching building 5.kra`），
**不再是交付素材的位置**。
交付素材全部在：

```
public/assets/students/<ABBR>/<ABBR>.{left,right}.svg   ← 角色本体，每个朝向一张
public/assets/students/<ABBR>/<weapon>*.svg             ← 武器 / 弹体（是否分朝向见下）
```

**弹体命名还不统一（现状记录，非约定）**：PHY 的子弹按朝向分成 `bullet.left.svg` /
`bullet.right.svg`；CHM 的 `bomb.svg`、`shuriken.svg` 与 CS 的 `dumb-rocket.svg`、
`homing-rocket.svg` 都只有单张。渲染层该按哪种规则取图，**尚未定案**。

实测清单（宽×高，px @ 96dpi，等于各 SVG 的 width/height 与 viewBox）：

| 学科 | left | right | 武器 / 弹体 |
| --- | --- | --- | --- |
| PHY | 306.05 × 321.46 | 302.90 × 317.68 | bullet.left / bullet.right，各 112.03 × 17.73 |
| CHM | 324.91 × 307.28 | 324.91 × 309.30 | bomb 234.78 × 177.53；shuriken 81.74 × 86.50 |
| CS | 364.32 × 293.12 | 364.32 × 299.42 | dumb-rocket 97.72 × 100.24；homing-rocket 97.72 × 100.24 |

### 6.2 三条必须记住的事实

1. **左右尺寸不同。** 同一学科 left/right 的宽高都不一样（PHY 左高 321.46、右高 317.68）。
   因此 **anchor 必须按朝向各存一份**，不能只存一个、也不能靠镜像推出来。
2. **三个学科都已有 left 与 right。** 不需要水平镜像（`ctx.scale(-1,1)`），
   渲染时按 `face` 直接选图。
3. **所有学科 body 尺寸相同**：`168.176 × 251.056 px`。据此定义 `1 u = 251.056 px`，
   body 的逻辑尺寸为 **`0.6698744 u × 1 u`**（半宽 `0.3349372`，半高 `0.5`）。

**派生常数（当前实现，2026-11；旧版本写的"960×540 画布、λ = 251.056、恰好 1:1"已作废）：**

- 地图尺寸是 core 的**独立常量**，不从素材推出来（依据 `docs/thinkings.md` 第 2 条）：
  `MAP_W = 16 u`、`MAP_H = 9 u`（见 `src/main.ts`）。
- 画布 backing store **跟随窗口**：`canvas.width = round(cssWidth × devicePixelRatio)`，
  高度按 16:9 推出（`fitCanvas` in `src/main.ts`），窗口一变就重建 `Camera`。
  这样浏览器不再放大一块小画布，画面不会发糊。
- 因此 **λ 是运行期变量**：`λ = canvas.width / MAP_W`（device px / u）。
  `index.html` 里的 1280 × 720 只是首帧之前的默认值。举例：窗口 CSS 宽 1920、
  系统缩放 125% → `canvas.width = 2400`、`λ = 150`，角色身高 150 device px。
- **λ ≠ pxPerUnit**：`spriteScale = λ / pxPerUnit`，素材按约 0.3~0.6 倍绘制，
  具体倍数随窗口大小变化。

### 6.3 锚点

单位 px，原点在**素材左上角**、y 向下。角色锚点是该图对应的「脚底中点」，即 `Player.pos`。
素材是按图形边界裁剪的，脚底贴着画布下边缘，所以**锚点的 y 等于该图的 `height`**。

**数值只存在一处：** `data/art.json`，不再在这里抄第二份（避免两处漂移）。
- `students.<ID>.anchor.{left,right}`：左右各一份实测坐标。
- `projs.<kind>.anchor`：可以写规则 `"centre"` / `"tip"`（由素材尺寸算出），
  也可以写实测坐标 `[x, y]`（两个朝向共用），或 `{ "left": [...], "right": [...] }`。
  当美术的**视觉中心不等于包围盒中心**时才需要实测坐标（例如 TNT 的锚点在苯环中央）。

**当前实测值**（与 `data/art.json` 一致）：

| 学科 | right (x, y) | left (x, y) |
| --- | --- | --- |
| PHY | (83.61, 317.68) | (217.08, 321.46) |
| CHM | (148.74, 309.30) | (174.84, 307.28) |
| CS | (61.87, 299.42) | (298.75, 293.12) |

### 6.4 已知待处理

- `data/*.json` 没有 JSON Schema：字段靠 `src/data/parse.ts` 在启动时校验，
  报错会指出具体路径。想要编辑器补全就得另写 schema。
- 弹体素材的命名规则（是否分 left/right）尚未定案，见 6.1。

### 6.5 已确认的设计决定（别再当成 bug）

- **地面也是单向板**：站在地面上按 ↓ 会从地面穿下去，一路掉到 `deathY` 摔死。
  这是**有意为之**，不是漏了实心碰撞。

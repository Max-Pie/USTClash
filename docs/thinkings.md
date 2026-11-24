### 关于图像的时空单位制：

1. 由于素材绘制的方法得当，所有学科小人的 `body` 部分（群组）大小完全相同。可将 `1 u` 设定为 `body` 的高度，在 Inkscape 读数为 `251.056 px @ 96 dpi`。
   
   据此，我打算在渲染层将 `public\assets\students` 目录下的所有图像依照以下规则转化成 `u` 单位制：

   $$
   l_{\pu u} = \dfrac{l_{\pu{px}}}{251.056~\pu{px}}~\pu u \tag{1}
   $$

2. 绘制地图时（地图拟存放在 `public\assets\maps`下）不考虑与小人间的比例关系，只保证所有地图的分辨率统一。在渲染层**不用 (1) 式计算 `u` 单位制下的长宽，而是在core指定地图的长宽为常量 `(map_width u, map_height u)`**
   
3. 在网页上实际绘制时，首先以某种方式确定画幅为 `(disp_width px, disp_height px)`，其中，保证 $\dfrac{\text{disp\_width}}{\text{map\_width}} = \dfrac{\text{disp\_height}}{\text{map\_height}} := \lambda$。不论小人、武器、子弹还是地图，均按照下式确定实际绘画时的分辨率：
   
   $$
   l_\text{screen} = \lambda \cdot l_\pu{u} \tag{2}
   $$

### 关于学科设定

1. **PHY** 物理学院
   
   **weapons**

   - **NABLA rifle**: a $\nabla$-shaped typical rifle with bayonet. 
   - **VECTOR bullet**: right-arrow-shaped ammo for NABLA rifle.

   **primary** SHOOT: shoot a VECTOR bullet to attack other students.
   
   - Create a bullet instance and render it on the screen when keyboard event is detected and magazine isn't reloading. Bullet flies at a constant velocity (that means, gravity doesn't effect it). Delete the instance when it hits students (except its owner; and cause damage) or flies out of arena.
   - magazine: maybe 40.
   - fire interval: haven't yet decided (HYD).
   - reload time: HYD.
   - damage: HYD, maybe 12?
   - recoil vel: HYD.
   - knockback vel: HYD, but > recoil vel.

   **secondary** STAB: stab the bayonet to cause serious melee damage.
   
   - Play a stabbing animation (to finish the assignment, just move the gun forth and back, don't make it too complex), and create a hitbox for the gun, which should follow the gun instead of staying still. Delete only the hitbox after the animation. Damage can only be caused within the lifecycle of the hitbox.
   - magazine: 1.
   - fire interval: 0 s. (no meanings)
   - reload time: as long as the animation. maybe .8s? (Remember the fire interval is defined as the mininal time delta of two consecutive attack **begining**.)
   - damage: maybe 30.
   - recoil vel: 0 u/s.
   - knockback vel: HYD. > 0 u/s.

2. **CHM** 化学与材料科学学院
   
   **weapons**

   - **BENZENE shuriken**: a benzene-shaped shuriken. 
   - **TNT bomb**: a literally TNT-shaped TNT bomb.

   **primary** THROW: throw a shuriken and cause multi-hit damages.
   
   - Play a throwing animation (this would be difficult🤔), then create a shuriken instance. Apply a initial velocity and a constant horizontal acceleration in the opposite direction to v_0 (still, it doesn't feel gravity). Cause damage as long as it hits students. Don't delete it until it flies out of arena.
   - magazine: 1.
   - fire interval: 0 s. (no meanings)
   - reload time: as long as the animation.
   - Hit rule: a shuriken hits a student by **crossing its boundary**, not by overlapping it. Outbound (`v_x` still on the throw's side), a hit lands when the shuriken's leading edge was short of the student's near edge last step and has reached or passed it this step; inbound (`v_x` reversed), the same test runs from the opposite side. Hence each student is hit at most twice — once outbound, once inbound — while any number of students can be hit. No hit counter is needed: the crossing condition is itself the edge, and `x` is monotonic inside one phase. It also keeps a fast shuriken from tunnelling through a student.
   - damage: HYD, maybe 8?
   - recoil vel: close to 0 u/s, HYD.
   - knockback vel: HYD. > recoil vel.

   **secondary** BOMB: throw a TNT to make AoE damage.
   
   - Create a bomb instance, give it a initial horizontal velocity and let it fell gravity. let it bounce on the flatform until hits students or for **?**(HYD) seconds. Play a bombing animation in place (this would be difficult as well🤔), and meanwhile create an expanding hitbox and cause damage. Delete the hitbox after the animation.
   - magazine: 1.
   - fire interval: 0 s. (no meanings)
   - reload time: a long cooldown time, HYD. (Secondary cooldown should not affect pirmary reload.)
   - damage: maybe 30, HYD.
   - reflection damage: maybe 10, HYD.
   - recoil vel: large, HYD.
   - knockback vel: even larger, HYD.

2. **CS** 计算机科学与技术学院
   
   **weapons**

   - **POINTER rpg**: an RPG with an asterisk mark as decoration.
   - **BUG rocket**: a bug-shaped rocket. There are two types of rocket, one named dumb rocket and coloured red, which flies along a fixed path, and another named homing rocket and coloured blue, which would home in on some targets. See below to clarify.

   **primary** LAUNCH: launch 3 dumb rockets at the same time.
   
   - Create 3 rockets with a same, constant speed (|v|), and 3 respective pointings (+15 deg, 0 deg, -15 deg). the bugs should be in the same orientation as its velocity. All of them feels not of gravity, and is deleted when hits students or flies out of arena.
   - magazine: 1.
   - fire interval: 0 s. (no meanings)
   - reload time: HYD.
   - damage: HYD, maybe 9?
   - recoil vel: HYD.
   - knockback vel: HYD. > recoil vel.

   **secondary** HOME-IN: launch a homing rocket to attack.
   
   - Create a rocket instance with a horizontal initial velocity. In its lifecycle, its speed keeps constant, and its orientation the same as velocity. After a rather short constent time called `bufferTime`, the rocket starts to home in on the nearest player. (Once finds target, never changes. "Homeing-in" means: (1) the rocket should try to point at the player; (2) the rocket's redirection (dθ) should never be more than 5 deg.) After a time delta called `guidenceTime`, it stops targeting, keeping a constant velocity. Delete when it hits or flies out of arena.
   - magazine: 2.
   - fire interval: `bufferTime`.
   - reload time: a long cooldown time, HYD.
   - damage: maybe 30, HYD.
   - recoil vel: HYD.
   - knockback vel: > recoil vel, HYD.

### 关于图像参数

所有学生的裸身体尺寸：**`168.176px * 251.056px @ 96dpi`**，也就是说所有学科学生的碰撞盒逻辑尺寸应为：**`0.669874450u * 1u`**。

**下面给出各个学科小人各个朝向的 anchor 点：**

*注意，下面的各个 `(x, y)` 以 `px` 为单位，并且 `@ 96dpi`，坐标系按照 svg 图片惯例，原点在左上角。*

**PHY**

- `right: ( 83.61, 317.68)`
- `left : (217.08, 321.46)`

**CHM**

- `right: (148.74, 309.30)`
- `left : (174.84, 307.28)`

**CS**

- `right: ( 61.87, 299.42)`
- `left : (298.75, 293.12)`
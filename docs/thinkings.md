关于图像的时空单位制：

1. 由于素材绘制的方法得当，所有学科小人的 `body` 部分（群组）大小完全相同。可将 `1 u` 设定为 `body` 的高度，在 Inkscape 读数为 `251.056 px @ 96 dpi`。
   
   据此，我打算在渲染层将 `public\assets\students` 目录下的所有图像依照以下规则转化成 `u` 单位制：

   $$
   l_{\pu u} = \dfrac{l_{\pu{px}}}{251.26~\pu{px}}~\pu u \tag{1}
   $$

2. 绘制地图时（地图拟存放在 `public\assets\maps`下）不考虑与小人间的比例关系，只保证所有地图的分辨率统一。在渲染层**不用 (1) 式计算 `u` 单位制下的长宽，而是在core指定地图的长宽为常量 `(map_width u, map_height u)`**
   
3. 在网页上实际绘制时，首先以某种方式确定画幅为 `(disp_width px, disp_height u)`，其中，保证 $\dfrac{\text{disp\_width}}{\text{map\_width}} = \dfrac{\text{disp\_height}}{\text{map\_height}} := \lambda$。不论小人、武器、子弹还是地图，均按照下式确定实际绘画时的分辨率：
   
   $$
   l_\text{screen} = \lambda \cdot l_\pu{u} \tag{2}
   $$
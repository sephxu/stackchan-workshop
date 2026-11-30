# 外观套壳 DIY 方案（原生壳叠加）

参考 M5Stack 官方 [StackChan (K151) 文档](https://docs.m5stack.com/zh_CN/StackChan)、[Model_Size.pdf](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf) 与 [M5_Hardware K151 Structures](https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures) 官方 STL，聚焦**免拆机在 K151 原生外壳上叠加模块化外观套壳**，支持多色/单色双版本输出、工作台 3D 实时装配/爆炸/透视/打印摆盘预览，以及开箱即切片的拓竹 Bambu Studio `.3mf` 交付。

## 官方文档、尺寸图与开源 STL 文件

- 官方硬件说明：[M5Stack StackChan (K151) 文档](https://docs.m5stack.com/zh_CN/StackChan)
- 官方三视图尺寸 PDF：[Model_Size.pdf](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf)（**注意：该图纸为第一角投影，阅读左右视图时切勿镜像**——正对屏幕时，**左侧 `-X`** 为电源键 / USB-C / 16-PIN 扩展口，**右侧 `+X`** 为 M5 扬声器声孔）
- 官方开源结构 STL 目录：[M5_Hardware / K151_StackChan / Structures](https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures)，共 5 个结构件：
  - [`StackChan-MainBody.stl`](https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/StackChan-MainBody.stl)：头部后段主体（54.0 × 54.0 × 46.7 mm），含顶部 32 mm 触控区及两侧各 3 枚 LEGO 兼容孔
  - [`StackChan-Base.stl`](https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/StackChan-Base.stl)：底座主体（48.0 × 64.0 × 12.2 mm），含四角 4 枚竖向贯通 LEGO 孔
  - [`StackChan-BaseCover.stl`](https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/StackChan-BaseCover.stl)：底座底盖（48.0 × 64.0 mm），四角内缩避让使 4 枚底座 LEGO 孔上下完全贯通
  - [`StackChan-ServoBody.stl`](https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/StackChan-ServoBody.stl)：舵机中框支架（仅作旋转中心与俯仰干涉参考）
  - [`StackChan-ServoArm.stl`](https://raw.githubusercontent.com/m5stack/M5_Hardware/master/Products/K151_StackChan/Structures/StackChan-ServoArm.stl)：舵机摇臂（俯仰范围约 5°~85°）

## 官方 STL 实测尺寸基准（M5Stack K151）

| 部件 | 尺寸（mm） | 说明 |
| --- | --- | --- |
| 整机外形 | `54.0 × 70.5 × 61.5` | 含 CoreS3 前面板与底座，总重 187.2 g |
| 头部整体 | `54.0 × 54.0 × 61.5` | 前段 CoreS3 深 14.8 mm + 后段 MainBody 深 46.7 mm，圆角约 R4 |
| 顶部 3 区触控板 | 宽 `32.0`（居中，两侧各 11 mm） | 建议完全开窗，或顶壁 ≤ 1.4 mm |
| 机身两侧 LEGO 兼容孔 | 3 孔 / 侧（共 6 孔），外沉孔 `Φ6.10×1.0` + 内孔 `Φ4.85×6.0`（总深 `7.0` 通孔） | 实测 `StackChan-MainBody.stl`：距顶边 `10.00 mm`，距机身背面 `11.80 / 19.80 / 27.80 mm`（孔距 `8.00 mm`），完全高于内部舵机（`Z≤+4.2`） |
| 底座四角 LEGO 通孔 | 4 孔竖向贯通，上下沉孔 `Φ6.20×1.0` + 内孔 `Φ4.85×6.0`（总深 `8.0`） | 实测 `StackChan-Base.stl` 与 `StackChan-BaseCover.stl`：相对底座中心 `(±16.00, ±24.00) mm`（`32 × 48 mm`），底盖四角避让、上下贯通 |

## 关键避让与单向免胶装配原则

- **屏幕左侧（正对屏幕时，CoreS3 前段 15 mm）**：大通道全退让，完整避开电源键、USB-C 接口（含插头胶壳空间）与侧边 PIN / 扩展口。
- **屏幕右侧（正对屏幕时，CoreS3 前段 15 mm）**：同步退让 M5 扬声器声孔。
- **正面与顶面**：完整留出 2.0 寸 IPS 屏、下方 GC0308 摄像头/传感器以及顶部 32 mm 三区触控板。
- **敞开后背与底部**：后背敞开以减轻重量、避免 Y 轴舵机 5~85° 俯仰干涉，并保留背面双 Grove 与底座 USB-C。
- **单向零干涉装配（以 `EXO-01 v4` 为范例，已通过官方 STL BVH 0 碰撞与插入路径扫掠校验）**：
  1. **头盔（垂直 `-Z` 套入）**：侧檐严控 `Z≥+21.6 mm` 避让肩甲顶面，后侧内缩平耳（`|X|=27.45..29.85`）开 `Φ5.35 mm` 过孔对齐机身第 3 孔，后冠延展至 `Y=+28.6 mm` 贴合机身顶部。
  2. **左右侧甲（水平 `±X` 插入）**：一体化肩甲穹顶（`Y=-0.6..+22.8 mm`）完整包裹全部 3 枚 LEGO 弹性涨紧销（`Φ4.78 mm` 轴 + `Φ5.08 mm` 涨紧节 + `1.15 mm` 开口槽，深入 `5.6 mm`），内侧后袋退让 `0.60 mm` 隐藏头盔锁耳，第 3 销无干涉穿锁三件。
  3. **前下巴面罩框（沿屏框垂直 `+Z` 推入头盔自锁，100% 免胶）**：正面全平贴床免支撑打印，沿屏幕外框向上延伸双 15 mm 弹性悬臂卡钩（沿 XY 水平走线、最大弯曲应变仅 0.85%）咔哒扣入头盔前眉卡槽与侧向锁窗；底部双托沿（`|X|=15.5..28.8`）托住 CoreS3 底面同时完全避让脖颈俯仰，左右下角夹耳（`Z=-29.2..-21.0`）严控在红色 4-pin 接口（`-18.6 mm`）下方，完全不遮挡屏幕、摄像头与左侧三联接口。
  4. **左右脚甲（底座垂直 `-Z` 压入）**：鞋底顶面比底座底面低 `0.15 mm` 消除顶起；底面垂直生长 4 枚标准 LEGO Technic 倒扣自锁销（`Φ4.78 mm` 紧配轴 + `Z=7.20..7.65 mm` 处 `Φ5.24 mm` 顶部沉孔卡环 + `1.15×5.4 mm` 开口槽），压入后扣紧官方底座顶部沉孔不松脱。
- **重量预算**：头部套壳预估重量建议 `≤ 45 g`（硬警告线 `60 g`）。

## 水密网格、分盘摆盘与支撑规范

- **实体水密**：在 Blender 中导出可打印分体前，对所有重叠子部件执行 `MANIFOLD` 布尔并集与退化边清理，确保每件在切片软件中为 **0 非流形边、0 反向面片、0 浮空小块（`islands = 1`）**。
- **单色一盘 `.3mf`**：全套 6 件排布在同一张 `180×180 mm` 热床（兼容 A1 mini 及以上所有拓竹机型，件间净距 `≥ 12 mm`），内嵌 `0.20 mm` 层高、3 层壁厚、`15% Gyroid` 填充及逐件支撑/Brim 覆盖（头盔树状仅热床、左右侧甲有机树状支撑、前下巴与双脚甲免支撑）。
- **多色两盘 `.3mf`（AMS）**：头部 4 件（第 1 盘）与低矮免支撑双脚 2 件（第 2 盘）分离以大幅降低换料废料，采用标准 3MF 1.2 `<components>` 将分色子件绑定在所属零件内，避免排盘打散。

## Agent 工作流与 CLI

```bash
# 1. Blender 实体建模生成 EXO-01（18 件多色 + 6 件水密单色 + 预览渲染）
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build_exo01_blender.py

# 2. 打包单色一盘（含逐件支撑/打印配置）与多色双盘 .3mf + .stl，并同步到 public/downloads/shells/
node scripts/pack-blender-3mf.mjs

# 3. 生成参数化套壳预设 .stl + .3mf + 结构校验报告
node scripts/build-shell.mjs --preset cat-slipon --out-dir outputs/shells

# 4. 自动检验任意 .stl / .3mf 的网格完整性、毫米尺寸、K151 包络与预估重量
node scripts/validate-shell.mjs public/downloads/shells/stackchan-k151-exo01-monochrome.3mf
```

## 验收边界

工作台 3D 预览、`validate-shell.mjs` 与 Blender 流形诊断负责几何完整性、水密校验、毫米尺寸、K151 包络、屏幕侧边接口避让检测与摆盘可视化；实际打印耗材收缩率、乐高插销插拔松紧、顶部电容触控灵敏度与真机舵机行程须以实体打印后在真机试装为准。

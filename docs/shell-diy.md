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
| 头部整体 | `54.0 × 54.0 × 61.5` | 前段 CoreS3 外露深 15.5 mm + 后段 MainBody 主壁深 44.0 mm + 顶部后沿凸唇 2.0 mm（MainBody 另含 0.7 mm 前内嵌止口，STL 总深 46.7 mm） |
| 顶部 3 区触控板 | 宽 `32.0`（居中，两侧各 11 mm） | 建议完全开窗，或顶壁 ≤ 1.4 mm |
| 机身两侧 LEGO 兼容孔 | 3 孔 / 侧（共 6 孔），外沉孔 `Φ6.10×1.0` + 内孔 `Φ4.85×6.0`（总深 `7.0` 通孔） | 对照 `Model_Size.pdf` 矢量图与 `StackChan-MainBody.stl`：距顶边 `10.00 mm`，距 MainBody 垂直后壁 `16.90 / 24.90 / 32.90 mm`（距 `61.5 mm` 后包络面 `18.90 / 26.90 / 34.90 mm`，孔距 `8.00 mm`）；注意 `MainBody.stl` 的 `Y_max` 为后沿凸唇、`Y_min` 为前侧止口，切勿前后翻转 |
| 底座四角 LEGO 通孔 | 4 孔竖向贯通，上下沉孔 `Φ6.20×1.0` + 内孔 `Φ4.85×6.0`（总深 `8.0`） | 实测 `StackChan-Base.stl` 与 `StackChan-BaseCover.stl`：相对底座中心 `(±16.00, ±24.00) mm`（`32 × 48 mm`），中立位底座中心偏前 `1.35 mm` |

## 关键避让与单向免胶装配原则

- **屏幕左侧（正对屏幕时，CoreS3 前段 15.5 mm）**：大通道全退让，完整避开电源键、USB-C 接口（含插头胶壳空间）与侧边 4-PIN 红色扩展口。
- **屏幕右侧（正对屏幕时，CoreS3 前段 15.5 mm）**：同步退让 M5 扬声器声孔。
- **正面与顶面**：完整留出 2.0 寸 IPS 屏、下方 GC0308 摄像头/传感器以及顶部 32 mm 三区触控板。
- **敞开后背与底部**：后背敞开以减轻重量、避免 Y 轴舵机 5~85° 俯仰干涉，并保留背面双 Grove 与底座 USB-C。
- **单向零干涉装配与社区防断插销方案（以 `EXO-01 v5` 为范例，已通过官方 STL 0.002 mm 孔位同心度、BVH 0 碰撞与插入扫掠校验）**：
  1. **头盔（垂直 `-Z` 套入）**：顶内壁 `+27.18 mm` 贴合机身顶面防下沉，侧檐严控 `Z≥+21.6 mm` 避让肩甲顶面，后冠齐平 `MainBody` 后壁（`Y=+28.55 mm`）消除前移偏移，帽檐内侧做 `~45°` 自支撑斜坡倒角消除悬空拉丝，后侧内缩平耳居中于第 3 孔（`Y=+11.85 mm`）开 `Φ5.55 mm` 过孔。
  2. **左右侧甲（水平 `±X` 丝滑插入 · 后沿贴床正面朝上打印）**：肩甲穹顶（`Y=-8.0..+16.25 mm`）居中覆盖全部 3 枚真机 LEGO 孔并完整露出前侧 `"StackChan"` 贴纸；打印时以 `+Y=16.25 mm` 后沿齐平面贴床（`rotX = -90°`），使正面/外侧/顶面展示面全部朝上光洁成形，树状支撑仅落热床托住背面小臂；采用社区成熟 **双扁平弦切面 + 钥匙孔减应力槽水平弹性销**（`3.60 mm` 扁平高内缩 `0.625 mm` 彻底避开底面支撑疤痕，`Φ4.68 mm` 低摩擦轴 + 20° 缓坡 `Φ4.92 mm` 涨紧节 + `1.30×5.8 mm` 槽配 `Φ1.68 mm` 钥匙孔圆根 + `R0.85` 根部圆角，4 层实心 XY 周壁、最大 PLA 应变仅 `0.49%`）。
  3. **前下巴面罩框（沿屏框垂直 `+Z` 紧配自锁，消除松垮）**：正面全平贴床免支撑打印；加厚 `2.40 mm` 镜框立柱，顶部采用 `8.2 mm` 深近零旷量眉榫（`0.18 mm` 前后导向间隙）+ 双 `13.5 mm` 预紧卡钩锁入头盔，底部采用 `15.3 mm` 深 L 型下角抱夹（`0.14 mm` 紧配包覆 CoreS3 底角且严控 `Z≤-20.8 mm` 避让红色 4-pin 口），彻底消除上下旷量与下巴前后摆动。
  4. **左右脚甲（底座垂直 `-Z` 紧配咔哒锁死）**：遵循社区「竖向打印销不开槽防层间脆断」铁律，以 **`0.14 mm/边` 紧配底座槽** + **4 枚 `Φ4.83 mm` 实心八棱微筋销**（对边 `4.46 mm` + `R0.85` 沉孔圆角 + 25° 导向锥，层间弯曲应力为 0、8 棱线微触消隙）配合鞋帮厚壁内藏顶开盲槽构成的 **`18 mm` 连续 XY 水平板簧侧扣**（`45°` 卡脊探入 `|X|=23.22 mm`，单边过盈 `0.76 mm` 脆响锁住底座 `8.0 mm` 台阶且不破外表面），彻底消除脚甲松动。
- **重量预算**：头部套壳预估重量建议 `≤ 45 g`（硬警告线 `60 g`）。

## 水密网格、分盘摆盘与支撑规范

- **实体水密**：在 Blender 中导出可打印分体前，对所有重叠子部件执行 `MANIFOLD` 布尔并集与退化边清理，确保每件在切片软件中为 **0 非流形边、0 反向面片、0 浮空小块（`islands = 1`）**。
- **单色一盘 `.3mf`**：全套 6 件排布在同一张 `180×180 mm` 占地内并居中于 P1S `256×256 mm` 热床（兼容 A1 mini 及以上所有拓竹机型，件间净距 `≥ 12 mm`），通过 `BambuStudio:3mfVersion = 1` + 完整 P1S `project_settings.config` + `slice_info.config` 激活 `0.20 mm` 层高、3 层壁厚、`15% Gyroid` 填充及逐件仅热床有机树状支撑（头盔与左右侧甲开启树状支撑 + 5mm Brim，前下巴与双脚甲免支撑，Bambu Studio 切片 `warning_message == ""`）。
- **多色两盘 `.3mf`（AMS）**：头部 4 件（第 1 盘）与低矮免支撑双脚 2 件（第 2 盘）分离以大幅降低换料废料，采用标准 3MF 1.2 `<components>` 将分色子件绑定在所属零件内，避免排盘打散。

## Agent 工作流与 CLI

```bash
# 1. Blender 实体建模生成 EXO-01（18 件多色 + 6 件水密单色 + Cycles CPU 沙箱安全预览渲染）
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/blender/build_exo01_blender.py

# 2. 打包单色一盘与多色双盘标准 3MF 1.2 + .stl，并同步到 public/downloads/shells/
#    （默认不调用 BambuStudio --export-3mf，避免沙箱触发 glfwInit -> SIGABRT；桌面非沙箱环境可加 --use-bambu-cli）
node scripts/pack-blender-3mf.mjs

# 3. 生成参数化套壳预设 .stl + .3mf + 结构校验报告
node scripts/build-shell.mjs --preset cat-slipon --out-dir outputs/shells

# 4. 自动检验任意 .stl / .3mf 的网格完整性、毫米尺寸、K151 包络与预估重量
node scripts/validate-shell.mjs public/downloads/shells/stackchan-k151-exo01-monochrome.3mf

# 5. 可选：无头切片预检（仅 --info / --slice 0，禁止在沙箱内加 --export-3mf / --export-png）
/Applications/BambuStudio.app/Contents/MacOS/BambuStudio --slice 0 --outputdir /tmp/bambu-slice-check public/downloads/shells/stackchan-k151-exo01-monochrome.3mf
```

> **macOS 沙箱 / 无头运行防崩溃说明**：
> - **Blender**：沙箱屏蔽 Metal/OpenGL GPU 上下文，`BLENDER_EEVEE` 渲染会因 `no default Metal device` 触发 `SIGSEGV (139)`；脚本默认使用 `CYCLES` + `CPU`（低采样），并支持 `STACKCHAN_SKIP_RENDER=1` 跳过渲染或桌面环境设置 `STACKCHAN_BLENDER_ENGINE=BLENDER_EEVEE`。
> - **Bambu Studio CLI**：`--export-3mf` 与 `--export-png` 会调用 `glfwInit()` → `NSApplication` → `HIServices::_RegisterApplication`，在沙箱中因无法访问 WindowServer/LaunchServices 直接 `SIGABRT` 崩溃；请使用纯脚本导出标准 3MF 1.2，仅用 `--info` 或 `--slice 0 --outputdir <dir>` 做无头预检。

## 验收边界

工作台 3D 预览、`validate-shell.mjs` 与 Blender 流形诊断负责几何完整性、水密校验、毫米尺寸、K151 包络、屏幕侧边接口避让检测与摆盘可视化；实际打印耗材收缩率、乐高插销插拔松紧、顶部电容触控灵敏度与真机舵机行程须以实体打印后在真机试装为准。

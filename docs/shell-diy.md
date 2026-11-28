# 外观外壳 DIY 方案

参考 M5Stack 官方 [StackChan (K151) 文档](https://docs.m5stack.com/zh_CN/StackChan)、[Model_Size.pdf](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf) 与 [M5_Hardware K151 Structures](https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures) 官方 STL，本工坊提供「套壳外观」与「兼容替换外壳」两种 DIY 路线，聚焦于创作符合 3D 打印要求的标准模型文件（`.3mf` / `.stl`）并在工作台实时预览；实际排盘、支撑与切片交由拓竹 Bambu Studio 完成。

## 官方实测尺寸基准（M5Stack K151）

| 部件 | 尺寸（mm） | 说明 |
| --- | --- | --- |
| 整机外形 | `54.0 × 70.5 × 61.5` | 含 CoreS3 前面板与底座，总重 187.2 g |
| 头部整体 | `54.0 × 54.0 × 61.5` | 套壳模式基准，四周圆角约 R4 |
| `StackChan-MainBody.stl` | `54.0 × 46.7 × 54.0` | 替换外壳基准后壳 |
| `StackChan-Base.stl` | `48.0 × 56.0 × 11.1` | 底座外壳，底脚厚 8.0 mm |
| 顶部 3 区触控板 | 宽 `32.0`（居中，两侧各 11 mm） | 建议完全开窗，或顶壁 ≤ 1.4 mm |
| 两侧 LEGO 兼容孔 | 3 孔 / 侧，Φ4.8 mm | 距顶边 10.0 mm，距后边 16.9 mm，孔距 8.0 mm |

## 两种外壳模式

1. **套壳外观（`slip-on`）**：免拆机直接套在 K151 原装外壳外部。推荐单边公差 `0.40 mm`、壁厚 `2.0 mm`，通过前框挡沿与内侧 LEGO 定位销（Φ4.65 mm）固定。
2. **兼容替换外壳（`replacement`）**：替换 `StackChan-MainBody.stl`，保留 CoreS3 嵌槽、内部舵机支架腔体与底面 Y 轴 5~85° 摆动开口。

## 必须避让的功能区

- 正面 2.0 寸 IPS 屏与下方 GC0308 摄像头、双麦克风及环境光传感器
- 顶部 32 mm 三区电容触控板
- 右侧电源键、USB-C 与 microSD 卡槽；左侧扬声器声孔
- 背面双 Grove 接口与底座 USB-C
- 底部颈部与 Y 轴 5~85° 舵机摆动包络（严禁与底座干涉）
- 舵机轻量建议：外壳预估重量 ≤ 45 g（超过 60 g 触发警告）

## Agent 工作流与 CLI

```bash
# 生成单个或全部预设的 .stl + .3mf + 结构校验报告
node scripts/build-shell.mjs --preset cat-slipon --out-dir outputs/shells
node scripts/build-shell.mjs --all-presets --out-dir outputs/shells

# 将 OpenSCAD / CadQuery / Blender 产出的自定义 STL 封装为标准 .3mf（毫米单位、归零贴底）
node scripts/build-shell.mjs --input my-shell.stl --mode slip-on --out-dir outputs/shells

# 自动检验任意 .stl / .3mf 的网格完整性、毫米尺寸、K151 包络与预估重量
node scripts/validate-shell.mjs outputs/shells/stackchan-k151-cat-slipon.3mf --mode slip-on
```

导出的 `.3mf` / `.stl` 可直接拖入拓竹 Bambu Studio 进行排盘、支撑设置与切片打印。

## 验收边界

工作台 3D 预览与 `validate-shell.mjs` 负责几何完整性、毫米尺寸、K151 包络、重量估算和视觉避让检查；实际打印参数、公差松紧、顶部电容触控灵敏度与真机舵机行程须以实体打印后试装为准。

# 外观套壳 DIY 方案（原生壳叠加）

参考 M5Stack 官方 [StackChan (K151) 文档](https://docs.m5stack.com/zh_CN/StackChan)、[Model_Size.pdf](https://m5stack-doc.oss-cn-shenzhen.aliyuncs.com/1205/Model_Size.pdf) 与 [M5_Hardware K151 Structures](https://github.com/m5stack/M5_Hardware/tree/master/Products/K151_StackChan/Structures) 官方 STL，当前聚焦于**免拆机在 K151 原生外壳上叠加外观套壳**，产出标准毫米 `.3mf` / `.stl` 并在工作台 3D 实时预览；实际排盘、支撑与切片交由拓竹 Bambu Studio 完成。

## 官方实测尺寸基准（M5Stack K151）

| 部件 | 尺寸（mm） | 说明 |
| --- | --- | --- |
| 整机外形 | `54.0 × 70.5 × 61.5` | 含 CoreS3 前面板与底座，总重 187.2 g |
| 头部整体 | `54.0 × 54.0 × 61.5` | 前段 CoreS3 深 14.8 mm + 后段 MainBody 深 46.7 mm，圆角约 R4 |
| 顶部 3 区触控板 | 宽 `32.0`（居中，两侧各 11 mm） | 建议完全开窗，或顶壁 ≤ 1.4 mm |
| 两侧 LEGO 兼容孔 | 3 孔 / 侧，Φ4.8 mm | 距顶边 10.0 mm，距后边 16.9 mm，孔距 8.0 mm |

## 关键避让结构（前段退让 + 后段定位）

- **屏幕左侧（正对屏幕时，CoreS3 前段 15 mm）**：大通道全退让，完整避开电源键、USB-C 接口（含插头胶壳空间）与侧边 PIN / 扩展口。
- **屏幕右侧（正对屏幕时，CoreS3 前段 15 mm）**：同步退让 M5 扬声器声孔。
- **正面与顶面**：完整留出 2.0 寸 IPS 屏、下方 GC0308 摄像头/传感器以及顶部 32 mm 三区触控板。
- **背面与底部**：背面下沿避让双 Grove 与底座 USB-C；底部中心敞开避让 Y 轴 5~85° 舵机摆动包络。
- **固定与重量**：后段通过单边 `0.40 mm` 配合间隙 + 两侧 LEGO 孔定位销（Φ4.65 mm）+ 前上/下挡沿固定；套壳预估重量建议 ≤ 45 g。

## Agent 工作流与 CLI

```bash
# 生成单个或全部套壳预设的 .stl + .3mf + 结构校验报告
node scripts/build-shell.mjs --preset cat-slipon --out-dir outputs/shells
node scripts/build-shell.mjs --all-presets --out-dir outputs/shells

# 将 Blender / OpenSCAD / CadQuery 产出的自定义 STL 封装为标准 .3mf（毫米单位、归零贴底）
node scripts/build-shell.mjs --input my-shell.stl --out-dir outputs/shells

# 自动检验任意 .stl / .3mf 的网格完整性、毫米尺寸、K151 包络与预估重量
node scripts/validate-shell.mjs outputs/shells/stackchan-k151-cat-slipon.3mf
```

## 验收边界

工作台 3D 预览与 `validate-shell.mjs` 负责几何完整性、毫米尺寸、K151 包络、屏幕侧边接口避让检测与重量估算；实际打印参数、公差松紧、顶部电容触控灵敏度与真机舵机行程须以实体打印后试装为准。

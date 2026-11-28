# 略懂鸮 Bot · Stack-chan MOD

略懂鸮的圆角方窗移植到 Stack-chan 的 320 × 240 屏幕。窗框固定，左眼低、右眼高，待机瞟向右上。跟随时瞳仁先动，五官稍后偏转。造型和配色沿用[略懂鸮 Bot 版正式设定集](../../docs/character-design.md)。

## 导入

在 [Stack-chan 形象工坊](http://127.0.0.1:4176/)选择「上传 MOD」，选中 `略懂鸮.xsa` 后点「运行 MOD」。也可导入[官方模拟器](https://stack-chan.github.io/stack-chan/web/simulator/)。

| 操作 | 效果 |
| --- | --- |
| 移动鼠标或拖动设备画面 | 工坊支持悬停跟随，官方模拟器可按住屏幕拖动。释放后回到当前神态的默认视线 |
| 点一下方窗 | 清醒时眨左眼，睡着时睁眼回到待机 |
| 点设备屏幕左侧留白 | 日间与夜间切换，保留当前状态 |
| A · 摸摸头 | 忍不住笑，约 3.5 秒后回到待机 |
| B · 轻晃一下 | 「嗯？真的？」的半眯眼，约 3 秒后回到待机 |
| C · 打个盹 | 闭眼打盹。清醒时 15 秒无操作也会打盹 |

A/B/C 是模拟器的操作映射。支持顶部触摸和 IMU 的 Host 可分别用顶部触摸 `press` 和晃动 `shake` 触发 A、B 的状态。MOD 在支持相应接口的 Host 中提供抽屉操作入口。头部跟随在屏幕内绘制。

## 构建和修改

使用 Node.js 24 和 curl。首次准备需要获取固定版本的官方编译器，构建脚本校验工具的 SHA-256。

```sh
node build.mjs ./略懂鸮.xsa
```

- `owl-art.js` 保存表情、配色和瞳仁裁切逻辑。
- `owl-face.js` 绘制 Piu 矢量图层，处理触摸和日夜切换。
- `mod.js` 绑定设备输入、工坊交互声明与运行生命周期。
- 源码 ZIP 随附构建所需的工坊状态机、视线控制、官方工具下载脚本及上游许可证。运行包使用固件矢量图层绘制全部画面。

归档为 XS 17.9.2，依赖 Host 的 `timer`、`time`、`piu/MC`、`piu/shape` 和 `commodetto/outline`。真机尚未刷写或验收。设备安装前可按[官方 XS 兼容说明](https://github.com/stack-chan/stack-chan/blob/v2.1.0/web/editor/README.md#xs-version-compatibility)核对固件版本。

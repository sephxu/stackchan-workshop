# Grok Bot 黑色圆团 Stack-chan 演示

日期：2026-11-23，视线跟随修订版。根据用户提供的 GIF 逐帧调整为纯黑正圆、双白眼、无嘴的原生矢量角色；背景资料为 [xAI 设计说明](https://x.ai/news/designing-grok-bot) 与 [Peng Zheng 的角色展示](https://memorabl.es/work/grok-bot-characters)。这是形象适配示例，没有接入 Grok 服务。

## 交互

- 待机：正圆保持稳定，双眼随鼠标平滑转动，定时眨眼；右转时双眼倾斜、远侧眼睛压窄。关闭跟随或移出窗口后回正。
- 跟随仅记录为清醒时的活动，不触发开心/被打扰，也不会唤醒睡眠。页面的三维和屏幕原画视图均可使用。
- 摸头或模拟器 A：弯眼开心、小幅点头，3.5 秒后回到待机。
- 点击脸部、晃动或模拟器 B：向内压低的半眯眼和轻微摇头，视线位移减至正常的 16%，3 秒后恢复。
- 无操作 15 秒或模拟器 C：闭眼犯困；点击脸部唤醒。

顶部触摸和 IMU 有实机事件绑定。此前版本在官方Host上有实物反馈；当前活动扩展Host下的双MOD轮换仍待彩排，不自动继承略懂鸮的实测结论。页面按钮预演对应事件，不表示模拟了传感器的物理过程。

## 文件

- `grok.xsa`：编译后的 MOD，XS 17.9.2。需要兼容的 Stack-chan 社区 Host，不是完整固件。
- `mod.js`、`grok-face.js`、`grok-geometry.js`、`gaze-controller.js`、`workshop-state.js`、`mod-metadata.js`、`manifest.json`：源码与构建配置。
- `preview.mjs`、`host/`：本地六宫格预览。不参与刷写。
- `build-info.json`：版本与适用范围。
- `provenance.json`、`UPSTREAM-LICENSE`：已测试的 Host 运行时来源及上游许可证。

渲染依赖标准 Host 中的 Piu 和 Outline 模块，不额外增加原生引擎。它不是 Shape face JSON，也不是 Blockly 工程；修改完整轮廓需修改矢量几何代码后重新构建。

解压完整源码后运行 `node build.mjs /path/to/grok.xsa`，需要Node、curl和网络；`upstream.mjs`下载并校验固定版本官方编译器。不要只拷贝mod.js。活动设备使用主办方准备的Host，运行包预算256KiB，XS17.9.2；不修改启动、分区、eFuse或舵机EEPROM，不扩大动作。需要板载人脸跟随时复用略懂鸮的控制模板并独立验收，本包本身不包含该能力。

## 本地预览

每次改完形象或表情，在本目录执行：

```bash
npm install
node build.mjs && node preview.mjs
```

`npm install` 只安装 `playwright-core`，不携带浏览器。脚本按下面的顺序找浏览器：`CHROME_PATH` / `EDGE_PATH`，然后是本机常见的 Chrome、Chromium、Edge 路径，再然后是 Playwright 的系统通道。只有这些都找不到时才下载 Playwright Chromium，并在日志里写明用了哪一个可执行文件、以及这次有没有下载。启动是无界面的，使用临时配置，不会附着到已经打开的窗口或日常登录。

预览把刚构建的 `.xsa` 装进模板钉死的官方 WASM Host（`mc.js`、`mc.wasm`、`bridge.mjs`，SHA-256 与 `upstream.mjs` 相同），截取待机、开心、被打扰、犯困、向左看、向右看，写出 `preview.png`。硬检查失败时退出码为 1：包体不超过 256 KiB，XS 必须是 17.9.2，运行日志里有 `[stackchan-mod]`，六帧彼此能分开，待机不是空白也不是 Host 顶栏，最大幅度左右看时眼睛不落在脸部剪影外、也不挤在很薄的凸起里。

剪影检查按边缘颜色分出背景和脸，补上与背景同色的眼睛空洞，再量每个脸内像素到轮廓外的距离。眼睛是脸色之外、形状紧凑的色块。它能抓住明显飞出或贴在细耳朵上的情况。眼睛与脸同色、眼睛接近背景色，或描边很浅时可能漏检，所以**请同时看 `preview.png`**。数值在 `preview-report.json`。这不能代替实机验收。

只有 Safari 的 Mac 不能跑这条无界面流程。请安装 Chrome 或 Edge，或允许脚本下载 Chromium。仍然没有浏览器时，脚本会留下本地预览页、打印地址，并以非零状态退出；那个地址只供人眼打开，不会自动做硬检查。

也可以指定文件：`node preview.mjs ./role.xsa --out preview.png`。不想下载浏览器时加 `--no-download`。

`mod-metadata.js` 输出本活动网站的 `[stackchan-mod]` 声明，标明 A/B/C 对应动作、`workshop-v1` 四状态和 `touch-v1` 触摸方向跟随；上传这份包时网页据此显示控件。这是活动网站约定，不是上游 Host 的强制格式，不会给未实现眼睛控制的 MOD 自动添加跟随。

网页鼠标位置通过模拟器触摸输入送入 MOD，眼睛的球面投影和平滑动画在 MOD 内运行。单独安装 `.xsa` 不会自动取得电脑鼠标位置，也不包含摄像头人脸检测；实机触摸拖动可作为方向输入，自动跟人还需另行实现目标识别与坐标输入并实机验证。

运动指令最大水平约 8.6°、俯仰约 3.5°，仅为相对姿态设计值。未验证实物校准、机械限位、USB、供电或刷写。安装前需要完成目标设备预演，不能把 `.xsa` 当作整片 Flash 固件烧录。

本轮增加输入/抽屉/计时器清理，以及活动Host提供时才启用的可选IMU参数配置；关闭时恢复。当前运行包仍需实机复验，不能把此前版本反馈写成该包已通过。

# Stack-chan 形象工坊

[DIY 说明](docs/diy.md) · [外观外壳 DIY](docs/shell-diy.md) · [模板下载](https://github.com/sephxu/stackchan-workshop/releases/tag/templates-2026.12.01)

为 Stack-chan 设计形象、表情、本地交互与 3D 打印外观外壳。浏览器实际运行官方 WebAssembly Host 和编译后的 MOD，支持预览、上传、下载和生成可直接交给开发 Agent 的 DIY 任务；同时提供基于 M5Stack K151 官方尺寸的外观外壳工坊（套壳外观与兼容替换外壳），支持工作台 3D 联动预览、结构校验与拓竹 `.3mf` / `.stl` 导出。

默认模板为 **Grok Bot** 与 **略懂鸮**；工作台另提供 **虚空旅人** 示例，上传弹窗提供蓝莓示例。Grok Bot 提供高清设计、320×240 设备画面及三维预览；略懂鸮与虚空旅人使用原生设备画面，配套扩展 Host 可进行板载人脸位置跟随。鼠标跟随、板载检测与实体头部动作分开验收。

## 开始

要求 Node.js 24+、npm。浏览器推荐桌面 Chrome / Edge；实体安装需要浏览器支持 WebSerial。

```bash
git clone https://github.com/sephxu/stackchan-workshop.git
cd stackchan-workshop
npm ci --ignore-scripts
npm test
npm run build
npm run preview
```

打开 http://127.0.0.1:4176/ 。开发模式为 `npm run dev`。默认构建保留已验收模板，不访问 USB、不刷写或驱动设备。已固定官方运行时与必要工具，克隆后不依赖维护者其他本地项目；第一次 npm 安装需要联网。

## DIY 模板下载

| 模板 | 可编辑源码 | 原始 MOD |
| --- | --- | --- |
| Grok Bot | [grok-template.zip](https://github.com/sephxu/stackchan-workshop/releases/download/templates-2026.12.01/grok-template.zip) | [grok.xsa](https://github.com/sephxu/stackchan-workshop/releases/download/templates-2026.12.01/grok.xsa) |
| 略懂鸮 | [owl-template.zip](https://github.com/sephxu/stackchan-workshop/releases/download/templates-2026.12.01/owl-template.zip) | [owl.xsa](https://github.com/sephxu/stackchan-workshop/releases/download/templates-2026.12.01/owl.xsa) |

版本为 `templates-2026.12.01`，校验值见 [SHA256SUMS](resources/templates/2026-12-01/SHA256SUMS)；Git 中也保留[同一版本文件](resources/templates/2026-12-01/)。上一版 `templates-2026.11.25` 仍保留在仓库里。源码包包含 README、manifest、角色实现、状态机及构建入口；Grok 源码包另含本地预览脚本。独立于本网站。`.xsa` 只用于运行和验收，不能代替源码。Grok 解压后可运行 `npm install`，然后 `node build.mjs && node preview.mjs`，查看 `preview.png` 和检查结果。

DIY 提示词包含完整下载 URL、固定版本、SHA-256 和原始文件备用地址。Agent 应先下载、校验、解压并阅读源码；网络不可达时再请用户提供包。详见 [DIY 开发](docs/diy.md)。

## 目录与维护

| 路径 | 内容 |
| --- | --- |
| `src/` | 工作台、上传、安装、DIY 提示词 |
| `mods/` | 所有角色 MOD 与共享交互（`shared/`、`grok/`、`luedongxiao/`、`luedongxiao-tracking/`、`kunkun/`、`blueberry/`） |
| `scripts/` | 网站准备、资源哈希校验与上游编译器复用（`upstream.mjs`） |
| `firmware/face-tracking/` | 可选原生 Host 扩展与补丁 |
| `resources/templates/` | 固定版本模板、校验值 |
| `resources/activity/` | 脱敏的活动 Host 标识与验证元数据 |
| `public/` | 已验证的运行时、工具、当前下载文件 |
| `vendor/stack-chan/` | 保留上游许可的模拟器和编译器模块 |

`npm run build:grok` 重建 Grok，`npm run build:owl` 在 `.local/owl-rebuild/` 生成略懂鸮候选，不能直接覆盖旧模板版本。修改角色后必须运行真实 WASM，并另行标明实机未验收项；发布新模板时新增版本目录、下载链接和哈希。默认网站构建会检查已发布模板与当前下载资源一致。

浏览器检查需要本机 Chrome：静态服务使用 `npm run preview -- --port 4177`，另开终端执行 `npm run test:workshop`、`npm run test:studio` 或 `npm run test:shell`。

## 设备与限制

活动配置为 M5StackChan CoreS3 / SDK 10.1.0 / Host API 2 / XS 17.9.2，MOD 预算 256 KiB。网页安装读取实际分区和活动 Host 标识，只更新 MOD 并读回校验；需用户主动连接、确认设备屏幕后再做动作测试。

普通 MOD 不能新增 C/C++ 模块。板载跟随需要本项目扩展 Host；仓库公开的是扩展源码与补丁，没有个人设备整片 Flash、NVS 或私有日志。影像仅在设备内存中处理，不做身份识别、不保存或上传。设备已测与未测项见[验证边界](docs/device-validation.md)。

## 来源与许可

基于 [Stack-chan v2.1.0](https://github.com/stack-chan/stack-chan/tree/v2.1.0)，保留 [Apache-2.0](LICENSE) 和[第三方声明](THIRD_PARTY.md)。本项目不是 Stack-chan 或 Grok 的官方产品，不接入 Grok 服务；代码许可不授予第三方名称、商标或角色素材权利。

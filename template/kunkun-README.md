# 困困鱼 MOD 源码工程

此包包含 `.xsa` 运行包、`mod.js`、`workshop-state.js`、`kunkun-face.js`、`kunkun-geometry.js`、`gaze-controller.js`、`mod-metadata.js` 与 `manifest.json`。新版采用原生 Piu/Outline 绘制薄荷绿鱼身、尾鳍、鱼鳍、肚皮和表情，需要兼容的 Stack-chan 社区 Host，不是整片 Flash 固件。

四状态：待机、开心、被打扰、犯困。摸头开心 3.5 秒，晃动或清醒时点脸被打扰 3 秒，闲置 15 秒犯困，点脸唤醒。传感器需在目标 Host 可用；浏览器按钮不等同于实体传感器。

模拟器 A=摸头、B=轻晃、C=犯困。`mod-metadata.js` 在启动时输出本活动网站的 `[stackchan-mod]` 声明，让同一份包上传后仍显示这些动作并启用跟随。它不是上游 Host 的强制协议；去掉声明后 MOD 仍可运行，但网页不猜按键功能或跟随能力。

## 继续制作

在原活动项目修改 `template/kunkun-geometry.js` 的轮廓与表情、`template/mod.js` 的输入与动作、`template/state-machine.js` 的计时，运行 `npm run build:template` 后再构建和启动网站。包内模块可交给支持源码工程的兼容工具编译。网页高清预览使用同一几何；真实设备画面仍为 320×240。

鼠标跟随通过模拟器触摸事件输入，实机触摸拖动可提供方向；不包含摄像头跟人。为兼容本次部署版 Host，新版鱼形不额外增加抽屉按钮，使用屏幕点击、A/B/C 与可用的顶部触摸和 IMU。旧积木工程另行保留为简化脸教学版本，不能生成新版鱼形。

- 官方项目与示例：https://github.com/stack-chan/stack-chan/tree/v2.1.0
- 编译和安装说明：https://github.com/stack-chan/stack-chan/blob/v2.1.0/web/editor/README.md
- MOD API：https://github.com/stack-chan/stack-chan/blob/v2.1.0/firmware/docs/api.md

`build-info.json` 记录包大小和 XS 版本；`provenance.json` 记录本次运行时来源。先在真实 WASM 模拟器运行，之后确认设备主控、基础固件、机械限位、供电和恢复流程，再安装到实物。本项目未连接或刷写真实机器人。

上游许可证见 `UPSTREAM-LICENSE`。

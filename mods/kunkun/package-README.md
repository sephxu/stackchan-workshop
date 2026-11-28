# 困困鱼角色作品包

制作日期：2026-11-13。已通过浏览器模拟器验证，未在实物刷写。

## 代码版

- `kunkun.xsa`：本页演示运行包，需兼容 XS 17.9.2 的 Stack-chan Host，不能当作整片固件刷入。
- `mod.js`、`workshop-state.js`、`manifest.json`：完整可编辑源码与构建入口。
- `build-info.json`：构建版本、动作上限和实机验证状态。

代码版具备待机、开心、被打扰、犯困。摸头开心；清醒时点脸被打扰；15 秒无操作自动犯困；点击脸部唤醒。

## 积木入门版

- `kunkun.stackchan-blocks.json`：在官方编辑器的“导入项目”入口导入，构建后选择“在模拟器中运行”；启动画面约等 8 秒。
- `kunkun-blocks.js` 与 `kunkun-blocks.xsa`：积木生成源码与独立运行包。
- `kunkun.stackchan-face.json`：脸部资产，可在形象编辑器中修改。

积木版动作简化，用模拟器 A/B/C 预演开心、被打扰、犯困，用屏幕抽屉按钮回到待机；空闲计时按 1 秒粒度，真实设备可用头顶触摸与 IMU 绑定。它不包含代码版的直接点脸和连续平滑动作，不与代码版双向同步。

[官方积木编辑器](https://stack-chan.github.io/stack-chan/web/editor/)、[形象编辑器](https://stack-chan.github.io/stack-chan/web/face-editor/)。

## 版本与范围

源码基于 stack-chan/stack-chan v2.1.0；已测试的部署站点运行时二进制哈希见 `provenance.json`。上游许可证见 `UPSTREAM-LICENSE`。

包内不含基础固件、账号或真实设备配置。真机安装前必须验证目标 Host、分区、轴向、限位、供电和恢复路径；摸头与晃动按钮在浏览器里只是预演事件。

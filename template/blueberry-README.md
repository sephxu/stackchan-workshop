# 蓝莓 MOD

本活动上传测试案例，使用兼容的社区 Host。上传 `blueberry.xsa` 后，A 摸头：变紫、弯眼开心；B 轻晃：被打扰；C 打个盹：犯困。开心 3.5 秒、被打扰 3 秒后回待机；闲置 15 秒犯困，点脸唤醒。设备实际画面支持鼠标方向平滑跟随；关闭跟随或移出窗口后回正。

包内包含完整 `mod.js`、渲染、几何、状态机、跟随控制器、`mod-metadata.js` 与 `manifest.json`。修改后使用官方 Moddable 编译链重建 `.xsa`；本项目命令为 `node scripts/build-blueberry.mjs`。默认待机蓝色，开心紫色。它替代此前只有 A 变色的 `probe.xsa` 作为完整交互案例；旧文件不会自动升级。

启动日志中的 `[stackchan-mod]` 是本活动网站的能力声明，见 `mod-metadata.js`，不是上游 Host 的强制格式。声明只让网页显示对应控件，MOD 仍需实现输入与眼睛动画。`touch-v1` 使用 `(160+x*110,132+y*70)` 屏幕坐标，触摸结束在屏幕外表示仅回正，不触发点脸；`workshop-v1` 表示 A/B/C 对应 pet/shake/sleep，并输出 `[workshop]` 和 `[workshop-tick]` 日志。

只完成模拟器验证，未连接实物，不含摄像头人脸识别；`.xsa` 不是整片 Flash 固件。许可证与已测试运行时来源见包内文件。

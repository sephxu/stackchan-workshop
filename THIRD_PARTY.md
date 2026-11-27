# 第三方来源

- Stack-chan：Apache-2.0，源码参考 `stack-chan/stack-chan` v2.1.0，commit `b050a44592ab847f0f4c2ceb6eb350a02bcb609a`。`vendor/stack-chan/` 为运行网站所需的模块快照，保留 LICENSE。
- 官方 WASM Host、编辑器与编译器：快照来源与哈希分别保存在 `public/runtime/provenance.json`、模板 build-info / provenance 和固定工具哈希中。下载的运行时不宣称可从 v2.1.0 在本仓库重建。
- esptool-js 0.5.7：Apache-2.0，完整许可证位于 `public/tools/editor/vendor/esptool-js-0.5.7.LICENSE` 与 vendor 副本。
- Three.js、React、React DOM：MIT，Blockly：Apache-2.0，Geist 字体：SIL Open Font License。保留的许可文本位于 `vendor/licenses/`；浏览器工具继承上游构建产物。
- Moddable / XS：构建工具遵循 GPL-3.0-or-later，运行时遵循对应源文件的 LGPL-3.0 / Apache-2.0 等许可。许可证、原始 NOTICE 与许可说明保存在 `vendor/licenses/moddable-*`。编译器从官方 Stack-chan 浏览器工具固定快照复用，来源及校验逻辑见 `mods/xuenuo/upstream.mjs`；对应 SDK 来源为 https://github.com/Moddable-OpenSource/moddable/tree/10.1.0 ，浏览器工具构建入口见 Stack-chan 固定提交的 https://github.com/stack-chan/stack-chan/tree/b050a44592ab847f0f4c2ceb6eb350a02bcb609a/web/editor 。这些组件保留各自原许可，不因本项目 LICENSE 改为 Apache-2.0。

仓库中的角色、名称和第三方素材不因代码许可证而额外获得商标、形象或素材使用授权。

内置示例图片已移除 EXIF、XMP 和编辑记录等非显示元数据；像素数据、颜色配置和版权标记保留。

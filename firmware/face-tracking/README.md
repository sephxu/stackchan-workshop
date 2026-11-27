# 板载人脸检测 Host 扩展

在 Stack-chan v2.1.0 Host 基础上加入 `face-detector` 原生模块，供略懂鸮跟随版调用。这是自行构建的扩展 Host，区别于官方发布的二进制；不需要 LLM、网络推理或外部 UnitV2。

原生模型：Espressif `human_face_detect==0.5.2`，ESP-DL `~3.3.14`，MSRMNP_S8_V1，模型放在应用只读段。后台版通过`begin`复制到私有原生快照后立即释放相机帧，由另一核心任务计算，`poll`取回最多8个人脸框、分数和耗时。单槽不重叠，后台线程不调用XS也不持有JS/相机缓冲指针，关闭时等待任务结束再释放。保留旧`detect`用于兼容，它仍是同步方法。

`copyPixels`在原生代码完成RGB565复制/换序；取景与检测分开调度，短时复用的检测框会过期清除。实际绘制仍受取帧、带宽与显示开销限制，不能把60ms调度间隔称为实际帧率，也不能宣称模型推理更快。

## 构建

先按官方说明配置 Moddable 10.1.0、ESP-IDF v6.1、fontbm 和 Node。分别设置 `MODDABLE`、`IDF_TOOLS_PATH`、`FONTBM` 与工具路径，读取对应上游的构建说明。使用独立 v2.1.0 checkout，安装其 firmware 依赖。不要改写已有 SDK 或其他项目配置。

```sh
node firmware/face-tracking/configure.mjs \
  /path/to/stack-chan-checkout \
  /path/to/stack-chan-checkout/firmware/host/app/manifest_owl_tracking.json \
  --retail-3v3-boot
```

进入该 checkout 的 `firmware`：

```sh
npm run build:m5stackchan_cores3 -- --manifest=host/app/manifest_owl_tracking.json
```

生成器复用上游构建包装器产生的成品内存与版本配置，并在板型 include 后应用，避免被 SDK 默认配置覆盖。ESP-DL 头文件需要 C++20；只给 `.cpp` 添加该编译选项。`face-detector.js/.cpp` 必须编入 Host，不能打包进普通 MOD。

`--retail-3v3-boot` 仅适用于本次已核对正常冷启动为3.3V的成品板。GC0308 的 PCLK 接 GPIO45，摄像头工作期间的完整复位可能重新采样该启动引脚，使 Flash 进入错误档位，表现为启动循环、可读但擦写校验失败。该选项通过上游依赖准备步骤装入 IDF 6.1 支持的 `bootloader_components` hook，在应用镜像访问前恢复正常档位；只设置可复位 RTC 寄存器，不写 eFuse。不要给其他型号或1.8V板卡直接套用。

验证不能只看「Built files」：检查实际 bootloader ELF 中 `bootloader_before_init` 和 `bootloader_hooks_include` 为强符号，并核对写入镜像哈希。SDK 的旧 `BOOTLOADERPATH` 复制方式在本次 IDF 6.1 工程中未被实际选用，因此本实现采用官方 hook 搜索路径。需要启动诊断时，可对独立 checkout 应用 [USB日志配置补丁](usb-console.patch)后重建。

本次扩展还应用[舵机响应窗口补丁](servo-response-window.patch)：M5StackChan 驱动由120ms调整为600ms，保留写指令 ACK 与异常回调，其他 SCServo 驱动仍默认120ms。不修改舵机 EEPROM。对独立 checkout 应用补丁后再构建，不能只复制 MOD 来获得该修正。

[IMU配置补丁](imu-configure.patch)为 `input.imu` 增加可选 `configure(options)`，返回上一次配置，供MOD退出时恢复。未配置时沿用官方默认值；跟随MOD选择40ms、连续2次加速度变化及1800ms冷却，不启用陀螺仪摇晃。该接口仅属活动扩展Host，普通官方Host未承诺提供。对独立checkout应用补丁后，可运行 `node tests/imu-configure.mjs /path/to/stack-chan-checkout` 验证静止、短晃动、冷却、配置恢复以及单驱动约束。

[短触轮询补丁](touch-polling.patch)仅把该目标板的空闲轮询由50ms调为16ms，保持8ms活动采样及原有防抖参数。它不把按下伪造成点击，配合后台推理减少短触漏采。先应用补丁，再按原命名构建脚本重建Host。

## 刷写与回退

实机前备份原始 Flash，核对目标型号、应用描述、实际分区表、镜像大小及 XS 版本。本次分区与官方发布一致；仅刷 bootloader、分区表和 factory 应用，保留 NVS、xs 与 storage。随后用官方安装器读取分区并校验 MOD 兼容后写入。

回退使用已保存的官方 Host 三个镜像，再装原版略懂鸮；需要恢复出厂状态时使用设备自己的原始备份。凭据、原始 Flash 与设备日志保留在本地私有目录，不打包进分享产物。不要根据另一台设备的固定写入地址跳过分区检查。

来源：[Stack-chan v2.1.0](https://github.com/stack-chan/stack-chan/tree/v2.1.0)、[Moddable ESP32 构建](https://github.com/Moddable-OpenSource/moddable/blob/10.1.0/documentation/devices/esp32.md)、[Espressif 人脸检测](https://github.com/espressif/esp-dl/tree/master/models/human_face_detect)。查阅日期：2026-11-25。实际验证状态见[实机记录](../../docs/device-validation.md)。

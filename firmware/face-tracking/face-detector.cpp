#include "xsmc.h"
#include "xsHost.h"
#include "human_face_detect.hpp"
#include "esp_timer.h"
#include "esp_heap_caps.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/semphr.h"
#include <atomic>
#include <cstring>
#include <new>

namespace {
enum class Job { idle, running, ready };
struct Face { int box[4]; float score; };
struct Result { Face faces[8]; unsigned count = 0; double inferenceMs = 0; };
struct Detector {
  HumanFaceDetect *model = nullptr;
  TaskHandle_t task = nullptr;
  SemaphoreHandle_t done = nullptr;
  std::atomic<Job> job{Job::idle};
  std::atomic<bool> closing{false};
  uint8_t *pixels = nullptr;
  size_t capacity = 0;
  uint16_t width = 0, height = 0;
  Result result;
};

void run(Detector *detector, void *pixels, uint16_t width, uint16_t height) {
  const int64_t started = esp_timer_get_time();
  dl::image::img_t image{pixels, width, height, dl::image::DL_IMAGE_PIX_TYPE_RGB565LE};
  const auto &faces = detector->model->run(image);
  auto &result = detector->result;
  result.count = 0;
  for (const auto &face : faces) {
    if (face.box.size() < 4 || result.count >= 8) continue;
    auto &out = result.faces[result.count++];
    for (int i = 0; i < 4; ++i) out.box[i] = face.box[i];
    out.score = face.score;
  }
  result.inferenceMs = (esp_timer_get_time() - started) / 1000.0;
}

void worker(void *context) {
  auto *detector = static_cast<Detector *>(context);
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    if (detector->closing.load(std::memory_order_acquire)) break;
    run(detector, detector->pixels, detector->width, detector->height);
    detector->job.store(Job::ready, std::memory_order_release);
  }
  // No XS calls or references to JS / camera buffers ever cross to this task.
  xSemaphoreGive(detector->done);
  vTaskDelete(nullptr);
}

void destroy(Detector *detector) {
  if (!detector) return;
  if (detector->task) {
    detector->closing.store(true, std::memory_order_release);
    xTaskNotifyGive(detector->task);
    // At close only: let an in-flight job finish before freeing its snapshot.
    xSemaphoreTake(detector->done, portMAX_DELAY);
  }
  delete detector->model;
  heap_caps_free(detector->pixels);
  if (detector->done) vSemaphoreDelete(detector->done);
  delete detector;
}

Detector *get(xsMachine *the) {
  auto *detector = static_cast<Detector *>(xsmcGetHostData(xsThis));
  if (!detector) xsUnknownError("face detector closed");
  return detector;
}

void emit(xsMachine *the, const Result &result) {
  xsmcVars(3);
  xsmcSetNewObject(xsResult);
  xsmcSetNewArray(xsVar(0), 0);
  const char *names[] = {"left", "top", "right", "bottom"};
  for (unsigned index = 0; index < result.count; ++index) {
    const auto &face = result.faces[index];
    xsmcSetNewObject(xsVar(1));
    for (int i = 0; i < 4; ++i) {
      xsmcSetInteger(xsVar(2), face.box[i]);
      xsmcSet(xsVar(1), xsID(names[i]), xsVar(2));
    }
    xsmcSetNumber(xsVar(2), face.score);
    xsmcSet(xsVar(1), xsID("score"), xsVar(2));
    xsmcSetIndex(xsVar(0), index, xsVar(1));
  }
  xsmcSet(xsResult, xsID("faces"), xsVar(0));
  xsmcSetNumber(xsVar(2), result.inferenceMs);
  xsmcSet(xsResult, xsID("inferenceMs"), xsVar(2));
}

void frame(xsMachine *the, void **pixels, xsUnsignedValue *size, int *width, int *height) {
  xsmcGetBufferReadable(xsArg(0), pixels, size);
  *width = xsmcToInteger(xsArg(1));
  *height = xsmcToInteger(xsArg(2));
  if (*width < 32 || *width > 640 || *height < 32 || *height > 480 || *size != *width * *height * 2)
    xsRangeError("expected bounded RGB565LE frame");
}
} // namespace

extern "C" {
void xs_owl_face_detector_destructor(void *data) { destroy(static_cast<Detector *>(data)); }

void xs_owl_face_detector_constructor(xsMachine *the) {
  auto *detector = new (std::nothrow) Detector;
  if (!detector) xsUnknownError("face detector allocation failed");
  detector->model = new (std::nothrow) HumanFaceDetect(HumanFaceDetect::MSRMNP_S8_V1, true);
  detector->done = xSemaphoreCreateBinary();
  if (!detector->model || !detector->done) {
    destroy(detector); xsUnknownError("face detector resources unavailable");
  }
  detector->model->set_score_thr(0.65f, 0);
  detector->model->set_score_thr(0.65f, 1);
#if CONFIG_FREERTOS_UNICORE
  const BaseType_t core = 0;
#else
  const BaseType_t core = 1 - xPortGetCoreID();
#endif
  if (xTaskCreatePinnedToCore(worker, "owl-inference", 16384, detector, 1, &detector->task, core) != pdPASS) {
    detector->task = nullptr;
    destroy(detector); xsUnknownError("face detector worker unavailable");
  }
  xsmcSetHostData(xsThis, detector);
}

void xs_owl_face_detector_close(xsMachine *the) {
  auto *detector = static_cast<Detector *>(xsmcGetHostData(xsThis));
  xsmcSetHostData(xsThis, nullptr);
  destroy(detector);
}

void xs_owl_face_detector_detect(xsMachine *the) {
  auto *detector = get(the);
  if (detector->job.load(std::memory_order_acquire) != Job::idle) xsUnknownError("face detector busy");
  void *pixels; xsUnsignedValue size; int width, height;
  frame(the, &pixels, &size, &width, &height);
  run(detector, pixels, width, height);
  emit(the, detector->result);
}

void xs_owl_face_detector_begin(xsMachine *the) {
  auto *detector = get(the);
  if (detector->job.load(std::memory_order_acquire) != Job::idle) xsUnknownError("face detector busy");
  void *pixels; xsUnsignedValue size; int width, height;
  frame(the, &pixels, &size, &width, &height);
  if (size > detector->capacity) {
    auto *snapshot = static_cast<uint8_t *>(heap_caps_malloc(size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    if (!snapshot) snapshot = static_cast<uint8_t *>(heap_caps_malloc(size, MALLOC_CAP_8BIT));
    if (!snapshot) xsUnknownError("face detector snapshot allocation failed");
    heap_caps_free(detector->pixels);
    detector->pixels = snapshot;
    detector->capacity = size;
  }
  std::memcpy(detector->pixels, pixels, size);
  detector->width = width; detector->height = height;
  detector->job.store(Job::running, std::memory_order_release);
  xTaskNotifyGive(detector->task);
}

void xs_owl_face_detector_poll(xsMachine *the) {
  auto *detector = get(the);
  if (detector->job.load(std::memory_order_acquire) != Job::ready) return;
  emit(the, detector->result);
  detector->job.store(Job::idle, std::memory_order_release);
}

void xs_owl_face_detector_copy_pixels(xsMachine *the) {
  void *source, *destination; xsUnsignedValue sourceSize, destinationSize;
  xsmcGetBufferReadable(xsArg(0), &source, &sourceSize);
  xsmcGetBufferWritable(xsArg(1), &destination, &destinationSize);
  if (sourceSize != destinationSize || (sourceSize & 1) || sourceSize > 640 * 480 * 2)
    xsRangeError("expected equal bounded RGB565 buffers");
  if (xsmcToBoolean(xsArg(2))) {
    auto *in = static_cast<uint8_t *>(source), *out = static_cast<uint8_t *>(destination);
    for (xsUnsignedValue i = 0; i < sourceSize; i += 2) {
      const uint8_t low = in[i]; out[i] = in[i + 1]; out[i + 1] = low;
    }
  } else std::memcpy(destination, source, sourceSize);
}
}

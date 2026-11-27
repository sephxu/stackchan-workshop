// Compiled into the native Host. This module cannot be supplied by an XSA alone.
export default class FaceDetector @ "xs_owl_face_detector_destructor" {
  constructor() @ "xs_owl_face_detector_constructor";
  detect(buffer, width, height) @ "xs_owl_face_detector_detect";
  begin(buffer, width, height) @ "xs_owl_face_detector_begin";
  poll() @ "xs_owl_face_detector_poll";
  copyPixels(source, target, swapBytes) @ "xs_owl_face_detector_copy_pixels";
  close() @ "xs_owl_face_detector_close";
}

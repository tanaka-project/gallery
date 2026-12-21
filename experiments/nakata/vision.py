"""CPU prototype. Coordinates are fractions of the avatar from top left."""
import numpy as np
import onnxruntime as ort
from PIL import Image

ort.set_default_logger_severity(3)


def load(name):
    config = ort.SessionOptions()
    config.intra_op_num_threads = 2
    config.log_severity_level = 3
    return ort.InferenceSession(f'models/{name}.onnx', config, providers=['CPUExecutionProvider'])


def predict(model, pixels):
    tensor = pixels.transpose(2, 0, 1)[None].astype('f')
    return model.run(None, {model.get_inputs()[0].name: tensor})[0][0]


def face_box(model, avatar):
    boxes = predict(model, np.asarray(avatar, dtype='f') / 255).T
    boxes = boxes[boxes[:, 4] >= .50]
    if not len(boxes):
        return None, 'no face'
    # Suppress duplicate detections of the strongest candidate.
    box = boxes[boxes[:, 4].argmax()]
    centers, sizes = boxes[:, :2], boxes[:, 2:4]
    lo, hi = centers - sizes / 2, centers + sizes / 2
    i = boxes[:, 4].argmax()
    overlap = np.maximum(0, np.minimum(hi, hi[i]) - np.maximum(lo, lo[i])).prod(1)
    area = sizes.prod(1)
    if np.any(overlap / (area + area[i] - overlap) < .45):
        return None, 'multiple faces'
    side = max(box[2:4]) * 1.25
    return np.r_[box[:2] - side / 2, box[:2] + side / 2] / 256, None


def locate(model, avatar, box=(0, 0, 1, 1)):
    region = avatar.transform((256, 256), Image.Transform.EXTENT,
                              tuple(np.array(box) * 256), Image.Resampling.BILINEAR)
    rgb = np.asarray(region, dtype='f') / 255
    maps = predict(model, (rgb - [.485, .456, .406]) / [.229, .224, .225])[11:23]
    flat = maps.reshape(12, -1)
    y, x = np.divmod(flat.argmax(1), 64)
    points = np.column_stack((x, y)) / 64 * (box[2] - box[0]) + box[:2]
    eyes = points.reshape(2, 6, 2).mean(1)
    score = float(flat.max(1).reshape(2, 6).mean(1).min())
    dx, dy = eyes[1] - eyes[0]
    reason = None
    if score < .5:
        reason = 'weak eyes'
    elif not (.14 <= np.hypot(dx, dy) <= .63 and dx > abs(dy)
              and (np.linalg.norm(eyes - .5, axis=1) < .47).all()):
        reason = 'geometry'
    return dict(eyes=eyes.round(5).tolist(), score=round(score, 3), reason=reason)


def detect(face, eyes, avatar, bounded=False):
    box, error = face_box(face, avatar)
    if bounded and box is not None:
        side = min(1., box[2] - box[0])
        origin = np.clip((box[2:] + box[:2] - side) / 2, 0, 1 - side)
        box = np.r_[origin, origin + side]
    return dict(reason=error) if error else locate(eyes, avatar, box)

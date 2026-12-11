"""Rasterisation, scan and photo degradation, and image encoding."""
from __future__ import annotations

import io
import math
import random
from collections.abc import Sequence
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image


@dataclass(frozen=True)
class ScanPreset:
    """How one quality level degrades a rasterised page."""

    dpi: int
    max_rotation_deg: float
    noise_sigma: float
    blur_sigma: float
    jpeg_quality: int
    contrast_range: tuple[float, float]
    grayscale: bool
    edge_shadow: float


SCAN_PRESETS: dict[str, ScanPreset] = {
    "clean": ScanPreset(200, 0.0, 0.0, 0.0, 90, (1.0, 1.0), False, 0.0),
    "mild": ScanPreset(170, 0.5, 2.0, 0.3, 80, (0.95, 1.05), False, 0.05),
    "medium": ScanPreset(140, 1.5, 5.0, 0.6, 65, (0.80, 1.10), True, 0.15),
    "heavy": ScanPreset(100, 3.0, 10.0, 1.0, 45, (0.65, 1.20), True, 0.30),
}


def rasterize_pdf(pdf: bytes, dpi: int) -> list[Image.Image]:
    """Render every PDF page to an RGB image at the requested resolution."""
    import pypdfium2 as pdfium

    document = pdfium.PdfDocument(pdf)
    try:
        pages: list[Image.Image] = []
        for page in document:
            try:
                bitmap = page.render(scale=dpi / 72.0)
                pages.append(bitmap.to_pil().convert("RGB"))
            finally:
                page.close()
        return pages
    finally:
        document.close()


def _rotate(array: np.ndarray, degrees: float) -> np.ndarray:
    if not degrees:
        return array
    height, width = array.shape[:2]
    matrix = cv2.getRotationMatrix2D((width / 2, height / 2), degrees, 1.0)
    return cv2.warpAffine(
        array, matrix, (width, height), flags=cv2.INTER_LINEAR, borderValue=(255, 255, 255)
    )


def _blur(array: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0:
        return array
    size = max(3, int(round(sigma * 6)) | 1)
    return cv2.GaussianBlur(array, (size, size), sigma)


def _add_noise(array: np.ndarray, sigma: float, rng: random.Random) -> np.ndarray:
    if sigma <= 0:
        return array
    generator = np.random.default_rng(rng.randrange(2**63))
    noise = generator.normal(0.0, sigma, array.shape)
    return np.clip(array.astype(np.float64) + noise, 0, 255)


def _edge_shadow(array: np.ndarray, strength: float) -> np.ndarray:
    if strength <= 0:
        return array
    height, width = array.shape[:2]
    yy, xx = np.mgrid[0:height, 0:width]
    distance = np.minimum.reduce([xx, yy, width - 1 - xx, height - 1 - yy])
    falloff = np.clip(distance / (min(height, width) * 0.5), 0.0, 1.0)
    factor = (1.0 - strength * (1.0 - falloff))[..., None]
    return array.astype(np.float64) * factor


def apply_scan(
    img: Image.Image,
    preset: ScanPreset,
    rng: random.Random,
    extra_blur_sigma: float = 0.0,
) -> tuple[Image.Image, dict]:
    """Apply one scan preset and return the image plus the sampled values."""
    rotation = (
        0.0
        if preset.max_rotation_deg <= 0
        else rng.uniform(-preset.max_rotation_deg, preset.max_rotation_deg)
    )
    contrast = rng.uniform(*preset.contrast_range)

    array = np.asarray(img.convert("RGB"))
    if preset.grayscale:
        array = cv2.cvtColor(cv2.cvtColor(array, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
    if contrast != 1.0:
        array = np.clip((array.astype(np.float64) - 128.0) * contrast + 128.0, 0, 255)
    array = _rotate(array, rotation)
    array = _blur(array, preset.blur_sigma + extra_blur_sigma)
    array = _add_noise(array, preset.noise_sigma, rng)
    array = _edge_shadow(array, preset.edge_shadow)

    effects = {
        "level": next(
            (level for level, value in SCAN_PRESETS.items() if value == preset), "unknown"
        ),
        "dpi": preset.dpi,
        "rotation_deg": round(rotation, 4),
        "noise_sigma": preset.noise_sigma,
        "blur_sigma": preset.blur_sigma + extra_blur_sigma,
        "extra_blur_sigma": extra_blur_sigma,
        "contrast": round(contrast, 4),
        "grayscale": preset.grayscale,
        "edge_shadow": preset.edge_shadow,
        "jpeg_quality": preset.jpeg_quality,
    }
    return Image.fromarray(np.clip(array, 0, 255).astype(np.uint8), mode="RGB"), effects


def to_scanned_pdf(pages: Sequence[Image.Image], jpeg_quality: int) -> bytes:
    """Write one JPEG-compressed image per page, with no text layer."""
    if not pages:
        raise ValueError("a scanned PDF needs at least one page")
    converted = [page.convert("RGB") for page in pages]
    buffer = io.BytesIO()
    converted[0].save(
        buffer,
        format="PDF",
        save_all=True,
        append_images=converted[1:],
        quality=int(jpeg_quality),
    )
    return buffer.getvalue()


@dataclass(frozen=True)
class PhotoPreset:
    """How one quality level turns a page into a phone photo."""

    long_edge_px: int
    max_rotation_deg: float
    perspective_jitter: float
    lighting_strength: float
    blur_sigma: float
    motion_blur_px: int
    jpeg_quality: int


PHOTO_PRESETS: dict[str, PhotoPreset] = {
    "mild": PhotoPreset(2400, 3.0, 0.015, 0.15, 0.5, 0, 85),
    "medium": PhotoPreset(1600, 6.0, 0.03, 0.30, 1.0, 0, 70),
    "heavy": PhotoPreset(1000, 10.0, 0.05, 0.50, 1.6, 7, 50),
}

_DESK_COLORS: tuple[tuple[int, int, int], ...] = (
    (104, 84, 66),
    (118, 118, 120),
    (86, 74, 62),
    (132, 120, 108),
)


class HeicUnavailable(RuntimeError):
    """Raised when HEIC output needs pillow-heif and it is not installed."""


def _pillow_heif():
    import pillow_heif

    return pillow_heif


def _desk_texture(width: int, height: int, rng: random.Random) -> np.ndarray:
    """Procedural brown or grey desk surface, no external images."""
    base = rng.choice(_DESK_COLORS)
    generator = np.random.default_rng(rng.randrange(2**63))
    noise = generator.normal(0.0, 12.0, (height, width, 1))
    texture = np.clip(np.array(base, dtype=np.float64) + noise, 0, 255).astype(np.uint8)
    texture = cv2.GaussianBlur(texture, (5, 5), 1.2)
    return texture.astype(np.float64)


def _lighting(array: np.ndarray, strength: float, rng: random.Random) -> np.ndarray:
    if strength <= 0:
        return array
    height, width = array.shape[:2]
    angle = rng.uniform(0.0, 2 * math.pi)
    yy, xx = np.mgrid[0:height, 0:width]
    ramp = math.cos(angle) * (xx / max(width, 1) - 0.5) + math.sin(angle) * (
        yy / max(height, 1) - 0.5
    )
    span = float(ramp.max() - ramp.min())
    ramp = (ramp - ramp.min()) / (span or 1.0)
    brightness = 1.0 + strength * (ramp - 0.5)
    return array * brightness[..., None]


def _motion_blur(array: np.ndarray, length: int, rng: random.Random) -> np.ndarray:
    if length <= 1:
        return array
    kernel = np.zeros((length, length), dtype=np.float32)
    kernel[length // 2, :] = 1.0
    matrix = cv2.getRotationMatrix2D((length / 2 - 0.5, length / 2 - 0.5), rng.uniform(0, 180), 1.0)
    kernel = cv2.warpAffine(kernel, matrix, (length, length))
    total = float(kernel.sum())
    if total <= 0:
        return array
    kernel /= total
    return cv2.filter2D(array.astype(np.float32), -1, kernel)


def apply_photo(
    page: Image.Image,
    preset: PhotoPreset,
    rng: random.Random,
    extra_blur_sigma: float = 0.0,
) -> tuple[Image.Image, dict]:
    """Photograph the page on a desk with rotation, perspective, lighting, and blur."""
    source = page.convert("RGB")
    rotation = rng.uniform(-preset.max_rotation_deg, preset.max_rotation_deg)
    rotated = source.rotate(rotation, resample=Image.BICUBIC, expand=True, fillcolor=(255, 255, 255))

    canvas_width = max(2, int(round(rotated.width / 0.88)))
    canvas_height = max(2, int(round(rotated.height / 0.88)))
    canvas = _desk_texture(canvas_width, canvas_height, rng)

    left = (canvas_width - rotated.width) / 2
    top = (canvas_height - rotated.height) / 2
    jitters: list[float] = []

    def corner(x: float, y: float) -> list[float]:
        jitter_x = rng.uniform(-preset.perspective_jitter, preset.perspective_jitter)
        jitter_y = rng.uniform(-preset.perspective_jitter, preset.perspective_jitter)
        jitters.extend((abs(jitter_x), abs(jitter_y)))
        return [x + jitter_x * canvas_width, y + jitter_y * canvas_height]

    w = rotated.width
    h = rotated.height
    source_corners = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    target_corners = np.float32(
        [corner(left, top), corner(left + w, top), corner(left + w, top + h), corner(left, top + h)]
    )
    matrix = cv2.getPerspectiveTransform(source_corners, target_corners)

    warped = cv2.warpPerspective(
        np.asarray(rotated), matrix, (canvas_width, canvas_height), flags=cv2.INTER_LINEAR
    )
    mask = cv2.warpPerspective(
        np.full((h, w), 255, dtype=np.uint8), matrix, (canvas_width, canvas_height)
    )
    canvas[mask > 0] = warped[mask > 0]

    canvas = _lighting(canvas, preset.lighting_strength, rng)
    canvas = _blur(
        np.clip(canvas, 0, 255).astype(np.uint8), preset.blur_sigma + extra_blur_sigma
    ).astype(np.float64)
    canvas = _motion_blur(canvas, preset.motion_blur_px, rng)

    if canvas_width >= canvas_height:
        out_width = preset.long_edge_px
        out_height = max(1, round(canvas_height * preset.long_edge_px / canvas_width))
    else:
        out_height = preset.long_edge_px
        out_width = max(1, round(canvas_width * preset.long_edge_px / canvas_height))
    photo = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), mode="RGB").resize(
        (out_width, out_height), Image.LANCZOS
    )

    effects = {
        "level": next(
            (level for level, value in PHOTO_PRESETS.items() if value == preset), "unknown"
        ),
        "long_edge_px": preset.long_edge_px,
        "rotation_deg": round(rotation, 4),
        "perspective_jitter": round(max(jitters, default=0.0), 4),
        "lighting_strength": preset.lighting_strength,
        "blur_sigma": preset.blur_sigma + extra_blur_sigma,
        "extra_blur_sigma": extra_blur_sigma,
        "motion_blur_px": preset.motion_blur_px,
        "jpeg_quality": preset.jpeg_quality,
    }
    return photo, effects


def encode_photo(img: Image.Image, extension: str, jpeg_quality: int) -> bytes:
    """Encode the photo as jpg, png, or heic bytes."""
    suffix = extension.lower().lstrip(".")
    buffer = io.BytesIO()
    if suffix in ("jpg", "jpeg"):
        img.convert("RGB").save(buffer, format="JPEG", quality=int(jpeg_quality))
    elif suffix == "png":
        img.save(buffer, format="PNG")
    elif suffix == "heic":
        try:
            pillow_heif = _pillow_heif()
        except ImportError:
            raise HeicUnavailable("pillow-heif is not installed") from None
        pillow_heif.register_heif_opener()
        img.convert("RGB").save(buffer, format="HEIF", quality=int(jpeg_quality))
    else:
        raise ValueError(f"unsupported photo extension: {extension}")
    return buffer.getvalue()

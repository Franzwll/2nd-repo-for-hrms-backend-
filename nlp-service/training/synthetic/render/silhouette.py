"""Code-drawn grey portrait silhouette for the photo placeholder layout."""
from __future__ import annotations

import io

from PIL import Image, ImageDraw

_BACKGROUND = (231, 232, 235)
_SHAPE = (146, 152, 161)


def silhouette_png(width_px: int = 300, height_px: int = 400) -> bytes:
    """Return a PNG of a grey head-and-shoulders silhouette with no metadata."""
    width = max(int(width_px), 8)
    height = max(int(height_px), 8)
    image = Image.new("RGB", (width, height), _BACKGROUND)
    draw = ImageDraw.Draw(image)

    center_x = width / 2
    head_radius = width * 0.23
    head_y = height * 0.33
    draw.ellipse(
        (center_x - head_radius, head_y - head_radius, center_x + head_radius, head_y + head_radius),
        fill=_SHAPE,
    )

    shoulder_top = head_y + head_radius * 0.85
    shoulder_half = width * 0.42
    draw.ellipse(
        (center_x - shoulder_half, shoulder_top, center_x + shoulder_half, height * 1.35),
        fill=_SHAPE,
    )

    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=False)
    return buffer.getvalue()

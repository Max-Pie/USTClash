"""Trim the black letterbox around browser screenshots used in the report.

The browser viewport is not 16:9, so the captured PNG has dark bars above and
below the game canvas. Cropping to the non-black bounding box gives a figure
that looks like the game, not like a screenshot of an empty window.
"""

import sys
from pathlib import Path

from PIL import Image, ImageChops

THRESHOLD = 12  # anything this close to the page background counts as padding


def trim(path: Path) -> None:
    image = Image.open(path).convert("RGB")

    # The letterbox is the page background colour, not pure black: sample it
    # from a corner instead of assuming (0, 0, 0).
    padding = Image.new("RGB", image.size, image.getpixel((0, 0)))

    diff = ImageChops.difference(image, padding).convert("L")
    mask = diff.point(lambda value: 255 if value > THRESHOLD else 0)
    box = mask.getbbox()

    if box is None:
        print(f"{path.name}: nothing to trim")
        return

    trimmed = image.crop(box)
    trimmed.save(path)
    print(f"{path.name}: {image.size} -> {trimmed.size}")


if __name__ == "__main__":
    for name in sys.argv[1:]:
        trim(Path(name))

#!/usr/bin/env python3
"""Kiểm đủ ảnh, hash, kích thước thật và nguồn; tùy chọn đồng bộ bản ghi nguồn cho frontend."""

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image
from demo_image_plan import image_plan

ROOT = Path(__file__).resolve().parents[1]


def _orientation(width, height):
    if width == height:
        return "square"
    return "wide" if width > height else "tall"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-credits", action="store_true")
    args = parser.parse_args()
    folder = ROOT / "apps/api/seed-assets/generated"
    manifest = json.loads((folder / "manifest.json").read_text())
    plan = image_plan()
    assert [a["id"] for a in manifest] == [a["id"] for a in plan], "Thiếu/trùng/sai thứ tự ảnh"
    total_bytes = 0
    for asset, planned in zip(manifest, plan):
        path = folder / asset["file"]
        buffer = path.read_bytes()
        assert hashlib.sha256(buffer).hexdigest() == asset["sha256"], path
        assert asset["prompt"] == planned["prompt"], path
        assert asset["model"] == "cx/gpt-image-2.6-sunburst", path
        assert asset["licence"] == "CC0-1.0", path
        with Image.open(path) as image:
            image.load()
            assert image.size == (asset["width"], asset["height"]), path
            assert image.width <= asset["nativeWidth"] and image.height <= asset["nativeHeight"], path
            wanted = tuple(map(int, planned["size"].split("x")))
            assert max(image.size) <= 1600 and min(image.size) >= min(wanted), path
            assert _orientation(image.width, image.height) == _orientation(*wanted), path
            assert asset.get("set", "seed") == planned["set"], path
            assert not image.getexif(), path
        total_bytes += len(buffer)
    credits = [{**{key: asset[key] for key in ("id", "title", "role", "width", "height")},
                "set": asset.get("set", "seed")} for asset in manifest]
    credits_path = ROOT / "apps/web/src/features/catalog/generated-credits.json"
    if args.write_credits:
        credits_path.write_text(json.dumps(credits, ensure_ascii=False, indent=2) + "\n")
    else:
        assert json.loads(credits_path.read_text()) == credits, "Frontend chưa đồng bộ nguồn ảnh"
    print(f"PASS: {len(manifest)} ảnh Sunburst, pixel thực, SHA-256, nguồn và CC0; {total_bytes / 1048576:.1f} MiB JPEG.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Xuất ảnh nhận diện WebP từ nguồn có hash thật; không kéo lớn hoặc tự tạo nguồn."""
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageOps
from demo_image_plan import image_plan, CATEGORY_SLUGS

ROOT = Path(__file__).resolve().parents[1]
FALLBACKS = {"night-market": "scene-night-market", "hands-kraft": "stage-bundling", "lamp-buds": "stage-buds"}

# Ảnh có nguồn trong repo nhưng không trang nào dùng: không xuất vào gói web. Bản ghi prompt, hash và
# giấy phép vẫn giữ trong manifest và trang /nguon-anh. Bỏ tên khỏi tập này khi có khối dùng đến ảnh.
UNSHIPPED = {"hero-lamps", "hero-lamps-tall", "dawn-mist", "dusk-path", "night-market-tall",
             "page-farms", "page-catalog", "page-news", "auth-register-buyer", "auth-register-farm",
             "village-aerial", "village-aerial-tall", "village-nursery", "village-bicycle",
             "village-bicycle-tall", "village-motorbike"}


def variants(source, target, name):
    """Chiều rộng theo pixel thật; ảnh vuông giữ 768/1.024, kết cấu giấy xuất 512 px nén mạnh."""
    result = []
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened).convert("RGB")
        if name.startswith("texture-"):
            widths = [min(image.width, 512)]
            max_bytes = 60 * 1024
            qualities = (72, 66, 60, 54, 48, 44)
        else:
            widths = sorted({min(image.width, 1536), *[w for w in (768, 1280, 1536) if w <= image.width]})
            max_bytes = 250 * 1024
            qualities = (80, 76, 72, 68, 64, 60)
        for width in widths:
            height = round(image.height * width / image.width)
            file = f"{name}-{width}.webp"
            resized = image.resize((width, height), Image.Resampling.LANCZOS)
            for quality in qualities:
                resized.save(target / file, "WEBP", quality=quality, method=6)
                if (target / file).stat().st_size <= max_bytes:
                    break
            assert (target / file).stat().st_size <= max_bytes, f"Vượt ngân sách ảnh: {file}"
            result.append(dict(file=file, width=width, height=height))
    return result


def main():
    source = ROOT / "apps/api/seed-assets/generated"
    target = ROOT / "apps/web/src/assets/brand"
    target.mkdir(parents=True, exist_ok=True)
    manifest = {a["id"]: a for a in json.loads((source / "manifest.json").read_text())}
    metadata = {}
    for item in [a for a in image_plan() if a["set"] == "brand"]:
        name = item["id"].removeprefix("brand-") if item["role"] == "brand" else f"{CATEGORY_SLUGS[item['category']]}-still"
        if name in UNSHIPPED:
            continue
        asset = manifest.get(item["id"])
        fallback = not asset or not (source / asset["file"]).exists()
        if fallback:
            asset = manifest.get(FALLBACKS.get(name, ""))
        if not asset:
            print(f"Chưa có ảnh: {item['id']}; bỏ ô chèn")
            continue
        path = source / asset["file"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == asset["sha256"], path
        metadata[name] = dict(sourceId=asset["id"], fallback=fallback, versions=variants(path, target, name))
        print(f"{name}: {asset['id']}" + (" (nguồn tạm)" if fallback else ""))
    keep = {v["file"] for a in metadata.values() for v in a["versions"]}
    for stale in target.glob("*.webp"):
        if stale.name not in keep:
            stale.unlink()
    (target / "images.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
    print(f"Đã xuất {len(metadata)} ảnh nhận diện; {sum(a['fallback'] for a in metadata.values())} nguồn tạm.")


if __name__ == "__main__":
    main()

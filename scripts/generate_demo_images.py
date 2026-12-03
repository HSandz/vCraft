#!/usr/bin/env python3
"""Sinh/tiếp tục bộ ảnh demo bằng 9Router, kiểm pixel rồi lưu JPEG tự host.

Python cần Pillow. Khóa chỉ đọc từ môi trường, không ghi vào manifest/log.
Không gọi trong CI; seed/CI chỉ đọc các ảnh và manifest đã có trong repo.
"""

import argparse
import concurrent.futures
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import threading
import time
import urllib.error
import urllib.request

from PIL import Image, ImageOps

from demo_image_plan import image_plan

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "apps/api/seed-assets/generated"
MODEL = "cx/gpt-image-2.6-sunburst"


def _orientation(width, height):
    if width == height:
        return "square"
    return "wide" if width > height else "tall"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=2, choices=(1, 2))
    parser.add_argument("--set", choices=("seed", "brand", "ink"), help="Chỉ sinh bộ được chọn")
    parser.add_argument("--only", help="Chỉ sinh các id có chứa chuỗi này")
    parser.add_argument("--originals", type=Path, default=Path("/tmp/vbloom-sunburst-originals"))
    args = parser.parse_args()
    base = os.environ.get("NINEROUTER_URL", "").rstrip("/")
    if not base:
        parser.error("Cần NINEROUTER_URL trong môi trường")
    key = os.environ.get("NINEROUTER_KEY") or os.environ.get("NINEROUTER_API_KEY")
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    ASSETS.mkdir(parents=True, exist_ok=True)
    args.originals.mkdir(parents=True, exist_ok=True)
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else []
    saved = {item["id"]: item for item in manifest}
    plan = image_plan()
    lock = threading.Lock()

    def persist():
        ordered = [saved[item["id"]] for item in plan if item["id"] in saved]
        temp = ASSETS / "manifest.json.tmp"
        temp.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n")
        temp.replace(manifest_path)

    def generate(item):
        target = ASSETS / (item["id"] + ".jpg")
        if item["id"] in saved and target.exists():
            record = saved[item["id"]]
            if hashlib.sha256(target.read_bytes()).hexdigest() == record["sha256"]:
                return "cached"
        request_data = json.dumps(dict(
            model=MODEL, prompt=item["prompt"], size=item["size"], quality="high",
            output_format="png", response_format="b64_json",
        )).encode()
        for attempt in range(3):
            started = time.monotonic()
            native = None
            try:
                request = urllib.request.Request(
                    base + "/v1/images/generations?response_format=binary",
                    data=request_data, headers=headers,
                )
                with urllib.request.urlopen(request, timeout=480) as response:
                    raw = response.read()
                with Image.open(io.BytesIO(raw)) as source:
                    source.load()
                    native = source.size
                    print(f"Pixel nhận: {item['id']} {native[0]}x{native[1]}", flush=True)
                    wanted = tuple(map(int, item["size"].split("x")))
                    if min(native) < min(wanted) or max(native) < max(wanted):
                        raise ValueError(f"Ảnh quá nhỏ: {native} < {wanted}")
                    if _orientation(*native) != _orientation(*wanted):
                        raise ValueError(f"Ảnh sai hướng so với yêu cầu: {native} vs {wanted}")
                    source_format = source.format.lower()
                    image = ImageOps.exif_transpose(source).convert("RGB")
                    # Chỉ thu nhỏ; tuyệt đối không kéo lớn ảnh trả về.
                    image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
                    temp = target.with_suffix(".jpg.tmp")
                    image.save(temp, format="JPEG", quality=93 if item in plan[:128] else 88, optimize=True, subsampling=0)
                    dimensions = image.size
                (args.originals / f"{item['id']}.{source_format}").write_bytes(raw)
                temp.replace(target)
                record = dict(
                    **item, model=MODEL, file=target.name, width=dimensions[0], height=dimensions[1],
                    nativeWidth=native[0], nativeHeight=native[1],
                    jpegQuality=93 if item in plan[:128] else 88,
                    sha256=hashlib.sha256(target.read_bytes()).hexdigest(),
                    nativeSha256=hashlib.sha256(raw).hexdigest(),
                    generatedAt=datetime.now(timezone.utc).isoformat(),
                    licence="CC0-1.0", provenance="AI-generated illustration; fictional demo, not a real farm record",
                )
                with lock:
                    saved[item["id"]] = record
                    persist()
                    print(f"[{len(saved)}/{len(plan)}] {item['id']} {native[0]}x{native[1]} "
                          f"{time.monotonic() - started:.0f}s", flush=True)
                return "generated"
            except Exception as error:
                # Không in request, header, token hoặc nội dung phản hồi riêng tư.
                detail = f"HTTP {error.code}" if isinstance(error, urllib.error.HTTPError) else type(error).__name__
                if native is not None:
                    detail += f"; pixel={native[0]}x{native[1]}"
                print(f"Thử {attempt + 1}/3: {item['id']} ({detail})", flush=True)
                if attempt == 2:
                    return item["id"]
                time.sleep(3 * (attempt + 1))

    selected = [item for item in plan if (not args.only or args.only in item["id"])
                and (not args.set or args.set == item["set"])]
    print(f"Model {MODEL}; kế hoạch {len(selected)} ảnh; tối đa {args.workers} request cùng lúc", flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(generate, selected))
    failures = [result for result in results if result not in ("cached", "generated")]
    print(f"Đã xác minh {len(saved)}/{len(plan)} ảnh. Lỗi: {failures}", flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

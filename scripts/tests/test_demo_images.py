"""Bảo vệ prompt gốc và giới hạn pixel khi xuất tài sản web."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from demo_image_plan import image_plan
from build_brand_images import variants


class DemoImageTests(unittest.TestCase):
    def test_legacy_prompts_unchanged(self):
        plan = image_plan()
        manifest = json.loads((ROOT / "apps/api/seed-assets/generated/manifest.json").read_text())
        self.assertEqual([(a["id"], a["prompt"]) for a in plan[:128]],
                         [(a["id"], a["prompt"]) for a in manifest[:128]])
        self.assertEqual(len({a["id"] for a in plan}), 209)
        self.assertEqual(sum(a["set"] == "brand" for a in plan), 19)

    def test_portrait_is_never_upscaled(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            Image.new("RGB", (1024, 1536), "purple").save(root / "portrait.jpg")
            items = variants(root / "portrait.jpg", root, "portrait")
            self.assertEqual([a["width"] for a in items], [768, 1024])
            for item in items:
                with Image.open(root / item["file"]) as image:
                    self.assertEqual(image.size, (item["width"], item["height"]))
                    self.assertLessEqual(image.height, 1536)
                    self.assertLess(image.width, image.height)

    def test_landscape_srcset(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            Image.new("RGB", (1536, 1024), "green").save(root / "wide.jpg")
            items = variants(root / "wide.jpg", root, "wide")
            self.assertEqual([a["width"] for a in items], [768, 1280, 1536])


if __name__ == "__main__":
    unittest.main()

"""Behavior checks for the repository validator, not tests of the vCraft app."""

from pathlib import Path
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from check_repository import ROOT, diff_errors, repository_errors  # noqa: E402


class RepositoryChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "repo"
        # Bỏ qua thư mục tạm không theo dõi trong git: E2E chạy cùng lúc vẫn đang ghi và xóa ảnh trong đó.
        skipped = (".git", "__pycache__", "node_modules", ".venv", ".e2e", "reports", "test-results", "dist")
        shutil.copytree(ROOT, self.root, ignore=shutil.ignore_patterns(*skipped))

    def test_repository_baseline_is_valid(self):
        self.assertEqual(repository_errors(self.root), [])

    def test_broken_document_link_is_rejected(self):
        path = self.root / "docs/README.md"
        path.write_text(path.read_text(encoding="utf-8") + "\n[Broken](missing-feature.md)\n", encoding="utf-8")
        self.assertTrue(any("broken local link" in error for error in repository_errors(self.root)))

    def test_missing_coverage_row_is_rejected(self):
        path = self.root / "docs/coverage.md"
        text = path.read_text(encoding="utf-8")
        path.write_text("\n".join(line for line in text.splitlines() if not line.startswith("| TRC-02 |")) + "\n", encoding="utf-8")
        self.assertTrue(any("coverage IDs differ" in error for error in repository_errors(self.root)))

    def test_changed_grading_weight_is_rejected(self):
        path = self.root / "docs/grading.md"
        path.write_text(path.read_text(encoding="utf-8").replace("| 0.35 |", "| 0.30 |", 1), encoding="utf-8")
        self.assertTrue(any("weights total" in error for error in repository_errors(self.root)))

    def test_changed_criterion_is_rejected_even_if_total_is_valid(self):
        path = self.root / "docs/grading.md"
        path.write_text(path.read_text(encoding="utf-8").replace("Chức năng và các features đã cài đặt", "Changed criterion", 1), encoding="utf-8")
        self.assertTrue(any("differ from assignment" in error for error in repository_errors(self.root)))

    def test_skill_name_must_match_directory(self):
        path = self.root / ".agents/skills/vcraft-delivery/SKILL.md"
        path.write_text(path.read_text(encoding="utf-8").replace("name: vcraft-delivery", "name: wrong-name", 1), encoding="utf-8")
        self.assertTrue(any("expected matching name" in error for error in repository_errors(self.root)))


class DocumentationDiffChecks(unittest.TestCase):
    def test_code_without_docs_is_rejected(self):
        errors = diff_errors({"apps/api/src/modules/quotations/service.ts"})
        self.assertTrue(any("Code changed without" in error for error in errors))
        self.assertTrue(any("quotations.md" in error for error in errors))

    def test_each_changed_module_needs_its_own_doc(self):
        errors = diff_errors({
            "apps/api/src/modules/quotations/service.ts",
            "apps/web/src/features/orders/page.tsx",
            "docs/features/quotations.md",
        })
        self.assertEqual(len(errors), 1)
        self.assertIn("docs/features/orders.md", errors[0])

    def test_matching_feature_docs_pass(self):
        self.assertEqual(diff_errors({
            "apps/api/src/modules/quotations/service.ts", "docs/features/quotations.md",
        }), [])

    def test_tooling_with_development_docs_passes(self):
        self.assertEqual(diff_errors({"scripts/check_repository.py", "docs/development.md"}), [])

    def test_docs_only_change_does_not_require_extra_doc(self):
        self.assertEqual(diff_errors({"docs/features/quotations.md"}), [])


if __name__ == "__main__":
    unittest.main()

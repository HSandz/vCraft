#!/usr/bin/env python3
"""Validate repository docs and code/docs coverage using only the standard library."""

from __future__ import annotations

import argparse
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
SKILLS = ("vcraft-delivery", "vcraft-feature-docs")
FEATURES = (
    "auth", "artisans", "catalog", "traceability", "quotations", "orders",
    "village-map", "community",
)
REQUIRED = (
    "README.md", "AGENTS.md", "docs/README.md", "docs/assignment/original.md",
    "docs/assignment/notes.md", "docs/requirements.md", "docs/grading.md",
    "docs/coverage.md", "docs/architecture.md", "docs/development.md",
    "docs/documentation.md", "docs/templates/feature.md", "docs/features/README.md",
    "apps/web/README.md", "apps/api/README.md", "tests/README.md",
    ".github/workflows/ci.yml",
)
IGNORED = {".git", ".history", "node_modules", ".venv", "venv", "dist", "build", ".next", "__pycache__"}
SOURCE_SUFFIXES = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".css", ".scss", ".vue", ".svelte",
    ".html", ".sql", ".json", ".yml", ".yaml", ".toml", ".sh", ".java", ".cs",
    ".php", ".rb", ".go", ".rs",
}


def without_code_blocks(text: str) -> str:
    """Ignore example links inside fenced code; validate links in the actual prose."""
    return re.sub(r"(?ms)^(`{3,}|~{3,})[^\n]*\n.*?^\1[ \t]*$", "", text)


def markdown_errors(root: Path) -> list[str]:
    errors = []
    for path in sorted(root.rglob("*.md")):
        relative = path.relative_to(root)
        if any(part in IGNORED for part in relative.parts):
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeError:
            errors.append(f"{relative}: file is not UTF-8")
            continue
        if not text.endswith("\n"):
            errors.append(f"{relative}: missing final newline")
        prose = without_code_blocks(text)
        for match in re.finditer(r"!?\[[^\]\n]*\]\(([^)\n]+)\)", prose):
            target = match.group(1).strip()
            if target.startswith("<"):
                target = target[1:target.index(">")]
            else:
                target = target.split(' "', 1)[0].split(" '", 1)[0]
            parsed = urlsplit(target)
            if parsed.scheme or target.startswith(("#", "//")):
                continue
            local = unquote(parsed.path)
            if not local:
                continue
            resolved = (root / local.lstrip("/") if local.startswith("/") else path.parent / local).resolve()
            if not resolved.is_relative_to(root.resolve()) or not resolved.exists():
                errors.append(f"{relative}: broken local link: {target}")
    return errors


def requirement_ids(text: str) -> list[str]:
    return re.findall(r"^\|\s*([A-Z]{2,4}-\d{2})\s*\|", text, re.M)


def repository_errors(root: Path) -> list[str]:
    errors = []
    paths = list(REQUIRED) + [f"docs/features/{name}.md" for name in FEATURES]
    for name in SKILLS:
        paths += [f".agents/skills/{name}/SKILL.md", f".agents/skills/{name}/agents/openai.yaml"]
    for relative in paths:
        if not (root / relative).is_file():
            errors.append(f"Missing required file: {relative}")
    errors += markdown_errors(root)

    for name in SKILLS:
        path = root / ".agents/skills" / name / "SKILL.md"
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        front = re.match(r"\A---\n(.*?)\n---\n", text, re.S)
        if not front:
            errors.append(f"{path.relative_to(root)}: missing YAML frontmatter")
            continue
        metadata = dict(re.findall(r"^([a-z_]+):\s*(.+)$", front.group(1), re.M))
        if metadata.get("name") != name or not metadata.get("description", "").strip():
            errors.append(f"{path.relative_to(root)}: expected matching name and nonempty description")

    req_path, cov_path = root / "docs/requirements.md", root / "docs/coverage.md"
    if req_path.exists() and cov_path.exists():
        reqs = requirement_ids(req_path.read_text(encoding="utf-8"))
        covs = requirement_ids(cov_path.read_text(encoding="utf-8"))
        if not reqs:
            errors.append("requirements: no requirement IDs found")
        for label, ids in (("requirements", reqs), ("coverage", covs)):
            duplicates = [ident for ident, count in Counter(ids).items() if count > 1]
            if duplicates:
                errors.append(f"{label}: duplicate IDs: {', '.join(duplicates)}")
        if set(reqs) != set(covs):
            errors.append(f"coverage IDs differ: missing={sorted(set(reqs)-set(covs))}, extra={sorted(set(covs)-set(reqs))}")

    grading_path = root / "docs/grading.md"
    if grading_path.exists():
        rows = re.findall(r"^\|\s*(G\d{2})\s*\|\s*\d+\s*\|\s*(.*?)\s*\|\s*([\d.]+)\s*\|$", grading_path.read_text(encoding="utf-8"), re.M)
        if Counter(ident for ident, _, _ in rows) != Counter(f"G{i:02}" for i in range(1, 10)):
            errors.append("grading: expected exactly G01 through G09")
        try:
            total = sum((Decimal(weight) for _, _, weight in rows), Decimal(0))
            if total != Decimal("1"):
                errors.append(f"grading: weights total {total}, expected 1.00")
            original_path = root / "docs/assignment/original.md"
            if original_path.exists():
                originals = re.findall(r"^\|\s*([1-9])\s*\|\s*(.*?)\s*\|\s*([\d.]+)\s*\|$", original_path.read_text(encoding="utf-8"), re.M)
                expected = {f"G{int(i):02}": (text, Decimal(weight)) for i, text, weight in originals}
                actual = {ident: (text, Decimal(weight)) for ident, text, weight in rows}
                if len(originals) != 9 or expected != actual:
                    errors.append("grading: criteria/weights differ from assignment transcription")
        except InvalidOperation:
            errors.append("grading: invalid numeric weight")
    return errors


def diff_errors(changed: set[str]) -> list[str]:
    """Check documentation presence, not prose quality or application behavior."""
    sources = {
        path for path in changed
        if Path(path).suffix in SOURCE_SUFFIXES
        and not path.startswith(("docs/", ".agents/"))
    }
    if not sources:
        return []
    meaningful_docs = {
        path for path in changed if path.endswith(".md")
        and (path.startswith("docs/features/") and path != "docs/features/README.md"
             or path in {"docs/development.md", "docs/architecture.md"})
    }
    errors = []
    if not meaningful_docs:
        errors.append("Code changed without feature, development or architecture docs in the same diff")
    modules = set()
    for path in sources:
        match = re.match(r"apps/(?:web/src/features|api/src/modules)/([^/]+)/", path)
        if match:
            modules.add(match.group(1))
    for module in sorted(modules):
        expected = f"docs/features/{module}.md"
        if expected not in changed:
            errors.append(f"Module {module} changed without updating {expected}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", help="Compare committed changes from this Git ref to HEAD")
    args = parser.parse_args()
    errors = repository_errors(ROOT)
    if args.base and set(args.base) != {"0"}:
        result = subprocess.run(
            ["git", "diff", "--name-only", "-z", args.base, "HEAD", "--"],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
        if result.returncode:
            errors.append("Could not compare base ref: " + result.stderr.strip())
        else:
            errors += diff_errors(set(filter(None, result.stdout.split("\0"))))
    if errors:
        for error in errors:
            print(f"ERROR: {error}", file=sys.stderr)
        return 1
    print("Repository structure, internal file links, skills, requirements and grading checks passed.")
    if args.base and set(args.base) != {"0"}:
        print("Code/docs presence checks passed for the committed diff; content still requires review.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

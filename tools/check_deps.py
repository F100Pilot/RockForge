"""Is every Python package RockForge needs really here? (asked by start.bat)

    python tools/check_deps.py ml lyrics psarc youtube
    python tools/check_deps.py --cuda     (is PyTorch the CUDA build?)

Exit code 0 when all are, 1 with the missing ones listed. Reads the package
metadata only (a second or two): nothing is imported, nothing downloaded. A
requirement of pyproject.toml must be installed in an allowed version; what
those packages need in turn must be installed, whatever the version - pip
decided that one, and arguing with it would reinstall on every start.
Runs before anything is installed, so it uses only what Python 3.11 and pip bring.
"""

from __future__ import annotations

import importlib.util
import sys
import tomllib
from importlib import metadata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


def _packaging() -> tuple[Any, Any]:
    try:
        from packaging.requirements import Requirement
        from packaging.utils import canonicalize_name
    except ImportError:  # a fresh Python: pip carries its own copy
        from pip._vendor.packaging.requirements import Requirement
        from pip._vendor.packaging.utils import canonicalize_name
    return Requirement, canonicalize_name


def missing(wanted: list[str]) -> list[str]:
    """The requirements that are not met, each with why."""
    requirement, canonical = _packaging()
    problems: dict[str, str] = {}
    seen: set[tuple[str, str]] = set()
    queue: list[tuple[Any, str, str]] = [(requirement(text), "", "") for text in wanted]
    while queue:
        req, extra, needed_by = queue.pop()
        if req.marker and not req.marker.evaluate({"extra": extra}):
            continue
        name = canonical(req.name)
        try:
            dist = metadata.distribution(req.name)
            version, needs = dist.version, dist.requires or []
        except metadata.PackageNotFoundError:
            problems.setdefault(name, req.name + (f" ({needed_by})" if needed_by else ""))
            continue
        if not needed_by and not req.specifier.contains(version, prereleases=True):
            problems[name] = f"{req.name} {version} (precisa de / needs {req.specifier})"
            continue
        for one in ("", *sorted(req.extras)):
            if (name, one) in seen:
                continue
            seen.add((name, one))
            queue += [(requirement(text), one, req.name) for text in needs]
    return [problems[name] for name in sorted(problems)]


def rockforge_problem(root: Path = ROOT) -> str | None:
    """RockForge itself must be installed from THIS folder, not another copy of it."""
    spec = importlib.util.find_spec("rockforge")
    if spec is None or not spec.origin:
        return "rockforge"
    if not Path(spec.origin).resolve().is_relative_to(root.resolve()):
        where = "instalado de outra pasta / installed from another folder"
        return f"rockforge ({where}: {spec.origin})"
    return None


def cpu_torch() -> str | None:
    """The CPU-only PyTorch installed, or None. PyPI's build for Windows is the CPU
    one and has the CUDA one's version number, less its "+cu121"."""
    for name in ("torch", "torchaudio"):
        try:
            version = metadata.version(name)
        except metadata.PackageNotFoundError:
            return None  # not installed at all: the ML step's business
        if "+cu" not in version:
            return f"{name} {version} (CPU)"
    return None


def main(extras: list[str], root: Path = ROOT) -> int:
    if extras == ["--cuda"]:
        cpu = cpu_torch()
        if cpu:
            print(f"  - {cpu}")
        return 1 if cpu else 0
    project = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    wanted = list(project["dependencies"])
    for extra in extras:
        wanted += project["optional-dependencies"][extra]
    found = missing(wanted)
    own = rockforge_problem(root)
    if own:
        found.insert(0, own)
    for item in found:
        print(f"  - {item}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

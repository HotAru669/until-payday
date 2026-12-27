"""Deterministic release build check for Until Payday.

Builds the release zip twice with scripts/build_release.py and verifies:
1. both builds are byte-identical (reproducible build), and
2. the resulting sha256 matches the published v1.1.0 release artifact
   (https://github.com/HotAru669/until-payday/releases/tag/v1.1.0).

Stdlib only. Exits non-zero with a clear message on any mismatch.
"""
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "release" / "until-payday-v1.1.0.zip"
# sha256 of the published v1.1.0 asset until-payday-v1.1.0.zip (20556 bytes).
EXPECTED_SHA256 = "f01fee4a913ec1aa7844722da742e81afc93e2aea6079e24ebe7a4ffb317dbef"
EXPECTED_SIZE = 20556


def build() -> bytes:
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_release.py")],
        cwd=ROOT, capture_output=True, text=True,
    )
    if proc.returncode != 0:
        print(proc.stdout, end="")
        print(proc.stderr, end="", file=sys.stderr)
        raise SystemExit("FAIL: build_release.py exited " + str(proc.returncode))
    return OUT.read_bytes()


def main() -> int:
    first = build()
    second = build()
    if first != second:
        print("FAIL: two consecutive builds differ — build is not reproducible.")
        return 1
    digest = hashlib.sha256(first).hexdigest()
    size = len(first)
    print(f"built: {OUT.name}  ({size} bytes)")
    print(f"sha256: {digest}")
    if size != EXPECTED_SIZE:
        print(f"FAIL: size {size} != expected {EXPECTED_SIZE} bytes of the published artifact.")
        return 1
    if digest != EXPECTED_SHA256:
        print("FAIL: sha256 does not match the published v1.1.0 artifact.")
        print("      The release zip must stay byte-identical; do not edit")
        print("      index.html / README.md / CHANGELOG.md without a new release.")
        return 1
    print("PASS: build is reproducible and matches the published v1.1.0 artifact.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

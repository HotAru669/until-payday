"""Deterministic release zip for Until Payday v1.1.

Stdlib only. Fixed timestamps and sorted member list make the output
byte-reproducible: two runs produce identical sha256.
"""
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "release"
OUT = OUT_DIR / "until-payday-v1.1.0.zip"
MEMBERS = ["index.html", "README.md", "CHANGELOG.md"]
FIXED_DATE = (2026, 12, 27, 0, 0, 0)


def main() -> int:
    OUT_DIR.mkdir(exist_ok=True)
    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for name in sorted(MEMBERS):
            src = ROOT / name
            if not src.exists():
                print(f"MISSING: {name}", file=sys.stderr)
                return 1
            info = zipfile.ZipInfo(name, date_time=FIXED_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, src.read_bytes())
    digest = hashlib.sha256(OUT.read_bytes()).hexdigest()
    size = OUT.stat().st_size
    print(f"{OUT}  ({size} bytes)")
    print(f"sha256: {digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

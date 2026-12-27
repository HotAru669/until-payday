"""Deterministic release build check for Until Payday.

Verifies, with stdlib only:
1. the build is reproducible on this machine: two consecutive runs of
   scripts/build_release.py produce byte-identical zips;
2. every zip member is byte-identical to the source file in this repo —
   the released payload is exactly what contributors see;
3. optionally (--asset PATH) the members are byte-identical to the members
   of the published v1.1.0 artifact.

Note: zip *container* bytes depend on the machine's zlib build (deflate
output varies across zlib versions), so cross-machine equality is asserted
on member content, not on the zip file hash. The published artifact's sha256
(f01fee4a913ec1..., 20556 bytes) was produced by the release machine and is
printed for reference whenever it matches.

Exits non-zero with a clear message on any mismatch.
"""
import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "release" / "until-payday-v1.1.0.zip"
EXPECTED_MEMBERS = ["CHANGELOG.md", "README.md", "index.html"]
PUBLISHED_SHA256 = "f01fee4a913ec1aa7844722da742e81afc93e2aea6079e24ebe7a4ffb317dbef"
PUBLISHED_SIZE = 20556


def fail(msg: str) -> "SystemExit":
    raise SystemExit("FAIL: " + msg)


def build() -> bytes:
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_release.py")],
        cwd=ROOT, capture_output=True, text=True,
    )
    if proc.returncode != 0:
        print(proc.stdout, end="")
        print(proc.stderr, end="", file=sys.stderr)
        fail("build_release.py exited " + str(proc.returncode))
    return OUT.read_bytes()


def read_members(path: Path) -> dict:
    with zipfile.ZipFile(path) as zf:
        return {name: zf.read(name) for name in zf.namelist()}


def check_members(members: dict, reference: dict, ref_label: str) -> None:
    if sorted(members) != sorted(reference):
        fail(f"member list differs from {ref_label}: "
             f"{sorted(members)} != {sorted(reference)}")
    for name in members:
        if members[name] != reference[name]:
            fail(f"member {name} differs from {ref_label}")


def main() -> int:
    asset = None
    args = sys.argv[1:]
    if args:
        if len(args) == 2 and args[0] == "--asset":
            asset = Path(args[1])
        else:
            fail("usage: verify_release.py [--asset PATH_TO_PUBLISHED_ZIP]")

    first = build()
    second = build()
    if first != second:
        fail("two consecutive builds differ — build is not reproducible on this machine")

    members = read_members(OUT)
    source = {name: (ROOT / name).read_bytes() for name in EXPECTED_MEMBERS}
    check_members(members, source, "repository files")
    print("members match repository files: " + ", ".join(EXPECTED_MEMBERS))

    digest = hashlib.sha256(first).hexdigest()
    size = len(first)
    print(f"built: {OUT.name}  ({size} bytes)")
    print(f"sha256: {digest}")
    if digest == PUBLISHED_SHA256:
        print("note: zip bytes are identical to the published v1.1.0 artifact "
              "(same zlib build as the release machine)")
    else:
        print("note: zip bytes differ from the published artifact — expected across "
              "zlib builds; member content is the cross-machine gate")

    if asset is not None:
        if not asset.exists():
            fail(f"asset not found: {asset}")
        published = read_members(asset)
        check_members(members, published, f"published artifact {asset.name}")
        print(f"members are byte-identical to the published v1.1.0 artifact ({asset})")

    print("PASS: build is reproducible and the released payload is byte-verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

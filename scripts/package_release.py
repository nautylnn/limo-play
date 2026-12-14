"""Build and verify a source-only handoff ZIP using an explicit file allowlist.

Run with this project's Python; no installed third-party packages are required.
Real .env files, caches, dependencies, Git metadata and prior releases are never
selected. Symlinks/junctions are rejected rather than followed.
"""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent.parent
ROOT_FILES = (
    ".gitattributes", "README.md", "HOW_TO_SETUP.md", "compose.load-test.yml", "compose.performance.yml", "docker-compose.yml", ".gitignore", "CONTRIBUTING.md",
)
FIXED_FILES = (
    "docs/Prototype.html", "docs/HOW_TO_SETUP.pdf", "docs/Assignment-01.pdf", "docs/LimoPlay-Final.pdf",
    "docs/Assignment-01-LaTeX.zip", "docs/LimoPlay-Final-LaTeX.zip",
    "backend/README.md", "mobile/README.md", "backend/requirements.txt", "backend/requirements-tested.txt",
    "backend/.env.example", "backend/Dockerfile", "backend/.dockerignore",
    "mobile/package.json", "mobile/package-lock.json", "mobile/app.json",
    "mobile/eas.json", "mobile/tsconfig.json", "mobile/App.tsx", "mobile/index.ts",
    "mobile/.env.example", "mobile/.gitignore", "mobile/LICENSE", "mobile/AGENTS.md",
    "outputs/STREAMING_MVP_VERIFICATION.md", "outputs/PERSONAL_HUB_VERIFICATION.md",
    "outputs/EVENT_DIRECTORY_VERIFICATION.md",
    "outputs/SOURCE_PACKAGE_VERIFICATION.md",
    ".github/workflows/ci.yml", ".github/dependabot.yml", ".github/PULL_REQUEST_TEMPLATE.md",
)
TREES = {
    "backend/app": {".py", ".json", ".html", ".js", ".css", ".png"},
    "performance": {".md", ".json", ".js", ".py", ".yml"},
    "backend/tests": {".py"},
    "backend/scripts": {".py"},
    "backend/media": {".m3u8", ".ts", ".md"},
    "docs": {".md"},
    "mobile/src": {".ts", ".tsx"},
    "mobile/assets": {".wav", ".png", ".jpg", ".jpeg", ".svg", ".webp"},
    "mobile/plugins": {".js"},
    "mobile/scripts": {".cjs", ".js"},
    "scripts": {".ps1", ".py", ".cjs", ".mjs"},
}
FORBIDDEN_DIRS = {
    "node_modules", ".venv", ".testvenv", ".git", ".expo", "__pycache__",
    ".pytest_cache", ".claude", ".codex", "android", "ios",
}


def safe_file(relative: str) -> Path:
    candidate = ROOT / relative
    if ".." in Path(relative).parts or Path(relative).is_absolute():
        raise ValueError(f"Unsafe path: {relative}")
    for node in (candidate, *candidate.parents):
        if node == ROOT:
            break
        info = node.lstat()
        if node.is_symlink() or getattr(info, "st_file_attributes", 0) & 0x400:
            raise ValueError(f"Reparse point/symlink is not permitted: {relative}")
    if not candidate.is_file() or not candidate.resolve().is_relative_to(ROOT):
        raise ValueError(f"Missing or unsafe file: {relative}")
    return candidate


def selected_files() -> list[str]:
    selected = set(ROOT_FILES + FIXED_FILES)
    for tree, extensions in TREES.items():
        for candidate in (ROOT / tree).rglob("*"):
            relative = candidate.relative_to(ROOT)
            if FORBIDDEN_DIRS.intersection(relative.parts):
                continue
            if candidate.is_file() and candidate.suffix.lower() in extensions:
                selected.add(relative.as_posix())
    for relative in selected:
        if FORBIDDEN_DIRS.intersection(Path(relative).parts):
            raise ValueError(f"Forbidden directory in release: {relative}")
        if Path(relative).name.startswith(".env") and Path(relative).name != ".env.example":
            raise ValueError(f"Local environment file selected: {relative}")
        safe_file(relative)
    return sorted(selected)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-date", required=True, help="Release date YYYY-MM-DD")
    parser.add_argument("--output", type=Path, required=True, help="Destination .zip (must not exist)")
    args = parser.parse_args()
    # Validate date and avoid allowing arbitrary text in release metadata.
    from datetime import date
    release_date = date.fromisoformat(args.release_date).isoformat()
    output = args.output.resolve()
    checksum_path = output.with_suffix(".sha256.txt")
    if output.exists() or checksum_path.exists():
        raise SystemExit("Output already exists. Choose a new file name; existing releases are preserved.")
    files = selected_files()
    payloads = {name: safe_file(name).read_bytes() for name in files}
    manifest = {
        "product": "Limo Play", "releaseDate": release_date,
        "distribution": "source-only", "entryGuide": "HOW_TO_SETUP.md",
        "python": "3.11+", "expoSdk": 58,
        "files": [{"path": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                  for name, data in payloads.items()],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "x", compression=ZIP_DEFLATED, compresslevel=6) as archive:
        for name, data in payloads.items():
            archive.writestr(name, data)
        archive.writestr("RELEASE_MANIFEST.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    # Read back every byte, verify file hashes, required media, and ZIP CRCs.
    with ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise RuntimeError("Archive CRC verification failed")
        if set(archive.namelist()) != set(files) | {"RELEASE_MANIFEST.json"}:
            raise RuntimeError("Archive contents differ from allowlist")
        for item in manifest["files"]:
            if hashlib.sha256(archive.read(item["path"])).hexdigest() != item["sha256"]:
                raise RuntimeError(f"Archive hash mismatch: {item['path']}")
        for asset in ("demo-pattern", "demo-colors"):
            for playlist in ("master.m3u8", "180p.m3u8", "360p.m3u8"):
                name = f"backend/media/{asset}/{playlist}"
                for line in archive.read(name).decode().splitlines():
                    if line and not line.startswith("#"):
                        target = f"backend/media/{asset}/{line}"
                        if target not in archive.namelist():
                            raise RuntimeError(f"Missing HLS file: {target}")
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    checksum_path.write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    print(json.dumps({"archive": str(output), "fileCount": len(files) + 1,
                      "bytes": output.stat().st_size, "sha256": digest,
                      "verified": True}, indent=2))


if __name__ == "__main__":
    main()

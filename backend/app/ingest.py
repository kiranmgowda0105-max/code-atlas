"""Source ingestion: ZIP upload, public GitHub repo, or the bundled sample."""
from __future__ import annotations

import io
import os
import re
import zipfile
from pathlib import Path

import httpx

from .parsers import parser_for

MAX_FILES = 2000
MAX_BYTES = 20 * 1024 * 1024
MAX_FILE_BYTES = 1024 * 1024
SKIP_DIRS = {".git", "node_modules", "target", "build", "dist", ".venv", "venv", "__pycache__", ".idea", ".gradle"}

SAMPLES_DIR = Path(os.environ.get("SAMPLES_DIR", Path(__file__).resolve().parents[2] / "samples"))
BUNDLED_SAMPLES_DIR = Path(__file__).resolve().parent / "sample_data"


class IngestError(ValueError):
    pass


def _decode(data: bytes) -> str:
    for enc in ("utf-8", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _strip_common_prefix(files: dict[str, str]) -> dict[str, str]:
    if not files:
        return files
    firsts = {p.split("/", 1)[0] for p in files}
    if len(firsts) == 1 and all("/" in p for p in files):
        return {p.split("/", 1)[1]: t for p, t in files.items()}
    return files


def _skip(path: str) -> bool:
    parts = path.split("/")
    return any(p in SKIP_DIRS or p.startswith(".") for p in parts[:-1])


def files_from_zip(data: bytes) -> dict[str, str]:
    if len(data) > MAX_BYTES:
        raise IngestError("Archive is larger than 20 MB")
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise IngestError("Not a valid ZIP archive") from exc
    files: dict[str, str] = {}
    total = 0
    for info in zf.infolist():
        if info.is_dir():
            continue
        name = info.filename.replace("\\", "/")
        # zip-slip / absolute paths: we never write to disk, but keep paths clean anyway
        if name.startswith("/") or ".." in name.split("/"):
            continue
        if _skip(name) or parser_for(name) is None or info.file_size > MAX_FILE_BYTES:
            continue
        total += info.file_size
        if total > MAX_BYTES * 3:
            raise IngestError("Uncompressed source exceeds the 60 MB limit")
        files[name] = _decode(zf.read(info))
        if len(files) >= MAX_FILES:
            break
    files = _strip_common_prefix(files)
    if not files:
        raise IngestError("No supported source files found (Java, Python, COBOL, SQL)")
    return files


GITHUB_RE = re.compile(r"^(?:https?://)?(?:www\.)?github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?(?:/tree/([^?#]+))?/?(?:[?#].*)?$")


def parse_github_url(url: str) -> tuple[str, str, str | None]:
    m = GITHUB_RE.match(url.strip())
    if not m:
        raise IngestError("Please paste a public GitHub repository URL, e.g. https://github.com/owner/repo")
    return m.group(1), m.group(2), m.group(3)


async def files_from_github(url: str) -> tuple[dict[str, str], str]:
    owner, repo, ref = parse_github_url(url)
    refs = [ref] if ref else ["HEAD"]
    async with httpx.AsyncClient(follow_redirects=True, timeout=45.0,
                                 headers={"User-Agent": "CodeAtlas-analyzer"}) as client:
        last_status = None
        for r in refs:
            zurl = f"https://codeload.github.com/{owner}/{repo}/zip/{r}"
            async with client.stream("GET", zurl) as resp:
                last_status = resp.status_code
                if resp.status_code != 200:
                    continue
                buf = bytearray()
                async for chunk in resp.aiter_bytes():
                    buf.extend(chunk)
                    if len(buf) > MAX_BYTES:
                        raise IngestError("Repository archive is larger than 20 MB")
                return files_from_zip(bytes(buf)), f"{owner}/{repo}"
    if last_status == 404:
        raise IngestError("Repository not found (is it public?)")
    raise IngestError(f"GitHub download failed (HTTP {last_status})")


def files_from_dir(root: Path) -> dict[str, str]:
    files: dict[str, str] = {}
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(root).as_posix()
        if _skip(rel) or parser_for(rel) is None:
            continue
        files[rel] = _decode(p.read_bytes())
    return files


def sample_files(name: str) -> tuple[dict[str, str], str]:
    if name != "unibank":
        raise IngestError(f"Unknown sample '{name}'")
    for base in (SAMPLES_DIR, BUNDLED_SAMPLES_DIR):
        d = base / "unibank"
        if d.is_dir():
            return files_from_dir(d), "UniBank Core"
    raise IngestError("Sample repository not available on this server")

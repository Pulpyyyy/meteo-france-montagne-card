"""Download a release of the integration and the library it requires."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import io
import json
import os
from pathlib import Path
import re
from typing import Any
import urllib.error
import urllib.request
import zipfile

REPOSITORY = "faizpuru/ha-meteofrance-montagne"
LIBRARY = "meteofrance-montagne"
GITHUB_API = f"https://api.github.com/repos/{REPOSITORY}/releases"
RELEASE_ASSET = "meteofrance_montagne.zip"
PYPI_API = f"https://pypi.org/pypi/{LIBRARY}"
USER_AGENT = "contract-check"


class NetworkError(Exception):
    """GitHub or PyPI did not answer."""


class UpstreamLayoutError(Exception):
    """The release is missing, or not made as the bench expects."""


@dataclass(frozen=True)
class Release:
    version: str
    library_version: str
    # The folder holding `manifest.json`, and that of the library's package.
    integration: Path
    library: Path
    # Requirements of the manifest the bench does not install.
    other_requirements: tuple[str, ...]


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    # The token of the workflow, against the rate limit of shared runners. Never
    # a token found on someone's machine, and never past the API's host.
    token = os.environ.get("GITHUB_TOKEN")
    if token and os.environ.get("GITHUB_ACTIONS") == "true":
        if url.startswith("https://api.github.com/"):
            request.add_unredirected_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        # A release or a version which does not exist is not a network failure.
        if error.code == 404:
            raise UpstreamLayoutError(f"{url}: not found") from error
        raise NetworkError(f"{url}: {error}") from error
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        raise NetworkError(f"{url}: {error}") from error


def fetch_json(url: str) -> Any:
    return json.loads(fetch(url))


def library_pin(requirements: list[str]) -> str | None:
    """The version of the library the manifest pins, None when it does not."""
    for requirement in requirements:
        match = re.fullmatch(rf"{LIBRARY}\s*==\s*([\w.]+)", requirement.strip())
        if match:
            return match[1]
    return None


def _extract(archive: bytes, folder: Path) -> None:
    folder.mkdir(parents=True)
    with zipfile.ZipFile(io.BytesIO(archive)) as content:
        # `extractall` keeps every member inside the folder.
        content.extractall(folder)


def integration_folder(folder: Path) -> Path:
    """Where `manifest.json` is: at the root of the release asset, under
    `custom_components/` in a ZIP of the sources."""
    manifests = sorted(folder.rglob("manifest.json"), key=lambda p: len(p.parts))
    if not manifests:
        raise UpstreamLayoutError("no manifest.json in the release")
    return manifests[0].parent


def download(folder: Path, version: str | None = None) -> Release:
    """The release tagged `version`, the latest one without it, in `folder`."""
    release = fetch_json(
        f"{GITHUB_API}/tags/{version}" if version else f"{GITHUB_API}/latest"
    )
    # The asset has the version in its manifest, the sources do not.
    url = next(
        (
            asset["browser_download_url"]
            for asset in release.get("assets", [])
            if asset["name"] == RELEASE_ASSET
        ),
        release["zipball_url"],
    )
    _extract(fetch(url), folder / "integration")
    integration = integration_folder(folder / "integration")
    manifest = json.loads((integration / "manifest.json").read_text(encoding="utf-8"))
    requirements = manifest.get("requirements", [])

    pinned = library_pin(requirements)
    published = fetch_json(f"{PYPI_API}/{pinned}/json" if pinned else f"{PYPI_API}/json")
    library_version = published["info"]["version"]
    wheel = next(
        (file for file in published["urls"] if file["filename"].endswith("-none-any.whl")),
        None,
    )
    if wheel is None:
        raise UpstreamLayoutError(f"no pure wheel of {LIBRARY} {library_version}")
    content = fetch(wheel["url"])
    if hashlib.sha256(content).hexdigest() != wheel["digests"]["sha256"]:
        raise UpstreamLayoutError(f"{wheel['filename']}: wrong SHA-256")
    _extract(content, folder / "library")

    return Release(
        version=release["tag_name"],
        library_version=library_version if pinned else f"{library_version} (not pinned)",
        integration=integration,
        library=folder / "library" / "meteofrance_montagne",
        other_requirements=tuple(
            r for r in requirements if not r.startswith(f"{LIBRARY}=")
        ),
    )

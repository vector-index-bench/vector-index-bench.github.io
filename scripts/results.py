"""Fetch or publish a complete VIBE results snapshot."""

import argparse
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import BadZipFile, ZipFile


REPO = "vector-index-bench/vector-index-bench.github.io"
PIN = Path("results-version.txt")
RESULTS = Path("results")
REQUIRED = {
    "summary.parquet",
    "stats.parquet",
    "data-info.parquet",
    "data-pca-mahalanobis.parquet",
}


def check_tag(tag):
    if not re.fullmatch(r"results-[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?", tag):
        raise ValueError("Expected a release tag like results-2026-12-21 or results-2026-12-21-2")


def unpack(archive, staging):
    with ZipFile(archive) as source:
        names = set(source.namelist())
        if len(names) != len(source.infolist()):
            raise ValueError("Duplicate files in results.zip")
        if missing := REQUIRED - names:
            raise ValueError(f"Missing files in results.zip: {', '.join(sorted(missing))}")
        if not any(name.endswith("__detail.parquet") for name in names):
            raise ValueError("No dataset detail files in results.zip")
        for name in names:
            if not re.fullmatch(r"[^./\\][^/\\]*\.parquet", name):
                raise ValueError(f"Expected Parquet files at the ZIP root, got {name!r}")
            path = Path(source.extract(name, staging))
            with path.open("rb") as data:
                if data.read(4) != b"PAR1" or data.seek(-4, 2) < 8 or data.read() != b"PAR1":
                    raise ValueError(f"Invalid Parquet file: {name}")
    return names


def fetch(archive):
    with TemporaryDirectory(dir=RESULTS) as tmp:
        staging = Path(tmp)
        if not archive:
            tag = PIN.read_text().strip()
            check_tag(tag)
            archive = staging / "results.zip"
            url = f"https://github.com/{REPO}/releases/download/{tag}/results.zip"
            print(f"Downloading {url}", flush=True)
            with urlopen(url, timeout=120) as response, archive.open("wb") as out:
                shutil.copyfileobj(response, out)

        # Finish extraction and CRC checks before touching the previous snapshot.
        names = unpack(archive, staging)
        for name in names:
            (staging / name).replace(RESULTS / name)
        for path in RESULTS.glob("*.parquet"):
            if path.name not in names:
                path.unlink()
        print(f"Installed {len(names)} Parquet files in {RESULTS}/")


def publish(version):
    if not version:
        raise ValueError("Specify a version, e.g. make publish-results VERSION=2026-12-21")
    tag = f"results-{version}"
    check_tag(tag)
    archive = RESULTS / "results.zip"
    with TemporaryDirectory() as tmp:
        unpack(archive, tmp)
    subprocess.run(
        ["gh", "release", "create", tag, str(archive), "--repo", REPO,
         "--title", f"Benchmark results {version}", "--notes", "VIBE benchmark results."],
        check=True,
    )
    PIN.write_text(tag + "\n")
    print(f"Updated {PIN}. Commit and push the pin and any CSV changes to deploy.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["fetch", "publish"])
    parser.add_argument("value", nargs="?", default="")
    args = parser.parse_args()
    try:
        if args.command == "fetch":
            fetch(args.value)
        else:
            publish(args.value)
    except (OSError, ValueError, BadZipFile, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")

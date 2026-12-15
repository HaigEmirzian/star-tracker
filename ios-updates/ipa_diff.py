"""Download and compare App Store IPAs using only the Python standard library."""

import argparse
from collections import Counter
from contextlib import contextmanager
from dataclasses import dataclass
import difflib
import hashlib
from html import escape
from itertools import islice
import json
import os
from pathlib import Path, PurePosixPath
import plistlib
from pprint import pformat
import re
import subprocess
import tempfile
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parent
BLOCK_SIZE = 1024 * 1024
TEXT_SUFFIXES = {".json", ".plist", ".strings", ".stringsdict", ".xcprivacy"}


def number_parts(value):
    parts = tuple(map(int, value.split(".")))
    while len(parts) > 1 and parts[-1] == 0:
        parts = parts[:-1]
    return parts


@dataclass(frozen=True)
class Release:
    path: Path
    bundle_id: str
    version: str
    build: str
    app_root: str

    @property
    def order(self):
        return number_parts(self.version), number_parts(self.build)

    def stem(self, app_name):
        return f"{app_name}_{self.version}_b{self.build}"


def read_release(path):
    with ZipFile(path) as archive:
        matches = [name for name in archive.namelist()
                   if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", name)]
        if len(matches) != 1:
            raise ValueError(f"{path.name}: expected exactly one main app Info.plist")
        info = plistlib.loads(archive.read(matches[0]))
    bundle_id = info.get("CFBundleIdentifier")
    version = info.get("CFBundleShortVersionString")
    build = info.get("CFBundleVersion")
    if (not isinstance(bundle_id, str) or not bundle_id or
            any(not isinstance(value, str) or
                not re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", value)
                for value in (version, build))):
        raise ValueError(f"{path.name}: missing or invalid bundle ID, version, or build")
    return Release(path, bundle_id, version, build, matches[0].removesuffix("Info.plist"))


@dataclass(frozen=True)
class Entry:
    name: str
    size: int
    digest: str


def manifest(archive, release):
    files = {}
    for member in archive.infolist():
        if member.is_dir():
            continue
        name = member.filename
        path = ("App/" + name.removeprefix(release.app_root)
                if name.startswith(release.app_root) else name)
        if path in files:
            raise ValueError(f"{release.path.name}: duplicate entry {path}")
        digest = hashlib.sha256()
        with archive.open(member) as content:
            for block in iter(lambda: content.read(BLOCK_SIZE), b""):
                digest.update(block)
        files[path] = Entry(name, member.file_size, digest.hexdigest())
    return files


def component(path):
    parts = PurePosixPath(path).parts
    if parts[0] != "App" or {"SC_Info", "_CodeSignature"}.intersection(parts):
        return "Signing and distribution"
    for index, part in enumerate(parts[1:], start=1):
        if part.endswith((".appex", ".app", ".bundle", ".framework")):
            return "/".join(parts[1:index + 1])
    return "Main app"


def compare(before, after):
    for path in sorted(before.keys() | after.keys()):
        old, new = before.get(path), after.get(path)
        if old is None:
            yield "Added", path, old, new
        elif new is None:
            yield "Removed", path, old, new
        elif old.digest != new.digest:
            yield "Modified", path, old, new


def readable(archive, entry, suffix):
    if entry is None:
        return []
    if entry.size > BLOCK_SIZE:
        raise ValueError("file exceeds the 1 MiB text diff limit")
    data = archive.read(entry.name)
    if suffix in {".plist", ".stringsdict", ".xcprivacy"} or data.startswith(b"bplist00"):
        value = pformat(plistlib.loads(data), sort_dicts=True, width=100)
    elif suffix == ".json":
        value = json.dumps(json.loads(data), indent=2, sort_keys=True, ensure_ascii=False)
    else:
        try:
            value = pformat(plistlib.loads(data), sort_dicts=True, width=100)
        except plistlib.InvalidFileException:
            encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
            value = data.decode(encoding)
    return value.splitlines()


def cell(value):
    return escape(str(value)).replace("|", "&#124;").replace("\r", "\\r").replace("\n", "\\n")


def entry_cell(entry):
    return f"{entry.size:,} B · <code>{entry.digest}</code>" if entry else ""


def archive_identity(path):
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns


def write_report(old, new, app_name, path):
    with ZipFile(old.path) as previous, ZipFile(new.path) as current:
        before, after = manifest(previous, old), manifest(current, new)
        changes = list(compare(before, after))
        counts = Counter((component(name), status) for status, name, _, _ in changes)
        groups = {group for group, _ in counts}
        bundle_suffixes = (".app", ".appex", ".framework", ".bundle")
        old_bundles = {group for name in before if (group := component(name)).endswith(bundle_suffixes)}
        new_bundles = {group for name in after if (group := component(name)).endswith(bundle_suffixes)}
        lines = [
            f"# {app_name} {old.version} (build {old.build}) → {new.version} (build {new.build})",
            "", f"Bundle ID <code>{cell(new.bundle_id)}</code>", "",
            f"Compared {len(before):,} files with {len(after):,} files.", "",
        ]
        for label, bundles in (("Added components", new_bundles - old_bundles),
                               ("Removed components", old_bundles - new_bundles)):
            if bundles:
                names = ", ".join(f"<code>{cell(bundle)}</code>" for bundle in sorted(bundles))
                lines.extend([f"**{label}** {names}", ""])
        lines.extend([
            "## Changes by component", "",
            "| Component | Added | Removed | Modified |", "| --- | ---: | ---: | ---: |",
        ])
        statuses = ("Added", "Removed", "Modified")
        totals = [sum(counts[group, status] for group in groups) for status in statuses]
        lines.append(f"| **Total** | {totals[0]} | {totals[1]} | {totals[2]} |")
        for group in sorted(groups, key=lambda name: (name == "Signing and distribution", name)):
            values = " | ".join(str(counts[group, status]) for status in statuses)
            lines.append(f"| {cell(group)} | {values} |")

        lines.extend(["", "## Configuration and localization details", "",
                      "Expand a file to see its diff. `+` marks additions and `-` marks removals.", "",
                      "Native executables, compiled assets, and other opaque files have byte-level evidence in the inventory.", ""])
        details_count = 0
        for status, name, old_entry, new_entry in changes:
            suffix = PurePosixPath(name).suffix.lower()
            if suffix not in TEXT_SUFFIXES or component(name) == "Signing and distribution":
                continue
            details_count += 1
            if details_count > 100:
                lines.append("Additional text changes are listed in the file inventory.")
                break
            lines.extend([f"<details><summary>{status} <code>{cell(name)}</code></summary>", ""])
            try:
                old_text = readable(previous, old_entry, suffix)
                new_text = readable(current, new_entry, suffix)
                diff = list(islice(difflib.unified_diff(
                    old_text, new_text, fromfile="previous", tofile="current", lineterm=""), 101))
                if diff:
                    lines.extend(["```diff", *diff[:100], "```", ""])
                    if len(diff) > 100:
                        lines.append("Diff excerpt limited to 100 lines.")
                else:
                    lines.append("Decoded contents match.")
            except (ValueError, plistlib.InvalidFileException, TypeError, ExpatError) as error:
                lines.append(f"Text comparison unavailable ({type(error).__name__}). See the file hashes below.")
            lines.extend(["", "</details>", ""])
        if not details_count:
            lines.append("No configuration or localization file changes.")

        lines.extend(["", "<details><summary>Full changed-file inventory</summary>", "",
                      "| Change | Path | Previous size and SHA-256 | Current size and SHA-256 |",
                      "| --- | --- | --- | --- |"])
        for status, name, old_entry, new_entry in changes:
            lines.append(f"| {status} | <code>{cell(name)}</code> | {entry_cell(old_entry)} | {entry_cell(new_entry)} |")
        lines.extend(["", "</details>", ""])
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent, prefix=".report-") as staging:
        draft = Path(staging) / path.name
        with draft.open("w", encoding="utf-8", newline="\n") as output:
            output.write("\n".join(lines))
            output.flush()
            os.fsync(output.fileno())
        draft.replace(path)


def releases_for(ipa_dir, bundle_id):
    releases = sorted((release for path in ipa_dir.glob("*.ipa")
                       if (release := read_release(path)).bundle_id == bundle_id),
                      key=lambda release: release.order)
    for old, new in zip(releases, releases[1:]):
        if old.order == new.order:
            raise ValueError(f"Multiple copies of the same version and build: {old.path.name}, {new.path.name}")
    return releases


def download_ipa(app_name, app_id, bundle_id, ipa_dir=ROOT / "ipas"):
    existing = {release.order: release for release in releases_for(ipa_dir, bundle_id)}
    ipa_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ipa_dir, prefix=".download-") as staging:
        candidate = Path(staging) / "download.ipa"
        subprocess.run(["ipatool", "download", "--app-id", app_id, "--platform", "iphone",
                        "--output", str(candidate)], check=True)
        new = read_release(candidate)
        if new.bundle_id != bundle_id:
            raise ValueError(f"Download contains {new.bundle_id}, expected {bundle_id}")
        previous = existing.get(new.order)
        if previous:
            with ZipFile(previous.path) as old_zip, ZipFile(candidate) as new_zip:
                changes = compare(manifest(old_zip, previous), manifest(new_zip, new))
                if any(component(name) != "Signing and distribution" for _, name, _, _ in changes):
                    raise ValueError(f"App contents differ for the existing version and build: {previous.path.name}")
            return previous.path
        destination = ipa_dir / f"{new.stem(app_name)}.ipa"
        if destination.exists():
            raise FileExistsError(destination)
        candidate.rename(destination)
        return destination


@contextmanager
def app_lock(ipa_dir, app_name):
    ipa_dir.mkdir(parents=True, exist_ok=True)
    lock = ipa_dir / f".{app_name}.lock"
    try:
        lock.mkdir()
    except FileExistsError as error:
        raise RuntimeError(f"Another {app_name} comparison holds {lock}") from error
    try:
        yield
    finally:
        lock.rmdir()


def main(app_name, app_id, bundle_id):
    parser = argparse.ArgumentParser(description=f"Download and compare {app_name} iPhone releases.")
    parser.add_argument("--local", action="store_true", help="Compare the two newest local IPAs without downloading.")
    parser.add_argument("--delete-old", action="store_true", help="Delete the compared older IPA after saving the report.")
    parser.add_argument("--ipa-dir", type=Path, default=ROOT / "ipas")
    parser.add_argument("--report-dir", type=Path, default=ROOT / "reports")
    args = parser.parse_args()
    try:
        with app_lock(args.ipa_dir, app_name):
            if not args.local:
                downloaded = download_ipa(app_name, app_id, bundle_id, args.ipa_dir)
                print(f"Downloaded release available at {downloaded}")
            releases = releases_for(args.ipa_dir, bundle_id)
            if len(releases) < 2:
                print(f"Need two {app_name} releases to compare ({len(releases)} available).")
                return
            old, new = releases[-2:]
            if not args.local and downloaded != new.path:
                print(f"Downloaded build is older than the local baseline {new.path.name}.")
                return
            report_path = args.report_dir / f"{old.stem(app_name)}__to__{new.stem(app_name)}.md"
            if not args.local and any(args.report_dir.glob(f"{app_name}_*__to__{new.stem(app_name)}.md")):
                print(f"A report already exists for {new.stem(app_name)}. Use --local to review the local pair again.")
                return
            inputs = (old.path, new.path)
            identities = tuple(map(archive_identity, inputs))
            write_report(old, new, app_name, report_path)
            print(f"Saved report to {report_path}")
            if args.delete_old:
                if identities != tuple(map(archive_identity, inputs)):
                    raise RuntimeError("An IPA changed during the comparison. Rerun before deleting the older IPA.")
                old.path.unlink()
                print(f"Deleted older IPA {old.path}")
    except (OSError, ValueError, RuntimeError, BadZipFile, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{app_name}: {error}\n")

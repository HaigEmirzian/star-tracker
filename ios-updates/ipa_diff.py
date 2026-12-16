"""Download and compare App Store IPAs using only the Python standard library."""

import argparse
from collections import Counter, defaultdict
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
from shutil import copyfileobj
import subprocess
import tempfile
from urllib.parse import quote
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile

from compiled_strings import binary_strings, hermes_strings, native_strings


ROOT = Path(__file__).resolve().parent
BLOCK_SIZE = 1024 * 1024
IPA_PLATFORMS = {
    "iphone": ("iPhone", "iPhoneOS", 1),
    "ipad": ("iPad", "iPhoneOS", 2),
    "watchos": ("Apple Watch", "WatchOS", 4),
    "visionos": ("Apple Vision Pro", "XROS", 7),
    "appletv": ("Apple TV", "AppleTVOS", 3),
}
BUNDLE_SUFFIXES = (".app", ".appex", ".bundle", ".framework")
TEXT_SUFFIXES = {".json", ".plist", ".strings", ".stringsdict", ".xcprivacy"}
PREVIEW_IMAGES = {".apng", ".avif", ".bmp", ".gif", ".ico", ".jpeg", ".jpg", ".png", ".svg", ".webp"}
IMAGE_SUFFIXES = PREVIEW_IMAGES | {".heic", ".heif", ".tif", ".tiff"}
PREVIEW_VIDEOS = {".m4v", ".mov", ".mp4", ".webm"}
VIDEO_SUFFIXES = PREVIEW_VIDEOS | {".avi", ".mkv", ".mpeg", ".mpg"}
MEDIA_SUFFIXES = IMAGE_SUFFIXES | VIDEO_SUFFIXES
ASSET_SUFFIXES = MEDIA_SUFFIXES | {".car", ".pak"}
MEDIA_PREVIEW_LIMIT = 12
COMPILED_STRING_LIMIT = 6
ENDPOINT_REFERENCE_LIMIT = 16
BUILD_OS_KEY = "BuildMachineOSBuild"
BUILD_FIELDS = {BUILD_OS_KEY, "CFBundleShortVersionString", "CFBundleVersion", "GITHash", "TSLA_BUILT_TIME"}
TEXT_ERRORS = (ValueError, plistlib.InvalidFileException, TypeError, ExpatError)
STRINGS_TRIVIA = r"(?:\s|//[^\r\n]*|/\*[\s\S]*?\*/)*"
STRINGS_CHARACTERS = r'(?:[^"\\]|\\[\s\S])*'
STRINGS_TRIVIA_PATTERN = re.compile(STRINGS_TRIVIA)
STRINGS_ENTRY_PATTERN = re.compile(
    rf'"(?P<key>{STRINGS_CHARACTERS})"{STRINGS_TRIVIA}'
    rf'(?:={STRINGS_TRIVIA}"{STRINGS_CHARACTERS}"{STRINGS_TRIVIA})?;'
)
STRINGS_ESCAPE_PATTERN = re.compile(r"\\(?:[Uu]([0-9a-fA-F]{4})|([0-7]{1,3})|(\r\n|[\s\S]))")
STRINGS_ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "a": "\a",
                   "v": "\v", "\n": "", "\r": "", "\r\n": ""}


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
    supported_platforms: tuple = ()
    device_families: tuple = ()
    companion_bundle_id: str = ""
    executable: str = ""

    @property
    def order(self):
        return number_parts(self.version), number_parts(self.build)

    def stem(self, app_name):
        return f"{app_name}_{self.version}_b{self.build}"

    def matches(self, bundle_id, platform):
        _, supported, family = IPA_PLATFORMS[platform]
        same_app = self.bundle_id == bundle_id or (
            platform == "watchos" and self.companion_bundle_id == bundle_id)
        return (same_app and
                (not self.supported_platforms or supported in self.supported_platforms) and
                (not self.device_families or family in self.device_families))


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
    return Release(path, bundle_id, version, build, matches[0].removesuffix("Info.plist"),
                   tuple(info.get("CFBundleSupportedPlatforms", ())), tuple(info.get("UIDeviceFamily", ())),
                   info.get("WKCompanionAppBundleIdentifier", ""),
                   info.get("CFBundleExecutable") or "")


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
        if part.endswith(BUNDLE_SUFFIXES):
            return "/".join(parts[1:index + 1])
    return "Main app"


def package_bundles(files):
    return {str(parent.relative_to("App"))
            for path in files if component(path) != "Signing and distribution"
            for parent in PurePosixPath(path).parents if parent.suffix in BUNDLE_SUFFIXES}


def compare(before, after):
    for path in sorted(before.keys() | after.keys()):
        old, new = before.get(path), after.get(path)
        if old is None:
            yield "Added", path, old, new
        elif new is None:
            yield "Removed", path, old, new
        elif old.digest != new.digest:
            yield "Modified", path, old, new


def small_file(archive, entry):
    if entry.size > BLOCK_SIZE:
        raise ValueError("file exceeds the 1 MiB text diff limit")
    return archive.read(entry.name)


def decode_strings_text(data):
    encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    return data.decode(encoding)


def decode_strings_escape(match):
    unicode_hex, octal, character = match.groups()
    if unicode_hex is not None:
        return chr(int(unicode_hex, 16))
    if octal is not None:
        return chr(int(octal, 8))
    return STRINGS_ESCAPES.get(character, character)


def strings_keys(archive, entry):
    if entry is None:
        return set()
    data = small_file(archive, entry)
    try:
        value = plistlib.loads(data)
    except plistlib.InvalidFileException:
        text = decode_strings_text(data)
    else:
        if not isinstance(value, dict):
            raise ValueError("expected a string table dictionary")
        return set(value)

    keys = set()
    position = STRINGS_TRIVIA_PATTERN.match(text).end()
    while position < len(text):
        match = STRINGS_ENTRY_PATTERN.match(text, position)
        if match is None:
            raise ValueError("invalid plaintext string table entry")
        key = STRINGS_ESCAPE_PATTERN.sub(decode_strings_escape, match["key"])
        # Apple Unicode escapes can represent supplementary characters as surrogate pairs.
        keys.add(key.encode("utf-16le", errors="surrogatepass").decode("utf-16le", errors="replace"))
        position = STRINGS_TRIVIA_PATTERN.match(text, match.end()).end()
    return keys


def readable(archive, entry, suffix):
    if entry is None:
        return []
    data = small_file(archive, entry)
    if suffix in {".plist", ".stringsdict", ".xcprivacy"} or data.startswith(b"bplist00"):
        value = pformat(plistlib.loads(data), sort_dicts=True, width=100)
    elif suffix == ".json":
        value = json.dumps(json.loads(data), indent=2, sort_keys=True, ensure_ascii=False)
    else:
        try:
            value = pformat(plistlib.loads(data), sort_dicts=True, width=100)
        except plistlib.InvalidFileException:
            value = decode_strings_text(data)
    return value.splitlines()


def cell(value):
    return escape(str(value)).replace("|", "&#124;").replace("\r", "\\r").replace("\n", "\\n")


def entry_cell(entry):
    return f"{entry.size:,} B · <code>{entry.digest}</code>" if entry else ""


def codes(items):
    return ", ".join(f"<code>{cell(item)}</code>" for item in items)


def changed_keys(old, new):
    return {key for key in old.keys() | new.keys()
            if key not in old or key not in new or old[key] != new[key]
            or type(old[key]) is not type(new[key])}


def scan_plists(previous, current, changes):
    build_os = defaultdict(list)
    app_info = ({}, {})
    for status, path, old_entry, new_entry in changes:
        if status != "Modified" or not path.lower().endswith(".plist"):
            continue
        if component(path) == "Signing and distribution":
            continue
        try:
            old = plistlib.loads(small_file(previous, old_entry))
            new = plistlib.loads(small_file(current, new_entry))
        except TEXT_ERRORS:
            continue
        if not isinstance(old, dict) or not isinstance(new, dict):
            continue
        if path == "App/Info.plist":
            app_info = old, new
        old_fields = {key: value for key, value in old.items() if key != BUILD_OS_KEY}
        new_fields = {key: value for key, value in new.items() if key != BUILD_OS_KEY}
        if (BUILD_OS_KEY in changed_keys(old, new) and
                plistlib.dumps(old_fields, fmt=plistlib.FMT_BINARY) ==
                plistlib.dumps(new_fields, fmt=plistlib.FMT_BINARY)):
            transition = (old.get(BUILD_OS_KEY, "(absent)"), new.get(BUILD_OS_KEY, "(absent)"))
            build_os[tuple(map(str, transition))].append(path)
    return app_info, build_os


def english_string_additions(previous, current, changes):
    keys = defaultdict(set)
    for status, path, old_entry, new_entry in changes:
        file = PurePosixPath(path)
        if (status == "Removed" or file.suffix.lower() != ".strings" or
                file.parent.name not in {"en.lproj", "en-US.lproj", "English.lproj"}):
            continue
        try:
            new = strings_keys(current, new_entry)
            old = strings_keys(previous, old_entry)
        except TEXT_ERRORS:
            continue
        for key in new - old:
            keys[key.split("_", 1)[0]].add(key)
    return keys


def config_summary(key, old, new):
    if key not in new:
        return f"{codes([key])} removed"
    if key not in old:
        return f"{codes([key])} added"
    before, after = old[key], new[key]
    if (isinstance(before, list) and isinstance(after, list) and
            all(isinstance(value, str) for value in before + after)):
        added = sorted(set(after) - set(before))
        removed = sorted(set(before) - set(after))
        edits = [*(f"+{value}" for value in added), *(f"−{value}" for value in removed)]
        if 0 < len(edits) <= 5 and all(len(value) <= 40 for value in edits):
            return f"{codes([key])} ({codes(edits)})"
    return f"{codes([key])} changed"


def brief(previous, current, changes, app_info, build_os, old_bundles, new_bundles, counts):
    lines = ["## Highlights", ""]
    old_info, new_info = app_info
    old_exe, new_exe = (info.get("CFBundleExecutable") for info in app_info)
    if old_exe and new_exe and old_exe != new_exe:
        lines.append(f"- **Main executable changed name.** {codes([old_exe])} → {codes([new_exe])}.")
    for label, bundles in (("Added components", new_bundles - old_bundles),
                           ("Removed components", old_bundles - new_bundles)):
        if bundles:
            lines.append(f"- **{label}.** {codes(sorted(bundles))}.")

    config = sorted((key for key in changed_keys(old_info, new_info) - BUILD_FIELDS
                     if key != "CFBundleExecutable" and not key.startswith("DT")),
                    key=lambda key: (key.startswith("NS") and key in old_info and key in new_info, key))
    if config:
        fields = [config_summary(key, old_info, new_info) for key in config[:5]]
        remaining = f" and {len(config) - 5} other keys" if len(config) > 5 else ""
        lines.append(f"- **Main app configuration.** {', '.join(fields)}{remaining}. See <code>App/Info.plist</code>.")

    translations = english_string_additions(previous, current, changes)
    if translations:
        lines.append("- **New English string keys.**")
        groups = sorted(translations.items(), key=lambda item: (-len(item[1]), item[0]))[:3]
        for prefix, keys in groups:
            lines.append(f"  - {len(keys):,} under {codes([prefix])}, "
                         f"including {codes(sorted(keys)[:3])}.")

    assets = defaultdict(list)
    for status, name, _, _ in changes:
        file = PurePosixPath(name)
        if status == "Added" and file.suffix.lower() in ASSET_SUFFIXES and component(name) != "Signing and distribution":
            assets[str(file.parent)].append(file.name)
    if assets:
        lines.extend(["- **New asset groups.**"])
        for directory, files in sorted(assets.items(), key=lambda item: (-len(item[1]), item[0]))[:4]:
            count = len(files)
            noun = "file" if count == 1 else "files"
            lines.append(f"  - {codes([directory])} · {count:,} {noun}, including {codes(sorted(files)[:2])}.")

    binaries = [name for status, name, _, _ in changes if status == "Modified"
                and name in {f"App/{new_exe}", "App/main.jsbundle"}]
    if binaries:
        lines.append(f"- **Binary contents changed.** {codes(binaries)}. See the file inventory for hashes.")
    if len(lines) == 2:
        lines.append("See the component summary and file inventory for this comparison.")

    noise_count = sum(map(len, build_os.values()))
    signing_count = sum(count for (group, _), count in counts.items() if group == "Signing and distribution")
    lines.extend(["", f"**Build and packaging changes.** Plists changed only in `{BUILD_OS_KEY}`: "
                  f"{noise_count:,}. Signing and distribution files changed: {signing_count:,}.", ""])
    return lines


def compiled_string_highlights(previous, current, before, after, old, new):
    lines = []
    references = []
    binaries = (
        ("Compiled Hermes bundle", "App/main.jsbundle", "App/main.jsbundle", hermes_strings),
        ("Main native executable", f"App/{old.executable}", f"App/{new.executable}", native_strings),
    )
    for label, old_path, new_path, read_strings in binaries:
        old_entry, new_entry = before.get(old_path), after.get(new_path)
        if old_entry == new_entry or (old_entry and new_entry and old_entry.digest == new_entry.digest):
            continue
        path = codes([new_path if new_entry else old_path])
        try:
            previous_strings, old_references = binary_strings(previous, old_entry, read_strings)
            current_strings, new_references = binary_strings(current, new_entry, read_strings)
        except ValueError as error:
            lines.append(f"- **{label}** · {path}. String comparison unavailable ({error}).")
            continue

        references.append((label, path, old_references, new_references))
        lines.append(f"- **{label}** · {path}")
        for direction, source, other in (("Added", current_strings, previous_strings),
                                         ("Removed", previous_strings, current_strings)):
            candidates = sorted(source.keys() - other.keys(),
                                key=lambda value: (-source[value], value.casefold(), value))
            examples = codes(candidates[:COMPILED_STRING_LIMIT])
            label_text = f" · {examples}" if examples else ""
            lines.append(f"  - **{direction}** · {len(candidates):,} matching strings{label_text}")
    if not lines:
        return []
    return ["### Compiled string highlights", "",
            "Selected labels and identifiers matched by a feature-word filter. These are clues about the build.",
            "", *lines, "", *endpoint_reference_highlights(references)]


def endpoint_reference_highlights(references):
    lines = ["### Endpoint references", "",
             "Literal URLs and paths show text in the bundle. Constants and action identifiers describe intent.",
             "", "The comparison uses static strings and does not verify network calls.", ""]
    for label, path, old_references, new_references in references:
        groups = []
        for category in ("Literal URLs", "Literal paths", "Named constants", "Action identifiers"):
            removed = old_references.get(category, set()) - new_references.get(category, set())
            added = new_references.get(category, set()) - old_references.get(category, set())
            if added or removed:
                groups.append(f"  - **{category}**")
                for direction, values in (("Added", added), ("Removed", removed)):
                    shown = sorted(values)
                    examples = codes(shown[:ENDPOINT_REFERENCE_LIMIT])
                    if len(shown) > ENDPOINT_REFERENCE_LIMIT:
                        examples += f" · {len(shown) - ENDPOINT_REFERENCE_LIMIT:,} more"
                    detail = f" · {examples}" if examples else ""
                    groups.append(f"    - **{direction}** · {len(shown):,}{detail}")
        if groups:
            lines.extend([f"- **{label}** · {path}", *groups])
    if not references:
        lines.append("No changed binary could be compared for endpoint references.")
    elif len(lines) == 6:
        lines.append("No changed endpoint references matched the filter in the readable binary data.")
    return [*lines, ""]


def preview_images(groups):
    selected = []
    seen = set()
    candidates = []
    for files in groups.values():
        variants = {}
        for path, url in files:
            match = re.fullmatch(r"(.*)@([1-9][0-9]*)x", path.stem)
            stem, scale = (match[1], int(match[2])) if match else (path.stem, 1)
            suffix = path.suffix.lower()
            if suffix not in PREVIEW_IMAGES:
                continue
            key = stem, suffix
            if key not in variants or scale > variants[key][0]:
                variants[key] = (scale, path, url)
        candidates.append(iter(variants.values()))
    while candidates and len(selected) < MEDIA_PREVIEW_LIMIT:
        active = []
        for choices in candidates:
            choice = next(choices, None)
            if choice is None:
                continue
            active.append(choices)
            _, path, url = choice
            if url not in seen:
                selected.append((path, url))
                seen.add(url)
            if len(selected) == MEDIA_PREVIEW_LIMIT:
                break
        candidates = active
    return selected


def added_media(current, changes, report_path):
    entries = [(PurePosixPath(name), entry) for status, name, _, entry in changes
               if status == "Added" and PurePosixPath(name).suffix.lower() in MEDIA_SUFFIXES
               and component(name) != "Signing and distribution"]
    if not entries:
        return []

    directory = report_path.with_name(report_path.stem + "_media")
    directory.mkdir(parents=True, exist_ok=True)
    groups = defaultdict(list)
    with tempfile.TemporaryDirectory(dir=directory, prefix=".asset-") as staging:
        draft = Path(staging) / "asset"
        for path, entry in entries:
            filename = entry.digest + path.suffix.lower()
            target = directory / filename
            if not target.exists() or target.stat().st_size != entry.size:
                with current.open(entry.name) as source, draft.open("wb") as destination:
                    copyfileobj(source, destination, BLOCK_SIZE)
                draft.replace(target)
            url = f"{quote(directory.name)}/{filename}"
            groups[path.parent].append((path, url))

    videos = [(path, url) for files in groups.values() for path, url in files
              if path.suffix.lower() in VIDEO_SUFFIXES]
    animated = sum(path.suffix.lower() in {".apng", ".gif"} for path, _ in entries)
    lines = ["### Added media", "",
             f"**{len(entries) - len(videos):,} image files** · **{animated:,} GIF or APNG files** (included in the image count) "
             f"· **{len(videos):,} videos**", ""]
    images = preview_images(groups)
    if images:
        lines.extend(["Select an image to open the original. The previews show one size per artwork.", ""])
        for row in range(0, len(images), 3):
            cells = []
            for path, url in images[row:row + 3]:
                name = cell(path.name)
                cells.append(f'<td><a href="{url}"><img src="{url}" alt="{name}" width="200" '
                             f'loading="lazy"></a><br><code>{name}</code></td>')
            lines.append("<table><tr>" + "".join(cells) + "</tr></table>")
        lines.append("")
    for path, url in videos[:MEDIA_PREVIEW_LIMIT]:
        if path.suffix.lower() in PREVIEW_VIDEOS:
            lines.extend([f'<video src="{url}" width="320" controls preload="none"></video>', ""])
        lines.append(f"- [Open video]({url}) · {codes([path.name])}")

    lines.extend(["", "<details><summary>All added media files</summary>", ""])
    for parent, files in groups.items():
        lines.extend([f"**{codes([parent])}**", ""])
        lines.extend(f"- [Open original]({url}) · {codes([path.name])}" for path, url in files)
        lines.append("")
    lines.extend(["</details>", ""])
    return lines


def archive_identity(path):
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns


def write_report(old, new, app_name, path, platform="iphone"):
    with ZipFile(old.path) as previous, ZipFile(new.path) as current:
        before, after = manifest(previous, old), manifest(current, new)
        changes = list(compare(before, after))
        counts = Counter((component(name), status) for status, name, _, _ in changes)
        groups = {group for group, _ in counts}
        old_bundles, new_bundles = package_bundles(before), package_bundles(after)
        app_info, build_os = scan_plists(previous, current, changes)
        grouped_plists = {name for names in build_os.values() for name in names}
        lines = [
            f"# {app_name} {old.version} (build {old.build}) → {new.version} (build {new.build})",
            "", f"Bundle ID <code>{cell(new.bundle_id)}</code>", "",
            f"App Store platform **{IPA_PLATFORMS[platform][0]}**", "",
            f"Compared {len(before):,} files with {len(after):,} files.", "",
        ]
        lines.extend(brief(previous, current, changes, app_info, build_os, old_bundles, new_bundles, counts))
        lines.extend(compiled_string_highlights(previous, current, before, after, old, new))
        lines.extend(added_media(current, changes, path))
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
            if (suffix not in TEXT_SUFFIXES or name in grouped_plists or
                    component(name) == "Signing and distribution"):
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
            except TEXT_ERRORS as error:
                lines.append(f"Text comparison unavailable ({type(error).__name__}). See the file hashes below.")
            lines.extend(["", "</details>", ""])
        if not details_count:
            lines.append("No individual configuration or localization changes to show here.")
        for (old_os, new_os), names in sorted(build_os.items()):
            noun = "plist" if len(names) == 1 else "plists"
            lines.extend(["", f"<details><summary>{len(names):,} {noun} · {BUILD_OS_KEY} only · "
                          f"{cell(old_os)} → {cell(new_os)}</summary>", ""])
            lines.extend(f"- {codes([name])}" for name in names)
            lines.extend(["", "</details>", ""])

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


def releases_for(ipa_dir, bundle_id, platform="iphone"):
    releases = sorted((release for path in ipa_dir.glob("*.ipa")
                       if (release := read_release(path)).matches(bundle_id, platform)),
                      key=lambda release: release.order)
    for old, new in zip(releases, releases[1:]):
        if old.order == new.order:
            raise ValueError(f"Multiple copies of the same version and build: {old.path.name}, {new.path.name}")
    return releases


def download_ipa(app_name, app_id, bundle_id, ipa_dir=ROOT / "ipas", platform="iphone"):
    existing = {release.order: release for release in releases_for(ipa_dir, bundle_id, platform)}
    ipa_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ipa_dir, prefix=".download-") as staging:
        candidate = Path(staging) / "download.ipa"
        subprocess.run(["ipatool", "download", "--app-id", app_id, "--platform", platform,
                        "--output", str(candidate)], check=True)
        new = read_release(candidate)
        if not new.matches(bundle_id, platform):
            raise ValueError(f"Download does not match {app_name} for {IPA_PLATFORMS[platform][0]}")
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
    parser = argparse.ArgumentParser(description=f"Download and compare {app_name} App Store IPAs.")
    parser.add_argument("--platform", choices=IPA_PLATFORMS, default="iphone",
                        help="App Store platform. Non-iPhone IPAs and reports use platform subdirectories.")
    parser.add_argument("--local", action="store_true", help="Compare the two newest local IPAs without downloading.")
    parser.add_argument("--delete-old", action="store_true", help="Delete the compared older IPA after saving the report.")
    parser.add_argument("--ipa-dir", type=Path, default=ROOT / "ipas")
    parser.add_argument("--report-dir", type=Path, default=ROOT / "reports")
    args = parser.parse_args()
    platform = args.platform
    if platform != "iphone":
        args.ipa_dir /= platform
        args.report_dir /= platform
    try:
        with app_lock(args.ipa_dir, app_name):
            if not args.local:
                downloaded = download_ipa(app_name, app_id, bundle_id, args.ipa_dir, platform)
                print(f"Downloaded release available at {downloaded}")
            releases = releases_for(args.ipa_dir, bundle_id, platform)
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
            write_report(old, new, app_name, report_path, platform)
            print(f"Saved report to {report_path}")
            if args.delete_old:
                if identities != tuple(map(archive_identity, inputs)):
                    raise RuntimeError("An IPA changed during the comparison. Rerun before deleting the older IPA.")
                old.path.unlink()
                print(f"Deleted older IPA {old.path}")
    except (OSError, ValueError, RuntimeError, BadZipFile, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{app_name}: {error}\n")

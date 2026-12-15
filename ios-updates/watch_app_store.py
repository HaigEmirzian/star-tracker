"""Check one App Store app and platform for new IPA builds."""

import argparse
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
from zipfile import BadZipFile, ZipFile

from ipa_diff import IPA_PLATFORMS, read_release, write_report
import robotaxi_app_version_diff as robotaxi
import tesla_app_version_diff as tesla


APPS = {app.APP_NAME: app for app in (tesla, robotaxi)}


class PlatformUnavailable(RuntimeError):
    """Apple does not offer a standalone IPA on this platform."""


def json_messages(output):
    for line in reversed(output.splitlines()):
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(message, dict):
            yield message


def ipatool(command, app, platform, *options):
    passphrase = os.environ.get("IPATOOL_KEYCHAIN_PASSPHRASE")
    if not passphrase:
        raise ValueError("Set IPATOOL_KEYCHAIN_PASSPHRASE before checking the App Store.")
    result = subprocess.run(
        ["ipatool", command, "--app-id", app.APP_ID, "--platform", platform, *options,
         "--non-interactive", "--keychain-passphrase", passphrase, "--format", "json"],
        capture_output=True, text=True, timeout=600,
    )
    if result.returncode:
        if platform not in {"iphone", "ipad"} and "--external-version-id" not in options:
            _, expected, _ = IPA_PLATFORMS[platform]
            unavailable = ("platform version lookup returned no app", "platform version lookup returned no offers",
                           f"downloaded package does not declare {expected} support")
            if any(str(message.get("error", "")).endswith(unavailable)
                   for message in json_messages(result.stdout + "\n" + result.stderr)):
                raise PlatformUnavailable
        # ipatool diagnostics can contain account or download credentials.
        raise RuntimeError(f"ipatool {command} failed for {app.APP_NAME}. Check the saved App Store session, "
                           "app license, and runner access to Apple.")
    return result.stdout


def version_ids(value):
    if not isinstance(value, list) or not value or any(not str(item).isascii() or not str(item).isdecimal()
                                                       for item in value):
        raise ValueError("App Store response has no usable version history.")
    return sorted({int(item) for item in value})


def list_versions(app, platform):
    for result in json_messages(ipatool("list-versions", app, platform)):
        if result.get("success") and "externalVersionIdentifiers" in result:
            return version_ids(result["externalVersionIdentifiers"])
    raise ValueError("ipatool did not return App Store version identifiers.")


def download_release(app, destination, platform, external_id=None):
    version = ("--external-version-id", str(external_id)) if external_id is not None else ()
    ipatool("download", app, platform, *version, "--output", str(destination))
    release = read_release(destination)
    with ZipFile(destination) as archive:
        metadata = plistlib.loads(archive.read("iTunesMetadata.plist"))
    actual_id = version_ids([metadata.get("softwareVersionExternalIdentifier")])[0]
    if not release.matches(app.BUNDLE_ID, platform) or (external_id is not None and actual_id != external_id):
        raise ValueError("Downloaded IPA does not match the requested app and build.")
    return release, actual_id


def report_pair(app, platform, old, new, report_dir):
    name = app.APP_NAME
    report = report_dir / f"{old.stem(name)}__to__{new.stem(name)}.md"
    write_report(old, new, name, report, platform)
    print(f"{name} ({platform}): {old.version} ({old.build}) → {new.version} ({new.build}).")


def first_comparison(app, platform, history, current, current_id, work, report_dir):
    for external_id in reversed(history[:history.index(current_id)]):
        previous, _ = download_release(app, work / f"{external_id}.ipa", platform, external_id)
        if previous.order < current.order:
            report_pair(app, platform, previous, current, report_dir)
            return
        previous.path.unlink()
    print(f"{app.APP_NAME} ({platform}): recorded {current.version} ({current.build}) as the first distinct build.")


def check_app(app, state_path, report_dir, platform="iphone"):
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    previous_id = state.get("current_id")
    baseline_id = state.get("baseline_id", previous_id)
    history = list_versions(app, platform)
    if history == state.get("history") and previous_id == history[-1]:
        print(f"{app.APP_NAME} ({platform}): no new App Store build IDs.")
        return

    with tempfile.TemporaryDirectory(prefix="ipa-watch-") as folder:
        work = Path(folder)
        current, current_id = download_release(app, work / "current.ipa", platform)
        if current_id not in history:
            raise ValueError("App Store history changed during the check. Retry the comparison.")
        if previous_id is not None and current_id < previous_id:
            print(f"{app.APP_NAME} ({platform}): the App Store is serving an earlier ID. Keeping the last checkpoint.")
            return
        if current_id != history[-1]:
            print(f"{app.APP_NAME} ({platform}): Apple lists a newer ID than it serves. The next check will retry.")
        if previous_id not in history or baseline_id not in history:
            first_comparison(app, platform, history, current, current_id, work, report_dir)
            baseline, baseline_id = current, current_id
        elif current_id == previous_id:
            state["history"] = history
            state_path.write_text(json.dumps(state), encoding="utf-8")
            return
        else:
            baseline, _ = download_release(app, work / f"{baseline_id}.ipa", platform, baseline_id)
            for external_id in history[history.index(previous_id) + 1:history.index(current_id) + 1]:
                candidate = current
                if external_id != current_id:
                    candidate, _ = download_release(app, work / f"{external_id}.ipa", platform, external_id)
                # New Store IDs can point to the same or an older version and build.
                if candidate.order < baseline.order:
                    candidate.path.unlink()
                    continue
                if candidate.order > baseline.order:
                    report_pair(app, platform, baseline, candidate, report_dir)
                baseline.path.unlink()
                baseline, baseline_id = candidate, external_id

    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps({"history": history, "build": [baseline.version, baseline.build],
                                     "current_id": current_id, "baseline_id": baseline_id}), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", choices=APPS)
    parser.add_argument("--platform", choices=IPA_PLATFORMS, default="iphone")
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--report-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        check_app(APPS[args.app], args.state, args.report_dir, args.platform)
    except PlatformUnavailable:
        print(f"{args.app} ({args.platform}): Apple does not offer a standalone IPA for this platform.")
    except subprocess.TimeoutExpired:
        parser.exit(1, "ipatool timed out while contacting the App Store.\n")
    except (BadZipFile, OSError, RuntimeError, ValueError, plistlib.InvalidFileException) as error:
        parser.exit(1, f"{args.app}: {error}\n")


if __name__ == "__main__":
    main()

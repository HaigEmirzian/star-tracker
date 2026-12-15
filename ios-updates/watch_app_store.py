"""Check one App Store app and report the newest pair of distinct releases."""

import argparse
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
from zipfile import BadZipFile, ZipFile

from ipa_diff import read_release, write_report
import robotaxi_app_version_diff as robotaxi
import tesla_app_version_diff as tesla


APPS = {app.APP_NAME: app for app in (tesla, robotaxi)}


def ipatool(command, app, *options):
    passphrase = os.environ.get("IPATOOL_KEYCHAIN_PASSPHRASE")
    if not passphrase:
        raise ValueError("Set IPATOOL_KEYCHAIN_PASSPHRASE before checking the App Store.")
    result = subprocess.run(
        ["ipatool", command, "--app-id", app.APP_ID, "--platform", "iphone", *options,
         "--non-interactive", "--keychain-passphrase", passphrase, "--format", "json"],
        capture_output=True, text=True, timeout=600,
    )
    if result.returncode:
        # ipatool diagnostics can contain account or download credentials.
        raise RuntimeError(f"ipatool {command} failed for {app.APP_NAME}. Check the saved App Store session, "
                           "app license, and runner access to Apple.")
    return result.stdout


def version_ids(value):
    if not isinstance(value, list) or not value or any(not str(item).isascii() or not str(item).isdecimal()
                                                       for item in value):
        raise ValueError("App Store response has no usable version history.")
    return sorted({int(item) for item in value})


def list_versions(app):
    output = ipatool("list-versions", app)
    for line in reversed(output.splitlines()):
        try:
            result = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(result, dict) and result.get("success") and "externalVersionIdentifiers" in result:
            return version_ids(result["externalVersionIdentifiers"])
    raise ValueError("ipatool did not return App Store version identifiers.")


def download_release(app, destination, external_id=None):
    version = ("--external-version-id", str(external_id)) if external_id is not None else ()
    ipatool("download", app, *version, "--output", str(destination))
    release = read_release(destination)
    with ZipFile(destination) as archive:
        metadata = plistlib.loads(archive.read("iTunesMetadata.plist"))
    actual_id = version_ids([metadata.get("softwareVersionExternalIdentifier")])[0]
    if release.bundle_id != app.BUNDLE_ID or (external_id is not None and actual_id != external_id):
        raise ValueError("Downloaded IPA does not match the requested app and build.")
    return release, actual_id


def check_app(app, state_path, report_dir):
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    history = list_versions(app)
    if history == state.get("history") and state.get("current_id") == history[-1]:
        print(f"{app.APP_NAME}: no new App Store build IDs.")
        return

    with tempfile.TemporaryDirectory(prefix="ipa-watch-") as folder:
        work = Path(folder)
        new, current_id = download_release(app, work / "current.ipa")
        build = [new.version, new.build]
        if current_id not in history:
            raise ValueError("App Store history changed during the check. Retry the comparison.")
        if current_id != history[-1]:
            print(f"{app.APP_NAME}: the App Store lists a newer ID than it currently serves. The next check will retry.")
        if build != state.get("build"):
            # Multiple Store IDs can point to the exact same version and build.
            for external_id in reversed(history[:history.index(current_id)]):
                old_path = work / "previous.ipa"
                old, _ = download_release(app, old_path, external_id)
                if old.order < new.order:
                    report = report_dir / f"{old.stem(app.APP_NAME)}__to__{new.stem(app.APP_NAME)}.md"
                    write_report(old, new, app.APP_NAME, report)
                    print(f"{app.APP_NAME}: {old.version} ({old.build}) → {new.version} ({new.build}).")
                    break
                old_path.unlink()
            else:
                print(f"{app.APP_NAME}: recorded {new.version} ({new.build}) as the first distinct build.")
        else:
            print(f"{app.APP_NAME}: App Store IDs changed. The available version and build are still "
                  f"{new.version} ({new.build}).")

    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps({"history": history, "build": build, "current_id": current_id}),
                          encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", choices=APPS)
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--report-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        check_app(APPS[args.app], args.state, args.report_dir)
    except subprocess.TimeoutExpired:
        parser.exit(1, "ipatool timed out while contacting the App Store.\n")
    except (BadZipFile, OSError, RuntimeError, ValueError, plistlib.InvalidFileException) as error:
        parser.exit(1, f"{args.app}: {error}\n")


if __name__ == "__main__":
    main()

"""Track the public US App Store version of one app."""

import argparse
import json
import os
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import urlopen

import robotaxi_app_version_diff as robotaxi
import tesla_app_version_diff as tesla


APPS = {app.APP_NAME: app for app in (tesla, robotaxi)}
VERSION = re.compile(r"[0-9]+(?:\.[0-9]+){0,2}")


def fetch_version(app):
    query = urlencode({"id": app.APP_ID, "country": "us", "entity": "software"})
    with urlopen(f"https://itunes.apple.com/lookup?{query}", timeout=30) as response:
        listing = json.load(response)
    results = listing.get("results", []) if isinstance(listing, dict) else []
    for result in results:
        if str(result.get("trackId")) == app.APP_ID and result.get("bundleId") == app.BUNDLE_ID:
            version = result.get("version")
            if isinstance(version, str) and VERSION.fullmatch(version):
                return version
    raise ValueError(f"No valid US App Store version was returned for {app.APP_NAME}.")


def version_order(version):
    parts = [int(part) for part in version.split(".")]
    return tuple(parts + [0] * (3 - len(parts)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", choices=APPS)
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args()

    try:
        current = fetch_version(APPS[args.app])
        previous = args.state.read_text(encoding="utf-8").strip() if args.state.exists() else ""
        if not VERSION.fullmatch(previous):
            print(f"**{args.app} {current}** — first observed version.")
        elif previous == current:
            print(f"**{args.app} {current}** — unchanged.")
            return
        elif version_order(current) > version_order(previous):
            print(f"**{args.app} {current}** — new version (previously {previous}).")
        else:
            print(f"**{args.app} {current}** — listing changed from {previous}.")

        args.state.parent.mkdir(parents=True, exist_ok=True)
        args.state.write_text(f"{current}\n", encoding="utf-8")
        if output := os.environ.get("GITHUB_OUTPUT"):
            with Path(output).open("a", encoding="utf-8") as stream:
                stream.write("updated=true\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"{args.app}: {error}\n")


if __name__ == "__main__":
    main()

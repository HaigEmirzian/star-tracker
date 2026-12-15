"""Tesla entry point for the shared iPhone IPA comparison."""

from pathlib import Path

from ipa_diff import fetch_app_ipa, lookup_app_version, main


APP_NAME = "Tesla"
APP_ID = "582007913"
BUNDLE_ID = "com.teslamotors.TeslaApp"


def get_app_version() -> str:
    return lookup_app_version(APP_NAME, APP_ID, bundle_id=BUNDLE_ID)


def fetch_ipa() -> Path:
    return fetch_app_ipa(APP_NAME, APP_ID, BUNDLE_ID)


if __name__ == "__main__":
    main(APP_NAME, APP_ID, BUNDLE_ID)

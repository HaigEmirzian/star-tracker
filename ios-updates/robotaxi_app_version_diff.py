import json
from pathlib import Path
import subprocess

from ipa_diff import app_lock, download_ipa, main


APP_NAME = "Robotaxi"
APP_ID = "6744257048"
BUNDLE_ID = "com.tesla.riders"

def get_app_version() -> str:
    """Return the current Tesla Robotaxi iOS version in the US App Store."""
    url = f"https://itunes.apple.com/lookup?id={APP_ID}&country=us"
    response = subprocess.check_output(
        ["curl", "-qfsS", "--max-time", "15", url],
        text=True,
    )
    for app in json.loads(response).get("results", []):
        if app.get("trackId") == int(APP_ID) and app.get("version"):
            return app["version"]
    raise ValueError("Apple's lookup did not return a Tesla Robotaxi app version.")


def fetch_ipa() -> Path:
    ipa_dir = Path(__file__).resolve().parent / "ipas"
    with app_lock(ipa_dir, APP_NAME):
        return download_ipa(APP_NAME, APP_ID, BUNDLE_ID, ipa_dir)


if __name__ == "__main__":
    main(APP_NAME, APP_ID, BUNDLE_ID)

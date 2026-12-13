import json
from pathlib import Path
import subprocess


def get_app_version() -> str:
    """Return the current Tesla Robotaxi iOS version in the US App Store."""
    url = "https://itunes.apple.com/lookup?id=6744257048&country=us"
    response = subprocess.check_output(
        ["curl", "-qfsS", "--max-time", "15", url],
        text=True,
    )
    for app in json.loads(response).get("results", []):
        if app.get("trackId") == 6744257048 and app.get("version"):
            return app["version"]
    raise ValueError("Apple's lookup did not return a Tesla Robotaxi app version.")


def fetch_ipa() -> Path:
    output = Path(__file__).resolve().parent / "ipas" / "Robotaxi.ipa"
    output.parent.mkdir(parents=True, exist_ok=True)

    subprocess.run(
        [
            "ipatool", "download",
            "--app-id", "6744257048",
            "--platform", "iphone",
            "--output", str(output),
        ],
        check=True,
    )
    return output

if __name__ == "__main__":
    print(get_app_version())
    fetch_ipa()

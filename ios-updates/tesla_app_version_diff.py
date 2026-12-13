import json
from pathlib import Path
import subprocess


def get_app_version() -> str:
    """Return the current Tesla iOS version in the US App Store."""
    url = "https://itunes.apple.com/lookup?id=582007913&country=us"
    response = subprocess.check_output(
        ["curl", "-qfsS", "--max-time", "15", url],
        text=True,
    )
    for app in json.loads(response).get("results", []):
        if app.get("bundleId") == "com.teslamotors.TeslaApp" and app.get("version"):
            return app["version"]
    raise ValueError("Apple's lookup did not return a Tesla app version.")


def fetch_ipa() -> Path:
    output = Path(__file__).resolve().parent / "ipas" / "Tesla.ipa"
    output.parent.mkdir(parents=True, exist_ok=True)

    subprocess.run(
        [
            "ipatool", "download",
            "--app-id", "582007913",
            "--platform", "iphone",
            "--purchase",
            "--output", str(output),
        ],
        check=True,
    )
    return output

if __name__ == "__main__":
    print(get_app_version())
    fetch_ipa()
    

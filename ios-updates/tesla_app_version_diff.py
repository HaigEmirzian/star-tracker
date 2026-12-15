"""Tesla entry point for the shared App Store IPA comparison."""

from ipa_diff import main


APP_NAME = "Tesla"
APP_ID = "582007913"
BUNDLE_ID = "com.teslamotors.TeslaApp"


if __name__ == "__main__":
    main(APP_NAME, APP_ID, BUNDLE_ID)

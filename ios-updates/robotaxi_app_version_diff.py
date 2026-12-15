"""Robotaxi entry point for the shared App Store IPA comparison."""

from ipa_diff import main


APP_NAME = "Robotaxi"
APP_ID = "6744257048"
BUNDLE_ID = "com.tesla.riders"


if __name__ == "__main__":
    main(APP_NAME, APP_ID, BUNDLE_ID)

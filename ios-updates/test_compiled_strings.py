"""Regression tests for compiled string evidence in IPA reports."""

from io import BytesIO
from pathlib import Path
import plistlib
from struct import pack, pack_into
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from compiled_strings import HERMES_MAGIC, MACHO_64_LE, endpoint_reference, hermes_strings, native_strings
from ipa_diff import read_release, write_report


def hermes_bundle(*values, version=96):
    storage = b""
    entries = b""
    for value in values:
        encoded = value.encode("utf-16-le")
        entries += pack("<I", (len(encoded) // 2 << 24) | (len(storage) << 1) | 1)
        storage += encoded
    size = 128 + len(entries) + len(storage)
    header = pack("<8sI20x8I", HERMES_MAGIC, version, size, 0, 0, 0, 0, len(values), 0, len(storage))
    return header.ljust(128, b"\0") + entries + storage


def native_executable(value, encrypted=False):
    strings = value.encode("ascii") + b"\0"
    section_offset = 32 + 152 + 24
    data = bytearray(section_offset)
    data[:4] = MACHO_64_LE
    pack_into("<II", data, 16, 2, 152 + 24)
    pack_into("<II", data, 32, 0x19, 152)
    pack_into("<I", data, 32 + 64, 1)
    pack_into("<16s16sQQI", data, 32 + 72, b"__cstring", b"__TEXT", 0, len(strings), section_offset)
    pack_into("<IIIII", data, 32 + 152, 0x2c, 24, section_offset, len(strings), int(encrypted))
    return bytes(data) + strings


def make_ipa(path, executable, version, bundle, native):
    with ZipFile(path, "w") as archive:
        root = "Payload/Sample.app/"
        archive.writestr(root + "Info.plist", plistlib.dumps({
            "CFBundleIdentifier": "com.example.sample",
            "CFBundleExecutable": executable,
            "CFBundleShortVersionString": version,
            "CFBundleVersion": version,
        }))
        archive.writestr(root + "main.jsbundle", bundle)
        archive.writestr(root + executable, native)
    return read_release(path)


class CompiledStringsTest(unittest.TestCase):
    def test_report_includes_ranked_additions_and_removals_for_both_file_types(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            old = make_ipa(folder / "old.ipa", "OldNative", "1", hermes_bundle("Cancel scheduled ride", "Open cabin"),
                           native_executable("Unlock vehicle"))
            new = make_ipa(folder / "new.ipa", "NewNative", "2",
                           hermes_bundle("Join cabin Wi-Fi", "Open cabin", "Robotaxi access token"),
                           native_executable("Lock vehicle"))
            path = folder / "report.md"
            write_report(old, new, "Sample", path)
            markdown = path.read_text(encoding="utf-8")

        highlights = markdown.split("### Compiled string highlights", 1)[1].split("## Changes by component", 1)[0]
        for value in ("Join cabin Wi-Fi", "Cancel scheduled ride", "Unlock vehicle", "Lock vehicle"):
            self.assertIn(f"<code>{value}</code>", highlights)
        for value in ("Open cabin", "Robotaxi access token"):
            self.assertNotIn(value, highlights)

    def test_report_separates_endpoint_evidence_and_excludes_query_values(self):
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            native = native_executable("Unlock vehicle")
            old = make_ipa(folder / "old.ipa", "Sample", "1",
                           hermes_bundle("/api/v1/ride", "VEHICLE_RIDE_ENDPOINT"), native)
            new = make_ipa(folder / "new.ipa", "Sample", "2",
                           hermes_bundle("https://api.sample.com/v2/rides", "VehicleUpdateRideAction",
                                         "/api/v2/rides?access_token=hidden"), native)
            path = folder / "report.md"
            write_report(old, new, "Sample", path)
            markdown = path.read_text(encoding="utf-8").split("### Endpoint references", 1)[1]

        expected = (
            "Literal URLs**\n    - **Added** · 1 · <code>https://api.sample.com/v2/rides</code>",
            "Literal paths**\n    - **Added** · 0\n    - **Removed** · 1 · <code>/api/v1/ride</code>",
            "Named constants**\n    - **Added** · 0\n    - **Removed** · 1 · <code>VEHICLE_RIDE_ENDPOINT</code>",
            "Action identifiers**\n    - **Added** · 1 · <code>VehicleUpdateRideAction</code>",
        )
        for entry in expected:
            self.assertIn(entry, markdown)
        self.assertNotIn("access_token", markdown)

    def test_endpoint_filter_omits_non_api_urls_and_account_specific_paths(self):
        for value in ("https://sample.com/help", "https://api.internal.example.org/v2/rides",
                      "https://user:pass@api.sample.com/v2/rides", "/api/v1/rides/123456789",
                      "/api/v1/rides/284b5f29-b05f-4754-a363-44a86b1871e0"):
            with self.subTest(value=value):
                self.assertIsNone(endpoint_reference(value))


    def test_encrypted_native_section_is_not_compared(self):
        binary = native_executable("Unlock vehicle", encrypted=True)
        with self.assertRaisesRegex(ValueError, "encrypted data"):
            list(native_strings(BytesIO(binary), len(binary)))

    def test_unknown_hermes_version_is_not_read_as_v96(self):
        binary = hermes_bundle("Join cabin Wi-Fi", version=97)
        with self.assertRaisesRegex(ValueError, "unsupported Hermes"):
            list(hermes_strings(BytesIO(binary), len(binary)))

    def test_overflow_string_offset_is_validated_and_read(self):
        storage = b"Join cabin Wi-Fi"
        size = 128 + 4 + 8 + len(storage)
        header = pack("<8sI20x8I", HERMES_MAGIC, 96, size, 0, 0, 0, 0, 1, 1, len(storage))
        binary = header.ljust(128, b"\0") + pack("<III", 255 << 24, 0, len(storage)) + storage
        self.assertEqual(list(hermes_strings(BytesIO(binary), len(binary))), ["Join cabin Wi-Fi"])


if __name__ == "__main__":
    unittest.main()

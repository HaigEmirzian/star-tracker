"""Read selected strings from compiled files as shipped in an IPA."""

from collections import defaultdict
import re
from struct import iter_unpack, unpack_from


HERMES_MAGIC = bytes.fromhex("c61fbc03c103191f")
MACHO_64_LE = bytes.fromhex("cffaedfe")
MAX_STRING_DATA = 64 * 1024 * 1024
MAX_STRING_LENGTH = 120
NATIVE_STRING_SECTIONS = {
    b"__cstring", b"__objc_classname", b"__objc_methname", b"__swift5_reflstr",
}

FEATURE_WORDS = set("""
access alicorn arrival audio autopilot battery cabin camera charge charger charging climate
connect connection cruise cybercab destination door drive driver energy entry fare
fleet geofence grok hotspot invite lock navigation park parking passenger payment
pickup powerwall remote ride rider robotaxi route seat service starlink stop trip
trunk unlock vehicle waitlist wallet wifi
""".split())
ACTION_WORDS = set("""
add adjust allow assign cancel change check choose close confirm connect continue
disable enable find join leave manage open pause pay plan reconnect remove request
resume save schedule select send share start stop turn update view
""".split())
EXCLUDED_WORDS = {
    "api", "auth", "authorization", "credential", "credentials", "email", "error",
    "exception", "invalid", "logger", "password", "secret", "token", "trace",
}
LABEL = re.compile(r"[A-Za-z][A-Za-z0-9 _'’–.,!?()-]*")
WORD = re.compile(r"[A-Z]+(?=[A-Z][a-z]|\b|_)|[A-Z]?[a-z]+|[A-Z]+", re.ASCII)
NATIVE_STRING = re.compile(rb"(?:\A|(?<=\x00))[\x20-\x7e]{6,120}(?=\x00)")


ENDPOINT_SEGMENT = r"[A-Za-z0-9._-]+"
ENDPOINT_PATH = re.compile(rf"(?:/api(?:/v[0-9]+)?|/v[0-9]+)(?:/{ENDPOINT_SEGMENT})+/?"
                           rf"|/graphql(?:/{ENDPOINT_SEGMENT})*/?")
ENDPOINT_URL = re.compile(rf"https://(?P<host>(?:[a-z0-9-]+\.)+[a-z]{{2,}})"
                          rf"(?P<path>(?:/{ENDPOINT_SEGMENT})+/?)", re.IGNORECASE)
ENDPOINT_CONSTANT = re.compile(r"[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_ENDPOINT(?:_PATH|_URL)?")
ACTION_IDENTIFIER = re.compile(r"[A-Z][A-Za-z0-9]*Action")
ENDPOINT_SENSITIVE = re.compile(
    r"(?i)password|credential|secret|token|session[_-]?id|[a-f0-9]{8}-[a-f0-9]{4}-"
    r"[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|(?:^|[/._-])(?:[0-9]{7,}|[a-f0-9]{16,})(?:$|[/._-])"
)


def string_score(value):
    if not 6 <= len(value) <= MAX_STRING_LENGTH or not LABEL.fullmatch(value):
        return 0
    words = {word.lower() for word in WORD.findall(value.replace("Wi-Fi", "Wifi"))}
    features = words & FEATURE_WORDS
    if len(words) < 2 or not features or words & EXCLUDED_WORDS:
        return 0
    # Favor short UI copy and descriptive feature names over generated identifiers.
    return 2 * min(len(features), 3) + bool(words & ACTION_WORDS) + 2 * (" " in value)


def ranked_strings(values):
    return {value: score for value in values if (score := string_score(value))}


def endpoint_reference(value):
    if not value.isascii() or ENDPOINT_SENSITIVE.search(value):
        return None
    if ENDPOINT_CONSTANT.fullmatch(value):
        return "Named constants"
    if ACTION_IDENTIFIER.fullmatch(value) and feature_words(value):
        return "Action identifiers"
    if ENDPOINT_PATH.fullmatch(value):
        return "Literal paths"
    url = ENDPOINT_URL.fullmatch(value)
    if url and (ENDPOINT_PATH.fullmatch(url["path"]) or url["host"].lower().startswith("api.")):
        host = url["host"].lower()
        private_labels = {"example", "internal", "invalid", "local", "localhost", "staging", "test"}
        if not private_labels.intersection(host.split(".")):
            return "Literal URLs"
    return None


def feature_words(value):
    return {word.lower() for word in WORD.findall(value)} & FEATURE_WORDS


def read_at(source, offset, size):
    source.seek(offset)
    data = source.read(size)
    if len(data) != size:
        raise ValueError("truncated compiled file")
    return data


def hermes_strings(source, file_size):
    # Hermes HBC v96, as used by React Native 0.76. Other layouts are not assumed.
    header = read_at(source, 0, 128)
    magic, version, length, _, functions, kinds, identifiers, strings, overflow, storage = (
        unpack_from("<8sI20x8I", header)
    )
    if magic != HERMES_MAGIC or version != 96:
        raise ValueError("unsupported Hermes bytecode format")
    # Function headers, string kinds, and identifier hashes precede the string tables.
    table_start = 128 + 16 * functions + 4 * (kinds + identifiers)
    small_size = 4 * strings
    storage_start = small_size + 8 * overflow
    table_size = storage_start + storage
    if table_start + table_size > min(length, file_size) or table_size > MAX_STRING_DATA:
        raise ValueError("Hermes string table exceeds file or comparison bounds")

    table = read_at(source, table_start, table_size)
    for (packed,) in iter_unpack("<I", memoryview(table)[:small_size]):
        utf16 = packed & 1
        offset = (packed >> 1) & 0x7fffff
        length = packed >> 24
        if length == 255:
            if offset >= overflow:
                raise ValueError("invalid Hermes overflow string index")
            offset, length = unpack_from("<II", table, small_size + 8 * offset)
        end = offset + length * (2 if utf16 else 1)
        if end > storage:
            raise ValueError("Hermes string exceeds string storage")
        if 6 <= length <= MAX_STRING_LENGTH:
            encoding = "utf-16-le" if utf16 else "ascii"
            yield table[storage_start + offset:storage_start + end].decode(encoding, errors="replace")


def native_strings(source, file_size):
    header = read_at(source, 0, 32)
    if header[:4] != MACHO_64_LE:
        raise ValueError("unsupported native executable format")
    count, size = unpack_from("<II", header, 16)
    if size > min(file_size - len(header), MAX_STRING_DATA) or count > size // 8:
        raise ValueError("invalid Mach-O load command table")
    commands = read_at(source, len(header), size)
    cursor = 0
    sections = []
    encrypted = []
    for _ in range(count):
        if cursor + 8 > size:
            raise ValueError("truncated Mach-O load command")
        command, length = unpack_from("<II", commands, cursor)
        if length < 8 or cursor + length > size:
            raise ValueError("invalid Mach-O load command size")
        if command in (0x21, 0x2c) and length >= 20:  # LC_ENCRYPTION_INFO[_64]
            start, length_encrypted, identifier = unpack_from("<III", commands, cursor + 8)
            if identifier and length_encrypted:
                encrypted.append((start, start + length_encrypted))
        if command == 0x19 and length >= 72:  # LC_SEGMENT_64
            (section_count,) = unpack_from("<I", commands, cursor + 64)
            if 72 + 80 * section_count > length:
                raise ValueError("invalid Mach-O section table")
            for index in range(section_count):
                name, _, _, length_string, start = unpack_from("<16s16sQQI", commands, cursor + 72 + 80 * index)
                if name.rstrip(b"\0") in NATIVE_STRING_SECTIONS and length_string:
                    sections.append((start, start + length_string))
        cursor += length

    if any(start < end_encrypted and start_encrypted < end
           for start, end in sections for start_encrypted, end_encrypted in encrypted):
        raise ValueError("native string sections overlap encrypted data")
    if (any(end > file_size for _, end in sections) or
            sum(end - start for start, end in sections) > MAX_STRING_DATA):
        raise ValueError("native string sections exceed file or comparison bounds")
    for start, end in sorted(sections):
        data = read_at(source, start, end - start)
        yield from (match[0].decode("ascii") for match in NATIVE_STRING.finditer(data))


def binary_strings(archive, entry, read_strings):
    if entry is None:
        return {}, {}
    with archive.open(entry.name) as source:
        values = set(read_strings(source, entry.size))
    references = defaultdict(set)
    for value in values:
        if category := endpoint_reference(value):
            references[category].add(value)
    return ranked_strings(values), references

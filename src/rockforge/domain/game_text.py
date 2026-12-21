"""Text Rocksmith 2014 can draw.

The game draws song names, artists, albums and lyrics with its own font, and a
character that font lacks shows as a box («Que N▯o Aprendeu a Morrer»). The
characters it has are the ones in its default lyric glyph table, which RockForge
vendors as ``packaging/psarc/vocals_symbols.bin`` (192 entries, the first an
empty placeholder); ``GAME_CHARS`` is that table written out, and a test keeps
the two equal. It has á â à ä ç é ê ó ô ú ñ but not ã õ Ã Õ Í, so a missing
letter is written without the mark the font lacks (ã → a), as the user chose.
"""

from __future__ import annotations

import unicodedata

GAME_CHARS = frozenset(
    " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_"
    "abcdefghijklmnopqrstuvwxyz{|}~"
    "\xa1\xa2\xa5\xa6\xa7\xa8\xaa\xab\xb0\xb2\xb3\xb4\xb6\xb7\xb8\xb9\xba\xbb\xbc\xbd"
    "\xbe\xbf\xc0\xc1\xc2\xc4\xc5\xc6\xc7\xc8\xc9\xca\xcb\xcc\xce\xcf\xd1\xd2\xd3\xd4"
    "\xd6\xd8\xd9\xda\xdb\xdc\xde\xdf\xe0\xe1\xe2\xe4\xe5\xe6\xe7\xe8\xe9\xea\xeb\xec"
    "\xed\xee\xef\xf1\xf2\xf3\xf4\xf6\xf8\xf9\xfa\xfb\xfc"
    "\u0130\u013a\u0152\u0153\u0160\u0161\u017e\u1e90\u2012\u2018\u2019\u201e\u201f"
    "\u2026\u2035\u203e\u20a4\u20ac\u2122\u2400\u24b8\u24c7\u2605\u27a8"
)

# Marks the font lacks that have a plain equivalent it has.
_SUBSTITUTES = {
    "\u201c": '"', "\u201d": '"', "\u2033": '"',
    "\u2039": "'", "\u203a": "'", "\u2032": "'", "\u201a": "'",
    "\u2013": "-", "\u2014": "-", "\u2015": "-", "\u2010": "-", "\u2011": "-",
    "\u2212": "-",
    "\xa0": " ", "\u2009": " ", "\u202f": " ", "\u2002": " ", "\u2003": " ",
    "\xd7": "x",
}
UNKNOWN = "?"


def _replace(ch: str) -> str:
    if ch in GAME_CHARS:
        return ch
    if ch in _SUBSTITUTES:
        return _SUBSTITUTES[ch]
    # The letter without the marks the font lacks: ã → a, Õ → O, Í → I.
    kept = "".join(c for c in unicodedata.normalize("NFKD", ch)
                   if c in GAME_CHARS and not unicodedata.combining(c))
    if kept:
        return kept
    if unicodedata.category(ch).startswith(("Z", "C")):
        return " " if ch.isspace() else ""
    return UNKNOWN


def game_text(text: str) -> str:
    """``text`` with every character the game's font lacks replaced."""
    return "".join(_replace(ch) for ch in text)


def missing_chars(text: str) -> list[tuple[str, str]]:
    """Each character of ``text`` the game cannot draw, with what replaces it."""
    seen: dict[str, str] = {}
    for ch in text:
        if ch not in GAME_CHARS and ch not in seen and ch not in "\n\r\t":
            seen[ch] = _replace(ch)
    return list(seen.items())

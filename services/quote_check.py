"""Verbatim-quote check shared by evidence extraction and criterion linking.

Both sides are normalised with the scorer's Unicode/Arabic folding (case, alef
variants, harakat and tatweel, punctuation and whitespace), then the quote must
appear as a whole-token run inside the source. Paraphrases never pass.
"""

from services.scoring import _normalize


def quote_found(quote: str, *sources: str) -> bool:
    needle = _normalize(quote)
    if not needle:
        return False
    return any(f" {needle} " in f" {_normalize(source)} " for source in sources if source)


def substantial(quote: str) -> bool:
    """At least two words or eight characters, so a single keyword cannot carry a link."""
    needle = _normalize(quote)
    return len(needle.split()) >= 2 or len(needle) >= 8


def tidy(text: str) -> str:
    """Collapse whitespace for display; the check itself is whitespace-insensitive."""
    return " ".join(text.split())

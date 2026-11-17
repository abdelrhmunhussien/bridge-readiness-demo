"""In-memory text extraction for uploaded CVs and LinkedIn PDFs.

Bytes are never written to disk and never logged. Supported: PDF (pypdf),
DOCX (python-docx) and UTF-8 TXT. The file type is taken from the extension and
must agree with the file's leading bytes. Scanned (image-only) PDFs yield no
text and are rejected with a request to paste the text instead.
"""

import io
import zipfile

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_TEXT_CHARS = 40_000
_MAX_PDF_PAGES = 60
_MAX_DOCX_UNCOMPRESSED = 50 * 1024 * 1024


class ExtractionError(ValueError):
    """Unusable upload. ``message`` is fixed text safe to return to the client."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


_UNSUPPORTED = "Upload a PDF, DOCX or TXT file."
_UNREADABLE = "The file could not be read. Upload a different file or paste the text."


def _kind(filename: str) -> str:
    lowered = filename.lower().rsplit(".", 1)
    extension = lowered[1] if len(lowered) == 2 else ""
    if extension not in {"pdf", "docx", "txt"}:
        raise ExtractionError(_UNSUPPORTED)
    return extension


def _pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        raise ExtractionError("Password-protected PDFs are not supported.")
    if len(reader.pages) > _MAX_PDF_PAGES:
        raise ExtractionError("The document has too many pages.")
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def _docx_text(data: bytes) -> str:
    from docx import Document

    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if sum(info.file_size for info in archive.infolist()) > _MAX_DOCX_UNCOMPRESSED:
            raise ExtractionError(_UNREADABLE)
    document = Document(io.BytesIO(data))
    parts = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.extend(cell.text for cell in row.cells)
    return "\n".join(parts)


def extract_text(filename: str, data: bytes) -> str:
    """Return the document text, or raise ExtractionError with a fixed message."""
    if len(data) > MAX_FILE_BYTES:
        raise ExtractionError("The file is larger than 5 MB.")
    if not data:
        raise ExtractionError("The file is empty.")
    kind = _kind(filename)
    try:
        if kind == "pdf":
            if not data.startswith(b"%PDF-"):
                raise ExtractionError(_UNSUPPORTED)
            text = _pdf_text(data)
        elif kind == "docx":
            if not data.startswith(b"PK\x03\x04"):
                raise ExtractionError(_UNSUPPORTED)
            text = _docx_text(data)
        else:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                raise ExtractionError("Text files must be UTF-8.") from None
            if "\x00" in text:
                raise ExtractionError(_UNSUPPORTED)
    except ExtractionError:
        raise
    except Exception:
        # Parser diagnostics may contain document fragments; never forward them.
        raise ExtractionError(_UNREADABLE) from None
    return check_text(text, from_file=True)


def check_text(text: str, *, from_file: bool = False) -> str:
    stripped = text.strip()
    if not stripped:
        raise ExtractionError(
            "No readable text was found. Scanned PDFs are not supported; paste the text instead."
            if from_file else "Paste between 1 and 40,000 characters."
        )
    # Pasted text is measured as sent; extracted file text after trimming.
    if len(stripped if from_file else text) > MAX_TEXT_CHARS:
        raise ExtractionError("The text is longer than 40,000 characters.")
    return stripped

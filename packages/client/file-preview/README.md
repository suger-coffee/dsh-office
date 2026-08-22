# Client File Preview

Read-only browser controller and details-surface contribution for session-scoped file previews. A file reference opens in the current page's right details column when the capability is composed; it does not open a second browser page.

## Model Experience

None. Preview state and fetched bytes stay in transient UI state and are not appended to the session log or model context.

## Known Limitations and Deferred Work

- Text, Markdown, images, SVG, PDF, and CSV/TSV have first-party rendering.
- XLSX/XLSM/XLS, DOCX/DOTX, and PPTX/PPTM retain a clear read-only fallback until their lazy parsers are bundled.
- Unsupported and failed previews keep the default-application fallback.

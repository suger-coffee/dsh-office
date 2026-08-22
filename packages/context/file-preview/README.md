# File Preview

The file preview capability exposes bounded, session-scoped metadata and content reads. Host providers resolve every request against the session cwd; browser clients never receive an arbitrary local path.

## Model Experience

None. This contract serves page-local read-only previews and does not add file contents to model prompts.

## Known Limitations and Deferred Work

- The contract supports text, Markdown, images, SVG, PDF, CSV/TSV, and Office routes.
- Rich XLSX/DOCX/PPTX parsing is a client follow-up; callers must retain an external-open fallback.

# Agent Note: Session-scoped file preview

Status: implemented

## Decision

File references enter a read-only page preview through a client controller and the `conversation.details.surface` chain. The controller owns transient per-session UI state and generation cancellation; it never appends preview selection or file bytes to the session log.

The Host exposes `filePreview/describe`, `readText`, and `readBytes` through Typert. Each request re-resolves the path from the live session cwd, rejects parent traversal and symlinks, checks workspace containment, enforces bounded reads, and compares opaque file versions before returning content.

The existing `openFile` callback remains the single click entry for confirmed file references. When the preview capability is composed it opens the details column; otherwise it preserves the existing default-application opener. The details surface chain lets the preview plugin take over without making `ui-conversation` depend on file-preview.

## Consequences

- Text, Markdown, images, SVG, and PDF have page-rendered read-only views with refresh, close, and external-open actions.
- CSV/Office routes are described and bounded-read capable, but dedicated lazy parsers remain a follow-up before full VSCode-office parity.
- Unsupported formats retain an explicit error state and external-open fallback.
- Remote failures, stale generations, cancellation, and file version changes cannot overwrite a newer preview selection.

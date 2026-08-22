# Host File Preview

Host implementation of the session-scoped `filePreview` Remote. Every request re-resolves a workspace-relative path from the live session cwd, rejects traversal and symlinks, checks workspace containment, and applies bounded text/binary reads.

## Model Experience

None directly. The service is an infrastructure capability used by the browser preview surface.

## Known Limitations and Deferred Work

- Office files are metadata/read-bytes capable but require client-side lazy parsers for rich rendering.
- Absolute paths, virtual URIs, and paths outside the session workspace are rejected by policy.
- Read-only preview never writes files or session events.

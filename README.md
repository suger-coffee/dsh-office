# dsh-office file preview plugin

This repository contains only the file-preview plugin packages. It does not vendor or fork DeepSeek Harness.

The plugin is split by the official DSH package boundaries:

- `@deepseek-ai/dsh-file-preview`: capability and Typert Remote contract
- `@deepseek-ai/dsh-file-preview-host`: bounded, workspace-confined Host provider
- `@deepseek-ai/dsh-client-file-preview`: browser controller and read-only preview surface
- `packages/bundle/file-preview`: installable DSH bundle manifest

The harness remains an external peer dependency. The browser surface consumes the official `conversation.details.surface` and `remote.filePreview` extension contracts; this repository does not carry any harness source or patch.

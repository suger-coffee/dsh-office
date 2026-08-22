import type { PreviewRoute } from './routes.ts'

export type PreviewErrorCode =
  | 'preview_path_invalid'
  | 'preview_not_found'
  | 'preview_permission_denied'
  | 'preview_too_large'
  | 'preview_unsupported'
  | 'preview_changed'
  | 'preview_read_failed'

export interface PreviewRequest {
  sessionId: string
  path: string
}

export interface PreviewDescription {
  path: string
  route: PreviewRoute
  mime: string
  size: number
  version: string
  canPreview: boolean
}

export interface PreviewTextLine {
  number: number
  text: string
}

export interface PreviewTextResponse {
  path: string
  offset: number
  lines: PreviewTextLine[]
  totalLines: number
  version: string
  truncated: boolean
}

export interface PreviewBytesResponse {
  mime: string
  bytesBase64: string
  offset: number
  totalBytes: number
  version: string
  eof: boolean
}

export class PreviewError extends Error {
  readonly code: PreviewErrorCode

  constructor(code: PreviewErrorCode, message: string) {
    super(message)
    this.name = 'PreviewError'
    this.code = code
  }
}

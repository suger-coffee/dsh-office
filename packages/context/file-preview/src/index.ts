import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { PreviewBytesResponse, PreviewDescription, PreviewRequest, PreviewTextResponse } from './types.ts'

export { previewRouteForPath } from './routes.ts'
export type { PreviewRoute } from './routes.ts'
export { PreviewError } from './types.ts'
export type { PreviewBytesResponse, PreviewDescription, PreviewErrorCode, PreviewRequest, PreviewTextLine, PreviewTextResponse } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    filePreview: FilePreviewService
  }
}

/** Remote capability for bounded, session-scoped file reads. */
export abstract class FilePreviewService extends TypertRemoteService {
  constructor(ctx: Context) {
    super(ctx, 'filePreview')
  }

  abstract describe(request: PreviewRequest, signal: AbortSignal): Promise<PreviewDescription>

  @Remote('describe')
  remoteExportDescribe(request: PreviewRequest, signal: AbortSignal): Promise<PreviewDescription> {
    return this.describe(request, signal)
  }

  abstract readText(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewTextResponse>

  @Remote('readText')
  remoteExportReadText(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewTextResponse> {
    return this.readText(request, signal)
  }

  abstract readBytes(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewBytesResponse>

  @Remote('readBytes')
  remoteExportReadBytes(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewBytesResponse> {
    return this.readBytes(request, signal)
  }
}

export default FilePreviewService

import type { Context } from '@deepseek-ai/cordis'
import { FsError } from '@deepseek-ai/dsh-fs'
import FilePreviewService, { PreviewError, previewRouteForPath } from '@deepseek-ai/dsh-file-preview'
import type { PreviewBytesResponse, PreviewDescription, PreviewRequest, PreviewTextResponse } from '@deepseek-ai/dsh-file-preview'
import { SessionId } from '@deepseek-ai/dsh-session'

const MAX_TEXT_BYTES = 8 * 1024 * 1024
const MAX_BINARY_BYTES = 4 * 1024 * 1024
const MAX_TEXT_LINES = 2000

const MIME_BY_EXT: Record<string, string> = {
  '.txt': 'text/plain', '.md': 'text/markdown', '.markdown': 'text/markdown',
  '.json': 'application/json', '.js': 'text/javascript', '.ts': 'text/typescript',
  '.tsx': 'text/tsx', '.css': 'text/css', '.html': 'text/html', '.xml': 'application/xml',
  '.csv': 'text/csv', '.tsv': 'text/tab-separated-values', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12', '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

function extension(path: string): string {
  const dot = path.lastIndexOf('.')
  return dot === -1 ? '' : path.slice(dot).toLowerCase()
}

function mimeFor(path: string): string {
  return MIME_BY_EXT[extension(path)] ?? 'application/octet-stream'
}

function boundedNumber(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback
}

function hasParentTraversal(path: string): boolean {
  return path.split(/[\\/]+/u).some(segment => segment === '..')
}

/** Host provider for bounded file preview reads. */
export class FilePreviewGateway extends FilePreviewService {
  static inject = ['fs', 'sessions']

  constructor(ctx: Context) {
    super(ctx)
  }

  private async target(request: PreviewRequest, signal: AbortSignal) {
    if (request.path.trim() === '' || hasParentTraversal(request.path)) {
      throw new PreviewError('preview_path_invalid', '文件路径无效')
    }
    const session = this.ctx.sessions.get(SessionId(request.sessionId))
    if (session === undefined || session.header.cwd === undefined) {
      throw new PreviewError('preview_path_invalid', '当前会话没有可用工作区')
    }
    const cwd = session.header.cwd
    try {
      const pathEntry = await this.ctx.fs.lstat(request.path, { cwd }, signal)
      if (pathEntry?.type === 'symlink') throw new PreviewError('preview_path_invalid', '不允许预览符号链接')
      const root = await this.ctx.fs.resolve(cwd, { signal })
      const target = await this.ctx.fs.resolve(request.path, { cwd, signal })
      if (!this.ctx.fs.contains(root, target)) throw new PreviewError('preview_path_invalid', '文件不在当前工作区内')
      const info = await this.ctx.fs.stat(target, signal)
      if (info === undefined) throw new PreviewError('preview_not_found', '文件不存在')
      if (info.type !== 'file') throw new PreviewError('preview_unsupported', '目录或特殊文件不支持预览')
      return { target, info, displayPath: request.path }
    } catch (error) {
      if (error instanceof PreviewError) throw error
      if (error instanceof FsError) {
        if (error.code === 'FS_PERMISSION_DENIED' || error.code === 'FS_SANDBOX_DENIED') {
          throw new PreviewError('preview_permission_denied', '没有权限读取此文件')
        }
        if (error.code === 'FS_NOT_FOUND') throw new PreviewError('preview_not_found', '文件不存在')
      }
      throw new PreviewError('preview_read_failed', '读取文件失败')
    }
  }

  override async describe(request: PreviewRequest, signal: AbortSignal): Promise<PreviewDescription> {
    const { info, displayPath } = await this.target(request, signal)
    const route = previewRouteForPath(displayPath)
    const canPreview = route !== 'unsupported' && info.size !== undefined && info.size <= MAX_BINARY_BYTES
      || (route === 'text' || route === 'markdown') && (info.size ?? 0) <= MAX_TEXT_BYTES
    return {
      path: displayPath, route, mime: mimeFor(displayPath), size: info.size ?? 0, version: String(info.version), canPreview,
    }
  }

  override async readText(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewTextResponse> {
    const { target, info, displayPath } = await this.target(request, signal)
    const route = previewRouteForPath(displayPath)
    if (route !== 'text' && route !== 'markdown') throw new PreviewError('preview_unsupported', '此文件不是文本预览类型')
    if ((info.size ?? 0) > MAX_TEXT_BYTES) throw new PreviewError('preview_too_large', '文本文件过大')
    const version = String(info.version)
    if (request.version !== undefined && request.version !== version) throw new PreviewError('preview_changed', '文件已更新，请刷新')
    const offset = boundedNumber(request.offset, 0)
    const limit = Math.min(MAX_TEXT_LINES, Math.max(1, boundedNumber(request.limit, MAX_TEXT_LINES)))
    let content: string
    try { content = await this.ctx.fs.readText(target, signal) }
    catch (error) {
      if (error instanceof FsError && error.code === 'FS_TOO_LARGE') throw new PreviewError('preview_too_large', '文本文件过大')
      throw new PreviewError('preview_read_failed', '读取文本失败')
    }
    const all = content.split(/\r?\n/)
    const lines = all.slice(offset, offset + limit).map((text, index) => ({ number: offset + index + 1, text }))
    return { path: displayPath, offset, lines, totalLines: all.length, version, truncated: offset + lines.length < all.length }
  }

  override async readBytes(request: PreviewRequest & { offset: number; limit: number; version?: string }, signal: AbortSignal): Promise<PreviewBytesResponse> {
    const { target, info, displayPath } = await this.target(request, signal)
    const version = String(info.version)
    if (request.version !== undefined && request.version !== version) throw new PreviewError('preview_changed', '文件已更新，请刷新')
    const totalBytes = info.size ?? 0
    if (totalBytes > MAX_BINARY_BYTES) throw new PreviewError('preview_too_large', '二进制文件过大')
    const offset = boundedNumber(request.offset, 0)
    const limit = Math.min(MAX_BINARY_BYTES, Math.max(1, boundedNumber(request.limit, MAX_BINARY_BYTES)))
    try {
      const bytes = await this.ctx.fs.readBytes(target, signal, MAX_BINARY_BYTES)
      const chunk = bytes.slice(offset, offset + limit)
      return { mime: mimeFor(displayPath), bytesBase64: Buffer.from(chunk).toString('base64'), offset, totalBytes, version, eof: offset + chunk.length >= totalBytes }
    } catch (error) {
      if (error instanceof FsError && error.code === 'FS_TOO_LARGE') throw new PreviewError('preview_too_large', '二进制文件过大')
      throw new PreviewError('preview_read_failed', '读取二进制文件失败')
    }
  }
}

export default FilePreviewGateway

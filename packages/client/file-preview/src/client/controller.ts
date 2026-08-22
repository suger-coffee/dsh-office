import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { PreviewBytesResponse, PreviewDescription, PreviewTextResponse } from '@deepseek-ai/dsh-file-preview'

type Remote = {
  describe: (request: { sessionId: SessionId; path: string }, signal: AbortSignal) => Promise<RemoteResult<PreviewDescription>>
  readText: (request: { sessionId: SessionId; path: string; offset: number; limit: number; version?: string }, signal: AbortSignal) => Promise<RemoteResult<PreviewTextResponse>>
  readBytes: (request: { sessionId: SessionId; path: string; offset: number; limit: number; version?: string }, signal: AbortSignal) => Promise<RemoteResult<PreviewBytesResponse>>
}

type RemoteResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown }

export interface PreviewSnapshot {
  target: { path: string; description: PreviewDescription } | null
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unsupported'
  error?: string
  text?: PreviewTextResponse
  bytes?: PreviewBytesResponse
}

function unwrap<T>(result: RemoteResult<T>): T {
  if (!result.ok) {
    const error = result.error
    if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
      throw new Error(error.message)
    }
    throw new Error('预览请求失败')
  }
  return result.value
}

export class PreviewController {
  private state: PreviewSnapshot = { target: null, status: 'idle' }
  private generation = 0
  private requestController: AbortController | undefined
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly remote: Remote,
    private readonly sessionId: SessionId,
    private readonly openDetails: () => void,
    private readonly openExternal: (path: string) => Promise<void>,
  ) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  snapshot(): PreviewSnapshot { return this.state }

  private publish(state: PreviewSnapshot): void {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  async open(path: string): Promise<void> {
    this.requestController?.abort()
    const requestController = new AbortController()
    this.requestController = requestController
    const generation = ++this.generation
    this.publish({ target: null, status: 'loading' })
    this.openDetails()
    try {
      const description = unwrap(await this.remote.describe({ sessionId: this.sessionId, path }, requestController.signal))
      if (generation !== this.generation) return
      const target = { path, description }
      if (!description.canPreview) {
        this.publish({ target, status: 'unsupported', error: '此文件类型暂不支持预览' })
        return
      }
      this.publish({ target, status: 'loading' })
      if (description.route === 'text' || description.route === 'markdown') {
        const text = unwrap(await this.remote.readText({
          sessionId: this.sessionId, path, offset: 0, limit: 2000, version: description.version,
        }, requestController.signal))
        if (generation !== this.generation) return
        this.publish({ target, status: 'ready', text })
      } else {
        const bytes = unwrap(await this.remote.readBytes({
          sessionId: this.sessionId, path, offset: 0, limit: 4 * 1024 * 1024, version: description.version,
        }, requestController.signal))
        if (generation !== this.generation) return
        this.publish({ target, status: 'ready', bytes })
      }
    } catch (error) {
      if (generation !== this.generation) return
      this.publish({
        target: { path, description: { path, route: 'unsupported', mime: '', size: 0, version: '', canPreview: false } },
        status: 'error',
        error: error instanceof Error ? error.message : '读取失败',
      })
    }
  }

  close(): void {
    this.requestController?.abort()
    this.requestController = undefined
    ++this.generation
    this.publish({ target: null, status: 'idle' })
  }

  async refresh(): Promise<void> {
    const path = this.state.target?.path
    if (path !== undefined) await this.open(path)
  }

  async external(): Promise<void> {
    const path = this.state.target?.path
    if (path !== undefined) await this.openExternal(path)
  }

  async readText(offset = 0, limit = 2000): Promise<PreviewTextResponse> {
    const target = this.state.target
    if (target === null) throw new Error('no preview target')
    const result = unwrap(await this.remote.readText({
      sessionId: this.sessionId, path: target.path, offset, limit, version: target.description.version,
    }, this.requestController?.signal ?? new AbortController().signal))
    this.publish({ ...this.state, text: result, status: 'ready' })
    return result
  }

  async readBytes(offset = 0, limit = 4 * 1024 * 1024): Promise<PreviewBytesResponse> {
    const target = this.state.target
    if (target === null) throw new Error('no preview target')
    const result = unwrap(await this.remote.readBytes({
      sessionId: this.sessionId, path: target.path, offset, limit, version: target.description.version,
    }, this.requestController?.signal ?? new AbortController().signal))
    this.publish({ ...this.state, bytes: result, status: 'ready' })
    return result
  }
}

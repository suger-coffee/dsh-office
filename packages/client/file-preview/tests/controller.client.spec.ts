import { describe, expect, it, vi } from 'vitest'
import { PreviewController } from '../src/client/controller.ts'
import type { PreviewDescription, PreviewTextResponse } from '@deepseek-ai/dsh-file-preview'
import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'

const SESSION = 'session-1' as SessionId

function description(overrides: Partial<PreviewDescription> = {}): PreviewDescription {
  return {
    path: 'src/app.ts',
    route: 'text',
    mime: 'text/typescript',
    size: 12,
    version: 'v1',
    canPreview: true,
    ...overrides,
  }
}

function textResponse(overrides: Partial<PreviewTextResponse> = {}): PreviewTextResponse {
  return {
    path: 'src/app.ts',
    offset: 0,
    lines: [{ number: 1, text: 'export const answer = 42' }],
    totalLines: 1,
    version: 'v1',
    truncated: false,
    ...overrides,
  }
}

type RemoteOverrides = {
  describe?: (request: unknown, signal: AbortSignal) => Promise<unknown>
  readText?: (request: unknown, signal: AbortSignal) => Promise<unknown>
  readBytes?: (request: unknown, signal: AbortSignal) => Promise<unknown>
}

function controller(remote: RemoteOverrides = {}) {
  const openDetails = vi.fn()
  const external = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const instance = new PreviewController({
    describe: vi.fn().mockResolvedValue({ ok: true, value: description() }),
    readText: vi.fn().mockResolvedValue({ ok: true, value: textResponse() }),
    readBytes: vi.fn().mockResolvedValue({ ok: true, value: { mime: 'image/png', bytesBase64: '', offset: 0, totalBytes: 0, version: 'v1', eof: true } }),
    ...remote,
  } as never, SESSION, openDetails, external)
  return { instance, openDetails, external }
}

describe('PreviewController', () => {
  it('opens a text target and publishes the loaded response', async () => {
    const h = controller()
    const listener = vi.fn()
    h.instance.subscribe(listener)

    await h.instance.open('src/app.ts')

    expect(h.openDetails).toHaveBeenCalledOnce()
    expect(h.instance.snapshot()).toMatchObject({
      status: 'ready',
      target: { path: 'src/app.ts', description: { route: 'text' } },
      text: textResponse(),
    })
    expect(listener).toHaveBeenCalled()
  })

  it('publishes unsupported when the Host route cannot be previewed', async () => {
    const h = controller({
      describe: vi.fn().mockResolvedValue({ ok: true, value: description({ route: 'unsupported', canPreview: false }) }),
    })

    await h.instance.open('archive.zip')

    expect(h.instance.snapshot()).toMatchObject({ status: 'unsupported', error: '此文件类型暂不支持预览' })
  })

  it('ignores a stale response after a newer open wins', async () => {
    let resolveFirst: ((value: unknown) => void) | undefined
    const describe = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve }))
      .mockResolvedValueOnce({ ok: true, value: description({ path: 'README.md', route: 'markdown' }) })
    const readText = vi.fn().mockResolvedValue({ ok: true, value: textResponse({ path: 'README.md' }) })
    const h = controller({ describe, readText })

    const first = h.instance.open('src/app.ts')
    await h.instance.open('README.md')
    resolveFirst?.({ ok: true, value: description() })
    await first

    expect(h.instance.snapshot().target?.path).toBe('README.md')
  })

  it('keeps structured Remote error text for retry UI', async () => {
    const h = controller({
      describe: vi.fn().mockResolvedValue({ ok: false, error: { code: 'preview_changed', message: '文件已更新，请刷新' } }),
    })

    await h.instance.open('src/app.ts')

    expect(h.instance.snapshot()).toMatchObject({ status: 'error', error: '文件已更新，请刷新' })
  })

  it('refreshes the current path and delegates external opening', async () => {
    const h = controller()
    await h.instance.open('src/app.ts')
    await h.instance.refresh()
    await h.instance.external()

    expect(h.external).toHaveBeenCalledWith('src/app.ts')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { FilePreviewGateway } from '../src/index.ts'

function gateway(options: {
  lstat?: (path: string, opts?: { cwd?: string }, signal?: AbortSignal) => Promise<unknown>
  resolve?: (path: string, opts?: { cwd?: string; signal?: AbortSignal }) => Promise<unknown>
  stat?: (target: unknown, signal?: AbortSignal) => Promise<unknown>
  readText?: (target: unknown, signal?: AbortSignal) => Promise<string>
  readBytes?: (target: unknown, signal: AbortSignal | undefined, maxBytes: number) => Promise<Uint8Array>
  session?: { header: { cwd?: string } }
}) {
  const root = { targetKey: 'root', displayPath: 'C:/workspace' }
  const target = { targetKey: 'target', displayPath: 'C:/workspace/src/app.ts' }
  const ctx = {
    fs: {
      lstat: options.lstat ?? vi.fn().mockResolvedValue({ type: 'file', size: 10, version: 'v1' }),
      resolve: options.resolve ?? vi.fn(async (path: string) => path === 'C:/workspace' ? root : target),
      contains: vi.fn().mockReturnValue(true),
      stat: options.stat ?? vi.fn().mockResolvedValue({ type: 'file', size: 10, version: 'v1' }),
      readText: options.readText ?? vi.fn().mockResolvedValue('a\nb\nc'),
      readBytes: options.readBytes ?? vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
    },
    sessions: { get: vi.fn().mockReturnValue(options.session ?? { header: { cwd: 'C:/workspace' } }) },
  }
  const instance = Object.create(FilePreviewGateway.prototype) as FilePreviewGateway
  Object.defineProperty(instance, 'ctx', { value: ctx })
  return { instance, ctx }
}

describe('FilePreviewGateway', () => {
  it('rejects workspace traversal before reading content', async () => {
    const h = gateway({ resolve: vi.fn().mockRejectedValue(new Error('outside')) })

    await expect(h.instance.describe({ sessionId: 's1', path: '..\\secret.txt' }, new AbortController().signal))
      .rejects.toMatchObject({ code: 'preview_path_invalid' })
    expect(h.ctx.fs.resolve).not.toHaveBeenCalled()
    expect(h.ctx.fs.readText).not.toHaveBeenCalled()
  })

  it('paginates text and reports truncation with a version token', async () => {
    const h = gateway({ readText: vi.fn().mockResolvedValue('a\nb\nc\nd') })

    const result = await h.instance.readText({ sessionId: 's1', path: 'src/app.ts', offset: 1, limit: 2 }, new AbortController().signal)

    expect(result).toMatchObject({
      offset: 1,
      lines: [{ number: 2, text: 'b' }, { number: 3, text: 'c' }],
      totalLines: 4,
      version: 'v1',
      truncated: true,
    })
  })

  it('rejects stale reads when the file version changed', async () => {
    const h = gateway({})

    await expect(h.instance.readText({ sessionId: 's1', path: 'src/app.ts', offset: 0, limit: 10, version: 'old' }, new AbortController().signal))
      .rejects.toMatchObject({ code: 'preview_changed' })
  })
})

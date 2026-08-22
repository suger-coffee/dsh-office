// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { PreviewSurface } from '../src/client/PreviewSurface.tsx'

describe('PreviewSurface', () => {
  it('renders text content and preview actions', () => {
    const close = vi.fn()
    render(createElement(PreviewSurface as never, { matched: {
      preview: {
        target: { path: 'notes/demo.md', description: { route: 'markdown', mime: 'text/markdown', size: 12 } },
        status: 'ready',
        text: { lines: [{ number: 1, text: '# Hello' }] },
      },
      content: null,
      closePreview: close,
      refreshPreview: vi.fn(),
      externalPreview: vi.fn(),
    }}))
    expect(screen.getByRole('heading', { name: 'Hello' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '关闭预览' })).toBeTruthy()
  })

  it('renders bounded CSV bytes as a table', () => {
    const csv = btoa('name,score\nAda,10')
    render(createElement(PreviewSurface as never, { matched: {
      preview: {
        target: { path: 'notes/data.csv', description: { route: 'spreadsheet', mime: 'text/csv', size: 18 } },
        status: 'ready',
        bytes: { mime: 'text/csv', bytesBase64: csv },
      },
      content: null,
      closePreview: vi.fn(),
      refreshPreview: vi.fn(),
      externalPreview: vi.fn(),
    }}))
    expect(screen.getByText('Ada')).toBeTruthy()
    expect(screen.getByRole('table')).toBeTruthy()
  })

  it('does not leave Office files blank when a lazy parser is unavailable', () => {
    render(createElement(PreviewSurface as never, { matched: {
      preview: {
        target: { path: 'notes/report.xlsx', description: { route: 'spreadsheet', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 12 } },
        status: 'ready',
        bytes: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytesBase64: btoa('xlsx') },
      },
      content: null,
      closePreview: vi.fn(),
      refreshPreview: vi.fn(),
      externalPreview: vi.fn(),
    }}))
    expect(screen.getByRole('status').textContent).toContain('内嵌解析器尚未加载')
    expect(screen.getAllByRole('button', { name: '用默认应用打开' }).length).toBeGreaterThan(0)
  })
})

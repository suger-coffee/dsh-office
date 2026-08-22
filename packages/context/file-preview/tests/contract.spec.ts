import { describe, expect, it } from 'vitest'
import { previewRouteForPath } from '../src/routes.ts'

describe('file preview route registry', () => {
  it('routes markdown, images, pdf and office files', () => {
    expect(previewRouteForPath('notes.md')).toBe('markdown')
    expect(previewRouteForPath('photo.PNG')).toBe('image')
    expect(previewRouteForPath('manual.pdf')).toBe('pdf')
    expect(previewRouteForPath('table.xlsx')).toBe('spreadsheet')
    expect(previewRouteForPath('deck.pptx')).toBe('presentation')
  })

  it('falls back to text for source files and unsupported for unknown binaries', () => {
    expect(previewRouteForPath('src/app.ts')).toBe('text')
    expect(previewRouteForPath('archive.zip')).toBe('unsupported')
  })
})

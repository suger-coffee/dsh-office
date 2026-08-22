import type { DetailsSurfaceProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'

function dataUrl(mime: string, bytesBase64: string): string {
  return 'data:' + mime + ';base64,' + bytesBase64
}

function decodeBytes(bytesBase64: string): string {
  const raw = atob(bytesBase64)
  const bytes = Uint8Array.from(raw, char => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function parseDelimited(text: string, delimiter: ',' | '\t'): string[][] {
  return text.split(/\r?\n/u).filter(line => line.length > 0).slice(0, 200).map(line => {
    const cells: string[] = []
    let cell = ''
    let quoted = false
    for (let index = 0; index < line.length; index++) {
      const char = line[index]
      if (char === '"') {
        if (quoted && line[index + 1] === '"') { cell += '"'; index++ } else quoted = !quoted
      } else if (char === delimiter && !quoted) {
        cells.push(cell); cell = ''
      } else cell += char
    }
    cells.push(cell)
    return cells
  })
}

/** Read-only details surface for text, Markdown, images, SVG and PDF payloads. */
export function PreviewSurface({ matched }: DetailsSurfaceProps) {
  const { preview, content, closePreview, refreshPreview, externalPreview } = matched
  if (preview === null) return content
  const title = preview.target?.path ?? '文件预览'
  return (
    <div data-testid="file-preview-surface">
      <div>
        <span>{title}</span>
        <button type="button" aria-label="刷新预览" onClick={refreshPreview}>刷新</button>
        <button type="button" aria-label="用默认应用打开" onClick={externalPreview}>打开</button>
        <button type="button" aria-label="关闭预览" onClick={closePreview}>关闭</button>
      </div>
      {preview.status === 'loading' && <div>加载中…</div>}
      {(preview.status === 'error' || preview.status === 'unsupported') && (
        <div role="alert">{preview.error ?? '预览失败'}</div>
      )}
      {preview.status === 'ready' && preview.text !== undefined && (
        preview.target?.description.route === 'markdown'
          ? <MarkdownText text={preview.text.lines.map(line => line.text).join('\n')} />
          : <pre>{preview.text.lines.map(line => String(line.number) + ' ' + line.text).join('\n')}</pre>
      )}
      {preview.status === 'ready' && preview.bytes !== undefined && preview.bytes.mime.startsWith('image/') && (
        <img alt={title} src={dataUrl(preview.bytes.mime, preview.bytes.bytesBase64)} />
      )}
      {preview.status === 'ready' && preview.bytes !== undefined &&
        (preview.target?.description.route === 'spreadsheet') &&
        (preview.bytes.mime === 'text/csv' || preview.bytes.mime === 'text/tab-separated-values') && (
          <table><tbody>{parseDelimited(decodeBytes(preview.bytes.bytesBase64), preview.bytes.mime === 'text/tab-separated-values' ? '\t' : ',').map((row, rowIndex) => (
            <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
          ))}</tbody></table>
      )}
      {preview.status === 'ready' && preview.bytes !== undefined &&
        (preview.target?.description.route === 'spreadsheet' || preview.target?.description.route === 'document' || preview.target?.description.route === 'presentation') &&
        preview.bytes.mime !== 'text/csv' && preview.bytes.mime !== 'text/tab-separated-values' && (
          <div role="status">此 Office 文件的内嵌解析器尚未加载，请使用“用默认应用打开”。</div>
      )}
      {preview.status === 'ready' && preview.bytes?.mime === 'application/pdf' && (
        <iframe title={title} src={dataUrl(preview.bytes.mime, preview.bytes.bytesBase64)} />
      )}
    </div>
  )
}

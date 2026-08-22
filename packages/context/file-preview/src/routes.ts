export type PreviewRoute =
  | 'text'
  | 'markdown'
  | 'image'
  | 'svg'
  | 'pdf'
  | 'spreadsheet'
  | 'document'
  | 'presentation'
  | 'unsupported'

const MARKDOWN = new Set(['.md', '.markdown'])
const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp'])
const TEXT = new Set([
  '.txt', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.less',
  '.html', '.htm', '.xml', '.yaml', '.yml', '.toml', '.ini', '.sh', '.bash',
  '.ps1', '.py', '.rb', '.go', '.rs', '.java', '.c', '.h', '.cpp', '.hpp',
  '.sql', '.log', '.http', '.rest',
])

/** Select the first-party renderer route for a file name. */
export function previewRouteForPath(path: string): PreviewRoute {
  const dot = path.lastIndexOf('.')
  const ext = dot === -1 ? '' : path.slice(dot).toLowerCase()
  if (MARKDOWN.has(ext)) return 'markdown'
  if (IMAGES.has(ext)) return 'image'
  if (ext === '.svg') return 'svg'
  if (ext === '.pdf') return 'pdf'
  if (ext === '.csv' || ext === '.tsv' || ext === '.xlsx' || ext === '.xlsm' || ext === '.xls') return 'spreadsheet'
  if (ext === '.docx' || ext === '.dotx') return 'document'
  if (ext === '.pptx' || ext === '.pptm') return 'presentation'
  if (TEXT.has(ext) || ext === '') return 'text'
  return 'unsupported'
}

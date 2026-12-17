import { createReadStream, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { assetMimeType, isAssetNamespace } from '../../src/assets/assetPackFormat.ts'
import { isCatalogAsset } from '../../src/assets/runtimeAssetCatalog.ts'

/** Serve only runtime paths from the source directory, with media seek support. */
export function createAssetDevMiddleware(source: string) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const rawPath = (req.url ?? '').split('?')[0] ?? ''
    let path: string
    try {
      path = decodeURIComponent(rawPath)
    } catch {
      next()
      return
    }
    if (!isAssetNamespace(path)) {
      next()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const mime = assetMimeType(path)
    if (!mime || !isCatalogAsset(path)) {
      res.writeHead(404).end()
      return
    }
    let filename: string
    let size: number
    try {
      const root = realpathSync(source)
      filename = realpathSync(resolve(root, `.${path}`))
      const child = relative(root, filename)
      if (!child || isAbsolute(child) || child === '..' || child.startsWith(`..${sep}`))
        throw new Error('Asset outside source root')
      const stat = statSync(filename)
      if (!stat.isFile() || !stat.size) throw new Error('Not a file')
      size = stat.size
    } catch {
      res.writeHead(404).end()
      return
    }
    let start = 0
    let end = size - 1
    let status = 200
    const headers: Record<string, string> = {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
    }
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      if (match && (match[1] || match[2])) {
        start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
        end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
      }
      if (
        !match ||
        (!match[1] && !match[2]) ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start >= size ||
        end < start
      ) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
        return
      }
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`
      status = 206
    }
    headers['Content-Length'] = String(end - start + 1)
    res.writeHead(status, headers)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const stream = createReadStream(filename, { start, end })
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  }
}

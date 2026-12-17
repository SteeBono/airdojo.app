import type { CDPSession, Page } from '@playwright/test'
import { closeSync, openSync, renameSync, rmSync, writeSync } from 'node:fs'

export async function collectMemory(page: Page, cdp: CDPSession) {
  // Match Phase 2's settling protocol, with additional delays controlled by the caller.
  const live = await page.evaluate(
    () =>
      new Promise<{
        timeOrigin: number
        elements: number
        canvases: number
        hidden: boolean
      }>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve({
              timeOrigin: performance.timeOrigin,
              elements: document.querySelectorAll('*').length,
              canvases: document.querySelectorAll('canvas').length,
              hidden: document.hidden,
            }),
          ),
        ),
      ),
  )
  if (live.hidden) throw new Error('Keep the browser in the foreground')
  if (live.canvases !== 0) throw new Error('Memory must be sampled outside the scene')
  await cdp.send('HeapProfiler.collectGarbage')
  const heap = (await cdp.send('Runtime.getHeapUsage')) as {
    usedSize: number
    backingStorageSize?: number
  }
  const dom = await cdp.send('Memory.getDOMCounters')
  return {
    jsHeapBytes: heap.usedSize,
    backingStorageBytes: heap.backingStorageSize ?? null,
    dom,
    live,
  }
}

export async function globalListenerCounts(cdp: CDPSession) {
  const result: Record<string, Record<string, number>> = {}
  // Release inspector handles immediately; do not retain targets or listener functions.
  const objectGroup = 'airdojo-leak-listeners'
  try {
    for (const expression of ['window', 'document']) {
      const { result: remote } = await cdp.send('Runtime.evaluate', { expression, objectGroup })
      if (!remote.objectId) throw new Error(`Cannot inspect ${expression}`)
      const { listeners } = await cdp.send('DOMDebugger.getEventListeners', {
        objectId: remote.objectId,
      })
      const counts: Record<string, number> = {}
      for (const listener of listeners) counts[listener.type] = (counts[listener.type] ?? 0) + 1
      result[expression] = counts
    }
  } finally {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup })
  }
  return result
}

/** Write chunks immediately; never retain the heap graph in the browser or a Node array. */
export async function takeHeapSnapshot(cdp: CDPSession, path: string) {
  const temporary = `${path}.partial`
  const fd = openSync(temporary, 'w')
  let bytes = 0
  let writeError: unknown
  const onChunk = ({ chunk }: { chunk: string }) => {
    if (writeError) return
    try {
      // Buffer avoids splitting a multi-byte character on a partial write.
      const buffer = Buffer.from(chunk, 'utf8')
      let offset = 0
      while (offset < buffer.length) {
        const written = writeSync(fd, buffer, offset, buffer.length - offset)
        if (written === 0) throw new Error('Heap snapshot write returned zero bytes')
        offset += written
      }
      bytes += buffer.length
    } catch (error) {
      writeError = error
    }
  }
  cdp.on('HeapProfiler.addHeapSnapshotChunk', onChunk)
  try {
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
    if (writeError) throw writeError
    if (!bytes) throw new Error('No snapshot chunks received')
  } catch (error) {
    cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk)
    closeSync(fd)
    rmSync(temporary, { force: true })
    throw error
  }
  cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk)
  closeSync(fd)
  renameSync(temporary, path)
  return bytes
}

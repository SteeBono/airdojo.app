import { existsSync, mkdirSync, renameSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const names = ['models', 'audio', 'environment']
const source = join(root, 'public')
const destination = join(root, 'assets-src')
const moves = []
// Validate the entire move plan before changing anything. Never overwrite local media.
for (const name of names) {
  const from = join(source, name)
  const to = join(destination, name)
  if (existsSync(from) && existsSync(to)) {
    throw new Error(`Both public/${name} and assets-src/${name} exist. Merge them manually first.`)
  }
  if (existsSync(from)) {
    if (!lstatSync(from).isDirectory()) throw new Error(`Expected a directory: ${from}`)
    moves.push({ from, to })
  } else if (existsSync(to) && !lstatSync(to).isDirectory()) {
    throw new Error(`Expected a directory: ${to}`)
  }
}
mkdirSync(destination, { recursive: true })
for (const { from, to } of moves) {
  renameSync(from, to)
  console.log(`[AirDojo] Moved ${from} -> ${to}`)
}
console.log('[AirDojo] Asset migration complete. No files copied or deleted.')

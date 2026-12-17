// @vitest-environment node
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import { writeOfflineBuild } from './build'

it('includes every split runtime chunk and versions changes to lazy modules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'airdojo-offline-'))
  const paths = [
    'index.html',
    'assets/wasm/rocketSim.mjs',
    'assets/wasm/rocketSim.wasm',
    `airdojo.${createHash('sha256').update('packed resources').digest('hex').slice(0, 20)}.data`,
    `airdojo.${createHash('sha256').update('second pack').digest('hex').slice(0, 20)}.data`,
    'assets/index-abc.js',
    'assets/PracticeRoute-def.js',
    'assets/RingsSession-ghi.js',
    'assets/shared-jkl.js',
    'assets/game-mno.css',
    'assets/shared-jkl.js.map',
  ]
  try {
    for (const path of paths) {
      const target = join(dir, path)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(
        target,
        path === paths[3] ? 'packed resources' : path === paths[4] ? 'second pack' : path,
      )
    }
    const manifest = () =>
      JSON.parse(readFileSync(join(dir, 'airdojo-assets.json'), 'utf8')) as {
        version: string
        files: { url: string; bytes: number; sha256: string }[]
      }
    writeOfflineBuild(dir)
    const first = manifest()
    expect(first.files.map((file) => file.url)).toEqual(
      paths
        .filter((path) => !path.endsWith('.map'))
        .map((path) => `/${path}`)
        .sort(),
    )
    for (const file of first.files) {
      const bytes = readFileSync(join(dir, file.url.slice(1)))
      expect(file.bytes).toBe(bytes.length)
      expect(file.sha256).toBe(createHash('sha256').update(bytes).digest('hex'))
    }
    writeOfflineBuild(dir)
    expect(manifest().version).toBe(first.version)
    writeFileSync(join(dir, 'assets/RingsSession-ghi.js'), 'updated')
    writeOfflineBuild(dir)
    expect(manifest().version).not.toBe(first.version)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

import { fileURLToPath } from 'node:url'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { auditAssetSource, assertMigratedAssets } from './build.ts'

const source = fileURLToPath(new URL('../../assets-src/', import.meta.url))
assertMigratedAssets(fileURLToPath(new URL('../../public/', import.meta.url)))
const audit = auditAssetSource(source)
const size = (paths) => paths.reduce((total, path) => total + statSync(join(source, path)).size, 0)
for (const [label, paths] of [
  ['Included runtime assets', audit.included],
  ['Unconfigured media (excluded)', audit.unconfigured],
  ['Authoring files (excluded)', audit.authoring],
]) {
  console.log(`${label}: ${paths.length}, ${(size(paths) / 1e6).toFixed(3)} MB`)
}
for (const path of audit.unconfigured) console.log(`  Unconfigured: ${path}`)
for (const path of audit.missingOptional) console.warn(`  Optional audio missing: ${path}`)
for (const path of audit.missingRequired) console.error(`  Required asset missing: ${path}`)
if (audit.missingRequired.length) process.exitCode = 1

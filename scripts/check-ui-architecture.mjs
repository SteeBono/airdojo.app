import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const src = join(root, 'src')
const normalized = (path) => relative(root, path).split(sep).join('/')

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

const files = walk(src)
const paths = new Set(files)
const errors = []
const stems = new Map()
let localImports = 0
let uiImports = 0

for (const path of files) {
  if (!/\.(ts|tsx)$/.test(path) || path.endsWith('.d.ts')) continue
  const key = normalized(path)
    .replace(/\.(ts|tsx)$/, '')
    .toLowerCase()
  const previous = stems.get(key)
  if (previous) errors.push(`Ambiguous module names: ${previous} and ${normalized(path)}`)
  stems.set(key, normalized(path))
}

function localTarget(path, specifier) {
  const base = specifier.startsWith('@/')
    ? resolve(src, specifier.slice(2))
    : resolve(dirname(path), specifier)
  return [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.d.ts`,
    `${base}.js`,
    `${base}.mjs`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ].find((candidate) => paths.has(candidate) && statSync(candidate).isFile())
}

for (const path of files) {
  if (!['.ts', '.tsx'].includes(extname(path))) continue
  const name = normalized(path)
  const code = readFileSync(path, 'utf8')
  const ast = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true)
  function visit(node) {
    let specifier
    let typeOnly = false
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        specifier = node.moduleSpecifier.text
        typeOnly = ts.isImportDeclaration(node)
          ? Boolean(node.importClause?.isTypeOnly)
          : node.isTypeOnly
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifier = node.arguments[0].text
    }
    if (specifier) {
      const isLocal = specifier.startsWith('@/') || specifier.startsWith('.')
      const target = isLocal ? localTarget(path, specifier) : undefined
      if (isLocal) {
        localImports++
        if (!target) errors.push(`${name}: unresolved local import ${specifier}`)
      }
      if (name.startsWith('src/ui/')) {
        uiImports++
        const targetName = target && normalized(target)
        if (targetName?.startsWith('src/pages/'))
          errors.push(`${name}: shared UI imports a page (${specifier})`)
        if (
          !typeOnly &&
          (targetName?.startsWith('src/three/') ||
            targetName?.startsWith('src/physics/') ||
            /^(three|@react-three\/)/.test(specifier))
        ) {
          errors.push(
            `${name}: shared DOM UI imports a runtime renderer or physics module (${specifier})`,
          )
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
}

// Prevent the initial DOM shell from importing gameplay through a transitive static edge.
// Dynamic imports are deliberately not traversed: they are the code-splitting boundary.
const eagerModules = new Set()
function checkEntry(path, chain = []) {
  if (eagerModules.has(path)) return
  eagerModules.add(path)
  const name = normalized(path)
  const trace = [...chain, name]
  if (/^src\/(three|physics|vehicle)\//.test(name) || name === 'src/startup/GameplayWarmup.tsx') {
    errors.push(`Initial shell imports gameplay: ${trace.join(' -> ')}`)
  }
  const ast = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true)
  for (const node of ast.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue
    if (ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly : node.isTypeOnly) continue
    const specifier = node.moduleSpecifier.text
    if (/^(three(?:\/|$)|@react-three\/)/.test(specifier)) {
      errors.push(`Initial shell imports renderer: ${trace.join(' -> ')} -> ${specifier}`)
    }
    if (!specifier.startsWith('@/') && !specifier.startsWith('.')) continue
    const target = localTarget(path, specifier)
    if (target && /\.(?:ts|tsx|js|mjs)$/.test(target) && !target.endsWith('.d.ts')) {
      checkEntry(target, trace)
    }
  }
}
checkEntry(join(src, 'main.tsx'))

if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(
    `UI architecture OK: ${localImports} local imports, ${uiImports} UI imports, ${stems.size} unique module names, ${eagerModules.size} eager entry modules.`,
  )
}

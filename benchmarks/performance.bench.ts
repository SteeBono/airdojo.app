import { expect, test, type Page, type CDPSession } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { cpus, platform, arch, totalmem } from 'node:os'
import { summarizeFrames } from './metrics'
import type { BenchmarkFrame } from '../src/diagnostics/benchmarkProbe'

const home = (page: Page) => page.getByRole('heading', { name: 'AirDojo', exact: true })
const playPause = (page: Page) => page.getByRole('button', { name: /· Pause$/ })
const durationMs = 10_000
const warmupMs = 3_000
const lifecycleCycles = 5

async function ready(page: Page) {
  await expect(playPause(page)).toBeVisible({ timeout: 120_000 })
  await expect(page.locator('[data-gameplay-blocked]')).toHaveCount(0)
  await expect(page.locator('[data-gameplay-input]')).toBeAttached()
  await expect(page.locator('canvas')).toHaveCount(1)
}

async function exitGameplay(page: Page) {
  await playPause(page).click()
  await page.getByRole('link', { name: 'Exit to main menu' }).click()
  await expect(home(page)).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
}

async function openTraining(page: Page, mode: 'Free Play' | 'Rings Maps') {
  const start = performance.now()
  await page.getByRole('link', { name: 'Play', exact: true }).click()
  if (mode === 'Free Play') await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: mode, exact: true }).click()
  if (mode === 'Rings Maps') await page.getByRole('link', { name: /Start training/ }).click()
  await ready(page)
  return performance.now() - start
}

async function setToggle(page: Page, name: string, value: boolean) {
  const toggle = page.getByRole('switch', { name, exact: true })
  if ((await toggle.getAttribute('aria-checked')) !== String(value)) await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', String(value))
}

async function setStepper(page: Page, name: string, choices: string[], value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await expect(field).toBeVisible()
  const index = choices.indexOf((await field.getAttribute('aria-valuetext')) ?? '')
  const target = choices.indexOf(value)
  if (index < 0 || target < 0) throw new Error(`Unknown ${name} value`)
  const direction = index < target ? 'Increase' : 'Decrease'
  for (let step = 0; step < Math.abs(index - target); step++) {
    await page.getByRole('button', { name: `${direction} ${name}`, exact: true }).click()
  }
  await expect(field).toHaveAttribute('aria-valuetext', value)
}

async function configure(
  page: Page,
  ultraLight: boolean,
  adaptive: boolean,
  scale: string,
  fps = 'Unlimited',
) {
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await setStepper(
    page,
    'FPS limit',
    ['Unlimited', '30 FPS', '60 FPS', '90 FPS', '120 FPS', '144 FPS', '165 FPS', '240 FPS'],
    fps,
  )
  await setStepper(page, 'Render resolution', ['Auto', '50%', '75%', '100%', '150%', '200%'], scale)
  await setStepper(page, 'Environment quality', ['Minimal', 'Standard', 'Enhanced'], 'Enhanced')
  await setToggle(page, 'Ultra-light mode', ultraLight)
  await setToggle(page, 'Adaptive resolution', adaptive)
  await setToggle(page, 'Anti-aliasing', true)
  await setToggle(page, 'Physics interpolation', true)
  await setToggle(page, 'Show FPS counter', true)
  await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  await expect(home(page)).toBeVisible()
}

async function capture(page: Page, ms: number) {
  // The time interval is the measurement itself, not a sleep used for readiness.
  const frames = await page.evaluate(async (duration) => {
    const probe = window.__AIRDOJO_BENCHMARK__
    if (!probe) throw new Error('Benchmark probe missing')
    const frames: BenchmarkFrame[] = []
    const deadline = performance.now() + duration
    probe.onFrame = (frame) => {
      if (frame.timestamp <= deadline) frames.push(frame)
    }
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, duration))
      if (document.hidden) throw new Error('Benchmark tab became hidden')
      return frames
    } finally {
      delete probe.onFrame
    }
  }, ms)
  if (frames.length < 2)
    throw new Error(
      'No rendered frames collected. Rebuild production with the benchmark probe installed.',
    )
  return frames
}

async function heapSnapshot(page: Page, cdp: CDPSession | undefined) {
  let jsHeapBytes: number | null = null
  let garbageCollected = false
  if (cdp) {
    try {
      await cdp.send('HeapProfiler.collectGarbage')
      garbageCollected = true
      jsHeapBytes = (await cdp.send('Runtime.getHeapUsage')).usedSize
    } catch {
      /* CDP can be disabled by browser policy. */
    }
  }
  const wasmLinearBytes = await page.evaluate(
    () => window.__AIRDOJO_BENCHMARK__?.readWasmBytes?.() ?? null,
  )
  return { jsHeapBytes, garbageCollected, wasmLinearBytes }
}

async function rendererInfo(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    // The existing WebGL2 context is already mounted by the application.
    const gl = canvas?.getContext('webgl2')
    if (!gl) return null
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
      vendor: String(gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR)),
      antialias: gl.getContextAttributes()?.antialias ?? null,
    }
  })
}

async function cacheSnapshot(page: Page) {
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 180_000,
    })
    .toBe(true)
  return page.evaluate(async () => {
    const response = await fetch('/airdojo-assets.json')
    if (!response.ok) throw new Error('Asset manifest missing')
    const manifest = (await response.json()) as {
      version: string
      files: { url: string; bytes: number }[]
    }
    const cache = await caches.open(`airdojo-game-${manifest.version}`)
    const keys = new Set((await cache.keys()).map((request) => new URL(request.url).pathname))
    const packs = manifest.files.filter((file) => /^\/airdojo\.[a-f0-9]{20}\.data$/.test(file.url))
    return {
      version: manifest.version,
      packs: packs.map((pack) => ({ ...pack, cached: keys.has(pack.url) })),
      missing: manifest.files.filter((file) => !keys.has(file.url)).map((file) => file.url),
    }
  })
}

function htmlEscape(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )
}

function formatNumber(value: number) {
  return value.toFixed(2)
}

test('AirDojo production performance benchmark', async ({ page, context, browser }, testInfo) => {
  const scenarios: Array<{
    name: string
    loadingMs: number
    graphics: Awaited<ReturnType<typeof rendererInfo>>
    metrics: ReturnType<typeof summarizeFrames>
    frames: BenchmarkFrame[]
    warmupFrames?: BenchmarkFrame[]
  }> = []
  const lifecycle: Array<{
    cycle: number
    mode: string
    loadingMs: number
    memory: Awaited<ReturnType<typeof heapSnapshot>>
  }> = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.__AIRDOJO_BENCHMARK__ = {}
  })
  let cdp: CDPSession | undefined
  let startup:
    | {
        coldMs: number
        warmMs: number
        coldCache: Awaited<ReturnType<typeof cacheSnapshot>>
        warmCache: Awaited<ReturnType<typeof cacheSnapshot>>
      }
    | undefined
  let baseline: Awaited<ReturnType<typeof heapSnapshot>> | undefined
  let failure: string | undefined
  const environment = {
    date: new Date().toISOString(),
    browser: browser.version(),
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'bundled-chromium',
    os: platform(),
    architecture: arch(),
    cpu: cpus()[0]?.model,
    logicalCpus: cpus().length,
    hostMemoryBytes: totalmem(),
    viewport: page.viewportSize(),
    headless: testInfo.project.use.headless,
    warmupMs,
    durationMs,
    lifecycleCycles,
  }
  try {
    try {
      cdp = await context.newCDPSession(page)
    } catch {
      /* Optional heap measurements. */
    }
    const coldStart = performance.now()
    await page.goto('/')
    await expect(home(page)).toBeVisible({ timeout: 300_000 })
    const coldMs = performance.now() - coldStart
    const coldCache = await cacheSnapshot(page)
    expect(coldCache.missing).toEqual([])
    expect(coldCache.packs).toHaveLength(1)
    expect(coldCache.packs[0]?.cached).toBe(true)
    const warmStart = performance.now()
    await page.reload()
    await expect(home(page)).toBeVisible({ timeout: 180_000 })
    const warmMs = performance.now() - warmStart
    const warmCache = await cacheSnapshot(page)
    expect(warmCache).toEqual(coldCache)
    startup = { coldMs, warmMs, coldCache, warmCache }

    for (const profile of [
      {
        name: 'Free Play / Enhanced / first entry',
        ultra: false,
        adaptive: false,
        scale: '100%',
        fps: 'Unlimited',
      },
      {
        name: 'Free Play / Enhanced / warm entry',
        ultra: false,
        adaptive: false,
        scale: '100%',
        fps: 'Unlimited',
      },
      {
        name: 'Free Play / Ultra-light / warm entry',
        ultra: true,
        adaptive: false,
        scale: '100%',
        fps: 'Unlimited',
      },
      {
        name: 'Free Play / 30 FPS cap',
        ultra: false,
        adaptive: false,
        scale: '100%',
        fps: '30 FPS',
      },
      {
        name: 'Free Play / Adaptive / 200% ceiling',
        ultra: false,
        adaptive: true,
        scale: '200%',
        fps: 'Unlimited',
      },
    ]) {
      await test.step(profile.name, async () => {
        await configure(page, profile.ultra, profile.adaptive, profile.scale, profile.fps)
        const loadingMs = await openTraining(page, 'Free Play')
        const graphics = await rendererInfo(page)
        const warmupFrames = await capture(page, warmupMs)
        const frames = await capture(page, durationMs)
        await ready(page)
        scenarios.push({
          name: profile.name,
          loadingMs,
          graphics,
          metrics: summarizeFrames(frames),
          frames,
          warmupFrames: profile.adaptive ? warmupFrames : undefined,
        })
        await exitGameplay(page)
      })
    }

    await configure(page, false, false, '100%')
    await test.step('Rings', async () => {
      const loadingMs = await openTraining(page, 'Rings Maps')
      const graphics = await rendererInfo(page)
      await capture(page, warmupMs)
      const frames = await capture(page, durationMs)
      await ready(page)
      scenarios.push({
        name: 'Rings / Enhanced',
        loadingMs,
        graphics,
        metrics: summarizeFrames(frames),
        frames,
      })
      await exitGameplay(page)
    })
    await test.step('Garage', async () => {
      const start = performance.now()
      await page.getByRole('link', { name: 'Garage', exact: true }).click()
      await expect(page.locator('canvas')).toHaveCount(1)
      const loadingMs = performance.now() - start
      await capture(page, warmupMs)
      const graphics = await rendererInfo(page)
      const frames = await capture(page, durationMs)
      scenarios.push({
        name: 'Garage / Enhanced (30 FPS internal cap)',
        loadingMs,
        graphics,
        metrics: summarizeFrames(frames),
        frames,
      })
      await page.getByRole('link', { name: 'Main menu', exact: true }).click()
      await expect(home(page)).toBeVisible()
      await expect(page.locator('canvas')).toHaveCount(0)
    })

    baseline = await heapSnapshot(page, cdp)
    for (let cycle = 1; cycle <= lifecycleCycles; cycle++) {
      await test.step(`Lifecycle ${cycle}/${lifecycleCycles}`, async () => {
        const mode = cycle % 2 ? 'Free Play' : 'Rings Maps'
        const loadingMs = await openTraining(page, mode)
        await exitGameplay(page)
        lifecycle.push({ cycle, mode, loadingMs, memory: await heapSnapshot(page, cdp) })
      })
    }
    expect(errors).toEqual([])
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    const report = {
      schemaVersion: 1,
      environment,
      startup,
      scenarios,
      baseline,
      lifecycle,
      errors,
      failure: failure ?? null,
    }
    const json = JSON.stringify(report, null, 2)
    const rows = scenarios
      .map(
        ({ name, loadingMs, metrics: m }) =>
          `<tr><td>${htmlEscape(name)}</td>${[loadingMs, m.averageFps, m.onePercentLowFps, m.p95FrameMs, m.p99FrameMs, m.meanDrawCalls, m.meanTriangles, m.dpr.min, m.dpr.max].map((n) => `<td>${formatNumber(n)}</td>`).join('')}</tr>`,
      )
      .join('')
    const summary = JSON.stringify(
      {
        ...report,
        scenarios: scenarios.map(({ name, loadingMs, graphics, metrics }) => ({
          name,
          loadingMs,
          graphics,
          metrics,
        })),
      },
      null,
      2,
    )
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>AirDojo performance benchmark</title><style>body{font:15px system-ui;background:#0d1724;color:#e2e8f0;margin:32px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #38516c;padding:8px;text-align:right}td:first-child,th:first-child{text-align:left}th{background:#193b51}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#142235;padding:16px}</style><h1>AirDojo performance benchmark</h1><p>${failure ? 'Incomplete run: ' + htmlEscape(failure) : 'Completed run'}</p><p>Actual draw intervals; static scene samples, not GPU timing or competitive gameplay. Garage loading means canvas attached, not assets fully ready.</p><table><thead><tr>${['Scenario', 'Loading ms', 'Mean FPS', '1% low', 'P95 ms', 'P99 ms', 'Draw calls', 'Triangles', 'Min DPR', 'Max DPR'].map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><h2>Metadata, startup and lifecycle</h2><pre>${htmlEscape(summary)}</pre></html>`
    const jsonPath = testInfo.outputPath('benchmark.json')
    const htmlPath = testInfo.outputPath('benchmark.html')
    await writeFile(jsonPath, json)
    await writeFile(htmlPath, html)
    await testInfo.attach('benchmark.json', { path: jsonPath, contentType: 'application/json' })
    await testInfo.attach('benchmark.html', { path: htmlPath, contentType: 'text/html' })
    console.log(`Benchmark reports:\n${jsonPath}\n${htmlPath}`)
    await cdp?.detach().catch(() => undefined)
  }
})

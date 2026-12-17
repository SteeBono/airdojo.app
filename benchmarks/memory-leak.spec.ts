import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { configure, exitGameplay, home, openTraining, ready } from './phase2Helpers'
import { collectMemory, globalListenerCounts, takeHeapSnapshot } from './memoryLeakDiagnostics'

const cycles = Number(process.env.AIRDOJO_LEAK_CYCLES ?? 10)
const dwellMs = 750
const snapshotsEnabled = process.env.AIRDOJO_LEAK_SNAPSHOTS !== '0'
const profiles = [
  { name: 'menus only', mode: 'menus', probe: false },
  { name: 'Free Play only', mode: 'Free Play', probe: false },
  { name: 'Rings only', mode: 'Rings Maps', probe: false },
  { name: 'Garage only', mode: 'Garage', probe: false },
  { name: 'alternating without probe', mode: 'alternating', probe: false },
  { name: 'alternating with probe', mode: 'alternating', probe: true },
] as const

type Mode = (typeof profiles)[number]['mode']
type Memory = Awaited<ReturnType<typeof collectMemory>>

// A delay is intentional here: it is the experimental variable, not a readiness workaround.
const idle = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function runCycle(page: Page, mode: Mode, index: number, probe: boolean) {
  const actual = mode === 'alternating' ? (index % 2 === 0 ? 'Free Play' : 'Rings Maps') : mode
  if (actual === 'menus') {
    // Same menu navigation and course picker used by the training tests, but no 3D scene.
    await page.getByRole('link', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
    await page.getByRole('link', { name: 'Rings Maps', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Select course' })).toBeVisible()
    await expect(page.locator('canvas')).toHaveCount(0)
    await idle(dwellMs)
    await page.getByRole('link', { name: 'Back to Play', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
    await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  } else if (actual === 'Garage') {
    await page.getByRole('link', { name: 'Garage', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Garage', exact: true })).toBeVisible()
    await expect(page.locator('canvas')).toBeVisible()
    await idle(dwellMs)
    await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  } else {
    await openTraining(page, actual)
    if (probe) {
      // Reproduce Phase 2's observer and remove it before leaving gameplay.
      const frames = await page.evaluate(async (ms) => {
        const observer = window.__AIRDOJO_BENCHMARK__!
        let count = 0
        observer.onFrame = () => {
          count++
        }
        try {
          await new Promise<void>((resolve) => setTimeout(resolve, ms))
          return count
        } finally {
          delete observer.onFrame
        }
      }, dwellMs)
      expect(frames).toBeGreaterThan(0)
    } else await idle(dwellMs)
    await ready(page)
    await exitGameplay(page)
  }
  await expect(home(page)).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  return actual
}

for (const profile of profiles) {
  test(`memory leak isolation: ${profile.name}`, async ({ page, context }, testInfo) => {
    if (!Number.isInteger(cycles) || cycles < 2 || cycles > 100)
      throw new Error('AIRDOJO_LEAK_CYCLES must be 2–100')
    if (profile.probe)
      await page.addInitScript(() => {
        window.__AIRDOJO_BENCHMARK__ = {}
      })
    const cdp = await context.newCDPSession(page)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const samples: { cycle: number; mode: string; memory: Memory }[] = []
    const settled: { phase: string; idleMs: number; memory: Memory }[] = []
    const listenerCounts: Record<string, Awaited<ReturnType<typeof globalListenerCounts>>> = {}
    const listenerErrors: Record<string, string> = {}
    const snapshotFiles: { phase: string; file: string; bytes: number }[] = []
    let analysis: unknown = null
    let analysisError: string | null = null
    let failure: string | null = null
    let assetVersion: string | null = null
    let baseline: Memory | undefined
    let after: Memory | undefined
    try {
      await page.goto('/')
      await expect(home(page)).toBeVisible({ timeout: 300_000 })
      await expect
        .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
          timeout: 180_000,
        })
        .toBe(true)
      assetVersion = await page.evaluate(async () => {
        const response = await fetch('/airdojo-assets.json')
        if (!response.ok) throw new Error('Missing production manifest')
        return ((await response.json()) as { version: string }).version
      })
      await configure(page, false, false, '100%')
      for (let i = 0; i < 4; i++) await runCycle(page, profile.mode, i, profile.probe)
      await idle(1500)
      settled.push({ phase: 'baseline', idleMs: 1500, memory: await collectMemory(page, cdp) })
      await idle(3500)
      settled.push({ phase: 'baseline', idleMs: 5000, memory: await collectMemory(page, cdp) })
      try {
        listenerCounts.baseline = await globalListenerCounts(cdp)
      } catch (error) {
        listenerErrors.baseline = String(error)
      }
      baseline = await collectMemory(page, cdp)
      if (snapshotsEnabled) {
        const file = 'baseline.heapsnapshot'
        snapshotFiles.push({
          phase: 'baseline',
          file,
          bytes: await takeHeapSnapshot(cdp, testInfo.outputPath(file)),
        })
      }
      // Re-sample after snapshot GC so the measured baseline includes its effects.
      baseline = await collectMemory(page, cdp)
      for (let i = 0; i < cycles; i++) {
        const mode = await runCycle(page, profile.mode, i, profile.probe)
        const memory = await collectMemory(page, cdp)
        expect(memory.live.timeOrigin).toBe(baseline.live.timeOrigin)
        samples.push({ cycle: i + 1, mode, memory })
        console.log(
          `${profile.name}: ${i + 1}/${cycles} · ${memory.dom.nodes} DOM nodes · ${memory.dom.jsEventListeners} listeners`,
        )
      }
      await idle(1500)
      settled.push({ phase: 'final', idleMs: 1500, memory: await collectMemory(page, cdp) })
      await idle(3500)
      settled.push({ phase: 'final', idleMs: 5000, memory: await collectMemory(page, cdp) })
      try {
        listenerCounts.final = await globalListenerCounts(cdp)
      } catch (error) {
        listenerErrors.final = String(error)
      }
      after = await collectMemory(page, cdp)
      if (snapshotsEnabled) {
        const file = 'final.heapsnapshot'
        snapshotFiles.push({
          phase: 'final',
          file,
          bytes: await takeHeapSnapshot(cdp, testInfo.outputPath(file)),
        })
        after = await collectMemory(page, cdp)
        try {
          analysis = JSON.parse(
            execFileSync(
              process.execPath,
              [
                'benchmarks/analyze-heap.mjs',
                testInfo.outputPath('baseline.heapsnapshot'),
                testInfo.outputPath(file),
              ],
              { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 120_000 },
            ),
          )
        } catch (error) {
          analysisError = String(error)
        }
      }
      expect(after.live.timeOrigin).toBe(baseline.live.timeOrigin)
      expect(errors).toEqual([])
      expect(analysisError, 'Heap snapshot analysis failed').toBeNull()
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      const delta =
        baseline && after
          ? {
              jsHeapBytes: after.jsHeapBytes - baseline.jsHeapBytes,
              nodes: after.dom.nodes - baseline.dom.nodes,
              listeners: after.dom.jsEventListeners - baseline.dom.jsEventListeners,
              connectedElements: after.live.elements - baseline.live.elements,
            }
          : null
      const report = {
        schemaVersion: 1,
        profile,
        browser: context.browser()?.version(),
        channel: process.env.PLAYWRIGHT_CHANNEL ?? null,
        assetVersion,
        cycles,
        dwellMs,
        snapshotsEnabled,
        baseline,
        after,
        delta,
        samples,
        settled,
        listenerCounts,
        listenerErrors,
        snapshotFiles,
        analysis,
        analysisError,
        errors,
        failure,
      }
      const filename = `memory-leak-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`
      const path = testInfo.outputPath(filename)
      try {
        await writeFile(path, JSON.stringify(report, null, 2))
        await testInfo.attach(filename, { path, contentType: 'application/json' })
        console.log(`Memory leak report: ${path}`)
      } finally {
        await cdp.detach().catch(() => undefined)
      }
    }
  })
}

import { expect, test, type Page, type CDPSession, type TestInfo } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { cpus, platform, totalmem } from 'node:os'
import { configure, exitGameplay, home, openTraining, ready, rendererInfo } from './phase2Helpers'
import { summarizeFrames } from './metrics'
import { summarizeDurations, summarizeMemory } from './phase2Metrics'
import { DRIVING_SCRIPT, type DrivingSegment } from './phase2Input'
import type { BenchmarkFrame, BenchmarkProbe } from '../src/diagnostics/benchmarkProbe'

const lifecycleCycles = Number(process.env.AIRDOJO_MEMORY_CYCLES ?? 50)
const dwellMs = 750
const warmupMs = 3_000
const dynamicMs = DRIVING_SCRIPT.at(-1)!.untilMs

async function startup(page: Page) {
  await page.goto('/')
  await expect(home(page)).toBeVisible({ timeout: 300_000 })
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 180_000,
    })
    .toBe(true)
  return page.evaluate(async () => {
    const response = await fetch('/airdojo-assets.json')
    if (!response.ok) throw new Error('Production asset manifest missing')
    const manifest = (await response.json()) as { version: string }
    return manifest.version
  })
}

async function environment(page: Page, testInfo: TestInfo) {
  return {
    date: new Date().toISOString(),
    browser: page.context().browser()?.version(),
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'bundled-chromium',
    os: platform(),
    cpu: cpus()[0]?.model,
    logicalCpus: cpus().length,
    hostMemoryBytes: totalmem(),
    viewport: page.viewportSize(),
    headless: testInfo.project.use.headless,
    devicePixelRatio: await page.evaluate(() => devicePixelRatio),
  }
}

function escapeHtml(text: string) {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
}

async function report(testInfo: TestInfo, filename: string, data: object, summary: object) {
  const jsonPath = testInfo.outputPath(`${filename}.json`)
  const htmlPath = testInfo.outputPath(`${filename}.html`)
  await writeFile(jsonPath, JSON.stringify(data, null, 2))
  await writeFile(
    htmlPath,
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>AirDojo ${filename}</title><style>body{font:15px system-ui;background:#0d1724;color:#e2e8f0;margin:32px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#142235;padding:16px}</style><h1>AirDojo ${filename}</h1><p>Raw data is in the JSON report. CPU durations are wall-clock times; GPU timings are optional asynchronous WebGL queries. Memory slopes are descriptive, not a leak verdict.</p><pre>${escapeHtml(JSON.stringify(summary, null, 2))}</pre></html>`,
  )
  await testInfo.attach(`${filename}.json`, { path: jsonPath, contentType: 'application/json' })
  await testInfo.attach(`${filename}.html`, { path: htmlPath, contentType: 'text/html' })
  console.log(`Phase 2 reports:\n${jsonPath}\n${htmlPath}`)
}

async function memorySnapshot(page: Page, cdp: CDPSession | undefined) {
  // Allow React effects and queued presentation work to settle after navigation.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  let jsHeapBytes: number | null = null
  let backingStorageBytes: number | null = null
  let garbageCollected = false
  let dom: { documents: number; nodes: number; jsEventListeners: number } | null = null
  let cdpError: string | null = null
  if (cdp) {
    try {
      await cdp.send('HeapProfiler.collectGarbage')
      garbageCollected = true
      const heap = (await cdp.send('Runtime.getHeapUsage')) as {
        usedSize: number
        backingStorageSize?: number
      }
      jsHeapBytes = heap.usedSize
      backingStorageBytes = heap.backingStorageSize ?? null
    } catch (error) {
      cdpError = String(error)
    }
    try {
      dom = await cdp.send('Memory.getDOMCounters')
    } catch {
      /* Optional, browser-dependent. */
    }
  }
  const wasmLinearBytes = await page.evaluate(
    () => window.__AIRDOJO_BENCHMARK__?.readWasmBytes?.() ?? null,
  )
  return { jsHeapBytes, backingStorageBytes, garbageCollected, wasmLinearBytes, dom, cdpError }
}

async function dwell(page: Page, duration: number) {
  // Deliberate fixed workload interval, not a readiness timeout.
  const frames = await page.evaluate(async (ms) => {
    const probe = window.__AIRDOJO_BENCHMARK__!
    let count = 0
    probe.onFrame = () => {
      count++
    }
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, ms))
      if (document.hidden || !document.hasFocus())
        throw new Error('Keep benchmark browser in the foreground')
      return count
    } finally {
      delete probe.onFrame
    }
  }, duration)
  expect(frames).toBeGreaterThan(0)
  await ready(page)
  return frames
}

test('phase 2 memory stress: warmed scene lifecycle', async ({ page, context }, testInfo) => {
  if (!Number.isInteger(lifecycleCycles) || lifecycleCycles < 2 || lifecycleCycles > 200)
    throw new Error('AIRDOJO_MEMORY_CYCLES must be an integer from 2 to 200')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.__AIRDOJO_BENCHMARK__ = {}
  })
  let cdp: CDPSession | undefined
  let metadata: Awaited<ReturnType<typeof environment>> | undefined
  let version: string | undefined
  let initial: Awaited<ReturnType<typeof memorySnapshot>> | undefined
  let baseline: Awaited<ReturnType<typeof memorySnapshot>> | undefined
  let failure: string | null = null
  const warmup: { mode: string; loadingMs: number; frames: number }[] = []
  const cycles: {
    cycle: number
    mode: string
    loadingMs: number
    frames: number
    memory: Awaited<ReturnType<typeof memorySnapshot>>
  }[] = []
  try {
    try {
      cdp = await context.newCDPSession(page)
    } catch {
      /* Report missing CDP, not zero memory. */
    }
    version = await startup(page)
    metadata = await environment(page, testInfo)
    await configure(page, false, false, '100%')
    initial = await memorySnapshot(page, cdp)
    for (let i = 0; i < 4; i++) {
      const mode = i % 2 ? 'Rings Maps' : 'Free Play'
      const loadingMs = await openTraining(page, mode)
      const frames = await dwell(page, dwellMs)
      await exitGameplay(page)
      warmup.push({ mode, loadingMs, frames })
    }
    baseline = await memorySnapshot(page, cdp)
    for (let cycle = 1; cycle <= lifecycleCycles; cycle++) {
      await test.step(`Memory cycle ${cycle}/${lifecycleCycles}`, async () => {
        const mode = cycle % 2 ? 'Free Play' : 'Rings Maps'
        const loadingMs = await openTraining(page, mode)
        const frames = await dwell(page, dwellMs)
        await exitGameplay(page)
        const memory = await memorySnapshot(page, cdp)
        cycles.push({ cycle, mode, loadingMs, frames, memory })
        if (cycle % 5 === 0 || cycle === lifecycleCycles)
          console.log(
            `Memory ${cycle}/${lifecycleCycles}: ${memory.jsHeapBytes === null ? 'unavailable' : (memory.jsHeapBytes / 1e6).toFixed(2) + ' MB'}`,
          )
      })
    }
    expect(errors).toEqual([])
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    const points = [
      ...(baseline ? [{ cycle: 0, ...baseline }] : []),
      ...cycles.map(({ cycle, memory }) => ({ cycle, ...memory })),
    ]
    const summary = {
      schemaVersion: 2,
      environment: metadata,
      assetVersion: version,
      lifecycleCycles,
      dwellMs,
      completedCycles: cycles.length,
      initial,
      baseline,
      warmup,
      heap: summarizeMemory(points),
      wasmLinearBytesObserved: [...new Set(points.map((p) => p.wasmLinearBytes))],
      errors,
      failure,
    }
    await report(
      testInfo,
      'benchmark-phase2-memory',
      { ...summary, cycles },
      { ...summary, cycles: cycles.map(({ cycle, mode, memory }) => ({ cycle, mode, ...memory })) },
    )
    await cdp?.detach().catch(() => undefined)
  }
})

// Browser-side input program uses monotonic elapsed time, not Node timers or frame counts.
async function installVirtualPad(page: Page) {
  await page.addInitScript(() => {
    window.__AIRDOJO_BENCHMARK__ = {}
    let segments: DrivingSegment[] = []
    let started: number | null = null
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    const pad = {
      connected: true,
      id: 'Xbox virtual benchmark controller',
      index: 0,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        const now = performance.now()
        const segment =
          started === null ? undefined : segments.find((s) => now - started! < s.untilMs)
        pad.timestamp = now
        pad.axes = segment?.axes ?? [0, 0, 0, 0]
        for (let i = 0; i < buttons.length; i++) {
          const button = buttons[i]!
          button.pressed = segment?.buttons.includes(i) ?? false
          button.touched = button.pressed
          button.value = Number(button.pressed)
        }
        return [pad]
      },
    })
    window.addEventListener('airdojo-benchmark-drive', (event) => {
      segments = (event as CustomEvent<DrivingSegment[]>).detail
      started = segments.length ? performance.now() : null
    })
  })
}

// Prove the production runtime is publishing all lightweight channels before driving.
// This also catches a stale preview build without misdiagnosing it as a dead gamepad.
async function verifyDriveTelemetry(page: Page) {
  const result = await page.evaluate(async () => {
    const probe = window.__AIRDOJO_BENCHMARK__
    if (!probe) throw new Error('Benchmark probe missing in the page')
    const counts = {
      frames: 0,
      physicsFrames: 0,
      physicsTicks: 0,
      carTicks: 0,
      ballTicks: 0,
      untimedPhysicsFrames: 0,
    }
    probe.onFrame = () => {
      counts.frames++
    }
    probe.onPhysics = ({ ticks, cpuMs }) => {
      counts.physicsFrames++
      counts.physicsTicks += ticks
      if (cpuMs === null) counts.untimedPhysicsFrames++
    }
    probe.onCarTick = () => {
      counts.carTicks++
    }
    probe.onBallTick = () => {
      counts.ballTicks++
    }
    const deadline = performance.now() + 5000
    try {
      while (performance.now() < deadline) {
        if (document.hidden || !document.hasFocus())
          throw new Error('Benchmark lost foreground focus')
        if (
          counts.frames > 0 &&
          counts.physicsTicks > 0 &&
          counts.carTicks > 0 &&
          counts.ballTicks > 0
        )
          break
        await new Promise<void>((resolve) => setTimeout(resolve, 50))
      }
      return counts
    } finally {
      delete probe.onFrame
      delete probe.onPhysics
      delete probe.onCarTick
      delete probe.onBallTick
    }
  })
  expect(
    result.frames > 0 && result.physicsTicks > 0 && result.carTicks > 0 && result.ballTicks > 0,
    `Physics telemetry unavailable before driving: ${JSON.stringify(result)}. ` +
      'Rebuild production assets (npm run build) and verify the runtime probe hooks; no input sequence has run.',
  ).toBe(true)
  expect(
    result.untimedPhysicsFrames,
    'Runtime still publishes CPU timing with profiling disabled. Rebuild dist with npm run build.',
  ).toBe(result.physicsFrames)
  return result
}

async function captureDrive(page: Page, profiling: boolean) {
  return page.evaluate(
    async ({ script, duration, profile }) => {
      const probe = window.__AIRDOJO_BENCHMARK__!
      const frames: BenchmarkFrame[] = []
      const physics: Parameters<NonNullable<BenchmarkProbe['onPhysics']>>[0][] = []
      const nativeStepMs: number[] = []
      const renderCpuMs: number[] = []
      const gpuMs: number[] = []
      const gpuStatus: Record<string, number> = {}
      let nativeTicks = 0
      let carTicks = 0,
        throttleTicks = 0,
        boostTicks = 0,
        jumpTicks = 0,
        steerTicks = 0,
        airborneTicks = 0
      let maxCarSpeed = 0,
        maxBallSpeed = 0,
        ballTicks = 0,
        ballImpacts = 0,
        carBallImpacts = 0
      let carDistance = 0,
        ballDistance = 0
      let previousCar: readonly number[] | undefined, previousBall: readonly number[] | undefined
      let hidden = false,
        blurred = false
      const visibility = () => {
        hidden ||= document.hidden
      }
      const blur = () => {
        blurred = true
      }
      document.addEventListener('visibilitychange', visibility)
      window.addEventListener('blur', blur)
      probe.onFrame = (sample) => frames.push(sample)
      probe.onPhysics = (sample) => physics.push(sample)
      probe.onCarTick = (sample) => {
        carTicks++
        throttleTicks += Number(Math.abs(sample.throttle) > 0.1)
        boostTicks += Number(sample.boost)
        jumpTicks += Number(sample.jump)
        steerTicks += Number(Math.abs(sample.steer) > 0.1)
        airborneTicks += Number(!sample.onGround)
        maxCarSpeed = Math.max(maxCarSpeed, Math.hypot(...sample.velocity))
        if (previousCar)
          carDistance += Math.hypot(...sample.position.map((p, i) => p - previousCar![i]!))
        previousCar = [...sample.position]
      }
      probe.onBallTick = (sample) => {
        ballTicks++
        ballImpacts += sample.impacts
        carBallImpacts += sample.carImpacts
        maxBallSpeed = Math.max(maxBallSpeed, Math.hypot(...sample.velocity))
        if (previousBall)
          ballDistance += Math.hypot(...sample.position.map((p, i) => p - previousBall![i]!))
        previousBall = [...sample.position]
      }
      if (profile) {
        probe.profilePhysicsCpu = true
        probe.onNativeStep = (ms, ticks) => {
          nativeStepMs.push(ms)
          nativeTicks += ticks
        }
        probe.onRenderCpu = (ms) => renderCpuMs.push(ms)
        probe.onGpu = (ms) => gpuMs.push(ms)
        probe.onGpuStatus = (status) => {
          gpuStatus[status] = (gpuStatus[status] ?? 0) + 1
        }
      }
      const started = performance.now()
      try {
        window.dispatchEvent(new CustomEvent('airdojo-benchmark-drive', { detail: script }))
        await new Promise<void>((resolve) => setTimeout(resolve, duration))
        if (hidden || blurred || document.hidden || !document.hasFocus())
          throw new Error('Benchmark lost foreground focus')
        return {
          elapsedMs: performance.now() - started,
          frames,
          physics,
          nativeStepMs,
          nativeTicks,
          renderCpuMs,
          gpuMs,
          gpuStatus,
          motion: {
            carTicks,
            throttleTicks,
            boostTicks,
            jumpTicks,
            steerTicks,
            airborneTicks,
            maxCarSpeed,
            carDistance,
            ballTicks,
            maxBallSpeed,
            ballDistance,
            ballImpacts,
            carBallImpacts,
          },
        }
      } finally {
        window.dispatchEvent(new CustomEvent('airdojo-benchmark-drive', { detail: [] }))
        document.removeEventListener('visibilitychange', visibility)
        window.removeEventListener('blur', blur)
        delete probe.onFrame
        delete probe.onPhysics
        delete probe.onCarTick
        delete probe.onBallTick
        delete probe.profilePhysicsCpu
        delete probe.onNativeStep
        delete probe.onRenderCpu
        delete probe.onGpu
        delete probe.onGpuStatus
      }
    },
    { script: DRIVING_SCRIPT, duration: dynamicMs, profile: profiling },
  )
}

function driveSummary(data: Awaited<ReturnType<typeof captureDrive>>) {
  const ticks = data.physics.reduce((sum, sample) => sum + sample.ticks, 0)
  return {
    elapsedMs: data.elapsedMs,
    frames: summarizeFrames(data.frames),
    physics: {
      ticks,
      ticksPerSecond: (ticks * 1000) / data.elapsedMs,
      worldCpu: summarizeDurations(
        data.physics.flatMap((sample) => (sample.cpuMs == null ? [] : [sample.cpuMs])),
      ),
      nativeStep: summarizeDurations(data.nativeStepMs),
      nativeTicks: data.nativeTicks,
    },
    rendering: {
      cpu: summarizeDurations(data.renderCpuMs),
      gpu: summarizeDurations(data.gpuMs),
      gpuStatus: data.gpuStatus,
      gpuScope:
        'Scheduled reflection/offscreen and final render passes; excludes CPU and browser composition',
      gpuSampleCoverage: data.gpuMs.length / data.frames.length,
      gpuDisjointObserved: Boolean(data.gpuStatus.disjoint),
    },
    motion: data.motion,
  }
}

test('phase 2 dynamic gameplay and opt-in CPU GPU profile', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let metadata: Awaited<ReturnType<typeof environment>> | undefined
  let version: string | undefined
  let failure: string | null = null
  const telemetryChecks: {
    name: string
    counts: Awaited<ReturnType<typeof verifyDriveTelemetry>>
  }[] = []
  const scenarios: {
    name: string
    profiling: boolean
    loadingMs: number
    graphics: Awaited<ReturnType<typeof rendererInfo>>
    metrics: ReturnType<typeof driveSummary>
    samples: Awaited<ReturnType<typeof captureDrive>>
  }[] = []
  try {
    await installVirtualPad(page)
    version = await startup(page)
    metadata = await environment(page, testInfo)
    for (const profile of [
      { name: 'Enhanced / 100%', ultra: false, adaptive: false, scale: '100%', profiling: false },
      { name: 'Ultra-light / 100%', ultra: true, adaptive: false, scale: '100%', profiling: false },
      {
        name: 'Adaptive / 200% ceiling',
        ultra: false,
        adaptive: true,
        scale: '200%',
        profiling: false,
      },
      {
        name: 'Enhanced / 100% / instrumented',
        ultra: false,
        adaptive: false,
        scale: '100%',
        profiling: true,
      },
      {
        name: 'Ultra-light / 100% / instrumented',
        ultra: true,
        adaptive: false,
        scale: '100%',
        profiling: true,
      },
    ]) {
      await test.step(profile.name, async () => {
        await configure(page, profile.ultra, profile.adaptive, profile.scale)
        const loadingMs = await openTraining(page, 'Free Play')
        const graphics = await rendererInfo(page)
        const ballCamera = page.getByRole('button', { name: /^Ball Cam:/ })
        if ((await ballCamera.getAttribute('aria-pressed')) === 'true') await ballCamera.click()
        await expect(ballCamera).toHaveAttribute('aria-pressed', 'false')
        await dwell(page, warmupMs)
        telemetryChecks.push({ name: profile.name, counts: await verifyDriveTelemetry(page) })
        const samples = await captureDrive(page, profile.profiling)
        const metrics = driveSummary(samples)
        scenarios.push({
          name: profile.name,
          profiling: profile.profiling,
          loadingMs,
          graphics,
          metrics,
          samples,
        })
        // Validate that inputs reached actual native physics; no FPS thresholds or scripted-shot assertions.
        expect(metrics.physics.ticks).toBeGreaterThan(0)
        expect(metrics.motion.carTicks).toBeGreaterThan(0)
        expect(metrics.motion.ballTicks).toBeGreaterThan(0)
        expect(metrics.motion.throttleTicks).toBeGreaterThan(0)
        expect(metrics.motion.boostTicks).toBeGreaterThan(0)
        expect(metrics.motion.jumpTicks).toBeGreaterThan(0)
        expect(metrics.motion.steerTicks).toBeGreaterThan(0)
        expect(metrics.motion.carDistance).toBeGreaterThan(0)
        expect(metrics.motion.maxBallSpeed).toBeGreaterThan(0)
        await expect(ballCamera).toHaveAttribute('aria-pressed', 'true')
        if (profile.profiling) {
          expect(metrics.physics.worldCpu?.count ?? 0).toBeGreaterThan(0)
          expect(metrics.physics.nativeStep?.count ?? 0).toBeGreaterThan(0)
          expect(metrics.rendering.cpu?.count ?? 0).toBeGreaterThan(0)
        } else {
          expect(metrics.physics.worldCpu).toBeNull()
          expect(metrics.physics.nativeStep).toBeNull()
          expect(metrics.rendering.cpu).toBeNull()
        }
        await ready(page)
        await exitGameplay(page)
      })
    }
    expect(errors).toEqual([])
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
    throw error
  } finally {
    const header = {
      schemaVersion: 2,
      environment: metadata,
      assetVersion: version,
      warmupMs,
      dynamicMs,
      script: DRIVING_SCRIPT,
      telemetryChecks,
      errors,
      failure,
    }
    await report(
      testInfo,
      'benchmark-phase2-dynamic',
      { ...header, scenarios },
      {
        ...header,
        scenarios: scenarios.map(({ name, profiling, loadingMs, graphics, metrics }) => ({
          name,
          profiling,
          loadingMs,
          graphics,
          metrics,
        })),
      },
    )
  }
})

import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { home, openTraining, exitGameplay, rendererInfo } from './phase2Helpers'
import type { BenchmarkFrame, BenchmarkProbe } from '../src/diagnostics/benchmarkProbe'

type Kind = 'ball' | 'vehicle' | 'coupled'
interface Metrics {
  frames: number[]
  calls: number[]
  gpu: number[]
  render: number[]
  cpu: Record<Kind, number[]>
  pending: Partial<Record<Kind, number>>
  predictions: Partial<Record<Kind, number>>[]
  driveTicks: number
}
interface ProbeState {
  live: Record<Kind, number>
  updates: Record<Kind, number>
  gpuStatus: string
  last?: BenchmarkFrame
  active: Metrics | null
}
declare global {
  interface Window {
    assistTest: ProbeState
  }
}

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return {
    count: values.length,
    mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null,
    p99: sorted[Math.ceil(sorted.length * 0.99) - 1] ?? null,
    max: sorted.at(-1) ?? null,
  }
}

test('training assists CPU GPU and repeated toggles', async ({ page, context }, info) => {
  const cycles = Number(process.env.AIRDOJO_ASSIST_CYCLES ?? 10)
  const durationMs = Number(process.env.AIRDOJO_ASSIST_MS ?? 6000)
  const scale = Number(process.env.AIRDOJO_ASSIST_SCALE ?? 100)
  if (
    !Number.isInteger(cycles) ||
    cycles < 1 ||
    !Number.isFinite(durationMs) ||
    durationMs < 1000 ||
    ![50, 75, 100].includes(scale)
  )
    throw new Error('Invalid assist benchmark parameters')
  await page.addInitScript((renderScale) => {
    localStorage.setItem(
      'AirDojo-settings',
      JSON.stringify({
        version: 1,
        state: {
          practiceSettings: { goalReplaySeconds: 0 },
          trainingAssists: {
            enabled: false,
            ball: true,
            vehicle: 'comparison',
            interception: true,
            shot: true,
          },
          videoSettings: { renderScale, adaptiveResolution: false, fpsLimit: 0, showFps: false },
        },
      }),
    )
    const state: ProbeState = {
      live: { ball: 0, vehicle: 0, coupled: 0 },
      updates: { ball: 0, vehicle: 0, coupled: 0 },
      gpuStatus: 'unknown',
      active: null,
    }
    window.assistTest = state
    const probe: BenchmarkProbe = {
      onFrame(frame) {
        state.last = frame
        // The render callback runs after the prediction callbacks in this frame.
        const sample = state.active
        if (!sample) return
        sample.frames.push(frame.timestamp)
        sample.calls.push(frame.drawCalls)
        sample.predictions.push(sample.pending)
        sample.pending = {}
      },
      onCarTick(sample) {
        if (state.active && sample.throttle > 0) state.active.driveTicks++
      },
      onRenderCpu(ms) {
        state.active?.render.push(ms)
      },
      onGpuStatus(status) {
        state.gpuStatus = status
      },
      onPredictionCpu(kind, ms) {
        state.updates[kind]++
        const sample = state.active
        if (!sample) return
        sample.cpu[kind].push(ms)
        sample.pending[kind] = (sample.pending[kind] ?? 0) + ms
      },
      onPredictionWorld(kind, change) {
        state.live[kind] += change
      },
    }
    window.__AIRDOJO_BENCHMARK__ = probe
  }, scale)
  await page.goto('/')
  await expect(home(page)).toBeVisible({ timeout: 180000 })
  await openTraining(page, 'Free Play')
  const renderer = await rendererInfo(page)
  const cdp = await context.newCDPSession(page)
  const settle = async (frames: number) =>
    page.evaluate(async (n) => {
      for (let i = 0; i < n; i++)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }, frames)
  const toggle = async (on: boolean) => {
    const before = await page.evaluate(() => window.assistTest.updates)
    await page.keyboard.press('p')
    await page.waitForFunction(
      ({ on, before }) => {
        const { live, updates } = window.assistTest
        return (Object.keys(live) as Kind[]).every((k) =>
          on ? live[k] === 1 && updates[k] > before[k] : live[k] === 0,
        )
      },
      { on, before },
      { timeout: 30000 },
    )
    await settle(4)
  }
  const memory = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const dom = await cdp.send('Memory.getDOMCounters')
    const data = await page.evaluate(() => {
      const { last, live } = window.assistTest
      return {
        wasmCapacity: window.__AIRDOJO_BENCHMARK__?.readWasmBytes?.() ?? null,
        geometries: last?.geometries,
        textures: last?.textures,
        live,
      }
    })
    return { ...data, jsHeapBytes: heap.usedSize, dom }
  }
  async function drive(enabled: boolean) {
    await page.keyboard.press('Backspace')
    await settle(5)
    await page.keyboard.down('w')
    try {
      const sample = await page.evaluate(async (ms) => {
        const state = window.assistTest
        if (document.hidden) throw new Error('Keep the benchmark in the foreground')
        const metrics: Metrics = {
          frames: [],
          calls: [],
          gpu: [],
          render: [],
          cpu: { ball: [], vehicle: [], coupled: [] },
          pending: {},
          predictions: [],
          driveTicks: 0,
        }
        const probe = window.__AIRDOJO_BENCHMARK__!
        state.active = metrics
        probe.onGpu = (value) => metrics.gpu.push(value)
        await new Promise((resolve) => setTimeout(resolve, ms))
        state.active = null
        delete probe.onGpu
        if (document.hidden) throw new Error('Benchmark lost visibility')
        return metrics
      }, durationMs)
      expect(sample.driveTicks).toBeGreaterThan(0)
      expect(sample.frames.length).toBeGreaterThan(2)
      const elapsed = sample.frames.at(-1)! - sample.frames[0]!
      const costs = Object.values(sample.cpu).flat()
      expect(costs.length > 0).toBe(enabled)
      if (enabled)
        for (const times of Object.values(sample.cpu)) expect(times.length).toBeGreaterThan(0)
      const combined = sample.predictions.map((frame) =>
        Object.values(frame).reduce((total, ms) => total + ms, 0),
      )
      expect(combined.length).toBe(sample.frames.length)
      expect(combined.reduce((a, b) => a + b, 0)).toBeCloseTo(
        costs.reduce((a, b) => a + b, 0),
        5,
      )
      const heavy = (frame: Partial<Record<Kind, number>>) =>
        frame.vehicle !== undefined && frame.coupled !== undefined
      const peak = combined.indexOf(Math.max(...combined))
      const groups = { none: [] as number[], single: [] as number[], multiple: [] as number[] }
      for (let i = 1; i < sample.frames.length; i++) {
        const count = Object.keys(sample.predictions[i]!).length
        const group = count === 0 ? 'none' : count === 1 ? 'single' : 'multiple'
        groups[group].push(sample.frames[i]! - sample.frames[i - 1]!)
      }
      return {
        enabled,
        frames: sample.frames.length,
        fps: (1000 * (sample.frames.length - 1)) / elapsed,
        frameMs: stats(sample.frames.slice(1).map((t, i) => t - sample.frames[i]!)),
        driveTicks: sample.driveTicks,
        drawCalls: stats(sample.calls),
        renderCpuMs: stats(sample.render),
        gpuMs: stats(sample.gpu),
        gpuStatus: await page.evaluate(() => window.assistTest.gpuStatus),
        predictionMsPerFrame: costs.reduce((a, b) => a + b, 0) / sample.frames.length,
        predictionFrameStats: {
          combinedCpuMs: stats(combined),
          framesWithPredictions: sample.predictions.filter((f) => Object.keys(f).length > 0).length,
          framesWithMultiple: sample.predictions.filter((f) => Object.keys(f).length > 1).length,
          vehicleAndCoupledFrames: sample.predictions.filter(heavy).length,
          peak: enabled
            ? { frame: peak, cpuMs: combined[peak], byKind: sample.predictions[peak] }
            : null,
          frameIntervalMs: {
            none: stats(groups.none),
            single: stats(groups.single),
            multiple: stats(groups.multiple),
          },
        },
        predictionMsPerRefresh: {
          ball: stats(sample.cpu.ball),
          vehicle: stats(sample.cpu.vehicle),
          coupled: stats(sample.cpu.coupled),
        },
      }
    } finally {
      await page.keyboard.up('w')
    }
  }
  await settle(10)
  await toggle(true)
  await toggle(false)
  const off = await drive(false)
  await toggle(true)
  const on = await drive(true)
  await toggle(false)
  await page.keyboard.press('Backspace')
  await settle(10)
  const samples = [await memory()]
  for (let i = 0; i < cycles; i++) {
    await toggle(true)
    await toggle(false)
    samples.push(await memory())
  }
  await toggle(true)
  await exitGameplay(page)
  await expect
    .poll(() => page.evaluate(() => window.assistTest.live))
    .toEqual({ ball: 0, vehicle: 0, coupled: 0 })
  const report = {
    renderer,
    browser: context.browser()?.version(),
    viewport: page.viewportSize(),
    scale,
    durationMs,
    cycles,
    off,
    on,
    samples,
    afterExit: await page.evaluate(() => ({
      worlds: window.assistTest.live,
      canvases: document.querySelectorAll('canvas').length,
    })),
  }
  const path = info.outputPath('training-assists.json')
  await writeFile(path, JSON.stringify(report, null, 2))
  await info.attach('training-assists.json', { path, contentType: 'application/json' })
  console.log(path, JSON.stringify(report))
})

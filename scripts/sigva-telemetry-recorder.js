;(() => {
  // ==========================================
  // CLEANUP PREVIOUS INSTANCE
  // ==========================================

  window.sigvaRecorder?.destroy?.()
  window.sigvaCamera?.stop?.()
  window.stopProgramProbe?.()

  // ==========================================
  // CONFIGURATION
  // ==========================================

  const CONFIG = {
    sampleRate: 60,
    autosaveMs: 2000,
    filePrefix: 'sigva-telemetry',
    recordGamepad: true,
    recordKeyboard: true,
  }

  const gl = Module.canvas.getContext('webgl2')

  if (!gl) {
    console.error('WebGL2 context not found')
    return
  }

  // ==========================================
  // SHADER DISCOVERY
  // ==========================================

  const proto = WebGL2RenderingContext.prototype
  const originalUseProgram = proto.useProgram

  const programs = new Map()

  window.sigvaPrograms = programs

  const shaders = {
    arena: null,
    car: null,
    ball: null,
  }

  let uniforms = null

  function identifyShaders() {
    const entries = [...programs.entries()]

    const find = (predicate) => entries.find(([, names]) => predicate(names))?.[0]

    shaders.arena = find(
      (names) =>
        names.includes('cameraPosition') &&
        names.includes('fieldTurfA') &&
        names.includes('matModel') &&
        !names.includes('ballBakedTurn'),
    )

    shaders.car = find(
      (names) => names.includes('wheelPivot[0]') && names.includes('cameraPosition'),
    )

    shaders.ball = find(
      (names) => names.includes('ballBakedTurn') && names.includes('cameraPosition'),
    )

    if (shaders.arena && shaders.car && shaders.ball) {
      if (!uniforms) {
        bindUniforms()
        console.log('[SIGVA] All required shaders found')
        updateUI()
      }
    }
  }

  function hookedUseProgram(program) {
    const result = originalUseProgram.call(this, program)

    if (this !== gl || !program || programs.has(program)) {
      return result
    }

    const names = []

    const count = this.getProgramParameter(program, this.ACTIVE_UNIFORMS)

    for (let i = 0; i < count; i++) {
      const info = this.getActiveUniform(program, i)

      if (info) names.push(info.name)
    }

    programs.set(program, names)

    console.log(`[SIGVA] Shader ${programs.size - 1}`, names)

    identifyShaders()

    return result
  }

  proto.useProgram = hookedUseProgram

  // ==========================================
  // UNIFORM BINDINGS
  // ==========================================

  function bind(program, name) {
    return {
      program,
      name,
      location: gl.getUniformLocation(program, name),
    }
  }

  function read(binding) {
    if (!binding?.location) return null

    const value = gl.getUniform(binding.program, binding.location)

    return ArrayBuffer.isView(value) ? Array.from(value) : value
  }

  function bindUniforms() {
    uniforms = {
      camera: bind(shaders.arena, 'cameraPosition'),

      arenaMvp: bind(shaders.arena, 'mvp'),
      arenaModel: bind(shaders.arena, 'matModel'),

      carMvp: bind(shaders.car, 'mvp'),
      carModel: bind(shaders.car, 'matModel'),

      ballMvp: bind(shaders.ball, 'mvp'),
      ballModel: bind(shaders.ball, 'matModel'),

      occCamera: bind(shaders.arena, 'occCamera'),
      occOwner: bind(shaders.arena, 'occOwner'),
      occGoal: bind(shaders.arena, 'occGoal'),

      viewFadeStrength: bind(shaders.arena, 'viewFadeStrength'),
    }
  }

  // ==========================================
  // RECORDER STATE
  // ==========================================

  let running = false
  let starting = false
  let stopping = false
  let destroyed = false

  let samples = []
  let markers = []

  let fileHandle = null
  let fileName = null

  let startedAt = null
  let startTime = 0
  let endTime = 0
  let lastCapture = 0
  let lastSavedCount = 0

  let saveTimer = null
  let frameId = null
  let savePromise = null
  let lastError = null

  const pressedKeys = new Set()

  // ==========================================
  // INPUT RECORDING
  // ==========================================

  function readGamepads() {
    if (!CONFIG.recordGamepad) return null

    return Array.from(navigator.getGamepads?.() ?? [])
      .filter(Boolean)
      .map((gamepad) => ({
        index: gamepad.index,
        id: gamepad.id,
        axes: Array.from(gamepad.axes),
        buttons: Array.from(gamepad.buttons, (button) => ({
          pressed: button.pressed,
          value: button.value,
        })),
      }))
  }

  function readKeyboard() {
    if (!CONFIG.recordKeyboard) return null

    return [...pressedKeys].sort()
  }

  // ==========================================
  // TELEMETRY CAPTURE
  // ==========================================

  function capture(now) {
    if (!running) return

    const interval = 1000 / CONFIG.sampleRate

    if (now - lastCapture >= interval - 0.5) {
      lastCapture = now

      try {
        samples.push({
          t: now - startTime,

          camera: read(uniforms.camera),

          arenaMvp: read(uniforms.arenaMvp),
          arenaModel: read(uniforms.arenaModel),

          carMvp: read(uniforms.carMvp),
          carModel: read(uniforms.carModel),

          ballMvp: read(uniforms.ballMvp),
          ballModel: read(uniforms.ballModel),

          occCamera: read(uniforms.occCamera),
          occOwner: read(uniforms.occOwner),
          occGoal: read(uniforms.occGoal),

          viewFadeStrength: read(uniforms.viewFadeStrength),

          gamepads: readGamepads(),
          keyboard: readKeyboard(),
        })
      } catch (error) {
        lastError = String(error)
        console.error('[SIGVA] Capture failed', error)
      }
    }

    frameId = requestAnimationFrame(capture)
  }

  // ==========================================
  // JSON PAYLOAD
  // ==========================================

  function buildPayload() {
    const durationMs = Math.max(0, (running ? performance.now() : endTime) - startTime)

    return {
      version: 2,

      metadata: {
        application: 'SIGVA',
        recorder: 'Camera telemetry recorder',
        startedAt,
        fileName,

        targetSampleRate: CONFIG.sampleRate,

        actualSampleRate: durationMs > 0 ? samples.length / (durationMs / 1000) : 0,

        canvas: {
          width: Module.canvas.width,
          height: Module.canvas.height,
          clientWidth: Module.canvas.clientWidth,
          clientHeight: Module.canvas.clientHeight,
        },

        coordinateSystem: 'Y-up',
        matrixLayout: 'column-major',

        shaders: {
          arena: programs.get(shaders.arena),
          car: programs.get(shaders.car),
          ball: programs.get(shaders.ball),
        },
      },

      sampleCount: samples.length,
      durationMs,

      markers,
      samples,
    }
  }

  // ==========================================
  // AUTOMATIC FILE SAVING
  // ==========================================

  async function save(force = false) {
    if (!fileHandle) return

    if (savePromise) {
      if (!force) return

      await savePromise
    }

    if (!force && samples.length === lastSavedCount) {
      return
    }

    const count = samples.length
    const json = JSON.stringify(buildPayload())

    savePromise = (async () => {
      let writable

      try {
        writable = await fileHandle.createWritable()

        await writable.write(json)
        await writable.close()

        lastSavedCount = count
        lastError = null

        console.log(`[SIGVA] Saved ${count} samples`)
      } catch (error) {
        lastError = String(error)

        console.error('[SIGVA] Save failed', error)

        if (writable) {
          try {
            await writable.abort()
          } catch {}
        }
      } finally {
        savePromise = null
        updateUI()
      }
    })()

    await savePromise
  }

  function timestamp() {
    const d = new Date()

    const pad = (n) => String(n).padStart(2, '0')

    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      '_' +
      pad(d.getHours()) +
      pad(d.getMinutes()) +
      pad(d.getSeconds())
    )
  }

  // ==========================================
  // START / STOP
  // ==========================================

  async function start(name) {
    if (running || starting || stopping || destroyed) {
      return
    }

    if (!uniforms) {
      console.warn('[SIGVA] Waiting for shaders')
      return
    }

    if (!window.showSaveFilePicker) {
      console.error('[SIGVA] File System Access API unavailable')
      return
    }

    starting = true
    updateUI()

    try {
      const baseName = name || `${CONFIG.filePrefix}_${timestamp()}`

      fileHandle = await window.showSaveFilePicker({
        suggestedName: `${baseName.replace(/\.json$/i, '')}.json`,

        types: [
          {
            description: 'SIGVA Telemetry JSON',
            accept: {
              'application/json': ['.json'],
            },
          },
        ],
      })

      if (destroyed) return

      fileName = fileHandle.name

      samples = []
      markers = []

      pressedKeys.clear()

      lastError = null
      lastSavedCount = 0

      startedAt = new Date().toISOString()

      startTime = performance.now()
      endTime = startTime
      lastCapture = 0

      running = true

      mark('RECORDING_START')

      frameId = requestAnimationFrame(capture)

      saveTimer = setInterval(() => save(), CONFIG.autosaveMs)

      await save(true)

      console.log('[SIGVA] Recording started')
    } catch (error) {
      if (error.name !== 'AbortError') {
        lastError = String(error)
        console.error('[SIGVA] Start failed', error)
      }
    } finally {
      starting = false
      updateUI()
    }
  }

  async function stop() {
    if (!running || stopping) return

    mark('RECORDING_STOP')

    stopping = true
    running = false

    endTime = performance.now()

    cancelAnimationFrame(frameId)
    clearInterval(saveTimer)

    updateUI()

    await save(true)

    stopping = false

    console.log('[SIGVA] Recording stopped')
    console.log('[SIGVA] Samples:', samples.length)
    console.log('[SIGVA] File:', fileName)

    updateUI()
  }

  // ==========================================
  // MARKERS
  // ==========================================

  function mark(label) {
    if (!running) return

    markers.push({
      t: performance.now() - startTime,
      label,
    })

    console.log(`[SIGVA] Marker: ${label}`)
  }

  const markerKeys = {
    F2: 'BALL_CAM_ON',
    F3: 'BALL_CAM_OFF',
    F4: 'BOOST_TEST',
    F6: 'WALL_TEST',
    F7: 'AERIAL_TEST',
    F8: 'UNDER_BALL_TEST',
    F9: 'SWIVEL_TEST',
    F10: 'CEILING_TEST',
  }

  function onKeyDown(event) {
    if (running) {
      pressedKeys.add(event.code)
    }

    if (event.repeat) return

    if (event.code === 'F2' && !running) return

    if (markerKeys[event.code] && running) {
      event.preventDefault()
      event.stopImmediatePropagation()

      mark(markerKeys[event.code])
    }

    if (event.code === 'F8' && event.shiftKey) {
      event.preventDefault()

      if (running) stop()
    }
  }

  function onKeyUp(event) {
    pressedKeys.delete(event.code)
  }

  function onBlur() {
    pressedKeys.clear()

    if (running) mark('WINDOW_BLUR')
  }

  function onFocus() {
    if (running) mark('WINDOW_FOCUS')
  }

  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('blur', onBlur)
  window.addEventListener('focus', onFocus)

  // ==========================================
  // RECOVERY DOWNLOAD
  // ==========================================

  function download() {
    const blob = new Blob([JSON.stringify(buildPayload())], { type: 'application/json' })

    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')

    a.href = url

    a.download = fileName || `${CONFIG.filePrefix}_${timestamp()}.json`

    a.click()

    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  // ==========================================
  // FLOATING RECORDER UI
  // ==========================================

  const panel = document.createElement('div')

  panel.id = 'sigva-recorder-panel'

  panel.style.cssText = `
    position: fixed;
    top: 16px;
    right: 16px;
    width: 260px;
    padding: 14px;
    border-radius: 12px;
    background: rgba(15, 23, 42, .94);
    border: 1px solid rgba(255,255,255,.15);
    color: #fff;
    font: 12px monospace;
    z-index: 2147483647;
    box-shadow: 0 8px 24px rgba(0,0,0,.35);
    pointer-events: auto;
  `

  panel.innerHTML = `
    <div style="
      display:flex;
      align-items:center;
      justify-content:space-between;
      margin-bottom:12px;
    ">
      <strong>SIGVA RECORDER</strong>
      <span id="sr-indicator">⚪</span>
    </div>

    <div id="sr-status">Waiting for shaders...</div>
    <div id="sr-shaders"></div>
    <div id="sr-duration"></div>
    <div id="sr-samples"></div>
    <div id="sr-saved"></div>
    <div id="sr-markers"></div>
    <div id="sr-file" style="
      overflow-wrap:anywhere;
      opacity:.65;
      margin-top:6px;
    "></div>

    <div style="
      display:flex;
      gap:6px;
      margin-top:12px;
    ">
      <button id="sr-start" disabled>START</button>
      <button id="sr-stop" disabled>STOP</button>
      <button id="sr-download">↓</button>
    </div>

    <input
      id="sr-marker-input"
      placeholder="Custom marker"
      autocomplete="off"
      style="
        margin-top:8px;
        padding:6px;
        width:100%;
        box-sizing:border-box;
        border:1px solid #475569;
        border-radius:5px;
        background:#1e293b;
        color:white;
      "
    />

    <div style="
      display:flex;
      justify-content:space-between;
      margin-top:10px;
      opacity:.65;
    ">
      <span>Auto-save: 2s</span>
      <span>Target: 60Hz</span>
    </div>
  `

  document.body.appendChild(panel)

  panel.querySelectorAll('button').forEach((button) => {
    button.style.cssText = `
      flex:1;
      padding:7px;
      background:#334155;
      border:1px solid #475569;
      border-radius:5px;
      color:#fff;
      font:inherit;
      cursor:pointer;
    `
  })

  const $ = (id) => panel.querySelector(`#${id}`)

  $('sr-start').onclick = () => start()
  $('sr-stop').onclick = () => stop()
  $('sr-download').onclick = () => download()

  $('sr-marker-input').addEventListener('keydown', (event) => {
    event.stopPropagation()

    if (event.code !== 'Enter') return

    const value = event.target.value.trim()

    if (value) mark(value)

    event.target.value = ''
    event.target.blur()
  })

  // Avoid forwarding UI clicks to the game.
  panel.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
  })

  panel.addEventListener('pointerup', (e) => {
    e.stopPropagation()
  })

  panel.addEventListener('click', (e) => {
    e.stopPropagation()
  })

  function updateUI() {
    const duration = startTime
      ? Math.max(0, (running ? performance.now() : endTime) - startTime) / 1000
      : 0

    const shaderCount = Object.values(shaders).filter(Boolean).length

    $('sr-indicator').textContent = running ? '🔴' : uniforms ? '🟢' : '⚪'

    $('sr-status').textContent = lastError
      ? `Error: ${lastError}`
      : starting
        ? 'Selecting file...'
        : stopping
          ? 'Saving final JSON...'
          : running
            ? 'RECORDING'
            : uniforms
              ? 'READY'
              : 'Waiting for shaders...'

    $('sr-shaders').textContent = `Shaders: ${shaderCount}/3 (${programs.size} found)`

    $('sr-duration').textContent = `Duration: ${duration.toFixed(2)}s`

    $('sr-samples').textContent = `Samples: ${samples.length}`

    $('sr-saved').textContent = `Saved: ${lastSavedCount}${savePromise ? ' (writing...)' : ''}`

    $('sr-markers').textContent = `Markers: ${markers.length}`

    $('sr-file').textContent = fileName || 'No file selected'

    $('sr-start').disabled = !uniforms || running || starting || stopping

    $('sr-stop').disabled = !running || stopping

    $('sr-download').disabled = samples.length === 0
  }

  const uiTimer = setInterval(updateUI, 250)

  // ==========================================
  // PUBLIC API
  // ==========================================

  window.sigvaRecorder = {
    config: CONFIG,
    programs,
    shaders,

    start,
    stop,
    mark,
    save,
    download,

    get samples() {
      return samples
    },

    get markers() {
      return markers
    },

    get running() {
      return running
    },

    status() {
      console.table({
        running,
        shaders: programs.size,
        ready: Boolean(uniforms),
        samples: samples.length,
        savedSamples: lastSavedCount,
        markers: markers.length,
        fileName,
        lastError,
      })
    },

    async destroy() {
      if (destroyed) return

      destroyed = true

      clearInterval(uiTimer)
      clearInterval(saveTimer)
      cancelAnimationFrame(frameId)

      window.removeEventListener('keydown', onKeyDown, true)

      window.removeEventListener('keyup', onKeyUp, true)

      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)

      if (proto.useProgram === hookedUseProgram) {
        proto.useProgram = originalUseProgram
      }

      if (running) await stop()
      else if (savePromise) await savePromise

      panel.remove()

      console.log('[SIGVA] Recorder destroyed')
    },
  }

  updateUI()

  console.log('================================')
  console.log(' SIGVA TELEMETRY RECORDER v2')
  console.log(' Waiting for WebGL shaders...')
  console.log('================================')
})()

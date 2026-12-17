import { useContext, useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { ModelWarmup } from '@/startup/ModelWarmup'
import { ScenePreparationContext, type ScenePreparationRequest } from './scenePreparationContext'
import { scheduleShaderWarmup } from './shaderWarmup'

function CompileScene({ request }: { request: ScenePreparationRequest }) {
  const { gl, scene, camera } = useThree()

  useEffect(() => {
    const started = performance.now()
    return scheduleShaderWarmup(
      () => {
        scene.updateMatrixWorld(true)
        camera.updateMatrixWorld(true)
        return gl.compileAsync(scene, camera)
      },
      (error) => {
        // Upload the first visible geometry and textures while the loading overlay still covers
        // the Canvas. No gameplay frame or physics tick is advanced by this explicit draw.
        let failure = error
        if (!failure) {
          try {
            gl.render(scene, camera)
          } catch (renderError) {
            failure = renderError
          }
        }
        if (failure) {
          console.warn('[AirDojo] Shader warmup incomplete; rendering on demand.', failure)
        } else {
          console.info(
            `[AirDojo] Scene graphics warmup: ${Math.round(performance.now() - started)} ms`,
          )
        }
        request.onPrepared(request.token)
      },
    )
  }, [request, gl, scene, camera])

  return null
}

/** Compile on the renderer that will actually draw the game, not on a disposable startup canvas. */
export function ScenePreparation({ ready = true }: { ready?: boolean }) {
  const request = useContext(ScenePreparationContext)
  if (!request || !ready) return null

  // Also wait for the currently selected skin (it may have changed since startup).
  return (
    <ModelWarmup>
      <CompileScene request={request} />
    </ModelWarmup>
  )
}

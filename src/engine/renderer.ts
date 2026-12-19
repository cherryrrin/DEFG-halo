import type { AuraUniforms } from './compile'
import fragmentSource from './shaders/aura.frag?raw'

const vertexSource = `#version 300 es
// One big triangle that covers the whole drawing.
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Could not create a shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`Shader failed to compile: ${gl.getShaderInfoLog(shader)}`)
  }
  return shader
}

export interface AuraRenderer {
  /** Draw the picture. Same uniforms in, same pixels out. */
  draw(uniforms: AuraUniforms): void
  /**
   * Draw one rectangle of the full picture: `width` x `height` pixels starting `x` from the
   * left and `y` from the bottom. The canvas becomes that size. Used for big exports.
   */
  drawRegion(
    uniforms: AuraUniforms,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void
  /** The biggest single drawing this graphics card allows, in pixels per side. */
  readonly maxSize: number
  dispose(): void
}

/** Draws the aura into `canvas`. The canvas size is the artboard size, set by the caller. */
export function createAuraRenderer(canvas: HTMLCanvasElement): AuraRenderer {
  // preserveDrawingBuffer keeps the picture so it can be read back (tests, export).
  const gl = canvas.getContext('webgl2', {
    preserveDrawingBuffer: true,
    antialias: false,
  })
  if (!gl) throw new Error('WebGL2 is not available in this browser')

  const program = gl.createProgram()
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Shader failed to link: ${gl.getProgramInfoLog(program)}`)
  }
  gl.useProgram(program)

  const loc = (name: string) => gl.getUniformLocation(program, name)
  const u = {
    resolution: loc('uResolution'),
    offset: loc('uOffset'),
    base: loc('uBase'),
    ramp: loc('uRamp[0]'),
    center: loc('uCenter'),
    half: loc('uHalf'),
    radius: loc('uRadius'),
    retention: loc('uRetention'),
    rotation: loc('uRotation'),
    spread: loc('uSpread'),
    layers: loc('uLayers'),
    warpAmount: loc('uWarpAmount'),
    warpScale: loc('uWarpScale'),
    warpSeed: loc('uWarpSeed'),
    warpShift: loc('uWarpShift'),
    lightDir: loc('uLightDir'),
    lightSoftness: loc('uLightSoftness'),
    lightIntensity: loc('uLightIntensity'),
    grainAmount: loc('uGrainAmount'),
    grainSize: loc('uGrainSize'),
    grainSeed: loc('uGrainSeed'),
    ditherSeed: loc('uDitherSeed'),
  }

  const drawRegion = (
    v: AuraUniforms,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.uniform2f(u.resolution, v.resolution[0], v.resolution[1])
    gl.uniform2f(u.offset, x, y)
    gl.uniform3fv(u.base, v.base)
    gl.uniform3fv(u.ramp, v.ramp.flat())
    gl.uniform2fv(u.center, v.center)
    gl.uniform2fv(u.half, v.half)
    gl.uniform1f(u.radius, v.radius)
    gl.uniform1f(u.retention, v.retention)
    gl.uniform2fv(u.rotation, v.rotation)
    gl.uniform1f(u.spread, v.spread)
    gl.uniform1i(u.layers, v.layers)
    gl.uniform1f(u.warpAmount, v.warpAmount)
    gl.uniform1f(u.warpScale, v.warpScale)
    gl.uniform1ui(u.warpSeed, v.warpSeed)
    gl.uniform2fv(u.warpShift, v.warpShift)
    gl.uniform2fv(u.lightDir, v.lightDir)
    gl.uniform1f(u.lightSoftness, v.lightSoftness)
    gl.uniform1f(u.lightIntensity, v.lightIntensity)
    gl.uniform1f(u.grainAmount, v.grainAmount)
    gl.uniform1f(u.grainSize, v.grainSize)
    gl.uniform1ui(u.grainSeed, v.grainSeed)
    gl.uniform1ui(u.ditherSeed, v.ditherSeed)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return {
    maxSize: Math.min(
      gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
    ),
    draw(v) {
      drawRegion(v, 0, 0, v.resolution[0], v.resolution[1])
    },
    drawRegion,
    dispose() {
      gl.deleteProgram(program)
    },
  }
}

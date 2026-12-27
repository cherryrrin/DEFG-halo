import type { AuraUniforms } from './compile'
import { RAMP_SAMPLES } from './ramp'
import { MAX_SHAPES } from './shapes'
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
    bgGradient: loc('uBgGradient'),
    bgDir: loc('uBgDir'),
    bgExtent: loc('uBgExtent'),
    count: loc('uShapeCount'),
    a: loc('uShapeA[0]'),
    b: loc('uShapeB[0]'),
    c: loc('uShapeC[0]'),
    d: loc('uShapeD[0]'),
    rampTex: loc('uRampTex'),
    lightCenter: loc('uLightCenter'),
    lightReach: loc('uLightReach'),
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

  // Flat buffers for the shape arrays (unused slots stay zero).
  const bufA = new Float32Array(MAX_SHAPES * 4)
  const bufB = new Float32Array(MAX_SHAPES * 4)
  const bufC = new Float32Array(MAX_SHAPES * 4)
  const bufD = new Float32Array(MAX_SHAPES * 4)
  // The ramps live in a small texture: one row of RAMP_SAMPLES colors per shape.
  const bufRamp = new Float32Array((MAX_SHAPES + 1) * RAMP_SAMPLES * 4)
  const rampTexture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, rampTexture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.uniform1i(u.rampTex, 0)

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
    gl.uniform1i(u.bgGradient, v.background.gradient ? 1 : 0)
    gl.uniform2fv(u.bgDir, v.background.dir)
    gl.uniform1f(u.bgExtent, v.background.extent)
    bufA.fill(0)
    bufB.fill(0)
    bufC.fill(0)
    bufD.fill(0)
    bufRamp.fill(0)
    v.shapes.slice(0, MAX_SHAPES).forEach((shape, i) => {
      bufA.set(
        [shape.center[0], shape.center[1], shape.rotation[0], shape.rotation[1]],
        i * 4,
      )
      bufB.set(shape.params, i * 4)
      bufC.set([shape.type, shape.retention, shape.spread, shape.opacity], i * 4)
      bufD.set(shape.extra, i * 4)
      bufRamp.set(shape.ramp, i * RAMP_SAMPLES * 4)
    })
    // The background gradient lives in the row after the shapes' rows.
    if (v.background.gradient)
      bufRamp.set(v.background.ramp, MAX_SHAPES * RAMP_SAMPLES * 4)
    gl.uniform1i(u.count, Math.min(v.shapes.length, MAX_SHAPES))
    gl.uniform4fv(u.a, bufA)
    gl.uniform4fv(u.b, bufB)
    gl.uniform4fv(u.c, bufC)
    gl.uniform4fv(u.d, bufD)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      RAMP_SAMPLES,
      MAX_SHAPES + 1,
      0,
      gl.RGBA,
      gl.FLOAT,
      bufRamp,
    )
    gl.uniform2fv(u.lightCenter, v.lightCenter)
    gl.uniform1f(u.lightReach, v.lightReach)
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
      gl.deleteTexture(rampTexture)
      gl.deleteProgram(program)
    },
  }
}

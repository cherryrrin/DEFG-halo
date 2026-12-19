import fragmentSource from './shaders/placeholder.frag?raw'

// PLACEHOLDER renderer. Replaced by the real aura renderer in build step 3.

const vertexSource = `#version 300 es
// One big triangle that covers the whole screen.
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

export interface PlaceholderRenderer {
  /** Draw one frame. `time` is in seconds. */
  draw(time: number): void
  /** Match the drawing size to the canvas size. Call after the canvas is resized. */
  resize(width: number, height: number): void
  dispose(): void
}

export function createPlaceholderRenderer(
  canvas: HTMLCanvasElement,
): PlaceholderRenderer {
  const gl = canvas.getContext('webgl2')
  if (!gl) throw new Error('WebGL2 is not available in this browser')

  const program = gl.createProgram()
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Shader failed to link: ${gl.getProgramInfoLog(program)}`)
  }
  gl.useProgram(program)

  const uResolution = gl.getUniformLocation(program, 'uResolution')
  const uTime = gl.getUniformLocation(program, 'uTime')

  return {
    draw(time) {
      gl.uniform2f(uResolution, canvas.width, canvas.height)
      gl.uniform1f(uTime, time)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    resize(width, height) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
    },
    dispose() {
      gl.deleteProgram(program)
    },
  }
}

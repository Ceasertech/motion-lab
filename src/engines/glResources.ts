/** Own resources explicitly instead of losing a shared canvas's context.
 * Deleting only our resources allows React StrictMode and prop changes to
 * construct another engine on the same canvas immediately. */
export type GL = WebGLRenderingContext | WebGL2RenderingContext;

export class GLResources {
  private buffers = new Set<WebGLBuffer>();
  private programs = new Set<WebGLProgram>();
  private textures = new Set<WebGLTexture>();
  private framebuffers = new Set<WebGLFramebuffer>();

  constructor(private gl: GL) {}

  buffer(): WebGLBuffer {
    const buffer = this.gl.createBuffer();
    if (!buffer) throw new Error("WebGL buffer allocation failed");
    this.buffers.add(buffer);
    return buffer;
  }

  program(vertex: string, fragment: string, attribute?: string): WebGLProgram {
    const gl = this.gl;
    const compiled: WebGLShader[] = [];
    const program = gl.createProgram();
    if (!program) throw new Error("WebGL program allocation failed");
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(type);
        if (!shader) throw new Error("WebGL shader allocation failed");
        compiled.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader compile");
        gl.attachShader(program, shader);
      }
      if (attribute) gl.bindAttribLocation(program, 0, attribute);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "program link");
      for (const shader of compiled) gl.detachShader(program, shader);
      this.programs.add(program);
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      for (const shader of compiled) gl.deleteShader(shader);
    }
  }

  texture(): WebGLTexture {
    const texture = this.gl.createTexture();
    if (!texture) throw new Error("WebGL texture allocation failed");
    this.textures.add(texture);
    return texture;
  }

  framebuffer(): WebGLFramebuffer {
    const framebuffer = this.gl.createFramebuffer();
    if (!framebuffer) throw new Error("WebGL framebuffer allocation failed");
    this.framebuffers.add(framebuffer);
    return framebuffer;
  }

  deleteTarget(texture: WebGLTexture, framebuffer: WebGLFramebuffer) {
    if (this.framebuffers.delete(framebuffer)) this.gl.deleteFramebuffer(framebuffer);
    if (this.textures.delete(texture)) this.gl.deleteTexture(texture);
  }

  /** Idempotent cleanup, including any partial allocations after failure. */
  destroy() {
    const gl = this.gl;
    // Unbind our current program so WebGL can actually reclaim it.
    if (this.programs.has(gl.getParameter(gl.CURRENT_PROGRAM))) gl.useProgram(null);
    for (const framebuffer of this.framebuffers) gl.deleteFramebuffer(framebuffer);
    for (const texture of this.textures) gl.deleteTexture(texture);
    for (const buffer of this.buffers) gl.deleteBuffer(buffer);
    for (const program of this.programs) gl.deleteProgram(program);
    this.framebuffers.clear();
    this.textures.clear();
    this.buffers.clear();
    this.programs.clear();
  }
}

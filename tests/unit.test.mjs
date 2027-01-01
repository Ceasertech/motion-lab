import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Use the actual source under the same TypeScript compiler as the library,
// rather than reimplementing GPU resource management in a mock.
const source = readFileSync(new URL("../src/engines/glResources.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { GLResources } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

const mockGL = (failure = undefined) => {
  const live = new Map();
  const calls = [];
  const gl = {
    CURRENT_PROGRAM: 1, VERTEX_SHADER: 2, FRAGMENT_SHADER: 3, COMPILE_STATUS: 4, LINK_STATUS: 5,
    current: null,
    getParameter() { return this.current; },
    useProgram(value) { this.current = value; },
    shaderSource() {}, compileShader() {}, attachShader() {}, detachShader() {}, bindAttribLocation() {}, linkProgram() {},
    getShaderParameter(shader) { return failure !== shader.type; },
    getProgramParameter() { return failure !== "link"; },
    getShaderInfoLog() { return "compile failed"; },
    getProgramInfoLog() { return "link failed"; },
  };
  for (const type of ["Buffer", "Program", "Texture", "Framebuffer", "Shader"]) {
    gl[`create${type}`] = (shaderType) => {
      const id = { type: type === "Shader" ? shaderType : type };
      live.set(id, type);
      return id;
    };
    gl[`delete${type}`] = (id) => {
      assert(live.has(id), "resource released twice or by wrong owner");
      live.delete(id);
      calls.push(type);
    };
  }
  return { gl, live, calls };
};

test("GL resources release exactly once, and the same context is reusable", () => {
  const { gl, live } = mockGL();
  const resources = new GLResources(gl);
  const program = resources.program("vertex", "fragment", "position");
  gl.useProgram(program);
  const framebuffer = resources.framebuffer();
  const texture = resources.texture();
  resources.buffer();
  assert.equal(live.size, 4, "temporary shaders must be reclaimed after linking");
  resources.deleteTarget(texture, framebuffer);
  assert.equal(live.size, 2);
  resources.destroy();
  resources.destroy();
  assert.equal(live.size, 0);
  assert.equal(gl.current, null);
  const next = new GLResources(gl);
  next.program("vertex", "fragment");
  next.destroy();
  assert.equal(live.size, 0);
});

test("compile and link failures reclaim partial GLSL allocations", () => {
  for (const failure of [2, 3, "link"]) {
    const { gl, live } = mockGL(failure);
    const resources = new GLResources(gl);
    assert.throws(() => resources.program("vertex", "fragment"), /failed/);
    resources.destroy();
    assert.equal(live.size, 0);
  }
});

test("cleanup only deletes owned GPU objects", () => {
  const { gl, live } = mockGL();
  const unrelated = gl.createProgram();
  gl.useProgram(unrelated);
  const resources = new GLResources(gl);
  resources.buffer();
  resources.destroy();
  assert.equal(live.size, 1);
  assert.equal(gl.current, unrelated);
  gl.deleteProgram(unrelated);
});

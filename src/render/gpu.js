import { swellSpeed, windWaves } from './waves.js';

const vertexSource = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec4 premultipliedColor;
uniform vec4 view;
uniform vec2 swellOrigin;
out vec4 tint;
out vec2 seaPosition;
void main() {
  vec2 clip = (position - view.xy) / view.zw * vec2(2.0, -2.0) + vec2(-1.0, 1.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  tint = premultipliedColor;
  seaPosition = position - swellOrigin;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec4 tint;
in vec2 seaPosition;
out vec4 pixel;
${windWaves}
void main() {
  pixel = tint;
  if (swell.z > 0.0) pixel.rgb = waveColor(tint.rgb, seaPosition);
}`;

function makeProgram(gl) {
  const program = gl.createProgram();
  if (!program) throw Error('无法创建港口着色器程序');
  try {
    for (const [stage,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader = gl.createShader(stage);
      if (!shader) throw Error('无法创建港口着色器');
      try {
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
      } finally { gl.deleteShader(shader); }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

export function createGPU(canvas) {
  const gl = canvas.getContext('webgl2',{alpha:false,depth:false,stencil:false,antialias:true});
  if (!gl) throw Error('此浏览器无法创建 WebGL 2 港口画布');
  const program = makeProgram(gl);
  const viewLocation = gl.getUniformLocation(program, 'view');
  const swellLocation = gl.getUniformLocation(program, 'swell');
  const originLocation = gl.getUniformLocation(program, 'swellOrigin');
  const live = new Set();

  function createBatch() {
    const buffer = gl.createBuffer(), vao = gl.createVertexArray();
    if (!buffer || !vao) {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      throw Error('无法分配港口几何缓冲');
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,24,0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1,4,gl.FLOAT,false,24,8);
    gl.bindVertexArray(null);
    const batch = {vao,buffer,count:0};
    live.add(batch);
    return batch;
  }
  let dynamic;
  try { dynamic=createBatch(); }
  catch (error) { gl.deleteProgram(program); throw error; }
  let capacity = 0;
  function upload(mesh) {
    const batch=createBatch();
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,mesh.data.subarray(0,mesh.length),gl.STATIC_DRAW);
    batch.count=mesh.length/6;
    return batch;
  }
  function release(batch) {
    if (!live.delete(batch)) return;
    gl.deleteVertexArray(batch.vao);
    gl.deleteBuffer(batch.buffer);
  }
  function draw(batch) {
    if (!batch || !batch.count) return;
    gl.bindVertexArray(batch.vao);
    gl.drawArrays(gl.TRIANGLES,0,batch.count);
  }
  function render(staticHandle,dynamicMesh,view,layers = {}) {
    const dpr=window.devicePixelRatio || 1;
    const width=Math.max(1,Math.round(canvas.clientWidth*dpr));
    const height=Math.max(1,Math.round(canvas.clientHeight*dpr));
    if (canvas.width!==width) canvas.width=width;
    if (canvas.height!==height) canvas.height=height;
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform4f(viewLocation, view.x, view.y, view.width, view.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const { sea, wind, seconds, overview, routeOverlay } = layers;
    if (sea) {
      if (wind) {
        const dx=Math.cos(wind.bearing), dy=Math.sin(wind.bearing);
        gl.uniform4f(swellLocation, dx, dy, wind.force, seconds);
        const travel=seconds*swellSpeed(wind.force);
        const [x,y]=layers.swellOrigin ?? [view.x+view.width/2+dx*travel,view.y+view.height/2+dy*travel];
        gl.uniform2f(originLocation,x,y);
      }
      draw(sea);
      if (wind) gl.uniform4f(swellLocation, 0, 0, 0, 0);
    }
    draw(staticHandle);
    draw(overview);
    draw(routeOverlay);
    if (dynamicMesh && dynamicMesh.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER,dynamic.buffer);
      const bytes=dynamicMesh.length*Float32Array.BYTES_PER_ELEMENT;
      if (capacity<bytes) {
        capacity=Math.max(bytes,capacity*2);
        gl.bufferData(gl.ARRAY_BUFFER,capacity,gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,dynamicMesh.data,0,dynamicMesh.length);
      dynamic.count=dynamicMesh.length/6;
      draw(dynamic);
    }
    gl.bindVertexArray(null);
  }
  function dispose() {
    for (const batch of live) release(batch);
    gl.deleteProgram(program);
  }
  return {upload,release,render,dispose};
}

import { makeTexture, LIMITS } from "./workloads.js";
import { createTaskYield } from "./scheduling.js";
import { GLSL_VERTEX, GLSL_FRAGMENT, WGSL } from "./shaders.js";

export class Unavailable extends Error {}

export const sleep = ms =>
  new Promise(resolve => setTimeout(resolve,ms));

export function checkAbort(signal) {
  if(signal?.aborted) {
    throw new DOMException("Cancelled","AbortError");
  }
}

export function bounded(promise, ms, signal) {
  return new Promise((resolve,reject) => {
    let done=false;

    const finish=(fn,value)=>{
      if(done) return;
      done=true;
      clearTimeout(timer);
      signal?.removeEventListener("abort",abort);
      fn(value);
    };

    const abort=()=>finish(
      reject,new DOMException("Cancelled","AbortError")
    );

    const timer=setTimeout(
      ()=>finish(reject,new Error("GPU wait timeout")),ms
    );

    signal?.addEventListener("abort",abort,{once:true});

    Promise.resolve(promise).then(
      value=>finish(resolve,value),
      error=>finish(reject,error)
    );

    if(signal?.aborted) abort();
  });
}

function checkSize(canvas) {
  if(
    !Number.isInteger(canvas.width) ||
    !Number.isInteger(canvas.height) ||
    canvas.width<1 || canvas.height<1 ||
    canvas.width*canvas.height>LIMITS.maxPixels
  ) {
    throw new Error("Invalid render dimensions");
  }
}

function createGL(canvas,w,offscreen,timers) {
  checkSize(canvas);

  const gl=canvas.getContext("webgl2",{
    alpha:false,
    antialias:false,
    depth:true,
    preserveDrawingBuffer:false
  });

  if(!gl) throw new Unavailable("WebGL 2 unavailable");

  const cleanup=[];
  const taskYield=createTaskYield();
  cleanup.push(()=>taskYield.close());
  const samples=[];
  const pending=[];
  let invalidTimer=false;

  const ext=timers
    ? gl.getExtension("EXT_disjoint_timer_query_webgl2")
    : null;

  const dispose=()=>{
    for(const fn of cleanup.reverse()) {
      try { fn(); } catch {}
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };

  try {
    const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const rbMax=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS);

    if(
      canvas.width>Math.min(max,rbMax,dims[0]) ||
      canvas.height>Math.min(max,rbMax,dims[1]) ||
      gl.drawingBufferWidth!==canvas.width ||
      gl.drawingBufferHeight!==canvas.height
    ) {
      throw new Unavailable("Resolution unsupported");
    }

    const compile=(type,source)=>{
      const s=gl.createShader(type);
      cleanup.push(()=>gl.deleteShader(s));

      gl.shaderSource(s,source);
      gl.compileShader(s);

      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s)||"Shader error");
      }

      return s;
    };

    const program=gl.createProgram();
    cleanup.push(()=>gl.deleteProgram(program));

    gl.attachShader(program,compile(gl.VERTEX_SHADER,GLSL_VERTEX));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,GLSL_FRAGMENT));
    gl.linkProgram(program);

    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      throw new Error("Program link error");
    }

    gl.useProgram(program);

    const vao=gl.createVertexArray();
    cleanup.push(()=>gl.deleteVertexArray(vao));
    gl.bindVertexArray(vao);

    function buffer(data) {
      const b=gl.createBuffer();
      cleanup.push(()=>gl.deleteBuffer(b));
      gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      return b;
    }

    buffer(w.mesh);

    for(const [loc,size,offset] of [
      [0,3,0],[1,3,12],[2,2,24]
    ]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,32,offset);
    }

    buffer(w.instances);

    for(let i=3;i<=4;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,(i-3)*16);
      gl.vertexAttribDivisor(i,1);
    }

    function texture(width,height,pixels) {
      const t=gl.createTexture();
      cleanup.push(()=>gl.deleteTexture(t));
      gl.bindTexture(gl.TEXTURE_2D,t);

      gl.texImage2D(
        gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,
        gl.RGBA,gl.UNSIGNED_BYTE,pixels
      );

      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);

      return t;
    }

    const tex=makeTexture();
    const pattern=texture(tex.size,tex.size,tex.pixels);

    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);

    let fbo=null;

    if(offscreen) {
      const color=texture(canvas.width,canvas.height,null);
      const depth=gl.createRenderbuffer();

      cleanup.push(()=>gl.deleteRenderbuffer(depth));

      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(
        gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,
        canvas.width,canvas.height
      );

      fbo=gl.createFramebuffer();
      cleanup.push(()=>gl.deleteFramebuffer(fbo));

      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);

      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,color,0
      );

      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,depth
      );

      if(
        gl.checkFramebufferStatus(gl.FRAMEBUFFER)
        !==gl.FRAMEBUFFER_COMPLETE
      ) {
        throw new Error("Offscreen framebuffer incomplete");
      }
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,pattern);
    gl.uniform1i(gl.getUniformLocation(program,"pattern"),0);

    const cfg=gl.getUniformLocation(program,"cfg");

    gl.viewport(0,0,canvas.width,canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.035,0.05,0.08,1);

    if(w.transparent) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,
        gl.ONE,gl.ONE_MINUS_SRC_ALPHA
      );
    }

    if(gl.getError()!==gl.NO_ERROR) {
      throw new Error("WebGL setup error");
    }

    function poll() {
      if(!ext || invalidTimer) return;

      if(gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        invalidTimer=true;
        samples.length=0;

        while(pending.length) gl.deleteQuery(pending.pop());
        return;
      }

      for(let i=pending.length-1;i>=0;i--) {
        const q=pending[i];

        if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) {
          const ns=gl.getQueryParameter(q,gl.QUERY_RESULT);

          if(Number.isFinite(ns) && ns>0) {
            samples.push(ns/1e6);
          }

          gl.deleteQuery(q);
          pending.splice(i,1);
        }
      }
    }

    cleanup.push(()=>{
      for(const q of pending) gl.deleteQuery(q);
      pending.length=0;
    });

    function render(t,measure=false) {
      if(gl.isContextLost()) throw new Error("Context lost");

      poll();

      const q=measure && ext && !invalidTimer &&
        pending.length<8 ? gl.createQuery() : null;

      if(q) gl.beginQuery(ext.TIME_ELAPSED_EXT,q);

      gl.uniform4f(cfg,t,canvas.width/canvas.height,w.id,w.loops);

      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.depthMask(!w.transparent);

      gl.drawArraysInstanced(
        gl.TRIANGLES,0,w.vertices,w.count
      );

      if(q) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push(q);
      }
    }

    async function wait(signal) {
      checkAbort(signal);

      const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);

      if(!sync) throw new Error("Could not create GPU fence");

      gl.flush();
      const start=performance.now();
      let polls=0;

      try {
        for(;;) {
          checkAbort(signal);

          if(gl.isContextLost()) throw new Error("Context lost");

          const result=gl.clientWaitSync(sync,0,0);

          if(
            result===gl.ALREADY_SIGNALED ||
            result===gl.CONDITION_SATISFIED
          ) break;

          if(
            result===gl.WAIT_FAILED ||
            performance.now()-start>15000
          ) {
            throw new Error("GPU fence failed or timed out");
          }

          // Yield to the browser without relying exclusively
          // on nested setTimeout scheduling.
          // Periodic timer yields avoid monopolizing the event loop.
          polls++;

          if(polls%32===0) await sleep(1);
          else await taskYield.next();
        }
      } finally {
        gl.deleteSync(sync);
      }

      poll();
    }

    async function finish(signal) {
      await wait(signal);
      const deadline=performance.now()+1000;

      while(
        pending.length && !invalidTimer &&
        performance.now()<deadline
      ) {
        checkAbort(signal);
        await sleep(5);
        poll();
      }

      if(gl.getError()!==gl.NO_ERROR) {
        throw new Error("WebGL rendering error");
      }
    }

    function pixels() {
      if(!offscreen) throw new Error("Offscreen required");

      const raw=new Uint8Array(canvas.width*canvas.height*4);

      gl.readPixels(
        0,0,canvas.width,canvas.height,
        gl.RGBA,gl.UNSIGNED_BYTE,raw
      );

      if(gl.getError()!==gl.NO_ERROR) {
        throw new Error("Readback failed");
      }

      // WebGL readback starts at the bottom row.
      const output=new Uint8Array(raw.length);
      const row=canvas.width*4;

      for(let y=0;y<canvas.height;y++) {
        const start=(canvas.height-1-y)*row;
        output.set(raw.subarray(start,start+row),y*row);
      }

      return output;
    }

    return {
      render,wait,finish,pixels,dispose,
      gpuSamples:()=>[...samples],
      timerStatus:()=>{
        if(!timers) return "disabled";
        if(!ext) return "unsupported";
        if(invalidTimer) return "disjoint";
        if(!samples.length) return "no-samples";
        return pending.length ? "partial" : "available";
      }
    };

  } catch(error) {
    dispose();
    throw error;
  }
}

async function createGPU(canvas,w,offscreen,timers) {
  checkSize(canvas);

  if(!navigator.gpu) throw new Unavailable("WebGPU unavailable");

  const adapter=await navigator.gpu.requestAdapter();

  if(!adapter) throw new Unavailable("No adapter");

  let timer=timers && adapter.features.has("timestamp-query");
  let device;

  try {
    device=await adapter.requestDevice({
      requiredFeatures:timer?["timestamp-query"]:[]
    });
  } catch(error) {
    if(!timer) throw error;
    timer=false;
    device=await adapter.requestDevice();
  }

  const resources=[];
  const samples=[];
  let context=null;
  let disposed=false;
  let failed=false;
  let timerError=false;

  device.lost.then(()=>{
    if(!disposed) failed=true;
  });

  device.addEventListener("uncapturederror",()=>{
    failed=true;
  });

  const track=resource=>{
    resources.push(resource);
    return resource;
  };

  function dispose() {
    if(disposed) return;

    disposed=true;

    try { context?.unconfigure(); } catch {}

    for(const item of resources.reverse()) {
      try { item.destroy(); } catch {}
    }

    device.destroy();
  }

  try {
    const max=device.limits.maxTextureDimension2D;

    if(canvas.width>max || canvas.height>max) {
      throw new Unavailable("Resolution unsupported");
    }

    const format=offscreen
      ?"rgba8unorm":navigator.gpu.getPreferredCanvasFormat();

    if(!offscreen) {
      context=canvas.getContext("webgpu");

      if(!context) throw new Unavailable("No WebGPU context");

      context.configure({device,format,alphaMode:"opaque"});
    }

    device.pushErrorScope("validation");

    function buffer(data,usage) {
      const b=track(device.createBuffer({
        size:data.byteLength,
        usage:usage|GPUBufferUsage.COPY_DST
      }));

      device.queue.writeBuffer(b,0,data);
      return b;
    }

    const vertices=buffer(w.mesh,GPUBufferUsage.VERTEX);
    const instances=buffer(w.instances,GPUBufferUsage.VERTEX);

    const uniform=buffer(
      new Float32Array(4),GPUBufferUsage.UNIFORM
    );

    const depth=track(device.createTexture({
      size:[canvas.width,canvas.height],
      format:"depth24plus",
      usage:GPUTextureUsage.RENDER_ATTACHMENT
    }));

    const depthView=depth.createView();

    const color=offscreen?track(device.createTexture({
      size:[canvas.width,canvas.height],
      format,
      usage:GPUTextureUsage.RENDER_ATTACHMENT|
        GPUTextureUsage.COPY_SRC
    })):null;

    const textureData=makeTexture();

    const texture=track(device.createTexture({
      size:[textureData.size,textureData.size],
      format:"rgba8unorm",
      usage:GPUTextureUsage.TEXTURE_BINDING|
        GPUTextureUsage.COPY_DST
    }));

    device.queue.writeTexture(
      {texture},
      textureData.pixels,
      {bytesPerRow:textureData.size*4},
      [textureData.size,textureData.size]
    );

    const sampler=device.createSampler({
      magFilter:"nearest",
      minFilter:"nearest",
      addressModeU:"repeat",
      addressModeV:"repeat"
    });

    const shader=device.createShaderModule({code:WGSL});

    const target={format};

    if(w.transparent) {
      target.blend={
        color:{
          srcFactor:"src-alpha",
          dstFactor:"one-minus-src-alpha"
        },
        alpha:{
          srcFactor:"one",
          dstFactor:"one-minus-src-alpha"
        }
      };
    }

    const pipeline=await device.createRenderPipelineAsync({
      layout:"auto",
      vertex:{
        module:shader,
        entryPoint:"vs",
        buffers:[
          {
            arrayStride:32,
            attributes:[
              {shaderLocation:0,offset:0,format:"float32x3"},
              {shaderLocation:1,offset:12,format:"float32x3"},
              {shaderLocation:2,offset:24,format:"float32x2"}
            ]
          },
          {
            arrayStride:32,
            stepMode:"instance",
            attributes:[
              {shaderLocation:3,offset:0,format:"float32x4"},
              {shaderLocation:4,offset:16,format:"float32x4"}
            ]
          }
        ]
      },
      fragment:{
        module:shader,
        entryPoint:"fs",
        targets:[target]
      },
      primitive:{
        topology:"triangle-list",
        cullMode:"none"
      },
      depthStencil:{
        format:"depth24plus",
        depthWriteEnabled:!w.transparent,
        depthCompare:"less"
      }
    });

    const bindings=device.createBindGroup({
      layout:pipeline.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:{buffer:uniform}},
        {binding:1,resource:texture.createView()},
        {binding:2,resource:sampler}
      ]
    });

    const queries=timer?track(device.createQuerySet({
      type:"timestamp",
      count:16
    })):null;

    const slots=queries?Array.from({length:8},(_,index)=>({
      index,
      busy:false,
      task:null,
      resolve:track(device.createBuffer({
        size:256,
        usage:GPUBufferUsage.QUERY_RESOLVE|
          GPUBufferUsage.COPY_SRC
      })),
      read:track(device.createBuffer({
        size:16,
        usage:GPUBufferUsage.COPY_DST|
          GPUBufferUsage.MAP_READ
      }))
    })):[];

    const validation=await device.popErrorScope();

    if(validation) throw new Error(validation.message);

    const data=new Float32Array([
      0,canvas.width/canvas.height,w.id,w.loops
    ]);

    function render(t,measure=false) {
      if(failed || disposed) throw new Error("GPU unavailable");

      data[0]=t;
      device.queue.writeBuffer(uniform,0,data);

      const encoder=device.createCommandEncoder();

      const slot=measure && !timerError
        ?slots.find(x=>!x.busy):null;

      const descriptor={
        colorAttachments:[{
          view:(color||context.getCurrentTexture()).createView(),
          clearValue:{r:0.035,g:0.05,b:0.08,a:1},
          loadOp:"clear",
          storeOp:"store"
        }],
        depthStencilAttachment:{
          view:depthView,
          depthClearValue:1,
          depthLoadOp:"clear",
          depthStoreOp:"discard"
        }
      };

      if(slot) {
        slot.busy=true;

        descriptor.timestampWrites={
          querySet:queries,
          beginningOfPassWriteIndex:slot.index*2,
          endOfPassWriteIndex:slot.index*2+1
        };
      }

      const pass=encoder.beginRenderPass(descriptor);

      pass.setPipeline(pipeline);
      pass.setBindGroup(0,bindings);
      pass.setVertexBuffer(0,vertices);
      pass.setVertexBuffer(1,instances);
      pass.draw(w.vertices,w.count);
      pass.end();

      if(slot) {
        encoder.resolveQuerySet(
          queries,slot.index*2,2,slot.resolve,0
        );

        encoder.copyBufferToBuffer(
          slot.resolve,0,slot.read,0,16
        );
      }

      device.queue.submit([encoder.finish()]);

      if(slot) {
        slot.task=slot.read.mapAsync(GPUMapMode.READ)
          .then(()=>{
            if(disposed) return;

            const timestamps=new BigUint64Array(
              slot.read.getMappedRange()
            );

            if(timestamps[1]>timestamps[0]) {
              samples.push(
                Number(timestamps[1]-timestamps[0])/1e6
              );
            }

            slot.read.unmap();
          })
          .catch(()=>{
            if(!disposed) timerError=true;
          })
          .finally(()=>{
            slot.busy=false;
            slot.task=null;
          });
      }
    }

    async function wait(signal) {
      checkAbort(signal);

      await bounded(
        device.queue.onSubmittedWorkDone(),15000,signal
      );

      if(failed) throw new Error("GPU device error");
    }

    async function finish(signal) {
      await wait(signal);

      const tasks=slots.map(s=>s.task).filter(Boolean);

      if(tasks.length) {
        try {
          await bounded(Promise.allSettled(tasks),1000,signal);
        } catch(error) {
          if(signal?.aborted) throw error;
          timerError=true;
        }
      }
    }

    async function pixels() {
      if(!color) throw new Error("Offscreen required");

      const row=canvas.width*4;
      const padded=Math.ceil(row/256)*256;

      const read=device.createBuffer({
        size:padded*canvas.height,
        usage:GPUBufferUsage.COPY_DST|
          GPUBufferUsage.MAP_READ
      });

      try {
        const encoder=device.createCommandEncoder();

        encoder.copyTextureToBuffer(
          {texture:color},
          {buffer:read,bytesPerRow:padded},
          [canvas.width,canvas.height]
        );

        device.queue.submit([encoder.finish()]);

        await bounded(read.mapAsync(GPUMapMode.READ),15000);

        const raw=new Uint8Array(read.getMappedRange());
        const output=new Uint8Array(row*canvas.height);

        for(let y=0;y<canvas.height;y++) {
          output.set(
            raw.subarray(y*padded,y*padded+row),y*row
          );
        }

        read.unmap();
        return output;

      } finally {
        read.destroy();
      }
    }

    return {
      render,wait,finish,pixels,dispose,
      gpuSamples:()=>[...samples],
      timerStatus:()=>{
        if(!timers) return "disabled";
        if(!timer) return "unsupported";
        if(timerError) return "partial";
        if(!samples.length) return "no-samples";
        return "available";
      }
    };

  } catch(error) {
    dispose();
    throw error;
  }
}

export async function createRenderer(
  api,canvas,workload,offscreen=false,timers=true
) {
  if(api==="WebGPU") {
    return createGPU(canvas,workload,offscreen,timers);
  }

  if(api==="WebGL2") {
    return createGL(canvas,workload,offscreen,timers);
  }

  throw new Unavailable("Unknown rendering API");
}

export async function detectCapabilities() {
  const output={
    secureContext:globalThis.isSecureContext,
    webgpu:{available:false},
    webgl2:{available:false}
  };

  try {
    const adapter=await navigator.gpu?.requestAdapter();

    if(adapter) {
      output.webgpu={
        available:true,
        timestampQuery:adapter.features.has("timestamp-query"),
        maxTextureDimension2D:adapter.limits.maxTextureDimension2D,
        maxBufferSize:adapter.limits.maxBufferSize
      };
    }
  } catch {}

  try {
    const canvas=document.createElement("canvas");
    const gl=canvas.getContext("webgl2");

    if(gl) {
      output.webgl2={
        available:true,
        timerQuery:Boolean(
          gl.getExtension("EXT_disjoint_timer_query_webgl2")
        ),
        maxTextureSize:gl.getParameter(gl.MAX_TEXTURE_SIZE),
        maxRenderbufferSize:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
      };

      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {}

  return output;
}

export const GLSL_VERTEX = `#version 300 es
precision highp float;

layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec4 instance;
layout(location=4) in vec4 material;

uniform vec4 cfg;

out vec3 vNormal;
out vec2 vUV;
out vec3 vColor;

vec3 rotateY(vec3 p, float a) {
  float c=cos(a), s=sin(a);
  return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
}

void main() {
  int id=int(cfg.z+0.5);
  float a=cfg.x*0.65+instance.w;

  if(id==6) {
    vNormal=normal;
    vUV=uv;
    vColor=material.rgb;
    gl_Position=vec4(position.xy,0.0,1.0);
    return;
  }

  vec3 p=position*material.w;
  vec3 n=normal;

  if(id==3) {
    float c=cos(a), s=sin(a);
    p=vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);
  } else {
    p=rotateY(p,a);
    n=rotateY(n,a);
  }

  p+=instance.xyz;

  vNormal=n;
  vUV=uv;
  vColor=material.rgb;

  float z=1.00050025*p.z-0.100050025;
  gl_Position=vec4(p.x*1.7/cfg.y,p.y*1.7,2.0*z-p.z,p.z);
}`;

export const GLSL_FRAGMENT = `#version 300 es
precision highp float;

uniform vec4 cfg;
uniform sampler2D pattern;

in vec3 vNormal;
in vec2 vUV;
in vec3 vColor;

out vec4 frag;

void main() {
  int id=int(cfg.z+0.5);
  int loops=int(cfg.w+0.5);

  vec3 n=normalize(vNormal);

  float light=0.24+0.76*max(
    dot(n,normalize(vec3(0.4,0.7,-0.6))),0.0
  );

  vec3 color=vColor*light;
  float alpha=1.0;

  if(id==1) {
    float sum=0.0;

    for(int i=0;i<64;i++) {
      if(i>=loops) break;

      float f=float(i)+1.0;

      sum+=max(dot(n,normalize(
        vec3(cos(f),0.55,sin(f))
      )),0.0);
    }

    color*=0.4+0.6*sum/float(loops);
  }

  if(id==2) alpha=0.35;

  if(id==3) {
    alpha=max(0.0,1.0-length(vUV*2.0-1.0))*0.8;
  }

  if(id==5) {
    vec3 total=vec3(0.0);

    for(int i=0;i<64;i++) {
      if(i>=loops) break;

      float f=float(i)+1.0;

      total+=textureLod(
        pattern,
        fract(vUV+vec2(f*0.013,f*0.021)),
        0.0
      ).rgb;
    }

    color*=total/float(loops);
  }

  if(id==6) {
    float q=vUV.x+vUV.y+cfg.x*0.03;

    for(int i=0;i<64;i++) {
      if(i>=loops) break;

      float f=float(i)+1.0;

      q=sin(q*1.73+f+vUV.x)*cos(q+vUV.y*f);
    }

    color*=0.8+0.2*q;
  }

  frag=vec4(clamp(color,0.0,1.0),alpha);
}`;

export const WGSL = `
@group(0) @binding(0) var<uniform> cfg: vec4<f32>;
@group(0) @binding(1) var pattern: texture_2d<f32>;
@group(0) @binding(2) var patternSampler: sampler;

struct Output {
  @builtin(position) position: vec4<f32>,
  @location(0) normal: vec3<f32>,
  @location(1) uv: vec2<f32>,
  @location(2) color: vec3<f32>,
};

fn rotateY(p:vec3<f32>, a:f32)->vec3<f32> {
  let c=cos(a);
  let s=sin(a);

  return vec3<f32>(
    c*p.x+s*p.z,p.y,-s*p.x+c*p.z
  );
}

@vertex
fn vs(
  @location(0) position:vec3<f32>,
  @location(1) normal:vec3<f32>,
  @location(2) uv:vec2<f32>,
  @location(3) instance:vec4<f32>,
  @location(4) material:vec4<f32>
)->Output {
  let id=i32(cfg.z+0.5);
  let a=cfg.x*0.65+instance.w;

  if(id==6) {
    var fullscreen:Output;
    fullscreen.normal=normal;
    fullscreen.uv=uv;
    fullscreen.color=material.rgb;
    fullscreen.position=vec4<f32>(position.xy,0.5,1.0);
    return fullscreen;
  }

  var p=position*material.w;
  var n=normal;

  if(id==3) {
    let c=cos(a);
    let s=sin(a);

    p=vec3<f32>(
      c*p.x-s*p.y,s*p.x+c*p.y,p.z
    );
  } else {
    p=rotateY(p,a);
    n=rotateY(n,a);
  }

  p+=instance.xyz;

  var o:Output;
  o.normal=n;
  o.uv=uv;
  o.color=material.rgb;

  let z=1.00050025*p.z-0.100050025;

  o.position=vec4<f32>(
    p.x*1.7/cfg.y,p.y*1.7,z,p.z
  );

  return o;
}

@fragment
fn fs(input:Output)->@location(0) vec4<f32> {
  let id=i32(cfg.z+0.5);
  let loops=i32(cfg.w+0.5);
  let n=normalize(input.normal);

  let light=0.24+0.76*max(
    dot(n,normalize(vec3<f32>(0.4,0.7,-0.6))),0.0
  );

  var color=input.color*light;
  var alpha=1.0;

  if(id==1) {
    var sum=0.0;

    for(var i:i32=0;i<64;i=i+1) {
      if(i>=loops) { break; }

      let f=f32(i)+1.0;

      sum+=max(dot(n,normalize(
        vec3<f32>(cos(f),0.55,sin(f))
      )),0.0);
    }

    color*=0.4+0.6*sum/f32(loops);
  }

  if(id==2) { alpha=0.35; }

  if(id==3) {
    alpha=max(
      0.0,1.0-length(input.uv*2.0-vec2<f32>(1.0))
    )*0.8;
  }

  if(id==5) {
    var total=vec3<f32>(0.0);

    for(var i:i32=0;i<64;i=i+1) {
      if(i>=loops) { break; }

      let f=f32(i)+1.0;

      total+=textureSampleLevel(
        pattern,patternSampler,
        fract(input.uv+vec2<f32>(f*0.013,f*0.021)),
        0.0
      ).rgb;
    }

    color*=total/f32(loops);
  }

  if(id==6) {
    var q=input.uv.x+input.uv.y+cfg.x*0.03;

    for(var i:i32=0;i<64;i=i+1) {
      if(i>=loops) { break; }

      let f=f32(i)+1.0;

      q=sin(q*1.73+f+input.uv.x)*
        cos(q+input.uv.y*f);
    }

    color*=0.8+0.2*q;
  }

  return vec4<f32>(
    clamp(color,vec3<f32>(0.0),vec3<f32>(1.0)),
    alpha
  );
}`;

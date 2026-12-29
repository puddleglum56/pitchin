import {sculpt,cloud,samples} from './mesh.mjs'
import * as shader from './phosphor.mjs'

const {cos,sin}=Math
const release=t=>t*t*(3-2*t)
const clamp=x=>Math.min(1,Math.max(0,x))

// Center of the exposed face, radius, yaw and phase offset. Centers stay
// INSIDE the ellipsoid during emergence. Only the features break its surface.
const faces=[
  [.028,.262,.32,.335,-.75,0],
  [-.395,-.135,.207,.228,-1.1,.154],
  [.387,-.128,.219,.224,1.12,-.141],
  [-.055,-.29,.256,.258,.53,.386],
  [-.292,.228,.205,.25,-.84,-.354]
]
export function pose(t,place,turn) {
  for(let i=0;i<faces.length;i++){
    const [x,y,z,r,yaw,phase]=faces[i]
    const cycle=t/11.9+phase
    const d=Math.abs(cycle-Math.round(cycle))
    const dip=release(clamp((d-.164)/.16))
    const bob=sin(t*1.34+i*1.77)
    const angle=yaw+.23*sin(t*.79+i*2.5)+.22*sin(t*.35)
    place.set([(x+.045*sin(t*.71+i*2))*(1-dip*.65),
      (y+.029*bob)*(1-dip*.8),z+.023*cos(.83*t+i)-dip*.51,r*(1-dip*.72)],4*i)
    turn.set([angle,.106*cos(t*1.09+i)-.274*dip,.058*bob,dip],4*i)
  }
}

export function renderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'low-power',depth:false})
  if(!gl) throw new Error('WebGL2 unavailable')
  function program(vertex,fragment) {
    const p=gl.createProgram()
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const stage=gl.createShader(type)
      gl.shaderSource(stage,src)
      gl.compileShader(stage)
      gl.attachShader(p,stage)
      gl.deleteShader(stage)
    }
    gl.linkProgram(p)
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) {
      const info=gl.getAttachedShaders(p)?.map(item=>gl.getShaderInfoLog(item))
      throw new Error('Viewport shader: '+info?.join(' / ')+' '+gl.getProgramInfoLog(p))
    }
    const loc=key=>gl.getUniformLocation(p,key)
    const time=loc('time'),tilt=loc('tilt'),scale=loc('scale')
    return {loc,bind:(t,x,y)=>{
      gl.useProgram(p)
      gl.uniform1f(time,t)
      gl.uniform2f(tilt,x,y)
      gl.uniform2f(scale,canvas.width,canvas.height)
    }}
  }
  function portrait(vertex,fragment){
    const pass=program(vertex,fragment)
    const coordinates=pass.loc('pose[0]'),rotations=pass.loc('turn[0]')
    return (time,x,y)=>{
      pass.bind(time,x,y)
      gl.uniform4fv(coordinates,place)
      gl.uniform4fv(rotations,turn)
    }
  }
  const place=new Float32Array(20),turn=new Float32Array(20)
  const hull=portrait(shader.hull,shader.depth)
  const bird=portrait(shader.vertex,shader.surface)
  const mist=program(shader.particles,shader.speck)
  const monitor=program(shader.screen,shader.display)

  function geometry(data,attributes,index) {
    const vao=gl.createVertexArray()
    gl.bindVertexArray(vao)
    const upload=(target,bytes)=>{
      const buffer=gl.createBuffer()
      gl.bindBuffer(target,buffer)
      gl.bufferData(target,bytes,gl.STATIC_DRAW)
    }
    upload(gl.ARRAY_BUFFER,data)
    const stride=attributes.reduce((a,b)=>a+b)*4
    let start=0
    for(const [location,size] of attributes.entries()) {
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location,size,gl.FLOAT,false,stride,start)
      start+=size*4
    }
    if(index)upload(gl.ELEMENT_ARRAY_BUFFER,index)
    return vao
  }
  const {vertices,triangles}=sculpt(),points=cloud()
  const body=geometry(vertices,[4,2,3],triangles)
  const grains=samples(vertices,triangles)
  const pixels=geometry(grains,[4,2,3,3])
  const sparks=geometry(points,[4])
  const count=triangles.length,n=points.length/4
  const texture=gl.createTexture(),target=gl.createFramebuffer(),depth=gl.createRenderbuffer()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.bindFramebuffer(gl.FRAMEBUFFER,target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
  gl.blendFunc(gl.ONE,gl.ONE)
  gl.clearColor(0,.003,.003,1)
  let size=0
  return (time,x=0,y=0,extent=640)=>{
    gl.bindFramebuffer(gl.FRAMEBUFFER,target)
    const resized=size!==extent
    if(resized) {
      size=extent
      canvas.width=canvas.height=size
      gl.viewport(0,0,size,size)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('Viewport framebuffer unavailable')
    }
    gl.enable(gl.DEPTH_TEST)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    pose(time,place,turn)
    // Keep the nearest silhouette in the depth buffer only. The entire
    // visible portrait, including the eyes and beaks, is rendered as points.
    hull(time,x,y)
    gl.colorMask(false,false,false,false)
    gl.bindVertexArray(body)
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0)
    gl.colorMask(true,true,true,true)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    bird(time,x,y)
    gl.bindVertexArray(pixels)
    gl.drawArrays(gl.POINTS,0,grains.length/12)
    // Check the actual portrait before adding mist or exposing the canvas.
    // A silent driver failure can return NO_ERROR with a black image.
    // Only read back on initial allocation and resize, never every frame.
    if(resized){
      const w=Math.min(size,80), start=(size-w)>>1
      const sample=new Uint8Array(w*w*4)
      gl.readPixels(start,start,w,w,gl.RGBA,gl.UNSIGNED_BYTE,sample)
      let lit=0
      for(let i=1;i<sample.length;i+=4)if(sample[i]>48)lit++
      if(lit<8 || gl.getError()!==gl.NO_ERROR) throw new Error('Empty portrait')
    }
    mist.bind(time,x,y)
    gl.bindVertexArray(sparks)
    gl.drawArrays(gl.POINTS,0,n)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.bindVertexArray(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.generateMipmap(gl.TEXTURE_2D)
    monitor.bind(time,x,y)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}

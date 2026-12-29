// A single indexed surface per component. All dimensions are in head radii.
// Forward points along +Z. Radial profiles keep the jaw, cere and eye apart
// when a bird turns, even in silhouette.
const {sin,cos,PI,sqrt}=Math
const tau=2*PI
function profile(points,t) {
  const f=Math.min(1,Math.max(0,t))*(points.length-1)
  const j=Math.min(points.length-2,Math.floor(f))
  return points[j].map((_,k)=>{
    const at=i=>points[Math.max(0,Math.min(points.length-1,j+i))][k]
    const [a,b,c,d]=[-1,0,1,2].map(at)
    const s=f-j
    return b+.5*s*(c-a+s*(2*a-5*b+4*c-d+s*(3*(b-c)+d-a)))
  })
}

export function sculpt() {
  const vertices=[], triangles=[]
  let id
  // Parameters, pigments and attachment weights are passed through to the
  // shader. Everything is built once, with no per-frame vertex allocation.
  const patch=(n,m,kind,point,frequency=[n/2,m/2])=>{
    const start=vertices.length/9
    for(let i=0;i<=m;i++)for(let j=0;j<=n;j++) {
      const u=j/n,v=i/m
      const [x,y,z,root=0,shine=1]=point(u,v)
      vertices.push(x,y,z,root,u*frequency[0],v*frequency[1],kind,id,shine)
      if(!i||!j) continue
      const a=start+i*(n+1)+j,b=a-n-1
      triangles.push(a-1,b-1,b,b,a,a-1)
    }
  }
  function oval(x,y,z,rx,ry,rz,kind,tilt=0,size=16) {
    patch(size,size/2,kind,(u,v)=>{
      const a=tau*u,b=PI*(v-.5),dy=ry*sin(b),dz=rz*cos(b)*cos(a)
      return [x+rx*cos(b)*sin(a),y+dy*cos(tilt)-dz*sin(tilt),z+dz*cos(tilt)+dy*sin(tilt)]
    })
  }
  const bill=[
    [.64,-.32,.385,.39],[.91,-.324,.366,.325],[1.18,-.348,.272,.26],
    [1.48,-.376,.181,.204],[1.68,-.41,.102,.132],[1.78,-.492,0,0]
  ]
  for(id=0;id<5;id++) {
    for(const upper of [true,false]) {
      patch(18,14,upper?2:3,(u,v)=>{
        const a=tau*u,[z,y,w,h]=profile(bill,v)
        const h0=upper?h:-h*.48
        return [w*sin(a)*(upper?1:.87),y+(upper?0:-.038)+h0*(cos(a)+1)/2,z*(upper?1:.957)]
      },[12,10])
    }
    for(const side of [-1,1]) {
      // Cere and inset nostril.
      oval(.124*side,-.011,1.02,.166,.174,.318,4,.37)
      oval(.249*side,-.069,1.091,.056,.044,.143,6,.32,12)
      const axis=.82*side,front=.572
      const orbit=(x,y,h)=>[side*.798+axis*h+x*front,.127+y,.383+front*h-x*axis]
      // A single luminous lens in a machined orbital seat.
      const ocular=(radius,depth,rise,kind,segments=6)=>patch(24,segments,kind,(u,v)=>{
        const a=tau*u,r=radius*v,h=depth+rise*sqrt(1-v*v)
        return orbit(r*cos(a),r*sin(a),h)
      },[24,4])
      ocular(.285,-.003,.104,6)
      ocular(.236,.061,.057,5)
      ocular(.21,.099,.049,6)
      ocular(.162,.142,.039,7)
      // Faceted brow chamfer.
      patch(19,7,10,(u,v)=>{
        const w=u-.5
        return orbit(side*w*.82,.094+.273*w+.199*v,.216-.44*w*w-.237*v*v)
      },[8,4])
      patch(21,2,11,(u,v)=>{
        const w=u-.5
        return orbit(side*w*.82,.089+.273*w+.027*v,.217-.44*w*w)
      },[10,1])
      // Recessed waveguides in the hull follow the skull around to the nape.
      for(let k=0;k<3;k++)for(const channel of [true,false]) {
        patch(24,2,channel?6:11,(u,v)=>{
          const theta=1.27+(.29+.26*u)+u*1.19
          const groove=(v-.5)*(channel?.068:.024)
          const y=(.14-k*.119)+.118*Math.sin(PI*u)+groove-.08*u
          const radius=(channel?.948:.956)-.15*y*y
          return [side*sin(theta)*radius,y,.01+cos(theta)*(radius+.084),0,.45+.43*Math.cos(k*1.95)]
        },[13,1])
      }
    }
  }
  // One living surface for the entire flock. Each vane is a folded, curved
  // surface on a common ellipsoid, pointing along a spiraling tangent field.
  // A second continuous surface seals the spaces between the moving vanes.
  const globe=(a,b,r)=>[.621*r*cos(b)*sin(a),.624*r*sin(b),.478*r*cos(b)*cos(a)]
  patch(84,52,12,(u,v)=>globe(tau*u,PI*(v-.5),1.017))
  for(let row=0;row<22;row++){
    const b=(.478-row/22)*PI
    const total=5+Math.floor(35*cos(b))
    for(let j=0;j<total;j++){
      const seed=row*111+j*17
      const a=(j+(row%2)*.52)*tau/total
      const turn=.092+.11*cos(a*3-b*2)+.056*sin(seed)
      const length=.271+.063*cos(seed*4.21)
      const height=.161+.063*sin(seed*1.32)
      patch(4,5,13,(u,v)=>{
        const w=(u-.5)*2
        const shape=(1-v*v*.98)*(.52+.4*sin(v*PI))
        const curl=a+turn*v+tau/total*shape*w
        const lat=b-length*v+.028*cos(a*6)+.04*w*w
        const r=1.005+height*v+.037*sin(v*PI)-.075*Math.abs(w)*(1-v)
        return [...globe(curl,lat,r),v,.76+.23*sin(seed*1.736)]
      },[2,1])
    }
  }
  if(vertices.length/9>65535)throw new Error('Viewport mesh exceeds index range')
  return {vertices:new Float32Array(vertices),triangles:new Uint16Array(triangles)}
}

// Uniform sampling by triangle area avoids bright seams at the poles. These
// are 3D points attached to the vanes, never a screen-space dither or bitmap.
export function samples(vertices,triangles) {
  let seed=8107
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const dots=new Float32Array(12*142000)
  let offset=0
  for(let k=0;k<triangles.length;k+=3){
    const a=triangles[k]*9,b=triangles[k+1]*9,c=triangles[k+2]*9
    const part=vertices[a+6],who=vertices[a+7]
    if(part===6)continue
    const q=vertices[b]-vertices[a],r=vertices[b+1]-vertices[a+1],s=vertices[b+2]-vertices[a+2]
    const d=vertices[c]-vertices[a],e=vertices[c+1]-vertices[a+1],f=vertices[c+2]-vertices[a+2]
    const nx=r*f-s*e,ny=s*d-q*f,nz=q*e-r*d
    const area=sqrt(nx*nx+ny*ny+nz*nz)
    const density=part===12?6300:who===5?4640:who===0?890:482
    const count=Math.floor(area*density*(part===7?4:part===2||part===11?1.8:1)*.5+random())
    for(let n=0;n<count;n++){
      const u=sqrt(random()),v=random()*u
      for(let j=0;j<9;j++)dots[offset++]=vertices[a+j]*(1-u)+vertices[b+j]*(u-v)+vertices[c+j]*v
      dots[offset++]=nx/area
      dots[offset++]=ny/area
      dots[offset++]=nz/area
    }
  }
  if(offset>dots.length) throw new Error('Point budget exceeded: '+offset/12)
  return dots.subarray(0,offset)
}

export function cloud(n=8100) {
  // Flow seeds deliberately repeat for the poster and each restart.
  let state=61536
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  return Float32Array.from({length:n*4},random)
}

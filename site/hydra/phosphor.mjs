const header=`#version 300 es
precision highp float;
uniform float time;
uniform vec2 tilt;
uniform vec2 scale;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
mat2 rot(float a) {
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
`

const shape=header+`
layout(location=0) in vec4 local;
layout(location=1) in vec2 lattice;
layout(location=2) in vec3 pigment;
layout(location=3) in vec3 normal;
uniform vec4 pose[5];
uniform vec4 turn[5];
out vec3 energy;
void main(){
  int i=int(pigment.y);
  vec3 p;
  vec3 n=normal;
  float spread=0.;
  float growth=0.;
  if(i==5){
    // The feather ball IS the face mesh. Take a radial cross-section of
    // each rising volume and blend its crest into the shared skin. Continue
    // the slope beyond the tangent, avoiding a circular seam at the cheek.
    vec3 v=local.xyz;
    float t=local.w;
    float swell=.026*sin(5.*v.y+time*1.9)+.041*sin(6.*v.z+4.*v.x-time*1.43);
    v.xz=rot(.13*sin(time*.6)+.079*t*sin(time*2.+v.y*7.))*v.xz;
    v.xy=rot(.067*sin(time*.57))*v.xy;
    vec3 origin=vec3(0.,-.041,-.134);
    vec3 ray=normalize(v);
    float radius=length(v)*(1.+swell+.031*t*sin(13.*v.x+time*2.));
    n=normalize(n+ray*.07);
    if(dot(n,ray)<0.)n=-n;
    for(int j=0;j<5;j++){
      vec3 h=pose[j].xyz-origin;
      float r=pose[j].w*.933;
      float foot=dot(ray,h);
      vec3 side=foot*ray-h;
      float altitude=1.-dot(side,side)/(r*r);
      float arc=altitude>.27?sqrt(altitude):.26+.962*altitude;
      float top=foot+r*arc;
      float width=.66*r;
      float blend=clamp(.5+.5*(top-radius)/width,0.,1.);
      radius=mix(radius,top,blend)+width*blend*(1.-blend);
      n=mix(n,normalize(side+ray*(r*max(.53,arc))),blend);
      growth=max(growth,blend);
    }
    p=ray*radius+origin;
    n=normalize(n);
    spread=0.;
  }else{
    vec4 h=pose[i];
    vec4 a=turn[i];
    vec3 v=local.xyz;
    v.yz=rot(-a.y)*v.yz;
    v.xy=rot(a.z)*v.xy;
    v.xz=rot(-a.x)*v.xz;
    n.yz=rot(-a.y)*n.yz;
    n.xy=rot(a.z)*n.xy;
    n.xz=rot(-a.x)*n.xz;
    p=v*h.w+h.xyz;
    spread=a.w;
    p.xy+=.011*spread*vec2(sin(63.*p.y+time*6.),cos(42.*p.x+time));
  }
  p.xz=rot(tilt.x*.21)*p.xz;
  p.yz=rot(tilt.y*.14)*p.yz;
  float perspective=1./(1.-p.z*.102);
  gl_Position=vec4(p.xy*perspective,-p.z*.81,1.);
`
// gl_PointCoord is undefined for triangles. Keep the depth path completely
// separate even when color writes are disabled. Some drivers otherwise carry
// invalid point coordinates from the triangle pass into the point draw.
export const hull=shape+'}'
export const depth=header+`
out vec4 frag;
void main(){frag=vec4(0.);}
`
export const vertex=shape+`
  int k=int(pigment.x+.5);
  float grain=hash(local.xy*131.+local.zz);
  float flutter=sin((grain-.5)*5.+time*.91+p.x*8.);
  float escape=smoothstep(.903,1.,grain);
  vec2 scatter=vec2(cos(grain*647.+time*.49),sin(grain*417.+time*.68));
  gl_Position.xy+=scatter*(.002+.038*spread+.086*escape)*(.54+.46*flutter);
  gl_Position.z-=.018+escape*.13;
  if(n.z<0.)n=-n;
  float light=max(0.,dot(n,vec3(-.46,.77,.438)));
  float fill=max(0.,dot(n,vec3(.82,.38,-.3)));
  float rim=pow(1.-n.z,1.62);
  float tone=.158+.52*light+.21*fill+.62*rim;
  float value=tone*pigment.z;
  if(k==2||k==4)value+=.33;
  if(k==3)value+=.03;
  if(k==5)value*=.6;
  if(k==9)value*=.85;
  if(k==10)value*=.32;
  if(k==11)value=.8*pigment.z+.32;
  if(k==12)value=mix(.07*tone,tone,growth);
  if(k==13) {
    float shaft=1.-smoothstep(.035,.18,abs(lattice.x-1.));
    value=mix((.6*tone+.75*shaft+.25*lattice.y)*pigment.z,tone,growth);
  }
  float pulse=exp(-abs(fract(.31*p.y-.092*time+.42)-.5)*74.);
  value=(value+pulse*.39)*(.8+.29*flutter+.11*grain)*(1.-.65*spread);
  vec3 glow=vec3(.07,1.,.436);
  if(i==1)glow=vec3(.006,.97,.503);
  if(i==2)glow=vec3(.16,1.,.32);
  energy=value*glow+vec3(.38,.29,.44)*max(0.,value-.88);
  gl_PointSize=max(1.3,(1.64+grain*1.37+.3*flutter)*scale.x/600.);
  if(k==7){
    energy=vec3(.024,1.,.076);
    gl_PointSize*=1.32;
  }
}
`

export const surface=header+`
in vec3 energy;
out vec4 frag;
void main(){
  float r=distance(gl_PointCoord,vec2(.5));
  frag=vec4(energy*(1.-smoothstep(.19,.54,r)),1.);
}
`

export const particles=header+`
layout(location=0) in vec4 seed;
out float heat;
void main(){
  float phase=fract(seed.x+time*(.045+.065*seed.w));
  float angle=seed.y*6.283+phase*1.4+sin(phase*4.+time+seed.z*2.)*.24;
  float height=phase*1.96-1.15;
  float radius=.17+seed.z*.71+(.11+.08*sin(4.*angle+time))*sin(6.*height+angle*1.1);
  vec3 p=vec3(sin(angle)*radius,height,cos(angle)*radius-.14);
  p.x+=sin(time+height*5.+seed.w*6.)*.041;
  p.xz=rot(tilt.x*.22)*p.xz;
  p.yz=rot(tilt.y*.14)*p.yz;
  gl_Position=vec4(p.xy,-p.z*.8,1.);
  heat=(.08+.68*pow(seed.w,3.))*smoothstep(0.,.29,phase)*(1.-smoothstep(.51,1.,phase));
  gl_PointSize=max(1.,(.6+seed.w*1.54)*scale.x/610.);
}
`
export const speck=header+`
in float heat;
out vec4 frag;
void main(){
  float r=distance(gl_PointCoord,vec2(.5));
  frag=vec4(.09,.94,.49,1.)*heat*(1.-smoothstep(.24,.7,r));
}
`
export const screen=header+`
out vec2 uv;
void main(){
  vec2 corner=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(corner*2.-1.,0.,1.);
  uv=corner;
}
`
export const display=header+`
uniform sampler2D picture;
in vec2 uv;
out vec4 frag;
void main(){
  vec2 c=2.*uv-1.;
  float r=dot(c,c);
  vec2 at=uv+(.025*r-.012)*c;
  vec3 light=textureLod(picture,at,0.).rgb;
  vec3 tight=textureLod(picture,at,1.65).rgb;
  vec3 glow=textureLod(picture,at,3.68).rgb;
  vec3 fog=textureLod(picture,at,5.8).rgb;
  vec3 color=light*1.06+tight*.21+glow*.23+fog*.14;
  // Fine traces of descending terminal glyphs around the faces.
  vec2 q=at*vec2(73.,46.);
  float column=hash(vec2(floor(q.x),8.));
  q.y+=time*(.88+column*2.19);
  float cell=hash(floor(q));
  vec2 bit=floor(fract(q)*vec2(4.,6.));
  float flick=hash(bit+cell);
  float head=fract(.071*floor(q.y)-time*.17+column);
  if(column>.24 && bit.x<3. && bit.y<5. && flick>.53)
    color+=vec3(.03,.65,.231)*head*head*cell*.28*(1.-smoothstep(.02,.29,light.g));
  float scan=.955+.044*sin(gl_FragCoord.y*2.42);
  float dust=hash(gl_FragCoord.xy+floor(time*7.))-.5;
  color=color*scan*(.947+dust*.12)+vec3(.002,.015,.01)*(.9+dust);
  color*=1.-smoothstep(.72,1.,r);
  frag=vec4(color,1.);
}
`

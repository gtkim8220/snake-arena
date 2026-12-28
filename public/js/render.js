// WebGL2 화면 그리기: 땅, 풍경, 먹이, 비늘이 있는 뱀 몸, 빛과 알갱이
import { MAP } from "./sim.js";
import { rgb } from "./skins.js";
import { Land, bakeNoise, biomeAt } from "./land.js";
import { buildAtlas, paintHead, matOf, eyesOf, UNIT, BIODECOR, FOODC } from "./sprites.js";
const DG = MAP / 250; // 풍경 칸 수
const CAM = `uniform vec4 uCam;vec4 clip(vec2 p){return vec4((p-uCam.xy)*uCam.zw,0.,1.);}`;
const VG = `#version 300 es
precision highp float;layout(location=0)in vec2 p;uniform vec4 uCam;out vec2 w;void main(){w=p/uCam.zw+uCam.xy;gl_Position=vec4(p,0.,1.);}`;
const FG = `#version 300 es
precision highp float;in vec2 w;out vec4 o;uniform sampler2D uBase,uKind,uNoise;uniform float t,px;
void main(){
 vec2 uv=w/10000.;vec3 c=texture(uBase,uv).rgb;vec4 k=texture(uKind,uv);
 vec4 a=texture(uNoise,w/1150.),b=texture(uNoise,w.yx/310.+.31);float a2=texture(uNoise,(w+vec2(9.,11.))/1150.).r,b2=texture(uNoise,(w.yx+vec2(4.,3.))/310.+.31).r;
 float land=1.-k.g;float em=((a.r-a2)*3.2+(b.r-b2)*1.7);c*=.74+.34*a.r+.24*b.r;em=clamp(em,-.22,.22);c+=c*em*land*mix(2.,1.15,k.b);
 c*=mix(1.,.86+.2*smoothstep(.02,.2,b.a),land*.7);
 // 용암 틈
 float cr=1.-smoothstep(.0,.055,a.a);float cr2=1.-smoothstep(0.,.05,abs(b.g-.5));float hot=smoothstep(.42,.64,b2*.35+texture(uNoise,w/2700.).g*.75);cr*=.22+.78*hot;float pul=.65+.35*sin(t*1.3+a.g*18.);
 c+=k.r*(cr*vec3(1.,.33,.06)*1.15*pul+cr*cr2*vec3(1.,.8,.2)+(1.-smoothstep(0.,.3,a.a))*hot*vec3(.35,.05,.02));
 // 물결
 float q=texture(uNoise,w/420.+vec2(t*.012,t*.009)).a,q2=texture(uNoise,w/290.-vec2(t*.011,-t*.013)).a;float ca=pow(1.-q,5.)*pow(1.-q2,3.)*1.9+pow(1.-min(q,q2),14.)*.22;ca*=smoothstep(.3,.7,a.r+.12*sin(t*.5+a.g*20.));
 c+=k.g*(ca*vec3(.32,.68,.78)*.36+vec3(.0,.03,.06)*sin(t+a.g*20.));float sh=k.g*(1.-k.g)*4.;c+=sh*vec3(.3,.42,.38)*(.45+.25*sin(t*1.6+a.r*14.));
 // 눈 반짝임, 수정 숲의 빛
 float tw=.5+.5*sin(t*2.5+a.g*60.+b.r*40.);c+=k.b*(b.b*tw*.55+vec3(.05,.08,.12)*b.g);c+=k.a*(vec3(.38,.12,.62)*pow(a.g,3.)*1.3+b.b*tw*vec3(.8,.5,1.)*.6);
 // 구름 그림자와 달빛
 float cl=texture(uNoise,w/4200.+vec2(t*.0022,t*.0013)).r;c*=.76+.4*smoothstep(.36,.62,cl);
 vec2 g=abs(fract(w/1000.+.5)-.5)*1000.;c+=(1.-smoothstep(0.,px*1.5+2.,min(g.x,g.y)))*.035;
 // 맵 끝: 번개 울타리
 vec2 e=min(w,100000.-w);float d=min(e.x,e.y);float n=texture(uNoise,w/260.+vec2(0.,t*.12)).r;
 c=mix(c,vec3(.018,.02,.055)+vec3(.05,.02,.1)*a.g,smoothstep(2.,-2.,d));float ad=abs(d);
 c+=vec3(1.,.22,.3)*(exp(-ad*.2)*1.5+exp(-ad/70.)*.55*(.5+n)+ (1.-smoothstep(0.,6.,abs(d+(n-.5)*46.)))*.9);
 if(d>0.)c+=vec3(.9,.1,.2)*.16*exp(-d/230.)*(.6+.4*sin(t*4.));
 o=vec4(c,1.);}`;
const VS = `#version 300 es
precision highp float;layout(location=0)in vec2 c;layout(location=1)in vec2 q;layout(location=2)in vec2 n;${CAM}uniform float wide;uniform vec2 off;out vec2 uv;out vec2 nn;void main(){uv=vec2(q.x,q.y);nn=normalize(n+vec2(1e-5));gl_Position=clip(c+n*q.y*wide+off);}`;
const FS = `#version 300 es
precision highp float;in vec2 uv;in vec2 nn;out vec4 o;uniform sampler2D uNoise;uniform vec3 A,B;uniform int pat,mode;uniform float t,glow,gone,shield,ulen;
vec3 hsv(float h,float s,float v){vec3 k=abs(fract(h+vec3(0.,.6667,.3333))*6.-3.)-1.;return v*mix(vec3(1.),clamp(k,0.,1.),s);}
float st5(vec2 p,float r){float a=atan(p.y,p.x)+1.5708;float m=1.2566;a=mod(a+m*.5,m)-m*.5;return length(p)*cos(a)/r-(.62+.38*(1.-abs(a)/.6283)*.0)-abs(a)*-.35;}
void main(){
 float v=uv.y,u=uv.x;
 if(mode==1){float a=smoothstep(1.,.45,abs(v));float e=smoothstep(ulen,ulen-1.5,u);o=vec4(0.,0.,.02,.42*a*e*(1.-gone));return;}
 if(mode==2){float a=pow(max(0.,1.-abs(v)),1.8)*glow*(.75+.25*sin(u*5.+t*22.))*(1.-gone);vec3 c=mix(A,B,.5+.5*sin(u*.7+t*4.))+.15;o=vec4(c*a,0.);return;}
 float s=asin(clamp(v,-1.,1.)),y=s*.5,w=max(fwidth(u),.004)*1.2;vec3 c=A;vec3 em=vec3(0.);float av=abs(v);float scl=1.,gls=0.;vec3 rimc=vec3(0.);
 #define S(x) smoothstep(-w,w,x)
 if(pat==0)c=mix(A,min(A*1.25+.06,1.),smoothstep(.5,0.,av));
 else if(pat==1)c=mix(A,B,S(.25-abs(fract(u*.95)-.5)));
 else if(pat==2){vec2 g=vec2(u*1.9,y*1.9);g.x+=step(1.,mod(floor(g.y+.5),2.))*.5;vec2 f=fract(vec2(g.x,g.y+.5))-.5;c=mix(A,B,S(.29-length(f)));}
 else if(pat==3){float d=abs(fract(u*.8)-.5)*1.25+abs(y)*.95;c=mix(A,B,S(.5-d));c=mix(c,A*.55,S(.27-d));c=mix(c,B*1.15,S(.12-d));}
 else if(pat==4)c=mix(A,B,S(.25-abs(fract(u*1.05+abs(fract(y*1.6)-.5)*.9)-.5)));
 else if(pat==5){float d=sin(u*3.2)*.26;c=mix(A,B,S(y-d));c=mix(c,vec3(1.),S(.035-abs(y-d))*.75);}
 else if(pat==6){float f=abs(fract(u*1.25+texture(uNoise,vec2(u*.05,y*.1)).r*.35)-.5);c=mix(A,B,S(.34*pow(av,.75)-.02-f));c=mix(c,vec3(1.),smoothstep(.86,1.,av)*.12);}
 else if(pat==7){vec2 p=vec2(fract(u*.72)-.5,y*.72)/.72;float a=atan(p.y,p.x),r=length(p),k=.2+.09*cos(a*5.);c=mix(A,B,S(k-r));vec2 q=vec2(fract(u*.72+.5)-.5,(abs(y)-.48)*.72)/.72;c=mix(c,B,S(.07-length(q)));}
 else if(pat==8){vec2 g=floor(vec2(u*2.2,y*2.6+.5));c=mix(A,B,mod(g.x+g.y,2.));}
 else if(pat==9){c=mix(A,B,S(.17+.04*sin(u*6.)-abs(y)));vec2 q=vec2(fract(u*1.6)-.5,(abs(y)-.42)*1.6);c=mix(c,B,S(.14-length(q)));}
 else if(pat==10){c=hsv(u*.11-t*.12,.72,1.);c=mix(c,vec3(1.),S(.06-abs(fract(u*.88-t*.0)-.5))*.35);}
 else if(pat==11){float n=texture(uNoise,vec2(u*.07-t*.006,y*.16)).r,m=texture(uNoise,vec2(u*.05,y*.12+t*.008)).g;c=vec3(.05,.04,.16)+A*smoothstep(.42,.75,n)*.75+B*smoothstep(.45,.72,m)*.7;float z=texture(uNoise,vec2(u*.105,y*.105)).b;em=vec3(1.)*z*(.5+.5*sin(t*3.+u*9.))*.9;}
 else if(pat==12){float n=texture(uNoise,vec2(u*.13,y*.15)).a;float k=1.-smoothstep(.03,.2,n);c=mix(A*.28+.03,vec3(.1,.05,.06),.5);em=k*mix(vec3(1.,.28,.05),vec3(1.,.85,.3),k*k)*(.75+.35*sin(t*2.4-u*1.4));}
 else if(pat==13){float k=.5+.5*sin(u*.9-t*1.7+sin(y*5.+t)*1.2),z=.5+.5*sin(u*.5+t*1.1-y*4.);c=mix(A,B,k);c=mix(c,vec3(.45,1.,.85),z*.35);em=c*.22*z;}
 else if(pat==14){c=A*.42;float n=texture(uNoise,vec2(u*.09-t*.05,.3+floor(t*9.)*.17)).r-.5;float l=abs(y-n*1.5);float n2=texture(uNoise,vec2(u*.12+t*.06,.7+floor(t*7.)*.23)).g-.5;l=min(l,abs(y+n2*1.6));em=(B+.35)*(exp(-l*38.)*1.1+exp(-l*9.)*.35);}
 else if(pat==16){vec2 q=vec2(u*2.,y*2.);vec2 r=vec2(1.,1.732),h=r*.5;vec2 a1=mod(q,r)-h,b1=mod(q-h,r)-h;vec2 g=dot(a1,a1)<dot(b1,b1)?a1:b1;g=abs(g);float d=.5-max(dot(g,normalize(r)),g.x);c=mix(B,A,S(d-.06));c*=.85+.4*smoothstep(0.,.4,d);}
 else if(pat==17){vec2 p=vec2(y*1.5,(fract(u*.8)-.5)*1.9);p.y=-p.y;float r=length(p),a=abs(atan(p.x,p.y)/3.14159);float k=(13.*a-22.*a*a+10.*a*a*a)/(6.-5.*a);c=mix(A,B,S(k*.62-r));}
 else if(pat==18){vec2 p=vec2(fract(u*.75)-.5,y*.8)/.75;c=mix(A,B,S(.27-length(p))*S(length(p-vec2(.13,.05))-.22));vec2 q=vec2(fract(u*.75+.5)-.5,(abs(y)-.45)*.75)/.75;c=mix(c,B,S(.06-length(q)));}
 else if(pat==19)c=mix(A,B,S(.24-abs(fract(y*2.6)-.5)));
 else if(pat==20){float d=min(abs(fract(u*1.1+y*1.1)-.5),abs(fract(u*1.1-y*1.1)-.5));c=mix(A,B,S(.07-d));c=mix(c,B*1.2,S(.13-length(vec2(fract(u*1.1+.5)-.5,y))));}
 else if(pat==21)c=mix(A,B,S(.22-abs(fract(u*.8+y*.75)-.5)));
 else if(pat==22){float f=fract(u*.9+y*.6);c=mix(A,B,S(.25-abs(f-.5)));c=mix(c,vec3(1.),S(.035-abs(abs(f-.5)-.34)));}
 else if(pat==23){float n=texture(uNoise,vec2(u*.1,y*.115+.2)).a;c=mix(A*1.05,B,S(n-.17));}
 else if(pat==24){float n=texture(uNoise,vec2(u*.06,y*.07)).r;c=mix(A,B,S(.22-abs(fract(u*1.5+n*2.2+av*.25)-.5)));}
 else if(pat==25){vec2 g=vec2(u*2.1,y*2.1+.5);g.x+=mod(floor(g.y),2.)*.5;vec2 id=floor(g),f=fract(g)-.5;float n=texture(uNoise,id*.137+.05).g;f+=(n-.5)*.4;float r=length(f)+.09*sin(atan(f.y,f.x)*3.+n*40.);c=mix(A,B,S(.32-r));c=mix(c,A*.72,S(.17-r));}
 else if(pat==26){float n=texture(uNoise,vec2(u*.09+t*.05,y*.12)).r,k=smoothstep(.25,.95,av*.75+n*.75);c=mix(A,B,k);em=mix(vec3(1.,.75,.2),vec3(1.,.25,.05),k)*smoothstep(.5,.72,n)*.55;}
 else if(pat==27){vec2 g=vec2(u*2.2,y*2.2);float rr=floor(g.x);g.y+=mod(rr,2.)*.5;vec2 f=vec2(fract(g.x),fract(g.y)-.5);float r=length(vec2(f.x*.75,f.y*1.1));c=mix(B,A,S(.5-r));c=mix(c,B,S(.045-abs(r-.34)));c=mix(c,B,S(.13-r));}
 else if(pat==28){float d=min(abs(abs(y)-.3),abs(fract(u*.7)-.5)/.7+step(.3,abs(y))*9.);c=vec3(.03,.03,.07)+A*.1;em=mix(A,B,.5+.5*sin(u*1.3-t*3.))*(exp(-d*42.)*1.35+exp(-d*9.)*.3);}
 else if(pat==29){vec2 p=vec2(fract(u*.72)-.5,y*.72)/.72;float r=length(p),a=atan(p.y,p.x);a=abs(mod(a+.5236,1.0472)-.5236);vec2 q=vec2(cos(a),sin(a))*r;float d=max(q.y-.026,q.x-.36);d=min(d,max(abs(q.y-(q.x-.17)*.9)-.026,max(.17-q.x,q.x-.27)));c=mix(A,B,S(-d));vec2 z=vec2(fract(u*.72+.5)-.5,(abs(y)-.42)*.72)/.72;c=mix(c,B,S(.05-length(z)));}
 else if(pat==30){float n=texture(uNoise,vec2(u*.05,y*.06)).r;c=mix(mix(A,B,.5+.5*sin(u*.6)),hsv(u*.13+y*.7+n*.9+t*.09,.42,1.),.68);em=vec3(1.)*pow(max(0.,sin(u*1.1+y*3.-t*2.2)),24.)*.4;}
 else if(pat==31){vec2 g=floor(vec2(u*4.,y*4.+.5));float n=fract(sin(dot(g,vec2(12.98,78.23)))*4375.5);c=n<.38?A:n<.7?B:n<.88?A*.68:mix(B,vec3(1.),.45);}
 else if(pat==32){float n=texture(uNoise,vec2(u*.05-t*.03,y*.08+t*.01)).r;float q1=texture(uNoise,vec2(u*.075-t*.035,y*.09+n*.05)).a,q2=texture(uNoise,vec2(u*.06-t*.02,y*.075-t*.02+.4)).a;c=mix(A*.62,B,smoothstep(.3,.75,n)*.75);float ca=pow(1.-q1,6.)*.8+pow(1.-min(q1,q2),16.)*.35;em=mix(B,vec3(1.),.6)*ca*.75;c+=.1*sin(u*4.-t*5.+n*8.);scl=.12;gls=1.1;rimc=B*.9+.12;}
 else if(pat==33){vec4 n=texture(uNoise,vec2(u*.06,y*.085));vec4 z=texture(uNoise,vec2(u*.1+.37,y*.13+.2));float dp=smoothstep(.3,.7,n.r);c=mix(vec3(.2,.55,.86),vec3(.62,.88,.98),dp)*mix(vec3(1.),A*1.1,.35);c=mix(c,B,.12);c*=.72+.5*smoothstep(0.,.55,n.a);c+=.1*(z.g-.5);float k=1.-smoothstep(0.,.05,n.a);float hz=(1.-smoothstep(0.,.16,n.a))*.35;float k2=1.-smoothstep(0.,.035,z.a);c=mix(c,vec3(.97,1.,1.),clamp(k*.95+hz+k2*.4,0.,1.));c=mix(c,vec3(.93,.99,1.),smoothstep(.6,1.,av)*.6);em=vec3(.8,.95,1.)*pow(max(0.,sin(u*2.3+t*1.6+z.r*9.)),18.)*.28;scl=0.;gls=1.7;rimc=vec3(.4,.75,1.);}
 else if(pat==34){float n=texture(uNoise,vec2(u*.03-t*.008,y*.05)).r;float m=texture(uNoise,vec2(u*.08,y*.1)).g;float e=texture(uNoise,vec2(u*.062-t*.006+n*.1,y*.085+m*.06)).a;float wd=mix(.07,.3,smoothstep(.4,.66,n));float k=1.-smoothstep(wd*.45,wd,e);float co=1.-smoothstep(0.,wd*.5,e);float pu=.85+.15*sin(t*2.2-u*1.1);vec4 z=texture(uNoise,vec2(u*.13,y*.16));c=B*(.55+.9*z.r)+.02;c*=.7+.5*smoothstep(wd,wd+.25,e);vec3 ht=mix(A*vec3(1.,.55,.4),A,k);ht=mix(ht,vec3(1.,.86,.34),co*.8);em=ht*k*pu*.92+A*vec3(1.,.4,.2)*.3*(1.-smoothstep(wd,wd+.22,e))*pu;c*=1.-k*.9;scl=0.;rimc=A*.25;}
 else if(pat==35){vec2 p=vec2(u*1.25,y*1.5+.5);vec2 g=vec2(p.x+p.y,p.x-p.y);vec2 id=floor(g),f=fract(g)-.5;float e=max(abs(f.x),abs(f.y));vec2 d=e<.24?vec2(0.):abs(f.x)>abs(f.y)?vec2(sign(f.x),0.):vec2(0.,sign(f.y));vec2 dn=vec2(d.x+d.y,d.x-d.y)*.707;float r=fract(sin(dot(id,vec2(41.3,17.9)))*431.7);float lt=.62+.42*dot(dn,normalize(vec2(-.5,-.8)))+.3*r*(e<.24?1.:.45);c=mix(A,B,r*.7)*lt;c+=(e<.24?.16:0.);float ed=min(abs(e-.24),.5-e);c+=(1.-smoothstep(0.,.03+w*.5,ed))*.4;float gt=pow(max(0.,sin(t*1.5+r*30.+u*.6)),26.);em=(mix(A,vec3(1.),.75))*gt*(e<.24?.9:.35);scl=0.;gls=1.8;rimc=A*.7+.15;}
 else if(pat==36){float n=texture(uNoise,vec2(u*.075-t*.01,y*.11)).r*.6+texture(uNoise,vec2(u*.14-t*.016,y*.19+.3)).g*.4;float k=smoothstep(.44,.52,n);float sh=smoothstep(.5,.72,n);c=mix(A*.92,mix(B,vec3(.86,.92,1.),.55),k);c=mix(c,vec3(1.),sh);scl=0.;rimc=vec3(.3);}
 else if(pat==37){float n=texture(uNoise,vec2(u*.05-t*.01,y*.07)).r;c=mix(A*.75,B,smoothstep(.38,.68,n+.06*sin(t+u)));vec2 g=vec2(u*1.7-t*.25,y*1.9+.5);vec2 id=floor(g),f=fract(g)-.5;float r=fract(sin(dot(id,vec2(12.9,78.2)))*437.5);f+=vec2(r-.5,fract(r*7.)-.5)*.45;float R=.1+.17*fract(r*3.+t*.22),l=length(f);c=mix(c,A*1.35+.12,S(R-l)*.55);c=mix(c,vec3(1.),S(.035-abs(l-R))*.55);em=(A*.7+.1)*S(R-l)*.28+vec3(1.)*S(.03-length(f+vec2(R*.4)))*.6;scl=.1;gls=1.;rimc=A*.6;}
 else if(pat==38){float br=texture(uNoise,vec2(u*.02,y*1.3)).r;c=mix(A,B,.5+.5*sin(y*5.+1.))*(.72+.5*br);float f=abs(fract(u*.7)-.5);c*=1.-.55*(1.-smoothstep(.0,.035,f));c+=.22*(1.-smoothstep(0.,.03,abs(f-.055)));vec2 q=vec2(f-.12,abs(y)-.42);float l=length(vec2(q.x/.7,q.y));c=mix(c,B*1.25+.1,S(.06-l));c+=pow(max(0.,sin(u*.7-t*1.3)),40.)*.45;scl=0.;gls=2.2;rimc=B*.45+.1;}
 else if(pat==39){float n=texture(uNoise,vec2(u*.03,y*.11)).r;float k=sin((y*3.2+n*5.+.35*sin(u*.8))*6.2832);c=mix(A,B,.5+.5*k);c*=.8+.4*texture(uNoise,vec2(u*.05,y*.9)).g;vec2 q=vec2(fract(u*.32)-.5,y-.15)*vec2(3.1,2.4);float l=length(q);c=mix(c,mix(B*.6,A,.5+.5*sin(l*26.)),S(.42-l));scl=.25;}
 else if(pat==40){float n=texture(uNoise,vec2(u*.045,y*.06)).r,m=texture(uNoise,vec2(u*.1,y*.13)).g;c=A*(.86+.25*m);float k=1.-smoothstep(0.,.055,abs(n+m*.25-.62));float k2=1.-smoothstep(0.,.02,abs(m-.5));c=mix(c,B,k*.85+k2*.35);scl=0.;gls=1.3;rimc=vec3(.18);}
 else if(pat==41){float n=texture(uNoise,vec2(u*.05,y*.07)).r;float k=.5+.5*sin(u*7.+n*16.+y*2.);c=mix(A,B,k*k);c*=.9+.35*texture(uNoise,vec2(u*.4,y*.4)).b+.12*texture(uNoise,vec2(u*.3,y*.35)).r;scl=0.;}
 else {vec4 n=texture(uNoise,vec2(u*.16,y*.18));float f=texture(uNoise,floor(vec2(u*.16,y*.18)*40.)/40.).r;c=mix(A,B,smoothstep(.35,.65,texture(uNoise,vec2(u*.06,y*.07)).g));c*=.7+.75*f;c+=.55*(1.-smoothstep(0.,.07,n.a));em=vec3(1.)*pow(max(0.,sin(u*2.3+y*5.-t*3.)),18.)*.45;}
 // 비늘
 vec2 g=vec2(u*3.6,s*2.4);float rw=floor(g.x);g.y+=mod(rw,2.)*.5;vec2 f=vec2(fract(g.x),fract(g.y)-.5);float sc=length(vec2((f.x-.05)*.82,f.y*1.05));float det=clamp(.10/(fwidth(u)+.001)-.35,0.,1.)*scl;
 float ed=smoothstep(.62,.42,sc);c*=mix(1.,.78+.3*ed-.1*f.x,det*.85);
 float h=sqrt(max(0.,1.-v*v));vec3 N=normalize(vec3(nn*v,h+.02));N.xy+=vec2(f.y,f.x-.5).yx*.12*det*ed;N=normalize(N);vec3 L=normalize(vec3(-.42,-.6,.72));
 float df=max(dot(N,L),0.);float sp=pow(max(dot(N,normalize(L+vec3(0.,0.,1.))),0.),48.);float ao=smoothstep(0.,.55,h);
 vec3 r=c*(.34+.82*df)*mix(.5,1.,ao);r+=sp*.62;r+=pow(1.-h,2.5)*(c*.35+vec3(.12,.2,.34))*(.4+.6*max(0.,-N.y));r+=em*mix(.55,1.,ao);if(gls>0.){float bd=smoothstep(.13,.0,abs(dot(N.xy,normalize(vec2(-.42,-.6)))-.55));r+=bd*.24*gls*(.6+.4*sin(u*1.7))+pow(max(dot(N,normalize(L+vec3(0.,0.,1.))),0.),110.)*.5*gls;}r+=rimc*pow(1.-h,2.2)*.75;
 if(glow>0.)r+=(c*.4+.12)*glow*pow(.5+.5*sin(u*2.4+t*16.),4.);
 if(shield>0.){float q=pow(1.-h,1.2)+.35*pow(.5+.5*sin(u*3.-t*7.),6.);r+=vec3(.5,.9,1.)*q*shield*.8;}
 float a=smoothstep(1.,1.-fwidth(v)*1.6,av);
 if(gone>0.){float n=texture(uNoise,vec2(u*.11,y*.3)).r*.8+texture(uNoise,vec2(u*.4,y)).g*.2;float k=n-gone*.95+.12;a*=smoothstep(0.,.02,k);r+=vec3(1.,.7,.3)*smoothstep(.13,0.,k)*2.2+gone*.5;}
 o=vec4(r*a,a);}`;
const VQ = `#version 300 es
precision highp float;layout(location=0)in vec2 p;layout(location=1)in vec2 q;layout(location=2)in vec4 k;${CAM}out vec2 uv;out vec4 c;void main(){uv=q;c=k;gl_Position=clip(p);}`;
const FQ = `#version 300 es
precision mediump float;in vec2 uv;in vec4 c;out vec4 o;uniform sampler2D T;void main(){o=texture(T,uv)*c;}`;
const VC = `#version 300 es
precision highp float;layout(location=0)in vec2 p;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`, FC2 = `#version 300 es
precision mediump float;in vec2 uv;out vec4 o;uniform sampler2D T;void main(){o=vec4(texture(T,uv).rgb,1.);}`;
const MAXV = 16000, MAXQ = 6000;

export class Renderer {
  constructor(cv) {
    this.cv = cv; const gl = this.gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance", depth: false, stencil: false }); if (!gl) throw new Error("webgl2");
    this.land = new Land(); this.fx = []; this.dec = new Map(); this.build(); this.q = 1; this.lost = false;
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; }); cv.addEventListener("webglcontextrestored", () => { this.build(); this.lost = false; });
  }
  build() {
    const gl = this.gl, sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s.replace(/\/\/.*/g, "")); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = (a, b) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, a)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, b)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u }; };
    this.pg = prog(VG, FG); this.ps = prog(VS, FS); this.pq = prog(VQ, FQ); this.pc = prog(VC, FC2);
    const tex = (n, d, rep, mip) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (d instanceof HTMLCanvasElement) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, d && new Uint8Array(d.buffer)); const w = rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (mip) gl.generateMipmap(gl.TEXTURE_2D); return t; };
    this.tBase = tex(512, this.land.base, 1, 0); this.tKind = tex(512, this.land.kind, 1, 0); this.tNoise = tex(256, (this.nz = this.nz || bakeNoise()).d, 1, 1);
    if (!this.atlas) this.atlas = buildAtlas(); this.uv = this.atlas.uv; this.tAtlas = tex(0, this.atlas.canvas, 0, 1);
    this.hc = document.createElement("canvas"); this.hc.width = this.hc.height = 2048; this.hg = this.hc.getContext("2d"); this.tHead = tex(0, this.hc, 0, 1); this.heads = new Map();
    this.lc = document.createElement("canvas"); this.lc.width = this.lc.height = 1024; this.lg = this.lc.getContext("2d"); this.tLab = tex(0, this.lc, 0, 0); this.labs = new Map();
    this.tG = tex(4, null, 0, 0); this.fb = gl.createFramebuffer(); this.gw = 0; this.vaoG = gl.createVertexArray(); gl.bindVertexArray(this.vaoG); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.va = new Float32Array(MAXV * 6); this.vaoS = gl.createVertexArray(); gl.bindVertexArray(this.vaoS); this.bS = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bS); gl.bufferData(gl.ARRAY_BUFFER, this.va.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 24, i * 8); }
    this.qa = new ArrayBuffer(MAXQ * 80); this.qf = new Float32Array(this.qa); this.qu = new Uint8Array(this.qa); this.qn = 0; this.vaoQ = gl.createVertexArray(); gl.bindVertexArray(this.vaoQ); this.bQ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bQ); gl.bufferData(gl.ARRAY_BUFFER, this.qa.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 20, i * 8); } gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    const ix = new Uint16Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) ix.set([0, 1, 2, 0, 2, 3].map(k => k + i * 4), i * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  size(W, H, dpr) { const w = Math.max(2, Math.round(W * dpr)), h = Math.max(2, Math.round(H * dpr)); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } this.W = W; this.H = H; this.dpr = dpr; }
  cam(x, y, s, W, H) { this.cx = x; this.cy = y; this.s = s; this.vw = W / 2 / s; this.vh = H / 2 / s; this.c4 = [x, y, 1 / this.vw, -1 / this.vh]; }
  // ---- 네모 그림 모아 그리기 (a 는 투명도, add=1 이면 빛처럼 더해져요) ----
  quad(name, x, y, hw, hh, ang, r = 1, g = 1, b = 1, a = 1, add = 0) { const t = typeof name === "string" ? this.uv[name] : name; if (!t) return; if (this.qn >= MAXQ) this.flush(); const c = Math.cos(ang) , s = Math.sin(ang), f = this.qf, u = this.qu; let o = this.qn++ * 20; const ax = c * hw, ay = s * hw, bx = -s * hh, by = c * hh, R = Math.min(255, r * a * 255), G = Math.min(255, g * a * 255), B = Math.min(255, b * a * 255), A = add ? 0 : a * 255;
    for (let i = 0; i < 4; i++) { const p = i === 1 || i === 2 ? 1 : -1, q = i > 1 ? 1 : -1; f[o] = x + ax * p + bx * q; f[o + 1] = y + ay * p + by * q; f[o + 2] = p > 0 ? t[2] : t[0]; f[o + 3] = q > 0 ? t[3] : t[1]; const k = (o + 4) * 4; u[k] = R; u[k + 1] = G; u[k + 2] = B; u[k + 3] = A; o += 5; } }
  flush(tex = this.tAtlas) { if (!this.qn) return; const gl = this.gl; gl.useProgram(this.pq.p); gl.uniform4fv(this.pq.u.uCam, this.c4); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(this.pq.u.T, 0); gl.bindVertexArray(this.vaoQ); gl.bindBuffer(gl.ARRAY_BUFFER, this.bQ); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.qu, 0, this.qn * 80); gl.drawElements(gl.TRIANGLES, this.qn * 6, gl.UNSIGNED_SHORT, 0); this.qn = 0; }
  headUV(sk) {
    const key = sk[0] + "." + sk[1] + "." + sk[3] + "." + matOf(sk[2]); let h = this.heads.get(key); if (h) { h.at = this.t; return h.uv; }
    let i = this.heads.size; if (i >= 64) { let old = null; for (const [k, v] of this.heads) if (!old || v.at < old[1].at) old = [k, v]; i = old[1].i; this.heads.delete(old[0]); }
    const x = i % 8 * 256, y = (i / 8 | 0) * 256, g = this.hg; g.clearRect(x, y, 256, 256); g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); g.translate(x + 128, y + 128); g.scale(125 / UNIT, 125 / UNIT); paintHead(g, sk); g.restore(); this.upload(this.tHead, this.hc, true);
    h = { i, at: this.t, uv: [(x + 1) / 2048, (y + 1) / 2048, (x + 255) / 2048, (y + 255) / 2048] }; this.heads.set(key, h); return h.uv;
  }
  upload(t, c, mip) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (mip) gl.generateMipmap(gl.TEXTURE_2D); }
  label(id, name, col) {
    const k = name + col, o = this.labs.get(id), x = id % 4 * 256, y = (id / 4 | 0) * 64; if (!o || o !== k) { this.labs.set(id, k); const g = this.lg; g.clearRect(x, y, 256, 64); g.font = "800 30px 'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 7; g.lineJoin = "round"; g.strokeStyle = "rgba(6,9,26,.85)"; g.strokeText(name, x + 128, y + 32, 246); g.fillStyle = col; g.fillText(name, x + 128, y + 32, 246); this.labDirty = true; }
    return [x / 1024, y / 1024, (x + 256) / 1024, (y + 64) / 1024];
  }
  moveLand() { const gl = this.gl, L = this.land; L.move(this.cx, this.cy, (x, y, w, h) => { const b = L.part(L.base, x, y, w, h); L.g.putImageData(new ImageData(b, w, h), x, y); gl.activeTexture(gl.TEXTURE0); for (const [t, d] of [[this.tBase, b], [this.tKind, L.part(L.kind, x, y, w, h)]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.buffer)); } }); }
  ground(t) { // 땅은 부드러워서 작게 그린 뒤 늘려요 (휴대폰에서도 빨라요)
    this.moveLand(); const gl = this.gl, { p, u } = this.pg, k = this.dpr > 1.2 ? 0.5 : 0.7, w = Math.max(4, Math.round(this.cv.width * k)), h = Math.max(4, Math.round(this.cv.height * k)); gl.activeTexture(gl.TEXTURE0); if (this.gw !== w || this.gh !== h) { this.gw = w; this.gh = h; gl.bindTexture(gl.TEXTURE_2D, this.tG); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tG, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(p); gl.uniform4fv(u.uCam, this.c4); gl.uniform1f(u.t, t); gl.uniform1f(u.px, 1 / this.s / this.dpr / k); [["uBase", this.tBase], ["uKind", this.tKind], ["uNoise", this.tNoise]].forEach(([n, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u[n], i); }); gl.bindVertexArray(this.vaoG); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.useProgram(this.pc.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tG); gl.uniform1i(this.pc.u.T, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND);
  }
  decorCell(i, j) { const k = i + j * DG; let l = this.dec.get(k); if (l) return l; l = []; let h = Math.imul(i * 7349 + j * 9151 + 77, 2654435761) >>> 0; const r = () => { h = Math.imul(h ^ h >>> 15, 2246822519) >>> 0; h = (h ^ h >>> 13) >>> 0; return h / 4294967296; }; const n = 4 + r() * 6 | 0; for (let q = 0; q < n; q++) { const x = (i + r()) * 250, y = (j + r()) * 250, b = biomeAt(x, y), s = BIODECOR[b]; if (b === 5 && r() < 0.6) continue; const nm = s[r() * s.length | 0], big = nm === "pyr" ? 2.1 : nm === "mill" ? 1.4 : nm.startsWith("house") ? 1.05 : nm === "flower" ? 0.9 : nm.startsWith("cry") ? 1.75 : nm.startsWith("rock") ? 0.85 : nm === "mush" ? 1.25 : 1; if (x < 40 || y < 40 || x > MAP - 40 || y > MAP - 40) continue; l.push([nm, x, y, (15 + r() * 11) * big, r() < 0.5 ? -1 : 1]); } l.sort((a, b) => a[2] - b[2]); if (this.dec.size > 700) this.dec.clear(); this.dec.set(k, l); return l; }
  decor() { const a = Math.max(0, (this.cx - this.vw - 60) / 250 | 0), b = Math.min(DG - 1, (this.cx + this.vw + 60) / 250 | 0), c = Math.max(0, (this.cy - this.vh - 60) / 250 | 0), d = Math.min(DG - 1, (this.cy + this.vh + 60) / 250 | 0); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (const o of this.decorCell(i, j)) this.quad(o[0], o[1], o[2], o[3], o[3], 0); }
  see(x, y, r) { return Math.abs(x - this.cx) < this.vw + r && Math.abs(y - this.cy) < this.vh + r; }
  foods(m, t) {
    for (const [id, f] of m) {
      if (!this.see(f.x, f.y, 60)) continue; const c = FC[f.h], p = id * 1.7, pop = Math.min(1, (t - f.at) * 4), rich = f.k > 0, R = (6.5 + Math.sqrt(f.v) * (rich ? 3 : 2.2)) * (pop < 1 ? pop * (2 - pop) : 1), y = f.y + Math.sin(t * 2 + p) * 2.2, x = f.x + Math.cos(t * 1.3 + p) * 1.6, pu = 0.8 + 0.2 * Math.sin(t * 3.4 + p);
      this.quad("glow", x, y, R * (rich ? 3.6 : 2.7) * pu, R * (rich ? 3.6 : 2.7) * pu, 0, c[0], c[1], c[2], rich ? 0.75 : 0.48, 1);
      this.quad(f.k === 2 ? "gold" : "food" + f.h + id % 3, x, y, R, R, Math.sin(t * 1.4 + p) * 0.3); const w = Math.sin(t * 1.9 + p * 3); if (w > 0.86) { const z = (w - 0.86) * 7 * R * 1.5; this.quad("twinkle", x - R * 0.3, y - R * 0.35, z, z, t, 1, 1, 1, 0.9, 1); }
    }
  }
  // ---- 뱀 한 마리. s: {P:[x,y..] 머리부터 꼬리, n, step, w, a, k:스킨, boost, shield, gone, pulses, look, blink} ----
  snake(s, t) {
    const n = Math.min(s.n, MAXV / 2 - 4); if (n < 3) return; const gl = this.gl, V = this.va, P = s.P, r = s.w / 2; let o = 0;
    for (let i = n - 1; i >= 0; i--) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = P[a * 2] - P[b * 2], dy = P[a * 2 + 1] - P[b * 2 + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const d = i * s.step, e = 1 - i / (n - 1); let q = r * (e < 0.3 ? 0.08 + 0.92 * Math.sin(e / 0.3 * 1.5708) : 1) * (d < s.w ? 0.93 + 0.07 * d / s.w : 1); if (s.pulses) for (const p of s.pulses) { const z = (d - p.d) / (s.w * 0.8); if (z > -2 && z < 2) q *= 1 + 0.16 * p.k * Math.exp(-z * z * 2.5); }
      const nx = -dy * q, ny = dx * q, u = d / s.w; for (const v of [-1, 1]) { V[o++] = P[i * 2]; V[o++] = P[i * 2 + 1]; V[o++] = u; V[o++] = v; V[o++] = nx; V[o++] = ny; }
    }
    this.flush(); const { p, u } = this.ps, A = rgb(s.k[0]), B = rgb(s.k[1]); gl.useProgram(p); gl.bindVertexArray(this.vaoS); gl.bindBuffer(gl.ARRAY_BUFFER, this.bS); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V, 0, o); gl.uniform4fv(u.uCam, this.c4); gl.uniform1f(u.t, t % 1000); gl.uniform3fv(u.A, A); gl.uniform3fv(u.B, B); gl.uniform1i(u.pat, s.k[2]); gl.uniform1f(u.gone, s.gone || 0); gl.uniform1f(u.shield, s.shield || 0); gl.uniform1f(u.glow, s.boost || 0); gl.uniform1f(u.ulen, n * s.step / s.w); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tNoise); gl.uniform1i(u.uNoise, 0);
    const draw = (m, w, x, y) => { gl.uniform1i(u.mode, m); gl.uniform1f(u.wide, w); gl.uniform2f(u.off, x, y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2); };
    draw(1, 1.32, s.w * 0.2, s.w * 0.28); if (s.boost > 0.01) draw(2, 2.6, 0, 0); draw(0, 1, 0, 0); if (s.gone) return; this.face(s, t);
  }
  face(s, t) {
    const r = s.w / 2, c = Math.cos(s.a), q = Math.sin(s.a), at = (x, y) => [s.P[0] + (x * c - y * q) * r, s.P[1] + (x * q + y * c) * r], K = UNIT * r, k = s.k, h = this.headUV(k);
    const tg = Math.sin(t * 1.1 + (s.id || 0) * 2.3); if (tg > 0.72 && k[3] !== 5 && k[3] !== 6 && k[3] !== 14) { const z = Math.min(1, (tg - 0.72) * 8), [x, y] = at(1.3 + z * 0.5, 0); this.quad("tongue", x, y, r * 0.55, r * 0.34, s.a + Math.sin(t * 24) * 0.18); }
    this.flush(); this.quad(h, s.P[0], s.P[1], K, K, s.a); if (s.boost) this.quad(h, s.P[0], s.P[1], K, K, s.a, 1, 1, 1, s.boost * 0.25, 1); this.flush(this.tHead);
    if (k[4] === 7) this.quad("shades", s.P[0], s.P[1], K, K, s.a); else { const bl = s.blink == null ? 1 : s.blink, A = rgb(k[0]), lk = Math.max(-1, Math.min(1, s.look || 0)); for (const [x, y, z, sd] of eyesOf(k[4])) { const [X, Y] = at(x, y), R = z * r; this.quad("eye" + k[4], X, Y, R * bl, R, s.a); if (bl > 0.3) { const [a, b] = at(x + 0.13 * z * 2 * (1 - Math.abs(lk) * 0.4), y + lk * z * 0.42); this.quad("pup" + k[4], a, b, R * 0.86 * bl, R * 0.86, s.a); } if (k[4] === 1 || k[4] === 2) this.quad(k[4] === 2 && sd > 0 ? "lidm2" : "lid" + k[4], X, Y, R * bl, R, s.a, A[0] * 0.8, A[1] * 0.8, A[2] * 0.8); } }
    if (k[5]) { if (k[5] === 8) { const g = 0.8 + 0.2 * Math.sin(t * 3); this.quad("glow", ...at(-0.35, 0), r * 2.2, r * 2.2, 0, 1, 0.85, 0.35, 0.5 * g, 1); } if (k[5] === 28) this.quad("glow", ...at(-0.35, 0), r * 2.3, r * 2.3, 0, 0.6, 0.8, 1, 0.4 + 0.15 * Math.sin(t * 4), 1); if (k[5] === 13 || k[5] === 29) this.quad("glow", ...at(-0.8, 0), r * 2, r * 2, 0, 1, 0.4, 0.1, 0.4 + 0.2 * Math.sin(t * 19), 1); this.quad("hat" + k[5], s.P[0], s.P[1], K, K, s.a); }
    this.flush();
  }
  // ---- 알갱이 ----
  puff(o) { if (this.fx.length < 900) this.fx.push(Object.assign({ vx: 0, vy: 0, t: 0, life: 0.6, r: 1, g: 1, b: 1, a: 1, size: 8, grow: 0, drag: 2, rot: 0, vr: 0, add: 1, s: "glow" }, o)); }
  particles(dt) { const l = this.fx; for (let i = l.length - 1; i >= 0; i--) { const p = l[i]; p.t += dt; if (p.t >= p.life) { l[i] = l[l.length - 1]; l.pop(); continue; } const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; const z = p.size + p.grow * p.t, f = 1 - p.t / p.life; if (z > 0 && this.see(p.x, p.y, z)) this.quad(p.s, p.x, p.y, z, z, p.rot, p.r, p.g, p.b, p.a * f * (p.t < 0.05 ? p.t * 20 : 1), p.add); } }
  frame(sc, dt) { // 게임 화면 한 장
    if (this.lost) return; const gl = this.gl, t = this.t = sc.t; gl.viewport(0, 0, this.cv.width, this.cv.height); this.cam(sc.x, sc.y, sc.s, this.W, this.H); this.ground(t % 3600); this.decor(); if (sc.fest) this.festival(sc.fest, t); this.foods(sc.foods, t); for (const f of sc.fly) { const c = FC[f.h]; this.quad("glow", f.X, f.Y, f.R * 2.4, f.R * 2.4, 0, c[0], c[1], c[2], 0.6, 1); this.quad(f.k === 2 ? "gold" : "food" + f.h + f.id % 3, f.X, f.Y, f.R, f.R, 0); }
    for (const s of sc.snakes) this.snake(s, t); this.particles(dt); this.flush();
    for (const s of sc.snakes) if (s.name && !s.gone) { const uv = this.label(s.id, s.name, s.me ? "#ffe66b" : s.human ? "#8df6ff" : "#ffffff"), z = Math.max(58, Math.min(84, 54 + s.w * this.s * 0.2)) / this.s; this.quad(uv, s.P[0], s.P[1] - s.w * 0.98 - z * 0.25, z, z / 4, 0, 1, 1, 1, 0.95); } if (this.labDirty) { this.labDirty = false; this.upload(this.tLab, this.lc, false); } this.flush(this.tLab);
  }
  festival(f, t) { const k = Math.min(1, f.left) * Math.min(1, f.age * 2); if (!this.see(f.x, f.y, f.r * 1.4)) return; this.quad("glow", f.x, f.y, f.r * 1.5, f.r * 1.5, 0, 1, 0.72, 0.2, 0.4 * k, 1); this.quad("ring", f.x, f.y, f.r * 1.15, f.r * 1.15, 0, 1, 0.8, 0.3, 0.8 * k, 1); const w = t * 0.4 % 1; this.quad("ring", f.x, f.y, f.r * 1.15 * w, f.r * 1.15 * w, 0, 1, 0.85, 0.4, 0.6 * k * (1 - w), 1); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + t * 0.35; this.quad("star", f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r, 15, 15, a + t, 1, 0.85, 0.35, k, 0); } }
  // 스킨 미리보기: 뱀만 그려서 2D 캔버스로 옮겨요
  preview(ctx, sk, t, o = {}) {
    if (this.lost) return; const gl = this.gl, w = Math.min(ctx.canvas.width, this.cv.width), h = Math.min(ctx.canvas.height, this.cv.height), W = 26, len = o.len || 230, st = 4, n = len / st | 0, P = [], s = o.s || w / (len + 50); this.t = t;
    gl.enable(gl.SCISSOR_TEST); gl.viewport(0, 0, w, h); gl.scissor(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const wv = d => Math.sin(d * 0.034 + t * 3.2) * (o.amp == null ? 13 : o.amp) * Math.min(1, 0.45 + d / 90);
    for (let i = 0; i <= n; i++) P.push(-i * st, wv(i * st)); const sd = this.dpr; this.cam(-(len / 2) + (o.x == null ? 12 : o.x), 0, s, w, h);
    this.snake({ P, n: n + 1, step: st, w: W, a: Math.atan2(wv(0) - wv(6), 6) * 0.7, k: sk, boost: o.boost || 0, shield: 0, look: Math.sin(t * 0.9) * 0.6, blink: t % 3.4 < 0.12 ? 0.12 : 1, id: 1 }, t); if (o.boost) this.trailDemo(sk, t, len); this.flush(); this.dpr = sd;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.drawImage(this.cv, 0, this.cv.height - h, w, h, (ctx.canvas.width - w) / 2, (ctx.canvas.height - h) / 2, w, h); gl.disable(gl.SCISSOR_TEST);
  }
  trailDemo(sk, t, len) { for (let i = 0; i < 26; i++) { const f = (t * 0.9 + i / 26) % 1, a = i * 2.4, o = trailOf(sk, i, t); this.quad(o.s, -len * (0.25 + 0.75 * (i / 26)) - f * 26, Math.sin(a) * (13 + f * 16), o.z * (1 - f * 0.4), o.z * (1 - f * 0.4), a + t * 2, o.c[0], o.c[1], o.c[2], 1 - f, o.add); } }
}
const FC = FOODC.map(c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; });
export const foodRGB = h => FC[h];
export function trailOf(sk, i, t) { const A = rgb(sk[0]); switch (sk[6]) { case 1: return { s: "glow", z: 11, c: [1, 0.35 + (i % 3) * 0.2, 0.08], add: 1, vy: 1 }; case 2: return { s: "star", z: 5.5, c: i % 2 ? [1, 0.9, 0.4] : [1, 1, 1], add: 0 }; case 3: return { s: "dot", z: 5, c: FC[(i + (t * 8 | 0)) % 8], add: 0 }; case 4: return { s: "bubble", z: 7, c: [0.7, 0.95, 1], add: 0 }; case 6: return { s: "heart", z: 6.5, c: i % 2 ? [1, 0.35, 0.55] : [1, 0.72, 0.84], add: 0 }; case 7: return { s: "petal", z: 7, c: i % 2 ? [1, 0.72, 0.86] : [1, 0.93, 0.97], add: 0 }; case 8: return { s: "flake", z: 7, c: [0.88, 0.97, 1], add: 0 }; case 9: return { s: "smoke", z: 14, c: i % 2 ? [0.35, 0.33, 0.45] : [0.6, 0.58, 0.72], add: 0 }; case 10: return { s: "coin", z: 6, c: [1, 1, 1], add: 0 }; case 11: return { s: "note", z: 7, c: FC[i % 8], add: 0 }; case 12: return { s: "food" + (i % 2 ? sk[0] % 8 : i % 8) + "2", z: 6.5, c: [1, 1, 1], add: 0 }; case 13: return { s: "drop", z: 7, c: i % 2 ? [0.45, 0.8, 1] : [0.8, 0.95, 1], add: 0 }; case 14: return { s: "ember", z: 8, c: [1, 1, 1], add: 0 }; case 5: return { s: "bolt", z: 10, c: [0.65, 0.9, 1], add: 1 }; default: return { s: "glow", z: 9, c: [A[0] * 0.7 + 0.3, A[1] * 0.7 + 0.3, A[2] * 0.7 + 0.3], add: 1 }; } }

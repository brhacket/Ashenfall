import * as THREE from 'three';
import { ASHENFALL_CONFIG } from './ashenfall.config.js'; /* R31 slice tuning: all distances/config here */

/* ============================================================
   ASHENFALL — POP-UP BOOK DEMO (polished)
   Every detail is folded paper. Far away: only ink print on
   the page (0 draw calls). Near: paper pieces hinge up from
   their base edge, printed face up when flat, exactly like a
   real pop-up book opening around the player.
   ============================================================ */

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const wrapPI=a=>{let d=(a+Math.PI)%(Math.PI*2); if(d<0)d+=Math.PI*2; return d-Math.PI;};
const sstep=t=>{t=clamp(t,0,1); return t*t*(3-2*t);};
const easeOutBack=(t,c=1.35)=>{const u=t-1; return 1+(c+1)*u*u*u+c*u*u;};
function mulberry(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const _r=mulberry(20261225);
const rnd=(a=0,b=1)=>a+_r()*(b-a);

/* ---------- renderer / scene / camera ---------- */
const app=document.getElementById('app');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=false; /* R29: NO directional cast shadows — grounding is printed shapes */
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false; renderer.shadowMap.needsUpdate=true; /* Round16 opt: shadow map re-renders only when hero/folds/camera move */
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
app.appendChild(renderer.domElement);

const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xd98a4a,42,115); /* Round20 A: nearer fog blends page edge into sky */
const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,0.1,400);

const hemi=new THREE.HemisphereLight(0xffe0b8,0x4a3040,0.8); scene.add(hemi); /* R23 palette retints hemi */
const sun=new THREE.DirectionalLight(0xffb36b,2.5);
sun.position.set(-26,34,-14); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-58; sun.shadow.camera.right=58; sun.shadow.camera.top=58; sun.shadow.camera.bottom=-58;
sun.shadow.camera.far=150; sun.shadow.bias=-0.0005; sun.shadow.normalBias=0.03;
scene.add(sun);
const fill=new THREE.DirectionalLight(0x8fa3c9,0.5); fill.position.set(20,18,24); scene.add(fill);

/* ---------- page ground shape (curl + centre crease), shared everywhere ---------- */
function groundY(x,z){
  const r=Math.hypot(x,z);
  const t=sstep((r-50)/15);
  const curl=t*2.6*(r/65);
  const crease=-0.05*Math.exp(-(x*x)/2.2);
  return curl+crease;
}
const GY=0.02; // page surface offset

/* ---------- layout + print footprints (flat paper extent, metres) ---------- */
const FP={house:[3.2,3.8],tower:[2.6,6.6],cathedral:[16,11.5],windmill:[3.4,6.8],tree:[3.6,3.6],arch:[6.6,5.2],blocks:[3.4,2.6],ridge:[30,8.5]};
const LAYOUT=[];
function addLayout(type,x,z,ry=0,s=1,g=null){LAYOUT.push({type,x,z,ry,s,g});}
addLayout('cathedral',0,-40,0,1.25,'plaza');
addLayout('tower',-22,-30,0.4,1.15); addLayout('tower',23,-33,-0.3,1.0);
addLayout('tower',-30,6,0.9,1.3); addLayout('tower',29,14,-0.7,0.95);
addLayout('windmill',-19,-17,0.5,1.1,'hamlet');
const houseSpots=[[-9,-24],[9.5,-25],[-14,-8],[13,-10],[-8,4],[15,3],[-17,14],[9,16],[20,-20],[-21,-21],[4,-16],[-4,12],[18,24],[-15,26]];
houseSpots.forEach(([x,z],i)=>addLayout('house',x,z,rnd(-0.5,0.5)+(i%2?Math.PI:0),rnd(0.9,1.25)));
/* grouped pop-ups: clusters that rise as ONE mechanism, like a single
   folded sheet in a real pop-up book (driver = nearest member) */
addLayout('house',-10.5,-34.5,0.3,1.0,'plaza'); addLayout('house',10.5,-34.5,-0.2,1.05,'plaza');
addLayout('house',-6,-32,0.15,0.95,'plaza'); addLayout('house',7,-33,-0.1,1.0,'plaza');
addLayout('house',-29,-19,0.9,1.05,'hamlet'); addLayout('house',-24.5,-17.5,2.6,0.95,'hamlet');
addLayout('house',-28,-12,0.4,1.1,'hamlet'); addLayout('house',-23.8,-13.2,3.4,0.9,'hamlet');
addLayout('house',21,-4,-Math.PI/2+0.2,1.0,'market'); addLayout('house',24.5,-0.5,-Math.PI/2-0.15,0.95,'market');
addLayout('house',21.5,3.2,-Math.PI/2+0.35,1.1,'market'); addLayout('house',25,6,-Math.PI/2-0.3,0.9,'market');
addLayout('tree',-24,8,0.4,1.3,'grove'); addLayout('tree',-21,10.5,2.2,1.1,'grove'); addLayout('tree',-25.5,11.5,4.0,1.45,'grove');
addLayout('arch',-5.5,-14,0); addLayout('arch',6,8,Math.PI/2);
for(let i=0;i<16;i++){ const a=rnd(0,Math.PI*2), r=rnd(12,52); const x=Math.cos(a)*r, z=Math.sin(a)*r*0.85-4; if(Math.abs(x)<5&&z>-34) continue; addLayout('tree',x,z,rnd(0,6.3),rnd(0.9,1.5)); }
for(let i=0;i<7;i++) addLayout('blocks',rnd(-34,34),rnd(-30,30),rnd(0,6.3),rnd(0.9,1.3));
addLayout('ridge',-27,-53,0,0.95); addLayout('ridge',2,-55,0,1.05); addLayout('ridge',29,-53,0,0.9);
addLayout('ridge',-53,-14,Math.PI/2,1.0); addLayout('ridge',-53,16,Math.PI/2,0.9);

/* the world grows around the hero: buildings and trees scale UP so they
   read as buildings and trees next to a hand-sized knight (he stays
   exactly as he is). e.s drives visual size, ink prints and colliders
   alike, so everything stays consistent. Room toys (blocks, pencil,
   spool, ball) and the far ridge silhouettes keep their size. */
const TYPE_SCALE={house:1.45,tower:1.35,cathedral:1.2,windmill:1.3,tree:1.55,arch:1.3};
for(const e of LAYOUT){ const k=TYPE_SCALE[e.type]; if(k) e.s*=k; }

/* ============================================================
   PAPER-CUT CARDS — silhouettes painted procedurally on canvas:
   flat ink colour, stepped shading, ember misregistration ghost,
   bone-white backing card behind = the visible paper core edge.
   ============================================================ */
const INK='#33241f';
const TEXDIMS={house:[500,600],tower:[300,800],cathedral:[1000,700],windmill:[320,660],tree:[460,600],arch:[768,600],blocks:[680,520],ridge:[1200,320],ridgePale:[1200,380],blades:[512,512]};

function rotRect(p,cx,cy,w,h,a){
  const c=Math.cos(a),s=Math.sin(a),hw=w/2,hh=h/2;
  const pts=[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]].map(([x,y])=>[cx+x*c-y*s,cy+x*s+y*c]);
  p.moveTo(pts[0][0],pts[0][1]); for(let i=1;i<4;i++)p.lineTo(pts[i][0],pts[i][1]); p.closePath();
}
function tri(p,a,b,c){p.moveTo(a[0],a[1]);p.lineTo(b[0],b[1]);p.lineTo(c[0],c[1]);p.closePath();}
function poly(p,pts){p.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)p.lineTo(pts[i][0],pts[i][1]);p.closePath();}
function blockRects(W,H){
  const s=Math.min(W*0.34,H*0.46), by=H*0.97-s/2;
  return [
    {cx:W*0.27,cy:by,s,a:-0.09,col:'#b0523f',letter:'A'},
    {cx:W*0.705,cy:by,s,a:0.07,col:'#d9a441',letter:'B'},
    {cx:W*0.485,cy:by-s*0.94,s:s*0.92,a:0.04,col:'#5f738c',letter:'C'},
  ];
}
function shapePath(type,W,H){
  const p=new Path2D();
  switch(type){
    case 'house':
      p.rect(W*0.16,H*0.40,W*0.68,H*0.60);
      tri(p,[W*0.04,H*0.43],[W*0.5,H*0.05],[W*0.96,H*0.43]);
      p.rect(W*0.66,H*0.07,W*0.12,H*0.27);
      break;
    case 'tower':
      poly(p,[[W*0.30,H],[W*0.70,H],[W*0.655,H*0.32],[W*0.345,H*0.32]]);
      tri(p,[W*0.22,H*0.33],[W*0.5,H*0.05],[W*0.78,H*0.33]);
      p.arc(W*0.5,H*0.045,W*0.035,0,Math.PI*2);
      break;
    case 'cathedral':
      p.rect(W*0.24,H*0.46,W*0.52,H*0.54);
      tri(p,[W*0.20,H*0.47],[W*0.5,H*0.17],[W*0.80,H*0.47]);
      p.rect(W*0.06,H*0.20,W*0.15,H*0.80);
      tri(p,[W*0.035,H*0.21],[W*0.135,H*0.03],[W*0.235,H*0.21]);
      p.rect(W*0.79,H*0.20,W*0.15,H*0.80);
      tri(p,[W*0.765,H*0.21],[W*0.865,H*0.03],[W*0.965,H*0.21]);
      p.rect(W*0.485,H*0.095,W*0.03,H*0.085);
      p.rect(W*0.462,H*0.12,W*0.076,H*0.026);
      break;
    case 'windmill':
      poly(p,[[W*0.33,H],[W*0.67,H],[W*0.60,H*0.36],[W*0.40,H*0.36]]);
      poly(p,[[W*0.35,H*0.36],[W*0.65,H*0.36],[W*0.57,H*0.15],[W*0.43,H*0.15]]);
      p.arc(W*0.5,H*0.115,W*0.05,0,Math.PI*2);
      break;
    case 'tree':
      p.rect(W*0.455,H*0.60,W*0.09,H*0.40);
      for(const [cx,cy,r] of [[0.5,0.36,0.27],[0.27,0.50,0.185],[0.73,0.50,0.185],[0.5,0.17,0.175]]) p.arc(W*cx,H*cy,W*r,0,Math.PI*2);
      break;
    case 'arch':
      p.rect(W*0.05,H*0.32,W*0.17,H*0.68);
      p.rect(W*0.78,H*0.32,W*0.17,H*0.68);
      p.rect(W*0.01,H*0.15,W*0.98,H*0.19);
      tri(p,[W*0.01,H*0.15],[W*0.5,H*0.02],[W*0.99,H*0.15]);
      break;
    case 'blocks': for(const b of blockRects(W,H)) rotRect(p,b.cx,b.cy,b.s,b.s,b.a); break;
    case 'ridge': case 'ridgePale':
      poly(p,[[0,H],[0,H*0.66],[W*0.10,H*0.42],[W*0.20,H*0.60],[W*0.31,H*0.30],[W*0.42,H*0.55],[W*0.53,H*0.38],[W*0.64,H*0.58],[W*0.75,H*0.28],[W*0.86,H*0.52],[W*0.94,H*0.40],[W,H*0.55],[W,H]]);
      break;
    case 'blades': {
      const cx=W/2,cy=H/2;
      const pts=[[-0.02,-0.10],[0.16,-0.10],[0.22,-0.47],[0.0,-0.47]];
      for(let k=0;k<4;k++){
        const c=Math.cos(k*Math.PI/2),s=Math.sin(k*Math.PI/2);
        const rp=pts.map(([x,y])=>[cx+(x*c-y*s)*W, cy+(x*s+y*c)*W]);
        poly(p,rp);
      }
      p.arc(cx,cy,W*0.075,0,Math.PI*2);
      break;
    }
  }
  return p;
}

/* painter helpers (all drawing happens inside the silhouette clip) */
function fr(g,x,y,w,h,col){g.fillStyle=col;g.fillRect(x,y,w,h);}
function linesH(g,W,y0,y1,step,col,lw,x0=0,x1=W){g.strokeStyle=col;g.lineWidth=lw;g.beginPath();for(let y=y0;y<=y1;y+=step){g.moveTo(x0,y);g.lineTo(x1,y);}g.stroke();}
function linesV(g,H,x0,x1,step,col,lw,y0=0,y1=H){g.strokeStyle=col;g.lineWidth=lw;g.beginPath();for(let x=x0;x<=x1;x+=step){g.moveTo(x,y0);g.lineTo(x,y1);}g.stroke();}
function hatch(g,x,y,w,h,step,col,lw){g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.strokeStyle=col;g.lineWidth=lw;g.beginPath();const m=Math.max(w,h);for(let i=-m;i<m;i+=step){g.moveTo(x+i,y+h);g.lineTo(x+i+h*0.45,y);}g.stroke();g.restore();}
function shadeSteps(g,W,H){
  g.fillStyle='rgba(70,40,20,0.05)'; g.fillRect(W*0.80,0,W*0.20,H);
  g.fillStyle='rgba(70,40,20,0.06)'; g.fillRect(W*0.88,0,W*0.12,H);
  g.fillStyle='rgba(70,40,20,0.05)'; g.fillRect(0,H*0.88,W,H*0.12);
  g.fillStyle='rgba(255,244,214,0.10)'; g.fillRect(0,0,W*0.10,H);
}
function glowWin(g,x,y,w,h){
  g.beginPath(); g.moveTo(x,y+h); g.lineTo(x,y+h*0.25); g.lineTo(x+w/2,y); g.lineTo(x+w,y+h*0.25); g.lineTo(x+w,y+h); g.closePath();
  g.fillStyle='#ffb84d'; g.fill();
  g.fillStyle='#ffd98f'; g.fillRect(x+w*0.15,y+h*0.32,w*0.3,h*0.38);
  g.strokeStyle=INK; g.lineWidth=Math.max(2,w*0.09); g.stroke();
  g.beginPath(); g.moveTo(x+w/2,y+h*0.14); g.lineTo(x+w/2,y+h); g.moveTo(x,y+h*0.56); g.lineTo(x+w,y+h*0.56); g.stroke();
}
function doorArch(g,cx,baseY,w,h){
  g.beginPath();
  g.moveTo(cx-w/2,baseY); g.lineTo(cx-w/2,baseY-h+w/2);
  g.arc(cx,baseY-h+w/2,w/2,Math.PI,0);
  g.lineTo(cx+w/2,baseY); g.closePath();
  g.fillStyle='#38261f'; g.fill();
  g.strokeStyle=INK; g.lineWidth=Math.max(2,w*0.07); g.stroke();
  g.beginPath(); g.moveTo(cx,baseY-h+w/2); g.lineTo(cx,baseY); g.stroke();
  g.fillStyle='#c9a86a';
  g.beginPath(); g.arc(cx-w*0.14,baseY-h*0.45,w*0.045,0,Math.PI*2); g.arc(cx+w*0.14,baseY-h*0.45,w*0.045,0,Math.PI*2); g.fill();
}
function paintGrain(g,W,H,seed,n=700){
  const R=mulberry(seed);
  for(let i=0;i<n;i++){
    g.fillStyle=R()<0.5?'rgba(60,40,20,0.05)':'rgba(255,250,235,0.05)';
    g.fillRect(R()*W,R()*H,R()*W*0.03+2,1.3);
  }
}

const PAINTERS={
house(g,W,H){
  fr(g,0,0,W,H,'#ead9b8');
  fr(g,0,0,W,H*0.44,'#a8473a');
  linesH(g,W,H*0.07,H*0.42,H*0.075,'rgba(51,36,31,0.28)',3);
  hatch(g,0,0,W,H*0.44,W*0.09,'rgba(51,36,31,0.16)',2.5);
  fr(g,W*0.66,0,W*0.12,H*0.34,'rgba(51,36,31,0.18)');
  linesV(g,H,W*0.30,W*0.70,W*0.20,'rgba(51,36,31,0.45)',W*0.014,H*0.44,H);
  linesH(g,W,H*0.60,H*0.80,H*0.20,'rgba(51,36,31,0.45)',W*0.014,W*0.16,W*0.84);
  fr(g,0,H*0.90,W,H*0.10,'#8f7c5c');
  doorArch(g,W*0.5,H,W*0.17,H*0.34);
  glowWin(g,W*0.245,H*0.52,W*0.11,H*0.17);
  glowWin(g,W*0.645,H*0.52,W*0.11,H*0.17);
  shadeSteps(g,W,H);
},
tower(g,W,H){
  fr(g,0,0,W,H,'#647b96');
  linesH(g,W,H*0.36,H,H*0.085,'rgba(51,36,31,0.28)',2.5);
  fr(g,0,0,W,H*0.34,'#4a3550');
  linesH(g,W,H*0.06,H*0.32,H*0.07,'rgba(230,205,170,0.25)',2.5);
  hatch(g,0,0,W,H*0.34,W*0.12,'rgba(0,0,0,0.20)',2.5);
  fr(g,0,H*0.30,W,H*0.045,'#3d2c46');
  glowWin(g,W*0.46,H*0.40,W*0.08,H*0.13);
  glowWin(g,W*0.46,H*0.60,W*0.08,H*0.11);
  doorArch(g,W*0.5,H,W*0.16,H*0.26);
  shadeSteps(g,W,H);
},
cathedral(g,W,H){
  fr(g,0,0,W,H,'#5f738c');
  linesH(g,W,H*0.24,H,H*0.07,'rgba(51,36,31,0.16)',3);
  fr(g,0,0,W,H*0.20,'#4a3550');
  g.fillStyle='#4a3550';
  for(const t of [[[0.20,0.47],[0.5,0.17],[0.80,0.47]],[[0.035,0.21],[0.135,0.03],[0.235,0.21]],[[0.765,0.21],[0.865,0.03],[0.965,0.21]]]){
    g.beginPath(); g.moveTo(t[0][0]*W,t[0][1]*H); g.lineTo(t[1][0]*W,t[1][1]*H); g.lineTo(t[2][0]*W,t[2][1]*H); g.closePath(); g.fill();
  }
  hatch(g,0,0,W,H*0.22,W*0.05,'rgba(230,205,170,0.20)',3);
  // rose window
  const rx=W*0.5,ry=H*0.335,rr=W*0.072;
  g.fillStyle='#ffb84d'; g.beginPath(); g.arc(rx,ry,rr,0,Math.PI*2); g.fill();
  g.strokeStyle=INK; g.lineWidth=W*0.016; g.stroke();
  g.lineWidth=W*0.010; g.beginPath();
  for(let i=0;i<8;i++){const a=i*Math.PI/4; g.moveTo(rx,ry); g.lineTo(rx+Math.cos(a)*rr,ry+Math.sin(a)*rr);}
  g.stroke();
  g.fillStyle='#7a3b5e'; g.beginPath(); g.arc(rx,ry,rr*0.38,0,Math.PI*2); g.fill(); g.stroke();
  glowWin(g,W*0.325,H*0.52,W*0.07,H*0.30);
  glowWin(g,W*0.605,H*0.52,W*0.07,H*0.30);
  glowWin(g,W*0.105,H*0.38,W*0.05,H*0.12);
  glowWin(g,W*0.835,H*0.38,W*0.05,H*0.12);
  fr(g,W*0.235,H*0.47,W*0.03,H*0.53,'rgba(51,36,31,0.22)');
  fr(g,W*0.735,H*0.47,W*0.03,H*0.53,'rgba(51,36,31,0.22)');
  doorArch(g,W*0.5,H,W*0.13,H*0.30);
  shadeSteps(g,W,H);
},
windmill(g,W,H){
  fr(g,0,0,W,H,'#e6d3ac');
  fr(g,0,0,W,H*0.37,'#6e4a3a');
  linesV(g,H*0.37,W*0.18,W*0.82,W*0.09,'rgba(51,36,31,0.35)',3,0,H*0.37);
  fr(g,0,H*0.325,W,H*0.045,'#38261f');
  // little round window in the cap
  g.fillStyle='#ffb84d'; g.beginPath(); g.arc(W*0.5,H*0.235,W*0.055,0,Math.PI*2); g.fill();
  g.strokeStyle=INK; g.lineWidth=3; g.stroke();
  linesV(g,H,W*0.44,W*0.56,W*0.06,'rgba(51,36,31,0.35)',3,H*0.37,H);
  linesH(g,W,H*0.60,H*0.80,H*0.20,'rgba(51,36,31,0.35)',3,W*0.36,W*0.64);
  glowWin(g,W*0.44,H*0.50,W*0.12,H*0.16);
  doorArch(g,W*0.5,H,W*0.18,H*0.24);
  shadeSteps(g,W,H);
},
tree(g,W,H){
  fr(g,0,0,W,H,'#6a7d46');
  const blob=(x,y,r,col)=>{g.fillStyle=col;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
  blob(W*0.38,H*0.30,W*0.20,'#7d8f52');
  blob(W*0.62,H*0.42,W*0.17,'#7d8f52');
  blob(W*0.55,H*0.56,W*0.22,'#5c6e3e');
  blob(W*0.30,H*0.54,W*0.15,'#5c6e3e');
  const R=mulberry(99);
  g.strokeStyle='rgba(38,52,26,0.38)'; g.lineWidth=2.5;
  for(let i=0;i<110;i++){const x=R()*W,y=R()*H*0.62;g.beginPath();g.arc(x,y,3+R()*7,R()*3,R()*3+1.6);g.stroke();}
  g.fillStyle='#d95f26';
  for(let i=0;i<11;i++){g.beginPath();g.arc(R()*W,H*0.10+R()*H*0.5,W*0.013,0,Math.PI*2);g.fill();}
  fr(g,W*0.455,H*0.58,W*0.09,H*0.42,'#8a6642');
  linesV(g,H,W*0.475,W*0.525,W*0.025,'rgba(51,36,31,0.4)',2.5,H*0.58,H);
  shadeSteps(g,W,H);
},
arch(g,W,H){
  fr(g,0,0,W,H,'#647b96');
  linesH(g,W,H*0.16,H,H*0.11,'rgba(51,36,31,0.25)',3);
  linesV(g,H,W*0.06,W*0.94,W*0.13,'rgba(51,36,31,0.16)',2.5,H*0.15,H);
  g.fillStyle='#c98f3a';
  g.beginPath(); g.moveTo(W*0.01,H*0.15); g.lineTo(W*0.5,H*0.02); g.lineTo(W*0.99,H*0.15); g.closePath(); g.fill();
  fr(g,0,H*0.26,W,H*0.06,'rgba(51,36,31,0.30)');
  fr(g,W*0.05,H*0.30,W*0.17,H*0.05,'#3d2c46');
  fr(g,W*0.78,H*0.30,W*0.17,H*0.05,'#3d2c46');
  fr(g,W*0.47,H*0.15,W*0.06,H*0.14,'#546a82');
  const R=mulberry(7);
  g.strokeStyle='rgba(90,110,62,0.55)'; g.lineWidth=3;
  for(let i=0;i<40;i++){const x=(R()<0.5?W*0.05+R()*W*0.17:W*0.78+R()*W*0.17),y=H*0.62+R()*H*0.38;g.beginPath();g.arc(x,y,3+R()*6,0,4);g.stroke();}
  shadeSteps(g,W,H);
},
blocks(g,W,H){
  for(const b of blockRects(W,H)){
    g.save(); g.translate(b.cx,b.cy); g.rotate(b.a);
    fr(g,-b.s/2,-b.s/2,b.s,b.s,b.col);
    fr(g,-b.s/2,-b.s/2,b.s,b.s*0.22,'rgba(255,255,255,0.20)');
    fr(g,b.s*0.30,-b.s/2,b.s*0.20,b.s,'rgba(0,0,0,0.12)');
    g.strokeStyle='rgba(242,231,205,0.85)'; g.lineWidth=4; g.strokeRect(-b.s*0.36,-b.s*0.36,b.s*0.72,b.s*0.72);
    g.fillStyle='#f2e7cd'; g.font=`bold ${b.s*0.52}px Georgia,serif`; g.textAlign='center'; g.textBaseline='middle';
    g.fillText(b.letter,0,b.s*0.03);
    g.restore();
  }
  shadeSteps(g,W,H);
},
ridge(g,W,H){
  fr(g,0,0,W,H,'#574162');
  g.fillStyle='rgba(255,244,214,0.10)';
  for(const t of [[[0.10,0.42],[0.20,0.60],[0.10,0.66]],[[0.31,0.30],[0.42,0.55],[0.31,0.62]],[[0.53,0.38],[0.64,0.58],[0.53,0.62]],[[0.75,0.28],[0.86,0.52],[0.75,0.58]]]){
    g.beginPath(); g.moveTo(t[0][0]*W,t[0][1]*H); g.lineTo(t[1][0]*W,t[1][1]*H); g.lineTo(t[2][0]*W,t[2][1]*H); g.closePath(); g.fill();
  }
  hatch(g,0,H*0.3,W,H*0.7,W*0.045,'rgba(230,205,170,0.13)',3);
  g.fillStyle='#e8dcc0';
  for(const [px,py] of [[0.10,0.42],[0.31,0.30],[0.53,0.38],[0.75,0.28],[0.94,0.40]]){
    g.beginPath(); g.moveTo(px*W,py*H); g.lineTo((px+0.04)*W,(py+0.10)*H); g.lineTo((px-0.04)*W,(py+0.10)*H); g.closePath(); g.fill();
  }
  // tiny tower on the tall peak
  fr(g,W*0.299,H*0.20,W*0.022,H*0.11,'#3a2c46');
  g.fillStyle='#3a2c46'; g.beginPath(); g.moveTo(W*0.29,H*0.20); g.lineTo(W*0.31,H*0.13); g.lineTo(W*0.33,H*0.20); g.closePath(); g.fill();
  const R=mulberry(31);
  g.fillStyle='#2e4034';
  for(let x=W*0.02;x<W;x+=W*0.028){const h=H*(0.05+R()*0.06);g.beginPath();g.moveTo(x,H*0.99);g.lineTo(x+W*0.008,H*0.99-h);g.lineTo(x+W*0.016,H*0.99);g.closePath();g.fill();}
  shadeSteps(g,W,H);
},
ridgePale(g,W,H){
  fr(g,0,0,W,H,'#9a7f6e');
  hatch(g,0,H*0.3,W,H*0.7,W*0.05,'rgba(255,244,214,0.12)',3);
  g.fillStyle='#d8c8ae';
  for(const [px,py] of [[0.10,0.42],[0.31,0.30],[0.53,0.38],[0.75,0.28],[0.94,0.40]]){
    g.beginPath(); g.moveTo(px*W,py*H); g.lineTo((px+0.04)*W,(py+0.10)*H); g.lineTo((px-0.04)*W,(py+0.10)*H); g.closePath(); g.fill();
  }
},
blades(g,W,H){
  fr(g,0,0,W,H,'#e8dcc0');
  const cx=W/2,cy=H/2;
  g.strokeStyle='rgba(51,36,31,0.55)'; g.lineWidth=W*0.014;
  for(let k=0;k<4;k++){
    const a=k*Math.PI/2+0.35;
    g.beginPath(); g.moveTo(cx,cy); g.lineTo(cx+Math.cos(a)*W*0.46,cy+Math.sin(a)*W*0.46); g.stroke();
    g.beginPath(); g.moveTo(cx,cy); g.lineTo(cx+Math.cos(a+Math.PI/2)*W*0.46,cy+Math.sin(a+Math.PI/2)*W*0.46); g.stroke();
  }
  g.fillStyle='#33241f'; g.beginPath(); g.arc(cx,cy,W*0.075,0,Math.PI*2); g.fill();
  g.fillStyle='#c9a86a'; g.beginPath(); g.arc(cx,cy,W*0.028,0,Math.PI*2); g.fill();
},
};

const SETS={};
function cardSet(type){
  if(SETS[type])return SETS[type];
  const [W,H]=TEXDIMS[type];
  const path=shapePath(type,W,H);
  const mk=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return [c,c.getContext('2d')];};
  const [fc,fg]=mk();
  // ember misregistration ghost behind the print
  fg.save(); fg.translate(W*0.006,H*0.004); fg.fillStyle='rgba(217,95,38,0.45)'; fg.fill(path); fg.restore();
  fg.save(); fg.clip(path); PAINTERS[type](fg,W,H); paintGrain(fg,W,H,W*7+H*13,500); fg.restore();
  fg.lineJoin='round'; fg.strokeStyle=INK; fg.lineWidth=Math.max(3,W*0.013); fg.stroke(path);
  const [bc,bg]=mk();
  bg.fillStyle='#eadfc6'; bg.fill(path);
  bg.lineJoin='round'; bg.strokeStyle='rgba(51,36,31,0.35)'; bg.lineWidth=Math.max(2,W*0.009); bg.stroke(path);
  paintGrain(bg,W,H,W*3+H*29,300);
  const frontTex=new THREE.CanvasTexture(fc); frontTex.colorSpace=THREE.SRGBColorSpace; frontTex.anisotropy=4;
  const backTex=new THREE.CanvasTexture(bc); backTex.colorSpace=THREE.SRGBColorSpace; backTex.anisotropy=4;
  const matF=new THREE.MeshStandardMaterial({map:frontTex,alphaTest:0.45,side:THREE.DoubleSide,roughness:0.94,metalness:0});
  const matB=new THREE.MeshStandardMaterial({map:backTex,alphaTest:0.45,side:THREE.DoubleSide,roughness:0.96,metalness:0});
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:frontTex,alphaTest:0.45,side:THREE.DoubleSide});
  return SETS[type]={matF,matB,depth};
}

/* ---------- the printed page (far-away buildings are just ink) ---------- */
const PAGE=130, PS=2048;
const pageCanvas=document.createElement('canvas'); pageCanvas.width=pageCanvas.height=PS;
const pg=pageCanvas.getContext('2d');
const baseImg=new Image(); baseImg.src='/page-paper.jpg';
function drawPage(){
  const g=pg,S=PS;
  if(baseImg.complete&&baseImg.naturalWidth){ g.drawImage(baseImg,0,0,S,S); }
  else{
    g.fillStyle='#ead9b8'; g.fillRect(0,0,S,S);
    const R=mulberry(777);
    for(let i=0;i<9000;i++){ g.fillStyle=R()<0.5?'rgba(120,90,50,0.05)':'rgba(255,250,235,0.06)'; g.fillRect(R()*S,R()*S,R()*22+4,1.4); }
  }
  g.fillStyle='rgba(214,164,96,0.08)'; g.fillRect(0,0,S,S);
  // streets
  g.strokeStyle='rgba(146,110,64,0.35)'; g.lineWidth=26; g.lineCap='round';
  g.beginPath(); g.moveTo(S*0.5,S*0.97); g.quadraticCurveTo(S*0.47,S*0.6,S*0.5,S*0.2); g.stroke();
  g.lineWidth=18; g.beginPath(); g.moveTo(S*0.08,S*0.55); g.quadraticCurveTo(S*0.5,S*0.62,S*0.92,S*0.48); g.stroke();
  // cathedral plaza
  g.fillStyle='rgba(146,110,64,0.22)';
  g.beginPath(); g.ellipse(S*0.5,S*0.265,S*0.055,S*0.035,0,0,Math.PI*2); g.fill();
  // centre crease of the open book
  const grad=g.createLinearGradient(S/2-26,0,S/2+26,0);
  grad.addColorStop(0,'rgba(90,64,32,0)'); grad.addColorStop(0.5,'rgba(90,64,32,0.4)'); grad.addColorStop(1,'rgba(90,64,32,0)');
  g.fillStyle=grad; g.fillRect(S/2-26,0,52,S);
  // ink prints exactly under each building's flat folded footprint
  const px=x=>(x+PAGE/2)/PAGE*S, py=z=>(z+PAGE/2)/PAGE*S, sc=S/PAGE;
  for(const e of LAYOUT){
    const [fw,fh]=FP[e.type]; const [TW,TH]=TEXDIMS[e.type];
    const path=shapePath(e.type,TW,TH);
    g.save(); g.translate(px(e.x),py(e.z)); g.rotate(-e.ry); g.scale(sc*e.s,sc*e.s);
    g.translate(-fw/2,-fh); g.scale(fw/TW,fh/TH);
    g.fillStyle='rgba(90,64,32,0.20)'; g.save(); g.translate(3,5); g.fill(path); g.restore();
    g.fillStyle='rgba(110,80,44,0.32)'; g.fill(path);
    g.strokeStyle='rgba(90,64,32,0.38)'; g.lineWidth=5; g.lineJoin='round'; g.stroke(path);
    g.restore();
  }
  // book-plate border frame
  g.strokeStyle='rgba(90,64,32,0.5)'; g.lineWidth=5; g.strokeRect(46,46,S-92,S-92);
  g.strokeStyle='rgba(90,64,32,0.28)'; g.lineWidth=2; g.strokeRect(64,64,S-128,S-128);
}
drawPage();
const pageTex=new THREE.CanvasTexture(pageCanvas);
pageTex.colorSpace=THREE.SRGBColorSpace; pageTex.anisotropy=renderer.capabilities.getMaxAnisotropy();
baseImg.onload=()=>{drawPage(); pageTex.needsUpdate=true;};

/* book cover sheet + curled page (Round21: cover is a flat sheet, was a box) */
const bookCoverGeo=new THREE.PlaneGeometry(136,136); bookCoverGeo.rotateX(-Math.PI/2);
const bookCover=new THREE.Mesh(bookCoverGeo,new THREE.MeshStandardMaterial({color:0x4a2c3a,roughness:0.9}));
bookCover.position.y=-0.07; bookCover.receiveShadow=true; scene.add(bookCover);

const pageGeo=new THREE.PlaneGeometry(PAGE,PAGE,56,56);
pageGeo.rotateX(-Math.PI/2);
{
  const pos=pageGeo.attributes.position;
  for(let i=0;i<pos.count;i++) pos.setY(i,groundY(pos.getX(i),pos.getZ(i))+GY);
  pageGeo.computeVertexNormals();
}
const pageBumpC=document.createElement('canvas'); pageBumpC.width=pageBumpC.height=256;
{ const g=pageBumpC.getContext('2d'); g.fillStyle='#808080'; g.fillRect(0,0,256,256); const R=mulberry(99);
  for(let i=0;i<3200;i++){ const v=110+Math.floor(R()*90); g.fillStyle=`rgb(${v},${v},${v})`; g.fillRect(R()*256,R()*256,2+R()*10,1.5); } }
const pageBump=new THREE.CanvasTexture(pageBumpC); pageBump.wrapS=pageBump.wrapT=THREE.RepeatWrapping; pageBump.repeat.set(48,48);
const page=new THREE.Mesh(pageGeo,new THREE.MeshStandardMaterial({map:pageTex,roughness:0.95,bumpMap:pageBump,bumpScale:0.3}));
page.receiveShadow=true; scene.add(page);

/* ---------- paper-layer sky dome (the book's backdrop page) ----------
   Banded cut-paper layers with wobbly hand-cut edges and a soft shadow
   under every edge, a misregistered paper sun, flat clouds and birds —
   the sky shares the world's ink palette and parallaxes with the book. */
function makeSkyTextureNew(pal){
  /* R22 sky B-side (user-picked RESEARCHED printed-backdrop direction):
     soft painted dawn wash — bright horizon band left "unpainted" cream,
     sprayed soft wisps, PALE printed ridge low on the horizon, fog-cream
     below. No painted sun/clouds: those are separate cut-out layers in
     front (sun card below, cloud planes) — the real pop-up-book method. */
  const W=2048,H=1024,c=document.createElement('canvas');c.width=W;c.height=H;
  const g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,0,H);
  for(const st of pal.stops) gr.addColorStop(st[0],st[1]); /* R23 palette stops */
  g.fillStyle=gr; g.fillRect(0,0,W,H);
  const R=mulberry(77);
  for(let i=0;i<120;i++){ const y=R()*H*0.26; g.fillStyle='rgba(240,220,190,'+(0.15+R()*0.4).toFixed(2)+')'; const sz=1+R()*2; g.fillRect(R()*W,y,sz,sz); }
  /* unpainted bright glow around the sun card azimuth (u~0.19) */
  for(const off of [-W,0,W]){
    const gx=W*0.19+off, gy=H*0.44;
    const halo=g.createRadialGradient(gx,gy,10,gx,gy,430);
    halo.addColorStop(0,'rgba('+pal.glow+',0.85)'); halo.addColorStop(0.55,'rgba('+pal.glow+',0.35)'); halo.addColorStop(1,'rgba('+pal.glow+',0)');
    g.fillStyle=halo; g.beginPath(); g.arc(gx,gy,430,0,Math.PI*2); g.fill();
  }
  /* sprayed soft cloud wisps: wide low-alpha ellipses, shadow-blurred */
  g.shadowColor='rgba('+pal.glow+',0.85)'; g.shadowBlur=24;
  const R5=mulberry(31);
  for(let i=0;i<130;i++){
    const x=R5()*W, y=H*(0.28+R5()*0.24), rx=90+R5()*260, ry=6+R5()*16;
    const warm=R5()<0.6;
    g.fillStyle=warm?('rgba('+pal.wispWarm+','+(0.04+R5()*0.07).toFixed(3)+')'):('rgba('+pal.wispCool+','+(0.04+R5()*0.06).toFixed(3)+')');
    g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2); g.fill();
  }
  g.shadowBlur=0;
  /* pale printed ridge silhouettes on the horizon (far = paler), softened
     by triple-draw at small offsets. No stroke lines. */
  function ridge(base,peaks,col){
    g.fillStyle=col;
    for(const dy of [-3,0,3]){
      g.beginPath(); g.moveTo(-4,base+dy);
      peaks.forEach((pk,i)=>{ g.lineTo((i+0.5)/peaks.length*W, base-pk+dy); g.lineTo((i+1)/peaks.length*W, base-peaks[(i+1)%peaks.length]*0.4+dy); });
      g.lineTo(W+4,base+dy); g.closePath(); g.fill();
    }
  }
  ridge(H*0.505,[26,44,30,52,34,46,28,40],pal.ridgeFar);
  ridge(H*0.515,[14,24,18,28,16,22,15,20],pal.ridgeNear);
  paintGrain(g,W,H,4242,2600);
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; return tex;
}
const RISO_PAL={name:'RISO', fog:0xe0bda9, cover:0x1f4a52, hemiSky:0xbcd8d8, hemiGround:0x6b4a44, sunTint:0xe8c898,
  stops:[[0,'#435060'],[0.17,'#435060'],[0.18,'#2e7f8a'],[0.33,'#2e7f8a'],[0.34,'#e07840'],[0.46,'#e07840'],[0.47,'#e8b64c'],[0.50,'#e8b64c'],[0.51,'#eac9bd'],[0.65,'#dcb09c'],[1,'#b98a72']],
  glow:'238,201,189', wispWarm:'247,227,188', wispCool:'80,150,150', ridgeFar:'rgba(120,150,150,0.22)', ridgeNear:'rgba(90,120,125,0.22)'};
const risoTex=makeSkyTextureNew(RISO_PAL); risoTex.mapping=THREE.EquirectangularReflectionMapping;
/* R24->R25 ground styles (user rule: ALWAYS A/B — all researched options built,
   B cycles; Riso env stays locked above). All flat planes/textures only. */
function speckle(g,S,R,n,cols,a0,a1,sz){
  for(let i=0;i<n;i++){ g.fillStyle=cols[(R()*cols.length)|0]; g.globalAlpha=a0+R()*(a1-a0);
    const z=1+R()*sz; g.fillRect(R()*S,R()*S,z,z); }
  g.globalAlpha=1;
}
function wornPath(g,S,R,wMain){
  const pts=[]; for(let y=S;y>=-64;y-=128) pts.push([S*0.5+Math.sin(y*0.004)*90+(R()-0.5)*36, y]);
  g.lineJoin='round'; g.lineCap='round';
  g.strokeStyle='rgba(240,220,196,0.30)'; g.lineWidth=wMain*1.7;
  g.beginPath(); pts.forEach((pt,i)=> i?g.lineTo(pt[0],pt[1]):g.moveTo(pt[0],pt[1])); g.stroke();
  g.strokeStyle='rgba(242,224,200,0.80)'; g.lineWidth=wMain;
  g.beginPath(); pts.forEach((pt,i)=> i?g.lineTo(pt[0],pt[1]):g.moveTo(pt[0],pt[1])); g.stroke();
}
function groundPrintedTex(soft){ /* V1 PRINTED: the page itself is the illustrated ground (soft=R27 edge fix) */
  const S=2048,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(2024);
  g.fillStyle='#d6bc9f'; g.fillRect(0,0,S,S); /* R26 mid-value */
  const cols=['rgba(127,168,160,0.55)','rgba(147,165,138,0.55)','rgba(95,133,119,0.50)','rgba(220,184,126,0.40)','rgba(79,125,122,0.45)'];
  if(soft){ g.shadowColor='rgba(120,150,140,0.9)'; g.shadowBlur=28; } /* R27: feathered field edges */
  for(let i=0;i<(soft?34:26);i++){
    const cx=R()*S, cy=R()*S;
    const r=soft?120+R()*380:180+R()*520, n=soft?16+((R()*6)|0):8+((R()*3)|0);
    g.fillStyle=cols[(R()*cols.length)|0]; g.beginPath();
    const pts=[];
    for(let k=0;k<n;k++){ const a=k/n*Math.PI*2, rr=r*(0.62+((k*37)%10)/10*0.5);
      pts.push([cx+Math.cos(a)*rr, cy+Math.sin(a)*rr*0.72]); }
    if(soft){ /* smooth closed curve through midpoints — no straight chords */
      g.moveTo((pts[0][0]+pts[n-1][0])/2,(pts[0][1]+pts[n-1][1])/2);
      for(let k=0;k<n;k++){ const pt=pts[k], nx=pts[(k+1)%n];
        g.quadraticCurveTo(pt[0],pt[1],(pt[0]+nx[0])/2,(pt[1]+nx[1])/2); }
    } else { pts.forEach((pt,k)=> k?g.lineTo(pt[0],pt[1]):g.moveTo(pt[0],pt[1])); }
    g.closePath(); g.fill();
  }
  g.shadowBlur=0;
  wornPath(g,S,R,110);
  speckle(g,S,R,5000,['#33504a','#7a5a3c','#5f8577'],0.05,0.14,3);
  if(soft) speckle(g,S,R,3500,['#33504a','#e6ebd2'],0.08,0.20,2.5); /* R27 riso grain break-up */
  g.fillStyle='rgba(52,76,68,0.30)'; g.fillRect(0,0,S,S); /* R26 value-normalize: kill the glare field */
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function groundPlainTex(){ /* quiet bisque paper under the torn patches */
  const S=1024,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(515);
  g.fillStyle='#b7a07e'; g.fillRect(0,0,S,S); /* R26 mid-value */
  g.shadowColor='rgba(220,190,160,0.8)'; g.shadowBlur=30;
  for(let i=0;i<60;i++){ g.fillStyle='rgba(214,178,148,'+(0.05+R()*0.08).toFixed(3)+')';
    g.beginPath(); g.ellipse(R()*S,R()*S,60+R()*200,24+R()*70,R()*3,0,Math.PI*2); g.fill(); }
  g.shadowBlur=0;
  speckle(g,S,R,1600,['#8a6a4c','#5f8577'],0.04,0.10,2.5);
  g.fillStyle='rgba(64,54,40,0.22)'; g.fillRect(0,0,S,S); /* R26 value-normalize */
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function groundMottledTex(){ /* V3 MOTTLED: dyed-paper field, layered washes + drybrush speckle */
  const S=2048,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(808);
  g.fillStyle='#6f8a72'; g.fillRect(0,0,S,S); /* R26 mid-value */
  g.shadowColor='rgba(120,150,125,0.9)'; g.shadowBlur=32;
  const cols=['82,108,90','148,170,145','110,132,112','62,88,76'];
  for(let i=0;i<700;i++){ const col=cols[(R()*cols.length)|0];
    g.fillStyle='rgba('+col+','+(0.05+R()*0.10).toFixed(3)+')';
    g.beginPath(); g.ellipse(R()*S,R()*S,40+R()*220,20+R()*90,R()*3,0,Math.PI*2); g.fill(); }
  g.shadowBlur=0;
  wornPath(g,S,R,130);
  speckle(g,S,R,5200,['#e6ebd2','#2c4438','#c9b183'],0.06,0.16,3);
  g.fillStyle='rgba(38,58,48,0.20)'; g.fillRect(0,0,S,S); /* R26 value-normalize */
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function groundBandsTex(){ /* V4 BANDS: receding tone ladder with torn wavy boundaries */
  const S=2048,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(909);
  const gr=g.createLinearGradient(0,0,0,S);
  gr.addColorStop(0,'#b7c8ab'); gr.addColorStop(0.28,'#93ac8b'); gr.addColorStop(0.52,'#74936f'); gr.addColorStop(0.76,'#5b7a5c'); gr.addColorStop(1,'#435c49'); /* R26 mid-value */
  g.fillStyle=gr; g.fillRect(0,0,S,S);
  for(const by of [0.28,0.52,0.76]){
    const y0=by*S, pts=[]; for(let x=-32;x<=S+32;x+=86) pts.push([x,y0+Math.sin(x*0.011+by*20)*9+(R()-0.5)*7]);
    g.strokeStyle='rgba(40,60,50,0.16)'; g.lineWidth=10;
    g.beginPath(); pts.forEach((pt,i)=> i?g.lineTo(pt[0],pt[1]+6):g.moveTo(pt[0],pt[1]+6)); g.stroke();
    g.strokeStyle='rgba(250,244,230,0.55)'; g.lineWidth=4;
    g.beginPath(); pts.forEach((pt,i)=> i?g.lineTo(pt[0],pt[1]):g.moveTo(pt[0],pt[1])); g.stroke();
  }
  g.shadowColor='rgba(214,190,160,0.9)'; g.shadowBlur=70;
  g.fillStyle='rgba(214,190,160,0.22)'; g.fillRect(S*0.44,0,S*0.12,S);
  g.shadowBlur=0;
  speckle(g,S,R,3800,['#33504a','#e6ebd2','#7a5a3c'],0.04,0.11,2.5);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function tornPatchTex(fill,seed){ /* torn paper scrap: jagged blob, white-core torn edge, fibre speckle */
  const S=256,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(seed), pts=[], n=14;
  for(let k=0;k<n;k++){ const a=k/n*Math.PI*2, rr=72+R()*44; pts.push([128+Math.cos(a)*rr,128+Math.sin(a)*rr]); }
  g.beginPath();
  pts.forEach((pt,i)=>{ const nx=pts[(i+1)%n];
    i?g.quadraticCurveTo(pt[0],pt[1],(pt[0]+nx[0])/2,(pt[1]+nx[1])/2):g.moveTo((pt[0]+nx[0])/2,(pt[1]+nx[1])/2); });
  g.closePath();
  g.fillStyle=fill; g.fill();
  g.strokeStyle='rgba(250,244,230,0.95)'; g.lineWidth=7; g.stroke();
  g.save(); g.clip();
  speckle(g,S,R,420,['#1e332c','#f2e7cd'],0.05,0.14,2.5);
  g.restore();
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
/* physical torn patches (V2): glued paper scraps lying on the page */
const patchGroup=new THREE.Group(); scene.add(patchGroup);
{
  const pMats=['#7fa393','#5f8577','#b39b6d'].map((col,i)=>new THREE.MeshStandardMaterial({
    map:tornPatchTex(col,300+i*17),transparent:true,alphaTest:0.45,roughness:1,
    polygonOffset:true,polygonOffsetFactor:-3}));
  const pGeo=new THREE.PlaneGeometry(1,1); pGeo.rotateX(-Math.PI/2);
  let placed=0,guard=0;
  while(placed<26 && guard++<400){
    const x=rnd(-48,48), z=rnd(-48,48);
    if(Math.abs(x)<5&&z>-38) continue; if(Math.hypot(x,z)<4) continue;
    const m=new THREE.Mesh(pGeo,pMats[placed%3]);
    const sc=rnd(3,8.5); m.scale.set(sc,1,sc*rnd(0.65,1));
    m.rotation.y=rnd(0,Math.PI*2);
    m.position.set(x,groundY(x,z)+GY+0.025+(placed%5)*0.004,z);
    m.receiveShadow=true;
    patchGroup.add(m); placed++;
  }
  patchGroup.visible=false;
}
const GROUND_STYLES=[
  {name:'PRINTED-SOFT', tex:groundPrintedTex(true), tint:0xffffff, torn:false},
  {name:'PRINTED', tex:groundPrintedTex(false), tint:0xffffff, torn:false},
  {name:'TORN',    tex:groundPlainTex(),   tint:0xffffff, torn:true},
  {name:'MOTTLED', tex:groundMottledTex(), tint:0xffffff, torn:false},
  {name:'BANDS',   tex:groundBandsTex(),   tint:0xffffff, torn:false},
];
let groundIdx=0;
function applyGround(i){
  groundIdx=i; const G=GROUND_STYLES[i];
  if(page.material.map!==G.tex){ page.material.map=G.tex; page.material.needsUpdate=true; }
  page.material.color.set(G.tint);
  patchGroup.visible=G.torn;
}
/* R28 shadow systems (researched: world-coloured soft shadows / riso overprint plates) — N cycles */
/* R29 grounding (researched print/contact doctrine): NO directional casting,
   NO glow blobs. Grounding = flat PRINTED footprint shapes (stencil-flat,
   spray-soft edge, darkest at contact) + the card's own hinge AO. */
function footprintTex(cast){
  const S=256,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  function rrect(x,y,w,h,r){ g.beginPath();
    g.moveTo(x+r,y); g.lineTo(x+w-r,y); g.quadraticCurveTo(x+w,y,x+w,y+r);
    g.lineTo(x+w,y+h-r); g.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    g.lineTo(x+r,y+h); g.quadraticCurveTo(x,y+h,x,y+h-r);
    g.lineTo(x,y+r); g.quadraticCurveTo(x,y,x+r,y); g.closePath(); }
  g.shadowColor='rgba(56,42,36,0.85)'; g.shadowBlur=28; /* R30: a bit more blur (user) — blend, not glow */
  if(cast){ for(let i=15;i>=0;i--){ g.fillStyle='rgba(56,42,36,0.10)'; rrect(43+i*3.4,68+i*2.8,170,120,26); g.fill(); } }
  g.fillStyle='rgba(56,42,36,0.50)'; rrect(43,68,170,120,26); g.fill();
  g.shadowBlur=0;
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
const fpPrintTex=footprintTex(false); /* R30 lock: PRINT only */
const fpGeo=new THREE.PlaneGeometry(1,1); fpGeo.rotateX(-Math.PI/2);
function makeFpGroup(tex){
  const grp=new THREE.Group();
  const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  for(const e of LAYOUT){
    if(e.type==='ridge') continue;
    const fp=FP[e.type]; if(!fp) continue;
    const m=new THREE.Mesh(fpGeo,mat);
    m.scale.set(fp[0]*e.s*1.3,1,fp[1]*e.s*1.3);
    m.rotation.y=e.ry;
    m.position.set(e.x,groundY(e.x,e.z)+GY+0.02,e.z);
    m.renderOrder=2; grp.add(m);
  }
  grp.visible=false; scene.add(grp); return grp;
}
const fpPrintGroup=makeFpGroup(fpPrintTex);
const heroContact=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({map:fpPrintTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
heroContact.scale.set(1.15,1,0.8); heroContact.renderOrder=2; heroContact.visible=false; scene.add(heroContact);
const GROUNDING_STYLES=[
  {name:'PRINT', hinge:0.70, mode:1}, /* R30 LOCKED (user verdict): flat printed footprint grounding */
];
let groundingIdx=0;
function applyGrounding(i){ /* R30 lock: PRINT always on */
  groundingIdx=0;
  hingeUniform.value=0.70;
  fpPrintGroup.visible=true;
  heroContact.visible=true;
}
/* separate cut-out sun card in front of the printed backdrop (pop-up method):
   rayed disc cut from "yellow card", ember misregistration ghost behind */
function makeSunCardTex(){
  const S=512,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');
  const cx=S/2,cy=S/2;
  g.fillStyle='rgba(235,110,50,0.55)'; g.beginPath(); g.arc(cx+26,cy+22,128,0,Math.PI*2); g.fill();
  g.fillStyle='#e8842f';
  for(let i=0;i<12;i++){ const a=i/12*Math.PI*2, len=(i%2?62:94), r0=112;
    g.beginPath();
    g.moveTo(cx+Math.cos(a-0.13)*r0, cy+Math.sin(a-0.13)*r0);
    g.lineTo(cx+Math.cos(a)*(r0+len), cy+Math.sin(a)*(r0+len));
    g.lineTo(cx+Math.cos(a+0.13)*r0, cy+Math.sin(a+0.13)*r0);
    g.closePath(); g.fill();
  }
  g.fillStyle='#ffb84d'; g.beginPath(); g.arc(cx,cy,128,0,Math.PI*2); g.fill();
  g.fillStyle='#ffe3ae'; g.beginPath(); g.arc(cx,cy,88,0,Math.PI*2); g.fill();
  g.strokeStyle='rgba(120,40,20,0.55)'; g.lineWidth=7; g.beginPath(); g.arc(cx,cy,128,0,Math.PI*2); g.stroke();
  const R=mulberry(777); g.fillStyle='rgba(120,60,30,0.18)';
  for(let i=0;i<500;i++){ const a=R()*Math.PI*2, rr=Math.sqrt(R())*120; g.fillRect(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,2,2); }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
const sunCard=new THREE.Mesh(new THREE.PlaneGeometry(58,58),
  new THREE.MeshBasicMaterial({map:makeSunCardTex(),transparent:true,alphaTest:0.5,side:THREE.DoubleSide,fog:false}));
sunCard.position.set(-66,34,-172); sunCard.lookAt(0,34,0); scene.add(sunCard); /* NW sky, upper-left in the opening view */
function applyRiso(){ /* RISO lock: env applied once during init */
  scene.background=risoTex;
  sunCard.visible=true; sunCard.material.color.set(RISO_PAL.sunTint);
  scene.fog.color.set(RISO_PAL.fog);
  bookCover.material.color.set(RISO_PAL.cover);
  hemi.color.set(RISO_PAL.hemiSky); hemi.groundColor.set(RISO_PAL.hemiGround);
  applyGrounding(0); /* R29: default NONE — no cast, no glow */
  applyGround(0);
}

/* floating paper cloud cut-outs drifting like theatre mobiles */
const cloudGroup=new THREE.Group(); scene.add(cloudGroup);
const cloudBob=[];
{
  const W=512,H=256,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  const p=new Path2D();
  for(const [x,y,r] of [[0.28,0.62,0.16],[0.44,0.48,0.20],[0.62,0.52,0.17],[0.74,0.64,0.12]]) p.arc(W*x,H*y,W*r*0.8,0,Math.PI*2);
  p.rect(W*0.14,H*0.60,W*0.68,H*0.16);
  g.fillStyle='#f0e0c2'; g.fill(p);
  g.save(); g.clip(p);
  g.fillStyle='rgba(120,70,40,0.18)'; g.fillRect(0,H*0.66,W,H*0.10);
  g.fillStyle='rgba(120,70,40,0.14)'; g.fillRect(0,H*0.60,W,H*0.06);
  g.restore();
  g.strokeStyle='rgba(51,36,31,0.5)'; g.lineWidth=4; g.lineJoin='round'; g.stroke(p);
  paintGrain(g,W,H,919,300);
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshStandardMaterial({map:tex,alphaTest:0.5,side:THREE.DoubleSide,roughness:0.95});
  const geo=new THREE.PlaneGeometry(1,0.62);
  const spots=[[30,17,-38,10,0.4],[-42,20,-20,8,2.2],[12,22,-50,12,1.1],[-18,16,34,9,2.9],[44,19,22,7.5,5.2]];
  for(const [x,y,z,w,ry] of spots){
    const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.scale.set(w,w,1); m.rotation.y=ry;
    cloudGroup.add(m); cloudBob.push({m,y,ph:rnd(0,6.3)});
  }
}

/* ---------- shared geometry for paper cards (Round21: planes only) ---------- */
const cardGeo=new THREE.PlaneGeometry(1,1); cardGeo.translate(0,0.5,0); // origin at bottom edge = the hinge
const bladeGeo=new THREE.PlaneGeometry(1,1);
/* shared fibre-grain texture: paperize() shader uniform for ALL paper
   materials (Round21 fix: accidentally deleted with the prop materials;
   its absence froze the game at first material compile) */
const paperTexC=(()=>{const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.fillStyle='#ffffff';g.fillRect(0,0,S,S);const R=mulberry(42);for(let i=0;i<2600;i++){g.fillStyle=R()<0.5?'rgba(90,70,40,0.05)':'rgba(120,100,60,0.045)';g.fillRect(R()*S,R()*S,R()*14+3,1.2);}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return t;})();

/* ============================================================
   FOLD PIECES — each piece is a paper card on a hinge pivot at
   its base edge. Rotation.x animates it flat <-> standing.
   ============================================================ */
/* exactly ONE shadow caster per building: the winning face. Hidden
   faces hide completely and cast nothing — casting from every face
   layered 3-4 overlapping ring shadows on the page (image-26 flaw).
   The winner's shadow swaps shape the same instant its face swaps,
   so it reads as one paper event, never a glitch. */
function applyPieceVis(pc,show){
  pc.front.visible=show;
  pc.back.visible=show;
  if(pc._extra)pc._extra.visible=show;
}
function foldPiece(parent,type,w,h,o={}){
  const {x=0,z=0,ry=0,delay=0,fold=-1.45,hingeY=0.05}=o;
  const pivot=new THREE.Group(); pivot.position.set(x,hingeY,z); pivot.rotation.y=ry; parent.add(pivot);
  const set=cardSet(type);
  const back=new THREE.Mesh(cardGeo,set.matB);
  back.scale.set(w*1.035,h*1.02,1); back.position.z=-0.05; back.receiveShadow=true; pivot.add(back);
  const front=new THREE.Mesh(cardGeo,set.matF);
  front.scale.set(w,h,1); front.castShadow=true; front.receiveShadow=true; front.customDepthMaterial=set.depth; pivot.add(front);
  pivot.rotation.x=fold;
  return {pivot,delay,fold,ry,_vis:true,front,back,_matF:set.matF||set.mat,_matB:set.matB};
}

/* ---------- generated paper artwork ----------
   Turnaround sheets are AI-generated on white; we flood-fill the
   background away from the borders (interior whites survive), then
   auto-trim each view's bounding box onto its card with aspect
   preservation, so figures sit exactly on their hinge line. */
let knightGenState='loading…', knightUV='', knightCov='?', knightCen='?', knightW='?';
const genCache={};
const genImages={};
function keyWhite(img){
  const maxSide=640;
  const sc=Math.min(1,maxSide/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.max(1,Math.round(img.naturalWidth*sc)), h=Math.max(1,Math.round(img.naturalHeight*sc));
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const g=c.getContext('2d'); g.drawImage(img,0,0,w,h);
  const id=g.getImageData(0,0,w,h), d=id.data;
  const seen=new Uint8Array(w*h), stack=[];
  const isBg=i=>{const j=i*4; const r=d[j],g=d[j+1],b=d[j+2]; return (r>238&&g>238&&b>238)||(r>160&&b>95&&g<170&&(r-g)>55&&(b-g)>35)||(r>120&&g<120&&b>40&&(r-g)>80&&(b-g)>25);}; /* white OR magenta backgrounds + baked magenta separator line */
  const push=i=>{ if(!seen[i]&&isBg(i)){seen[i]=1; stack.push(i);} };
  for(let x=0;x<w;x++){push(x); push((h-1)*w+x);}
  for(let y=0;y<h;y++){push(y*w); push(y*w+w-1);}
  while(stack.length){
    const i=stack.pop(); d[i*4+3]=0;
    const x=i%w, y=(i/w)|0;
    if(x>0)push(i-1); if(x<w-1)push(i+1); if(y>0)push(i-w); if(y<h-1)push(i+w);
  }
  /* CLEANUP: (1) despill magenta light-spill baked into opaque paint;
     (2) bleed opaque colours ~28px into the transparent surround so
     mipmaps never average saturated background RGB into thin shapes
     (the pink-blade bug). Alpha itself is untouched. */
  for(let i=0;i<w*h;i++){const j=i*4; if(!d[j+3])continue; const r=d[j],g=d[j+1],b=d[j+2];
    if(r>160&&b>95&&g<170&&(r-g)>55&&(b-g)>35){ if(r>g+25)d[j]=g+25; if(b>g+18)d[j+2]=g+18; }}
  { /* BFS multi-source bleed (Round16 opt): one queue pass copies nearest
       opaque colour into every transparent texel (was 28 full-image dilation
       scans). Alpha untouched; mipmaps now average paint, never background. */
    const src=new Int32Array(w*h).fill(-1); const q=[];
    for(let i=0;i<w*h;i++) if(d[i*4+3]){src[i]=i; q.push(i);}
    for(let head=0;head<q.length;head++){
      const i=q[head], x=i%w, y=(i/w)|0, j=src[i]*4;
      const visit=n=>{ if(src[n]<0){src[n]=src[i]; d[n*4]=d[j]; d[n*4+1]=d[j+1]; d[n*4+2]=d[j+2]; q.push(n);} };
      if(x>0)visit(i-1); if(x<w-1)visit(i+1); if(y>0)visit(i-w); if(y<h-1)visit(i+w);
    } }
  g.putImageData(id,0,0);
  return c;
}
/* PAPER SHADER — cards are printed paper, not 3D models: the painting
   carries its own shading, so the material adds only paper truths:
   fibre grain, ink-darkened cut edges (the rim shadow of craft paper),
   an ember misregistration ghost tap, hinge-line grounding AO, and a
   height-weighted flutter phased by world position (neighbours never
   sway in sync). uSway per material lets grass flutter harder. */
const paperTime={value:0};
const hingeUniform={value:0.70}; /* R29 grounding: card-base AO strength */
function paperize(mat){
  mat.userData.uSway={value:1};
  mat.userData.uBurn={value:0}; mat.userData.uCurl={value:0}; /* R31 burn-house uniforms (0 everywhere else) */
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uPaperTime=paperTime;
    shader.uniforms.uPaperGrain={value:paperTexC};
    shader.uniforms.uHingeAO=hingeUniform;
    shader.uniforms.uBurn=mat.userData.uBurn; shader.uniforms.uCurl=mat.userData.uCurl; shader.uniforms.uPaperTimeF=paperTime;
    shader.uniforms.uSway=mat.userData.uSway;
    shader.vertexShader='uniform float uPaperTime;\nuniform float uSway;\nuniform float uBurn;\nuniform float uCurl;\nvarying vec2 vPaperUv;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       vPaperUv = uv;
       { float pha=uCurl+uBurn; /* R31: edges curl forward as warning/burn rises */
         float ex=pow(abs(uv.x-0.5)*2.0,3.0), ey=pow(abs(uv.y-0.45)*2.0,2.0);
         transformed.z += pha*(ex*0.05+ey*0.02); }
       { vec4 wp4 = modelMatrix * vec4(transformed,1.0);
         float ph = wp4.x*1.7 + wp4.z*2.3;
         transformed.x += sin(uPaperTime*1.6 + ph) * 0.025 * uSway * pow(uv.y, 2.0); }`);
    shader.fragmentShader='uniform sampler2D uPaperGrain;\nuniform float uHingeAO;\nuniform float uBurn;\nuniform float uCurl;\nuniform float uPaperTimeF;\nvarying vec2 vPaperUv;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
       {
         float gr = texture2D(uPaperGrain, vPaperUv*vec2(7.0,9.0)).g;
         diffuseColor.rgb *= 0.93 + 0.10*gr;
         vec2 txv = vec2(0.0018);
         float aMin = min(min(texture2D(map, vMapUv+vec2(txv.x,0.0)).a, texture2D(map, vMapUv-vec2(txv.x,0.0)).a),
                          min(texture2D(map, vMapUv+vec2(0.0,txv.x)).a, texture2D(map, vMapUv-vec2(0.0,txv.x)).a));
         float edge = smoothstep(0.55, 1.0, 1.0-aMin);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.42,0.34,0.30), edge*0.75);
         vec3 ghost = texture2D(map, vMapUv+vec2(0.0045,0.0022)).rgb;
         diffuseColor.rgb = mix(diffuseColor.rgb, ghost*vec3(1.08,0.82,0.78), 0.18);
         float aUp = texture2D(map, vMapUv+vec2(0.0,0.004)).a;
         float rim = (1.0-smoothstep(0.05,0.5,aUp))*step(0.5,diffuseColor.a);
         diffuseColor.rgb += vec3(1.0,0.82,0.55)*rim*0.30; /* Round20 B: warm top cut-edge rim = fake card thickness */
         float bd=min(min(vPaperUv.x,1.0-vPaperUv.x),min(vPaperUv.y,1.0-vPaperUv.y));
         float burnFront=1.0-smoothstep(uBurn*0.48-0.16,uBurn*0.48,bd+(gr-0.5)*0.10); /* R31 char creeps from edges */
         float burnMask=burnFront*step(0.001,uBurn);
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.07,0.055,0.045),burnMask);
         float emberLine=(1.0-smoothstep(0.0,0.05,abs(bd-uBurn*0.48)))*step(0.02,uBurn)*(1.0-burnMask);
         diffuseColor.rgb+=vec3(1.0,0.32,0.07)*emberLine*(0.55+0.45*sin(uPaperTimeF*11.0+(vPaperUv.x+vPaperUv.y)*40.0));
         diffuseColor.rgb*=1.0-uCurl*0.25*(1.0-smoothstep(0.0,0.18,bd)); /* warning: scorched edge tint */
         diffuseColor.rgb *= mix(uHingeAO, 1.0, smoothstep(0.0,0.20,vPaperUv.y));
       }`).replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       { float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
         totalEmissiveRadiance += vec3(1.0,0.82,0.55) * rimF * 0.10; }`);
  };
  mat.customProgramCacheKey=()=>'paper1';
  return mat;
}
function genEntry(url,quat,aspect,fallbackCanvas){
  const key=url+'|'+(quat?quat.join(','):'full')+'|'+(aspect?aspect.toFixed(3):'1');
  if(genCache[key])return genCache[key];
  const ownCanvas=fallbackCanvas||(()=>{const c=document.createElement('canvas'); const CSZ=url.includes('whelp')?1024:(url.includes('grass')||url.includes('blades')?512:768); c.width=CSZ; c.height=CSZ; return c;})(); /* Round16 opt: right-sized textures */
  const tex=new THREE.CanvasTexture(ownCanvas);
  tex.colorSpace=THREE.SRGBColorSpace;
  const entry={tex,
    mat:paperize(new THREE.MeshStandardMaterial({map:tex,alphaTest:0.5,side:THREE.DoubleSide,roughness:0.95})),
    matB:paperize(new THREE.MeshStandardMaterial({map:tex,color:0xd8c9a8,alphaTest:0.5,side:THREE.DoubleSide,roughness:0.97})),
    dep:new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:tex,alphaTest:0.5,side:THREE.DoubleSide})};
  genCache[key]=entry;
  const apply=Kc=>{
    if(!Kc)return;
    if((url.includes('knight')||url.includes('whelp')))knightGenState='keying…';
    const W=Kc.width,H=Kc.height;
    const rx0=quat?quat[0]*W:0, ry0=quat?quat[1]*H:0, rw=quat?quat[2]*W:W, rh=quat?quat[3]*H:H;
    const id=Kc.getContext('2d').getImageData(0,0,W,H).data;
    let x0=1e9,y0=1e9,x1=-1,y1=-1,opaque=0;
    const sx=Math.max(0,Math.floor(rx0)), sy=Math.max(0,Math.floor(ry0));
    const ex=Math.min(W,Math.ceil(rx0+rw)), ey=Math.min(H,Math.ceil(ry0+rh));
    for(let y=sy;y<ey;y++){const row=y*W; for(let x=sx;x<ex;x++){ if(id[(row+x)*4+3]>10){ opaque++; if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } }}
    if(x1>x0&&y1>y0){
      const bw=x1-x0+1, bh=y1-y0+1, Afig=bw/bh, Acard=aspect||1, sc=Acard/Afig;
      const cov=Math.round(100*opaque/(bw*bh));
      if((url.includes('knight')||url.includes('whelp'))&&quat&&quat[0]===0&&quat[1]===0){ knightCov=cov+'%'; knightCen=id[((((y0+y1)>>1)*W+((x0+x1)>>1))*4)+3]; }
      const useGen=!(fallbackCanvas&&cov<32);
      if(useGen){ ownCanvas.getContext('2d').drawImage(Kc,0,0,ownCanvas.width,ownCanvas.height); if((url.includes('knight')||url.includes('whelp'))){knightGenState='generated ✓'; if(quat&&quat[0]===0&&quat[1]===0)knightW=Kc.width;} }
      else if((url.includes('knight')||url.includes('whelp')))knightGenState='fallback lowcov';
      if(useGen){
        let rx,ry,ox,oy;
        oy=1-(y1+1)/H;
        if(sc>=1){ rx=bw*sc/W; ry=bh/H; ox=(x0+bw/2)/W-rx/2; }
        else{ rx=bw/W; ry=bh/Math.max(sc,0.01)/H; ox=x0/W; }
        const uL=rx0/W,uR=(rx0+rw)/W,vT=1-ry0/H;
        if(rx>uR-uL){rx=uR-uL; ox=uL;}
        if(ox<uL)ox=uL; if(ox+rx>uR)ox=uR-rx;
        if(oy+ry>vT)ry=vT-oy;
        tex.repeat.set(rx,ry); tex.offset.set(ox,oy); if((url.includes('knight')||url.includes('whelp'))&&quat&&quat[0]===0&&quat[1]===0)knightUV=`r${rx.toFixed(2)}/${ry.toFixed(2)} o${ox.toFixed(2)}/${oy.toFixed(2)}`;
        tex.needsUpdate=true;
      } else { tex.repeat.set(1,1); tex.offset.set(0,0); tex.needsUpdate=true; }
    } else { if((url.includes('knight')||url.includes('whelp')))knightGenState='fallback painter'; if(!fallbackCanvas){ ownCanvas.getContext('2d').drawImage(Kc,0,0,ownCanvas.width,ownCanvas.height); tex.needsUpdate=true; } }
  };
  let G=genImages[url];
  if(!G){
    G=genImages[url]={canvas:null,waiters:[]};
    const img=new Image();
    img.onload=()=>{const Kc=keyWhite(img); G.canvas=Kc; for(const fn of G.waiters)fn(Kc); G.waiters.length=0;};
    img.onerror=()=>{if((url.includes('knight')||url.includes('whelp')))knightGenState='failed — fallback'; for(const fn of G.waiters)fn(null); G.waiters.length=0;};
    img.src=url;
  }
  if(G.canvas)apply(G.canvas); else G.waiters.push(apply);
  return entry;
}
function foldPieceGen(parent,url,quat,w,h,o={}){
  const {x=0,z=0,ry=0,delay=0,fold=-1.45,hingeY=0.05}=o;
  const pivot=new THREE.Group(); pivot.position.set(x,hingeY,z); pivot.rotation.y=ry; parent.add(pivot);
  const set=genEntry(url,quat,w/h);
  const back=new THREE.Mesh(cardGeo,set.matB);
  back.scale.set(w*1.035,h*1.02,1); back.position.z=-0.05; back.receiveShadow=true; pivot.add(back);
  const front=new THREE.Mesh(cardGeo,set.mat);
  front.scale.set(w,h,1); front.castShadow=true; front.receiveShadow=true; front.customDepthMaterial=set.dep; pivot.add(front);
  pivot.rotation.x=fold;
  return {pivot,delay,fold,ry,_vis:true,front,back,_matF:set.matF||set.mat,_matB:set.matB};
}

const popups=[];
/* R29: glow blobs REMOVED (user order) — grounding is printed shapes (above) */
applyRiso(); /* RISO locked */
function registerPopup(group,pieces,e,colliders,blades=null){
  let bound=2;
  for(const c of colliders) bound=Math.max(bound,(Math.hypot(c.lx,c.lz)+Math.max(c.rx,c.rz))*e.s);
  const P={group,pieces,x:e.x,z:e.z,ry:e.ry,s:e.s,prog:0,colliders,blades,bound:bound+1.2,lag:0,driver:null,_d:999};
  /* R29: no glow blob under buildings */
  popups.push(P); e._popup=P; return P;
}
function makeGroup(e){
  const g=new THREE.Group();
  g.position.set(e.x,groundY(e.x,e.z)+GY,e.z);
  g.rotation.y=e.ry; g.scale.setScalar(e.s);
  scene.add(g); return g;
}
const BUILDERS={
house(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-house.png',[0,0,0.5,1],3.0,3.6,{fold:-1.44,hingeY:0.06}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:0,lz:0,rx:1.9,rz:1.6}]); P.fadeable=true; P.billboard=true;
},
tower(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-tower.png',[0,0,0.5,1],2.4,6.4,{fold:-1.45,hingeY:0.06}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:0,lz:-0.2,rx:1.55,rz:1.55}]); P.fadeable=true; P.billboard=true;
},
cathedral(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-cathedral.png',[0,0,0.5,1],15,10.5,{fold:-1.46,hingeY:0.06}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:0,lz:0,rx:8.2,rz:5.6}]); P.fadeable=true; P.billboard=true;
},
windmill(e){
  const g=makeGroup(e);
  const front=foldPieceGen(g,'/gen-windmill.png',[0,0,0.5,1],3.2,6.6,{fold:-1.45,hingeY:0.06});
  const blades=new THREE.Group(); blades.position.set(0,4.35,0.14); front.pivot.add(blades); front._extra=blades;
  const bset=genEntry('/gen-blades.png',null,1);
  const bm=new THREE.Mesh(bladeGeo,bset.mat);
  bm.scale.set(4.8,4.8,1); bm.castShadow=false; /* Round16 opt: rotating sails don't cast (frozen-shadow safe) */ bm.receiveShadow=true; bm.customDepthMaterial=bset.dep;
  blades.add(bm);
  const P=registerPopup(g,[front],e,[{lx:0,lz:-0.2,rx:1.9,rz:1.7}],blades); P.fadeable=true; P.billboard=true;
},
tree(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-tree.png',[0,0,0.5,1],2.6,3.4,{fold:-1.44,hingeY:0.06}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:0,lz:0,rx:1.25,rz:1.25}]); P.fadeable=true; P.billboard=true;
},
arch(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-arch.png',null,6.4,5.0,{fold:-1.45,hingeY:0.06}),
    foldPieceGen(g,'/gen-arch.png',null,6.4,5.0,{ry:Math.PI,z:-0.3,delay:0.10,fold:-1.52,hingeY:0.03}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:-2.45,lz:0,rx:0.95,rz:0.95},{lx:2.45,lz:0,rx:0.95,rz:0.95}]); P.fadeable=true;
},
blocks(e){
  const g=makeGroup(e);
  const pieces=[
    foldPieceGen(g,'/gen-blocks.png',[0,0,0.5,1],3.4,2.6,{fold:-1.42,hingeY:0.06}),
    foldPieceGen(g,'/gen-blocks.png',[0,0,0.5,1],3.4,2.6,{ry:Math.PI,z:-0.45,delay:0.08,fold:-1.52,hingeY:0.03}),
    foldPieceGen(g,'/gen-blocks.png',[0.5,0,0.5,1],3.2,2.6,{ry:Math.PI/2,delay:0.05,fold:-1.50,hingeY:0.03}),
    foldPieceGen(g,'/gen-blocks.png',[0.5,0,0.5,1],3.2,2.6,{ry:-Math.PI/2,delay:0.12,fold:-1.48,hingeY:0.02}),
  ];
  const P=registerPopup(g,pieces,e,[{lx:0,lz:0,rx:1.95,rz:1.6}]); P.singleCard=true;
},
ridge(e){
  const g=makeGroup(e);
  const pieces=[
    foldPiece(g,'ridge',30,8,{fold:-1.47,hingeY:0.06}),
    foldPiece(g,'ridgePale',30,9.5,{z:-2.2,delay:0.10,fold:-1.53,hingeY:0.03}),
  ];
  registerPopup(g,pieces,e,[{lx:0,lz:0,rx:15.5,rz:1.8}]);
},
};
for(const e of LAYOUT) BUILDERS[e.type](e);

/* dominant-face popups get per-piece cloned materials so the whole
   building can ghost-fade when it blocks the hero (occluder fade).
   Textures stay shared; only uniforms are cloned. */
for(const p of popups){
  if(!p.singleCard&&!p.fadeable)continue;
  p.fadeValue=1; p._fadeMats=[];
  for(const pc of p.pieces){
    pc.front.material=paperize(pc.front.material.clone()); pc.front.material.transparent=true; pc._matF=pc.front.material; p._fadeMats.push(pc._matF);
    pc.back.material=paperize(pc.back.material.clone()); pc.back.material.transparent=true; pc._matB=pc.back.material; p._fadeMats.push(pc._matB);
  }
  if(p.blades)p.blades.traverse(o=>{if(o.isMesh){o.material=paperize(o.material.clone()); o.material.transparent=true; p._fadeMats.push(o.material);}});
}

/* fold drivers: a grouped pop-up rises as ONE mechanism - the nearest
   member drives the shared fold, members ripple a hair behind each
   other like one flexing sheet. Singles drive themselves. Groups and
   singles start folding early (36m / 32m) so the book opens around you
   well before you arrive. */
const drivers=new Map();
for(const e of LAYOUT){
  const p=e._popup; if(!p)continue;
  const key=e.g||('single:'+e.type+':'+e.x+':'+e.z);
  let dr=drivers.get(key);
  if(!dr){ dr={key,members:[],prog:0,prev:0,start:e.g?36:32,full:e.g?20:18,grouped:!!e.g}; drivers.set(key,dr); }
  dr.members.push(p); p.driver=dr;
}
for(const dr of drivers.values()) dr.members.forEach((m,i)=>{ m.lag=dr.grouped?Math.min(i*0.05,0.2):0; });
/* ---------- R31 vertical slice: closeness has a price ----------
   One house. Far: ink. Near: warm window. Touching: a secret, then
   it burns to ash — permanently. Warning is wordless: curling edges,
   embers, the world goes quiet. Stepping back saves it. No shield
   use, no prompts, no combat. Distances live in ashenfall.config.js. */
function secretDrawingCanvas(){ /* father's pencil drawing: boy in a paper helmet, empty chair beside */
  const W=512,H=384,c=document.createElement('canvas'); c.width=W; c.height=H;
  const g=c.getContext('2d'); const R=mulberry(4242);
  g.fillStyle='#f4ead2'; g.fillRect(0,0,W,H);
  const ink='rgba(58,50,46,0.88)';
  function wl(x1,y1,x2,y2,w){ g.strokeStyle=ink; g.lineWidth=w; g.lineCap='round'; g.beginPath(); g.moveTo(x1,y1);
    for(let k=1;k<7;k++){ const t=k/7; g.lineTo(lerp(x1,x2,t)+(R()-0.5)*3, lerp(y1,y2,t)+(R()-0.5)*3); } g.stroke(); }
  function wc(cx,cy,r,w){ g.strokeStyle=ink; g.lineWidth=w; g.beginPath();
    for(let k=0;k<=14;k++){ const a=k/14*Math.PI*2, rr=r+(R()-0.5)*2.4; const x=cx+Math.cos(a)*rr, y=cy+Math.sin(a)*rr; k?g.lineTo(x,y):g.moveTo(x,y); } g.closePath(); g.stroke(); }
  wl(40,300,472,296,3); /* floor line */
  /* empty chair (left) */
  wl(150,148,150,300,5); wl(192,150,192,300,5);
  wl(150,168,192,166,4); wl(150,198,192,196,4); wl(150,228,192,226,4);
  wl(140,238,204,236,6); wl(146,240,142,300,4); wl(198,238,202,300,4);
  /* boy sitting on the floor (right), paper helmet */
  wc(330,176,26,5);
  g.strokeStyle=ink; g.lineWidth=5; g.beginPath(); g.arc(330,170,35,Math.PI,0); g.stroke(); /* helmet dome */
  wl(293,170,367,168,5); /* brim */
  wl(312,142,310,168,3); wl(330,136,330,168,3); wl(348,142,350,168,3); /* helmet seams */
  g.fillStyle=ink; g.beginPath(); g.arc(341,180,3.2,0,Math.PI*2); g.fill(); /* eye */
  g.beginPath(); g.arc(319,180,3.2,0,Math.PI*2); g.fill();
  wl(330,202,322,256,5); /* spine */
  wl(322,256,362,260,5); wl(362,260,364,300,4); /* leg out, shin down */
  wl(322,256,296,284,4); wl(296,284,322,300,4); /* tucked leg */
  wl(328,216,354,254,4); /* arm to knee */
  wl(354,254,368,246,3); wl(368,246,360,262,3); /* little paper plane in hand */
  for(let i=0;i<22;i++){ const x=120+R()*260; wl(x,302,x+10,308,2); } /* hatch shading on floor */
  g.strokeStyle='rgba(58,50,46,0.5)'; g.lineWidth=2; /* father's scribbled note, bottom-left */
  for(const yy of [332,346,360]){ g.beginPath(); g.moveTo(56,yy);
    for(let x=56;x<224;x+=14) g.lineTo(x,yy+Math.sin(x*0.4+yy)*2.4); g.stroke(); }
  for(let i=0;i<900;i++){ g.fillStyle='rgba(90,70,50,'+(0.03+R()*0.05).toFixed(3)+')'; g.fillRect(R()*W,R()*H,1.6,1.6); }
  return c;
}
function canvasTexture(cnv){ const t=new THREE.CanvasTexture(cnv); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
function secretFaintCanvas(source){ /* R32 first-touch layer: tiny downscale + smooth upscale + paper wash = faint, unreadable lines */
  const small=document.createElement('canvas'); small.width=56; small.height=42;
  const sg=small.getContext('2d'); sg.drawImage(source,0,0,56,42);
  const big=document.createElement('canvas'); big.width=source.width; big.height=source.height;
  const bg=big.getContext('2d'); bg.imageSmoothingEnabled=true; bg.imageSmoothingQuality='high';
  bg.fillStyle='#f4ead2'; bg.fillRect(0,0,big.width,big.height); bg.drawImage(small,0,0,big.width,big.height);
  bg.fillStyle='rgba(244,234,210,0.45)'; bg.fillRect(0,0,big.width,big.height); return big;
}
function ashPileTex(){
  const S=256,c=document.createElement('canvas'); c.width=c.height=S; const g=c.getContext('2d');
  const R=mulberry(606);
  for(let i=0;i<46;i++){ const x=128+(R()-0.5)*150, y=128+(R()-0.5)*110, r=14+R()*44;
    const gr=g.createRadialGradient(x,y,2,x,y,r);
    gr.addColorStop(0,'rgba(84,74,68,'+(0.16+R()*0.2).toFixed(2)+')'); gr.addColorStop(1,'rgba(84,74,68,0)');
    g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill(); }
  for(let i=0;i<1600;i++){ g.fillStyle='rgba('+(120+R()*80|0)+','+(110+R()*60|0)+','+(100+R()*50|0)+',0.35)';
    g.fillRect(40+R()*176,50+R()*156,1.8,1.8); }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
const dotTex=(()=>{ const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d');
  const gr=g.createRadialGradient(32,32,2,32,32,30);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.5,'rgba(255,255,255,0.5)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,64,64); return new THREE.CanvasTexture(c); })();
/* ash flakes drift from the start, everywhere around Bram */
const FLK=ASHENFALL_CONFIG.ashFlakes;
const flakeGeo=new THREE.BufferGeometry();
const flakePos=new Float32Array(FLK.count*3), flakeBX=new Float32Array(FLK.count), flakeBZ=new Float32Array(FLK.count), flakePh=new Float32Array(FLK.count);
for(let i=0;i<FLK.count;i++){ flakeBX[i]=rnd(-FLK.box,FLK.box); flakeBZ[i]=rnd(-FLK.box,FLK.box); flakePh[i]=rnd(0,6.28);
  flakePos[i*3]=flakeBX[i]; flakePos[i*3+1]=rnd(0.3,FLK.height); flakePos[i*3+2]=flakeBZ[i]; }
flakeGeo.setAttribute('position',new THREE.BufferAttribute(flakePos,3));
const ashFlakes=new THREE.Points(flakeGeo,new THREE.PointsMaterial({color:0xd9cfc0,size:0.22,map:dotTex,transparent:true,opacity:0.55,depthWrite:false,sizeAttenuation:true}));
ashFlakes.frustumCulled=false; scene.add(ashFlakes);
/* the one burn house */
const burnEntry=LAYOUT.find(e=>e.type==='house'&&e.x===ASHENFALL_CONFIG.burnHouse.x&&e.z===ASHENFALL_CONFIG.burnHouse.z);
const burnPopup=burnEntry?burnEntry._popup:null;
const burnState={progress:0,secretSeen:false,secretVis:0,secretClock:0,burned:false,burnFade:0,warnAmt:0,glow:0};
let burnMat=null,burnBackMat=null,secretMesh=null,secretMat=null,secretFaintMesh=null,secretFaintMat=null,ashMesh=null,emberPts=null;
const EMBER_N=70, emberPhase=new Float32Array(EMBER_N);
if(false&&burnPopup){ /* burning-house secret removed: the house stays a normal popup */
  burnMat=burnPopup.pieces[0].front.material; burnBackMat=burnPopup.pieces[0].back.material;
  burnMat.emissiveMap=burnMat.map; burnMat.emissive=new THREE.Color(0xff9a3c); burnMat.emissiveIntensity=0;
  const secretCanvas=secretDrawingCanvas();
  secretFaintMat=new THREE.MeshBasicMaterial({map:canvasTexture(secretFaintCanvas(secretCanvas)),transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  secretMat=new THREE.MeshBasicMaterial({map:canvasTexture(secretCanvas),transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  secretFaintMesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),secretFaintMat);
  secretFaintMesh.scale.set(1.6,1.2,1); secretFaintMesh.position.set(0.25,1.15,0.075); secretFaintMesh.renderOrder=5;
  burnPopup.pieces[0].pivot.add(secretFaintMesh);
  secretMesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),secretMat);
  secretMesh.scale.set(1.6,1.2,1); secretMesh.position.set(0.25,1.15,0.09); secretMesh.renderOrder=6;
  burnPopup.pieces[0].pivot.add(secretMesh);
  const fp=FP.house;
  ashMesh=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({map:ashPileTex(),transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  ashMesh.scale.set(fp[0]*burnEntry.s*1.5,1,fp[1]*burnEntry.s*1.5);
  ashMesh.rotation.y=burnEntry.ry;
  ashMesh.position.set(burnEntry.x,groundY(burnEntry.x,burnEntry.z)+GY+0.03,burnEntry.z);
  ashMesh.renderOrder=3; scene.add(ashMesh);
  const eGeo=new THREE.BufferGeometry();
  eGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(EMBER_N*3),3));
  for(let i=0;i<EMBER_N;i++) emberPhase[i]=rnd(0,1);
  emberPts=new THREE.Points(eGeo,new THREE.PointsMaterial({color:0xffa050,size:0.16,map:dotTex,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true}));
  emberPts.position.set(burnEntry.x,groundY(burnEntry.x,burnEntry.z)+GY+0.25,burnEntry.z);
  emberPts.frustumCulled=false; scene.add(emberPts);
}


/* Round21: desk-toy props (pencil/ball/spool) REMOVED by user order —
   true 3D objects broke the flat-paper illusion. Scene is planes only. */

/* paper grass tufts scattered on the page — cut-paper blades that
   turn to face you and flutter in the shader (uSway boosted) */
const tufts=[];
{
  const tuftQuats=[[0,0,1/3,1],[1/3,0,1/3,1],[2/3,0,1/3,1]];
  for(let i=0;i<46;i++){
    const a=rnd(0,Math.PI*2), r=rnd(7,54);
    const x=Math.cos(a)*r, z=Math.sin(a)*r*0.85-4;
    if(Math.abs(x)<4.5&&z>-36) continue;
    const set=genEntry('/gen-grass.png',tuftQuats[i%3],1.15);
    set.mat.userData.uSway.value=3.2;
    const m=new THREE.Mesh(cardGeo,set.mat);
    const s=rnd(0.7,1.5);
    m.scale.set(1.15*s,0.95*s,1);
    m.position.set(x,groundY(x,z)+GY,z);
    m.castShadow=false /* Round16 opt: tufts don't cast */; m.receiveShadow=true; m.customDepthMaterial=set.dep;
    scene.add(m); tufts.push(m);
  }
}

/* foreground framing: oversized paper grass at the page edges —
   the depth band that frames the view without crossing play paths */
{
  const spots=[[-34,40],[-18,44],[14,42],[30,38],[-44,18],[-46,-6],[42,14],[46,-10],[-40,-30],[38,-28],[-24,48],[24,48]];
  const gqs=[[0,0,1/3,1],[1/3,0,1/3,1],[2/3,0,1/3,1]];
  for(const [x,z] of spots){
    const set=genEntry('/gen-grass.png',gqs[Math.floor(rnd(0,3))],1.15);
    const m=new THREE.Mesh(cardGeo,set.mat);
    const s=rnd(2.2,3.4);
    m.scale.set(1.15*s,0.95*s,1);
    m.position.set(x,groundY(x,z)+GY,z);
    m.castShadow=false /* Round16 opt: tufts don't cast */; m.receiveShadow=true; m.customDepthMaterial=set.dep;
    scene.add(m); tufts.push(m);
  }
}

/* ground print dressing (Round20 C): flat printed motifs on the page —
   paper stones + flower clusters, printed not modelled */
function decalTex(kind, seed){
  const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d');
  const R=mulberry(seed);
  if(kind==='stone'){
    g.fillStyle='rgba(90,64,44,0.35)';
    g.beginPath(); g.ellipse(128,150,86,34,0,0,Math.PI*2); g.fill();
    const cols=['#b8a888','#a8946f','#c4b294','#9c8a68'];
    for(let i=0;i<5;i++){ const x=70+R()*116, y=104+R()*52, rx=26+R()*30, ry=rx*0.62;
      g.fillStyle=cols[i%4]; g.beginPath(); g.ellipse(x,y,rx,ry,R()*.6,0,Math.PI*2); g.fill();
      g.fillStyle='rgba(255,244,214,0.5)'; g.beginPath(); g.ellipse(x-rx*0.25,y-ry*0.35,rx*0.45,ry*0.4,R()*.6,0,Math.PI*2); g.fill(); }
  } else {
    g.fillStyle='rgba(84,96,52,0.85)';
    for(let i=0;i<7;i++){ const x=56+R()*144, y=120+R()*70; g.beginPath(); g.ellipse(x,y,26+R()*16,10+R()*6,R()*3,0,Math.PI*2); g.fill(); }
    const pet=['#e88ca0','#f2e3c2','#e9b44c','#d96a5a'];
    for(let i=0;i<9;i++){ const x=64+R()*128, y=92+R()*84, r=8+R()*7, col=pet[(R()*4)|0];
      for(let pp=0;pp<5;pp++){ const a=pp/5*Math.PI*2; g.fillStyle=col; g.beginPath(); g.arc(x+Math.cos(a)*r, y+Math.sin(a)*r*0.8, r*0.62,0,Math.PI*2); g.fill(); }
      g.fillStyle='#f7d774'; g.beginPath(); g.arc(x,y,r*0.5,0,Math.PI*2); g.fill(); }
  }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
{
  const stoneTexA=decalTex('stone',11), stoneTexB=decalTex('stone',47);
  const flowTexA=decalTex('flower',23), flowTexB=decalTex('flower',71);
  const decalGeo=new THREE.PlaneGeometry(1,1); decalGeo.rotateX(-Math.PI/2);
  const mkMat=t=>new THREE.MeshStandardMaterial({map:t,transparent:true,alphaTest:0.35,roughness:1,polygonOffset:true,polygonOffsetFactor:-2});
  const mats=[mkMat(stoneTexA),mkMat(stoneTexB),mkMat(flowTexA),mkMat(flowTexB)];
  let placed=0, guard=0;
  while(placed<52 && guard++<600){
    const x=rnd(-46,46), z=rnd(-46,46);
    if(Math.abs(x)<4.5 && z>-36) continue; /* keep the walking corridor clear */
    const isStone=placed%2===0;
    const m=new THREE.Mesh(decalGeo, mats[isStone ? (placed>>1)%2 : 2+((placed>>1)%2)]);
    const sc=isStone?rnd(0.8,1.5):rnd(0.55,1.05);
    m.scale.set(sc,1,sc); m.rotation.y=rnd(0,Math.PI*2);
    m.position.set(x,groundY(x,z)+GY+0.015,z); m.receiveShadow=true;
    scene.add(m); placed++;
  }
}

/* drifting paper-dust motes in the lamplight */
const MOTES=220;
const moteGeo=new THREE.BufferGeometry();
const motePos=new Float32Array(MOTES*3), moteBase=new Float32Array(MOTES*3), motePh=new Float32Array(MOTES);
for(let i=0;i<MOTES;i++){
  moteBase[i*3]=rnd(-60,60); moteBase[i*3+1]=rnd(0.5,16); moteBase[i*3+2]=rnd(-60,60);
  motePh[i]=rnd(0,Math.PI*2);
}
motePos.set(moteBase);
moteGeo.setAttribute('position',new THREE.BufferAttribute(motePos,3));
const motes=new THREE.Points(moteGeo,new THREE.PointsMaterial({color:0xffd9a0,size:0.32,transparent:true,opacity:0.5,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true}));
scene.add(motes);

/* ---------- the little knight: a PAPER PUPPET ----------
   Crossed cards cut from one generated turnaround sheet (front /
   side-standing / walk A / walk B). He walks by flipbook-swapping
   the side cards and bobbing; made of the same paper as the world. */
let facingP=Math.PI, speedSm=0, walkPhaseP=0, heroMode='side';
const puppet=new THREE.Group();
const puppetBody=new THREE.Group(); puppet.add(puppetBody); scene.add(puppet);
function puppetCard(url,quat,w,h,x,y,z,ry){
  const set=genEntry(url,quat,w/h);
  set.mat.emissiveMap=set.mat.map; set.mat.emissive.setRGB(0.28,0.28,0.28);
  const m=new THREE.Mesh(cardGeo,set.mat);
  m.scale.set(w,h,1); m.position.set(x,y,z); m.rotation.y=ry;
  m.castShadow=true; m.receiveShadow=true; m.customDepthMaterial=set.dep;
  puppetBody.add(m); return m;
}
/* THE WHELP: tiny squire in a fallen hero's oversized armour — head ~half
   his height, big glossy eyes, sword nearly his height. Card widths =
   measured ink aspect x 1.78 so every direction keeps the same height. */
/* SEPARATE idle and walk cards per direction: front/back formerly
   showed the standing picture while walking toward/away from camera.
   One helmet design everywhere: dome + visor plate flipped up. */
const frontIdle=puppetCard('/gen-whelp-master.png',null,0.95,1.78,0,-0.029,0,0); /* MASTER front portrait */
const FWQUATS=[[0.003,0,0.244,1],[0.257,0,0.237,1],[0.504,0,0.241,1],[0.756,0,0.238,1]];
const FWWS=[0.97,0.94,0.95,0.94];
const FWH=[1.799,1.757,1.775,1.757];
const FWS=[0.048,0.006,0.024,0.006]; /* per-frame height+sink: boots define ground, not sword tip */
const frontWalkCards=FWQUATS.map((q,i)=>puppetCard('/gen-whelp-frontwalk2.png',q,FWWS[i],FWH[i],0,-FWS[i],0,0));
const backIdle=puppetCard('/gen-whelp-back7.png',null,0.95,1.78,0,0,-0.035,Math.PI);
const BWQUATS=[[0.103,0,0.283,1], [0.631,0,0.280,1]]; /* Round 15h: reference-edited back strip, gauntlets grip at centre */
const BWWS=[0.96, 0.95];
const backWalkCards=BWQUATS.map((q,i)=>puppetCard('/gen-whelp-backwalk7.png',q,BWWS[i],1.78,0,0,-0.035,Math.PI));
const sideStand=puppetCard('/gen-whelp-side3.png',null,1.00,1.78,0,-0.038,0,Math.PI/2);
const WALKQUATS=[[0.013,0,0.226,1],[0.27,0,0.21,1],[0.51,0,0.23,1],[0.765,0,0.22,1]];
const WALKWS=[1.08,1.0,1.1,1.05];
const SWH=[1.742,1.78,1.749,1.742];
const SWS=[0,0.038,0.006,0];
const walkCards=WALKQUATS.map((q,i)=>puppetCard('/gen-whelp-sidewalk3.png',q,WALKWS[i],SWH[i],0,-SWS[i],0,Math.PI/2));
walkCards.forEach(c=>c.visible=false);
frontWalkCards.forEach(c=>c.visible=false);
backWalkCards.forEach(c=>c.visible=false);
/* both side assets face RIGHT in-image, which reads backwards on the
   card — mirror them (same shield-on-back design as every other view) */
sideStand.scale.x*=-1; walkCards.forEach(c=>c.scale.x*=-1);
puppet.position.set(0,groundY(0,22)+GY,22); puppet.rotation.y=Math.PI; puppet.scale.setScalar(1.1);
/* ---------- R33 TOYBOX GYM (GDD step 1: feel first, chapters later) ----------
   One flat test page SE of spawn: Patch follow/hug/boost, jump/roll,
   sword combo + shield block/parry/shelter, 1 Soot Hound, 1 fold-bridge
   across the torn gorge. Zero words in play; every signal is visual. */
const GYM=ASHENFALL_CONFIG.gym, PCFG=ASHENFALL_CONFIG.player, PATCHCFG=ASHENFALL_CONFIG.patch, HOUNDCFG=ASHENFALL_CONFIG.hound;
const playerState={hearts:PCFG.maxHearts,scraps:0,vy:0,airY:0,grounded:true,rollT:0,rollCD:0,rollDur:PCFG.rollDurSec,rollDir:new THREE.Vector3(0,0,-1),attackT:0,attackCD:0,attackHitDone:false,combo:1,comboT:0,blocking:false,wasBlocking:false,shieldRaiseT:9,blockHeat:0,guardBreakT:0,hurtFlash:0,invulnT:0,knock:new THREE.Vector3(),hugT:0,working:false,idleT:0};
let shieldMouse=false, touchDef=false, hitstop=0, pageFlipT=0, pageFlipDidReset=false;
const actionEdge={jump:false,roll:false,attack:false,interact:false,shieldTap:false};
function facingVec(out){ return out.set(Math.sin(facingP),0,Math.cos(facingP)); }
function groundAt(x,z){ return groundY(x,z)+GY; }
function makeCanvasTex(w,h,draw){ const c=document.createElement('canvas'); c.width=w; c.height=h; draw(c.getContext('2d'),w,h); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
function drawPoly(g,pts,fill,line){ g.beginPath(); pts.forEach((pt,i)=>i?g.lineTo(pt[0],pt[1]):g.moveTo(pt[0],pt[1])); g.closePath(); if(fill){g.fillStyle=fill; g.fill();} if(line){g.strokeStyle=line; g.lineWidth=5; g.lineJoin='round'; g.stroke();} }
function drawCirc(g,x,y,r,fill){ g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fillStyle=fill; g.fill(); }
function buttonEye(g,x,y){ drawCirc(g,x,y,8,'#33241f'); g.strokeStyle='#f7ead0'; g.lineWidth=2.4; g.beginPath(); g.moveTo(x-4,y-4); g.lineTo(x+4,y+4); g.moveTo(x+4,y-4); g.lineTo(x-4,y+4); g.stroke(); }
const patchSideTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[60,148],[26,116],[44,156],[16,168],[54,182],[36,208],[82,192]],'#d9a441','#7a5a3a');
  drawPoly(g,[[92,208],[110,210],[104,242],[86,240]],'#e8d3a0','#7a5a3a');
  drawPoly(g,[[140,206],[158,208],[156,242],[138,240]],'#e8d3a0','#7a5a3a');
  drawPoly(g,[[62,150],[150,138],[178,168],[160,210],[84,214],[58,182]],'#f3e5c3','#7a5a3a');
  drawPoly(g,[[150,138],[198,110],[228,142],[214,184],[172,190],[150,166]],'#f7ecd2','#7a5a3a');
  drawPoly(g,[[178,118],[148,42],[188,56],[204,104]],'#e3b959','#7a5a3a');
  drawPoly(g,[[182,102],[168,64],[190,74],[196,100]],'#f9f0da',null);
  drawPoly(g,[[158,176],[198,182],[190,200],[154,194]],'#b23a2e','#7a2318');
  drawPoly(g,[[166,196],[148,228],[172,226],[184,202]],'#a03226','#7a2318');
  buttonEye(g,192,146); drawCirc(g,224,162,6,'#33241f');
});
const patchFrontTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[84,96],[50,26],[98,52],[108,104]],'#e3b959','#7a5a3a');
  drawPoly(g,[[172,96],[206,26],[158,52],[148,104]],'#e3b959','#7a5a3a');
  drawPoly(g,[[88,190],[168,190],[188,246],[68,246]],'#e8cf96','#7a5a3a');
  drawPoly(g,[[70,96],[186,96],[204,158],[160,200],[96,200],[52,158]],'#f7ecd2','#7a5a3a');
  drawPoly(g,[[96,190],[160,190],[168,204],[88,204]],'#b23a2e','#7a2318');
  drawCirc(g,128,198,8,'#b23a2e');
  buttonEye(g,102,140); buttonEye(g,154,140);
  drawPoly(g,[[120,158],[136,158],[128,170]],'#33241f',null);
});
const patchBackTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[84,96],[50,26],[98,52],[108,104]],'#d9a441','#7a5a3a');
  drawPoly(g,[[172,96],[206,26],[158,52],[148,104]],'#d9a441','#7a5a3a');
  drawPoly(g,[[88,188],[168,188],[184,246],[72,246]],'#e8cf96','#7a5a3a');
  drawPoly(g,[[70,96],[186,96],[202,156],[158,198],[98,198],[54,156]],'#eedaac','#7a5a3a');
  drawPoly(g,[[104,150],[128,196],[152,150],[140,214],[128,232],[116,214]],'#d9a441','#7a5a3a');
  drawCirc(g,128,192,11,'#b23a2e');
});
const houndSideTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[86,208],[104,210],[98,244],[80,242]],'#171211','#000');
  drawPoly(g,[[146,206],[162,208],[158,244],[140,240]],'#171211','#000');
  drawPoly(g,[[62,150],[92,116],[110,144],[138,114],[164,146],[196,152],[202,198],[150,216],[82,212],[54,182]],'#2b2220','#000');
  drawPoly(g,[[104,128],[120,96],[134,130]],'#171211','#000');
  drawPoly(g,[[146,122],[164,92],[176,126]],'#171211','#000');
  drawPoly(g,[[54,158],[18,128],[34,166],[8,182],[46,192]],'#171211','#000');
  drawCirc(g,22,140,6,'#ff8a2a');
  drawPoly(g,[[174,130],[226,126],[244,158],[222,192],[184,198],[166,166]],'#332724','#000');
  drawPoly(g,[[196,182],[208,196],[214,180]],'#e8dcc0',null);
  drawPoly(g,[[214,186],[226,198],[230,182]],'#e8dcc0',null);
  drawCirc(g,210,152,9,'#ff8a2a'); drawCirc(g,210,152,4,'#ffd23e');
});
const houndFrontTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[84,104],[52,30],[98,62],[112,108]],'#171211','#000');
  drawPoly(g,[[172,104],[204,30],[158,62],[144,108]],'#171211','#000');
  drawPoly(g,[[88,196],[104,214],[98,248],[78,244]],'#171211','#000');
  drawPoly(g,[[150,196],[168,214],[164,248],[144,242]],'#171211','#000');
  drawPoly(g,[[64,104],[128,82],[192,104],[202,162],[160,210],[96,210],[54,162]],'#2b2220','#000');
  drawCirc(g,100,142,9,'#ff8a2a'); drawCirc(g,156,142,9,'#ff8a2a');
  drawCirc(g,100,142,4,'#ffd23e'); drawCirc(g,156,142,4,'#ffd23e');
  drawPoly(g,[[96,186],[108,204],[118,188]],'#e8dcc0',null);
  drawPoly(g,[[122,192],[134,208],[142,192]],'#e8dcc0',null);
  drawPoly(g,[[148,188],[160,204],[168,186]],'#e8dcc0',null);
  drawCirc(g,128,168,10,'#ff7a22');
});
const houndBackTex=makeCanvasTex(256,256,g=>{
  drawPoly(g,[[84,104],[52,30],[98,62],[112,108]],'#171211','#000');
  drawPoly(g,[[172,104],[204,30],[158,62],[144,108]],'#171211','#000');
  drawPoly(g,[[88,198],[104,216],[98,248],[78,244]],'#171211','#000');
  drawPoly(g,[[150,198],[168,216],[164,248],[144,242]],'#171211','#000');
  drawPoly(g,[[64,104],[128,80],[192,104],[200,160],[158,210],[98,210],[56,160]],'#241d1b','#000');
  drawPoly(g,[[100,120],[116,84],[130,122]],'#0f0c0b',null);
  drawPoly(g,[[138,118],[156,84],[168,122]],'#0f0c0b',null);
  drawPoly(g,[[112,190],[128,240],[144,190],[134,214],[122,214]],'#171211','#000');
  drawCirc(g,128,222,6,'#ff8a2a');
});
const shieldTex=makeCanvasTex(256,256,g=>{
  drawCirc(g,128,128,112,'#315f7d'); g.beginPath(); g.arc(128,128,112,0,Math.PI*2); g.strokeStyle='#d9a441'; g.lineWidth=14; g.stroke();
  drawCirc(g,128,128,80,'#3f7596');
  drawCirc(g,128,128,32,'#d9a441'); g.beginPath(); g.arc(128,128,32,0,Math.PI*2); g.strokeStyle='#7a5a3a'; g.lineWidth=5; g.stroke();
  for(let i=0;i<8;i++){ const a=i/8*Math.PI*2; drawCirc(g,128+Math.cos(a)*94,128+Math.sin(a)*94,7,'#e8dcc0'); }
});
const slashTex=makeCanvasTex(256,192,g=>{
  g.lineCap='round'; g.strokeStyle='rgba(255,250,235,0.95)'; g.lineWidth=34;
  g.beginPath(); g.arc(30,180,150,-0.5,1.05); g.stroke();
  g.strokeStyle='rgba(255,190,110,0.9)'; g.lineWidth=13;
  g.beginPath(); g.arc(30,180,150,-0.35,0.9); g.stroke();
});
const heartTex=makeCanvasTex(128,128,g=>{
  g.beginPath(); g.moveTo(64,108);
  g.bezierCurveTo(10,70,14,28,42,24); g.bezierCurveTo(56,22,64,32,64,42);
  g.bezierCurveTo(64,32,72,22,86,24); g.bezierCurveTo(114,28,118,70,64,108);
  g.closePath(); g.fillStyle='#d84434'; g.fill(); g.strokeStyle='#8f2418'; g.lineWidth=5; g.stroke();
});
const sparkTex=makeCanvasTex(128,128,g=>{
  g.beginPath(); const pts=[]; for(let i=0;i<16;i++){ const a=i/16*Math.PI*2, r=i%2?18:52; pts.push([64+Math.cos(a)*r,64+Math.sin(a)*r]); }
  drawPoly(g,pts,'#ffb050','#a34d12');
});
const sootTex=makeCanvasTex(128,128,g=>{
  const gr=g.createRadialGradient(64,64,4,64,64,58);
  gr.addColorStop(0,'rgba(36,28,26,0.95)'); gr.addColorStop(0.7,'rgba(36,28,26,0.55)'); gr.addColorStop(1,'rgba(36,28,26,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const scrapTex=makeCanvasTex(128,128,g=>{
  drawPoly(g,[[18,100],[64,22],[110,100]],'#f1e3bd','#7a5a3a');
  g.strokeStyle='#c9972f'; g.lineWidth=5; g.setLineDash([9,7]); g.beginPath(); g.moveTo(36,88); g.lineTo(64,44); g.lineTo(92,88); g.closePath(); g.stroke(); g.setLineDash([]);
});
const berryTex=makeCanvasTex(128,128,g=>{
  drawPoly(g,[[64,24],[88,44],[64,62],[40,44]],'#6d9a5f','#3d5a34');
  drawCirc(g,44,74,17,'#c22f3a'); drawCirc(g,68,82,19,'#d84434'); drawCirc(g,88,68,15,'#c22f3a'); drawCirc(g,62,102,14,'#a82633');
  drawCirc(g,40,68,5,'#ffd9c9'); drawCirc(g,64,76,6,'#ffd9c9');
});
const tornTex=makeCanvasTex(256,512,g=>{
  const R=mulberry(777);
  drawPoly(g,[[26,0],[230,0],[214,512],[42,512]],'#3d2b21',null);
  g.fillStyle='#e8dcc0';
  g.beginPath(); g.moveTo(0,0); for(let y=0;y<=512;y+=32)g.lineTo(18+R()*26,y); g.lineTo(0,512); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(256,0); for(let y=0;y<=512;y+=32)g.lineTo(256-(18+R()*26),y); g.lineTo(256,512); g.closePath(); g.fill();
  for(let i=0;i<260;i++){ g.fillStyle='rgba(232,220,192,'+(0.05+R()*0.16).toFixed(2)+')'; g.fillRect(30+R()*196,R()*512,2.4,2.4); }
});
tornTex.wrapS=tornTex.wrapT=THREE.RepeatWrapping; tornTex.repeat.set(1,12);
const bridgeTex=makeCanvasTex(256,256,g=>{
  g.fillStyle='#c9a166'; g.fillRect(0,0,256,256);
  g.strokeStyle='#7a5a3a'; g.lineWidth=6;
  for(let x=42;x<256;x+=42){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,256); g.stroke(); }
  g.strokeStyle='#c9972f'; g.lineWidth=4; g.setLineDash([10,8]);
  g.beginPath(); g.moveTo(14,20); g.lineTo(242,20); g.moveTo(14,236); g.lineTo(242,236); g.stroke(); g.setLineDash([]);
  g.strokeStyle='rgba(60,40,26,0.5)'; g.lineWidth=3; g.beginPath(); g.moveTo(70,256); g.lineTo(96,180); g.lineTo(82,120); g.stroke();
});
const signTex=makeCanvasTex(256,160,g=>{
  g.fillStyle='#f4ead2'; g.fillRect(10,10,236,140); g.strokeStyle='#7a5a3a'; g.lineWidth=8; g.strokeRect(10,10,236,140);
  drawPoly(g,[[52,118],[88,58],[124,118]],'#f1e3bd','#7a5a3a');
  g.beginPath(); g.arc(176,88,34,0,Math.PI*2); g.strokeStyle='#c9972f'; g.lineWidth=9; g.stroke();
  g.beginPath(); g.arc(176,88,18,0,Math.PI*2); g.strokeStyle='#7a5a3a'; g.lineWidth=5; g.stroke();
});
const bookmarkTex=makeCanvasTex(128,256,g=>{
  drawPoly(g,[[22,6],[106,6],[106,250],[64,208],[22,250]],'#b23a2e','#7a2318');
  drawCirc(g,64,52,17,'#f4ead2'); drawCirc(g,64,52,9,'#c9972f');
});
const warningTex=makeCanvasTex(256,192,g=>{
  g.beginPath(); const pts=[]; for(let i=0;i<20;i++){ const a=i/20*Math.PI*2, r=i%2?74:98; pts.push([128+Math.cos(a)*r*1.18,96+Math.sin(a)*r*0.82]); }
  drawPoly(g,pts,'#fff8e6','#33241f');
  g.strokeStyle='#33241f'; g.lineWidth=13; g.lineJoin='round'; g.lineCap='round';
  g.beginPath(); g.moveTo(66,58); g.lineTo(150,84); g.lineTo(88,110); g.lineTo(172,134); g.stroke();
});
function spriteMat(tex){ return new THREE.MeshBasicMaterial({map:tex,transparent:true,alphaTest:0.35,side:THREE.DoubleSide}); }
function flatCard(tex,w,h,ry=0){ const m=new THREE.Mesh(cardGeo,spriteMat(tex)); m.scale.set(w,h,1); m.rotation.y=ry; return m; }
/* Patch, the origami fox-cub companion */
const patchFox=new THREE.Group(), patchFoxBody=new THREE.Group();
patchFox.add(patchFoxBody); scene.add(patchFox);
const patchFront=flatCard(patchFrontTex,0.82,0.78,0);
const patchBack=flatCard(patchBackTex,0.82,0.78,Math.PI);
const patchSide=flatCard(patchSideTex,1.02,0.78,Math.PI/2); patchSide.scale.x*=-1;
patchFoxBody.add(patchFront,patchBack,patchSide);
patchFox.position.set(1.2,groundAt(1.2,23.5),23.5); patchFox.rotation.y=Math.PI;
patchFox.visible=false; /* the dog (Patch) removed — original solo Bram build */
const patchState={facing:Math.PI,hop:0,speedSm:0,pinned:false,pinT:0};
const patchContact=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({map:fpPrintTex,transparent:true,opacity:0.85,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
patchContact.scale.set(0.55,1,0.42); patchContact.renderOrder=2; patchContact.visible=false; scene.add(patchContact);
/* hero combat overlays: raised shield + sword slash */
const shieldCard=new THREE.Mesh(new THREE.PlaneGeometry(0.92,0.92),spriteMat(shieldTex));
shieldCard.position.set(0,1.0,0.46); shieldCard.visible=false; puppetBody.add(shieldCard);
const slashCard=new THREE.Mesh(new THREE.PlaneGeometry(1.55,1.15),new THREE.MeshBasicMaterial({map:slashTex,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
slashCard.position.set(0,1.05,0.62); slashCard.visible=false; slashCard.renderOrder=8; puppetBody.add(slashCard);
/* torn gorge + fold bridge */
const tornGeo=new THREE.PlaneGeometry(GYM.gorgeX1-GYM.gorgeX0+0.8,116,4,150); tornGeo.rotateX(-Math.PI/2);
{ const tp=tornGeo.attributes.position, midX=(GYM.gorgeX0+GYM.gorgeX1)/2;
  for(let i=0;i<tp.count;i++){ tp.setY(i,groundY(tp.getX(i)+midX,tp.getZ(i))+GY+0.018); }
  tornGeo.computeVertexNormals(); }
const tornStrip=new THREE.Mesh(tornGeo,new THREE.MeshBasicMaterial({map:tornTex,transparent:true,alphaTest:0.3,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
tornStrip.position.set((GYM.gorgeX0+GYM.gorgeX1)/2,0,0); tornStrip.renderOrder=1; scene.add(tornStrip);
const bridgePivot=new THREE.Group();
bridgePivot.position.set(GYM.gorgeX0-0.2,groundAt(GYM.gorgeX0,GYM.bridgeZ)+0.06,GYM.bridgeZ);
const bridgeGeo=new THREE.PlaneGeometry(2.8,2.7); bridgeGeo.rotateX(-Math.PI/2);
const bridgeCard=new THREE.Mesh(bridgeGeo,new THREE.MeshBasicMaterial({map:bridgeTex,side:THREE.DoubleSide}));
bridgeCard.position.x=1.3; bridgePivot.add(bridgeCard); scene.add(bridgePivot);
bridgePivot.rotation.z=1.35; /* folded up at the west bank; folds DOWN flat across the gorge when built */
const bridgeState={progress:0,built:false,workT:0};
/* build point sign + gold-thread loops showing scraps carried */
const buildGroup=new THREE.Group();
buildGroup.position.set(GYM.buildPoint.x,groundAt(GYM.buildPoint.x,GYM.buildPoint.z),GYM.buildPoint.z);
buildGroup.rotation.y=-Math.PI/2; scene.add(buildGroup);
const buildPost=new THREE.Mesh(cardGeo,new THREE.MeshBasicMaterial({color:0x7a5a3a,side:THREE.DoubleSide}));
buildPost.scale.set(0.16,0.75,1); buildGroup.add(buildPost);
const buildSign=flatCard(signTex,1.35,0.85,0); buildSign.position.set(0,0.45,0.02); buildGroup.add(buildSign);
const buildRings=[];
for(let i=0;i<3;i++){ const ring=new THREE.Mesh(new THREE.RingGeometry(0.09,0.15,20),new THREE.MeshBasicMaterial({color:0xd9a441,transparent:true,opacity:0.18,side:THREE.DoubleSide,depthWrite:false}));
  ring.position.set(-0.3+i*0.3,0.34,0.07); buildGroup.add(ring); buildRings.push(ring); }
/* scraps, berry, bookmark marker */
function gymCard(tex,w,h,x,z,yOff=0.25){ const m=flatCard(tex,w,h,0); m.position.set(x,groundAt(x,z)+yOff,z); scene.add(m); return m; }
const scrapItems=[];
for(const sp of GYM.scraps){ const m=gymCard(scrapTex,0.52,0.44,sp.x,sp.z,(sp.high||0)+0.25); scrapItems.push({mesh:m,x:sp.x,z:sp.z,high:sp.high||0,collected:false,ph:rnd(0,6)}); }
const houndDrop=gymCard(scrapTex,0.52,0.44,GYM.houndHome.x,GYM.houndHome.z,0.25); houndDrop.visible=false;
const dropItem={mesh:houndDrop,x:GYM.houndHome.x,z:GYM.houndHome.z,high:0,collected:true,ph:0};
scrapItems.push(dropItem);
const berryItem={mesh:gymCard(berryTex,0.62,0.52,GYM.berry.x,GYM.berry.z,0.3),x:GYM.berry.x,z:GYM.berry.z,collected:false,ph:rnd(0,6),berry:true};
const bookmarkMarker=flatCard(bookmarkTex,0.34,1.15,0);
bookmarkMarker.position.set(GYM.bookmarkWest.x,groundAt(GYM.bookmarkWest.x,GYM.bookmarkWest.z),GYM.bookmarkWest.z); scene.add(bookmarkMarker);
const bookmarkPos=new THREE.Vector3(GYM.bookmarkWest.x,0,GYM.bookmarkWest.z); let bookmarkEast=false;
/* the Soot Hound */
const houndGroup=new THREE.Group(), houndBody=new THREE.Group();
houndGroup.add(houndBody); scene.add(houndGroup);
const houndFront=flatCard(houndFrontTex,1.25,1.5,0);
const houndBack=flatCard(houndBackTex,1.25,1.5,Math.PI);
const houndSide=flatCard(houndSideTex,2.05,1.5,Math.PI/2); houndSide.scale.x*=-1;
houndBody.add(houndFront,houndBack,houndSide);
houndGroup.position.set(GYM.houndHome.x,groundAt(GYM.houndHome.x,GYM.houndHome.z),GYM.houndHome.z);
houndGroup.visible=false; /* Soot Hound removed with the dog */
const houndContact=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({map:fpPrintTex,transparent:true,opacity:0.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
houndContact.scale.set(1.6,1,1.1); houndContact.renderOrder=2; houndContact.visible=false; scene.add(houndContact);
const houndState={hp:HOUNDCFG.hp,state:'idle',t:0,facing:Math.PI,vel:new THREE.Vector3(),lungeDir:new THREE.Vector3(),targetKind:'player',pinT:0,respawnT:0,flashT:0,hitDone:false,growled:false};
const warningBubble=new THREE.Mesh(new THREE.PlaneGeometry(0.85,0.64),spriteMat(warningTex));
warningBubble.visible=false; warningBubble.renderOrder=9; scene.add(warningBubble);
/* burst FX pools: paper hearts, sparks, soot */
function makeBurst(tex,color,n,size,additive){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
  const mat=new THREE.PointsMaterial({map:tex,color,size,transparent:true,opacity:0,depthWrite:false,sizeAttenuation:true,blending:additive?THREE.AdditiveBlending:THREE.NormalBlending});
  const pts=new THREE.Points(geo,mat); pts.frustumCulled=false; pts.renderOrder=10; scene.add(pts);
  return {pts,vel:new Float32Array(n*3),n,life:0};
}
const bursts={hearts:makeBurst(heartTex,0xff7a68,14,0.24,true),sparks:makeBurst(sparkTex,0xffc060,18,0.2,true),gold:makeBurst(sparkTex,0xffe28a,18,0.22,true),soot:makeBurst(sootTex,0x554840,22,0.3,false),ink:makeBurst(sootTex,0xb23a2e,16,0.26,false)};
function spawnBurst(b,x,y,z,spread=1.6,up=2.2){
  const pos=b.pts.geometry.attributes.position;
  for(let i=0;i<b.n;i++){ const a=rnd(0,Math.PI*2), r=rnd(0.1,spread);
    pos.setXYZ(i,x+Math.cos(a)*r*0.4,y+rnd(-0.2,0.3),z+Math.sin(a)*r*0.4);
    b.vel[i*3]=Math.cos(a)*r*1.4; b.vel[i*3+1]=rnd(up*0.4,up); b.vel[i*3+2]=Math.sin(a)*r*1.4; }
  pos.needsUpdate=true; b.life=1; b.pts.material.opacity=1;
}
const _bv=new THREE.Vector3(), _bw=new THREE.Vector3();
function pushOutColliders(pos,radius){
  for(const p of popups){ if(p.prog<0.55)continue;
    const dx=pos.x-p.x,dz=pos.z-p.z;
    if(dx*dx+dz*dz>(p.bound+radius)*(p.bound+radius))continue;
    const cs=Math.cos(p.ry),sn=Math.sin(p.ry);
    let lx=(dx*cs-dz*sn)/p.s, lz=(dx*sn+dz*cs)/p.s; let pushed=false;
    for(const c of p.colliders){ const ox=lx-c.lx,oz=lz-c.lz,ex=ox/(c.rx+radius/p.s),ez=oz/(c.rz+radius/p.s),q=ex*ex+ez*ez;
      if(q<1){ if(q>1e-6){ const f=1.02/Math.sqrt(q); lx=c.lx+ox*f; lz=c.lz+oz*f; } else { lx=c.lx+(c.rx+radius/p.s)*1.02; lz=c.lz; } pushed=true; } }
    if(pushed){ pos.x=p.x+(lx*cs+lz*sn)*p.s; pos.z=p.z+(-lx*sn+lz*cs)*p.s; }
  }
}
const bookmarkEl=document.getElementById('bookmark'), hurtEl=document.getElementById('hurtFlash'), flipEl=document.getElementById('pageFlip');
function updateHeartsHUD(){
  document.querySelectorAll('.heartSeal').forEach((el,i)=>el.classList.toggle('torn',i>=playerState.hearts));
  document.querySelectorAll('.scrapSeal').forEach((el,i)=>el.classList.toggle('got',i<playerState.scraps));
}
function resetHound(){
  const hs=houndState; hs.hp=HOUNDCFG.hp; hs.state='idle'; hs.t=0; hs.vel.set(0,0,0); hs.pinT=0; hs.flashT=0; hs.hitDone=false; hs.growled=false;
  houndGroup.position.set(GYM.houndHome.x,groundAt(GYM.houndHome.x,GYM.houndHome.z),GYM.houndHome.z);
  houndGroup.rotation.set(0,0,0); houndBody.scale.set(1,1,1); houndBody.rotation.set(0,0,0);
  houndGroup.visible=false; /* stays removed (was: visible=true on reset) */
  [houndFront,houndBack,houndSide].forEach(c=>c.material.color.set(0xffffff));
}
function damageHound(dmg,isParry){
  const hs=houndState; if(hs.state==='defeated')return false;
  hs.hp-=dmg; hs.flashT=0.12; hitstop=0.05;
  [houndFront,houndBack,houndSide].forEach(c=>c.material.color.set(0xffd9c9));
  spawnBurst(isParry?bursts.gold:bursts.sparks,houndGroup.position.x,houndGroup.position.y+1.1,houndGroup.position.z,1.1,2.6);
  playSfx(isParry?'shieldParry':'swordHit',isParry?0.7:0.6,isParry?1:0.95+rnd(0,0.12));
  if(patchState.pinned){ patchState.pinned=false; patchState.pinT=0; playSfx('patchYip',0.35,1.2); }
  _bv.set(houndGroup.position.x-playerPos.x,0,houndGroup.position.z-playerPos.z);
  if(_bv.lengthSq()>0.001)_bv.normalize();
  if(hs.hp<=0){
    hs.state='defeated'; hs.respawnT=HOUNDCFG.respawnSec; hs.vel.set(0,0,0);
    spawnBurst(bursts.soot,houndGroup.position.x,houndGroup.position.y+0.8,houndGroup.position.z,1.8,2.4);
    playSfx('paperTear',0.55,0.8);
    dropItem.collected=false; dropItem.x=houndGroup.position.x; dropItem.z=houndGroup.position.z;
    dropItem.mesh.visible=true; dropItem.mesh.position.set(dropItem.x,groundAt(dropItem.x,dropItem.z)+0.25,dropItem.z);
    return true;
  }
  hs.state='staggered'; hs.t=isParry?HOUNDCFG.staggerSec:0.45; hs.vel.copy(_bv).multiplyScalar(isParry?1.2:2.2);
  return true;
}
function damagePlayer(dirX,dirZ){
  const ps=playerState; if(ps.invulnT>0||pageFlipT>0)return;
  ps.hearts=Math.max(0,ps.hearts-1); ps.hurtFlash=1; ps.invulnT=PCFG.hurtInvulnSec; ps.blockHeat=0;
  ps.knock.x=dirX*4.2; ps.knock.z=dirZ*4.2;
  spawnBurst(bursts.ink,playerPos.x,playerPos.y+1.2,playerPos.z,0.8,2);
  playSfx('paperTear',0.65,1);
  updateHeartsHUD();
  if(ps.hearts<=0)startPageFlip();
}
function startPageFlip(){ if(pageFlipT>0)return; pageFlipT=0.001; pageFlipDidReset=false; playSfx('pageTurn',0.6,0.8); }
function resetAfterFlip(){
  const ps=playerState;
  ps.hearts=PCFG.maxHearts; ps.baseY=0; ps.shieldJammed=false; ps.invulnT=1; ps.vy=0; ps.airY=0; ps.grounded=true; ps.knock.set(0,0,0); ps.rollT=0; ps.attackT=0; ps.hugT=0; ps.blockHeat=0;
  playerPos.set(bookmarkPos.x,groundAt(bookmarkPos.x,bookmarkPos.z),bookmarkPos.z);
  patchFox.position.set(playerPos.x-1.1,groundAt(playerPos.x-1.1,playerPos.z+0.6),playerPos.z+0.6);
  patchState.pinned=false; patchState.pinT=0;
  resetHound(); updateHeartsHUD();
  pageTest.jammed=false; pageTest.angle=0; pageTest.falling=false; pageTest.grabbed=false; /* R34: a flip resets the test page clean */
  shieldProp.visible=false; resetCrow();
}
updateHeartsHUD();


/* ---------- paper rustle sound (WebAudio filtered noise) ---------- */
let actx=null,master=null,lastRustle=0; /* R33: all sound is recorded files, no synth placeholders */
function ensureAudio(){
  if(actx){ if(actx.state==='suspended')actx.resume(); return; }
  try{
    actx=new (window.AudioContext||window.webkitAudioContext)();
    master=actx.createGain(); master.gain.value=0.6; master.connect(actx.destination);
    /* burning-house secret removed: no burn loop is loaded */
  }catch(e){}
}
const sfxBuffers=new Map(), sfxLoading=new Set(), sfxWarned=new Set();
function loadSfx(name){ /* R33 recorded foley only: fetch lazily on first use, warn once if missing */
  const path=(ASHENFALL_CONFIG.audio.files||{})[name];
  if(!path||!actx||sfxBuffers.has(name)||sfxLoading.has(name))return;
  sfxLoading.add(name);
  fetch(path,{cache:'no-cache'})
    .then(res=>{ const ct=(res.headers.get('content-type')||'').toLowerCase();
      if(!res.ok||ct.includes('text/html'))throw new Error('missing or non-audio response ('+res.status+' '+(ct||'no content-type')+')');
      return res.arrayBuffer(); })
    .then(ab=>actx.decodeAudioData(ab))
    .then(buf=>{ sfxBuffers.set(name,buf); sfxLoading.delete(name); })
    .catch(err=>{ sfxLoading.delete(name);
      if(!sfxWarned.has(name)){ sfxWarned.add(name); console.warn('[Ashenfall] Recorded audio unavailable: '+path+' (expected public/audio/'+path.split('/').pop()+') — that sound will stay silent.',err); } });
}
function playSfx(name,vol=0.5,rate=1){
  if(!actx||!master)return;
  const buf=sfxBuffers.get(name);
  if(!buf){ loadSfx(name); return; }
  try{
    const now=actx.currentTime;
    const src=actx.createBufferSource(); src.buffer=buf; src.playbackRate.value=rate;
    const gn=actx.createGain();
    gn.gain.setValueAtTime(Math.max(0.001,vol),now);
    gn.gain.exponentialRampToValueAtTime(0.001,now+Math.max(0.06,buf.duration/Math.max(0.2,rate)));
    src.connect(gn); gn.connect(master); src.start(now);
  }catch(e){}
}
function rustle(vol){
  if(!actx)return;
  const now=actx.currentTime;
  if(now-lastRustle<0.13)return;
  lastRustle=now;
  playSfx('paperRustle',clamp(vol*0.9,0.02,0.6),0.92+Math.random()*0.22);
}

let burnGain=null,burnAudioSrc=null,burnAudioLoading=false,burnAudioWarned=false;
function loadBurnAudio(){ return; /* burning-house secret removed */ /* R32: recorded burn loop only — no synthesized fallback. Missing file = silence + one warning. */
  if(!actx||!master||burnAudioSrc||burnAudioLoading)return;
  burnAudioLoading=true;
  const burnPath=ASHENFALL_CONFIG.audio.burnLoop;
  fetch(burnPath,{cache:'no-cache'})
    .then(res=>{
      const ct=(res.headers.get('content-type')||'').toLowerCase();
      if(!res.ok||ct.includes('text/html'))throw new Error('missing or non-audio response ('+res.status+' '+(ct||'no content-type')+')');
      return res.arrayBuffer();
    })
    .then(ab=>actx.decodeAudioData(ab))
    .then(buf=>{
      burnGain=actx.createGain(); burnGain.gain.value=0;
      const src=actx.createBufferSource(); src.buffer=buf; src.loop=true;
      src.connect(burnGain); burnGain.connect(master); src.start();
      burnAudioSrc=src; burnAudioLoading=false;
    })
    .catch(err=>{
      burnAudioLoading=false;
      if(!burnAudioWarned){ burnAudioWarned=true; console.warn('[Ashenfall] Burn audio unavailable at '+burnPath+' — burn will stay silent. Expected file: public/audio/house-burn-loop.wav',err); }
    });
}

/* ---------- input: keys + orbit drag + touch joystick ---------- */
const keys=new Set();
function applyCompare(m){ /* R22: OLD = pre-Round20 constants, NEW = Round20 set */
  cmpMode=m; const old=m==='OLD';
  scene.fog.near=old?60:42; scene.fog.far=old?150:115;
  tiltShader.uniforms.uRange.value=old?0.17:0.19;
  tiltShader.uniforms.uMaxBlur.value=old?0.0075:0.013;
  if(fxPass){ fxPass.uniforms.uRange.value=old?0.17:0.19; fxPass.uniforms.uMaxBlur.value=old?0.0075:0.013; }
  blobOpacity=old?0.38:0.46;
  camPitch=old?0.46:0.62;
}
addEventListener('keydown',e=>{keys.add(e.code); ensureAudio(); if(!e.repeat){ if(e.code==='Space')actionEdge.jump=true; if(e.code==='KeyQ')actionEdge.roll=true; if(e.code==='KeyJ')actionEdge.attack=true; if(e.code==='KeyE')actionEdge.interact=true; if(e.code==='KeyK')actionEdge.shieldTap=true; } /* R33 gym actions (no tutorial text in play) */ if(e.code==='KeyR'){camYaw=0; camPitch=(cmpMode==='NEW'?0.62:0.46); camDist=7.5;} if(e.code==='KeyB'){applyGround((groundIdx+1)%GROUND_STYLES.length);} /* R25: B cycles ground style A/B/C/D */ if(e.code==='KeyC'){applyCompare(cmpMode==='NEW'?'OLD':'NEW');} if(e.code==='KeyH')document.body.classList.toggle('debug'); /* R31: ALL debug text behind one key (H), hidden by default */ if(e.code==='KeyT')fxOn=!fxOn; if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();});
addEventListener('keyup',e=>keys.delete(e.code));
let camYaw=0,camPitch=0.62,camDist=7.5;
let cmpMode='NEW',blobOpacity=0.46; /* R24: groundIdx lives with GROUNDS */
const pointers=new Map();
let joyVec={x:0,y:0};
const joyEl=document.getElementById('joy'), nub=document.getElementById('nub');
if(matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
joyEl.addEventListener('pointerdown',e=>{ensureAudio(); try{joyEl.setPointerCapture(e.pointerId);}catch(_){} joyMove(e);});
joyEl.addEventListener('pointermove',e=>{if(e.buttons)joyMove(e);});
const joyEnd=()=>{joyVec={x:0,y:0}; nub.style.transform='translate(-50%,-50%)';};
joyEl.addEventListener('pointerup',joyEnd); joyEl.addEventListener('pointercancel',joyEnd);
let touchUse=false;
document.querySelectorAll('#touchBtns button').forEach(btn=>{
  const act=btn.dataset.act;
  const down=e=>{ e.preventDefault(); ensureAudio();
    if(act==='jump')actionEdge.jump=true; else if(act==='roll')actionEdge.roll=true;
    else if(act==='atk')actionEdge.attack=true; else if(act==='use'){actionEdge.interact=true; touchUse=true;}
    else if(act==='def'){ touchDef=true; actionEdge.shieldTap=true; } };
  const up=e=>{ e.preventDefault(); if(act==='use')touchUse=false; if(act==='def')touchDef=false; };
  btn.addEventListener('pointerdown',down); btn.addEventListener('pointerup',up);
  btn.addEventListener('pointercancel',up); btn.addEventListener('pointerleave',up);
});
function joyMove(e){
  const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  let dx=e.clientX-cx,dy=e.clientY-cy; const d=Math.hypot(dx,dy),max=42;
  if(d>max){dx=dx/d*max;dy=dy/d*max;}
  nub.style.transform=`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joyVec={x:dx/max,y:-dy/max};
}
renderer.domElement.addEventListener('pointerdown',e=>{
  ensureAudio();
  if(document.pointerLockElement===renderer.domElement){ if(e.button===0)actionEdge.attack=true; if(e.button===2){ shieldMouse=true; actionEdge.shieldTap=true; } return; } /* R33: locked mouse = sword / shield */
  /* click locks the mouse into the game: move mouse = look around,
     no button held. ESC releases. Drag-look below stays as fallback. */
  if(e.pointerType==='mouse'){ try{ const r=renderer.domElement.requestPointerLock(); if(r&&r.catch)r.catch(()=>{}); }catch(err){} }
  try{ renderer.domElement.setPointerCapture(e.pointerId); }catch(_){} /* R21fix: invalid once pointer-lock engages — drag fallback still tracks via the element listener */
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
});
renderer.domElement.addEventListener('mousemove',e=>{
  if(document.pointerLockElement!==renderer.domElement)return;
  camYaw-=e.movementX*0.003;
  camPitch=clamp(camPitch+e.movementY*0.0022,0.16,1.02);
});
renderer.domElement.addEventListener('pointermove',e=>{
  const p=pointers.get(e.pointerId); if(!p)return;
  camYaw-=(e.clientX-p.x)*0.005; camPitch=clamp(camPitch+(e.clientY-p.y)*0.004,0.16,1.02);
  p.x=e.clientX; p.y=e.clientY;
});
const endPointer=e=>pointers.delete(e.pointerId);
addEventListener('pointerup',e=>{ if(e.button===2)shieldMouse=false; });
addEventListener('contextmenu',e=>{ if(e.target===renderer.domElement)e.preventDefault(); });
renderer.domElement.addEventListener('pointerup',endPointer);
renderer.domElement.addEventListener('pointercancel',endPointer);
renderer.domElement.addEventListener('wheel',e=>{camDist=clamp(camDist+e.deltaY*0.02,4.5,30);},{passive:true});
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  if(composer)composer.setSize(innerWidth,innerHeight);
});

/* ---------- miniature post: tilt-shift band + saturation lift in
   focus (painted-miniature colours), vignette, animated grain, warm
   grade — the LittleBigPlanet miniature recipe. Toggle with T. */
let composer=null, fxPass=null, fxOn=true;
const tiltShader={
  uniforms:{tDiffuse:{value:null},uTime:{value:0},uFocus:{value:0.50},uRange:{value:0.19},uMaxBlur:{value:0.013}},
  vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader:`
    uniform sampler2D tDiffuse; uniform float uTime,uFocus,uRange,uMaxBlur; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    void main(){
      vec3 col=texture2D(tDiffuse,vUv).rgb;
      float d=abs(vUv.y-uFocus);
      float amt=smoothstep(uRange,uRange+0.32,d)*uMaxBlur;
      if(amt>0.0002){
        vec3 acc=col; float wsum=1.0;
        for(int i=-4;i<=4;i++){ if(i==0)continue; float fi=float(i); float w=1.0-abs(fi)/5.0;
          acc+=texture2D(tDiffuse,vUv+vec2(0.0,fi*amt)).rgb*w; wsum+=w; }
        col=acc/wsum;
      }
      float lum=dot(col,vec3(0.299,0.587,0.114));
      float inBand=1.0-smoothstep(uRange,uRange+0.32,d);
      col=mix(col, mix(vec3(lum),col,1.16), inBand*0.7);
      float vig=smoothstep(0.98,0.42,length(vUv-0.5)*1.35);
      col*=mix(0.80,1.0,vig);
      col+=(hash(vUv*vec2(1920.0,1080.0)+fract(uTime*13.7))-0.5)*0.030;
      col*=vec3(1.01,0.995,0.97);
      gl_FragColor=vec4(col,1.0);
    }`
};
import('three/addons/postprocessing/EffectComposer.js').then(async E=>{
  const R=await import('three/addons/postprocessing/RenderPass.js');
  const S=await import('three/addons/postprocessing/ShaderPass.js');
  const O=await import('three/addons/postprocessing/OutputPass.js');
  renderer.info.autoReset=false;
  composer=new E.EffectComposer(renderer,new THREE.WebGLRenderTarget(1,1,{samples:4,type:THREE.HalfFloatType}));
  composer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  composer.setSize(innerWidth,innerHeight);
  composer.addPass(new R.RenderPass(scene,camera));
  fxPass=new S.ShaderPass(tiltShader);
  composer.addPass(fxPass);
  composer.addPass(new O.OutputPass());
}).catch(()=>{composer=null;});

/* ---------- main loop ---------- */
const statsEl=document.getElementById('stats');
const clock=new THREE.Clock();
const playerPos=puppet.position;
const camTarget=new THREE.Vector3().copy(playerPos);
let statTime=0,statFrames=0,statFps=0;
const _wish=new THREE.Vector3();

/* ---------- R34 HOLD THE PAGE: grey-box test page (SW corner) ----------
   One ribbon crank tilts the whole page on its west hinge. Houses fold
   up with the angle; rooftops meet into a plank path at mid-lift. Jam
   the shield in the fold to hold the angle shieldless, or let go: WHUMP.
   Patch runs to the arch — be sure he is sheltered before you slam. */
const PG=ASHENFALL_CONFIG.pageTest;
const pageHouseTex=makeCanvasTex(256,256,g=>{
  g.fillStyle='#8f8a80'; g.fillRect(30,96,196,150);
  drawPoly(g,[[10,100],[128,26],[246,100]],'#5f5a52','#3d3a34');
  g.fillStyle='#4a463f'; g.fillRect(108,168,42,78);
  g.fillStyle='#d8c9a3'; g.fillRect(52,132,34,34); g.fillRect(172,132,34,34);
  g.fillStyle='#6e6a60'; g.fillRect(196,52,22,52);
});
const crateTex=makeCanvasTex(128,128,g=>{
  g.fillStyle='#9a8f7a'; g.fillRect(8,8,112,112); g.strokeStyle='#5f5545'; g.lineWidth=8; g.strokeRect(8,8,112,112);
  g.beginPath(); g.moveTo(10,10); g.lineTo(118,118); g.moveTo(118,10); g.lineTo(10,118); g.stroke();
});
const crowTex=makeCanvasTex(256,192,g=>{
  drawPoly(g,[[60,112],[14,88],[34,122],[12,142],[64,138]],'#171211','#000');
  drawPoly(g,[[52,112],[112,68],[178,76],[206,112],[176,142],[102,148],[64,134]],'#241d1b','#000');
  drawPoly(g,[[94,96],[162,86],[180,124],[112,134]],'#3a3230',null);
  drawCirc(g,192,88,30,'#241d1b');
  drawPoly(g,[[216,78],[250,96],[214,110]],'#d9a441','#7a5a1a');
  drawCirc(g,198,80,7,'#ffb050'); drawCirc(g,198,80,3,'#fff2cc');
  g.strokeStyle='#d9a441'; g.lineWidth=5;
  g.beginPath(); g.moveTo(120,146); g.lineTo(112,172); g.moveTo(150,142); g.lineTo(146,168); g.stroke();
});
const pageBaseTex=makeCanvasTex(512,300,g=>{
  const R=mulberry(31337);
  g.fillStyle='#b3a58a'; g.fillRect(0,0,512,300);
  g.strokeStyle='rgba(90,70,50,0.35)'; g.lineWidth=2; g.setLineDash([10,8]);
  for(let x=64;x<512;x+=64){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,300); g.stroke(); }
  for(let y=60;y<300;y+=60){ g.beginPath(); g.moveTo(0,y); g.lineTo(512,y); g.stroke(); }
  g.setLineDash([]); g.strokeStyle='#5f5545'; g.lineWidth=10; g.strokeRect(5,5,502,290);
  for(let i=0;i<700;i++){ g.fillStyle='rgba(90,70,50,'+(0.03+R()*0.06).toFixed(2)+')'; g.fillRect(R()*512,R()*300,2,2); }
});
const pageGroup=new THREE.Group();
pageGroup.position.set(PG.x0,groundAt(PG.x0,PG.zc),PG.zc); scene.add(pageGroup); pageGroup.visible=false; /* R34 grey-box test page removed */
function pageAdd(mesh,wx,wz,y){ mesh.position.set(wx-PG.x0,y,wz-PG.zc); pageGroup.add(mesh); return mesh; }
const pageBaseGeo=new THREE.PlaneGeometry(PG.x1-PG.x0,PG.z1-PG.z0); pageBaseGeo.rotateX(-Math.PI/2);
const pageBase=new THREE.Mesh(pageBaseGeo,new THREE.MeshBasicMaterial({map:pageBaseTex,polygonOffset:true,polygonOffsetFactor:-1}));
pageAdd(pageBase,(PG.x0+PG.x1)/2,PG.zc,0.02); pageBase.renderOrder=1;
function makeTestHouse(wx,wz){
  const pivot=new THREE.Group(); pivot.position.set(wx-PG.x0,0.03,wz-PG.zc); pageGroup.add(pivot);
  const card=new THREE.Mesh(cardGeo,spriteMat(pageHouseTex)); card.scale.set(3.4,2.6,1); pivot.add(card);
  pivot.rotation.x=-1.52; return pivot;
}
const houseWPivot=makeTestHouse(-30.5,32), houseEPivot=makeTestHouse(-19.5,32);
const plankMat=new THREE.MeshBasicMaterial({map:bridgeTex,transparent:true,opacity:0,side:THREE.DoubleSide});
const plankGeo=new THREE.PlaneGeometry(7.8,1.15); plankGeo.rotateX(-Math.PI/2);
const roofPlank=new THREE.Mesh(plankGeo,plankMat);
pageAdd(roofPlank,-25,32,PG.plankY); roofPlank.renderOrder=3;
const greyMat=new THREE.MeshBasicMaterial({color:0x6f6a5e,side:THREE.DoubleSide});
for(const ax of [PG.arch.x-0.95,PG.arch.x+0.95]){
  const post=new THREE.Mesh(cardGeo,greyMat); post.scale.set(0.38,2.2,1); pageAdd(post,ax,PG.arch.z,0.03);
}
const archTop=new THREE.Mesh(cardGeo,greyMat); archTop.scale.set(2.5,0.45,1); pageAdd(archTop,PG.arch.x,PG.arch.z,1.95);
/* ribbon + crank at the west hinge */
const ribbonPost=new THREE.Mesh(cardGeo,new THREE.MeshBasicMaterial({color:0x7a5a3a,side:THREE.DoubleSide}));
ribbonPost.scale.set(0.28,1.7,1); pageAdd(ribbonPost,PG.ribbon.x,PG.ribbon.z,0.03);
const crankGroup=new THREE.Group(); crankGroup.position.set(0.1,1.35,0.18);
{ const bar=new THREE.Mesh(new THREE.PlaneGeometry(0.95,0.16),greyMat); bar.position.x=0.3; crankGroup.add(bar);
  const knob=new THREE.Mesh(new THREE.PlaneGeometry(0.24,0.24),new THREE.MeshBasicMaterial({color:0xb23a2e,side:THREE.DoubleSide}));
  knob.position.set(0.72,0,0.02); crankGroup.add(knob); }
crankGroup.position.x=PG.ribbon.x-PG.x0; crankGroup.position.z=PG.ribbon.z-PG.zc+0.18;
pageGroup.add(crankGroup);
const ribbonTape=new THREE.Mesh(new THREE.PlaneGeometry(1.7,0.3),new THREE.MeshBasicMaterial({color:0xb23a2e,side:THREE.DoubleSide}));
ribbonTape.position.set(PG.ribbon.x-PG.x0+0.7,0.55,0.22); ribbonTape.rotation.z=0.35; pageGroup.add(ribbonTape);
/* the jammed shield prop, wedged in the fold at the hinge */
const shieldProp=new THREE.Mesh(new THREE.PlaneGeometry(0.9,0.9),spriteMat(shieldTex));
shieldProp.position.set(PG.ribbon.x-PG.x0+1.1,0.55,0.45); shieldProp.rotation.z=0.55; shieldProp.visible=false; pageGroup.add(shieldProp);
/* loose crates that slide when the page lifts */
const pageCrates=[];
for(const [cx,cz] of [[-27,36.5],[-22.5,37.5],[-18.5,35.5],[-31,38]]){
  const m=new THREE.Mesh(cardGeo,spriteMat(crateTex)); m.scale.set(0.78,0.78,1);
  pageAdd(m,cx,cz,0.03); pageCrates.push({mesh:m,x:cx,z:cz,vx:0});
}
const plankScrap=gymCard(scrapTex,0.52,0.44,-25,32,PG.plankY+0.3); plankScrap.visible=false; /* test page removed */
const pageDropMesh=gymCard(scrapTex,0.52,0.44,-19.5,32,0.3); pageDropMesh.visible=false;
const pageTest={angle:0,rot:0,grabbed:false,jammed:false,locked:0,falling:false,patchSheltered:false,
  crow:{state:'perched',t:0,cycleT:5,hp:PG.crowHp,vel:new THREE.Vector3(),hitDone:false,respawnT:0,
        perch:new THREE.Vector3(-19.5,0,32)}};
const crowGroup=new THREE.Group(), crowBody=new THREE.Group();
crowGroup.add(crowBody); scene.add(crowGroup);
const crowCard=new THREE.Mesh(cardGeo,spriteMat(crowTex));
crowCard.scale.set(2.4,1.8,1); crowCard.rotation.y=Math.PI/2; crowCard.scale.x*=-1;
crowBody.add(crowCard); crowGroup.position.set(-19.5,groundAt(-19.5,32)+0.6,32);
const crowContact=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({map:fpPrintTex,transparent:true,opacity:0.85,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));
crowContact.scale.set(1.3,1,0.9); crowContact.renderOrder=2; scene.add(crowContact); crowGroup.visible=false; crowContact.visible=false; /* test page crow removed */
const HOUSE_RECTS=[{x0:-32.2,x1:-28.8,z0:31,z1:33},{x0:-21.2,x1:-17.8,z0:31,z1:33}];
function inPageBounds(x,z){ return x>=PG.x0&&x<=PG.x1&&z>=PG.z0&&z<=PG.z1; }
function pageSlopeAt(x,z){ return inPageBounds(x,z)?Math.tan(pageTest.rot)*(x-PG.x0):0; }
function pageGroundOffset(x,z){ return inPageBounds(x,z)?pageSlopeAt(x,z)+(playerState.baseY||0):0; }
function plankRect(x,z){ return x>-28.9&&x<-21.1&&z>31.4&&z<32.6; }
function pageSupport(x,z){ return inPageBounds(x,z)&&plankRect(x,z)&&pageTest.angle>0.28?PG.plankY:0; }
function pushOutRects(pos,r){
  for(const rc of HOUSE_RECTS){
    if(pos.x>rc.x0-r&&pos.x<rc.x1+r&&pos.z>rc.z0-r&&pos.z<rc.z1+r){
      const dl=pos.x-(rc.x0-r), dr=(rc.x1+r)-pos.x, dn=pos.z-(rc.z0-r), df=(rc.z1+r)-pos.z;
      const m=Math.min(dl,dr,dn,df);
      if(m===dl)pos.x=rc.x0-r; else if(m===dr)pos.x=rc.x1+r; else if(m===dn)pos.z=rc.z0-r; else pos.z=rc.z1+r;
    }
  }
}
function resetCrow(){
  const c=pageTest.crow; c.state='perched'; c.hp=PG.crowHp; c.t=0; c.cycleT=6; c.vel.set(0,0,0); c.hitDone=false;
  crowGroup.rotation.set(0,0,0); crowBody.rotation.set(0,0,0); crowBody.scale.set(1,1,1); crowCard.material.color.set(0xffffff);
  crowGroup.visible=false; /* test page removed: crow stays hidden on reset */
}
function defeatCrow(bySlam){ return; /* test page removed */
  const c=pageTest.crow; if(c.state==='defeated')return;
  c.state='defeated'; c.respawnT=PG.crowRespawnSec; c.vel.set(0,0,0);
  spawnBurst(bySlam?bursts.soot:bursts.sparks,crowGroup.position.x,crowGroup.position.y+0.6,crowGroup.position.z,1.5,2.2);
  playSfx('paperTear',0.55,0.75);
  pageDropMesh.visible=true;
  pageDropMesh.position.set(crowGroup.position.x,groundAt(crowGroup.position.x,crowGroup.position.z)+pageSlopeAt(crowGroup.position.x,crowGroup.position.z)+0.3,crowGroup.position.z);
}
function aimCards(facing,front,back,side){
  const fd=Math.cos(facing-camYaw);
  front.visible=fd>0.45; back.visible=fd<-0.45; side.visible=!front.visible&&!back.visible;
}
function updatePatch(dt,t){
  return; /* Patch the dog removed — follow/hug/peril logic disabled */
  const ps=playerState, pp=patchFox.position;
  const px0=pp.x, pz0=pp.z;
  facingVec(_bw);
  const crouchNow=ps.blocking&&(keys.has('KeyS')||keys.has('ArrowDown'));
  let tx,tz;
  if(patchState.pinned){ tx=pp.x; tz=pp.z; }
  else if(crouchNow){ tx=playerPos.x+_bw.x*0.3; tz=playerPos.z+_bw.z*0.3; } /* sheltered under the shield */
  else if(ps.hugT>0){ tx=playerPos.x+_bw.x*1.0; tz=playerPos.z+_bw.z*1.0; }
  else if(pageTest.angle>PG.shelterAngle&&!patchState.pinned){ tx=PG.arch.x; tz=PG.arch.z; } /* R34: Patch runs for the arch himself */
  else { tx=playerPos.x-_bw.x*1.05+Math.cos(facingP)*0.55; tz=playerPos.z-_bw.z*1.05-Math.sin(facingP)*0.55; }
  const dx=tx-pp.x, dz=tz-pp.z, dist=Math.hypot(dx,dz);
  if(!patchState.pinned){
    if(dist>PATCHCFG.teleportDist){ pp.x=tx; pp.z=tz; }
    else if(dist>0.08){ const sp=Math.min(PATCHCFG.followSpeed*(dist>3?1.35:1),Math.max(1.2,dist*3.2));
      pp.x+=dx/dist*sp*dt; pp.z+=dz/dist*sp*dt;
      patchState.facing+=wrapPI(Math.atan2(dx,dz)-patchState.facing)*Math.min(1,dt*8); }
  }
  pushOutColliders(pp,0.32);
  pp.y=groundAt(pp.x,pp.z);
  const actualSpeed=Math.hypot(pp.x-px0,pp.z-pz0)/Math.max(dt,0.001);
  patchState.speedSm=lerp(patchState.speedSm,clamp(actualSpeed,0,12),Math.min(1,dt*8));
  patchFox.rotation.y=patchState.facing;
  aimCards(patchState.facing,patchFront,patchBack,patchSide);
  const movingP=patchState.speedSm>0.6;
  patchState.hop+=dt*(movingP?(4+patchState.speedSm*1.4):2);
  patchFoxBody.position.y=patchState.pinned?0:(movingP?Math.abs(Math.sin(patchState.hop))*0.13:Math.sin(t*2)*0.02);
  patchFoxBody.rotation.z=movingP?Math.sin(patchState.hop)*0.08:0;
  const sitting=ps.idleT>PATCHCFG.sitIdleSec&&!patchState.pinned;
  patchFoxBody.scale.set(sitting?1.06:1,sitting?0.84:1,1);
  if(patchState.boostT>0){ patchState.boostT-=dt; patchFoxBody.scale.y*=0.74; }
  if(patchState.pinned){ patchFoxBody.position.x=Math.sin(t*37)*0.03; patchFoxBody.position.z=Math.cos(t*31)*0.03; }
  else { patchFoxBody.position.x=0; patchFoxBody.position.z=0; }
  patchContact.position.set(pp.x,groundAt(pp.x,pp.z)+0.02,pp.z);
}
function pinPatch(){
  const hs=houndState; patchState.pinned=true; patchState.pinT=0; hs.state='pinned'; hs.pinT=0; hs.vel.set(0,0,0);
  playSfx('patchWhimper',0.6,1);
}
function resolveHoundHit(){
  const ps=playerState, hs=houndState;
  if(ps.invulnT>0||ps.rollT>0){ spawnBurst(bursts.soot,playerPos.x,playerPos.y+0.8,playerPos.z,0.7,1.2); return; }
  facingVec(_bw);
  _bv.set(houndGroup.position.x-playerPos.x,0,houndGroup.position.z-playerPos.z);
  if(_bv.lengthSq()<0.0001)return; _bv.normalize();
  const front=_bw.dot(_bv)>0.15;
  if(ps.blocking&&ps.guardBreakT<=0&&front){
    if(ps.shieldRaiseT<=PCFG.parryWindowSec){ damageHound(1,true); ps.blockHeat=Math.max(0,ps.blockHeat-0.4); return; }
    ps.blockHeat+=0.36;
    ps.knock.x=-_bv.x*2.4; ps.knock.z=-_bv.z*2.4;
    spawnBurst(bursts.sparks,houndGroup.position.x,houndGroup.position.y+1.2,houndGroup.position.z,0.9,2.2);
    playSfx('shieldBlock',0.6,0.95);
    hs.state='recover'; hs.t=0.45; hs.vel.set(0,0,0);
    if(ps.blockHeat>=1){ ps.blockHeat=0; ps.guardBreakT=0.9; playSfx('paperTear',0.5,0.9); spawnBurst(bursts.gold,playerPos.x,playerPos.y+1.2,playerPos.z,0.8,2); }
    return;
  }
  damagePlayer(-_bv.x,-_bv.z);
}
function updateHound(dt,t){
  return; /* Soot Hound removed with the dog */
  const hs=houndState, hp=houndGroup.position;
  if(hs.flashT>0){ hs.flashT-=dt; if(hs.flashT<=0)[houndFront,houndBack,houndSide].forEach(c=>c.material.color.set(0xffffff)); }
  if(hs.state==='defeated'){
    hs.respawnT-=dt;
    const elapsed=HOUNDCFG.respawnSec-hs.respawnT;
    houndGroup.rotation.x=-1.25*Math.min(1,elapsed*1.4);
    houndContact.position.set(hp.x,groundAt(hp.x,hp.z)+0.02,hp.z);
    if(hs.respawnT<=0)resetHound();
    return;
  }
  const pdP=Math.hypot(playerPos.x-hp.x,playerPos.z-hp.z);
  const pdPatch=Math.hypot(patchFox.position.x-hp.x,patchFox.position.z-hp.z);
  if(['idle','chase','recover','return'].includes(hs.state))hs.targetKind=(pdPatch<pdP-1.5&&pdP>3)?'patch':'player';
  const tp=(hs.targetKind==='patch')?patchFox.position:playerPos;
  const td=Math.hypot(tp.x-hp.x,tp.z-hp.z);
  const homeD=Math.hypot(hp.x-GYM.houndHome.x,hp.z-GYM.houndHome.z);
  function moveToward(tx,tz,sp){
    const vx=tx-hp.x, vz=tz-hp.z, l=Math.hypot(vx,vz);
    if(l>0.05){ hp.x+=vx/l*sp*dt; hp.z+=vz/l*sp*dt; hs.facing+=wrapPI(Math.atan2(vx,vz)-hs.facing)*Math.min(1,dt*HOUNDCFG.turnRate); }
    return l;
  }
  if(hs.state==='chase'&&homeD>HOUNDCFG.leashRadius+2)hs.state='return';
  switch(hs.state){
    case 'idle':
      if(homeD>1.2)moveToward(GYM.houndHome.x,GYM.houndHome.z,HOUNDCFG.speed*0.45);
      else if(td<8.5)hs.state='chase';
      break;
    case 'chase':
      moveToward(tp.x,tp.z,HOUNDCFG.speed);
      if(td<=(hs.targetKind==='patch'?1.5:HOUNDCFG.attackRange)){ hs.state='windup'; hs.t=HOUNDCFG.windupSec; hs.hitDone=false; playSfx('houndGrowl',0.6,0.9+rnd(0,0.1)); }
      else if(td>11)hs.state='idle';
      break;
    case 'windup':
      hs.facing+=wrapPI(Math.atan2(tp.x-hp.x,tp.z-hp.z)-hs.facing)*Math.min(1,dt*10);
      hs.t-=dt;
      if(hs.t<=0){ hs.lungeDir.set(tp.x-hp.x,0,tp.z-hp.z);
        if(hs.lungeDir.lengthSq()<0.001)hs.lungeDir.set(Math.sin(hs.facing),0,Math.cos(hs.facing));
        hs.lungeDir.normalize(); hs.vel.copy(hs.lungeDir).multiplyScalar(HOUNDCFG.lungeSpeed);
        hs.state='lunge'; hs.t=HOUNDCFG.lungeDurSec; playSfx('paperRustle',0.45,0.6); }
      break;
    case 'lunge':
      hp.x+=hs.vel.x*dt; hp.z+=hs.vel.z*dt; hs.t-=dt;
      if(!hs.hitDone&&hs.targetKind==='player'&&pdP<HOUNDCFG.hitDist){ hs.hitDone=true; resolveHoundHit(); }
      if(!hs.hitDone&&hs.targetKind==='patch'&&pdPatch<HOUNDCFG.hitDist){ hs.hitDone=true; pinPatch(); }
      if(hs.t<=0&&hs.state==='lunge'){ hs.state='recover'; hs.t=HOUNDCFG.recoverSec; hs.vel.multiplyScalar(0.25); }
      break;
    case 'recover':
      hp.x+=hs.vel.x*dt; hp.z+=hs.vel.z*dt; hs.vel.multiplyScalar(Math.max(0,1-dt*5)); hs.t-=dt;
      if(hs.t<=0)hs.state=(td<9?'chase':'idle');
      break;
    case 'staggered':
      hp.x+=hs.vel.x*dt; hp.z+=hs.vel.z*dt; hs.vel.multiplyScalar(Math.max(0,1-dt*4)); hs.t-=dt;
      if(hs.t<=0)hs.state=(td<9?'chase':'idle');
      break;
    case 'return':
      if(moveToward(GYM.houndHome.x,GYM.houndHome.z,HOUNDCFG.speed*1.1)<0.9)hs.state='idle';
      break;
    case 'pinned':
      hs.pinT+=dt; patchState.pinT=hs.pinT;
      if(Math.hypot(playerPos.x-patchFox.position.x,playerPos.z-patchFox.position.z)<1.5){
        patchState.pinned=false; patchState.pinT=0; hs.state='staggered'; hs.t=0.8; hs.vel.set(0,0,0);
        playSfx('patchYip',0.5,1.25); spawnBurst(bursts.hearts,patchFox.position.x,patchFox.position.y+0.7,patchFox.position.z,0.6,1.6);
      } else if(hs.pinT>HOUNDCFG.pinGraceSec){ startPageFlip(); }
      break;
  }
  pushOutColliders(hp,0.65);
  if(hp.x>GYM.gorgeX0&&hp.x<GYM.gorgeX1&&!(bridgeState.progress>0.85&&Math.abs(hp.z-GYM.bridgeZ)<=GYM.bridgeLaneHalf))hp.x=GYM.gorgeX1+0.05;
  hp.y=groundAt(hp.x,hp.z);
  houndGroup.rotation.y=hs.facing;
  aimCards(hs.facing,houndFront,houndBack,houndSide);
  let sx=1,sy=1,by=0,rz=0;
  if(hs.state==='chase')by=Math.abs(Math.sin(t*9))*0.08;
  if(hs.state==='windup'){ sy=0.78; houndBody.position.x=Math.sin(t*42)*0.025; } else houndBody.position.x=0;
  if(hs.state==='lunge'){ sx=1.12; sy=0.92; }
  if(hs.state==='staggered')rz=Math.sin(t*7)*0.14;
  houndBody.scale.set(sx,sy,1); houndBody.position.y=by; houndBody.rotation.z=rz;
  houndContact.position.set(hp.x,groundAt(hp.x,hp.z)+0.02,hp.z);
}
function updateGym(dt,t){
  const ps=playerState;
  if(pageFlipT>0){
    pageFlipT+=dt;
    if(pageFlipT<0.35){ flipEl.style.transformOrigin='left center'; flipEl.style.transform='scaleX('+clamp(pageFlipT/0.35,0,1).toFixed(3)+')'; }
    else { if(!pageFlipDidReset){ resetAfterFlip(); pageFlipDidReset=true; }
      flipEl.style.transformOrigin='right center'; flipEl.style.transform='scaleX('+clamp(1-(pageFlipT-0.35)/0.5,0,1).toFixed(3)+')'; }
    if(pageFlipT>=0.85){ pageFlipT=0; flipEl.style.transform='scaleX(0)'; }
  }
  ps.hurtFlash=Math.max(0,ps.hurtFlash-dt*1.8); hurtEl.style.opacity=(ps.hurtFlash*0.9).toFixed(3);
  if(ps.hugT>0)ps.hugT-=dt;
  ps.idleT=(speedSm<0.3)?ps.idleT+dt:0;
  const interactPressed=actionEdge.interact; actionEdge.interact=false;
  const patchD=Math.hypot(patchFox.position.x-playerPos.x,patchFox.position.z-playerPos.z);
  /* Patch hug/boost removed with the dog */
  if(ps.attackT>0&&!ps.attackHitDone){
    const sp=1-ps.attackT/PCFG.attackDurSec;
    if(sp>0.25&&sp<0.85&&houndGroup.visible&&houndState.state!=='defeated'){
      const hd=Math.hypot(houndGroup.position.x-playerPos.x,houndGroup.position.z-playerPos.z);
      facingVec(_bw); _bv.set(houndGroup.position.x-playerPos.x,0,houndGroup.position.z-playerPos.z);
      if(_bv.lengthSq()>0.0001)_bv.normalize();
      if(hd<=PCFG.attackRange&&_bw.dot(_bv)>0.1){ ps.attackHitDone=true; damageHound(1,false); }
    }
  }
  /* build the bridge together: hold interact at the sign, Patch beside, scraps spent */
  const interactHeld=keys.has('KeyE')||touchUse;
  const nearBuild=Math.hypot(playerPos.x-GYM.buildPoint.x,playerPos.z-GYM.buildPoint.z)<2.3;
  ps.working=false;
  if(!bridgeState.built&&interactHeld&&nearBuild&&ps.scraps>=GYM.scrapsNeeded&&pageFlipT<=0){ /* solo build (Patch beside-you requirement removed with the dog) */
    ps.working=true; bridgeState.workT+=dt;
    bridgeState.progress=clamp(bridgeState.workT/GYM.buildTimeSec,0,1);
    if(Math.random()<dt*3)playSfx('paperRustle',0.3,1.2);
    if(bridgeState.progress>=1){
      bridgeState.built=true; ps.scraps-=GYM.scrapsNeeded; updateHeartsHUD();
      playSfx('foldBuild',0.65,0.9); playSfx('pageTurn',0.45,1.1);
      spawnBurst(bursts.gold,(GYM.gorgeX0+GYM.gorgeX1)/2,groundAt((GYM.gorgeX0+GYM.gorgeX1)/2,GYM.bridgeZ)+1,GYM.bridgeZ,1.2,2.2);
    }
  }
  bridgePivot.rotation.z=lerp(1.35,0,sstep(bridgeState.progress));
  buildRings.forEach((r,i)=>{ r.material.opacity=i<ps.scraps?0.95:0.18; });
  /* pickups: scraps (high ones need boost height), berry heals */
  for(const item of scrapItems){
    if(item.collected)continue;
    const d=Math.hypot(playerPos.x-item.x,playerPos.z-item.z);
    const can=item.high>0?(ps.airY>item.high+0.1):(ps.airY<1.5); /* high scrap: normal jump tops ~1.04m, boost ~2.52m */
    if(d<1.0&&can&&pageFlipT<=0){
      item.collected=true; item.mesh.visible=false; ps.scraps++; updateHeartsHUD();
      playSfx('paperRustle',0.4,1.5);
      spawnBurst(bursts.sparks,item.x,groundAt(item.x,item.z)+(item.high||0)+0.5,item.z,0.5,1.4);
    }
    item.mesh.position.y=groundAt(item.x,item.z)+(item.high||0)+0.25+Math.sin(t*2+item.ph)*0.06;
    item.mesh.rotation.y=Math.atan2(camera.position.x-item.x,camera.position.z-item.z);
  }
  if(!berryItem.collected){
    berryItem.mesh.position.y=groundAt(berryItem.x,berryItem.z)+0.3+Math.sin(t*2+berryItem.ph)*0.06;
    berryItem.mesh.rotation.y=Math.atan2(camera.position.x-berryItem.x,camera.position.z-berryItem.z);
    if(ps.hearts<PCFG.maxHearts&&Math.hypot(playerPos.x-berryItem.x,playerPos.z-berryItem.z)<1.0&&pageFlipT<=0){
      berryItem.collected=true; berryItem.mesh.visible=false; ps.hearts++; updateHeartsHUD();
      playSfx('comfortChime',0.45,0.9);
      spawnBurst(bursts.hearts,berryItem.x,groundAt(berryItem.x,berryItem.z)+0.8,berryItem.z,0.5,1.2);
    }
  }
  if(!bookmarkEast&&bridgeState.built&&playerPos.x>GYM.gorgeX1+0.6){
    bookmarkEast=true; bookmarkPos.set(GYM.bookmarkEast.x,0,GYM.bookmarkEast.z);
    bookmarkMarker.position.set(GYM.bookmarkEast.x,groundAt(GYM.bookmarkEast.x,GYM.bookmarkEast.z),GYM.bookmarkEast.z);
    playSfx('comfortChime',0.35,0.9);
  }
  updatePatch(dt,t);
  updateHound(dt,t);
  if(patchState.pinned){
    warningBubble.visible=true;
    warningBubble.position.set(patchFox.position.x,patchFox.position.y+1.3,patchFox.position.z);
    warningBubble.lookAt(camera.position);
  } else warningBubble.visible=false;
  for(const key of Object.keys(bursts)){
    const b=bursts[key]; if(b.life<=0)continue;
    b.life-=dt*1.3;
    const pos=b.pts.geometry.attributes.position;
    const grav=(key==='hearts')?0.35:1.6;
    for(let i=0;i<b.n;i++){
      const x=pos.getX(i)+b.vel[i*3]*dt, y=pos.getY(i)+b.vel[i*3+1]*dt, z=pos.getZ(i)+b.vel[i*3+2]*dt;
      b.vel[i*3+1]-=grav*dt;
      pos.setXYZ(i,x,y,z);
    }
    pos.needsUpdate=true;
    b.pts.material.opacity=clamp(b.life,0,1);
  }
  bookmarkEl.classList.toggle('danger',ps.hearts<PCFG.maxHearts||patchState.pinned||['chase','windup','lunge','pinned'].includes(houndState.state));
}
function triggerSlam(){ return; /* test page removed */
  const peak=pageTest.angle; if(peak<=0.01)return;
  pageTest.falling=true;
  playSfx('pageSlam',0.75,0.65+peak*0.5);
  const c=pageTest.crow, cp=crowGroup.position;
  const crowVulnerable=['perched','alert','dive','skid','recover'].includes(c.state)&&inPageBounds(cp.x,cp.z);
  if(peak>PG.crushAngle&&crowVulnerable)defeatCrow(true);
  if(peak>PG.shelterAngle&&patchFox.visible&&!pageTest.patchSheltered&&!patchState.pinned){ /* Patch crush-peril removed with the dog */
    spawnBurst(bursts.soot,patchFox.position.x,patchFox.position.y+0.5,patchFox.position.z,0.8,1.4);
    playSfx('paperTear',0.6,0.85);
    patchFoxBody.scale.y=0.25;
    startPageFlip(); /* the page came down on Patch — back to the ribbon */
  }
}
function updatePageTest(dt,t){ return; /* HOLD THE PAGE test page removed */
  const ps=playerState, pt=pageTest, crow=pt.crow, cp=crowGroup.position;
  if(!pt.bookmarkSet&&inPageBounds(playerPos.x,playerPos.z)){ pt.bookmarkSet=true;
    bookmarkPos.set(PG.x1-10,0,PG.z1); bookmarkMarker.position.set(PG.x1-10,groundAt(PG.x1-10,PG.z1),PG.z1); } /* ribbon re-stitches at the test page door */
  pt.rot=pt.angle*PG.maxTiltRad;
  pageGroup.rotation.z=pt.rot;
  const fold=clamp(pt.angle*1.7,0,1), foldE=clamp(pt.angle*1.7-0.12,0,1);
  houseWPivot.rotation.x=lerp(-1.52,0,fold*fold*(3-2*fold));
  houseEPivot.rotation.x=lerp(-1.52,0,foldE*foldE*(3-2*foldE));
  plankMat.opacity=clamp((pt.angle-0.22)*4,0,1)*0.95;
  roofPlank.visible=plankMat.opacity>0.03;
  crankGroup.rotation.z=-pt.angle*12.56;
  pt.patchSheltered=Math.abs(patchFox.position.x-PG.arch.x)<1.15&&Math.abs(patchFox.position.z-PG.arch.z)<1.05&&!patchState.pinned;
  if(pt.patchSheltered)patchFoxBody.scale.y*=0.72;
  /* grab / crank / slam / shield-jam */
  const nearRibbon=Math.hypot(playerPos.x-PG.ribbon.x,playerPos.z-PG.ribbon.z)<PG.grabRadius;
  const eHeld=keys.has('KeyE')||touchUse;
  if(nearRibbon&&eHeld&&!pt.grabbed){ pt.grabbed=true; pt.falling=false; }
  if(pt.grabbed){
    facingP=Math.atan2(PG.ribbon.x-playerPos.x,PG.ribbon.z-playerPos.z);
    if(!pt.jammed){
      if(keys.has('KeyW')||keys.has('ArrowUp'))pt.angle+=PG.crankRate*dt;
      if(keys.has('KeyS')||keys.has('ArrowDown'))pt.angle-=PG.crankRate*1.25*dt;
      pt.angle=clamp(pt.angle,0,1);
    }
    if(!eHeld){ pt.grabbed=false; if(!pt.jammed)triggerSlam(); }
  }
  if(actionEdge.shieldTap){
    actionEdge.shieldTap=false;
    if(!pt.jammed&&pt.angle>0.15&&(pt.grabbed||nearRibbon)){
      pt.jammed=true; pt.locked=pt.angle; pt.grabbed=false; pt.falling=false; ps.shieldJammed=true;
      shieldProp.visible=true; playSfx('shieldBlock',0.6,0.8);
      spawnBurst(bursts.sparks,PG.ribbon.x+1.1,groundAt(PG.ribbon.x,PG.ribbon.z)+pageSlopeAt(PG.ribbon.x+1.1,PG.ribbon.z)+0.7,PG.ribbon.z+0.4,0.6,1.6);
    } else if(pt.jammed&&Math.hypot(playerPos.x-PG.ribbon.x,playerPos.z-PG.ribbon.z)<2.4){
      pt.jammed=false; ps.shieldJammed=false; shieldProp.visible=false;
      playSfx('paperRustle',0.5,0.8);
      if(!pt.grabbed)triggerSlam(); /* taking the shield back lets the world fall */
    }
  }
  if(pt.jammed)pt.angle=pt.locked;
  else if(pt.falling){ pt.angle=Math.max(0,pt.angle-PG.fallRate*dt); if(pt.angle<=0)pt.falling=false; }
  /* standing height on the page: slope + plank support, step-off falls */
  const sup=pageSupport(playerPos.x,playerPos.z);
  if(ps.grounded&&(ps.baseY||0)>sup+0.01){ ps.airY=ps.baseY; ps.baseY=0; ps.vy=0; ps.grounded=false; }
  else if(!ps.grounded&&ps.vy<=0&&(ps.baseY||0)+ps.airY>=sup&&sup>(ps.baseY||0)){ ps.baseY=sup; ps.airY=0; ps.grounded=true; }
  if((ps.baseY||0)>0&&!inPageBounds(playerPos.x,playerPos.z))ps.baseY=0;
  if(ps.baseY<PG.plankY)pushOutRects(playerPos,0.4);
  if(!patchState.pinned)pushOutRects(patchFox.position,0.3);
  /* loose crates slide downhill once the page lifts */
  for(const cr of pageCrates){
    if(pt.angle>0.55&&inPageBounds(cr.x,cr.z)){ cr.vx-=dt*(1.5+pt.angle*6); }
    cr.vx*=Math.max(0,1-dt*1.6);
    cr.x+=cr.vx*dt;
    if(cr.x<PG.x0+0.5){ cr.x=PG.x0+0.5; cr.vx*=-0.3; }
    if(cr.x>PG.x1-0.5){ cr.x=PG.x1-0.5; cr.vx*=-0.3; }
    cr.mesh.position.set(cr.x-PG.x0,0.03,cr.z-PG.zc);
    if(Math.abs(cr.vx)>2&&Math.hypot(cr.x-patchFox.position.x,cr.z-patchFox.position.z)<1.1&&Math.random()<dt*3)playSfx('patchYip',0.35,1.3);
  }
  /* plank scrap + crow drop */
  plankScrap.position.set(-25,groundAt(-25,32)+pageSlopeAt(-25,32)+PG.plankY+0.35,32);
  plankScrap.rotation.y=Math.atan2(camera.position.x+25,camera.position.z-32);
  if(plankScrap.visible&&Math.hypot(playerPos.x+25,playerPos.z-32)<1.15&&((ps.baseY||0)>2||ps.airY>1.3)&&pageFlipT<=0){
    plankScrap.visible=false; ps.scraps++; updateHeartsHUD(); playSfx('paperRustle',0.4,1.5);
    spawnBurst(bursts.gold,-25,groundAt(-25,32)+pageSlopeAt(-25,32)+PG.plankY+0.5,32,0.6,1.6);
  }
  if(pageDropMesh.visible&&Math.hypot(playerPos.x-pageDropMesh.position.x,playerPos.z-pageDropMesh.position.z)<1.0&&pageFlipT<=0){
    pageDropMesh.visible=false; ps.scraps++; updateHeartsHUD(); playSfx('paperRustle',0.4,1.4);
  }
  /* sword can swat a low crow */
  if(ps.attackT>0&&!ps.attackHitDone&&['dive','skid','alert'].includes(crow.state)){
    const d3=Math.hypot(cp.x-playerPos.x,(cp.y-(playerPos.y+1.1)),cp.z-playerPos.z);
    if(d3<2.6){ ps.attackHitDone=true; crow.hp--;
      spawnBurst(bursts.sparks,cp.x,cp.y,cp.z,0.8,2); playSfx('swordHit',0.55,1.1);
      if(crow.hp<=0)defeatCrow(false); else { crow.state='recover'; crow.t=1.4; } }
  }
  /* the crow: perch -> alert -> dive -> skid -> recover */
  const slopeHere=pageSlopeAt(crow.perch.x,crow.perch.z);
  const perchY=groundAt(crow.perch.x,crow.perch.z)+slopeHere+(pt.angle>0.55?2.6:0.5);
  const playerOnPage=inPageBounds(playerPos.x,playerPos.z)||Math.hypot(playerPos.x+25,playerPos.z-35)<15;
  if(crow.state==='defeated'){
    crow.respawnT-=dt;
    crowGroup.rotation.x=-1.4*Math.min(1,(PG.crowRespawnSec-crow.respawnT)*1.6);
    if(crow.respawnT<=0)resetCrow();
  } else if(crow.state==='perched'){
    cp.x+=(crow.perch.x-cp.x)*Math.min(1,dt*3); cp.z+=(crow.perch.z-cp.z)*Math.min(1,dt*3); cp.y+=(perchY-cp.y)*Math.min(1,dt*3);
    crowCard.rotation.z=Math.sin(t*1.3)*0.09;
    crow.facing=(crow.facing||Math.PI)+wrapPI(Math.atan2(playerPos.x-cp.x,playerPos.z-cp.z)-(crow.facing||Math.PI))*Math.min(1,dt*3);
    crowGroup.rotation.y=crow.facing;
    crow.cycleT-=dt;
    if(playerOnPage&&crow.cycleT<=0){ crow.state='alert'; crow.t=0.7; playSfx('crowCaw',0.6,0.9+rnd(0,0.15)); }
  } else if(crow.state==='alert'){
    crowGroup.rotation.y=crow.facing=(crow.facing||Math.PI)+wrapPI(Math.atan2(playerPos.x-cp.x,playerPos.z-cp.z)-(crow.facing||Math.PI))*Math.min(1,dt*8);
    crowBody.position.x=Math.sin(t*42)*0.03; crow.t-=dt;
    if(crow.t<=0){ crowBody.position.x=0;
      crow.vel.set(playerPos.x-cp.x,(playerPos.y+0.9)-cp.y,playerPos.z-cp.z).normalize().multiplyScalar(PG.crowSpeed);
      crow.state='dive'; crow.t=1.25; crow.hitDone=false; }
  } else if(crow.state==='dive'||crow.state==='skid'){
    if(crow.state==='dive'&&pt.angle>0.4&&cp.x>-29&&cp.x<-21&&Math.abs(cp.z-32)<2.2&&cp.y<groundAt(cp.x,cp.z)+pageSlopeAt(cp.x,cp.z)+3.1){
      crow.state='skid'; crow.vel.set(-7.5,0,crow.vel.z*0.25); playSfx('crowCaw',0.45,1.3);
    }
    if(crow.state==='skid'){
      crow.vel.x-=dt*4;
      cp.x+=crow.vel.x*dt; cp.z+=crow.vel.z*dt;
      cp.y=groundAt(cp.x,cp.z)+pageSlopeAt(cp.x,cp.z)+(Math.abs(cp.z-32)<2&&cp.x>-29&&cp.x<-21?2.75:1.1);
      crow.t-=dt;
    } else {
      cp.addScaledVector(crow.vel,dt); crow.t-=dt;
    }
    if(crow.vel.lengthSq()>0.1)crowGroup.rotation.y=Math.atan2(crow.vel.x,crow.vel.z);
    if(!crow.hitDone){
      const dh=Math.hypot(cp.x-playerPos.x,cp.z-playerPos.z);
      if(dh<1.15&&Math.abs(cp.y-(playerPos.y+1.1))<1.35){
        crow.hitDone=true;
        facingVec(_bw); _bv.set(cp.x-playerPos.x,0,cp.z-playerPos.z);
        if(_bv.lengthSq()>0.0001)_bv.normalize();
        if(ps.rollT>0){ /* slipped past */ }
        else if(ps.blocking&&_bw.dot(_bv)>0.1){
          spawnBurst(bursts.sparks,cp.x,cp.y,cp.z,0.8,2); playSfx('shieldBlock',0.55,0.85);
          crow.state='recover'; crow.t=1.4;
        } else { damagePlayer(-_bv.x,-_bv.z); crow.state='recover'; crow.t=1.4; }
      }
    }
    if(crow.t<=0&&crow.state!=='defeated'){ crow.state='recover'; crow.t=1.4; }
  } else if(crow.state==='recover'){
    const dx=crow.perch.x-cp.x, dy=perchY-cp.y, dz=crow.perch.z-cp.z, l=Math.hypot(dx,dy,dz);
    if(l>0.1){ const sp=6.5*dt; cp.x+=dx/l*sp; cp.y+=dy/l*sp; cp.z+=dz/l*sp; crowGroup.rotation.y=Math.atan2(dx,dz); }
    crow.t-=dt;
    if(l<0.4||crow.t<=0){ crow.state='perched'; crow.cycleT=rnd(6,10); }
  }
  crowContact.position.set(cp.x,groundAt(cp.x,cp.z)+pageSlopeAt(cp.x,cp.z)+0.02,cp.z);
  crowContact.material.opacity=crow.state==='defeated'?0.4:0.85;
}
function animate(){
  requestAnimationFrame(animate);
  const dtRaw=Math.min(clock.getDelta(),0.05); let dt=dtRaw; if(hitstop>0){ hitstop-=dtRaw; dt*=0.12; } /* R33 sword hit-stop */
  const t=clock.elapsedTime;

  /* input -> wish direction (camera-relative) */
  let ix=joyVec.x, iz=joyVec.y;
  if(keys.has('KeyW')||keys.has('ArrowUp'))iz+=1;
  if(keys.has('KeyS')||keys.has('ArrowDown'))iz-=1;
  if(keys.has('KeyA')||keys.has('ArrowLeft'))ix-=1;
  if(keys.has('KeyD')||keys.has('ArrowRight'))ix+=1;
  const mag=Math.hypot(ix,iz);
  _wish.set(0,0,0);
  if(mag>0.01){
    const fx=-Math.sin(camYaw),fz=-Math.cos(camYaw),rx=Math.cos(camYaw),rz=-Math.sin(camYaw);
    const nx=ix/Math.max(1,mag),nz=iz/Math.max(1,mag);
    _wish.set(rx*nx+fx*nz,0,rz*nx+fz*nz).normalize();
  }
  /* R33 gym player kit: timers, shield raise timing, jump/roll/attack edges */
  const ps=playerState;
  ps.rollCD=Math.max(0,ps.rollCD-dt); ps.attackCD=Math.max(0,ps.attackCD-dt);
  ps.invulnT=Math.max(0,ps.invulnT-dt); ps.guardBreakT=Math.max(0,ps.guardBreakT-dt);
  if(ps.attackT>0)ps.attackT-=dt; if(ps.rollT>0)ps.rollT-=dt;
  ps.comboT-=dt; if(ps.comboT<=0)ps.combo=1;
  const shieldHeldNow=(keys.has('KeyK')||shieldMouse||touchDef)&&ps.guardBreakT<=0;
  ps.blocking=shieldHeldNow&&ps.rollT<=0&&ps.attackT<=0&&pageFlipT<=0&&!ps.shieldJammed; /* R34: jammed shield = no shield */
  if(ps.blocking&&!ps.wasBlocking)ps.shieldRaiseT=0; else ps.shieldRaiseT+=dt;
  ps.wasBlocking=shieldHeldNow;
  const crouchShield=ps.blocking&&(keys.has('KeyS')||keys.has('ArrowDown'));
  if(actionEdge.jump){ actionEdge.jump=false;
    if(ps.grounded&&!ps.blocking&&pageFlipT<=0){ ps.vy=PCFG.jumpVel; ps.grounded=false; playSfx('paperRustle',0.25,0.8); } }
  if(actionEdge.roll){ actionEdge.roll=false;
    if(ps.rollCD<=0&&!ps.blocking&&pageFlipT<=0){ ps.rollT=PCFG.rollDurSec; ps.rollCD=PCFG.rollDurSec+PCFG.rollCooldownSec;
      if(mag>0.01)ps.rollDir.copy(_wish); else facingVec(ps.rollDir);
      playSfx('paperRustle',0.4,0.7); } }
  if(actionEdge.attack){ actionEdge.attack=false;
    if(ps.attackCD<=0&&!ps.blocking&&pageFlipT<=0){
      ps.attackT=PCFG.attackDurSec; ps.attackCD=PCFG.attackCooldownSec; ps.attackHitDone=false;
      ps.attackDir=(ps.combo%2===1)?1:-1;
      const hdx=houndGroup.position.x-playerPos.x, hdz=houndGroup.position.z-playerPos.z;
      if(Math.hypot(hdx,hdz)<3.4){ const ta=Math.atan2(hdx,hdz); if(Math.abs(wrapPI(ta-facingP))<1.25)facingP=ta; }
      playSfx('swordSwing',0.5,0.9+(ps.combo-1)*0.12);
      ps.combo=ps.combo>=3?1:ps.combo+1; ps.comboT=1.1; } }
  const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');
  let speed=mag>0.01?(sprint?PCFG.runSpeed:PCFG.walkSpeed):0;
  if(ps.blocking)speed*=crouchShield?0:0.35;
  if(ps.rollT>0){ _wish.copy(ps.rollDir); speed=PCFG.rollSpeed; }
  if(pageFlipT>0||ps.hugT>0||pageTest.grabbed)speed=0; /* R34: holding the ribbon roots Bram */ if(ps.working)speed*=0.12; /* hug kneels still; building roots you at the sign */
  if(!ps.grounded){ ps.vy-=PCFG.gravity*dt; ps.airY+=ps.vy*dt;
    if(ps.airY<=0){ ps.airY=0; ps.vy=0; ps.grounded=true; playSfx('paperRustle',0.3,0.7); } }
  const prevX=playerPos.x,prevZ=playerPos.z;
  playerPos.addScaledVector(_wish,speed*dt);
  playerPos.addScaledVector(ps.knock,dt); ps.knock.multiplyScalar(Math.max(0,1-dt*6));
  playerPos.x=clamp(playerPos.x,-58,58); playerPos.z=clamp(playerPos.z,-58,58);

  /* fold drivers: grouped pop-ups rise as ONE mechanism driven by their
     nearest member; singles by their own distance. Folding starts early
     (36m groups / 32m singles) so the book opens around you, not under
     your nose. Each member follows the shared fold with a small lag. */
  let upCount=0; let shadowDirty=false; let _pYaw=1e9,_pPitch=1e9,_pDist=1e9; /* Round16 opt */
  for(const dr of drivers.values()){
    let dMin=Infinity;
    for(const m of dr.members){
      const d=Math.hypot(playerPos.x-m.x,playerPos.z-m.z);
      m._d=d; if(d<dMin)dMin=d;
    }
    const target=sstep((dr.start-dMin)/(dr.start-dr.full));
    dr.prev=dr.prog;
    dr.prog+=(target-dr.prog)*Math.min(1,dt*3.4);
    if(Math.abs(target-dr.prog)<0.002)dr.prog=target;
    if(dr.prev<0.06&&dr.prog>=0.06&&dMin<26)rustle(clamp(0.5*(1-dMin/26)+0.08,0,0.5));
    if(dr.prog>0.5)upCount++; if(Math.abs(dr.prog-dr.prev)>0.0001)shadowDirty=true;
    for(const m of dr.members) m.prog=m.lag?clamp((dr.prog-m.lag)/(1-m.lag),0,1):dr.prog;
  }

  /* collisions: local-space ellipses, only once the paper stands up */
  for(const p of popups){
    if(p.prog<0.5)continue;
    const dx=playerPos.x-p.x,dz=playerPos.z-p.z;
    if(dx*dx+dz*dz>p.bound*p.bound)continue;
    if(p.billboard&&p.prog>0.6){
      const azB=p.ry+p.pieces[0].pivot.rotation.y;
      const rax=Math.cos(azB), raz=-Math.sin(azB);   // card width axis
      const anx=Math.sin(azB), anz=Math.cos(azB);    // card normal (toward its front)
      const along=dx*rax+dz*raz;
      const halfW=(p.colliders[0]?p.colliders[0].rx:1.5)*p.s;
      if(Math.abs(along)<halfW){
        const nd=dx*anx+dz*anz;
        if(Math.abs(nd)<0.55){ const push=(nd>=0?0.55:-0.55)-nd; playerPos.x+=anx*push; playerPos.z+=anz*push; }
      }
      continue;
    }
    const cs=Math.cos(p.ry),sn=Math.sin(p.ry);
    let lx=(dx*cs-dz*sn)/p.s, lz=(dx*sn+dz*cs)/p.s;
    let pushed=false;
    for(const c of p.colliders){
      const ox=lx-c.lx,oz=lz-c.lz;
      const ex=ox/c.rx,ez=oz/c.rz,q=ex*ex+ez*ez;
      if(q<1){
        if(q>1e-6){const f=1.02/Math.sqrt(q); lx=c.lx+ox*f; lz=c.lz+oz*f;}
        else{lx=c.lx+c.rx*1.02; lz=c.lz;}
        pushed=true;
      }
    }
    if(pushed){
      playerPos.x=p.x+(lx*cs+lz*sn)*p.s;
      playerPos.z=p.z+(-lx*sn+lz*cs)*p.s;
    }
  }
  { const inLane=bridgeState.progress>0.85&&Math.abs(playerPos.z-GYM.bridgeZ)<=GYM.bridgeLaneHalf;
    if(playerPos.x>GYM.gorgeX0&&playerPos.x<GYM.gorgeX1&&!inLane)playerPos.x=(prevX<=GYM.gorgeX0?GYM.gorgeX0-0.01:GYM.gorgeX1+0.01); } /* R33 torn gorge blocks until the bridge folds flat */
  playerPos.y=groundY(playerPos.x,playerPos.z)+GY+ps.airY+pageGroundOffset(playerPos.x,playerPos.z); /* R34 slope + plank underfoot */

  const moved=Math.hypot(playerPos.x-prevX,playerPos.z-prevZ)/Math.max(dt,0.001);
  speedSm=lerp(speedSm,clamp(moved,0,9),Math.min(1,dt*8));
  if(speed>0&&mag>0.01){
    const tf=Math.atan2(_wish.x,_wish.z);
    facingP+=wrapPI(tf-facingP)*Math.min(1,dt*10);
  }
  puppet.rotation.y=facingP;
  const moving=speedSm>0.5;
  /* OCCASIONS: automatic temporary looks, always returning to Original (0)
     cathedral plaza -> Popup Theatre · through an arch -> Print Grade ·
     first big unfold -> Ink Shader pulse · idle 12s -> Palette Flatten */
  if(moving) walkPhaseP+=dt*(5+speedSm*2.0);
  const stride=Math.sin(walkPhaseP);
  /* ONE card direction at a time (paper-puppet rule): front card when he
     faces the camera, back card (cape) when he faces away, side profile
     in between. Showing two at once doubles him — silhouettes peek
     around each other and sway against each other. */
  const faceDot=Math.cos(facingP-camYaw);
  if(heroMode==='front'){ if(faceDot<-0.25)heroMode='back'; else if(faceDot<0.36)heroMode='side'; }
  else if(heroMode==='back'){ if(faceDot>0.25)heroMode='front'; else if(faceDot>-0.36)heroMode='side'; }
  else if(faceDot>0.55)heroMode='front'; else if(faceDot<-0.55)heroMode='back';
  const showFront=heroMode==='front', showBack=heroMode==='back';
  const wf=Math.floor(walkPhaseP/(Math.PI/2))%4;
  /* idle card stands still; moving shows that direction's walk flipbook */
  frontIdle.visible=showFront&&!moving;
  frontWalkCards.forEach((c,i)=>{ c.visible=showFront&&moving&&i===wf; });
  backIdle.visible=showBack&&!moving;
  backWalkCards.forEach((c,i)=>{ c.visible=showBack&&moving&&i===(Math.floor(walkPhaseP/(Math.PI/2))%backWalkCards.length); });
  const showSide=!showFront&&!showBack;
  sideStand.visible=showSide&&!moving;
  walkCards.forEach((c,i)=>{ c.visible=showSide&&moving&&i===wf; });
  /* curious whelp: bouncy steps; idle head-tilt sway + looking around */
  puppetBody.position.y=moving?Math.abs(Math.cos(walkPhaseP))*0.09:0.015+Math.abs(Math.sin(t*1.7))*0.035;
  puppetBody.rotation.z=moving?stride*0.06:Math.sin(t*0.85)*0.07;
  puppetBody.rotation.y=moving?0:Math.sin(t*0.55)*0.15;
  frontIdle.rotation.z=moving?stride*0.03:0; backIdle.rotation.z=-frontIdle.rotation.z;
  /* R33 gym poses: block/shelter, roll squash, hug kneel, build work, sword twist */
  puppetBody.scale.set(1,1,1);
  if(!ps.grounded)puppetBody.rotation.x=clamp(-ps.vy*0.025,-0.18,0.28);
  if(ps.rollT>0){ const rp=1-ps.rollT/ps.rollDur, sq=Math.sin(rp*Math.PI); puppetBody.rotation.x=0.55*sq; puppetBody.scale.y=1-0.22*sq; }
  if(ps.hugT>0){ puppetBody.rotation.x=0.32; puppetBody.scale.y=0.8; puppetBody.position.y-=0.1; }
  if(ps.working){ puppetBody.rotation.x=0.28+Math.sin(t*11)*0.05; puppetBody.position.y+=Math.abs(Math.sin(t*11))*0.04; }
  if(ps.blocking){ puppetBody.rotation.x+=crouchShield?0.3:0.1; if(crouchShield)puppetBody.scale.y*=0.82; }
  if(ps.attackT>0){ const sp=1-ps.attackT/PCFG.attackDurSec; puppetBody.rotation.y+=Math.sin(sp*Math.PI)*0.45*(ps.attackDir||1); }
  shieldCard.visible=ps.blocking; shieldCard.position.y=crouchShield?0.72:1.0; shieldCard.scale.setScalar(crouchShield?0.85:1);
  if(ps.attackT>0&&ps.attackT<PCFG.attackDurSec){
    const sp=1-ps.attackT/PCFG.attackDurSec;
    slashCard.visible=sp>0.08&&sp<0.92;
    slashCard.rotation.z=lerp(0.9,-0.75,sp)*(ps.attackDir||1);
    slashCard.material.opacity=1-sp*0.55;
    slashCard.scale.setScalar(0.8+sp*0.45);
  } else slashCard.visible=false;

  /* hinge pieces follow their driver. The flat card lies printed-face-up
     exactly over its ink print; beyond 52m a folded unit is invisible and
     costs zero draw calls. */
  for(const p of popups){
    p.group.visible=!(p.prog<0.02&&p._d>52);
    /* R29: blob gone */
    if(!p.group.visible)continue;
    /* dominant-face rule: only the card facing you most is shown
       (blocks). Winner changes only when a challenger beats it clearly,
       so walking around the stack doesn't flicker. */
    if(p.singleCard){
      const azC2=Math.atan2(camera.position.x-p.x,camera.position.z-p.z);
      const score=i=>Math.cos(wrapPI(azC2-(p.ry+(p.pieces[i].ry||0))));
      let bi=(p._winIdx==null?0:p._winIdx), bs=score(bi);
      for(let i=0;i<p.pieces.length;i++){ const s=score(i); if(s>bs+0.18){bs=s;bi=i;} }
      p._winIdx=bi;
    }
    /* occluder fade: building between camera and hero (hero on its far
       side, near its axis) ghosts to 25% so he stays visible — but its
       shadow stays full (depth material untouched), and a faint ghost
       remains so you never forget the building is there. */
    if((p.singleCard||p.fadeable)&&p.prog>0.6){
      const tcx=camera.position.x-p.x, tcz=camera.position.z-p.z, cl=Math.hypot(tcx,tcz)||1;
      const hx=playerPos.x-p.x, hz=playerPos.z-p.z;
      const along=(hx*tcx+hz*tcz)/cl;
      const perp=Math.abs(hx*(tcz/cl)-hz*(tcx/cl));
      const target=(along<-0.5&&perp<p.bound*0.85&&Math.hypot(hx,hz)<18)?0.25:1;
      p.fadeValue+=(target-p.fadeValue)*Math.min(1,dt*6);
      if(p._fadeMats)for(const m of p._fadeMats)m.opacity=p.fadeValue;
    }
    for(let pi2=0;pi2<p.pieces.length;pi2++){
      const pc=p.pieces[pi2];
      const lt=clamp((p.prog-pc.delay)/(1-pc.delay),0,1);
      pc.pivot.rotation.x=pc.fold*(1-easeOutBack(Math.floor(lt*12)/12,1.35)); // stepped, on twos
      /* clamped billboard: the flat turns to face you only near its home
         front (+-57deg); beyond that it holds its angle, so circling a
         building you see its paper back — direction is never lost. */
      if(p.billboard)pc.pivot.rotation.y=clamp(wrapPI(Math.atan2(camera.position.x-p.x,camera.position.z-p.z)-p.ry),-1.0,1.0)*sstep(lt);
      /* angle calculator: a standing card shows only when its face is
         turned toward the camera (either face — paper is two-sided).
         Near edge-on it hides so it never covers the card you ARE
         looking at: from the side, the front card vanishes; from the
         front, the side card vanishes; from a corner the crossed X
         remains. Hysteresis stops boundary flicker. Flat/folding
         cards always show — seen from above they cover nothing. */
      if(p.singleCard){
        const isWin=(pi2===(p._winIdx==null?0:p._winIdx));
        pc.front.castShadow=isWin;
        applyPieceVis(pc,p.prog>0.85?isWin:true);
      }
      else if(p.fadeable) applyPieceVis(pc,true);
      else if(Math.abs(pc.pivot.rotation.x)<0.3){
        const azN=p.ry+(pc.ry||0);
        const azC=Math.atan2(camera.position.x-p.x,camera.position.z-p.z);
        const edge=Math.abs(Math.abs(wrapPI(azC-azN))-Math.PI/2); // 0 = edge-on
        if(pc._vis&&edge<0.31)pc._vis=false; else if(!pc._vis&&edge>0.41)pc._vis=true;
        applyPieceVis(pc,pc._vis);
      } else applyPieceVis(pc,true);
    }
    if(p.blades&&p.prog>0.6) p.blades.rotation.z-=dt*1.8*p.prog;
  }

  /* paper clouds drift like theatre mobiles (sky is a backdrop image now) */
  paperTime.value=t;
  cloudGroup.rotation.y=t*0.008;
  for(const cb of cloudBob) cb.m.position.y=cb.y+Math.sin(t*0.3+cb.ph)*0.35;

  /* R31 burn-house machine: far ink -> near glow -> warning -> secret -> ash.
     Removed: never runs, so no glow/warning/ember/ash/collapse. */
  if(false&&burnPopup){
    const Bc=ASHENFALL_CONFIG.burn;
    const dNow=Math.hypot(playerPos.x-burnEntry.x,playerPos.z-burnEntry.z);
    const warnTarget=burnState.burned?0:clamp((Bc.warningDist-dNow)/Math.max(0.01,Bc.warningDist-Bc.secretDist),0,1);
    burnState.warnAmt+=(warnTarget-burnState.warnAmt)*Math.min(1,dt*3);
    const touchingSecret=!burnState.burned&&dNow<=Bc.secretDist;
    if(touchingSecret&&!burnState.secretSeen){ burnState.secretSeen=true; burnState.secretClock=0; }
    if(!burnState.burned){
      if(touchingSecret) burnState.secretClock+=dt;
      if(touchingSecret&&burnState.secretSeen&&burnState.secretClock>Bc.graceSec)
        burnState.progress=Math.min(1,burnState.progress+dt/Bc.burnDurationSec);
      else if(dNow>Bc.secretDist){
        burnState.progress=Math.max(0,burnState.progress-dt*Bc.recoverRate); /* stepping back saves it */
        if(burnState.progress<=0){ burnState.secretSeen=false; burnState.secretClock=0; } /* fully recovered: next touch is a fresh first touch */
      }
      if(burnState.progress>=1) burnState.burned=true;
    }
    const secretVisTarget=touchingSecret?1:0; /* R32: the drawing only shows while Bram stays close */
    burnState.secretVis+=(secretVisTarget-burnState.secretVis)*Math.min(1,dt*(secretVisTarget>burnState.secretVis?7:12));
    if(burnMat){
      const curlV=clamp(burnState.warnAmt*0.85+burnState.progress,0,1);
      burnMat.userData.uCurl.value=curlV; burnMat.userData.uBurn.value=burnState.progress;
      if(burnBackMat){ burnBackMat.userData.uCurl.value=curlV; burnBackMat.userData.uBurn.value=burnState.progress; }
      const glowT=burnState.burned?0:clamp(1-dNow/Bc.windowGlowDist,0,1);
      burnState.glow+=(glowT-burnState.glow)*Math.min(1,dt*2);
      burnMat.emissiveIntensity=burnState.glow*0.55+burnState.warnAmt*0.15;
    }
    if(secretMesh&&secretMat){
      /* R32 the secret costs the house: clarity IS burn progress. At first touch only the
         blurred faint layer shows; the clear drawing resolves through the burn and is fully
         readable at secretClearFull, just before collapse. Stepping back closes secretVis. */
      const clearStart=clamp(Bc.secretClearStart??0.30,0,0.95);
      const clearFull=clamp(Bc.secretClearFull??0.92,clearStart+0.01,1);
      const rawClarity=clamp((burnState.progress-clearStart)/Math.max(0.01,clearFull-clearStart),0,1);
      const clarity=rawClarity*rawClarity*(3-2*rawClarity);
      const collapseFade=burnState.burned?Math.max(0,1-burnState.burnFade):1;
      secretMat.opacity=burnState.secretVis*clarity*collapseFade;
      if(secretFaintMat) secretFaintMat.opacity=burnState.secretVis*(Bc.secretFaintOpacity??0.38)*(1-clarity)*collapseFade;
      secretMesh.visible=secretMat.opacity>0.003;
      if(secretFaintMesh) secretFaintMesh.visible=secretFaintMat.opacity>0.003;
    }
    if(emberPts){
      const ea=burnState.burned?Math.max(0,1-burnState.burnFade):clamp(burnState.warnAmt*0.8+burnState.progress,0,1);
      emberPts.material.opacity=ea*0.9;
      if(ea>0.02){ const ep=emberPts.geometry.attributes.position;
        for(let i=0;i<EMBER_N;i++){ const life=(t*0.35+emberPhase[i])%1;
          ep.setXYZ(i,Math.sin(emberPhase[i]*40+t*1.7)*1.1*(0.4+life),life*2.6,Math.cos(emberPhase[i]*31+t*1.3)*1.1*(0.4+life)); }
        ep.needsUpdate=true; }
    }
    if(ashMesh) ashMesh.material.opacity=burnState.burned?1:burnState.progress*0.9; /* ash stays on the ground */
    if(burnState.burned){ /* charred card folds flat for good */
      burnState.burnFade=Math.min(1,burnState.burnFade+dt/1.6);
      for(const pc of burnPopup.pieces) pc.pivot.rotation.x+=(pc.fold-pc.pivot.rotation.x)*Math.min(1,dt*1.8);
    }
    if(actx&&master){ /* wordless warning: the world goes quiet; crackle only when burning */
      const ducked=burnState.warnAmt>0.03||burnState.progress>0.001||burnState.burned;
      master.gain.setTargetAtTime(ducked?ASHENFALL_CONFIG.audio.masterDucked:ASHENFALL_CONFIG.audio.masterNormal,actx.currentTime,0.18);
      if(burnGain){ /* recorded loop level follows warning/burn; silent until the file loads */
        const burnLevel=burnState.burned?clamp(1-burnState.burnFade,0,1):clamp(burnState.warnAmt*0.06+burnState.progress,0,1);
        burnGain.gain.setTargetAtTime(burnLevel*(ASHENFALL_CONFIG.audio.burnLoopVolume??0.9),actx.currentTime,0.12);
      }
    }
  }
  /* ash flakes fall around Bram from the start */
  if(ashFlakes){ ashFlakes.position.set(playerPos.x,0,playerPos.z);
    const fp3=ashFlakes.geometry.attributes.position;
    for(let i=0;i<FLK.count;i++){ let y=fp3.getY(i)-dt*FLK.fallSpeed; if(y<0.15)y=FLK.height;
      fp3.setXYZ(i,flakeBX[i]+Math.sin(t*0.7+flakePh[i])*0.7,y,flakeBZ[i]+Math.cos(t*0.5+flakePh[i])*0.5); }
    fp3.needsUpdate=true; }
  updateGym(dt,t); updatePageTest(dt,t);
  heroContact.position.set(playerPos.x,groundY(playerPos.x,playerPos.z)+GY+0.02,playerPos.z);
  for(const m of tufts) m.rotation.y=Math.atan2(camera.position.x-m.position.x,camera.position.z-m.position.z);

  /* dust motes drift */
  for(let i=0;i<MOTES;i++){
    motePos[i*3]  =moteBase[i*3]  +Math.sin(t*0.11+motePh[i]*1.7)*1.3;
    motePos[i*3+1]=moteBase[i*3+1]+Math.sin(t*0.25+motePh[i])*0.8;
    motePos[i*3+2]=moteBase[i*3+2]+Math.cos(t*0.09+motePh[i])*1.1;
  }
  moteGeo.attributes.position.needsUpdate=true;

  /* camera follow (damped orbit around the knight) */
  camTarget.lerp(playerPos,Math.min(1,dt*6));
  const cp=Math.cos(camPitch);
  camera.position.set(
    camTarget.x+Math.sin(camYaw)*cp*camDist,
    camTarget.y+Math.sin(camPitch)*camDist+1.2,
    camTarget.z+Math.cos(camYaw)*cp*camDist);
  { const cgy=groundY(camera.position.x,camera.position.z)+GY+0.6; if(camera.position.y<cgy)camera.position.y=cgy; }
  camera.lookAt(camTarget.x,camTarget.y+1.4,camTarget.z);

  if(moving||shadowDirty||Math.abs(camYaw-_pYaw)>0.0005||Math.abs(camPitch-_pPitch)>0.0005||Math.abs(camDist-_pDist)>0.01)renderer.shadowMap.needsUpdate=true;
  _pYaw=camYaw; _pPitch=camPitch; _pDist=camDist;
  renderer.info.reset();
  if(fxOn&&composer){ if(fxPass)fxPass.uniforms.uTime.value=t; composer.render(); } else renderer.render(scene,camera);

  /* stats twice a second: fps / draw calls / triangles / pop-ups standing */
  statFrames++; statTime+=dt;
  if(statTime>=0.5){
    statFps=Math.round(statFrames/statTime); statFrames=0; statTime=0;
    const info=renderer.info.render;
    const _pv=playerPos.clone(); _pv.y+=1.0; _pv.project(camera); const kScr=`k@${Math.round((_pv.x*0.5+0.5)*100)},${Math.round((0.5-_pv.y*0.5)*100)}`;
    statsEl.innerHTML=`<b>${statFps}</b> fps · <b>${info.calls}</b> draws<br/><b>${(info.triangles/1000).toFixed(1)}k</b> tris · <b>${upCount}</b> fold-units up<br/>far units cost 0 draws<br/>knight texture: ${knightGenState} ${knightUV} cov${knightCov} c${knightCen} w${knightW}<br/>cam p${camPitch.toFixed(2)} d${Math.round(camDist)} ${kScr} fx${fxOn&&composer?'ON':'off'} · R33/flat riso gnd${groundIdx}-${GROUND_STYLES[groundIdx].name} cmp${cmpMode} ♥${ps.hearts} scr${ps.scraps} hnd${houndState.state}/${houndState.hp} brg${bridgeState.progress.toFixed(1)} pg${pageTest.angle.toFixed(2)}${pageTest.jammed?' JAM':''} crow${pageTest.crow.state} grdPRINT`;
  }
}
animate();

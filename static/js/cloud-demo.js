import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { VIRIDIS } from './viridis.js';

const el = id => document.getElementById(id);
const viewport = el('demo-viewport'), canvas = el('demo-canvas');
const status = el('demo-status'), select = el('demo-scene'), slider = el('demo-frame');
const buttons = Object.fromEntries(['prior', 'current', 'change', 'visibility'].map(v => [v, el(`demo-${v}`)]));
const titles = {prior:'Prior', current:'Current', change:'Change detection', visibility:'Cross visibility'};
let renderer, scene, camera, controls, cloud, metadata, datasetShown;
let activeView = 'current', frameIndex = 0, ticket = 0, visible = true, debounce;
const cache = new Map(), manifests = new Map();
const palette = {prior:new THREE.Color('#a9a9a9'), current:new THREE.Color('#f4d03f'),
  positive:new THREE.Color('#2986ff'), negative:new THREE.Color('#ef5350'),
  outside:new THREE.Color('#686868')};
const confidencePalette = VIRIDIS.map(hex => new THREE.Color(hex));

function render() { if (renderer && visible) renderer.render(scene, camera); }
function resetCamera() {
  if (!metadata) return;
  const bounds = new THREE.Box3();
  for (const asset of Object.values(metadata.views)) {
    if (!asset.bounds) continue;
    bounds.expandByPoint(new THREE.Vector3(...asset.bounds[0]));
    bounds.expandByPoint(new THREE.Vector3(...asset.bounds[1]));
  }
  const center=bounds.getCenter(new THREE.Vector3()), size=bounds.getSize(new THREE.Vector3()).length();
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(.6,-.8,.65).multiplyScalar(size*.52));
  camera.far=Math.max(500,size*20); camera.updateProjectionMatrix(); controls.update(); render();
}
function initialize() {
  if (renderer) return;
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)); renderer.setClearColor('#101c20');
  scene=new THREE.Scene(); camera=new THREE.PerspectiveCamera(48,1,.05,500); camera.up.set(0,0,1);
  controls=new OrbitControls(camera,canvas); controls.addEventListener('change',render);
  const resize=()=>{const w=viewport.clientWidth,h=viewport.clientHeight; renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render();};
  new ResizeObserver(resize).observe(viewport);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;render();}).observe(viewport);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status.textContent='Graphics interrupted. Reload to reopen the viewer.';});
  resize(); el('demo-start').hidden=true;
}
async function fetchAsset(url, json=false) {
  const store=json?manifests:cache;
  if (store.has(url)) {const value=store.get(url);store.delete(url);store.set(url,value);return value;}
  const response=await fetch(url,{cache:'no-cache'}); if(!response.ok) throw Error(`Could not load data (${response.status})`);
  const value=json?await response.json():await response.arrayBuffer(); store.set(url,value);
  // Bound memory rather than retaining all 100 frames. No prefetch burst.
  if (!json) while(store.size>36) store.delete(store.keys().next().value);
  return value;
}
function updateButtons(info) {
  const custom=select.value==='custom-test';
  buttons.change.disabled=info ? !(info.frames || info.views.change) : !custom;
  buttons.visibility.disabled=info ? !info.frames?.[0]?.map_confidence : !custom;
  for(const [view,button] of Object.entries(buttons)) button.setAttribute('aria-pressed',String(view===activeView));
}
async function positions(base, asset) {
  const buffer=await fetchAsset(base+asset.file);
  if(buffer.byteLength!==asset.points*12) throw Error('Point count mismatch');
  const data=new Float32Array(buffer); if(!data.every(Number.isFinite)) throw Error('Invalid coordinates'); return data;
}
async function values(base,asset,count) {
  const data=new Uint8Array(await fetchAsset(base+asset.file));
  if(data.length!==count) throw Error('Attribute count mismatch'); return data;
}
function uniform(count,color) {const rgb=new Float32Array(count*3);for(let i=0;i<count;i++)color.toArray(rgb,i*3);return rgb;}
function classified(labels,baseColor,changedColor) {
  const rgb=new Float32Array(labels.length*3);
  labels.forEach((v,i)=>{if(v>1)throw Error('Invalid prediction class');(v?changedColor:baseColor).toArray(rgb,i*3);});return rgb;
}
function confidenceColors(data) {
  const rgb=new Float32Array(data.length*3);
  data.forEach((v,i)=>{(v===255?palette.outside:confidencePalette[Math.round(v*255/254)]).toArray(rgb,i*3);});return rgb;
}
function concat(parts) {const result=new Float32Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){result.set(p,offset);offset+=p.length;}return result;}
async function showView(view=activeView,reset=false) {
  const request=++ticket,dataset=select.value,index=frameIndex;
  try {
    initialize(); viewport.setAttribute('aria-busy','true');status.textContent='Loading frame…';
    const base=`./static/data/${dataset}/`, info=await fetchAsset(base+'scene.json',true);
    if(request!==ticket)return;
    if((view==='visibility'&&!info.frames)||(view==='change'&&!info.frames&&!info.views.change))view='current';
    const frame=info.frames?.[Math.min(index,info.frames.length-1)];
    const p=await positions(base,info.views.prior), parts=[p],rgb=[];
    if(view==='prior')rgb.push(uniform(p.length/3,palette.prior));
    else {
      const asset=frame?frame.current:info.views.current;
      const c=await positions(base,asset); parts.push(c);
      if(view==='change'&&frame) {
        const [mp,sp]=await Promise.all([values(base,info.final_map_classes,p.length/3),values(base,asset.classes,c.length/3)]);
        rgb.push(classified(mp,palette.prior,palette.negative),classified(sp,palette.current,palette.positive));
      } else if(view==='visibility'&&frame) {
        const [mp,sp]=await Promise.all([values(base,frame.map_confidence,p.length/3),values(base,frame.scan_confidence,c.length/3)]);
        rgb.push(confidenceColors(mp),confidenceColors(sp));
      } else rgb.push(uniform(p.length/3,palette.prior),uniform(c.length/3,palette.current));
    }
    if(request!==ticket)return;
    const xyz=concat(parts);
    if(cloud){scene.remove(cloud);cloud.children.forEach(layer=>{layer.geometry.dispose();layer.material.dispose();});}
    cloud=new THREE.Group();
    parts.forEach((points,i)=>{
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(points,3));
      geometry.setAttribute('color',new THREE.BufferAttribute(rgb[i],3));
      const context=i===0&&view!=='prior'&&view!=='visibility';
      const material=new THREE.PointsMaterial({vertexColors:true,size:Number(el('demo-size').value)*(i?1.5:.8),
        sizeAttenuation:false,transparent:context,opacity:context?.45:1,
        depthWrite:!context,depthTest:i===0});
      const layer=new THREE.Points(geometry,material);layer.renderOrder=i;cloud.add(layer);
    });
    scene.add(cloud);
    const changed=datasetShown!==dataset;metadata=info;datasetShown=dataset;activeView=view;
    updateButtons(info);
    el('demo-timeline').hidden=!frame;
    if(frame){slider.max=info.frames.length-1;slider.value=index;el('demo-frame-label').textContent=`Frame ${String(frame.frame_id).padStart(6,'0')} · ${index+1} / ${info.frames.length}`;}
    el('demo-legend').hidden=view==='visibility';el('demo-confidence-legend').hidden=view!=='visibility';
    el('demo-change-legend').hidden=view!=='change';
    status.textContent=`${info.name} · ${titles[view]} · Frame ${frame?String(frame.frame_id).padStart(6,'0'):info.frame_id}${view==='change'?' · Final map (1,124 frames)':''}`;
    canvas.dataset.mapResult=view==='change'?'final-1124':'prior';
    canvas.dataset.ready='true';canvas.dataset.scene=dataset;canvas.dataset.view=view;canvas.dataset.frame=String(frame?.frame_id??info.frame_id);
    if(reset||changed)resetCamera();render();
  }catch(error){if(request===ticket)status.textContent=`${error.message}. Try again or reload.`;}
  finally{if(request===ticket)viewport.setAttribute('aria-busy','false');}
}
el('demo-load').addEventListener('click',()=>showView(activeView,true));
for(const [view,button] of Object.entries(buttons))button.addEventListener('click',()=>{clearTimeout(debounce);activeView=view;showView(view);});
slider.addEventListener('input',()=>{
  frameIndex=Number(slider.value);++ticket;clearTimeout(debounce);
  const id=metadata?.frames?.[frameIndex]?.frame_id;
  el('demo-frame-label').textContent=`Frame ${String(id??frameIndex).padStart(6,'0')} · ${frameIndex+1} / 100`;
  debounce=setTimeout(()=>showView(activeView),90);
});
select.addEventListener('change',()=>{clearTimeout(debounce);++ticket;metadata=null;frameIndex=0;slider.value=0;
  if(select.value!=='custom-test'&&['change','visibility'].includes(activeView))activeView='current';
  updateButtons();el('demo-timeline').hidden=true;showView(activeView,true);
});
el('demo-reset').addEventListener('click',resetCamera);
el('demo-size').addEventListener('input',()=>{if(cloud){cloud.children.forEach((layer,i)=>{layer.material.size=Number(el('demo-size').value)*(i?1.5:.8);});render();}});
updateButtons();

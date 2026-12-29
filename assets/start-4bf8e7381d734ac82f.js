
function createStreetRenderer(engine,surface){
 // Acquire the context before Three installs listeners. Some drivers reject
 // the high-performance adapter or multisampling but accept default power.
 const options={alpha:true,depth:true,stencil:true,antialias:!compactGPU,powerPreference:'high-performance'}
 let context
 for(const settings of [options,{...options,antialias:false,powerPreference:'default'}]){
  try{context=surface.getContext('webgl2',settings)}catch(error){
   if(error.name!=='SecurityError')throw error
  }
  if(context)return new engine.WebGLRenderer({canvas:surface,context,antialias:settings.antialias})
 }
 launchIssue('WebGL 2 is unavailable',true)
 throw new Error('WebGL 2 unavailable after graphics retry')
}
function launchIssue(note,graphics=false){
 const screen=document.getElementById('launch')
 if(!screen)return
 screen.hidden=false
 screen.style.opacity=''
 screen.style.pointerEvents='auto'
 screen.className='fault'
 document.getElementById('launchNote').textContent=note||'The game couldn’t start. Reload once. If this happens again, tell the playtest organizer which browser you used.'
 const help=document.getElementById('graphicsHelp')
 help.hidden=!graphics
 if(graphics){
  const online=/^https?:$/.test(location.protocol)
  const target=document.getElementById('playAddress')
  target.hidden=!online
  target.value=online?location.origin+location.pathname:''
  document.getElementById('browserHelp').textContent=online
   ?'Open this link in Safari on Mac or iPhone, or try another browser with WebGL 2. Select the address to copy it.'
   :'Open this HTML file in Safari on Mac or another browser with WebGL 2.'
  document.getElementById('chromeHelp').hidden=!/Chrome\//.test(navigator.userAgent)||/Android|Edg\/|OPR\//.test(navigator.userAgent)
 }
 const button=screen.querySelector('button')
 button.hidden=false
 screen.oncancel=e=>e.preventDefault()
 if(!screen.open&&screen.showModal)screen.showModal()
 button.focus({preventScroll:true})
}
function launchError(){
 const screen=document.getElementById('launch')
 if(screen&&!screen.hidden&&!screen.classList.contains('fault'))launchIssue()
}
window.addEventListener('error',launchError)
function streetReady(){
 const screen=document.getElementById('launch')
 if(screen.className==='fault')return
 window.removeEventListener('error',launchError)
 screen.style.opacity='0'
 screen.style.pointerEvents='none'
 setTimeout(()=>{if(!screen.classList.contains('fault'))screen.hidden=true},215)
}
// Install before the first render. If the first frame failed, restoration
// still needs to finish startup, including its error handler.
function watchDisplay(){
 canvas.addEventListener('webglcontextlost',suspendGraphics)
 canvas.addEventListener('webglcontextrestored',resumeGraphics)
 window.addEventListener('pagehide',retireGame)
 if(renderer.getContext().isContextLost())suspendGraphics()
}

// WebKit shares one GPU process across tabs. Keep its framebuffers and
// atlases bounded, especially when loading a second scene on a Retina display.
// Preserve the camera's field of view, the skyline and the physics for everyone.
const compactGPU=navigator.vendor==='Apple Computer, Inc.'||navigator.deviceMemory<=4||/iPhone|iPod|iPad/.test(navigator.userAgent)
const signScale=compactGPU?.75:1
// Reduce the world buffer only after sustained pressure. DOM text stays
// at native resolution. All world distances, input timing and physics
// are independent of this short-lived performance setting.
const pixelPace={level:0,ms:0,frames:0,slow:0,smooth:0,aligned:0,fast:0,steady:0}
function resetPace(level=0){
 Object.assign(pixelPace,{level,ms:0,frames:0,slow:0,smooth:0,aligned:0,fast:0,steady:0})
}
function paceFrame(ms){
 if(!S.eco||ms<=0||ms>300||pop.open||atTitle||document.hidden||displaySuspended)return
 const a=pixelPace
 a.frames++;a.ms+=ms
 if(ms>29)a.slow++
 if(ms>=32.65&&ms<=34.05)a.aligned++
 if(ms<22.5)a.fast++
 if(a.ms<3600)return
 let level=a.level
 // Some browsers schedule every animation callback at exactly 30 Hz.
 // Try a smaller buffer first. When that changes nothing for several
 // windows, restore detail instead of leaving the city blurry forever.
 // Mixed 16 / 33 ms frames and larger misses still trigger adaptation.
 const aligned=a.aligned>=.936*a.frames&&a.fast===0
 a.steady=aligned?Math.min(7,a.steady+1):0
 if(a.steady>=2){
  if(a.steady>=4)level=Math.max(0,level-1)
  a.smooth=0
 }else if(a.slow>a.frames*.17){
  level=Math.min(2,level+1);a.smooth=0
 }else if(a.slow<a.frames*.018&&a.ms/a.frames<18.25){
  if(++a.smooth>4)level=Math.max(0,level-1)
 }else a.smooth=0
 a.frames=a.ms=a.slow=a.aligned=a.fast=0
 if(a.level!==level){
  a.level=level;a.smooth=0
  resize()
 }
}
function screenDensity(){
 const mobile=innerWidth<700
 const factor=[1,.918,.846][pixelPace.level]
 const ratio=S.eco?(mobile?1:.84)*factor:Math.min(devicePixelRatio,mobile?1.32:1.45)
 const limit=S.eco?1550000*factor*factor:compactGPU?2160000:3800000
 return Math.min(ratio,Math.sqrt(limit/Math.max(1,innerWidth*innerHeight)))
}
// Pure data for immutable signs and ambient occlusion. Sever the drawing
// surfaces after upload preparation so WebKit need not keep a backing surface
// for every distant sign. Dynamic classroom boards and films stay on canvas.
function permanentTexture(cv,mask=false){
 if(!renderer.capabilities.isWebGL2){
  const map=new T.CanvasTexture(cv)
  if(mask)map.flipY=false
  return map
 }
 const w=cv.width,h=cv.height
 const src=cv.getContext('2d').getImageData(0,0,w,h).data
 let pixels
 if(mask){
  pixels=new Uint8Array(w*h)
  for(let i=0;i<pixels.length;i++)pixels[i]=src[i*4]
 }else{
  pixels=new Uint8Array(src.buffer,src.byteOffset,src.byteLength)
  const row=new Uint8Array(w*4)
  for(let y=0;y<(h>>1);y++){
   const low=y*w*4,high=(h-1-y)*w*4
   row.set(pixels.subarray(low,low+row.length))
   pixels.copyWithin(low,high,high+row.length)
   pixels.set(row,high)
  }
 }
 const map=new T.DataTexture(pixels,w,h,mask?T.RedFormat:T.RGBAFormat,T.UnsignedByteType)
 map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true
 cv.width=cv.height=1
 return map
}
// Back-forward cache entries remain usable. For an actual unload, release the
// current GPU context before the next document starts compiling its shaders.
let quittingGame=false,displaySuspended=false,priorControl=null
// Block application shortcuts while a new context is pending. Retain native
// focus, browser commands and keyboard activation for the recovery button.
window.addEventListener('keydown',e=>{
 if(!displaySuspended)return
 e.stopImmediatePropagation()
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['Tab','Enter',' ','F5'].includes(e.key))e.preventDefault()
},true)
function retireGame(e){
 if(e.persisted||quittingGame)return
 quittingGame=true
 stopListening();stopRadio();stopSpeech()
 if(voiceContext&&voiceContext.state!=='closed')voiceContext.close().catch(()=>{})
 if(!renderer.getContext().isContextLost()){
  renderer.dispose()
  renderer.forceContextLoss()
 }
}
function suspendGraphics(e){
 e?.preventDefault()
 if(quittingGame||displaySuspended)return
 sessionMeter.lost++;sessionMeter.last=0
 priorControl=document.activeElement
 displaySuspended=true
 freezeClock();stopListening();stopRadio();stopSpeech();stopRingSound();holdWalk();releaseView()
 keys={};hotKey=braking=false;drag=null;look=0;stopStick();muteDistrict()
 save();writeTime()
 launchIssue('Graphics paused. Waiting to reconnect. You can also reload your save.')
}
function resumeGraphics(){
 if(quittingGame||!displaySuspended)return
 displaySuspended=false;sessionMeter.resumed++
 const screen=$('launch')
 if(screen.open)screen.close()
 screen.hidden=true
 screen.classList.remove('fault')
 screen.style.pointerEvents='none'
 screen.querySelector('button').hidden=true
 previous=0;clockMark=null
 const focus=priorControl?.isConnected?priorControl:pop.open?pop.querySelector('button'):canvas
 priorControl=null
 focus?.focus({preventScroll:true})
 if(FREE&&elapsed>=allowance&&!atTitle&&!locked)endPass()
 renderer.shadowMap.enabled=!S.eco
 renderer.shadowMap.type=T.PCFSoftShadowMap
 if(!frame.ready){frame.ready=true;streetReady()}
 if(fitting)fitting.bgW=0
 if(photoMode)photoMode.dirty=true
 lastMirror=-Infinity;lightSample.time=-1e4;streetTake.frame=-Infinity
 resize()
 message('Graphics restored. Your game is still here.')
}




// Browser-distributed Waterfront only. Let the browser preload both
// resources in parallel, but never execute game code with a missing engine.
;(()=>{
 const root=document.currentScript.dataset
 const screen=document.getElementById('launch')
 const note=document.getElementById('launchNote')
 const button=screen.querySelector('button')
 let ready=false
 const timer=setTimeout(()=>{
  if(ready||screen.hidden||screen.className==='fault')return
  note.textContent='Still downloading. Keep this window open, or reload to try again.'
  button.hidden=false
 },15000)
 function fail(){
  clearTimeout(timer)
  launchIssue('Download interrupted. Reconnect and reload to try again.')
 }
 function load(key,next){
  const part=document.createElement('script')
  part.src=root[key]
  part.integrity=root[key+'Integrity']
  part.onerror=fail
  part.onload=next
  document.body.append(part)
 }
 note.textContent='Loading the harbor'
 load('engine',()=>{
  if(!window.THREE)return fail()
  note.textContent='Loading the streets and people'
  load('game',()=>{
   clearTimeout(timer)
   ready=true
   if(screen.className==='fault'||screen.hidden)return
   button.hidden=true
   note.textContent='Opening the waterfront'
  })
 })
})()

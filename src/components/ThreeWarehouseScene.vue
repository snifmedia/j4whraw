<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const props = defineProps({
  blocks: { type: Array, default: () => [] },
  selectedId: { type: String, default: null }
})
const emit = defineEmits(['select'])
const host = ref(null)
const search = ref('')
const heatmap = ref(true)
const labelsVisible = ref(true)
const autoRotate = ref(false)
const hoveredId = ref(null)
const renderError = ref('')
let renderer, scene, camera, controls, observer, frame, raycaster, pointer, rackGroup
let pointerStart = null
let floor, grid, environmentGroup
const rackObjects = new Map()
const blockPositions = new Map()
const clock = new THREE.Clock()
const filteredBlocks = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.blocks
  return props.blocks.filter(block => {
    const values = [block.code, block.name, block.notes,
      ...(block.lines || []).flatMap(line => [line.item?.material_no, line.item?.nama_id, line.item?.brand, line.item?.category])]
    return values.some(value => String(value || '').toLowerCase().includes(q))
  })
})
const maxStock = computed(() => Math.max(1, ...props.blocks.map(block => Number(block.total) || 0)))
const occupiedCount = computed(() => props.blocks.filter(block => Number(block.itemCount) > 0).length)
const totalUnits = computed(() => props.blocks.reduce((sum, block) => sum + (Number(block.total) || 0), 0))
const selectedBlock = computed(() => props.blocks.find(block => block.id === props.selectedId) || null)
const number = value => Number(value || 0).toLocaleString('id-ID')

function dims() {
  return { width: Math.max(1, host.value?.clientWidth || 1), height: Math.max(300, host.value?.clientHeight || 560) }
}
function stockColor(block) {
  const ratio = (Number(block.total) || 0) / maxStock.value
  if (!block.itemCount) return new THREE.Color('#68727e')
  if (ratio >= .7) return new THREE.Color('#ed454d')
  if (ratio >= .3) return new THREE.Color('#d69a43')
  return new THREE.Color('#5caa86')
}
function makeMat(color, roughness=.72, metalness=.12) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}
function addBox(parent, name, size, position, material, cast=true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.name = name
  mesh.position.set(...position)
  mesh.castShadow = cast
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
function makeTextSprite(text, options={}) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = options.background || 'rgba(17,22,29,.92)'
  ctx.beginPath()
  ctx.roundRect(5, 8, 502, 112, 12)
  ctx.fill()
  ctx.fillStyle = options.color || '#ffffff'
  ctx.font = '800 42px Arial'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(text || '').toUpperCase().slice(0, 22), 256, 65)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
  sprite.scale.set(options.width || 3.1, options.height || .78, 1)
  return sprite
}
function disposeGroup(group) {
  group.traverse(object => {
    object.geometry?.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
      material.map?.dispose()
      material.dispose()
    })
  })
  group.clear()
}
function addArchitecture(width, depth) {
  const concrete = makeMat('#303944', .9, .08)
  const steel = makeMat('#46515e', .55, .35)
  const dark = makeMat('#202832', .8, .2)
  // Industrial perimeter columns and roof girders frame the storage floor.
  for (const x of [-width/2, width/2]) {
    for (let z=-depth/2; z<=depth/2; z+=10) {
      addBox(environmentGroup, 'STRUCTURAL COLUMN', [.38, 7, .38], [x, 3.5, z], concrete)
    }
  }
  for (let x=-width/2; x<=width/2; x+=10) {
    addBox(environmentGroup, 'ROOF GIRDER', [.24, .28, depth], [x, 6.8, 0], steel)
  }
  for (let z=-depth/2; z<=depth/2; z+=10) {
    addBox(environmentGroup, 'PERIMETER BEAM', [width, .24, .24], [0, 6.65, z], steel)
  }
  // High-bay industrial lights.
  for (let x=-width/2+5; x<=width/2-5; x+=10) {
    const lamp = new THREE.PointLight(0xf3f5fa, 38, 24, 2)
    lamp.position.set(x, 6.1, 0)
    environmentGroup.add(lamp)
    const fixture = addBox(environmentGroup, 'LIGHT FIXTURE', [1.2,.08,.32], [x,6.45,0], makeMat('#dce3e9',.35,.2), false)
    fixture.material.emissive = new THREE.Color('#9daab5')
    fixture.material.emissiveIntensity = .12
  }
}
function addFloor(width, depth) {
  floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), makeMat('#202832', .94, .04))
  floor.rotation.x = -Math.PI/2
  floor.position.y = -.12
  floor.receiveShadow = true
  environmentGroup.add(floor)
  grid = new THREE.GridHelper(Math.max(width,depth), Math.max(20,Math.round(Math.max(width,depth)/1.5)), '#3b4652', '#303a45')
  grid.position.y = -.105
  environmentGroup.add(grid)
  const laneMat = makeMat('#d2a044', .65, .12)
  laneMat.emissive = new THREE.Color('#6b4b1c')
  laneMat.emissiveIntensity = .12
  // Main forklift aisle with dashed center guide.
  addBox(environmentGroup,'AISLE EDGE',[.12,.018,depth*.88],[0,-.075,0],laneMat,false)
  addBox(scene,'AISLE EDGE',[.12,.018,depth*.88],[3.2,-.075,0],laneMat,false)
  const dashMat = makeMat('#d4d9df',.7,.05)
  for(let z=-depth*.4;z<depth*.4;z+=2.7) addBox(environmentGroup,'AISLE GUIDE',[.055,.02,1.2],[1.6,-.065,z],dashMat,false)
  // Floor zone markings.
  for (const z of [-depth*.42, depth*.42]) {
    addBox(environmentGroup,'ZONE LINE',[width*.9,.025,.09],[0,-.06,z],laneMat,false)
  }
}
function createRack(block, index, layout) {
  const {cols, rows, width, depth} = layout
  const bank = index % 2
  const slot = Math.floor(index / 2)
  const col = slot % cols
  const row = Math.floor(slot / cols)
  const x = (col - (cols-1)/2) * 6.2
  const z = (bank===0 ? -1 : 1) * (4.3 + row*5.1)
  const rack = new THREE.Group()
  rack.name = block.code || 'STORAGE BLOCK'
  rack.userData.blockId = block.id
  rack.position.set(x,0,z)
  rackGroup.add(rack)
  rackObjects.set(block.id,rack)
  blockPositions.set(block.id,new THREE.Vector3(x,1.1,z))
  const frameMat = makeMat('#9ba6b2',.48,.72)
  const beamMat = makeMat('#e34b4e',.55,.45)
  const deckMat = makeMat('#3f4a56',.82,.22)
  const stockMat = makeMat(stockColor(block))
  stockMat.userData.stockHeatmap = true
  const uprightX = [-1.22,1.22]
  for (const px of uprightX) {
    const post = addBox(rack,'RACK UPRIGHT',[.13,3.45,.13],[px,1.72,0],frameMat)
    post.userData.blockId = block.id
    for(let y=.25;y<3.4;y+=.35) addBox(rack,'UPRIGHT SLOT',[.145,.035,.145],[px,y,0],beamMat,false)
  }
  for(const y of [.48,1.48,2.48,3.35]) {
    addBox(rack,'CROSS BEAM',[2.58,.13,.14],[0,y,.84],beamMat)
    addBox(rack,'REAR BEAM',[2.58,.09,.12],[0,y,-.84],beamMat)
    addBox(rack,'SHELF DECK',[2.45,.07,1.72],[0,y-.11,0],deckMat)
  }
  // Bracing makes the rack read as industrial storage equipment, not floating shelves.
  for(const side of [-1,1]) {
    const brace = addBox(rack,'DIAGONAL BRACE',[.07,2.9,.07],[side*1.2,1.7,0],frameMat)
    brace.rotation.z = side===-1 ? -.32 : .32
  }
  const units = Math.max(0,Number(block.itemCount)||0)
  const cartonCount = units ? Math.min(9,Math.max(2,units+1)) : 0
  const cartonMat = makeMat(stockMat.color,.82,.02)
  cartonMat.userData.stockHeatmap = true
  const cartonDark = makeMat('#b8c1c9',.9,.02)
  for(let i=0;i<cartonCount;i++) {
    const level = i%3
    const rowIndex = Math.floor(i/3)
    const px = rowIndex%2===0 ? -.57 : .57
    const pz = rowIndex>=2 ? -.3 : .3
    const h = .42 + (i%2)*.08
    const box = addBox(rack,'STOCK CARTON',[.82,h,.58],[px,.63+level*1.0,pz],i%4===0?cartonDark:cartonMat)
    box.userData.blockId = block.id
    addBox(rack,'CARTON TAPE',[.035,h+.01,.59],[px,.63+level*1.0,pz],beamMat,false)
  }
  const label = makeTextSprite(block.code || 'UNNAMED', {width:2.8,height:.7,background:'#10161d'})
  label.position.set(0,4.05,0)
  label.visible = labelsVisible.value
  label.userData.blockId = block.id
  rack.add(label)
  const badge = makeTextSprite(units ? number(block.total)+' UNITS' : 'EMPTY', {
    width:2.5,height:.56,background:units?'rgba(37,53,67,.96)':'rgba(75,83,93,.96)',color:'#eef2f5'
  })
  badge.position.set(0,3.58,0)
  badge.visible = labelsVisible.value
  rack.add(badge)
  rack.userData.stockMaterial = stockMat
  rack.userData.baseColor = stockColor(block)
  rack.userData.block = block
  rack.userData.dimensions = {width,depth}
  return rack
}
function drawRacks() {
  if(!rackGroup || !scene) return
  disposeGroup(rackGroup)
  if(environmentGroup)disposeGroup(environmentGroup)
  environmentGroup=new THREE.Group()
  scene.add(environmentGroup)
  rackObjects.clear()
  blockPositions.clear()
  const count = props.blocks.length
  const cols = Math.max(2,Math.min(5,Math.ceil(Math.sqrt(Math.max(1,count)/2))))
  const rows = Math.max(1,Math.ceil(Math.ceil(count/2)/cols))
  const width = Math.max(28,cols*6.2+12)
  const depth = Math.max(24,rows*10.2+16)
  addFloor(width,depth)
  addArchitecture(width,depth)
  const layout={cols,rows,width,depth}
  props.blocks.forEach((block,index)=>createRack(block,index,layout))
  updateHighlights()
}
function updateHighlights() {
  if(!rackGroup) return
  const q=search.value.trim().toLowerCase()
  for(const [id,rack] of rackObjects) {
    const block=rack.userData.block
    const values=[block.code,block.name,block.notes,...(block.lines||[]).flatMap(line=>[line.item?.material_no,line.item?.nama_id,line.item?.brand,line.item?.category])]
    const matched=!q||values.some(v=>String(v||'').toLowerCase().includes(q))
    const active=id===props.selectedId||id===hoveredId.value
    const color=heatmap.value?stockColor(block):new THREE.Color('#a7b2bd')
    rack.traverse(obj=>{
      if(!obj.material) return
      if(obj.material.userData?.stockHeatmap && obj.material.color) obj.material.color.copy(heatmap.value?color:new THREE.Color('#a7b2bd'))
      if(obj.material.emissive) {
        obj.material.emissive.set(active?'#e63e48':'#000000')
        obj.material.emissiveIntensity=active ? 0.42 : 0
      }
      obj.material.transparent=!matched
      obj.material.opacity=matched?1:.18
    })
    rack.traverse(obj=>{if(obj.isSprite)obj.visible=labelsVisible.value})
    rack.scale.setScalar(active?1.035:1)
  }
}
function resize() {
  if(!renderer||!host.value||!camera)return
  const {width,height}=dims()
  camera.aspect=width/height
  camera.updateProjectionMatrix()
  renderer.setSize(width,height)
}
function focusBlock(id) {
  const target=blockPositions.get(id)
  if(!target||!controls||!camera)return
  const offset=camera.position.clone().sub(controls.target)
  controls.target.copy(target)
  camera.position.copy(target).add(offset)
  controls.update()
}
function resetView() {
  if(!camera||!controls)return
  controls.target.set(0,0,0)
  camera.up.set(0,1,0)
  camera.position.set(17,16,22)
  camera.lookAt(controls.target)
  controls.update()
}
function setTopView() {
  if(!camera||!controls)return
  const target=controls.target.clone()
  camera.up.set(0,0,-1)
  camera.position.set(target.x,38,target.z+.01)
  camera.up.set(0,0,-1)
  camera.lookAt(target)
  controls.update()
}
function onPointerDown(event) { if(event.button===0)pointerStart={x:event.clientX,y:event.clientY} }
function intersect(event) {
  if(!renderer||!rackGroup)return null
  const rect=renderer.domElement.getBoundingClientRect()
  pointer.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1)
  raycaster.setFromCamera(pointer,camera)
  const hit=raycaster.intersectObjects(rackGroup.children,true)[0]
  let node=hit?.object
  while(node&&node!==rackGroup&&!node.userData?.blockId) node=node.parent
  return node?.userData?.blockId||null
}
function onPointerMove(event) {
  if(pointerStart&&Math.hypot(event.clientX-pointerStart.x,event.clientY-pointerStart.y)>5)return
  const id=intersect(event)
  if(id!==hoveredId.value){hoveredId.value=id;updateHighlights()}
  if(renderer?.domElement)renderer.domElement.style.cursor=id?'pointer':'grab'
}
function onPointerLeave() { hoveredId.value=null;pointerStart=null;updateHighlights() }
function onPointerUp(event) {
  if(!pointerStart)return
  const moved=Math.hypot(event.clientX-pointerStart.x,event.clientY-pointerStart.y)
  pointerStart=null
  if(moved>5)return
  const id=intersect(event)
  if(id)emit('select',id)
}
function buildScene() {
  if(!host.value||renderer)return
  try {
    const {width,height}=dims()
    scene=new THREE.Scene()
    scene.background=new THREE.Color('#151b22')
    scene.fog=new THREE.Fog('#151b22',48,105)
    camera=new THREE.PerspectiveCamera(42,width/height,.1,220)
    camera.position.set(17,16,22)
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6))
    renderer.setSize(width,height)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=THREE.PCFSoftShadowMap
    renderer.outputColorSpace=THREE.SRGBColorSpace
    renderer.toneMapping=THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure=1.18
    host.value.replaceChildren(renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xdbe5ef,0x252c35,2.1))
    const key=new THREE.DirectionalLight(0xffffff,3.2)
    key.position.set(8,18,10)
    key.castShadow=true
    key.shadow.mapSize.set(1024,1024)
    key.shadow.camera.left=-35;key.shadow.camera.right=35;key.shadow.camera.top=35;key.shadow.camera.bottom=-35
    scene.add(key)
    const fill=new THREE.DirectionalLight(0x9bb8d0,1.15)
    fill.position.set(-12,10,-10)
    scene.add(fill)
    rackGroup=new THREE.Group()
    scene.add(rackGroup)
    raycaster=new THREE.Raycaster()
    pointer=new THREE.Vector2()
    controls=new OrbitControls(camera,renderer.domElement)
    controls.enableDamping=true
    controls.dampingFactor=.075
    controls.minDistance=7
    controls.maxDistance=70
    controls.maxPolarAngle=Math.PI*.49
    controls.target.set(0,0,0)
    controls.autoRotate=false
    controls.autoRotateSpeed=.55
    controls.update()
    drawRacks()
    const animate=()=>{
      if(!renderer||!scene||!camera)return
      frame=requestAnimationFrame(animate)
      controls.autoRotate=autoRotate.value
      controls.update()
      renderer.render(scene,camera)
    }
    animate()
    observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null
    observer?.observe(host.value)
    window.addEventListener('resize',resize)
    renderer.domElement.addEventListener('pointerdown',onPointerDown)
    renderer.domElement.addEventListener('pointermove',onPointerMove)
    renderer.domElement.addEventListener('pointerup',onPointerUp)
    renderer.domElement.addEventListener('pointerleave',onPointerLeave)
  } catch(error) {
    console.error('Warehouse 3D initialization failed:',error)
    renderError.value='3D view is unavailable in this browser. Use the block register below.'
    renderer?.dispose()
    renderer=null
    host.value?.replaceChildren()
  }
}
watch(()=>props.blocks,()=>{if(rackGroup)drawRacks()},{deep:true})
watch(()=>props.selectedId,(id)=>{updateHighlights();if(id)focusBlock(id)})
watch([search,heatmap,labelsVisible,hoveredId],updateHighlights)
watch(autoRotate,value=>{if(controls)controls.autoRotate=value})
onMounted(async()=>{await nextTick();requestAnimationFrame(buildScene)})
onBeforeUnmount(()=>{
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.removeEventListener('resize',resize)
  if(renderer?.domElement){
    renderer.domElement.removeEventListener('pointerdown',onPointerDown)
    renderer.domElement.removeEventListener('pointermove',onPointerMove)
    renderer.domElement.removeEventListener('pointerup',onPointerUp)
    renderer.domElement.removeEventListener('pointerleave',onPointerLeave)
  }
  controls?.dispose()
  renderer?.dispose()
  scene?.traverse(object=>{
    object.geometry?.dispose()
    if(object.material)(Array.isArray(object.material)?object.material:[object.material]).forEach(material=>{material.map?.dispose();material.dispose()})
  })
  renderer=null
})
</script>

<template>
  <section class="warehouse-command">
    <header class="warehouse-command-head">
      <div class="warehouse-command-title">
        <span class="command-kicker"><i></i> LIVE SPATIAL CONTROL / J4</span>
        <h3>WAREHOUSE <b>COMMAND</b></h3>
        <p>Interactive storage environment · Select a rack to inspect material allocation.</p>
      </div>
      <div class="command-live"><span></span> SPATIAL VIEW ACTIVE <small>SCHEMATIC / NOT TO SCALE</small></div>
    </header>

    <div class="warehouse-command-toolbar">
      <label class="command-search"><span>⌕</span><input v-model="search" type="search" placeholder="Search block, material no. or item name…" aria-label="Search warehouse blocks"></label>
      <div class="command-tools">
        <button type="button" :class="{active:heatmap}" @click="heatmap=!heatmap"><i class="tool-dot heat"></i> STOCK HEATMAP</button>
        <button type="button" :class="{active:labelsVisible}" @click="labelsVisible=!labelsVisible">LABELS</button>
        <button type="button" :class="{active:autoRotate}" @click="autoRotate=!autoRotate">AUTO ROTATE</button>
        <span class="tool-divider"></span>
        <button type="button" @click="setTopView">TOP VIEW</button>
        <button type="button" @click="resetView">RESET</button>
      </div>
    </div>

    <div class="warehouse-command-stage">
      <div v-if="!renderError" ref="host" class="warehouse-command-canvas" aria-label="Interactive three dimensional warehouse. Drag to orbit, scroll to zoom, right-drag to pan, click a rack to inspect."></div>
      <div v-else class="warehouse-command-fallback">{{renderError}}</div>
      <div class="command-stage-top">
        <span class="stage-coordinate">J4 / STORAGE GRID / {{props.blocks.length.toString().padStart(2,'0')}} BLOCKS</span>
        <span class="stage-axis"><b>X</b> LONGITUDINAL <i></i><b>Z</b> TRANSVERSE</span>
      </div>
      <div class="command-stage-bottom">
        <div class="stage-legend"><span><i class="legend-green"></i>LOW ALLOCATION</span><span><i class="legend-amber"></i>MID ALLOCATION</span><span><i class="legend-red"></i>HIGH ALLOCATION</span><span><i class="legend-grey"></i>EMPTY</span></div>
        <span class="stage-instruction">DRAG TO ORBIT&nbsp; · &nbsp;SCROLL TO ZOOM&nbsp; · &nbsp;CLICK TO INSPECT</span>
      </div>
      <aside v-if="selectedBlock" class="command-selection">
        <div class="selection-top"><span>SELECTED STORAGE BLOCK</span><button type="button" aria-label="Clear selection" @click="emit('select',null)">×</button></div>
        <strong>{{selectedBlock.code}}</strong>
        <span class="selection-name">{{selectedBlock.name||'STORAGE BLOCK'}}</span>
        <div class="selection-metrics"><div><small>ITEM TYPES</small><b>{{selectedBlock.itemCount||0}}</b></div><div><small>ALLOCATED UNITS</small><b>{{number(selectedBlock.total)}}</b></div></div>
        <button type="button" class="selection-open" @click="emit('select',selectedBlock.id)">OPEN BLOCK DETAILS <span>↗</span></button>
      </aside>
      <div class="command-axis-mark"><span>J4</span><i></i><small>WAREHOUSE GRID</small></div>
    </div>

    <footer class="warehouse-command-footer">
      <div><small>REGISTERED BLOCKS</small><strong>{{props.blocks.length}}</strong></div>
      <div><small>BLOCKS WITH STOCK</small><strong>{{occupiedCount}}</strong></div>
      <div><small>ALLOCATED QUANTITY</small><strong>{{number(totalUnits)}}</strong></div>
      <div class="footer-match"><small>SEARCH MATCH</small><strong>{{filteredBlocks.length}} <em>/ {{props.blocks.length}}</em></strong></div>
      <span class="footer-note">HEATMAP SHOWS RELATIVE ALLOCATION · CAPACITY NOT CONFIGURED</span>
    </footer>
  </section>
</template>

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
const mode = ref('stock')
const renderError = ref('')
let renderer, scene, camera, controls, observer, frame, raycaster, pointer, rackGroup
let pointerStart = null
const defaultCamera = new THREE.Vector3(10, 11, 14)

const filteredBlocks = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return props.blocks
  return props.blocks.filter(block => {
    const values = [block.code, block.name, block.notes,
      ...(block.lines || []).flatMap(line => [
        line.item?.material_no, line.item?.nama_id, line.item?.brand, line.item?.category
      ])]
    return values.some(value => String(value || '').toLowerCase().includes(query))
  })
})
const maxStock = computed(() => Math.max(1, ...props.blocks.map(block => Number(block.total) || 0)))
const matchedCount = computed(() => filteredBlocks.value.length)

function dimensions() {
  return { width: Math.max(1, host.value?.clientWidth || 1), height: Math.max(220, host.value?.clientHeight || 260) }
}
function materialColor(block) {
  if (block.id === props.selectedId) return '#e3343e'
  if (mode.value === 'stock') {
    if (!block.itemCount) return '#cbd1d8'
    const ratio = (Number(block.total) || 0) / maxStock.value
    return ratio >= .7 ? '#b83a43' : ratio >= .3 ? '#b28a4a' : '#4e8069'
  }
  return block.itemCount ? '#4b5968' : '#cbd1d8'
}
function disposeGroup(group) {
  group.traverse(object => {
    object.geometry?.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
  group.clear()
}
function drawRacks() {
  if (!rackGroup) return
  disposeGroup(rackGroup)
  const list = filteredBlocks.value
  const cols = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(list.length || 1))))
  const rows = Math.max(1, Math.ceil(list.length / cols))
  list.forEach((block, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const rack = new THREE.Group()
    rack.position.set((col - (cols - 1) / 2) * 3.25, 0, (row - (rows - 1) / 2) * 3.2)
    rack.userData.blockId = block.id
    const frameMat = new THREE.MeshStandardMaterial({ color: '#66717d', metalness: .2, roughness: .65 })
    const stockMat = new THREE.MeshStandardMaterial({ color: materialColor(block), roughness: .58, metalness: .04 })
    for (const side of [-.72, .72]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.09, 1.9, .09), frameMat)
      post.position.set(side, .95, 0)
      post.castShadow = true
      rack.add(post)
    }
    for (const level of [.35, .95, 1.55]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.55, .08, .82), frameMat)
      shelf.position.y = level
      shelf.castShadow = true
      rack.add(shelf)
      if (block.itemCount) {
        const carton = new THREE.Mesh(new THREE.BoxGeometry(.94, .34, .58), stockMat)
        carton.position.set(0, level + .22, 0)
        carton.castShadow = true
        carton.userData.blockId = block.id
        rack.add(carton)
      }
    }
    rackGroup.add(rack)
  })
  const floorSizeX = Math.max(14, cols * 3.25 + 5)
  const floorSizeZ = Math.max(12, rows * 3.2 + 5)
  floor.geometry.dispose()
  floor.geometry = new THREE.PlaneGeometry(floorSizeX, floorSizeZ)
  grid.geometry.dispose()
  grid.geometry = new THREE.PlaneGeometry(floorSizeX, floorSizeZ)
}
let floor, grid
function buildScene() {
  if (!host.value || renderer) return
  try {
    const { width, height } = dimensions()
    scene = new THREE.Scene()
    scene.background = new THREE.Color('#f7f8fa')
    camera = new THREE.PerspectiveCamera(38, width / height, .1, 250)
    camera.position.copy(defaultCamera)
    camera.lookAt(0, .5, 0)
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.value.replaceChildren(renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dee6, 2))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2)
    keyLight.position.set(7, 12, 8)
    keyLight.castShadow = true
    scene.add(keyLight)
    floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 22), new THREE.MeshStandardMaterial({ color: '#edf0f3', roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -.07
    floor.receiveShadow = true
    scene.add(floor)
    grid = new THREE.GridHelper(26, 26, '#cbd2da', '#e2e6eb')
    grid.position.y = -.05
    scene.add(grid)
    rackGroup = new THREE.Group()
    scene.add(rackGroup)
    raycaster = new THREE.Raycaster()
    pointer = new THREE.Vector2()
    controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = .07
    controls.minDistance = 5
    controls.maxDistance = 42
    controls.maxPolarAngle = Math.PI * .49
    controls.target.set(0, .5, 0)
    controls.update()
    drawRacks()
    const animate = () => {
      if (!renderer || !scene || !camera) return
      frame = requestAnimationFrame(animate)
      controls?.update()
      renderer.render(scene, camera)
    }
    animate()
    observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    observer?.observe(host.value)
    window.addEventListener('resize', resize)
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', pickRack)
  } catch (error) {
    console.error('Three.js warehouse initialization failed:', error)
    renderError.value = '3D preview could not start in this browser. The block register below is still available.'
    renderer?.dispose()
    renderer = null
    host.value?.replaceChildren()
  }
}
function onPointerDown(event) {
  pointerStart = { x: event.clientX, y: event.clientY }
}
function pickRack(event) {
  if (!renderer || !rackGroup || !pointerStart) return
  const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y)
  pointerStart = null
  if (moved > 6) return
  const rect = renderer.domElement.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(rackGroup.children, true)[0]
  let node = hit?.object
  while (node && node !== rackGroup && !node.userData?.blockId) node = node.parent
  if (node?.userData?.blockId) emit('select', node.userData.blockId)
}
function setView(view) {
  if (!camera || !controls) return
  const target = controls.target.clone()
  if (view === 'top') camera.position.set(target.x, 25, target.z + .01)
  else camera.position.copy(defaultCamera).add(target)
  camera.lookAt(target)
  controls.update()
}
function resetView() {
  if (!camera || !controls) return
  controls.target.set(0, .5, 0)
  camera.position.copy(defaultCamera)
  camera.lookAt(controls.target)
  controls.update()
}
function resize() {
  if (!renderer || !host.value || !camera) return
  const { width, height } = dimensions()
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height)
}
watch(() => [props.blocks, props.selectedId, filteredBlocks.value, mode.value], drawRacks, { deep: true })
onMounted(async () => {
  await nextTick()
  requestAnimationFrame(buildScene)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.removeEventListener('resize', resize)
  renderer?.domElement?.removeEventListener('pointerdown', onPointerDown)
  renderer?.domElement?.removeEventListener('pointerup', pickRack)
  controls?.dispose()
  renderer?.dispose()
  if (scene) scene.traverse(object => {
    object.geometry?.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
  renderer = null
})
</script>

<template>
  <section class="three-warehouse-panel">
    <div class="three-warehouse-heading">
      <div><span class="eyebrow">SPATIAL OVERVIEW</span><h3>3D Storage Layout</h3><p>Drag to rotate · scroll or pinch to zoom · right-drag to pan · select a rack for details.</p></div>
      <span class="three-warehouse-badge">INTERACTIVE MODEL</span>
    </div>
    <div class="three-warehouse-toolbar">
      <input v-model="search" class="field" type="search" placeholder="Find block, material no. or item name…" aria-label="Search 3D storage blocks">
      <div class="three-warehouse-actions">
        <button type="button" :class="{active:mode==='stock'}" @click="mode='stock'">STOCK HEATMAP</button>
        <button type="button" :class="{active:mode==='plain'}" @click="mode='plain'">STANDARD</button>
        <button type="button" @click="setView('iso')">ISOMETRIC</button>
        <button type="button" @click="setView('top')">TOP VIEW</button>
        <button type="button" @click="resetView">RESET VIEW</button>
      </div>
    </div>
    <div v-if="!renderError" ref="host" class="three-warehouse-canvas" aria-label="Interactive 3D warehouse storage layout"></div>
    <div v-else class="three-warehouse-fallback">{{ renderError }}</div>
    <div class="three-warehouse-legend">
      <span><i class="legend-empty"></i>Empty block</span>
      <template v-if="mode==='stock'"><span><i class="legend-low"></i>Lower allocation</span><span><i class="legend-mid"></i>Mid allocation</span><span><i class="legend-high"></i>Higher allocation</span></template>
      <span class="legend-count">{{ matchedCount }} / {{ blocks.length }} blocks shown</span>
    </div>
    <div v-if="!blocks.length" class="three-warehouse-empty">Create storage blocks to populate the 3D warehouse view.</div>
    <div v-else-if="!matchedCount" class="three-warehouse-empty">No storage blocks match this search.</div>
  </section>
</template>

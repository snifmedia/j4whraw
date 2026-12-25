<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'

const props = defineProps({ blocks: { type: Array, default: () => [] }, selectedId: { type: String, default: null } })
const emit = defineEmits(['select'])
const host = ref(null)
const renderError = ref('')
let renderer, scene, camera, observer, frame, raycaster, pointer
let rackGroup
const meshes = new Map()

function buildScene() {
  if (!host.value) return
  const width = Math.max(320, host.value.clientWidth), height = Math.max(240, host.value.clientHeight)
  try {
  scene = new THREE.Scene()
  scene.background = new THREE.Color('#f7f8fa')
  camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100)
  camera.position.set(9, 10, 13)
  camera.lookAt(0, 0, 0)
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6))
  renderer.setSize(width, height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.value.appendChild(renderer.domElement)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dee6, 2.1))
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(7, 12, 8)
  key.castShadow = true
  scene.add(key)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 18), new THREE.MeshStandardMaterial({ color: '#edf0f3', roughness: 1 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.06
  floor.receiveShadow = true
  scene.add(floor)
  const grid = new THREE.GridHelper(22, 22, '#d5dbe2', '#e2e6eb')
  grid.position.y = -0.045
  scene.add(grid)
  rackGroup = new THREE.Group()
  scene.add(rackGroup)
  raycaster = new THREE.Raycaster()
  pointer = new THREE.Vector2()
  drawRacks()
  const animate = () => { frame = requestAnimationFrame(animate); renderer.render(scene, camera) }
  animate()
  observer = new ResizeObserver(resize)
  observer.observe(host.value)
  renderer.domElement.addEventListener('pointerdown', pickRack)
  } catch (error) {
    renderError.value = '3D preview is unavailable on this device. Use the block register below.'
    console.warn('Three.js warehouse preview unavailable:', error)
  }
}
function drawRacks() {
  if (!rackGroup) return
  rackGroup.traverse(object => {
    if (object.geometry) object.geometry.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
  rackGroup.clear()
  meshes.clear()
  const list = props.blocks || []
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(list.length || 1))))
  const rows = Math.max(1, Math.ceil(list.length / cols))
  const spacingX = 3.1, spacingZ = 2.8
  list.forEach((block, index) => {
    const col = index % cols, row = Math.floor(index / cols)
    const x = (col - (cols - 1) / 2) * spacingX
    const z = (row - (rows - 1) / 2) * spacingZ
    const selected = block.id === props.selectedId
    const material = new THREE.MeshStandardMaterial({ color: selected ? '#e63946' : '#303943', roughness: 0.62, metalness: 0.12 })
    const rack = new THREE.Group()
    rack.position.set(x, 0, z)
    const frameMat = new THREE.MeshStandardMaterial({ color: '#66717d', metalness: 0.35, roughness: 0.55 })
    for (const side of [-0.72, 0.72]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.9, 0.09), frameMat)
      post.position.set(side, 0.95, 0)
      post.castShadow = true
      rack.add(post)
    }
    for (const level of [0.35, 0.95, 1.55]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.82), frameMat)
      shelf.position.y = level
      shelf.castShadow = true
      shelf.receiveShadow = true
      rack.add(shelf)
      const cartons = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.34, 0.58), material)
      cartons.position.set(0, level + 0.22, 0)
      cartons.castShadow = true
      rack.add(cartons)
    }
    rack.userData.blockId = block.id
    rackGroup.add(rack)
    meshes.set(block.id, rack)
  })
}
function pickRack(event) {
  const rect = renderer.domElement.getBoundingClientRect()
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(rackGroup.children, true)
  const group = hits[0]?.object.parent
  const id = group?.userData?.blockId
  if (id) emit('select', id)
}
function resize() {
  if (!renderer || !host.value) return
  const width = Math.max(320, host.value.clientWidth), height = Math.max(240, host.value.clientHeight)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height)
}
watch(() => [props.blocks, props.selectedId], drawRacks, { deep: true })
onMounted(buildScene)
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  renderer?.domElement?.removeEventListener('pointerdown', pickRack)
  renderer?.dispose()
  renderer?.domElement?.remove()
  scene?.traverse(object => {
    if (object.geometry) object.geometry.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
})
</script>

<template>
  <section class="three-warehouse-panel">
    <div class="three-warehouse-heading"><div><span class="eyebrow">SPATIAL OVERVIEW</span><h3>3D Storage Layout</h3><p>Select a rack to open its block details.</p></div><span class="three-warehouse-badge">INTERACTIVE MODEL</span></div>
    <div v-if="!renderError" ref="host" class="three-warehouse-canvas" aria-label="Interactive 3D warehouse storage layout"></div>
    <div v-else class="three-warehouse-fallback">{{ renderError }}</div>
    <div v-if="!blocks.length" class="three-warehouse-empty">Create storage blocks to populate the 3D warehouse view.</div>
  </section>
</template>

<script setup>
import { nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as THREE from 'three'

const props = defineProps({ blocks: { type: Array, default: () => [] }, selectedId: { type: String, default: null } })
const emit = defineEmits(['select'])
const host = ref(null)
const renderError = ref('')
let renderer, scene, camera, observer, frame, raycaster, pointer, rackGroup

function dimensions() {
  return { width: Math.max(320, host.value?.clientWidth || 0), height: Math.max(240, host.value?.clientHeight || 0) }
}
function buildScene() {
  if (!host.value || renderer) return
  try {
    const { width, height } = dimensions()
    scene = new THREE.Scene()
    scene.background = new THREE.Color('#f7f8fa')
    camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 150)
    camera.position.set(10, 11, 14)
    camera.lookAt(0, 0.5, 0)
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.value.replaceChildren(renderer.domElement)

    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dee6, 2.1))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2)
    keyLight.position.set(7, 12, 8)
    keyLight.castShadow = true
    scene.add(keyLight)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 22), new THREE.MeshStandardMaterial({ color: '#edf0f3', roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.07
    floor.receiveShadow = true
    scene.add(floor)
    const grid = new THREE.GridHelper(26, 26, '#cbd2da', '#e2e6eb')
    grid.position.y = -0.05
    scene.add(grid)
    rackGroup = new THREE.Group()
    scene.add(rackGroup)
    raycaster = new THREE.Raycaster()
    pointer = new THREE.Vector2()
    drawRacks()

    const animate = () => {
      if (!renderer || !scene || !camera) return
      frame = requestAnimationFrame(animate)
      renderer.render(scene, camera)
    }
    animate()
    observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    observer?.observe(host.value)
    window.addEventListener('resize', resize)
    renderer.domElement.addEventListener('pointerdown', pickRack)
  } catch (error) {
    console.error('Three.js warehouse preview initialization failed:', error)
    renderError.value = '3D preview could not start on this browser. The block register below is still available.'
    renderer?.dispose()
    renderer = null
    host.value?.replaceChildren()
  }
}
function drawRacks() {
  if (!rackGroup) return
  rackGroup.traverse(object => {
    object.geometry?.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
  rackGroup.clear()
  const list = props.blocks || []
  const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(list.length || 1))))
  const rows = Math.max(1, Math.ceil(list.length / cols))
  list.forEach((block, index) => {
    const col = index % cols, row = Math.floor(index / cols)
    const rack = new THREE.Group()
    rack.position.set((col - (cols - 1) / 2) * 3.2, 0, (row - (rows - 1) / 2) * 3)
    rack.userData.blockId = block.id
    const frameMaterial = new THREE.MeshStandardMaterial({ color: '#66717d', metalness: 0.25, roughness: 0.6 })
    const stockMaterial = new THREE.MeshStandardMaterial({ color: block.id === props.selectedId ? '#e3343e' : '#303943', roughness: 0.62, metalness: 0.08 })
    for (const side of [-0.72, 0.72]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.9, 0.09), frameMaterial)
      post.position.set(side, 0.95, 0)
      post.castShadow = true
      rack.add(post)
    }
    for (const level of [0.35, 0.95, 1.55]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.82), frameMaterial)
      shelf.position.y = level
      shelf.castShadow = true
      shelf.receiveShadow = true
      rack.add(shelf)
      const cartons = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.34, 0.58), stockMaterial)
      cartons.position.set(0, level + 0.22, 0)
      cartons.castShadow = true
      rack.add(cartons)
    }
    rackGroup.add(rack)
  })
}
function pickRack(event) {
  if (!renderer || !rackGroup) return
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
function resize() {
  if (!renderer || !host.value || !camera) return
  const { width, height } = dimensions()
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height)
}
watch(() => [props.blocks, props.selectedId], drawRacks, { deep: true })
onMounted(async () => {
  await nextTick()
  requestAnimationFrame(buildScene)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.removeEventListener('resize', resize)
  renderer?.domElement?.removeEventListener('pointerdown', pickRack)
  renderer?.dispose()
  scene?.traverse(object => {
    object.geometry?.dispose()
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose())
  })
  renderer = null
})
</script>

<template>
  <section class="three-warehouse-panel">
    <div class="three-warehouse-heading">
      <div><span class="eyebrow">SPATIAL OVERVIEW</span><h3>3D Storage Layout</h3><p>Select a rack to open its block details.</p></div>
      <span class="three-warehouse-badge">INTERACTIVE MODEL</span>
    </div>
    <div v-if="!renderError" ref="host" class="three-warehouse-canvas" aria-label="Interactive 3D warehouse storage layout"></div>
    <div v-else class="three-warehouse-fallback">{{ renderError }}</div>
    <div v-if="!blocks.length" class="three-warehouse-empty">Create storage blocks to populate the 3D warehouse view.</div>
  </section>
</template>

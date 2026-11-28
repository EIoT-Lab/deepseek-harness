/** Three.js viewport for the chem_vis model exported in Blender coordinates. */
import {
  ACESFilmicToneMapping, Box3, Box3Helper, Color, DirectionalLight, HemisphereLight, LoadingManager,
  Mesh, PerspectiveCamera, PMREMGenerator, Raycaster,
  Scene, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from 'three'
import type { Material, Object3D } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

interface Unit {
  readonly id: string
  readonly name: string
  readonly center: readonly [number, number]
}

interface Equipment {
  readonly id: string
  readonly name: string
  readonly unit_id: string
}

interface Manifest {
  readonly units: readonly Unit[]
  readonly equipment: readonly Equipment[]
}

type SceneFailure = 'unconfigured' | 'unavailable' | 'graphics'

interface SceneCallbacks {
  readonly loaded: (manifest: Manifest) => void
  readonly select: (equipment: Equipment | undefined) => void
  readonly fail: (code: SceneFailure) => void
}

interface FactoryScene {
  readonly overview: () => void
  readonly top: () => void
  readonly focusUnit: (unit: Unit) => void
  readonly focusEquipment: (equipment: Equipment) => void
  readonly clearSelection: () => void
  readonly dispose: () => void
}

const modelBase = '/api/thingsboard/eiot/plant'

function disposeModel(root: Object3D): void {
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    object.geometry.dispose()
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value)
    material.dispose()
  }
  const bitmaps = new Set<ImageBitmap>()
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) bitmaps.add(texture.image)
    texture.dispose()
  }
  for (const bitmap of bitmaps) bitmap.close()
}

/**
 * Load the authenticated model and own its canvas, controls and GPU resources.
 * @param host - Sized container for the canvas.
 * @param label - Accessible name for the canvas.
 * @param callbacks - Manifest, pick and failure listeners.
 * @returns Camera controls and an idempotent disposer.
 */
export function createFactoryScene(host: HTMLElement, label: string, callbacks: SceneCallbacks): FactoryScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', label)
  canvas.setAttribute('role', 'img')
  host.appendChild(canvas)

  const scene = new Scene()
  scene.background = new Color('#273c54')
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const reflections = pmrem.fromScene(room, .04)
  room.dispose()
  pmrem.dispose()
  scene.environment = reflections.texture
  scene.environmentIntensity = .7
  scene.add(new HemisphereLight(0xc9e1ff, 0x566477, 1.3))
  const sun = new DirectionalLight(0xffead0, 2.6)
  sun.position.set(-126, 95, 34)
  scene.add(sun)
  const camera = new PerspectiveCamera(40, 1, .3, 1500)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 4
  controls.maxDistance = 700
  controls.maxPolarAngle = Math.PI * .49
  const ray = new Raycaster()
  const pointer = new Vector2()
  const selection = new Box3Helper(new Box3(), 0x42e3ff)
  selection.visible = false
  scene.add(selection)
  const objects = new Map<string, Object3D>()
  const metadata = new Map<string, Equipment>()
  const request = new AbortController()
  let model: Object3D | undefined
  let press: Vector2 | undefined

  function render(): void { renderer.render(scene, camera) }
  function view(position: Vector3, target: Vector3): void {
    camera.position.copy(position)
    controls.target.copy(target)
    controls.update()
    render()
  }
  function overview(): void {
    const scale = Math.max(1, 1.35 / camera.aspect)
    view(new Vector3(-100, 104, 184).multiplyScalar(scale), new Vector3(0, 7, 0))
  }
  function resize(): void {
    const width = host.clientWidth
    const height = host.clientHeight
    if (width === 0 || height === 0) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (model === undefined) overview()
    else render()
  }
  function choose(id?: string): void {
    const item = id === undefined ? undefined : metadata.get(id)
    const object = item === undefined ? undefined : objects.get(item.id)
    selection.visible = object !== undefined
    if (object !== undefined) selection.box.setFromObject(object)
    callbacks.select(item)
    render()
  }
  function focusEquipment(item: Equipment): void {
    const object = objects.get(item.id)
    if (object === undefined) return
    choose(item.id)
    const center = selection.box.getCenter(new Vector3())
    const distance = Math.max(selection.box.getSize(new Vector3()).length() * 1.7, 14)
    view(center.clone().add(new Vector3(.85, .65, 1).normalize().multiplyScalar(distance)), center)
  }
  function pointerDown(event: PointerEvent): void {
    press = new Vector2(event.clientX, event.clientY)
  }
  function pointerUp(event: PointerEvent): void {
    const start = press
    press = undefined
    if (start === undefined || event.button !== 0 || start.distanceTo(new Vector2(event.clientX, event.clientY)) > 5) return
    const rect = canvas.getBoundingClientRect()
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height)
    ray.setFromCamera(pointer, camera)
    let object = ray.intersectObjects([...objects.values()], true)[0]?.object
    while (object !== undefined) {
      const id = object.userData.equipment_id
      if (typeof id === 'string' && metadata.has(id)) { choose(id); return }
      object = object.parent ?? undefined
    }
    choose()
  }
  function graphicsLost(event: Event): void {
    event.preventDefault()
    callbacks.fail('graphics')
  }
  controls.addEventListener('change', render)
  canvas.addEventListener('pointerdown', pointerDown)
  canvas.addEventListener('pointerup', pointerUp)
  canvas.addEventListener('webglcontextlost', graphicsLost)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  void (async () => {
    try {
      const manifestResponse = await fetch(`${modelBase}/manifest`, { signal: request.signal })
      if (manifestResponse.status === 404) { callbacks.fail('unconfigured'); return }
      if (!manifestResponse.ok) { callbacks.fail('unavailable'); return }
      const manifest: Manifest = await manifestResponse.json()
      const response = await fetch(`${modelBase}/model.glb`, { signal: request.signal })
      if (!response.ok) { callbacks.fail('unavailable'); return }
      const buffer = await response.arrayBuffer()
      if (request.signal.aborted) return
      const manager = new LoadingManager().setURLModifier((url) => {
        if (url.startsWith('blob:') || url.startsWith('data:')) return url
        throw new Error('Factory GLB resources must be embedded')
      })
      const gltf = await new GLTFLoader(manager).parseAsync(buffer, '')
      if (request.signal.aborted) { disposeModel(gltf.scene); return }
      model = gltf.scene
      model.traverse((object) => {
        const id = object.userData.equipment_id
        if (typeof id === 'string') objects.set(id, object)
      })
      for (const item of manifest.equipment) metadata.set(item.id, item)
      scene.add(model)
      render()
      callbacks.loaded(manifest)
    } catch (error) {
      if (!request.signal.aborted) {
        console.warn('Unable to load factory scene', error)
        callbacks.fail('unavailable')
      }
    }
  })()
  return {
    overview() { choose(); overview() },
    top() { view(new Vector3(0, 340, 8), new Vector3()) },
    focusUnit(unit) {
      choose()
      const target = new Vector3(unit.center[0], 6, -unit.center[1])
      view(target.clone().add(new Vector3(44, 39, 54)), target)
    },
    focusEquipment,
    clearSelection: () => { choose() },
    dispose() {
      if (request.signal.aborted) return
      request.abort()
      observer.disconnect()
      controls.removeEventListener('change', render)
      controls.dispose()
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('webglcontextlost', graphicsLost)
      if (model !== undefined) disposeModel(model)
      selection.dispose()
      reflections.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

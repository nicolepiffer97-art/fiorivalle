import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { CELL, N, SIZE, nightAmount, timeOfDay } from './sim.js'
import { hash2 } from './rng.js'

const SAND = new THREE.Color('#dcb274')
const SAND_LIT = new THREE.Color('#f2ce78')
const GRASS = new THREE.Color('#6fae3f')
const GRASS_DEEP = new THREE.Color('#2c6f2c')
const ROCK = new THREE.Color('#867c8b')
const PATH = new THREE.Color('#b98b4a')
const SKY = new THREE.Color('#f4d7cc')

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v))
}
function smoothstep(t) {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}
function popScale(age) {
  const t = clamp(age / 0.55, 0, 1)
  if (t < 0.62) return (t / 0.62) * 1.22
  return 1.22 + (1 - 1.22) * ((t - 0.62) / 0.38)
}

const SUB = 2
const VN = (N - 1) * SUB + 1

function gridGeometry(extra = []) {
  const positions = new Float32Array(VN * VN * 3)
  const colors = new Float32Array(VN * VN * 3)
  const indices = []
  for (let z = 0; z < VN - 1; z++) {
    for (let x = 0; x < VN - 1; x++) {
      const a = z * VN + x
      const b = a + 1
      const c = a + VN
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  for (const [name, size] of extra) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(VN * VN * size), size))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function sampleGrid(arr, x, z) {
  const fx = clamp(x, 0, N - 1)
  const fz = clamp(z, 0, N - 1)
  const x0 = Math.floor(fx)
  const z0 = Math.floor(fz)
  const x1 = Math.min(N - 1, x0 + 1)
  const z1 = Math.min(N - 1, z0 + 1)
  const tx = fx - x0
  const tz = fz - z0
  const a = arr[z0 * N + x0]
  const b = arr[z0 * N + x1]
  const c = arr[z1 * N + x0]
  const d = arr[z1 * N + x1]
  return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz
}

export function createRenderer(canvas) {
  const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(mobile ? 1.35 : 1.75, window.devicePixelRatio || 1))
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = SKY.clone()
  scene.fog = new THREE.FogExp2('#f4d7cc', 0.0032)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 420)
  const target = new THREE.Vector3(SIZE / 2, 1.15, SIZE / 2)
  const view = { dist: 80, fit: 80, yaw: 0.62 }

  const hemi = new THREE.HemisphereLight('#fff0d4', '#2f6e78', 0.55)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#ffd0a0', 1.45)
  sun.position.set(SIZE / 2 - 18, 16, SIZE / 2 + 8)
  sun.target.position.set(SIZE / 2, 0, SIZE / 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(mobile ? 1024 : 1536, mobile ? 1024 : 1536)
  sun.shadow.camera.near = 4
  sun.shadow.camera.far = 90
  sun.shadow.camera.left = -22
  sun.shadow.camera.right = 22
  sun.shadow.camera.top = 22
  sun.shadow.camera.bottom = -22
  sun.shadow.bias = -0.00025
  scene.add(sun)
  scene.add(sun.target)
  scene.add(new THREE.AmbientLight('#f6e2c8', 0.06))

  const terrainGeo = gridGeometry()
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 })
  const terrain = new THREE.Mesh(terrainGeo, terrainMat)
  terrain.receiveShadow = true
  terrain.castShadow = false
  scene.add(terrain)

  const waterGeo = gridGeometry([['aDepth', 1], ['aFoam', 1], ['aFlow', 2]])
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#5c94a6') },
      uShallow: { value: new THREE.Color('#9fd0dc') }
    },
    vertexShader: `
      attribute float aDepth;
      attribute float aFoam;
      attribute vec2 aFlow;
      varying float vDepth;
      varying float vFoam;
      varying vec2 vFlow;
      varying vec3 vPos;
      void main() {
        vDepth = aDepth;
        vFoam = aFoam;
        vFlow = aFlow;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      varying float vDepth;
      varying float vFoam;
      varying vec2 vFlow;
      varying vec3 vPos;
      void main() {
        float edge = smoothstep(0.0, 0.05, vDepth);
        if (edge < 0.03) discard;
        float t = clamp(vDepth / 0.22, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, t * 0.75);
        vec2 dir = normalize(vFlow + vec2(0.25, 0.12));
        float along = dot(vPos.xz, dir);
        float ripple = sin(vPos.x * 1.35 + vPos.z * 0.9 - uTime * 1.15);
        col += vec3(1.0) * smoothstep(0.72, 1.0, ripple) * 0.1;
        float streak = smoothstep(0.9, 1.0, sin(along * 2.4 - uTime * 1.5));
        col += vec3(0.93, 0.98, 1.0) * streak * 0.16 * t;
        col = mix(col, vec3(0.97, 0.99, 0.98), smoothstep(0.35, 0.9, vFoam) * 0.55);
        float alpha = mix(0.34, 0.62, t) * edge;
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
  const water = new THREE.Mesh(waterGeo, waterMat)
  water.renderOrder = 2
  water.receiveShadow = true
  waterMat.polygonOffset = true
  waterMat.polygonOffsetFactor = -4
  waterMat.polygonOffsetUnits = -4
  scene.add(water)

  const skirt = buildSkirt()
  scene.add(skirt)

  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0)
  const rockMat = new THREE.MeshStandardMaterial({ color: '#8a8294', roughness: 0.88 })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 48)
  rocks.castShadow = true
  rocks.receiveShadow = true
  rocks.count = 0
  scene.add(rocks)

  const trunkGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.85, 6)
  const canopyGeo = new THREE.SphereGeometry(0.55, 12, 9)
  const bushGeo = new THREE.SphereGeometry(0.32, 10, 8)
  const reedGeo = new THREE.ConeGeometry(0.05, 0.55, 4)
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 1 })
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#7ec84a', roughness: 0.72, emissive: '#4a3d6e', emissiveIntensity: 0.12 })
  const bushMat = new THREE.MeshStandardMaterial({ color: '#4e9a3c', roughness: 0.8 })
  const reedMat = new THREE.MeshStandardMaterial({ color: '#2f6b34', roughness: 0.7 })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 80)
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, 400)
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 180)
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, 220)
  for (const mesh of [trunks, canopies, bushes, reeds]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.count = 0
    scene.add(mesh)
  }
  const canopyColors = new Float32Array(400 * 3)
  canopies.instanceColor = new THREE.InstancedBufferAttribute(canopyColors, 3)

  const houseProto = buildHouse()
  const houses = new Map()
  const people = new Map()
  const sheep = new Map()
  const bridgeMeshes = new Map()
  let millGroup = null

  const brush = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#fff4b0', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  )
  brush.rotation.x = Math.PI / 2
  scene.add(brush)
  const brushGlow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  )
  brushGlow.rotation.x = -Math.PI / 2
  scene.add(brushGlow)

  const beamGeo = new THREE.CylinderGeometry(0.04, 0.22, 3.1, 12, 1, true)
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffe7a8', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, 8)
  beams.count = 0
  beams.frustumCulled = false
  scene.add(beams)

  const fallMat = new THREE.MeshBasicMaterial({ color: '#e7f4f6', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })
  const fallGroup = new THREE.Group()
  scene.add(fallGroup)

  const dustMat = new THREE.MeshBasicMaterial({ color: '#e6d2b0', transparent: true, opacity: 0.45, depthWrite: false })
  const dustGroup = new THREE.Group()
  scene.add(dustGroup)

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const composer = new EffectComposer(renderer)
  composer.setPixelRatio(Math.min(mobile ? 1 : 1.5, window.devicePixelRatio || 1))
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(canvas.clientWidth || 390, canvas.clientHeight || 844), 0.18, 0.42, 0.9)
  composer.addPass(bloom)

  placeRocks()
  placeCamera()

  function fitDist() {
    const aspect = Math.max(0.35, camera.aspect || 0.5)
    const vHalf = THREE.MathUtils.degToRad(camera.fov) * 0.5
    const hHalf = Math.atan(Math.tan(vHalf) * aspect)
    const pitch = THREE.MathUtils.degToRad(50)
    const radius = SIZE * 0.58
    const distW = radius / Math.max(0.08, Math.tan(hHalf))
    const distH = (radius * Math.sin(pitch)) / Math.max(0.08, Math.tan(vHalf))
    return Math.max(distW, distH)
  }

  function placeCamera() {
    const pitch = THREE.MathUtils.degToRad(50)
    const hy = Math.cos(pitch) * view.dist
    camera.position.set(
      target.x + Math.cos(view.yaw) * hy,
      target.y + Math.sin(pitch) * view.dist,
      target.z + Math.sin(view.yaw) * hy
    )
    camera.lookAt(target)
  }

  function placeRocks() {
    // filled on first sync when world exists
  }

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const sameSize = renderer.domElement.width === Math.round(w * renderer.getPixelRatio()) && renderer.domElement.height === Math.round(h * renderer.getPixelRatio())
    if (!sameSize) renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const nextFit = fitDist()
    if (!view.fitted || view.dist >= view.fit * 0.96) view.dist = nextFit
    view.fit = nextFit
    view.fitted = true
    if (sameSize) return
    composer.setSize(w, h)
  }

  function paintTerrain(world) {
    const pos = terrainGeo.attributes.position
    const col = terrainGeo.attributes.color
    for (let z = 0; z < VN; z++) {
      for (let x = 0; x < VN; x++) {
        const i = z * VN + x
        const sx = x / SUB
        const sz = z / SUB
        const height = sampleGrid(world.h, sx, sz)
        pos.setXYZ(i, sx * CELL, height, sz * CELL)
        const slope = Math.abs(sampleGrid(world.h, sx + 1, sz) - sampleGrid(world.h, sx - 1, sz))
          + Math.abs(sampleGrid(world.h, sx, sz + 1) - sampleGrid(world.h, sx, sz - 1))
        color.copy(SAND)
        color.offsetHSL(0, 0, (hash2(Math.floor(sx), Math.floor(sz), 8) - 0.5) * 0.05 - slope * 0.08)
        const g = sampleGrid(world.green, sx, sz)
        if (g > 0.12) {
          const grass = g > 0.62 ? GRASS_DEEP : GRASS
          color.lerp(grass, 0.45 + smoothstep((g - 0.12) / 0.5) * 0.5)
        }
        if (slope > 0.34) color.lerp(ROCK, smoothstep((slope - 0.34) / 0.45))
        const wear = sampleGrid(world.wear, sx, sz)
        const wet = sampleGrid(world.w, sx, sz)
        if (wear > 0.18 && wet < 0.04) color.lerp(PATH, smoothstep(wear))
        col.setXYZ(i, color.r, color.g, color.b)
      }
    }
    pos.needsUpdate = true
    col.needsUpdate = true
    terrainGeo.computeVertexNormals()
    skirt.geometry.dispose()
    skirt.geometry = skirtGeometry(world)
  }

  function paintWater(world, time) {
    const pos = waterGeo.attributes.position
    const depth = waterGeo.attributes.aDepth
    const foam = waterGeo.attributes.aFoam
    const flow = waterGeo.attributes.aFlow
    for (let z = 0; z < VN; z++) {
      for (let x = 0; x < VN; x++) {
        const i = z * VN + x
        const sx = x / SUB
        const sz = z / SUB
        const d = sampleGrid(world.w, sx, sz)
        const ground = sampleGrid(world.h, sx, sz)
        pos.setXYZ(i, sx * CELL, ground + (d > 0.008 ? 0.06 + Math.min(0.28, d * 0.55) : 0), sz * CELL)
        depth.setX(i, d)
        const dryNear = sampleGrid(world.w, sx + 1, sz) < 0.02 || sampleGrid(world.w, sx - 1, sz) < 0.02
        foam.setX(i, d > 0.01 && (d < 0.07 || dryNear) ? 0.75 : 0)
        flow.setXY(i, sampleGrid(world.flowx, sx, sz), sampleGrid(world.flowz, sx, sz))
      }
    }
    pos.needsUpdate = true
    depth.needsUpdate = true
    foam.needsUpdate = true
    flow.needsUpdate = true
    waterMat.uniforms.uTime.value = time
  }

  function syncRocks(world) {
    let n = 0
    for (let z = 0; z < N && n < 48; z++) {
      for (let x = 0; x < N && n < 48; x++) {
        if (hash2(x, z, world.seed + 9) < 0.972) continue
        const d = Math.hypot(x - N / 2, z - N / 2) * CELL
        if (d < 4.2 || d > 14.5) continue
        const s = 0.28 + hash2(x, z, 2) * 0.55
        dummy.position.set(x * CELL, world.h[z * N + x] + s * 0.25, z * CELL)
        dummy.rotation.set(hash2(x, z, 4), hash2(x, z, 5) * 3, 0)
        dummy.scale.setScalar(s)
        dummy.updateMatrix()
        rocks.setMatrixAt(n++, dummy.matrix)
      }
    }
    rocks.count = n
    rocks.instanceMatrix.needsUpdate = true
  }

  function syncPlants(world, time) {
    let trees = 0
    let bushN = 0
    let reedN = 0
    for (const plant of world.plants) {
      const age = world.simTime - plant.born
      const scale = plant.born < 0 ? 1 : popScale(age)
      const y = world.h[plant.iz * N + plant.ix]
      const sway = Math.sin(time * 1.3 + plant.id) * 0.08
      if (plant.kind === 'reed' && reedN < 220) {
        dummy.position.set(plant.x, y + 0.28 * scale, plant.z)
        dummy.rotation.set(sway, plant.variant * 6, sway * 0.4)
        dummy.scale.set(scale, scale, scale)
        dummy.updateMatrix()
        reeds.setMatrixAt(reedN++, dummy.matrix)
      } else if (plant.kind === 'bush' && bushN < 180) {
        dummy.position.set(plant.x, y + 0.28 * scale, plant.z)
        dummy.rotation.set(0, plant.variant * 4, 0)
        dummy.scale.setScalar(scale * (0.85 + plant.variant * 0.4))
        dummy.updateMatrix()
        bushes.setMatrixAt(bushN++, dummy.matrix)
      } else if (plant.kind === 'tree' && trees < 80) {
        dummy.position.set(plant.x, y + 0.42 * scale, plant.z)
        dummy.rotation.set(0, plant.variant * 6, sway * 0.15)
        dummy.scale.set(scale, scale * 1.15, scale)
        dummy.updateMatrix()
        trunks.setMatrixAt(trees, dummy.matrix)
        const autumn = plant.variant
        const base = autumn > 0.84 ? '#d84b39' : autumn > 0.7 ? '#e7bb41' : autumn > 0.45 ? '#9ed85a' : '#63b844'
        const puffs = [
          [0, 1.35, 0, 0.92],
          [0.46, 1.08, 0.12, 0.62],
          [-0.42, 1.02, -0.08, 0.58],
          [0.08, 1.72, -0.22, 0.5],
          [-0.1, 0.92, 0.4, 0.48]
        ]
        puffs.forEach((puff, pi) => {
          const slot = trees * 5 + pi
          color.set(base)
          if (pi === 4) color.lerp(new THREE.Color('#5c4d86'), 0.45)
          else if (pi === 3) color.lerp(new THREE.Color('#f4e38a'), 0.18)
          else color.lerp(new THREE.Color('#6a568c'), 0.12)
          canopies.setColorAt(slot, color)
          dummy.position.set(plant.x + puff[0] * scale + sway, y + puff[1] * scale, plant.z + puff[2] * scale)
          dummy.rotation.set(0, plant.variant * 4 + pi, 0)
          dummy.scale.setScalar(scale * puff[3])
          dummy.updateMatrix()
          canopies.setMatrixAt(slot, dummy.matrix)
        })
        trees++
      }
    }
    trunks.count = trees
    canopies.count = trees * 5
    bushes.count = bushN
    reeds.count = reedN
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
    bushes.instanceMatrix.needsUpdate = true
    reeds.instanceMatrix.needsUpdate = true
  }

  function syncHouses(world, time) {
    const night = nightAmount(world)
    const alive = new Set()
    for (const house of world.houses) {
      if (!house.alive) continue
      alive.add(house.id)
      let group = houses.get(house.id)
      if (!group) {
        group = houseProto.clone(true)
        scene.add(group)
        houses.set(house.id, group)
      }
      const age = world.simTime - house.born
      const s = age < 0 ? 1 : popScale(Math.min(age, 1.1))
      const y = world.h[worldCell(house.x, house.z)]
      group.position.set(house.x, y, house.z)
      group.rotation.y = house.yaw
      group.scale.setScalar(Math.max(0.05, s))
      group.traverse((obj) => {
        if (obj.userData.window) obj.material.emissiveIntensity = 0.08 + night * 2.4
      })
      const smoke = group.getObjectByName('smoke')
      if (smoke) {
        smoke.children.forEach((puff, i) => {
          const k = (time * 0.35 + i * 0.33) % 1
          puff.position.y = 1.9 + k * 1.1
          puff.scale.setScalar(0.15 + k * 0.45)
          puff.material.opacity = (1 - k) * 0.35
        })
      }
    }
    for (const [id, group] of houses) {
      if (!alive.has(id)) {
        scene.remove(group)
        houses.delete(id)
      }
    }
  }

  function syncActors(world, time) {
    const seen = new Set()
    for (const person of world.villagers) {
      seen.add(person.id)
      let mesh = people.get(person.id)
      if (!mesh) {
        mesh = buildPerson(person.id)
        scene.add(mesh)
        people.set(person.id, mesh)
      }
      mesh.visible = !person.home
      const bob = person.moving ? Math.sin(time * 8 + person.id) * 0.06 : 0
      mesh.position.set(person.x, world.h[worldCell(person.x, person.z)] + bob, person.z)
      mesh.rotation.y = Math.atan2(person.tx - person.x, person.tz - person.z)
    }
    for (const [id, mesh] of people) {
      if (!seen.has(id)) {
        scene.remove(mesh)
        people.delete(id)
      }
    }
    const flock = new Set()
    for (const animal of world.sheep) {
      flock.add(animal.id)
      let mesh = sheep.get(animal.id)
      if (!mesh) {
        mesh = buildSheep()
        scene.add(mesh)
        sheep.set(animal.id, mesh)
      }
      mesh.position.set(animal.x, world.h[worldCell(animal.x, animal.z)], animal.z)
      mesh.rotation.y = time * 0.2 + animal.id
    }
    for (const [id, mesh] of sheep) {
      if (!flock.has(id)) {
        scene.remove(mesh)
        sheep.delete(id)
      }
    }
  }

  function syncBridges(world) {
    const ids = new Set()
    for (const bridge of world.bridges) {
      ids.add(bridge.id)
      if (bridgeMeshes.has(bridge.id)) continue
      const mesh = buildBridge(bridge.len)
      mesh.position.set(bridge.x, world.h[worldCell(bridge.x, bridge.z)] + 0.55, bridge.z)
      mesh.rotation.y = bridge.yaw
      scene.add(mesh)
      bridgeMeshes.set(bridge.id, mesh)
    }
    for (const [id, mesh] of bridgeMeshes) {
      if (!ids.has(id)) {
        scene.remove(mesh)
        bridgeMeshes.delete(id)
      }
    }
  }

  function syncMill(world, time) {
    if (!world.mill) {
      if (millGroup) {
        scene.remove(millGroup)
        millGroup = null
      }
      return
    }
    if (!millGroup) {
      millGroup = buildMill()
      scene.add(millGroup)
    }
    const y = world.h[worldCell(world.mill.x, world.mill.z)]
    millGroup.position.set(world.mill.x, y, world.mill.z)
    millGroup.rotation.y = world.mill.yaw
    const wheel = millGroup.getObjectByName('wheel')
    if (wheel) wheel.rotation.z = time * (1.2 + world.mill.speed * 4)
  }

  function syncBeams(world) {
    let n = 0
    for (const spring of world.springs) {
      if (n >= 8) break
      const y = world.h[spring.iz * N + spring.ix]
      dummy.position.set(spring.ix * CELL, y + 1.7, spring.iz * CELL)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      beams.setMatrixAt(n++, dummy.matrix)
    }
    beams.count = n
    beams.instanceMatrix.needsUpdate = true
  }

  function syncFalls(world) {
    while (fallGroup.children.length < world.falls.length) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.4), fallMat)
      fallGroup.add(mesh)
    }
    fallGroup.children.forEach((mesh, i) => {
      const fall = world.falls[i]
      if (!fall) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      mesh.position.set(fall.x, fall.y - 0.9, fall.z)
      mesh.scale.set(fall.edge ? 1.4 : 0.9, fall.edge ? 2.2 : 1.1, 1)
      mesh.lookAt(camera.position.x, mesh.position.y, camera.position.z)
    })
  }

  function syncDust(world) {
    while (dustGroup.children.length < world.dust.length) {
      dustGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), dustMat.clone()))
    }
    dustGroup.children.forEach((mesh, i) => {
      const puff = world.dust[i]
      if (!puff) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      const k = 1 - puff.life / 0.8
      mesh.position.set(puff.x, world.h[worldCell(puff.x, puff.z)] + 0.4 + k, puff.z)
      mesh.scale.setScalar(0.4 + k * 1.6)
      mesh.material.opacity = (1 - k) * 0.4
    })
  }

  function applyAtmosphere(world) {
    const tod = timeOfDay(world)
    const elev = Math.sin(clamp((tod - 0.1) / 0.76, 0, 1) * Math.PI)
    const golden = smoothstep(1 - Math.abs(tod - 0.72) / 0.1)
    const night = nightAmount(world)
    const daySun = 0.35 + elev * 1.25
    sun.intensity = daySun * (1 - night) + 0.95 * night
    sun.color.copy(new THREE.Color('#ffe6c2')).lerp(new THREE.Color('#d7e4ff'), night)
    if (golden > 0.2 && night < 0.3) sun.color.lerp(new THREE.Color('#ffc48a'), golden * (1 - night))
    const dayHeight = 8 + elev * 14
    sun.position.set(SIZE / 2 - 22, dayHeight * (1 - night) + 18 * night, SIZE / 2 + 10)
    hemi.intensity = 0.48 * (1 - night) + 0.95 * night
    hemi.color.copy(new THREE.Color('#fff1d6')).lerp(new THREE.Color('#d5e6ff'), night)
    hemi.groundColor.copy(new THREE.Color('#2a7480')).lerp(new THREE.Color('#8eb4c4'), night)
    const fogColor = SKY.clone().lerp(new THREE.Color('#d5e2f2'), night)
    scene.background.copy(fogColor)
    scene.fog.color.copy(fogColor)
    scene.fog.density = 0.0032 + night * 0.0006
    renderer.toneMappingExposure = 1.02 * (1 - night) + 0.9 * night
  }

  function render(world, time) {
    paintTerrain(world)
    paintWater(world, time)
    syncRocks(world)
    syncPlants(world, time)
    syncHouses(world, time)
    syncActors(world, time)
    syncBridges(world)
    syncMill(world, time)
    syncBeams(world)
    syncFalls(world)
    syncDust(world)
    applyAtmosphere(world)
    placeCamera()
    composer.render()
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObject(terrain, false)[0]
    if (!hit) return null
    return { x: hit.point.x, z: hit.point.z, y: hit.point.y }
  }

  function setBrush(point, radius, visible) {
    brush.visible = visible && !!point
    brushGlow.visible = brush.visible
    if (!point) return
    brush.position.set(point.x, point.y + 0.08, point.z)
    brush.scale.setScalar(radius)
    brushGlow.position.set(point.x, point.y + 0.05, point.z)
    brushGlow.scale.setScalar(radius * 0.85)
  }

  function panBy(dx, dy) {
    camera.updateMatrixWorld()
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    right.y = 0
    right.normalize()
    const forward = new THREE.Vector3().subVectors(target, camera.position)
    forward.y = 0
    forward.normalize()
    const scale = view.dist * 0.0016
    target.addScaledVector(right, -dx * scale)
    target.addScaledVector(forward, dy * scale)
    const fit = view.fit || 80
    const slack = Math.max(0, (fit - view.dist) * 0.42)
    const mid = SIZE / 2
    target.x = clamp(target.x, mid - slack, mid + slack)
    target.z = clamp(target.z, mid - slack, mid + slack)
  }

  function zoomBy(factor) {
    const fit = view.fit || fitDist()
    view.dist = clamp(view.dist / factor, 14, fit * 1.02)
  }

  return { render, resize, pick, setBrush, panBy, zoomBy, camera }
}

function worldCell(x, z) {
  const ix = clamp(Math.round(x / CELL), 0, N - 1)
  const iz = clamp(Math.round(z / CELL), 0, N - 1)
  return iz * N + ix
}

function skirtGeometry(world) {
  const positions = []
  const colors = []
  const cTop = new THREE.Color('#8d8498')
  const cBot = new THREE.Color('#6a6178')
  const edge = []
  const step = 4
  for (let x = 0; x < N; x += step) edge.push([x, 0])
  for (let z = 0; z < N; z += step) edge.push([N - 1, z])
  for (let x = N - 1; x >= 0; x -= step) edge.push([x, N - 1])
  for (let z = N - 1; z >= 0; z -= step) edge.push([0, z])
  for (let i = 0; i < edge.length; i++) {
    const [x, z] = edge[i]
    const [x2, z2] = edge[(i + 1) % edge.length]
    const y1 = world.h[z * N + x]
    const y2 = world.h[z2 * N + x2]
    const ax = x * CELL
    const az = z * CELL
    const bx = x2 * CELL
    const bz = z2 * CELL
    positions.push(ax, y1, az, bx, y2, bz, ax, y1 - 8.5, az, bx, y2, bz, bx, y2 - 8.5, bz, ax, y1 - 8.5, az)
    for (let k = 0; k < 3; k++) colors.push(cTop.r, cTop.g, cTop.b)
    for (let k = 0; k < 3; k++) colors.push(cBot.r, cBot.g, cBot.b)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

function buildSkirt() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
  mesh.receiveShadow = true
  return mesh
}

function buildHouse() {
  const g = new THREE.Group()
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 1.05, 1.25),
    new THREE.MeshStandardMaterial({ color: '#f3e2c8', roughness: 0.86 })
  )
  wall.position.y = 0.62
  wall.castShadow = wall.receiveShadow = true
  const roof = roofMesh()
  roof.position.y = 1.18
  roof.castShadow = true
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.48, 0.22),
    new THREE.MeshStandardMaterial({ color: '#c9bfb4', roughness: 0.8 })
  )
  chimney.position.set(0.38, 1.55, -0.15)
  chimney.castShadow = true
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.48, 0.06),
    new THREE.MeshStandardMaterial({ color: '#6d4630', roughness: 0.7 })
  )
  door.position.set(0, 0.38, 0.64)
  const windowMat = new THREE.MeshStandardMaterial({ color: '#f7e2b0', emissive: '#ffb15e', emissiveIntensity: 0.05, roughness: 0.4 })
  const winA = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.06), windowMat)
  winA.position.set(-0.38, 0.72, 0.64)
  winA.userData.window = true
  const winB = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.06), windowMat.clone())
  winB.position.set(0.42, 0.78, -0.64)
  winB.userData.window = true
  const smoke = new THREE.Group()
  smoke.name = 'smoke'
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 5),
      new THREE.MeshBasicMaterial({ color: '#f4f1ea', transparent: true, opacity: 0.3, depthWrite: false })
    )
    puff.position.set(0.38, 1.9, -0.15)
    smoke.add(puff)
  }
  g.add(wall, roof, chimney, door, winA, winB, smoke)
  return g
}

function roofMesh() {
  const hw = 1.05
  const hd = 0.82
  const rh = 0.7
  const positions = new Float32Array([
    -hw, 0, -hd, -hw, 0, hd, 0, rh, hd, -hw, 0, -hd, 0, rh, hd, 0, rh, -hd,
    hw, 0, hd, hw, 0, -hd, 0, rh, -hd, hw, 0, hd, 0, rh, -hd, 0, rh, hd,
    -hw, 0, hd, hw, 0, hd, 0, rh, hd,
    hw, 0, -hd, -hw, 0, -hd, 0, rh, -hd
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  const roof = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#8f3d3d', roughness: 0.7, side: THREE.DoubleSide }))
  roof.castShadow = true
  return roof
}

function buildPerson(id) {
  const g = new THREE.Group()
  const shirt = new THREE.Color().setHSL((id * 0.17) % 1, 0.45, 0.45)
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.28, 2, 6), new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.7 }))
  body.position.y = 0.38
  body.castShadow = true
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: '#f0c7a4', roughness: 0.6 }))
  head.position.y = 0.68
  head.castShadow = true
  g.add(body, head)
  return g
}

function buildSheep() {
  const g = new THREE.Group()
  const wool = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshStandardMaterial({ color: '#f7f4ee', roughness: 0.9 }))
  wool.position.y = 0.32
  wool.castShadow = true
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: '#2a241f', roughness: 0.6 }))
  face.position.set(0, 0.36, 0.22)
  g.add(wool, face)
  return g
}

function buildBridge(len) {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: '#c4a06a', roughness: 0.72 })
  const span = Math.max(1.15, Math.min(len, 3.4))
  const steps = 6
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1)
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, span / steps + 0.05), wood)
    plank.position.set(0, 0.28 + Math.sin(t * Math.PI) * 0.28, (t - 0.5) * span)
    plank.rotation.x = Math.cos(t * Math.PI) * 0.22
    plank.castShadow = true
    g.add(plank)
  }
  for (const side of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, span * 0.92), wood)
    rail.position.set(side, 0.62, 0)
    g.add(rail)
  }
  return g
}

function buildMill() {
  const g = new THREE.Group()
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.1, 1.15),
    new THREE.MeshStandardMaterial({ color: '#e7d7c0', roughness: 0.85 })
  )
  base.position.y = 0.7
  base.castShadow = true
  const roof = roofMesh()
  roof.position.y = 1.25
  roof.scale.setScalar(0.85)
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.05, 6, 14),
    new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.6 })
  )
  wheel.name = 'wheel'
  wheel.position.set(0.95, 0.55, 0)
  const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), wheel.material)
  wheel.add(paddle)
  g.add(base, roof, wheel)
  return g
}

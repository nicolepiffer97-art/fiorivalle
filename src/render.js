import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { CELL, N, SIZE, nightAmount, timeOfDay } from './sim.js'
import { hash2 } from './rng.js'

const SUB = 2
const VN = (N - 1) * SUB + 1
const PITCH_MIN = THREE.MathUtils.degToRad(30)
const PITCH_MAX = THREE.MathUtils.degToRad(70)
const TOOL_TINT = {
  dig: '#fff4b0',
  mound: '#f0c48a',
  smooth: '#d9f4ea',
  plateau: '#efe2cc',
  rain: '#8ecff6',
  sun: '#ffb03a',
  spring: '#9ff6e4'
}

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
function smoothHash(x, z, salt) {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  const tx = smoothstep(x - x0)
  const tz = smoothstep(z - z0)
  const a = hash2(x0, z0, salt)
  const b = hash2(x0 + 1, z0, salt)
  const c = hash2(x0, z0 + 1, salt)
  const d = hash2(x0 + 1, z0 + 1, salt)
  return (
    a * (1 - tx) * (1 - tz) +
    b * tx * (1 - tz) +
    c * (1 - tx) * tz +
    d * tx * tz
  )
}
function islandRim(sx, sz) {
  return Math.max(
    Math.abs((sx / (N - 1)) * 2 - 1),
    Math.abs((sz / (N - 1)) * 2 - 1)
  )
}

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
  for (const [name, size] of extra)
    geo.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(VN * VN * size), size)
    )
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
  return (
    a * (1 - tx) * (1 - tz) +
    b * tx * (1 - tz) +
    c * (1 - tx) * tz +
    d * tx * tz
  )
}

function softField(arr, sx, sz) {
  return (
    sampleGrid(arr, sx, sz) * 0.46 +
    sampleGrid(arr, sx + 1.15, sz) * 0.135 +
    sampleGrid(arr, sx - 1.15, sz) * 0.135 +
    sampleGrid(arr, sx, sz + 1.15) * 0.135 +
    sampleGrid(arr, sx, sz - 1.15) * 0.135
  )
}

function surfacePoint(arr, sx, sz) {
  const x = clamp(sx, 0, N - 1),
    z = clamp(sz, 0, N - 1)
  const ground = sampleGrid(arr, x, z)
  const rim = islandRim(x, z)
  return {
    x: x * CELL,
    y: ground,
    z: z * CELL,
    ground,
    rim,
    edge: smoothstep((rim - 0.97) / 0.03)
  }
}

const PALETTES = {
  oasis: [
    '#dcb274',
    '#f2d394',
    '#c4a06b',
    '#6fae3f',
    '#2c6f2c',
    '#abd45f',
    '#f7c2aa',
    '#a99bb0'
  ],
  desert: [
    '#e2b86a',
    '#f2d49a',
    '#d9a85a',
    '#8fbe4a',
    '#5a9438',
    '#c6de78',
    '#f6c7b0',
    '#c4b4a4'
  ],
  autumn: [
    '#e0b56a',
    '#f0cc8a',
    '#d4a25a',
    '#c6a24a',
    '#6f8f34',
    '#e7c15a',
    '#f3c2a8',
    '#a99bb0'
  ],
  marsh: [
    '#d7c48a',
    '#e6d4a0',
    '#c9b07a',
    '#3ea33a',
    '#2c7a34',
    '#8ed45a',
    '#f4d0bc',
    '#a99bb0'
  ],
  snow: [
    '#e6eef4',
    '#f7f9fc',
    '#c5d0da',
    '#a9cba4',
    '#5d8f68',
    '#d5e6c8',
    '#f4e6ee',
    '#b7adc4'
  ]
}

function pixelRatio() {
  return Math.min(2, window.devicePixelRatio || 1)
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  })
  renderer.setPixelRatio(pixelRatio())
  renderer.setSize(canvas.clientWidth || 1, canvas.clientHeight || 1, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  const sky = new THREE.Color('#f7d4c6')
  scene.background = sky
  scene.fog = new THREE.FogExp2('#f6cbb6', 0.00085)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color('#f8efe4') },
      uHorizon: { value: new THREE.Color('#f8b89a') },
      uNight: { value: 0 }
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform float uNight;
      void main() {
        float h = clamp(normalize(vDir).y * 0.55 + 0.35, 0.0, 1.0);
        vec3 day = mix(uHorizon, uTop, smoothstep(0.05, 0.82, h));
        vec3 night = mix(vec3(0.80, 0.86, 0.94), vec3(0.66, 0.76, 0.90), h);
        float cloud = sin(vDir.x * 0.027 + sin(vDir.z * 0.018) * 1.8) * sin(vDir.z * 0.034 - vDir.x * 0.009);
        day = mix(day, vec3(0.97, 0.88, 0.78), smoothstep(0.1, 0.8, cloud) * 0.22);
        gl_FragColor = vec4(mix(day, night, uNight), 1.0);
      }
    `
  })
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(220, 28, 18), skyMat)
  skyDome.position.set(SIZE / 2, -4, SIZE / 2)
  skyDome.frustumCulled = false
  scene.add(skyDome)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.15, 520)
  const target = new THREE.Vector3(SIZE / 2, 1.2, SIZE / 2)
  const view = {
    dist: 62,
    fit: 62,
    yaw: 0.58,
    pitch: THREE.MathUtils.degToRad(46),
    fitted: false,
    w: 0,
    h: 0,
    pr: 0,
    zoom: 1
  }

  const hemi = new THREE.HemisphereLight('#fff4e2', '#6f9a72', 0.62)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#ffe2b0', 1.35)
  sun.position.set(SIZE / 2 - 24, 9, SIZE / 2 + 12)
  sun.target.position.set(SIZE / 2, 0, SIZE / 2)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 110
  sun.shadow.camera.left = -26
  sun.shadow.camera.right = 26
  sun.shadow.camera.top = 26
  sun.shadow.camera.bottom = -26
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.02
  scene.add(sun)
  scene.add(sun.target)
  const fill = new THREE.DirectionalLight('#9eb4e8', 0.32)
  fill.position.set(SIZE / 2 + 18, 10, SIZE / 2 - 16)
  fill.target.position.copy(sun.target.position)
  scene.add(fill)
  scene.add(fill.target)

  const pal = {
    sand: new THREE.Color('#e8c27a'),
    sandLit: new THREE.Color('#f6d48a'),
    sandShade: new THREE.Color('#c99662'),
    grass: new THREE.Color('#7ed14e'),
    grassDeep: new THREE.Color('#3d9a36'),
    grassLit: new THREE.Color('#d7ef7a'),
    sky: new THREE.Color('#f7d4c6'),
    rock: new THREE.Color('#b7a4b4'),
    wet: new THREE.Color('#b08968'),
    path: new THREE.Color('#c49255')
  }
  let biomeName = ''

  const terrainGeo = gridGeometry()
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0
  })
  const terrain = new THREE.Mesh(terrainGeo, terrainMat)
  terrain.receiveShadow = true
  scene.add(terrain)

  const waterGeo = gridGeometry([
    ['aDepth', 1],
    ['aFoam', 1],
    ['aFlow', 2]
  ])
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#54869d') },
      uShallow: { value: new THREE.Color('#6aa4c8') }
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
        float edge = smoothstep(0.0, 0.04, vDepth);
        if (edge < 0.02) discard;
        float t = clamp(vDepth / 0.2, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 1.0, t));
        vec2 dir = normalize(vFlow + vec2(0.2, 0.08));
        float along = dot(vPos.xz, dir);
        float ripple = sin(vPos.x * 2.1 + vPos.z * 1.35 - uTime * 1.35);
        float ripple2 = sin(along * 3.4 - uTime * 2.1);
        col += vec3(0.82, 0.97, 0.95) * smoothstep(0.65, 1.0, ripple) * 0.06;
        col += vec3(1.0) * smoothstep(0.85, 1.0, ripple2) * 0.04;
        float foam = smoothstep(0.2, 0.9, vFoam);
        foam += smoothstep(0.9, 1.0, sin(along * 4.6 - uTime * 1.7)) * 0.1;
        col = mix(col, vec3(0.97, 0.99, 0.98), clamp(foam, 0.0, 1.0) * 0.25);
        float alpha = mix(0.48, 0.82, t) * edge;
        alpha = max(alpha, foam * 0.42 * edge);
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
  const water = new THREE.Mesh(waterGeo, waterMat)
  water.renderOrder = 2
  water.receiveShadow = true
  waterMat.polygonOffset = true
  waterMat.polygonOffsetFactor = -2
  waterMat.polygonOffsetUnits = -2
  scene.add(water)

  const skirt = buildSkirt()
  scene.add(skirt)

  const rockGeo = new THREE.DodecahedronGeometry(0.42, 0)
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#e6d2b0',
    roughness: 0.94
  })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 110)
  rocks.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(110 * 3),
    3
  )
  rocks.castShadow = true
  rocks.receiveShadow = true
  rocks.count = 0
  scene.add(rocks)

  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1.15, 7)
  const canopyGeo = new THREE.SphereGeometry(0.58, 12, 9)
  const bushGeo = new THREE.IcosahedronGeometry(0.38, 1)
  const reedGeo = new THREE.ConeGeometry(0.07, 0.72, 5)
  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#b5a18a',
    roughness: 1
  })
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72
  })
  const bushMat = new THREE.MeshStandardMaterial({
    color: '#7fa656',
    roughness: 1
  })
  const reedMat = new THREE.MeshBasicMaterial({ color: '#b6e06a' })
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 90)
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, 630)
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 200)
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, 240)
  reeds.castShadow = false
  canopies.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(630 * 3),
    3
  )
  for (const mesh of [trunks, canopies]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.count = 0
    scene.add(mesh)
  }
  bushes.castShadow = false
  bushes.receiveShadow = false
  bushes.count = 0
  scene.add(bushes)
  reeds.castShadow = false
  reeds.receiveShadow = false
  reeds.count = 0
  scene.add(reeds)

  const flowerGeo = new THREE.SphereGeometry(0.075, 6, 4)
  const flowerMat = new THREE.MeshBasicMaterial({ color: '#f2c14e' })
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, 280)
  flowers.count = 0
  flowers.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(280 * 3),
    3
  )
  scene.add(flowers)

  const sproutGeo = new THREE.SphereGeometry(0.07, 6, 5)
  const sproutMat = new THREE.MeshBasicMaterial({
    color: '#fff4c4',
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  })
  const sproutMesh = new THREE.InstancedMesh(sproutGeo, sproutMat, 24)
  sproutMesh.count = 0
  sproutMesh.castShadow = false
  scene.add(sproutMesh)

  const houseProto = buildHouse()
  const houses = new Map()
  const people = new Map()
  const sheep = new Map()
  const bridgeMeshes = new Map()
  let millGroup = null

  const brush = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.045, 10, 64),
    new THREE.MeshBasicMaterial({
      color: '#fff4b0',
      transparent: true,
      opacity: 0.95
    })
  )
  brush.rotation.x = Math.PI / 2
  scene.add(brush)
  const brushGlow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40),
    new THREE.MeshBasicMaterial({
      color: '#ffe08a',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  )
  brushGlow.rotation.x = -Math.PI / 2
  scene.add(brushGlow)

  const beamPool = Array.from({ length: 6 }, () => {
    const mesh = makeBeam()
    scene.add(mesh)
    return mesh
  })

  const fallMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float streak = 0.5 + 0.5 * sin(vUv.x * 48.0 + sin(vUv.y * 8.0 - uTime * 5.0) * 0.8);
        float side = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        vec3 col = mix(vec3(0.45, 0.68, 0.8), vec3(0.96, 0.99, 1.0), streak * 0.5);
        float alpha = (0.16 + streak * 0.25) * side * smoothstep(0.0, 0.08, vUv.y);
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
  const fallGroup = new THREE.Group()
  scene.add(fallGroup)

  const dustMat = new THREE.MeshBasicMaterial({
    color: '#e6d2b0',
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  })
  const dustGroup = new THREE.Group()
  scene.add(dustGroup)
  const steamGeo = new THREE.SphereGeometry(0.18, 8, 6)
  const steamMat = new THREE.MeshBasicMaterial({
    color: '#fff6e4',
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  })
  const steamMesh = new THREE.InstancedMesh(steamGeo, steamMat, 90)
  steamMesh.count = 0
  steamMesh.frustumCulled = false
  scene.add(steamMesh)
  const dropGeo = new THREE.SphereGeometry(0.07, 6, 5)
  const dropMat = new THREE.MeshBasicMaterial({
    color: '#d7f4ff',
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  })
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, 80)
  dropMesh.count = 0
  dropMesh.frustumCulled = false
  scene.add(dropMesh)

  const hint = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.035, 8, 40),
    new THREE.MeshBasicMaterial({
      color: '#fff1a8',
      transparent: true,
      opacity: 0.9
    })
  )
  hint.rotation.x = Math.PI / 2
  hint.visible = false
  scene.add(hint)
  let hintPoint = null
  const destination = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 65 }, () => new THREE.Vector3())
    ),
    new THREE.LineDashedMaterial({
      color: '#5a97ad',
      dashSize: 0.35,
      gapSize: 0.2
    })
  )
  scene.add(destination)

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const grassTint = new THREE.Color()
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(canvas.clientWidth || 390, canvas.clientHeight || 844),
    0.2,
    0.46,
    0.86
  )
  composer.addPass(bloom)
  composer.addPass(
    new SMAAPass(canvas.clientWidth || 390, canvas.clientHeight || 844)
  )
  composer.addPass(new OutputPass())

  function useBiome(name) {
    const key = PALETTES[name] ? name : 'oasis'
    if (key === biomeName) return
    biomeName = key
    const row = PALETTES[key]
    pal.sand.set(row[0])
    pal.sandLit.set(row[1])
    pal.sandShade.set(row[2])
    pal.grass.set(row[3])
    pal.grassDeep.set(row[4])
    pal.grassLit.set(row[5])
    pal.sky.set(row[6])
    pal.rock.set(row[7])
  }

  function fitDist() {
    const vTan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    const hTan = vTan * camera.aspect
    let distance = 0
    const sy = Math.sin(view.yaw),
      cy = Math.cos(view.yaw)
    const sp = Math.sin(view.pitch),
      cp = Math.cos(view.pitch)
    for (const x of [-SIZE / 2, SIZE / 2])
      for (const z of [-SIZE / 2, SIZE / 2])
        for (const y of [-2, 4]) {
          const right = x * sy - z * cy
          const up = -x * cy * sp + y * cp - z * sy * sp
          const depth = x * cy * cp + y * sp + z * sy * cp
          distance = Math.max(
            distance,
            depth + Math.abs(right) / (hTan * 0.9),
            depth + Math.abs(up) / (vTan * (camera.aspect > 1 ? 0.8 : 0.62))
          )
        }
    return distance * 1.04
  }

  function placeCamera() {
    const hy = Math.cos(view.pitch) * view.dist
    camera.position.set(
      target.x + Math.cos(view.yaw) * hy,
      target.y + Math.sin(view.pitch) * view.dist,
      target.z + Math.sin(view.yaw) * hy
    )
    camera.lookAt(target)
  }

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const pr = pixelRatio()
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (w === view.w && h === view.h && pr === view.pr) return
    view.w = w
    view.h = h
    view.pr = pr
    renderer.setPixelRatio(pr)
    composer.setPixelRatio(pr)
    renderer.setSize(w, h, false)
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
        const pt = surfacePoint(world.h, sx, sz)
        pos.setXYZ(i, pt.x, pt.y, pt.z)
        const slope =
          Math.abs(
            sampleGrid(world.h, sx + 1, sz) - sampleGrid(world.h, sx - 1, sz)
          ) +
          Math.abs(
            sampleGrid(world.h, sx, sz + 1) - sampleGrid(world.h, sx, sz - 1)
          )
        const blot = smoothHash(sx * 0.15, sz * 0.15, 4)
        const fine = smoothHash(sx * 0.42, sz * 0.42, 8)
        color.copy(pal.sand)
        color.lerp(pal.sandLit, blot * 0.45)
        color.lerp(pal.sandShade, (1 - blot) * 0.12 + slope * 0.05)
        const g = softField(world.green, sx, sz)
        const moisture = softField(world.moisture, sx, sz)
        if (moisture > 0.18 && g < 0.55)
          color.lerp(
            pal.wet,
            smoothstep((moisture - 0.18) / 0.55) * (1 - g) * 0.55
          )
        const gt = smoothstep((g - 0.05) / 0.42)
        if (gt > 0) {
          grassTint.copy(pal.grassLit)
          grassTint.lerp(pal.grass, 0.35 + fine * 0.4)
          grassTint.lerp(pal.grassDeep, smoothstep(g) * 0.55)
          color.lerp(grassTint, Math.min(1, gt * 1.05))
        }
        if (slope > 0.42)
          color.lerp(pal.rock, smoothstep((slope - 0.42) / 0.5) * 0.8)
        const wear = softField(world.wear, sx, sz)
        const wet = sampleGrid(world.w, sx, sz)
        if (wear > 0.18 && wet < 0.04 && g > 0.2)
          color.lerp(pal.path, smoothstep(wear) * 0.75)
        col.setXYZ(i, color.r, color.g, color.b)
      }
    }
    pos.needsUpdate = true
    col.needsUpdate = true
    terrainGeo.computeVertexNormals()
    terrainGeo.computeBoundingSphere()
    updateSkirt(world)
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
        const pt = surfacePoint(world.h, sx, sz)
        pos.setXYZ(i, pt.x, pt.y + sampleGrid(world.w, sx, sz) + 0.018, pt.z)
        depth.setX(i, d)
        const around = Math.min(
          sampleGrid(world.w, sx + 0.9, sz),
          sampleGrid(world.w, sx - 0.9, sz),
          sampleGrid(world.w, sx, sz + 0.9),
          sampleGrid(world.w, sx, sz - 0.9)
        )
        const speed = Math.hypot(
          sampleGrid(world.flowx, sx, sz),
          sampleGrid(world.flowz, sx, sz)
        )
        const shore =
          d > 0.004 && around < 0.1 ? smoothstep(1 - around / 0.1) : 0
        foam.setX(
          i,
          Math.max(shore * 0.2, smoothstep((speed - 0.04) / 0.2) * 0.8)
        )
        flow.setXY(
          i,
          sampleGrid(world.flowx, sx, sz),
          sampleGrid(world.flowz, sx, sz)
        )
      }
    }
    pos.needsUpdate = true
    depth.needsUpdate = true
    foam.needsUpdate = true
    flow.needsUpdate = true
    waterMat.uniforms.uTime.value = time
    fallMat.uniforms.uTime.value = time
  }

  function syncRocks(world) {
    let n = 0
    for (let z = 1; z < N - 1 && n < 78; z++) {
      for (let x = 1; x < N - 1 && n < 78; x++) {
        if (hash2(x, z, world.seed + 9) < 0.997) continue
        const d = Math.hypot(x - N / 2, z - N / 2) * CELL
        if (d < 6 || d > 13) continue
        if (world.green[z * N + x] > 0.22 || world.w[z * N + x] > 0.03) continue
        const s = 0.12 + hash2(x, z, 2) * 0.16
        const pt = surfacePoint(world.h, x, z)
        dummy.position.set(pt.x, pt.y + s * 0.18, pt.z)
        dummy.rotation.set(hash2(x, z, 4) * 0.6, hash2(x, z, 5) * 6, 0)
        dummy.scale.setScalar(s)
        dummy.updateMatrix()
        rocks.setMatrixAt(n, dummy.matrix)
        color.set('#e8d4b2').lerp(new THREE.Color('#f4e6cc'), hash2(x, z, 6))
        rocks.setColorAt(n, color)
        n++
      }
    }
    rocks.count = n
    rocks.instanceMatrix.needsUpdate = true
    rocks.instanceColor.needsUpdate = true
  }

  function syncPlants(world, time) {
    let trees = 0
    let bushN = 0
    let reedN = 0
    const snow = world.biome === 'snow'
    for (const plant of world.plants) {
      const age = world.simTime - plant.born
      const pop = plant.born < 0 ? 1 : popScale(age)
      const pt = surfacePoint(world.h, plant.x / CELL, plant.z / CELL)
      const sway = Math.sin(time * 1.2 + plant.id) * 0.06
      if (plant.kind === 'reed' && reedN < 240) {
        dummy.position.set(pt.x, pt.y + 0.42 * pop, pt.z)
        dummy.rotation.set(sway * 0.3, plant.variant * 6, sway * 0.2)
        dummy.scale.set(pop * 0.7, pop * 1.7, pop * 0.7)
        dummy.updateMatrix()
        reeds.setMatrixAt(reedN++, dummy.matrix)
      } else if (plant.kind === 'bush' && bushN < 200) {
        const S = pop * 0.72
        dummy.position.set(pt.x, pt.y + 0.32 * S, pt.z)
        dummy.rotation.set(0, plant.variant * 4, 0)
        dummy.scale.setScalar(S * (0.85 + plant.variant * 0.35))
        dummy.updateMatrix()
        bushes.setMatrixAt(bushN, dummy.matrix)
        bushN++
      } else if (plant.kind === 'tree' && trees < 90) {
        const S = pop * (1.35 + plant.variant * 0.3)
        dummy.position.set(pt.x, pt.y + 0.58 * S, pt.z)
        dummy.rotation.set(0, plant.variant * 6, sway * 0.2)
        dummy.scale.set(S * 0.85, S, S * 0.85)
        dummy.updateMatrix()
        trunks.setMatrixAt(trees, dummy.matrix)
        const autumnLevel = world.biome === 'autumn'
        const base = snow
          ? '#4f8f46'
          : autumnLevel
            ? plant.variant > 0.62
              ? '#e07a32'
              : '#e2b44a'
            : plant.variant > 0.7
              ? '#d9c468'
              : plant.variant > 0.35
                ? '#9eb65a'
                : '#75a055'
        const puffs = snow
          ? [
              [0, 1.15, 0, 0.55],
              [0, 1.55, 0, 0.42],
              [0, 1.95, 0, 0.28],
              [0.02, 0.85, 0.02, 0.62]
            ]
          : [
              [0, 1.35, 0, 1.02],
              [0.48, 1.12, 0.16, 0.7],
              [-0.46, 1.08, -0.1, 0.68],
              [0.08, 1.72, -0.18, 0.56],
              [-0.12, 0.98, 0.4, 0.52],
              [0.22, 1.48, -0.36, 0.46],
              [-0.28, 1.52, 0.18, 0.44]
            ]
        puffs.forEach((puff, pi) => {
          const slot = trees * puffs.length + pi
          color.set(base)
          if (autumnLevel)
            color.lerp(
              new THREE.Color(plant.variant > 0.8 ? '#c44832' : '#f0d36a'),
              pi === 0 ? 0.2 : 0.05
            )
          else if (!snow && pi >= 5)
            color.lerp(new THREE.Color('#8a7f9e'), 0.26)
          else if (!snow && (pi === 0 || pi === 3))
            color.lerp(new THREE.Color('#dfdb89'), 0.4)
          else if (!snow) color.lerp(new THREE.Color('#6f9ed0'), 0.08)
          canopies.setColorAt(slot, color)
          dummy.position.set(
            pt.x + puff[0] * S + sway,
            pt.y + puff[1] * S,
            pt.z + puff[2] * S
          )
          dummy.rotation.set(0, plant.variant * 4 + pi, 0)
          dummy.scale.setScalar(S * puff[3])
          dummy.updateMatrix()
          canopies.setMatrixAt(slot, dummy.matrix)
        })
        trees++
      }
    }
    trunks.count = trees
    canopies.count = trees * (snow ? 4 : 7)
    bushes.count = bushN
    reeds.count = reedN
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    canopies.instanceColor.needsUpdate = true
    bushes.instanceMatrix.needsUpdate = true
    reeds.instanceMatrix.needsUpdate = true
  }

  function syncFlowers(world) {
    let n = 0
    for (let z = 2; z < N - 2 && n < 280; z++)
      for (let x = 2; x < N - 2 && n < 280; x++) {
        const i = z * N + x
        if (
          world.green[i] < 0.4 ||
          world.w[i] > 0.02 ||
          hash2(x, z, world.seed + 45) < 0.76
        )
          continue
        if (
          world.houses.some(
            (h) => Math.hypot(h.x - x * CELL, h.z - z * CELL) < 1.3
          )
        )
          continue
        const pt = surfacePoint(world.h, x, z)
        dummy.position.set(
          pt.x + (hash2(x, z, 2) - 0.5) * 0.3,
          pt.y + 0.16,
          pt.z
        )
        dummy.scale.set(1, 1.5, 1)
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        flowers.setMatrixAt(n, dummy.matrix)
        color.set(
          ['#e6b964', '#c18bb9', '#e9d8b5', '#f2a0a1'][
            Math.floor(hash2(x, z, 55) * 4)
          ]
        )
        flowers.setColorAt(n++, color)
      }
    flowers.count = n
    flowers.instanceMatrix.needsUpdate = true
    flowers.instanceColor.needsUpdate = true
  }

  function syncSprouts(world, time) {
    const list = world.sprouts || []
    const n = Math.min(list.length, 24)
    for (let i = 0; i < n; i++) {
      const sprout = list[i]
      const pt = surfacePoint(world.h, sprout.x / CELL, sprout.z / CELL)
      const bob = 0.15 + Math.sin(time * 4 + i) * 0.05
      dummy.position.set(pt.x, pt.y + bob + sprout.k * 0.2, pt.z)
      dummy.rotation.set(0, time + i, 0)
      dummy.scale.setScalar(0.35 + sprout.k * 0.45)
      dummy.updateMatrix()
      sproutMesh.setMatrixAt(i, dummy.matrix)
    }
    sproutMesh.count = n
    sproutMesh.instanceMatrix.needsUpdate = true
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
      const s = (age < 0 ? 1 : popScale(Math.min(age, 1.1))) * 1.22
      const pt = surfacePoint(world.h, house.x / CELL, house.z / CELL)
      group.position.set(pt.x, pt.y, pt.z)
      group.rotation.y = house.yaw
      group.scale.setScalar(Math.max(0.05, s))
      group.traverse((obj) => {
        if (obj.userData.window)
          obj.material.emissiveIntensity = 0.15 + night * 2.2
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
      const pt = surfacePoint(world.h, person.x / CELL, person.z / CELL)
      mesh.position.set(pt.x, pt.y + bob, pt.z)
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
      const pt = surfacePoint(world.h, animal.x / CELL, animal.z / CELL)
      mesh.position.set(pt.x, pt.y, pt.z)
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
      let mesh = bridgeMeshes.get(bridge.id)
      if (!mesh) {
        mesh = buildBridge(bridge.len)
        scene.add(mesh)
        bridgeMeshes.set(bridge.id, mesh)
      }
      const dx = (Math.sin(bridge.yaw) * bridge.len) / 2,
        dz = (Math.cos(bridge.yaw) * bridge.len) / 2
      const bankA = surfacePoint(
        world.h,
        (bridge.x + dx) / CELL,
        (bridge.z + dz) / CELL
      )
      const bankB = surfacePoint(
        world.h,
        (bridge.x - dx) / CELL,
        (bridge.z - dz) / CELL
      )
      bridge.y = Math.max(bankA.y, bankB.y) + 0.04
      mesh.position.set(bridge.x, bridge.y, bridge.z)
      mesh.rotation.y = bridge.yaw
    }
    for (const [id, mesh] of bridgeMeshes)
      if (!ids.has(id)) {
        scene.remove(mesh)
        bridgeMeshes.delete(id)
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
      millGroup.scale.setScalar(1.05)
      scene.add(millGroup)
    }
    const pt = surfacePoint(world.h, world.mill.x / CELL, world.mill.z / CELL)
    millGroup.position.set(pt.x, pt.y, pt.z)
    millGroup.rotation.y = world.mill.yaw
    const wheel = millGroup.getObjectByName('wheel')
    if (wheel) wheel.rotation.z = world.mill.spin
  }

  function syncBeams(world) {
    beamPool.forEach((mesh, i) => {
      const spring = world.springs[i]
      if (!spring) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      const y = world.h[spring.iz * N + spring.ix]
      mesh.position.set(spring.ix * CELL, y, spring.iz * CELL)
    })
  }

  function syncFalls(world) {
    while (fallGroup.children.length < world.falls.length) {
      fallGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(0.6, 6.2), fallMat))
    }
    fallGroup.children.forEach((mesh, i) => {
      const fall = world.falls[i]
      if (!fall) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      mesh.position.set(fall.x, fall.y - 2.4, fall.z)
      mesh.scale.set(fall.edge ? 1.35 : 0.85, fall.edge ? 1.15 : 0.7, 1)
      mesh.lookAt(camera.position.x, mesh.position.y, camera.position.z)
    })
  }

  function syncDust(world) {
    while (dustGroup.children.length < world.dust.length) {
      dustGroup.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), dustMat.clone())
      )
    }
    dustGroup.children.forEach((mesh, i) => {
      const puff = world.dust[i]
      if (!puff) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      const k = 1 - puff.life / 0.8
      const pt = surfacePoint(world.h, puff.x / CELL, puff.z / CELL)
      mesh.position.set(pt.x, pt.y + 0.4 + k, pt.z)
      mesh.scale.setScalar(0.4 + k * 1.6)
      mesh.material.opacity = (1 - k) * 0.4
    })
  }

  function syncSteam(world, time) {
    const list = world.steam || []
    const n = Math.min(list.length, 90)
    for (let i = 0; i < n; i++) {
      const puff = list[i]
      const k = 1 - clamp(puff.life / 1.2, 0, 1)
      const pt = surfacePoint(world.h, puff.x / CELL, puff.z / CELL)
      dummy.position.set(
        pt.x + Math.sin(time * 2 + i) * 0.15,
        pt.y + 0.25 + k * 1.8,
        pt.z
      )
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(0.55 + k * 2.1)
      dummy.updateMatrix()
      steamMesh.setMatrixAt(i, dummy.matrix)
    }
    steamMesh.count = n
    steamMesh.instanceMatrix.needsUpdate = true
    steamMat.opacity = 0.28
  }

  function syncDrops(world) {
    const list = world.drops || []
    const n = Math.min(list.length, 80)
    for (let i = 0; i < n; i++) {
      const drop = list[i]
      const k = 1 - clamp(drop.life / 0.7, 0, 1)
      const pt = surfacePoint(world.h, drop.x / CELL, drop.z / CELL)
      dummy.position.set(pt.x, pt.y + 1.4 - k * 1.3, pt.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(0.7, 1.4, 0.7)
      dummy.updateMatrix()
      dropMesh.setMatrixAt(i, dummy.matrix)
    }
    dropMesh.count = n
    dropMesh.instanceMatrix.needsUpdate = true
  }

  function syncHint(world, time) {
    if (!hintPoint) {
      hint.visible = false
      return
    }
    const pt = surfacePoint(world.h, hintPoint.x / CELL, hintPoint.z / CELL)
    hint.visible = true
    hint.position.set(pt.x, pt.y + 0.12, pt.z)
    const pulse = 1 + Math.sin(time * 3.2) * 0.08
    hint.scale.setScalar(pulse)
    hint.material.opacity = 0.55 + Math.sin(time * 3.2) * 0.25
  }

  function applyAtmosphere(world, time) {
    const tod = timeOfDay(world)
    const elev = Math.sin(clamp((tod - 0.08) / 0.78, 0, 1) * Math.PI)
    const golden = smoothstep(1 - Math.abs(tod - 0.64) / 0.16)
    const night = nightAmount(world)
    const snow = world.biome === 'snow' ? 0.45 : 0
    sun.intensity = (0.5 + elev * 1.15) * (1 - night) + 0.82 * night
    sun.color.set('#ffe2b0')
    if (night > 0) sun.color.lerp(new THREE.Color('#d5e6ff'), night)
    if (golden > 0.05 && night < 0.35)
      sun.color.lerp(new THREE.Color('#ffb36a'), golden * (1 - night))
    if (snow && night < 0.2)
      sun.color.lerp(new THREE.Color('#f4f7ff'), snow * 0.35)
    const dayHeight = 12 + elev * 12
    sun.position.set(
      SIZE / 2 - 26,
      dayHeight * (1 - night) + 20 * night,
      SIZE / 2 + 12
    )
    hemi.intensity = 1.0 * (1 - night) + 0.94 * night
    hemi.color
      .copy(new THREE.Color('#fff4e0'))
      .lerp(new THREE.Color('#d7e8ff'), Math.max(night, snow * 0.25))
    hemi.groundColor
      .copy(new THREE.Color('#7d9a62'))
      .lerp(new THREE.Color('#9ec0cc'), night)
    fill.intensity = 0.3 * (1 - night) + 0.16 * night
    fill.color
      .copy(new THREE.Color('#9eb4e8'))
      .lerp(new THREE.Color('#c9d8f2'), night)
    const fogColor = new THREE.Color('#f6cbb6').lerp(
      new THREE.Color('#d5e4f4'),
      night
    )
    scene.background.copy(fogColor)
    scene.fog.color.copy(fogColor)
    scene.fog.density = 0.0007 + night * 0.00025
    skyMat.uniforms.uNight.value = night
    skyMat.uniforms.uHorizon.value.copy(fogColor)
    renderer.toneMappingExposure =
      (1.05 + golden * 0.06) * (1 - night) + 0.94 * night
    bloom.strength = 0.16 + golden * 0.1 + night * 0.05
    skirt.material.emissiveIntensity = 0.14 + night * 0.08
    if (hintPoint) hint.rotation.z = time * 0.2
  }

  function render(world, time) {
    useBiome(world.biome)
    if (render.lastWorld !== world || time - (render.terrainAt || 0) > 0.1) {
      paintTerrain(world)
      render.terrainAt = time
    }
    paintWater(world, time)
    render.lastWorld = world
    syncRocks(world)
    syncPlants(world, time)
    syncFlowers(world)
    syncSprouts(world, time)
    syncHouses(world, time)
    syncActors(world, time)
    syncBridges(world)
    syncMill(world, time)
    syncBeams(world)
    syncFalls(world)
    syncDust(world)
    syncSteam(world, time)
    syncDrops(world)
    syncHint(world, time)
    destination.visible = !!world.target
    if (world.target) {
      const t = world.target
      for (let k = 0; k <= 64; k++) {
        const a = (k / 64) * Math.PI * 2
        const pt = surfacePoint(
          world.h,
          t.ix + (Math.cos(a) * t.r) / CELL,
          t.iz + (Math.sin(a) * t.r) / CELL
        )
        destination.geometry.attributes.position.setXYZ(
          k,
          pt.x,
          pt.y + 0.06,
          pt.z
        )
      }
      destination.geometry.attributes.position.needsUpdate = true
      destination.geometry.computeBoundingSphere()
      destination.computeLineDistances()
    }
    applyAtmosphere(world, time)
    const nextFit = fitDist()
    view.dist = nextFit * view.zoom
    view.fit = nextFit
    view.fitted = true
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

  function setBrush(point, radius, visible, tool = 'dig') {
    const tint = TOOL_TINT[tool] || TOOL_TINT.dig
    brush.material.color.set(tint)
    brushGlow.material.color.set(tint)
    brush.visible = visible && !!point
    brushGlow.visible = brush.visible
    brushGlow.material.opacity =
      tool === 'sun' ? 0.42 : tool === 'rain' ? 0.28 : 0.18
    if (!point) return
    brush.position.set(point.x, point.y + 0.08, point.z)
    brush.scale.setScalar(radius)
    brushGlow.position.set(point.x, point.y + 0.05, point.z)
    brushGlow.scale.setScalar(radius * (tool === 'sun' ? 1.15 : 0.9))
  }

  function setHint(point) {
    hintPoint = point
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
    const slack = Math.max(2.5, (fit - view.dist) * 0.55 + 3)
    const mid = SIZE / 2
    target.x = clamp(target.x, mid - slack, mid + slack)
    target.z = clamp(target.z, mid - slack, mid + slack)
  }

  function zoomBy(factor) {
    const fit = view.fit || fitDist()
    view.zoom = clamp(view.zoom / factor, 12 / fit, 1.55)
    view.dist = fit * view.zoom
  }

  function orbitBy(dYaw, dPitch) {
    view.yaw += dYaw
    view.pitch = clamp(view.pitch + dPitch, PITCH_MIN, PITCH_MAX)
  }

  const skirtColors = skirt.geometry.attributes.color
  function updateSkirt(world) {
    const pos = skirt.geometry.attributes.position
    const cx = (N - 1) / 2
    const ring = SKIRT_RING
    for (let i = 0; i <= SKIRT_SEGS; i++) {
      const a = (i / SKIRT_SEGS) * Math.PI * 2
      const rad = cx / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)))
      const wobble = 0
      const sx = cx + Math.cos(a) * (rad + wobble * 0.15)
      const sz = cx + Math.sin(a) * (rad + wobble * 0.15)
      const pt = surfacePoint(world.h, sx, sz)
      ring[i] = {
        x: pt.x + Math.cos(a) * wobble * 0.25,
        z: pt.z + Math.sin(a) * wobble * 0.25,
        y: pt.y
      }
    }
    const arr = pos.array
    let v = 0
    const mid = SIZE / 2
    for (let L = 0; L < SKIRT_LAYERS; L++) {
      const t0 = L / SKIRT_LAYERS
      const t1 = (L + 1) / SKIRT_LAYERS
      const inset0 = 0
      const inset1 = 0
      const drop0 = t0 * 1.2
      const drop1 = t1 * 1.2
      for (let i = 0; i < SKIRT_SEGS; i++) {
        const p = ring[i]
        const q = ring[i + 1]
        const j0 = 0
        const j1 = 0
        const push = (pt, inset, extra) => {
          const dx = pt.x - mid
          const dz = pt.z - mid
          const len = Math.hypot(dx, dz) || 1
          return [
            pt.x - (dx / len) * (inset + extra),
            pt.z - (dz / len) * (inset + extra)
          ]
        }
        const A = push(p, inset0, j0)
        const B = push(q, inset0, j1)
        const C = push(p, inset1, j0 * 0.85)
        const D = push(q, inset1, j1 * 0.85)
        const yA = p.y - drop0
        const yB = q.y - drop0
        const yC = p.y - drop1
        const yD = q.y - drop1
        const quad = [
          A[0],
          yA,
          A[1],
          B[0],
          yB,
          B[1],
          C[0],
          yC,
          C[1],
          B[0],
          yB,
          B[1],
          D[0],
          yD,
          D[1],
          C[0],
          yC,
          C[1]
        ]
        for (let k = 0; k < quad.length; k++) arr[v++] = quad[k]
      }
    }
    const tipY = -8.2
    for (let i = 0; i < SKIRT_SEGS; i++) {
      arr[v++] = mid
      arr[v++] = tipY
      arr[v++] = mid
      arr[v++] = mid
      arr[v++] = tipY
      arr[v++] = mid
      arr[v++] = mid
      arr[v++] = tipY
      arr[v++] = mid
    }
    pos.needsUpdate = true
    skirt.geometry.computeVertexNormals()
    skirt.geometry.attributes.color.needsUpdate = true
    void skirtColors
  }

  function resetCamera() {
    view.zoom = 1
    view.yaw = 0.58
    view.pitch = THREE.MathUtils.degToRad(50)
    target.set(SIZE / 2, 1.2, SIZE / 2)
  }
  // Bounds of instanced geometry change as plants grow and when changing islands.
  scene.traverse((object) => {
    if (object.isInstancedMesh) object.frustumCulled = false
  })
  return {
    render,
    resize,
    pick,
    setBrush,
    setHint,
    panBy,
    zoomBy,
    orbitBy,
    resetCamera,
    camera
  }
}

const SKIRT_SEGS = 84
const SKIRT_LAYERS = 6
const SKIRT_VERTS = SKIRT_SEGS * SKIRT_LAYERS * 6 + SKIRT_SEGS * 3
const SKIRT_RING = new Array(SKIRT_SEGS + 1)

function buildSkirt() {
  const positions = new Float32Array(SKIRT_VERTS * 3)
  const colors = new Float32Array(SKIRT_VERTS * 3)
  const bands = [
    '#d9c8d4',
    '#a99bb0',
    '#8d809c',
    '#b7a8bc',
    '#7d7090',
    '#a394aa',
    '#8a7c96'
  ].map((hex) => new THREE.Color(hex))
  let v = 0
  for (let L = 0; L < SKIRT_LAYERS; L++) {
    const c0 = bands[L]
    const c1 = bands[L + 1]
    for (let i = 0; i < SKIRT_SEGS; i++) {
      for (let k = 0; k < 3; k++) {
        colors[v++] = c0.r
        colors[v++] = c0.g
        colors[v++] = c0.b
      }
      for (let k = 0; k < 3; k++) {
        colors[v++] = c1.r
        colors[v++] = c1.g
        colors[v++] = c1.b
      }
    }
  }
  const cap = bands[bands.length - 1]
  for (let i = 0; i < SKIRT_SEGS * 3; i++) {
    colors[v++] = cap.r
    colors[v++] = cap.g
    colors[v++] = cap.b
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#8a7e92'),
    emissiveIntensity: 0.14
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.castShadow = false
  return mesh
}

function makeBeam() {
  const geo = new THREE.CylinderGeometry(0.28, 0.02, 14, 16, 1, true)
  geo.translate(0, 7, 0)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float rise = 1.0 - smoothstep(0.15, 0.95, vUv.y);
        float soft = smoothstep(0.0, 0.22, vUv.y);
        float alpha = rise * soft * 0.055;
        vec3 col = mix(vec3(1.0, 0.94, 0.75), vec3(1.0, 0.84, 0.5), vUv.y);
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

function buildHouse() {
  const g = new THREE.Group()
  const stone = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.28, 1.4),
    new THREE.MeshStandardMaterial({ color: '#cfc3b6', roughness: 0.9 })
  )
  stone.position.y = 0.14
  stone.castShadow = stone.receiveShadow = true
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 1.05, 1.22),
    new THREE.MeshStandardMaterial({ color: '#f4e6d2', roughness: 0.84 })
  )
  wall.position.y = 0.78
  wall.castShadow = wall.receiveShadow = true
  const roof = roofMesh()
  roof.position.y = 1.32
  roof.castShadow = true
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.55, 0.22),
    new THREE.MeshStandardMaterial({ color: '#d5ccc2', roughness: 0.8 })
  )
  chimney.position.set(0.42, 1.7, -0.18)
  chimney.castShadow = true
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.52, 0.06),
    new THREE.MeshStandardMaterial({ color: '#6d4630', roughness: 0.7 })
  )
  door.position.set(0, 0.48, 0.64)
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#fff1c4',
    emissive: '#ffb15e',
    emissiveIntensity: 0.2,
    roughness: 0.35
  })
  const winA = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.28, 0.07),
    windowMat
  )
  winA.position.set(-0.4, 0.86, 0.64)
  winA.userData.window = true
  const winB = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.07),
    windowMat.clone()
  )
  winB.position.set(0.46, 0.9, -0.64)
  winB.userData.window = true
  const timber = new THREE.MeshStandardMaterial({
    color: '#6a4632',
    roughness: 0.8
  })
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.08), timber)
  beam.position.set(0, 1.22, 0.64)
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.05, 0.07), timber)
  postL.position.set(-0.74, 0.78, 0.64)
  const postR = postL.clone()
  postR.position.x = 0.74
  const smoke = new THREE.Group()
  smoke.name = 'smoke'
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 5),
      new THREE.MeshBasicMaterial({
        color: '#f4f1ea',
        transparent: true,
        opacity: 0.3,
        depthWrite: false
      })
    )
    puff.position.set(0.42, 1.9, -0.18)
    smoke.add(puff)
  }
  g.add(stone, wall, roof, chimney, door, winA, winB, beam, postL, postR, smoke)
  return g
}

function roofMesh() {
  const hw = 1.12
  const hd = 0.9
  const rh = 0.78
  const positions = new Float32Array([
    -hw,
    0,
    -hd,
    -hw,
    0,
    hd,
    0,
    rh,
    hd,
    -hw,
    0,
    -hd,
    0,
    rh,
    hd,
    0,
    rh,
    -hd,
    hw,
    0,
    hd,
    hw,
    0,
    -hd,
    0,
    rh,
    -hd,
    hw,
    0,
    hd,
    0,
    rh,
    -hd,
    0,
    rh,
    hd,
    -hw,
    0,
    hd,
    hw,
    0,
    hd,
    0,
    rh,
    hd,
    hw,
    0,
    -hd,
    -hw,
    0,
    -hd,
    0,
    rh,
    -hd
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  const roof = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: '#e23b32',
      roughness: 0.62,
      side: THREE.DoubleSide
    })
  )
  roof.castShadow = true
  return roof
}

function buildPerson(id) {
  const g = new THREE.Group()
  const shirt = new THREE.Color().setHSL((id * 0.17) % 1, 0.45, 0.45)
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.12, 0.28, 2, 6),
    new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.7 })
  )
  body.position.y = 0.38
  body.castShadow = true
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#f0c7a4', roughness: 0.6 })
  )
  head.position.y = 0.68
  head.castShadow = true
  g.add(body, head)
  g.scale.setScalar(1.9)
  return g
}

function buildSheep() {
  const g = new THREE.Group()
  const wool = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.28, 1),
    new THREE.MeshStandardMaterial({ color: '#f7f4ee', roughness: 0.9 })
  )
  wool.position.y = 0.32
  wool.castShadow = true
  const face = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#2a241f', roughness: 0.6 })
  )
  face.position.set(0, 0.36, 0.22)
  g.add(wool, face)
  g.scale.setScalar(1.7)
  return g
}

function buildBridge(len) {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({
    color: '#c4a06a',
    roughness: 0.72
  })
  const span = Math.max(1.15, Math.min(len, 3.4))
  const steps = 6
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1)
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.05, span / steps + 0.05),
      wood
    )
    plank.position.set(0, 0.28 + Math.sin(t * Math.PI) * 0.28, (t - 0.5) * span)
    plank.rotation.x = Math.cos(t * Math.PI) * 0.22
    plank.castShadow = true
    g.add(plank)
  }
  for (const side of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.08, span * 0.92),
      wood
    )
    rail.position.set(side, 0.62, 0)
    g.add(rail)
  }
  return g
}

function buildMill() {
  const g = new THREE.Group()
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.15, 1.15),
    new THREE.MeshStandardMaterial({ color: '#f3e6d4', roughness: 0.84 })
  )
  base.position.y = 0.72
  base.castShadow = true
  const roof = roofMesh()
  roof.position.y = 1.35
  roof.scale.setScalar(0.9)
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.06, 6, 16),
    new THREE.MeshStandardMaterial({ color: '#c9854a', roughness: 0.55 })
  )
  wheel.name = 'wheel'
  wheel.position.set(0.95, 0.55, 0)
  const paddle = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.8, 0.08),
    wheel.material
  )
  wheel.add(paddle)
  g.add(base, roof, wheel)
  return g
}

import * as T from 'three'
import { BLOCK } from './mesh.js'

function noise(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// Generate a seamless patch of grass with one texel per bit and soft distant mips.
function grass() {
  const rand = noise(1741)
  const n = BLOCK * 16,
    pixels = new Uint8Array(n * n * 4)
  const fields = [2, 5, 16, 32, 96].map((size) => {
    const a = Float32Array.from({ length: size * size }, () => rand() - 0.5)
    const at = (x, z) => a[(x % size) + (z % size) * size]
    return (x, z) => {
      const u = (x * size) / n,
        v = (z * size) / n,
        i = Math.floor(u),
        j = Math.floor(v)
      const t = u - i,
        s = v - j
      return (
        (at(i, j) * (1 - t) + at(i + 1, j) * t) * (1 - s) +
        (at(i, j + 1) * (1 - t) + at(i + 1, j + 1) * t) * s
      )
    }
  })
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const [a, b, c, d, e] = fields.map((f) => f(x, z))
      const patch = 24 * a + 30 * b + 16 * c
      const value = 12 * d + 24 * e + 32 * (rand() - 0.5)
      const accent = rand() < 0.035 ? 15 : 0
      const i = (x + n * z) * 4
      pixels[i] = 113 + patch + value + accent
      pixels[i + 1] = 171 + 0.65 * patch + 0.85 * value + accent
      pixels[i + 2] = 69 - 0.23 * patch + 0.6 * value
      pixels[i + 3] = 255
    }
  const map = new T.DataTexture(pixels, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.NearestFilter
  map.minFilter = T.NearestMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(96, 96)
  map.needsUpdate = true
  const floor = new T.Mesh(
    new T.PlaneGeometry(96 * n, 96 * n),
    new T.MeshLambertMaterial({ map }),
  )
  floor.name = 'Grass ground'
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  return floor
}

// A two-meter repeat puts each dark boundary on a block edge. The
// lighter subdivisions mark individual studs without changing the floor.
export const STUDS_PER_METER = 4
export const BITS_PER_STUD = BLOCK / STUDS_PER_METER
function baseplate(width) {
  const resolution = 64,
    block = resolution * STUDS_PER_METER,
    n = 2 * block
  const pixels = new Uint8Array(n * n * 4)
  const edge = (v, period) => Math.min(v % period, period - (v % period))
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i + 0.5,
        z = j + 0.5
      const light = x < block === z < block
      const major = Math.min(edge(x, block), edge(z, block))
      const minor = Math.min(edge(x, resolution), edge(z, resolution))
      const border = 1 - T.MathUtils.smoothstep(major, 1, 2.5)
      const line = 1 - T.MathUtils.smoothstep(minor, 0.5, 2)
      const tone = T.MathUtils.lerp((light ? 124 : 95) - line * 14, 51, border)
      const offset = (j * n + i) * 4
      pixels[offset] = tone
      pixels[offset + 1] = tone + 14
      pixels[offset + 2] = tone + 35
      pixels[offset + 3] = 255
    }
  const map = new T.DataTexture(pixels, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = true
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 8
  map.repeat.setScalar(width / (2 * BLOCK))
  // Keep the coordinates around the camera close to zero.
  map.offset.setScalar(-map.repeat.x / 2)
  map.needsUpdate = true
  return new T.MeshLambertMaterial({ map })
}

function sky() {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 eye;
    void main(){
      eye=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec3 eye;
    void main(){
      vec3 d=normalize(eye);
      vec3 horizon=vec3(.787,.903,.985);
      vec3 blue=mix(horizon,vec3(.335,.643,.966),smoothstep(-.065,.36,d.y));
      blue=mix(blue,vec3(.165,.443,.885),smoothstep(.25,1.,d.y));
      vec3 sun=normalize(vec3(-.38,1.,.27));
      vec3 east=normalize(cross(sun,vec3(0.,0.,1.)));
      vec3 north=cross(east,sun);
      float r=max(abs(dot(d,east)),abs(dot(d,north)));
      float glow=max(0.,dot(d,sun));
      blue+=vec3(.41,.27,.11)*pow(glow,32.);
      blue+=vec3(.19,.15,.08)*pow(glow,180.);
      if(glow>.9){
        if(r<.115)blue+=vec3(.12,.09,.035);
        if(r<.083)blue=vec3(1.,.995,.9);
      }
      gl_FragColor=vec4(blue,1.);
    }`,
  })
  const mesh = new T.Mesh(new T.BoxGeometry(30000, 30000, 30000), material)
  mesh.name = 'Noon sky'
  mesh.renderOrder = -20
  return mesh
}

export class Daylight extends T.Group {
  constructor() {
    super()
    this.gridToWorld = new T.Matrix4()
    this.worldToGrid = new T.Matrix4()
    this.floor = grass()
    this.sky = sky()
    this.add(this.floor, this.sky)
    this.fog = new T.Fog(0xc9e6fb, 20 * BLOCK, 146 * BLOCK)
  }
  setBaseplate(enabled) {
    if (!!enabled === !!this.onPlate) return
    this.onPlate = !!enabled
    if (enabled) {
      this.defaultMaterial = this.floor.material
      this.defaultName = this.floor.name
      this.defaultGeometry = this.floor.geometry
      const width = this.defaultGeometry.parameters.width
      // Shorter triangles keep fine grid lines stable at grazing angles.
      this.plateGeometry ??= new T.PlaneGeometry(width, width, 16, 16)
      this.floor.geometry = this.plateGeometry
      this.plateMaterial ??= baseplate(width)
      this.floor.material = this.plateMaterial
      this.floor.name = 'Checker baseplate'
    } else {
      this.floor.geometry = this.defaultGeometry
      this.floor.material = this.defaultMaterial
      this.floor.name = this.defaultName
    }
  }
  follow(camera, frame = null) {
    const p = camera.position
    this.sky.position.copy(p)
    const tile = 16 * BLOCK
    const m = this.onPlate && frame?.elements
    // Use a horizontal mesh axis even when a group lies on its side.
    const column = m && Math.abs(m[1]) > 0.5 ? 8 : 0
    const yaw = m ? Math.atan2(-m[column + 2], m[column]) : 0
    const grid = this.gridToWorld.makeRotationY(yaw)
    if (m) grid.setPosition(m[12], 0, m[14])
    this.worldToGrid.copy(grid).invert()
    const center = this.floor.position.copy(p).applyMatrix4(this.worldToGrid)
    center
      .set(
        Math.round(center.x / tile) * tile,
        0,
        Math.round(center.z / tile) * tile,
      )
      .applyMatrix4(grid)
    this.floor.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ')
    this.floor.visible = p.y > 0
    this.floor.updateMatrixWorld()
  }
}

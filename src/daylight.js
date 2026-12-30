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

// One exported meter spans a block. Render the studs on the existing
// y=0 plane so aiming and snapping stay exact, including at long distances.
export const STUDS_PER_METER = 4
export const BITS_PER_STUD = BLOCK / STUDS_PER_METER
function baseplate(width) {
  const resolution = 64,
    studs = 2 * STUDS_PER_METER,
    n = studs * resolution
  const pixels = new Uint8Array(n * n * 4)
  const smooth = T.MathUtils.smoothstep
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / resolution,
        v = (j + 0.5) / resolution
      const x = (u % 1) - 0.5,
        y = (v % 1) - 0.5
      const edge = Math.max(Math.abs(x), Math.abs(y))
      const bevel =
        smooth(edge, 0.275, 0.315) * (1 - smooth(edge, 0.315, 0.345))
      const light = (Math.abs(x) > Math.abs(y) ? -x : y) * 3
      const shadow = Math.max(Math.abs(x - 0.032), Math.abs(y + 0.042))
      const tint =
        (Math.floor(u / STUDS_PER_METER) + Math.floor(v / STUDS_PER_METER)) % 2
      const value =
        151 +
        8 * tint +
        12 * (1 - smooth(edge, 0.28, 0.345)) +
        37 * bevel * light -
        38 * (1 - smooth(shadow, 0.33, 0.38)) * smooth(edge, 0.3, 0.35)
      const offset = (j * n + i) * 4
      pixels[offset] = value
      pixels[offset + 1] = value + 3
      pixels[offset + 2] = value + 7
      pixels[offset + 3] = 255
    }
  const map = new T.DataTexture(pixels, n, n)
  map.colorSpace = T.SRGBColorSpace
  map.generateMipmaps = true
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.repeat.setScalar(width / (studs * BITS_PER_STUD))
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
      this.plateMaterial ??= baseplate(this.floor.geometry.parameters.width)
      this.floor.material = this.plateMaterial
      this.floor.name = 'Studded baseplate'
    } else {
      this.floor.material = this.defaultMaterial
      this.floor.name = this.defaultName
    }
  }
  follow(camera) {
    const p = camera.position
    this.sky.position.copy(p)
    const tile = 16 * BLOCK
    this.floor.position.set(
      Math.round(p.x / tile) * tile,
      0,
      Math.round(p.z / tile) * tile,
    )
    this.floor.visible = p.y > 0
    this.floor.updateMatrixWorld()
  }
}

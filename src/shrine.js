import { key } from './mesh.js'
import { group, upgradeCoordinates } from './project.js'

export function shrine() {
  const groups = []
  let bits,
    seed = 471
  const rand = (n) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n)
  const pick = (list) => list[rand(list.length)]
  function begin(name, pivot) {
    bits = new Map()
    groups.push(group(name, bits, pivot))
  }
  function box(x, y, z, w, h, d, c) {
    for (let i = x; i < x + w; i++)
      for (let j = y; j < y + h; j++)
        for (let k = z; k < z + d; k++) bits.set(key(i, j, k), c)
  }
  function slab(x, y, z, w, h, d, c) {
    box(x - Math.floor(w / 2), y, z - Math.floor(d / 2), w, h, d, c)
  }
  const grass = [0x83b849, 0x95c74f, 0x74ae49, 0x89bd48, 0xa3cb56]
  const earth = [0x815045, 0x945339, 0x633d39, 0x754339, 0x995a42]
  const stone = [0x4a4b61, 0x626073, 0x3e4257, 0x72697b, 0x575369]
  const moss = [0x518941, 0x649537, 0x80ab36]
  const pink = [0xff96bf, 0xf87ba9, 0xffacc9, 0xffbed3, 0xff92b4]
  begin('Island', [0, 0, 0])
  const top = []
  for (let x = -48; x < 48; x += 4)
    for (let z = -28; z < 28; z += 4) {
      const u = (x + 2) / 48,
        v = (z + 2) / 28
      const edge = u ** 4 + v ** 4
      if (edge > 1.01 + rand(12) * 0.01) continue
      const y =
        (z < -12 ? 4 : z < 0 ? 2 : 0) + (Math.abs(x) > 29 && z < 12 ? 3 : 0)
      const bottom =
        -6 - rand(3) * 2 - 2 * Math.floor((1 - Math.min(edge, 1)) * 4)
      box(x, bottom, z, 4, -4 - bottom, 4, pick(stone))
      box(x, -5 - rand(3), z, 4, 5, 4, pick(earth))
      box(x, -2, z, 4, y + 1, 4, pick(earth))
      box(x, y - 2 - rand(2), z, 4, 2, 4, pick(moss))
      box(x, y - 2, z, 4, 2, 4, pick(grass))
      top.push([x, y, z])
      if (edge > 0.52 && rand(3) === 0) {
        const h = rand(7) + 3
        box(x + 1, y - h, z + 3, 2, h, 2, pick(moss))
        box(x + 1, y - h - 2, z + 3, 1, 2, 1, 0x519553)
      }
    }
  for (const [x, y, z] of top) {
    if (Math.abs(x - 4) < 10 || (x >= 16 && x < 28 && z >= 0)) continue
    if (rand(4) === 0) slab(x + 2, y, z + 2, 4, 2, 4, pick(moss))
    if (rand(3) === 0) {
      for (let i = 0; i < 4; i++)
        box(
          x + rand(4),
          y,
          z + rand(4),
          1,
          1 + rand(4),
          1,
          pick([0x72ae45, 0xb7d941, 0x489444]),
        )
    }
    if (!rand(6)) {
      box(x + 1, y, z + 1, 1, 3, 1, 0x42844b)
      slab(x + 1, y + 3, z + 1, 2, 2, 2, pick([0xffdf5d, 0xfff7d8, 0xff7397]))
    }
  }
  for (const [x, y, z, r] of [
    [32, 5, -6, 9],
    [28, 2, -13, 7],
    [-34, 3, 3, 7],
    [-21, 0, 16, 5],
    [-14, 0, 17, 4],
    [32, 0, 11, 5],
    [13, 4, -19, 6],
  ]) {
    slab(x, y, z, r, r - 2, r, pick(stone))
    slab(x, y + r - 2, z, r - 2, 2, r - 2, pick(stone))
    slab(x - 1, y + r, z, r - 3, 1, r - 3, pick(moss))
  }
  // Rounded, stepped banks and low foliage.
  function bush(x, y, z, r) {
    for (let a = -r; a <= r; a += 2)
      for (let b = -r; b <= r; b += 2) {
        const h = Math.round(r - Math.hypot(a, b) * 0.88) + rand(3)
        if (h <= 0) continue
        box(x + a, y, z + b, 2, h, 2, pick([0x2d7150, 0x46884a, 0x569344]))
        box(
          x + a,
          y + h,
          z + b,
          2,
          2,
          2,
          pick([0x7fbd3c, 0x5fad40, 0x92ce4c, 0x83c84d]),
        )
      }
  }
  bush(-36, 0, 13, 6)
  bush(-23, 0, 9, 5)
  bush(38, 1, 13, 6)
  bush(27, 2, -3, 5)
  bush(-16, 3, -18, 7)
  bush(6, 3, -22, 6)
  begin('Stone path', [4, 0, 0])
  for (let i = 0; i < 13; i++) {
    const z = 24 - i * 4,
      y = Math.max(0, Math.min(4, i - 3))
    const w = rand(6) + 4
    box(-3, y - 2, z, w, 3, 4, pick([0xb6aca7, 0xc2bcaf, 0xd3cbb8]))
    box(-3 + w, y - 2, z, 14 - w, 3, 4, pick([0xc4bbac, 0xb1a6a6, 0xd0c5b5]))
    for (const x of [-5, 11]) box(x, y - 2, z, 2, 4, 4, pick(stone))
  }
  begin('Waterfall', [23, 0, 13])
  const water = [0x4ee2f0, 0x33ccd9, 0x41b9e1, 0x43d6eb, 0x269ed4]
  for (let x = 17; x < 29; x += 2) {
    const h = 10 + rand(10),
      z = 29 + rand(2)
    box(x, 0, 1, 2, 1, z - 1, pick(water))
    box(x, -h, 28, 2, h + 1, z - 27, pick(water))
    box(x, -2 - rand(6), z, 1, rand(3) + 1, 1, 0xa1fbff)
    box(x, 1, rand(16) + 10, 2, 1, rand(4) + 1, 0xaffbff)
    box(x, -h - 3 - rand(4), 29, 1, 2, 1, pick(water))
  }
  for (let i = 0; i < 3; i++) slab(22, 1, 5 + i * 7, 6, 1, 4, 0x898696)
  function lantern(x, y, z, name) {
    begin(name, [x, y, z])
    const ink = 0x343244
    slab(x, y, z, 7, 2, 7, 0x686176)
    slab(x, y + 2, z, 4, 5, 4, 0x827888)
    slab(x, y + 6, z, 7, 1, 7, ink)
    slab(x, y + 7, z, 5, 5, 5, 0xffc15f)
    slab(x, y + 8, z, 5, 3, 5, 0xffed9f)
    for (const dx of [-2, 2])
      for (const dz of [-2, 2]) box(x + dx, y + 7, z + dz, 1, 5, 1, ink)
    slab(x, y + 12, z, 9, 1, 9, ink)
    slab(x, y + 13, z, 7, 1, 7, 0x514962)
    slab(x, y + 14, z, 5, 1, 5, 0x70627a)
    slab(x, y + 15, z, 2, 2, 2, ink)
  }
  lantern(-11, 0, 11, 'West lantern')
  lantern(15, 0, 11, 'East lantern')
  begin('Torii gate', [4, 4, -6])
  const red = 0xe23d27,
    ink = 0x27273b,
    gold = 0xffba48
  for (const x of [-8, 16]) {
    slab(x, 2, -6, 8, 4, 8, 0x676279)
    slab(x, 6, -6, 6, 6, 6, ink)
    slab(x, 12, -6, 6, 1, 6, gold)
    slab(x, 13, -6, 5, 24, 5, red)
    slab(x, 34, -6, 7, 2, 7, 0x9c2422)
    slab(x, 36, -6, 8, 2, 8, ink)
    box(x - 2, 14, -4, 1, 19, 1, 0xfd5a32)
    slab(x, 27, -6, 6, 1, 6, 0xae2c22)
  }
  slab(4, 28, -6, 39, 3, 4, red)
  slab(4, 30, -6, 39, 1, 4, 0xff6237)
  slab(4, 31, -6, 5, 6, 4, 0xa71e20)
  slab(4, 30, -3, 5, 7, 2, gold)
  slab(4, 31, -2, 3, 5, 1, ink)
  box(4, 32, -1, 1, 3, 1, gold)
  slab(4, 38, -6, 44, 3, 7, red)
  slab(4, 41, -6, 46, 1, 8, 0xff933c)
  slab(4, 42, -6, 50, 3, 10, ink)
  slab(4, 45, -6, 48, 1, 8, 0x494860)
  for (let i = 0; i < 3; i++)
    for (const sign of [-1, 1]) {
      const x = 4 + sign * (17 + i * 4)
      slab(x, 39 + i, -6, 5, 3, 7, red)
      slab(x, 42 + i, -6, 5, 1, 8, gold)
      slab(x, 43 + i, -6, 5, 3, 10, ink)
      slab(x, 46 + i, -6, 5, 1, 9, 0x494860)
    }
  for (let i = -10; i <= 10; i++) {
    const y = 25 + Math.floor((i * i) / 35)
    box(4 + i, y, -3, 1, 1, 1, 0xe8b55b)
    if (i % 4 === 0) {
      box(4 + i, y - 2, -3, 1, 2, 1, 0xfffce4)
      box(5 + i, y - 4, -3, 1, 2, 1, 0xfffce4)
    }
  }
  begin('Cherry tree', [-35, 2, -4])
  const trunk = [0x63363d, 0x472638, 0x70373b, 0x542d3c]
  slab(-35, 0, -3, 10, 6, 10, trunk[1])
  slab(-35, 6, -3, 7, 12, 7, trunk[0])
  slab(-37, 14, -3, 7, 11, 7, trunk[3])
  for (const [x, y, z] of [
    [-51, 31, 4],
    [-45, 40, -6],
    [-34, 45, -7],
    [-30, 34, 6],
    [-24, 39, -16],
    [-49, 30, -15],
    [-39, 39, 3],
  ]) {
    for (let i = 0; i < 10; i++) {
      const w = i < 5 ? 5 : 3
      slab(
        Math.round(-37 + ((x + 37) * i) / 10),
        Math.round(18 + ((y - 18) * i) / 10),
        Math.round(-3 + ((z + 3) * i) / 10),
        w,
        5,
        w,
        pick(trunk),
      )
    }
    for (let a = -4; a <= 4; a++)
      for (let b = -3; b <= 3; b++) {
        const r = (a / 4) ** 2 + (b / 3) ** 2
        if (r > 1.05 + rand(3) / 10) continue
        const h = Math.round((1 - r) * 7) + rand(3)
        const low = y - rand(5)
        box(
          x + a * 3,
          low,
          z + b * 3,
          3,
          y + h - low + 2,
          3,
          pick([0xe4548b, 0xe84b84, 0xf1699d, 0xd94d80]),
        )
        box(x + a * 3, y + h - 2, z + b * 3, 3, 5, 3, pick(pink))
        if (rand(7) === 0)
          box(x + a * 3, low - rand(5) - 1, z + b * 3, 2, 6, 2, pick(pink))
      }
  }
  for (let i = 0; i < 65; i++) {
    const x = rand(48) - 57,
      z = rand(37) - 10
    if (i < 28) box(x, 6 + rand(28), z, 1 + rand(2), 1, 1, pick(pink))
    else if (Math.abs(x) < 39 && z >= 12) box(x, 0, z, 2, 1, 1, pick(pink))
  }
  begin('Mountain pine', [37, 5, -11])
  const pine = (x, y, z, r) => {
    for (let a = -r; a <= r; a += 2)
      for (let b = -r; b <= r; b += 2) {
        const d = Math.sqrt(a * a + b * b)
        if (d > r + rand(3)) continue
        const h = Math.round((r - d) * 0.55) + rand(2)
        box(
          x + a,
          y - rand(2),
          z + b,
          2,
          3 + h,
          2,
          pick([0x22534b, 0x245746, 0x25604a]),
        )
        box(
          x + a,
          y + 1 + h,
          z + b,
          2,
          2,
          2,
          pick([0x368555, 0x429357, 0x68ae50, 0x4d9c52]),
        )
      }
  }
  slab(37, 4, -11, 5, 13, 5, 0x61383a)
  slab(35, 14, -11, 4, 8, 4, 0x76443b)
  slab(34, 20, -11, 3, 8, 3, 0x583238)
  slab(41, 15, -11, 10, 3, 3, 0x694035)
  slab(30, 20, -9, 10, 3, 3, 0x694035)
  pine(44, 17, -11, 7)
  pine(27, 21, -9, 6)
  pine(35, 26, -11, 8)
  // Leave the ground plane below the hanging rock and water.
  for (const g of groups) g.position = [g.pivot[0], g.pivot[1] + 25, g.pivot[2]]
  // Avoid coplanar surfaces between the path, tree, gate and landscape.
  const occupied = new Set()
  for (const g of [...groups].reverse())
    for (const k of g.bits.keys()) {
      if (occupied.has(k)) g.bits.delete(k)
      else occupied.add(k)
    }
  for (const g of groups) upgradeCoordinates(g)
  return { name: 'Sakura Shrine', groups }
}

// Store serialized projects instead of structured-cloning Maps. The extra
// cuts property on a voxel Map otherwise disappears during cloning.
async function library(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('voxel.presets', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('entries', {
        keyPath: 'id',
        autoIncrement: true,
      })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('entries', mode)
      const request = operation(tx.objectStore('entries'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export const listPresets = () => library('readonly', (store) => store.getAll())
export const deletePreset = (id) =>
  library('readwrite', (store) => store.delete(id))

export function uniquePresetName(name, names) {
  const taken = new Set(names.map((n) => n.trim().toLowerCase()))
  const base = name.trim()
  if (!taken.has(base.toLowerCase())) return base
  const stem = base.replace(/\s+\(\d+\)$/, '')
  for (let n = 1; ; n++) {
    const suffix = ' (' + n + ')'
    const candidate = stem.slice(0, 100 - suffix.length).trimEnd() + suffix
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

// Recheck names in the write transaction so two tabs cannot claim the
// same suffix. Walk the cursor to avoid retaining all the serialized models.
async function withName(name, id, write) {
  let chosen, current
  await library(write ? 'readwrite' : 'readonly', (store) => {
    const names = []
    const request = store.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        if (cursor.key === id) current = cursor.value
        else names.push(cursor.value.name)
        cursor.continue()
        return
      }
      chosen = uniquePresetName(name, names)
      if (id == null || current) write?.(store, chosen, current)
    }
    return request
  })
  if (id != null && !current) throw Error('This preset was deleted.')
  return chosen
}

export const suggestedPresetName = (name) => withName(name)
export const addPreset = (entry) =>
  withName(entry.name, null, (store, name) => store.add({ ...entry, name }))
export const renamePreset = (id, name) =>
  withName(name, id, (store, chosen, entry) =>
    store.put({ ...entry, name: chosen }),
  )

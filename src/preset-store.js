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
export const addPreset = (entry) =>
  library('readwrite', (store) => store.add(entry))
export const deletePreset = (id) =>
  library('readwrite', (store) => store.delete(id))
export function renamePreset(id, name) {
  return library('readwrite', (store) => {
    const request = store.get(id)
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, name })
    }
    return request
  })
}

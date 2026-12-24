// アップロードした家は、このブラウザの中（IndexedDB）にだけ保存する。番地ごとに1軒
const open = () => new Promise((ok, ng) => {
  const r = indexedDB.open('polytech-bunjo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('houses', {keyPath: 'lot'});
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ng(r.error);
});
async function run(mode, op) {
  const db = await open();
  return new Promise((ok, ng) => {
    const t = db.transaction('houses', mode), r = op(t.objectStore('houses'));
    t.oncomplete = () => { db.close(); ok(r.result); };
    t.onerror = t.onabort = () => { db.close(); ng(t.error); };
  });
}
export const listHouses = () => run('readonly', s => s.getAll());
export const saveHouse = house => run('readwrite', s => s.put(house));
export const removeHouse = lot => run('readwrite', s => s.delete(lot));

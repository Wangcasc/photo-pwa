(function () {
  'use strict';

  const native = Boolean(window.webkit?.messageHandlers?.photoArchive);
  const folderSupported = !native && typeof window.showDirectoryPicker === 'function';
  let profileId = 'default';
  const profileKey = key => profileId === 'default' ? key : 'profile:' + profileId + ':' + key;
  const receiptKey = id => profileKey('folder-receipt:' + id);
  const replies = new Map();
  let requestNumber = 0;
  window.archiveNativeReply = (reply) => {
    const callback = replies.get(reply.id);
    if (!callback) return;
    replies.delete(reply.id);
    if (reply.error) callback.reject(new Error(reply.error));
    else callback.resolve(reply.value);
  };
  const bridge = (action, payload = {}) => new Promise((resolve, reject) => {
    const id = String(++requestNumber);
    replies.set(id, {resolve, reject});
    try {
      window.webkit.messageHandlers.photoArchive.postMessage({id, action, payload: {...payload, profileId}});
    } catch (error) {
      replies.delete(id);
      reject(error);
    }
  });

  const demoRows = [
    ['2026-11-21', 'alpine', '雪线之上'], ['2026-11-21', 'lake', '山间水屋'],
    ['2026-11-16', 'woods', '沿湖而行'], ['2026-11-06', 'rocks', '落日余晖'],
    ['2026-10-18', 'cedar', '林间小径'], ['2026-06-19', 'shore', '海湾'],
    ['2025-10-08', 'shore', '海湾'], ['2025-10-08', 'waves', '潮汐'],
    ['2025-09-26', 'slope', '暮色海滩'], ['2025-06-02', 'coast', '海边日落'],
    ['2025-01-14', 'dunes', '红色峡谷'],
    ['2024-08-26', 'cedar', '林间小径'], ['2024-08-26', 'woods', '沿湖而行'],
    ['2024-07-18', 'lake', '山间水屋'], ['2024-01-28', 'peaks', '穿过峡谷'],
    ['2023-10-13', 'dunes', '红色峡谷'], ['2023-10-13', 'road', '峡谷公路'],
    ['2023-04-02', 'rocks', '落日余晖']
  ];
  const samples = demoRows.map(([date, file, name], index) => ({
    id: 'demo-' + index, date, url: './photos/' + file + '.jpg', name,
    source: 'demo', bytes: 800_000 + (index * 217_083) % 5_400_000
  }));
  const dateKey = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
  const monthKey = (year, month) => String(year) + '-' + String(month).padStart(2, '0');
  const dateLabel = key => key === 'undated' ? '日期未知'
    : key.split('-').map((unit, index) => Number(unit) + ['年', '月', '日'][index]).join('');
  const formatBytes = (bytes) => {
    if (!bytes) return '0 MB';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const unit = Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3));
    return new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 1})
      .format(bytes / 1000 ** unit) + ' ' + units[unit];
  };
  const uuid = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  };
  const summarize = photos => photos.reduce((sum, photo) => ({
    count: sum.count + 1, bytes: sum.bytes + (photo.bytes ?? 0),
    unknown: sum.unknown + Number(photo.bytes == null)
  }), {count: 0, bytes: 0, unknown: 0});

  let database;
  function openDatabase() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('photo-archive', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('state');
        for (const name of ['photos', 'media']) db.createObjectStore(name, {keyPath: 'id'});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }
  const resultOf = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function transact(names, mode, write) {
    const transaction = (await openDatabase()).transaction(names, mode);
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('本机相册写入中断'));
      try {
        write(transaction);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  }
  let previousState = {};
  async function loadProfiles() {
    if (native) return bridge('loadProfiles');
    const db = await openDatabase();
    return resultOf(db.transaction('state').objectStore('state').get('profiles'));
  }
  async function saveProfiles(profiles) {
    if (native) return bridge('saveProfiles', {profiles});
    return transact(['state'], 'readwrite', transaction => transaction.objectStore('state').put(profiles, 'profiles'));
  }
  function useProfile(id) {
    profileId = id;
    previousState = {};
    folderTarget = undefined;
    folderEntries.clear();
    for (const {url} of objectUrls.values()) URL.revokeObjectURL(url);
    objectUrls.clear();
  }
  async function loadState() {
    if (native) return await bridge('loadState') || {};
    const db = await openDatabase();
    previousState = await resultOf(db.transaction('state').objectStore('state').get(profileKey('archive'))) || {};
    return previousState;
  }
  function mergeState(current, next, removed) {
    const merged = {...current};
    delete merged.syncToken;
    delete merged.synced;
    for (const key of Object.keys(next)) {
      if (key !== 'cleanProgress' && JSON.stringify(next[key]) !== JSON.stringify(previousState[key])) merged[key] = next[key];
    }
    merged.cleanProgress = {...current.cleanProgress};
    for (const [key, position] of Object.entries(next.cleanProgress || {})) {
      if (!merged.cleanProgress[key] || merged.cleanProgress[key].updated <= position.updated) merged.cleanProgress[key] = position;
    }
    const oldPending = new Set(previousState.pending || []);
    const newPending = new Set(next.pending);
    const deleted = new Set([...(current.demoHidden || []), ...removed]);
    merged.pending = [...new Set([...(current.pending || []), ...next.pending.filter(id => !oldPending.has(id))])]
      .filter(id => !deleted.has(id) && (!oldPending.has(id) || newPending.has(id)));
    merged.demoHidden = [...new Set([...(current.demoHidden || []), ...next.demoHidden])];
    merged.events = [...new Map([...(current.events || []), ...next.events].map(event => [event.id, event])).values()];
    return merged;
  }
  function saveState(state, removeIds = [], event = null) {
    if (native) return bridge('saveState', {state});
    const deleteCopies = event?.source === 'local';
    const stores = deleteCopies ? ['state', 'photos', 'media'] : ['state'];
    let committed;
    let conflict;
    return transact(stores, 'readwrite', transaction => {
      const settings = transaction.objectStore('state');
      const key = profileKey('archive');
      const read = settings.get(key);
      const abort = () => {
        conflict = new Error('部分照片已在另一页面中整理，请复核后重试。');
        transaction.abort();
      };
      read.onsuccess = () => {
        const current = read.result || {};
        const commit = () => {
          committed = mergeState(current, state, removeIds);
          settings.put(committed, key);
          if (event?.source === 'folder') settings.delete(receiptKey(event.id));
        };
        if (event?.source === 'demo' && removeIds.some(id => current.demoHidden?.includes(id))) {
          abort();
          return;
        }
        if (!deleteCopies) {
          commit();
          return;
        }
        const metadata = transaction.objectStore('photos');
        const media = transaction.objectStore('media');
        let remaining = removeIds.length;
        for (const id of removeIds) {
          const check = metadata.getKey(id);
          check.onsuccess = () => {
            if (!check.result) {
              abort();
              return;
            }
            metadata.delete(id);
            media.delete(id);
            if (--remaining === 0) commit();
          };
        }
      };
    }).catch(error => {
      throw conflict || error;
    }).then(() => {
      previousState = event ? committed : state;
      return committed;
    });
  }
  async function list() {
    if (native) return bridge('list');
    const db = await openDatabase();
    const photos = await resultOf(db.transaction('photos').objectStore('photos').getAll());
    return {access: 'browser', photos: photos.filter(photo => (photo.profileId || 'default') === profileId)};
  }
  function photoId(file) {
    return profileKey('local-' + JSON.stringify([file.webkitRelativePath || file.name, file.size, file.lastModified]));
  }
  const photoName = name => /\.(heic|heif|jpe?g|png|webp|gif|avif|bmp|tiff?|dng|jxl)$/i.test(name);
  const videoName = name => /\.(mov|mp4|m4v|webm|ogv|avi|mkv|3gp)$/i.test(name);
  const isVideo = file => file.type.startsWith('video/') || videoName(file.name);
  const modifiedDate = file => {
    const date = new Date(file.lastModified);
    return isNaN(date) ? 'undated' : dateKey(date);
  };
  async function photoDate(file) {
    const tags = await window.exifr.parse(file, ['DateTimeOriginal', 'CreateDate']).catch(() => null);
    const captured = tags?.DateTimeOriginal || tags?.CreateDate;
    const date = captured instanceof Date && !isNaN(captured) ? captured : new Date(file.lastModified);
    return isNaN(date) ? 'undated' : dateKey(date);
  }
  async function thumbnail(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      return await drawThumbnail(bitmap, bitmap.width, bitmap.height);
    } catch {
      return null;
    } finally {
      bitmap?.close();
    }
  }
  function drawThumbnail(source, width, height) {
    const scale = Math.min(1, 480 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .78));
  }
  async function videoPreview(file) {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    try {
      const ready = await new Promise(resolve => {
        const done = value => { clearTimeout(timer); resolve(value); };
        const timer = setTimeout(() => done(false), 4500);
        video.preload = 'auto';
        video.muted = true;
        video.onloadeddata = () => done(true);
        video.onerror = () => done(false);
        video.src = url;
      });
      const dimensions = video.videoWidth && video.videoHeight ? {width: video.videoWidth, height: video.videoHeight} : {};
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      return {...dimensions, duration, thumb: ready && video.videoWidth ? await drawThumbnail(video, video.videoWidth, video.videoHeight) : null};
    } catch {
      return {thumb: null};
    } finally {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }
  async function importPhotos(files, existing) {
    const seen = new Set(existing.map(photo => photo.id));
    const items = [];
    for (const file of files) {
      const id = photoId(file);
      if (seen.has(id) || !file.size || !(file.type.startsWith('image/') || photoName(file.name) || isVideo(file))) continue;
      seen.add(id);
      items.push({file, id});
    }
    let count = 0;
    // Commit small batches so originals and metadata are written together.
    for (let index = 0; index < items.length; index += 6) {
      const batch = await Promise.all(items.slice(index, index + 6).map(async ({file, id}) => {
        const info = {id, source: 'local', profileId, name: file.webkitRelativePath || file.name, bytes: file.size};
        if (isVideo(file)) {
          const {thumb, ...details} = await videoPreview(file);
          return {photo: {...info, ...details, date: modifiedDate(file), kind: 'video'}, media: {id, file, thumb}};
        }
        const [date, thumb] = await Promise.all([photoDate(file), thumbnail(file)]);
        return {
          photo: {...info, date},
          media: {id, file, thumb}
        };
      }));
      await transact(['photos', 'media'], 'readwrite', transaction => {
        for (const entry of batch) {
          transaction.objectStore('photos').put(entry.photo);
          transaction.objectStore('media').put(entry.media);
        }
      });
      count += batch.length;
    }
    return count;
  }

  let folderTarget;
  let folderEntries = new Map();
  const folderLock = callback => navigator.locks ? navigator.locks.request('photo-archive-folder', callback) : callback();

  async function readFolderTarget() {
    if (!folderSupported) return null;
    if (folderTarget) return folderTarget;
    const db = await openDatabase();
    folderTarget = await resultOf(db.transaction('state').objectStore('state').get(profileKey('folder-target')));
    return folderTarget;
  }
  async function chooseFolder() {
    const handle = await window.showDirectoryPicker({id: 'photo-archive-target', mode: 'readwrite'});
    const last = await readFolderTarget();
    const sameFolder = last && await last.handle.isSameEntry(handle);
    const target = {id: sameFolder ? last.id : uuid(), handle};
    try {
      await transact(['state'], 'readwrite', transaction => transaction.objectStore('state').put(target, profileKey('folder-target')));
    } catch {
      // A browser that disallows storing handles can still use this selection for the session.
    }
    if (!sameFolder) {
      invalidatePhotos([...folderEntries.keys()]);
      folderEntries.clear();
    }
    folderTarget = target;
    return folderInfo();
  }
  async function folderInfo() {
    const target = await readFolderTarget();
    if (!target) return null;
    const access = await target.handle.queryPermission({mode: 'read'});
    return {id: target.id, name: target.handle.name, access, photos: [], skipped: 0};
  }
  async function scanFolder() {
    const target = await readFolderTarget();
    if (!target) return null;
    const {id, handle} = target;
    const info = await folderInfo();
    if (info.access !== 'granted') {
      invalidatePhotos([...folderEntries.keys()]);
      folderEntries.clear();
      return info;
    }
    const next = new Map();
    const directories = [[handle, '']];
    let skipped = 0;
    let batch = [];
    const collect = async () => {
      const rows = await Promise.all(batch.map(async row => {
        try {
          const file = await row.handle.getFile();
          if (!file.size) return null;
          const fileId = 'folder-' + JSON.stringify([id, row.path, file.size, file.lastModified]);
          const cached = folderEntries.get(fileId);
          const video = isVideo(file);
          const photo = cached?.photo || {id: fileId, source: 'folder', date: video ? modifiedDate(file) : await photoDate(file),
            kind: video ? 'video' : 'photo', name: row.path, bytes: file.size};
          return {...row, photo, targetId: id, modified: file.lastModified};
        } catch {
          skipped++;
          return null;
        }
      }));
      for (const row of rows) if (row) next.set(row.photo.id, row);
      batch = [];
    };
    while (directories.length) {
      const [parent, prefix] = directories.pop();
      try {
        for await (const [name, child] of parent.entries()) {
          if (child.kind === 'directory') directories.push([child, prefix + name + '/']);
          else if (photoName(name) || videoName(name)) batch.push({parent, handle: child, path: prefix + name});
          if (batch.length >= 8) await collect();
        }
      } catch (error) {
        if (parent === handle) throw error;
        skipped++;
      }
    }
    if (batch.length) await collect();
    invalidatePhotos([...folderEntries.keys()].filter(key => !next.has(key)));
    folderEntries = next;
    return {...info, photos: [...next.values()].map(row => row.photo), skipped};
  }
  async function requestFolderRead() {
    const target = await readFolderTarget();
    if (target) await target.handle.requestPermission({mode: 'read'});
    return scanFolder();
  }
  async function removeFromFolder(items, event) {
    const target = folderTarget;
    if (!target || await target.handle.requestPermission({mode: 'readwrite'}) !== 'granted') {
      throw new Error('需要文件夹的写入权限，待删除列表已保留。');
    }
    return folderLock(async () => {
      const ids = [];
      let bytes = 0;
      let receipt;
      for (const photo of items) {
        const entry = folderEntries.get(photo.id);
        if (!entry || entry.targetId !== target.id) continue;
        try {
          const current = await entry.parent.getFileHandle(entry.handle.name);
          if (!(await current.isSameEntry(entry.handle))) continue;
          const file = await current.getFile();
          if (file.size !== photo.bytes || file.lastModified !== entry.modified) continue;
          await entry.parent.removeEntry(current.name);
        } catch {
          continue;
        }
        ids.push(photo.id);
        bytes += photo.bytes;
        receipt = {ids, event: {...event, count: ids.length, bytes, unknown: 0}};
        try {
          await transact(['state'], 'readwrite', transaction =>
            transaction.objectStore('state').put(receipt, receiptKey(event.id)));
        } catch {
          // Stop removing files and give the caller a chance to record completed operations.
          break;
        }
      }
      return receipt || {ids: [], event: null};
    });
  }
  async function folderReceipts() {
    if (!folderSupported) return [];
    return folderLock(async () => {
      const db = await openDatabase();
      const range = IDBKeyRange.bound(receiptKey(''), receiptKey('\uffff'));
      return resultOf(db.transaction('state').objectStore('state').getAll(range));
    });
  }

  const objectUrls = new Map();
  function invalidatePhotos(ids) {
    const invalidate = new Set(ids);
    for (const [key, entry] of objectUrls) {
      if (!invalidate.has(entry.id)) continue;
      URL.revokeObjectURL(entry.url);
      objectUrls.delete(key);
    }
  }
  async function imageUrl(photo, full) {
    if (photo.source === 'demo') return photo.url;
    if (photo.source === 'ios') return 'photoarchive://app/photo?asset=' + encodeURIComponent(photo.id) + '&full=' + Number(full);
    const video = photo.kind === 'video';
    const key = JSON.stringify([photo.id, video ? false : full]);
    const existing = objectUrls.get(key);
    if (existing) {
      objectUrls.delete(key);
      objectUrls.set(key, existing);
      return existing.url;
    }
    let media;
    if (photo.source === 'folder') {
      const handle = folderEntries.get(photo.id)?.handle;
      if (!handle) return '';
      const file = await handle.getFile();
      media = {file, thumb: video ? (await videoPreview(file)).thumb : full ? null : await thumbnail(file)};
    } else {
      const db = await openDatabase();
      media = await resultOf(db.transaction('media').objectStore('media').get(photo.id));
    }
    if (!media) return '';
    if (objectUrls.has(key)) return objectUrls.get(key).url;
    const blob = video ? media.thumb : full ? media.file : media.thumb || media.file;
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    objectUrls.set(key, {id: photo.id, url});
    if (objectUrls.size > 100) {
      const [first, entry] = objectUrls.entries().next().value;
      URL.revokeObjectURL(entry.url);
      objectUrls.delete(first);
    }
    return url;
  }

  async function mediaFile(photo) {
    if (photo.source === 'demo') {
      const response = await fetch(photo.url);
      if (!response.ok) return;
      const image = await response.blob();
      return new File([image], photo.name + '.jpg', {type: image.type});
    }
    if (photo.source === 'folder') return folderEntries.get(photo.id)?.handle.getFile();
    const db = await openDatabase();
    const media = await resultOf(db.transaction('media').objectStore('media').get(photo.id));
    return media?.file;
  }

  window.archiveLibrary = {
    native, bridge, samples, dateKey, dateLabel, monthKey, formatBytes, uuid, summarize,
    list, loadState, saveState, importPhotos, imageUrl, mediaFile, invalidatePhotos,
    folderSupported, chooseFolder, folderInfo, scanFolder, requestFolderRead, removeFromFolder, folderReceipts,
    loadProfiles, saveProfiles, useProfile
  };
})();

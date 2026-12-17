/**
 * SafeJSON Studio — State Management & History Engine
 * Handles immutable original snapshots, undo/redo stacks, active collection
 * detection, field locks, and indentation preservation.
 */
(function (global) {
  'use strict';

  const SafeJSON = (global.SafeJSON = global.SafeJSON || {});

  const MAX_HISTORY = 60;

  function deepClone(value) {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(value);
      } catch (_) {
        // Fallback below
      }
    }
    return JSON.parse(JSON.stringify(value));
  }

  /**
   * Detect original JSON indentation from raw text so exports preserve style.
   */
  function detectFormat(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      return { indent: 2, label: '2 spaces', trailingNewline: true };
    }
    const trailingNewline = rawText.endsWith('\n');
    const lines = rawText.split(/\r?\n/);
    if (lines.length <= 2) {
      return { indent: 0, label: 'Minified (0)', trailingNewline };
    }
    for (let i = 1; i < Math.min(lines.length, 40); i++) {
      const match = lines[i].match(/^([ \t]+)\S/);
      if (match) {
        const ws = match[1];
        if (ws.startsWith('\t')) {
          return { indent: '\t', label: 'Tab', trailingNewline };
        }
        if (ws.length === 4) {
          return { indent: 4, label: '4 spaces', trailingNewline };
        }
        return { indent: ws.length, label: ws.length + ' spaces', trailingNewline };
      }
    }
    return { indent: 2, label: '2 spaces', trailingNewline };
  }

  function isRecordObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * Discover editable collections, including repeated nested arrays such as
   * surahs[].verses, exposed as one flat record list that still writes back
   * to the original paths.
   */
  function discoverCollections(root) {
    const collections = [];

    function addFlattened(arr, parentPath, parentLabel) {
      if (!Array.isArray(arr) || !arr.length) return;
      const sample = [];
      const sampleLimit = Math.min(arr.length, 40);
      for (let i = 0; i < sampleLimit; i++) {
        if (isRecordObject(arr[i])) sample.push(arr[i]);
      }
      if (!sample.length) return;
      const keyHits = {};
      sample.forEach((item) => {
        Object.keys(item).forEach((key) => {
          const child = item[key];
          if (Array.isArray(child) && child.some(isRecordObject)) {
            keyHits[key] = (keyHits[key] || 0) + 1;
          }
        });
      });
      Object.keys(keyHits).forEach((childKey) => {
        if (keyHits[childKey] < Math.max(1, Math.ceil(sample.length * 0.6))) return;
        let count = 0;
        for (let i = 0; i < arr.length; i++) {
          const child = arr[i] && arr[i][childKey];
          if (Array.isArray(child)) count += child.length;
        }
        if (!count) return;
        collections.push({
          path: parentPath.concat('*', childKey),
          label: parentLabel + ' → ' + childKey,
          count: count,
          flatten: { parentPath: parentPath.slice(), childKey: childKey },
          _rows: null,
        });
      });
    }

    function addArray(path, label, arr) {
      collections.push({
        path: path.slice(),
        label: label,
        count: Array.isArray(arr) ? arr.length : 0,
        flatten: null,
        _rows: null,
      });
      addFlattened(arr, path, label);
    }

    if (Array.isArray(root)) {
      addArray([], 'Root Array', root);
      return collections;
    }
    if (root && typeof root === 'object') {
      Object.keys(root).forEach((key) => {
        const val = root[key];
        if (Array.isArray(val)) {
          addArray([key], key, val);
        } else if (isRecordObject(val)) {
          Object.keys(val).forEach((subKey) => {
            if (Array.isArray(val[subKey])) {
              addArray([key, subKey], key + '.' + subKey, val[subKey]);
            }
          });
        }
      });
    }
    return collections;
  }

  function getByPath(obj, pathArr) {
    let curr = obj;
    for (let i = 0; i < pathArr.length; i++) {
      if (curr == null) return undefined;
      curr = curr[pathArr[i]];
    }
    return curr;
  }

  function setByPath(obj, pathArr, value) {
    if (!pathArr.length) return value;
    let curr = obj;
    for (let i = 0; i < pathArr.length - 1; i++) {
      curr = curr[pathArr[i]];
    }
    curr[pathArr[pathArr.length - 1]] = value;
    return obj;
  }

  function deleteByPath(obj, pathArr) {
    if (!pathArr.length) return;
    let curr = obj;
    for (let i = 0; i < pathArr.length - 1; i++) {
      if (curr == null) return;
      curr = curr[pathArr[i]];
    }
    const last = pathArr[pathArr.length - 1];
    if (Array.isArray(curr) && typeof last === 'number') {
      curr.splice(last, 1);
    } else if (curr && typeof curr === 'object') {
      delete curr[last];
    }
  }

  /**
   * Collect all unique object keys across the dataset (for locks, filters, table columns).
   */
  function collectSchemaKeys(data, activeCollection) {
    const keySet = new Set();
    const list = Array.isArray(activeCollection) ? activeCollection : null;

    if (list) {
      const sampleLimit = Math.min(list.length, 500);
      for (let i = 0; i < sampleLimit; i++) {
        const item = list[i];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          Object.keys(item).forEach((k) => keySet.add(k));
        }
      }
    }

    // Also walk up to 4 levels deep to catch metadata/nested keys for Field Lock Manager
    function walk(node, depth) {
      if (depth > 4 || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        const lim = Math.min(node.length, 100);
        for (let i = 0; i < lim; i++) walk(node[i], depth + 1);
      } else {
        Object.keys(node).forEach((k) => {
          keySet.add(k);
          walk(node[k], depth + 1);
        });
      }
    }
    walk(data, 0);
    return Array.from(keySet);
  }

  function formatPath(pathArr) {
    if (!pathArr || !pathArr.length) return '$';
    return pathArr
      .map((seg, idx) => {
        if (typeof seg === 'number') return '[' + seg + ']';
        if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg)) {
          return idx === 0 ? seg : '.' + seg;
        }
        return '["' + String(seg).replace(/"/g, '\\"') + '"]';
      })
      .join('');
  }

  const store = {
    loaded: false,
    fileName: '',
    fileSize: 0,
    format: { indent: 2, label: '2 spaces', trailingNewline: true },
    originalData: null,
    workingData: null,
    collections: [],
    activeCollectionIndex: 0,
    lockedFields: new Set(),
    undoStack: [],
    redoStack: [],
    // View & UI state
    viewMode: 'cards', // 'cards' | 'table' | 'tree'
    page: 1,
    pageSize: 25,
    searchQuery: '',
    searchField: '__all__',
    scopeParentIndex: null,
    visibleColumns: [],
    fontSize: 17,
    theme: 'light',
    allKeys: [],
    collectionKeys: [],
  };

  function getActiveCollectionMeta() {
    if (!store.collections.length) return null;
    return store.collections[store.activeCollectionIndex] || store.collections[0];
  }

  function readCollection(data, col) {
    if (!col) return null;
    if (!col.flatten) return getByPath(data, col.path);
    const parent = getByPath(data, col.flatten.parentPath);
    if (!Array.isArray(parent)) {
      col._rows = [];
      return [];
    }
    const rows = [];
    const out = [];
    for (let i = 0; i < parent.length; i++) {
      const child = parent[i] && parent[i][col.flatten.childKey];
      if (!Array.isArray(child)) continue;
      for (let j = 0; j < child.length; j++) {
        rows.push({ parentIndex: i, childIndex: j });
        out.push(child[j]);
      }
    }
    col._rows = rows;
    return out;
  }

  function refreshCollectionCounts(data) {
    store.collections.forEach((col) => {
      const arr = readCollection(data, col);
      col.count = Array.isArray(arr) ? arr.length : 0;
    });
  }

  function getActiveCollection() {
    if (!store.loaded) return null;
    const col = getActiveCollectionMeta();
    if (!col) return null;
    return readCollection(store.workingData, col);
  }

  function getActiveCollectionPath() {
    const col = getActiveCollectionMeta();
    if (!col) return [];
    return col.path ? col.path.slice() : [];
  }

  function getRecordPath(index) {
    const col = getActiveCollectionMeta();
    if (!col) return [];
    if (!col.flatten) return (col.path || []).concat(index);
    if (!col._rows) readCollection(store.workingData, col);
    const row = col._rows[index];
    if (!row) return col.flatten.parentPath.concat(col.flatten.childKey, index);
    return col.flatten.parentPath.concat(row.parentIndex, col.flatten.childKey, row.childIndex);
  }

  function getRecordContext(index) {
    const col = getActiveCollectionMeta();
    if (!col || !col.flatten) return null;
    if (!col._rows) readCollection(store.workingData, col);
    const row = col._rows[index];
    if (!row) return null;
    const parent = getByPath(store.workingData, col.flatten.parentPath.concat(row.parentIndex));
    if (!isRecordObject(parent)) {
      return { parentIndex: row.parentIndex, childIndex: row.childIndex, surahNo: row.parentIndex + 1, name: '', nameAr: '', nameUr: '' };
    }
    const surahNo =
      parent.surah != null ? parent.surah : parent.surah_no != null ? parent.surah_no : row.parentIndex + 1;
    return {
      parentIndex: row.parentIndex,
      childIndex: row.childIndex,
      surahNo: surahNo,
      name: parent.nameEn || parent.name_en || parent.surah_name_en || parent.name || '',
      nameAr: parent.nameAr || parent.name_ar || parent.surah_name_ar || '',
      nameUr: parent.nameUr || parent.name_ur || parent.surah_name_ur || '',
    };
  }

  function childListForWrite(root, index) {
    const col = getActiveCollectionMeta();
    if (!col.flatten) return { list: getByPath(root, col.path), index: index };
    if (!col._rows) readCollection(store.workingData, col);
    const row = col._rows[index];
    const list = getByPath(root, col.flatten.parentPath.concat(row.parentIndex, col.flatten.childKey));
    return { list: list, index: row.childIndex };
  }

  function replaceRecord(root, index, value) {
    const target = childListForWrite(root, index);
    target.list[target.index] = value;
  }

  function deleteRecord(root, index) {
    const target = childListForWrite(root, index);
    target.list.splice(target.index, 1);
  }

  function duplicateRecord(root, index) {
    const target = childListForWrite(root, index);
    target.list.splice(target.index + 1, 0, deepClone(target.list[target.index]));
  }

  function appendRecord(root, value) {
    const col = getActiveCollectionMeta();
    if (!col.flatten) {
      getByPath(root, col.path).push(value);
      return;
    }
    const parent = getByPath(root, col.flatten.parentPath);
    let parentIndex = store.scopeParentIndex;
    if (parentIndex == null || !parent[parentIndex]) parentIndex = parent.length - 1;
    if (!Array.isArray(parent[parentIndex][col.flatten.childKey])) {
      parent[parentIndex][col.flatten.childKey] = [];
    }
    parent[parentIndex][col.flatten.childKey].push(value);
  }

  function refreshSchema() {
    const col = getActiveCollection();
    store.allKeys = collectSchemaKeys(store.workingData, col);
    const colKeySet = new Set();
    if (Array.isArray(col)) {
      const lim = Math.min(col.length, 500);
      for (let i = 0; i < lim; i++) {
        const item = col[i];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          Object.keys(item).forEach((k) => colKeySet.add(k));
        }
      }
    }
    store.collectionKeys = Array.from(colKeySet);
    if (!store.visibleColumns.length && store.collectionKeys.length) {
      store.visibleColumns = store.collectionKeys.slice(0, 6);
    } else {
      // Preserve existing visible columns that still exist
      store.visibleColumns = store.visibleColumns.filter((k) => colKeySet.has(k));
      if (!store.visibleColumns.length && store.collectionKeys.length) {
        store.visibleColumns = store.collectionKeys.slice(0, 6);
      }
    }
  }

  function loadDataset(parsedData, fileName, fileSize, rawText, defaultLocks) {
    store.loaded = true;
    store.fileName = fileName || 'dataset.json';
    store.fileSize = fileSize || (rawText ? new Blob([rawText]).size : 0);
    store.format = detectFormat(rawText);
    store.originalData = deepClone(parsedData);
    store.workingData = deepClone(parsedData);
    store.collections = discoverCollections(store.workingData);
    // Prefer the largest collection by default
    let bestIdx = 0;
    let maxLen = -1;
    store.collections.forEach((c, i) => {
      if (c.count > maxLen) {
        maxLen = c.count;
        bestIdx = i;
      }
    });
    store.activeCollectionIndex = bestIdx;
    store.undoStack = [];
    store.redoStack = [];
    store.page = 1;
    store.searchQuery = '';
    store.searchField = '__all__';
    store.scopeParentIndex = null;
    store.visibleColumns = [];
    store.lockedFields = new Set(Array.isArray(defaultLocks) ? defaultLocks : []);

    // If no tabular collection exists, default to tree view
    if (!store.collections.length) {
      store.viewMode = 'tree';
    } else if (store.viewMode === 'tree') {
      store.viewMode = 'cards';
    }

    refreshSchema();
  }

  /**
   * Commit a mutation with undo snapshot recording.
   */
  function commitMutation(label, mutatorFn) {
    const prevSnapshot = deepClone(store.workingData);
    mutatorFn(store.workingData);
    store.undoStack.push({ label, snapshot: prevSnapshot, timestamp: Date.now() });
    if (store.undoStack.length > MAX_HISTORY) {
      store.undoStack.shift();
    }
    store.redoStack = [];
    // Update collection counts
    refreshCollectionCounts(store.workingData);
    refreshSchema();
  }

  function undo() {
    if (!store.undoStack.length) return null;
    const entry = store.undoStack.pop();
    store.redoStack.push({
      label: entry.label,
      snapshot: deepClone(store.workingData),
      timestamp: Date.now(),
    });
    store.workingData = entry.snapshot;
    refreshCollectionCounts(store.workingData);
    refreshSchema();
    return entry.label;
  }

  function redo() {
    if (!store.redoStack.length) return null;
    const entry = store.redoStack.pop();
    store.undoStack.push({
      label: entry.label,
      snapshot: deepClone(store.workingData),
      timestamp: Date.now(),
    });
    store.workingData = entry.snapshot;
    refreshCollectionCounts(store.workingData);
    refreshSchema();
    return entry.label;
  }

  SafeJSON.State = {
    store,
    deepClone,
    detectFormat,
    getByPath,
    setByPath,
    deleteByPath,
    formatPath,
    getActiveCollection,
    getActiveCollectionMeta,
    getActiveCollectionPath,
    readCollection,
    getRecordPath,
    getRecordContext,
    replaceRecord,
    deleteRecord,
    duplicateRecord,
    appendRecord,
    refreshSchema,
    loadDataset,
    commitMutation,
    undo,
    redo,
  };
})(window);

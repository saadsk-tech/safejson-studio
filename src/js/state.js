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

  /**
   * Discover array-of-objects collections within the JSON root so the user
   * can view/edit both top-level arrays and wrapped datasets (e.g. { meta, ayahs: [...] }).
   */
  function discoverCollections(root) {
    const collections = [];
    if (Array.isArray(root)) {
      collections.push({ path: [], label: 'Root Array', count: root.length });
      return collections;
    }
    if (root && typeof root === 'object') {
      Object.keys(root).forEach((key) => {
        const val = root[key];
        if (Array.isArray(val)) {
          collections.push({ path: [key], label: key, count: val.length });
        } else if (val && typeof val === 'object') {
          Object.keys(val).forEach((subKey) => {
            if (Array.isArray(val[subKey])) {
              collections.push({
                path: [key, subKey],
                label: key + '.' + subKey,
                count: val[subKey].length,
              });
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
    visibleColumns: [],
    fontSize: 17,
    theme: 'light',
    allKeys: [],
    collectionKeys: [],
  };

  function getActiveCollection() {
    if (!store.loaded) return null;
    if (!store.collections.length) return null;
    const col = store.collections[store.activeCollectionIndex] || store.collections[0];
    return getByPath(store.workingData, col.path);
  }

  function getActiveCollectionPath() {
    if (!store.collections.length) return [];
    const col = store.collections[store.activeCollectionIndex] || store.collections[0];
    return col.path;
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
    store.collections.forEach((c) => {
      const arr = getByPath(store.workingData, c.path);
      c.count = Array.isArray(arr) ? arr.length : 0;
    });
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
    store.collections.forEach((c) => {
      const arr = getByPath(store.workingData, c.path);
      c.count = Array.isArray(arr) ? arr.length : 0;
    });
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
    store.collections.forEach((c) => {
      const arr = getByPath(store.workingData, c.path);
      c.count = Array.isArray(arr) ? arr.length : 0;
    });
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
    getActiveCollectionPath,
    refreshSchema,
    loadDataset,
    commitMutation,
    undo,
    redo,
  };
})(window);

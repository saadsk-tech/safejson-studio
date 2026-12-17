/**
 * SafeJSON Studio — Main UI Controller
 * Connects Reader/Card View, Table/Grid View, Recursive Tree Inspector,
 * CRUD Drawer, Field Lock Manager, Dry-Run Search & Replace, Diff Inspector,
 * and Pre-Export Integrity Gate.
 */
(function (global) {
  'use strict';

  const SafeJSON = global.SafeJSON;
  const State = SafeJSON.State;
  const Integrity = SafeJSON.Integrity;
  const store = State.store;

  const $ = (id) => document.getElementById(id);

  // Local modal/drawer state
  let editingTarget = null; // { mode: 'edit'|'add', recordIndex, pathArr, recordObj }
  let lastDryRun = null;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let num = bytes;
    while (num >= 1024 && i < units.length - 1) {
      num /= 1024;
      i++;
    }
    return (i === 0 ? num : num.toFixed(2)) + ' ' + units[i];
  }

  function showToast(message, type) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast ' + (type ? 'toast-' + type : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.classList.add('toast-out');
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function openModal(id) {
    const el = $(id);
    if (el) {
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');
    }
  }

  function closeModal(id) {
    const el = $(id);
    if (el) {
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
    }
  }

  // ---------------------------------------------------------------------------
  // File Loading
  // ---------------------------------------------------------------------------
  function handleFileObject(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const text = e.target.result;
      try {
        const parsed = JSON.parse(text);
        State.loadDataset(parsed, file.name, file.size, text, []);
        const suggested = Integrity.suggestSensitiveKeys(store.allKeys);
        renderAll();
        showToast(
          'Loaded ' +
            file.name +
            ' (' +
            formatBytes(file.size) +
            ').' +
            (suggested.length ? ' Tip: ' + suggested.length + ' sensitive key(s) detected in Field Locks.' : ''),
          'success'
        );
      } catch (err) {
        showToast('Invalid JSON file: ' + err.message, 'error');
      }
    };
    reader.onerror = function () {
      showToast('Failed to read file from disk.', 'error');
    };
    reader.readAsText(file, 'utf-8');
  }

  function loadSampleDataset() {
    const raw = JSON.stringify(SafeJSON.SAMPLE_DATASET, null, 2) + '\n';
    State.loadDataset(
      SafeJSON.SAMPLE_DATASET,
      SafeJSON.SAMPLE_FILE_NAME,
      new Blob([raw]).size,
      raw,
      SafeJSON.SAMPLE_DEFAULT_LOCKS
    );
    renderAll();
    showToast('Loaded Quranic Tafseer sample with 4 sensitive fields pre-locked.', 'success');
  }

  // ---------------------------------------------------------------------------
  // Filtering & Pagination
  // ---------------------------------------------------------------------------
  function getFilteredRecords() {
    const col = State.getActiveCollection();
    if (!Array.isArray(col)) return [];
    const q = store.searchQuery.trim().toLowerCase();
    const field = store.searchField;
    const result = [];

    const meta = State.getActiveCollectionMeta();
    for (let i = 0; i < col.length; i++) {
      const rec = col[i];
      if (store.scopeParentIndex != null && meta && meta.flatten) {
        const row = meta._rows && meta._rows[i];
        if (!row || row.parentIndex !== store.scopeParentIndex) continue;
      }
      if (!q) {
        result.push({ index: i, record: rec });
        continue;
      }
      if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
        if (field !== '__all__') {
          const v = rec[field];
          if (v !== undefined && String(typeof v === 'object' ? JSON.stringify(v) : v).toLowerCase().includes(q)) {
            result.push({ index: i, record: rec });
          }
        } else {
          const hay = JSON.stringify(rec).toLowerCase();
          if (hay.includes(q)) {
            result.push({ index: i, record: rec });
          }
        }
      } else if (String(rec).toLowerCase().includes(q)) {
        result.push({ index: i, record: rec });
      }
    }
    return result;
  }

  function getModifiedRecordIndices() {
    const set = new Set();
    if (!store.loaded) return set;
    const col = State.getActiveCollectionMeta();
    const currCol = State.getActiveCollection();
    if (!col || !Array.isArray(currCol)) return set;
    const workingRows = col._rows ? col._rows.slice() : null;
    const origCol = State.readCollection(store.originalData, col);
    if (workingRows) col._rows = workingRows;
    else State.readCollection(store.workingData, col);

    for (let i = 0; i < currCol.length; i++) {
      if (!Array.isArray(origCol) || i >= origCol.length) {
        set.add(i);
      } else if (JSON.stringify(origCol[i]) !== JSON.stringify(currCol[i])) {
        set.add(i);
      }
    }
    return set;
  }

  // ---------------------------------------------------------------------------
  // Render Top Header & Workspace Chrome
  // ---------------------------------------------------------------------------
  function renderChrome() {
    const emptyState = $('empty-state');
    const workspace = $('workspace');
    const actionBtns = document.querySelectorAll('[data-requires-file]');

    if (!store.loaded) {
      emptyState.hidden = false;
      workspace.hidden = true;
      actionBtns.forEach((b) => (b.disabled = true));
      return;
    }

    emptyState.hidden = true;
    workspace.hidden = false;
    actionBtns.forEach((b) => (b.disabled = false));

    const diffs = Integrity.computeDiff(store.originalData, store.workingData);
    const col = State.getActiveCollection();

    $('stat-filename').textContent = store.fileName;
    $('stat-filesize').textContent = formatBytes(store.fileSize) + ' · ' + store.format.label;
    $('stat-records').textContent = Array.isArray(col) ? col.length.toLocaleString() + ' records' : 'Object root';
    $('stat-locks').textContent = store.lockedFields.size + ' locked';
    $('stat-changes').textContent = diffs.length + ' change' + (diffs.length === 1 ? '' : 's');
    $('stat-changes').className = 'pill ' + (diffs.length > 0 ? 'pill-warn' : 'pill-ok');

    $('btn-undo').disabled = store.undoStack.length === 0;
    $('btn-redo').disabled = store.redoStack.length === 0;
    $('btn-undo').title = store.undoStack.length
      ? 'Undo: ' + store.undoStack[store.undoStack.length - 1].label
      : 'Nothing to undo';
    $('btn-redo').title = store.redoStack.length
      ? 'Redo: ' + store.redoStack[store.redoStack.length - 1].label
      : 'Nothing to redo';

    // Collection selector (when multiple arrays exist in JSON)
    const colWrap = $('collection-picker-wrap');
    const colSelect = $('collection-select');
    if (store.collections.length > 1) {
      colWrap.hidden = false;
      colSelect.innerHTML = store.collections
        .map(
          (c, i) =>
            '<option value="' +
            i +
            '"' +
            (i === store.activeCollectionIndex ? ' selected' : '') +
            '>' +
            escapeHtml(c.label) +
            ' (' +
            c.count +
            ')</option>'
        )
        .join('');
    } else {
      colWrap.hidden = true;
    }

    // Search field dropdown
    const fieldSel = $('filter-field-select');
    const prevVal = store.searchField;
    fieldSel.innerHTML =
      '<option value="__all__">All fields</option>' +
      store.collectionKeys
        .map(
          (k) =>
            '<option value="' +
            escapeHtml(k) +
            '"' +
            (prevVal === k ? ' selected' : '') +
            '>' +
            escapeHtml(k) +
            '</option>'
        )
        .join('');

    // View tabs
    document.querySelectorAll('[data-view]').forEach((btn) => {
      const active = btn.getAttribute('data-view') === store.viewMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // Show/hide table column picker button
    $('btn-columns').hidden = store.viewMode !== 'table';
    $('btn-add-record').hidden = !Array.isArray(col);
    $('pagination-bar').hidden = store.viewMode === 'tree' || !Array.isArray(col);

    // Apply font size variable
    document.documentElement.style.setProperty('--reader-font-size', store.fontSize + 'px');
    $('font-size-label').textContent = store.fontSize + 'px';
  }

  // ---------------------------------------------------------------------------
  // Render Card / Reader View
  // ---------------------------------------------------------------------------
  function openNestedRecords(recordIndex, fieldKey) {
    const recordPath = State.getRecordPath(recordIndex);
    const parentPath = recordPath.slice(0, -1);
    const parentIndex = recordPath[recordPath.length - 1];
    const flattenIdx = store.collections.findIndex(
      (c) => c.flatten && c.flatten.childKey === fieldKey && samePath(c.flatten.parentPath, parentPath)
    );
    const exactIdx = store.collections.findIndex(
      (c) => !c.flatten && samePath(c.path || [], recordPath.concat(fieldKey))
    );
    const next = flattenIdx >= 0 ? flattenIdx : exactIdx;
    if (next < 0) {
      showToast('This list cannot be opened as records.', 'error');
      return;
    }
    store.activeCollectionIndex = next;
    store.scopeParentIndex = flattenIdx >= 0 ? parentIndex : null;
    store.page = 1;
    store.searchQuery = '';
    store.visibleColumns = [];
    const filterInput = $('filter-input');
    if (filterInput) filterInput.value = '';
    closeModal('crud-drawer');
    State.refreshSchema();
    renderAll();
  }

  function renderScopeBanner() {
    if (store.scopeParentIndex == null) return '';
    const col = State.getActiveCollectionMeta();
    if (!col || !col.flatten) return '';
    const parent = State.getByPath(store.workingData, col.flatten.parentPath.concat(store.scopeParentIndex));
    const surahNo = parent && parent.surah != null ? parent.surah : store.scopeParentIndex + 1;
    const name = parent && (parent.nameEn || parent.name || '') ;
    const nameAr = parent && (parent.nameAr || '');
    return (
      '<div class="scope-banner">' +
      '<span>Showing ' +
      escapeHtml(col.flatten.childKey) +
      ' in surah ' +
      escapeHtml(String(surahNo)) +
      (name ? ' · ' + escapeHtml(String(name)) : '') +
      (nameAr ? ' · <span class="script-arabic">' + escapeHtml(String(nameAr)) + '</span>' : '') +
      '</span>' +
      '<button type="button" class="btn btn-xs btn-ghost" data-clear-scope="1">Show all</button>' +
      '</div>'
    );
  }

  function renderRecordContext(index) {
    const ctx = State.getRecordContext(index);
    if (!ctx) return '';
    const bits = ['Surah ' + escapeHtml(String(ctx.surahNo))];
    if (ctx.name) bits.push(escapeHtml(String(ctx.name)));
    if (ctx.nameAr) bits.push('<span class="script-arabic">' + escapeHtml(String(ctx.nameAr)) + '</span>');
    if (ctx.nameUr) bits.push('<span class="script-urdu">' + escapeHtml(String(ctx.nameUr)) + '</span>');
    bits.push('item ' + (ctx.childIndex + 1));
    return '<div class="record-context" dir="auto">' + bits.join(' · ') + '</div>';
  }

  function renderNestedArraySummary(fieldKey, arr, recordIndex) {
    const noun = escapeHtml(fieldKey);
    return (
      '<div class="array-summary">' +
      '<span>' +
      arr.length.toLocaleString() +
      ' ' +
      noun +
      '</span>' +
      '<button type="button" class="btn btn-xs btn-secondary" data-open-field="' +
      escapeHtml(fieldKey) +
      '" data-idx="' +
      recordIndex +
      '">Open records</button>' +
      '</div>'
    );
  }

  function renderCardValue(val, fieldKey, recordIndex) {
    const type = Integrity.getValueType(val);
    if (type === 'null') return '<span class="val-null">null</span>';
    if (type === 'boolean') {
      return '<span class="val-bool ' + (val ? 'bool-true' : 'bool-false') + '">' + String(val) + '</span>';
    }
    if (type === 'number') return '<span class="val-num">' + String(val) + '</span>';
    if (type === 'array' && val.some((item) => item && typeof item === 'object')) {
      return renderNestedArraySummary(fieldKey || 'items', val, recordIndex);
    }
    if (type === 'array' || type === 'object') {
      const pretty = JSON.stringify(val, null, 2);
      if (pretty.length > 500) {
        return (
          '<div class="array-summary"><span>' +
          type +
          ' · ' +
          pretty.length.toLocaleString() +
          ' characters</span></div>'
        );
      }
      return '<pre class="val-json">' + escapeHtml(pretty) + '</pre>';
    }
    const scriptCls = Integrity.detectScriptClass(val);
    return (
      '<div class="val-text ' +
      scriptCls +
      '" dir="auto">' +
      escapeHtml(val).replace(/\n/g, '<br>') +
      '</div>'
    );
  }

  function renderCardsView(pagedItems, modifiedSet) {
    const stage = $('view-stage');
    if (!pagedItems.length) {
      stage.innerHTML =
        '<div class="empty-inline">No matching records found. Try clearing your filter or add a new record.</div>';
      return;
    }

    const html = pagedItems
      .map(({ index, record }) => {
        const isMod = modifiedSet.has(index);
        const isObj = record && typeof record === 'object' && !Array.isArray(record);
        const keys = isObj ? Object.keys(record) : [];
        const ctx = State.getRecordContext(index);
        const displayNum = ctx ? ctx.childIndex + 1 : index + 1;

        const fieldsHtml = isObj
          ? keys
              .map((k) => {
                const locked = Integrity.isKeyLocked(k, store.lockedFields);
                return (
                  '<div class="card-field ' +
                  (locked ? 'field-locked' : '') +
                  '">' +
                  '<div class="card-field-header">' +
                  '<span class="field-key">' +
                  escapeHtml(k) +
                  '</span>' +
                  '<span class="field-meta">' +
                  (locked ? '<span class="badge badge-lock" title="Locked field — protected from edits">Locked</span>' : '') +
                  '<span class="badge badge-type">' +
                  Integrity.getValueType(record[k]) +
                  '</span>' +
                  '</span>' +
                  '</div>' +
                  '<div class="card-field-body">' +
                  renderCardValue(record[k], k, index) +
                  '</div>' +
                  '</div>'
                );
              })
              .join('')
          : '<div class="card-field"><div class="card-field-body">' + renderCardValue(record, '', index) + '</div></div>';

        return (
          '<article class="record-card ' +
          (isMod ? 'record-modified' : '') +
          '" data-record-index="' +
          index +
          '">' +
          '<header class="record-card-head">' +
          '<div class="record-title">' +
          '<span class="record-idx">#' +
          displayNum +
          '</span>' +
          renderRecordContext(index) +
          (isObj && record.id !== undefined ? '<span class="record-id">ID: ' + escapeHtml(record.id) + '</span>' : '') +
          (isMod ? '<span class="badge badge-modified">Modified</span>' : '') +
          '</div>' +
          '<div class="record-actions">' +
          '<button class="btn btn-sm btn-secondary" data-action="edit" data-idx="' +
          index +
          '">Edit</button>' +
          '<button class="btn btn-sm btn-ghost" data-action="duplicate" data-idx="' +
          index +
          '">Duplicate</button>' +
          '<button class="btn btn-sm btn-danger-ghost" data-action="delete" data-idx="' +
          index +
          '">Delete</button>' +
          '</div>' +
          '</header>' +
          '<div class="record-card-body">' +
          fieldsHtml +
          '</div>' +
          '</article>'
        );
      })
      .join('');

    stage.innerHTML = renderScopeBanner() + '<div class="cards-grid">' + html + '</div>';
  }

  // ---------------------------------------------------------------------------
  // Render Table / Grid View
  // ---------------------------------------------------------------------------
  function renderTableView(pagedItems, modifiedSet) {
    const stage = $('view-stage');
    if (!pagedItems.length) {
      stage.innerHTML = '<div class="empty-inline">No matching records found.</div>';
      return;
    }

    const cols = store.visibleColumns.length ? store.visibleColumns : store.collectionKeys.slice(0, 6);
    const headCells =
      '<th class="col-narrow">#</th>' +
      cols
        .map((c) => {
          const locked = Integrity.isKeyLocked(c, store.lockedFields);
          return (
            '<th>' +
            escapeHtml(c) +
            (locked ? ' <span class="badge badge-lock">Locked</span>' : '') +
            '</th>'
          );
        })
        .join('') +
      '<th class="col-actions">Actions</th>';

    const rows = pagedItems
      .map(({ index, record }) => {
        const isMod = modifiedSet.has(index);
        const isObj = record && typeof record === 'object' && !Array.isArray(record);
        const cells = cols
          .map((c) => {
            const val = isObj ? record[c] : record;
            if (val === undefined) return '<td><span class="val-null">—</span></td>';
            if (val === null) return '<td><span class="val-null">null</span></td>';
            if (Array.isArray(val) && val.some((item) => item && typeof item === 'object')) {
              return '<td>' + renderNestedArraySummary(c, val, index) + '</td>';
            }
            if (typeof val === 'object') {
              const compact = JSON.stringify(val);
              return '<td><code class="cell-code">' + escapeHtml(compact.slice(0, 80)) + (compact.length > 80 ? '…' : '') + '</code></td>';
            }
            const str = String(val);
            const scriptCls = Integrity.detectScriptClass(str);
            return (
              '<td><div class="cell-truncate ' +
              scriptCls +
              '" dir="auto" title="' +
              escapeHtml(str) +
              '">' +
              escapeHtml(str) +
              '</div></td>'
            );
          })
          .join('');

        return (
          '<tr class="' +
          (isMod ? 'row-modified' : '') +
          '">' +
          '<td class="col-narrow">' +
          ((State.getRecordContext(index) ? State.getRecordContext(index).childIndex : index) + 1) +
          (isMod ? ' <span class="dot-mod" title="Modified"></span>' : '') +
          '</td>' +
          cells +
          '<td class="col-actions">' +
          '<button class="btn btn-xs btn-secondary" data-action="edit" data-idx="' +
          index +
          '">Edit</button> ' +
          '<button class="btn btn-xs btn-danger-ghost" data-action="delete" data-idx="' +
          index +
          '">Del</button>' +
          '</td>' +
          '</tr>'
        );
      })
      .join('');

    stage.innerHTML =
      renderScopeBanner() +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      headCells +
      '</tr></thead><tbody>' +
      rows +
      '</tbody></table></div>';
  }

  // ---------------------------------------------------------------------------
  // Render Recursive Tree Inspector
  // ---------------------------------------------------------------------------
  let activeTreeFilter = null;

  function samePath(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function buildTreeNode(node, path, keyLabel, depth, filter) {
    const type = Integrity.getValueType(node);
    const pathStr = State.formatPath(path);
    const locked = Integrity.isPathLocked(path, store.lockedFields);

    if (type === 'object' || type === 'array') {
      const keys = type === 'array' ? node.map((_, i) => i) : Object.keys(node);
      const isCollection = Boolean(
        filter && filter.allowed && type === 'array' && samePath(path, filter.colPath)
      );
      let visibleKeys = isCollection ? keys.filter((k) => filter.allowed.has(k)) : keys;
      if (activeTreeFilter && type === 'array' && samePath(path, activeTreeFilter.parentPath)) {
        visibleKeys = keys.filter((k) => activeTreeFilter.byParent.has(k));
      }
      const filteredVerseCount = verseMatchCount(path, keys.length);
      const isMatchRecord = Boolean(
        filter &&
          filter.allowed &&
          path.length === filter.colPath.length + 1 &&
          samePath(path.slice(0, -1), filter.colPath) &&
          filter.allowed.has(path[path.length - 1])
      );
      const lazy = depth >= 2 && keys.length > 0;
      const isOpen = !lazy && (isCollection || isMatchRecord || depth < 2);
      const summary =
        type === 'array'
          ? filteredVerseCount == null
            ? 'Array [' + (isCollection || (activeTreeFilter && samePath(path, activeTreeFilter.parentPath)) ? visibleKeys.length + ' of ' + keys.length : keys.length) + ']'
            : 'Array [' + filteredVerseCount + ' of ' + keys.length + ']'
          : 'Object {' + keys.length + '}';

      let childrenHtml = '';
      if (!lazy) {
        if (isCollection) {
          childrenHtml +=
            '<div class="tree-notice">' +
            (visibleKeys.length
              ? 'Showing ' + visibleKeys.length + ' of ' + keys.length + ' records that match the filter.'
              : 'No records match the current filter.') +
            '</div>';
        }
        for (let i = 0; i < visibleKeys.length; i++) {
          const k = visibleKeys[i];
          childrenHtml += buildTreeNode(node[k], path.concat(k), k, depth + 1, filter);
        }
      }

      const encodedNode = encodeURIComponent(JSON.stringify(path));
      return (
        '<details class="tree-branch" ' +
        (isOpen ? 'open' : '') +
        (lazy ? ' data-lazy="1" data-tree-node="' + encodedNode + '" data-depth="' + depth + '"' : '') +
        '>' +
        '<summary class="tree-summary">' +
        '<span class="tree-key">' +
        escapeHtml(keyLabel === '' ? '$' : String(keyLabel)) +
        '</span>' +
        '<span class="tree-meta">' +
        summary +
        '</span>' +
        (locked ? '<span class="badge badge-lock">Locked</span>' : '') +
        '</summary>' +
        '<div class="tree-children">' +
        childrenHtml +
        '</div>' +
        '</details>'
      );
    }

    const encodedPath = encodeURIComponent(JSON.stringify(path));
    const displayVal = type === 'string' ? '"' + node + '"' : String(node);
    const scriptCls = type === 'string' ? Integrity.detectScriptClass(node) : '';

    return (
      '<div class="tree-leaf">' +
      '<span class="tree-key">' +
      escapeHtml(String(keyLabel)) +
      ':</span>' +
      '<span class="tree-val tree-type-' +
      type +
      ' ' +
      scriptCls +
      '" dir="auto">' +
      escapeHtml(displayVal) +
      '</span>' +
      '<span class="badge badge-type">' +
      type +
      '</span>' +
      (locked
        ? '<span class="badge badge-lock">Locked</span>'
        : '<button class="btn btn-xs btn-ghost tree-edit-btn" data-tree-path="' +
          encodedPath +
          '" title="Edit ' +
          escapeHtml(pathStr) +
          '">Edit</button>') +
      '</div>'
    );
  }

  function verseMatchCount(path, total) {
    if (!activeTreeFilter) return null;
    const spec = activeTreeFilter;
    if (path.length !== spec.parentPath.length + 2 || path[path.length - 1] !== spec.childKey) return null;
    for (let i = 0; i < spec.parentPath.length; i++) {
      if (path[i] !== spec.parentPath[i]) return null;
    }
    const allowed = spec.byParent.get(path[spec.parentPath.length]);
    return allowed ? allowed.size : 0;
  }

  function syncTreeFilter() {
    const col = State.getActiveCollectionMeta();
    const query = store.searchQuery.trim();
    const scoped = store.scopeParentIndex != null;
    if (!col || !col.flatten || (!query && !scoped)) {
      activeTreeFilter = null;
      return;
    }
    State.getActiveCollection();
    const matches = getFilteredRecords();
    const byParent = new Map();
    matches.forEach((row) => {
      const meta = col._rows && col._rows[row.index];
      if (!meta) return;
      if (!byParent.has(meta.parentIndex)) byParent.set(meta.parentIndex, new Set());
      byParent.get(meta.parentIndex).add(meta.childIndex);
    });
    activeTreeFilter = {
      parentPath: col.flatten.parentPath,
      childKey: col.flatten.childKey,
      byParent: byParent,
    };
  }

  function renderOpenedTreeChildren(node, path, depth) {
    const type = Integrity.getValueType(node);
    if (type !== 'array' && type !== 'object') return '';
    const keys = type === 'array' ? node.map((_, i) => i) : Object.keys(node);
    let visible = keys;
    const matched = verseMatchCount(path, keys.length);
    if (matched != null) {
      const allowed = activeTreeFilter.byParent.get(path[activeTreeFilter.parentPath.length]) || new Set();
      visible = keys.filter((k) => allowed.has(k));
    }
    let html = '';
    if (matched != null) {
      html +=
        '<div class="tree-notice">' +
        (visible.length
          ? 'Showing ' + visible.length + ' of ' + keys.length + ' records that match the filter.'
          : 'No records match the current filter.') +
        '</div>';
    }
    for (let i = 0; i < visible.length; i++) {
      const k = visible[i];
      html += buildTreeNode(node[k], path.concat(k), k, depth + 1, null);
    }
    return html;
  }

  function renderTreeView() {
    const stage = $('view-stage');
    const col = State.getActiveCollection();
    const colPath = State.getActiveCollectionPath();
    const filtering = Boolean(store.searchQuery.trim()) && Array.isArray(col) && !(State.getActiveCollectionMeta() || {}).flatten;
    const filter = filtering
      ? { colPath: colPath, allowed: new Set(getFilteredRecords().map((row) => row.index)) }
      : null;
    syncTreeFilter();
    const scope = renderScopeBanner();
    stage.innerHTML =
      scope +
      '<div class="tree-container">' +
      buildTreeNode(store.workingData, [], '$ (root)', 0, filter) +
      '</div>';
  }

  // ---------------------------------------------------------------------------
  // Pagination & Master Render
  // ---------------------------------------------------------------------------
  function renderPagination(totalFiltered) {
    const totalPages = Math.max(1, Math.ceil(totalFiltered / store.pageSize));
    if (store.page > totalPages) store.page = totalPages;
    const start = totalFiltered === 0 ? 0 : (store.page - 1) * store.pageSize + 1;
    const end = Math.min(totalFiltered, store.page * store.pageSize);

    $('page-info').textContent =
      'Showing ' +
      start +
      '–' +
      end +
      ' of ' +
      totalFiltered.toLocaleString() +
      ' (Page ' +
      store.page +
      ' / ' +
      totalPages +
      ')';
    $('btn-prev-page').disabled = store.page <= 1;
    $('btn-next-page').disabled = store.page >= totalPages;
  }

  function renderAll() {
    renderChrome();
    if (!store.loaded) return;

    if (store.viewMode === 'tree') {
      renderTreeView();
      return;
    }

    const filtered = getFilteredRecords();
    renderPagination(filtered.length);
    const startIdx = (store.page - 1) * store.pageSize;
    const paged = filtered.slice(startIdx, startIdx + store.pageSize);
    const modifiedSet = getModifiedRecordIndices();

    if (store.viewMode === 'table') {
      renderTableView(paged, modifiedSet);
    } else {
      renderCardsView(paged, modifiedSet);
    }
  }

  // ---------------------------------------------------------------------------
  // CRUD Drawer (Edit / Add Record)
  // ---------------------------------------------------------------------------
  function openRecordDrawer(mode, recordIndex) {
    const col = State.getActiveCollection();
    if (!Array.isArray(col)) return;

    let draftObj = {};
    if (mode === 'edit') {
      draftObj = State.deepClone(col[recordIndex]);
      $('drawer-title').textContent = 'Edit Record #' + (recordIndex + 1);
      $('drawer-subtitle').textContent = State.formatPath(
        State.getActiveCollectionPath().concat(recordIndex)
      );
    } else {
      // Scaffold new record from schema
      const template = col.length && typeof col[0] === 'object' && col[0] !== null ? col[0] : {};
      store.collectionKeys.forEach((k) => {
        const sampleVal = template[k];
        const t = Integrity.getValueType(sampleVal);
        if (k === 'id' && t === 'number') {
          const maxId = col.reduce((m, r) => (r && typeof r.id === 'number' && r.id > m ? r.id : m), 0);
          draftObj[k] = maxId + 1;
        } else if (t === 'number') {
          draftObj[k] = 0;
        } else if (t === 'boolean') {
          draftObj[k] = false;
        } else if (t === 'array') {
          draftObj[k] = [];
        } else if (t === 'object') {
          draftObj[k] = {};
        } else if (t === 'null') {
          draftObj[k] = null;
        } else {
          draftObj[k] = '';
        }
      });
      $('drawer-title').textContent = 'Add New Record';
      $('drawer-subtitle').textContent = 'Appends to ' + State.formatPath(State.getActiveCollectionPath());
    }

    editingTarget = { mode, recordIndex, draftObj };
    renderDrawerFields();
    openModal('crud-drawer');
  }

  function renderDrawerFields() {
    const container = $('drawer-fields');
    const obj = editingTarget.draftObj;
    const isPrimitiveRecord = obj === null || typeof obj !== 'object' || Array.isArray(obj);

    if (isPrimitiveRecord) {
      const t = Integrity.getValueType(obj);
      const valStr = t === 'object' || t === 'array' ? JSON.stringify(obj, null, 2) : String(obj);
      container.innerHTML =
        '<div class="form-group">' +
        '<label class="form-label">Value <span class="badge badge-type">' +
        t +
        '</span></label>' +
        '<textarea class="form-textarea" data-primitive-root="true" data-type="' +
        t +
        '" rows="5" dir="auto">' +
        escapeHtml(valStr) +
        '</textarea>' +
        '</div>';
      $('add-field-bar').hidden = true;
      return;
    }

    $('add-field-bar').hidden = false;
    const keys = Object.keys(obj);
    container.innerHTML = keys
      .map((k) => {
        const val = obj[k];
        const t = Integrity.getValueType(val);
        const locked = editingTarget.mode === 'edit' && Integrity.isKeyLocked(k, store.lockedFields);
        const scriptCls = t === 'string' ? Integrity.detectScriptClass(val) : '';

        let inputHtml = '';
        if (t === 'boolean') {
          inputHtml =
            '<select class="form-input" data-field-key="' +
            escapeHtml(k) +
            '" data-type="boolean"' +
            (locked ? ' disabled' : '') +
            '>' +
            '<option value="true"' +
            (val === true ? ' selected' : '') +
            '>true</option>' +
            '<option value="false"' +
            (val === false ? ' selected' : '') +
            '>false</option>' +
            '</select>';
        } else if (t === 'number') {
          inputHtml =
            '<input type="text" inputmode="decimal" class="form-input" data-field-key="' +
            escapeHtml(k) +
            '" data-type="number" value="' +
            escapeHtml(String(val)) +
            '"' +
            (locked ? ' disabled' : '') +
            '>';
        } else if (t === 'null') {
          inputHtml =
            '<input type="text" class="form-input" data-field-key="' +
            escapeHtml(k) +
            '" data-type="null" value="null" disabled>';
        } else if (t === 'object' || t === 'array') {
          const nestedRecords = t === 'array' && val.some((item) => item && typeof item === 'object');
          const pretty = JSON.stringify(val, null, 2);
          if (nestedRecords || pretty.length > 2500) {
            inputHtml =
              '<div class="array-summary"><span>' +
              (Array.isArray(val) ? val.length.toLocaleString() + ' items' : 'Nested object') +
              ' kept in place. Open the records to edit one row at a time.</span>' +
              (nestedRecords
                ? '<button type="button" class="btn btn-xs btn-secondary" data-open-field="' +
                  escapeHtml(k) +
                  '" data-idx="' +
                  editingTarget.recordIndex +
                  '">Open records</button>'
                : '') +
              '</div>';
          } else {
            inputHtml =
              '<textarea class="form-textarea code-textarea" rows="4" data-field-key="' +
              escapeHtml(k) +
              '" data-type="' +
              t +
              '"' +
              (locked ? ' disabled' : '') +
              '>' +
              escapeHtml(pretty) +
              '</textarea>';
          }
        } else {
          const rows = val.length > 90 || val.includes('\n') ? 4 : 2;
          inputHtml =
            '<textarea class="form-textarea ' +
            scriptCls +
            '" rows="' +
            rows +
            '" dir="auto" data-field-key="' +
            escapeHtml(k) +
            '" data-type="string"' +
            (locked ? ' disabled' : '') +
            '>' +
            escapeHtml(val) +
            '</textarea>';
        }

        return (
          '<div class="form-group ' +
          (locked ? 'form-group-locked' : '') +
          '">' +
          '<div class="form-label-row">' +
          '<label class="form-label">' +
          escapeHtml(k) +
          '</label>' +
          '<div class="field-meta">' +
          (locked ? '<span class="badge badge-lock">Locked</span>' : '') +
          '<span class="badge badge-type">' +
          t +
          '</span>' +
          '</div>' +
          '</div>' +
          inputHtml +
          '<div class="field-error" data-error-for="' +
          escapeHtml(k) +
          '"></div>' +
          '</div>'
        );
      })
      .join('');
  }

  function saveDrawerChanges() {
    if (!editingTarget) return;
    const container = $('drawer-fields');
    container.querySelectorAll('.field-error').forEach((e) => (e.textContent = ''));

    const primitiveRoot = container.querySelector('[data-primitive-root]');
    if (primitiveRoot) {
      const res = Integrity.parseTypedInput(primitiveRoot.value, primitiveRoot.getAttribute('data-type'));
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      State.commitMutation(
        editingTarget.mode === 'edit' ? 'Edit record #' + (editingTarget.recordIndex + 1) : 'Add record',
        (root) => {
          if (editingTarget.mode === 'edit') State.replaceRecord(root, editingTarget.recordIndex, res.value);
          else State.appendRecord(root, res.value);
        }
      );
      closeModal('crud-drawer');
      renderAll();
      showToast('Record saved cleanly.', 'success');
      return;
    }

    const inputs = container.querySelectorAll('[data-field-key]');
    const updatedObj = State.deepClone(editingTarget.draftObj);
    let hasError = false;

    inputs.forEach((el) => {
      const key = el.getAttribute('data-field-key');
      const type = el.getAttribute('data-type');
      if (editingTarget.mode === 'edit' && Integrity.isKeyLocked(key, store.lockedFields)) {
        return; // Strictly skip locked keys
      }
      const res = Integrity.parseTypedInput(el.value, type);
      if (!res.ok) {
        hasError = true;
        const errBox = container.querySelector('[data-error-for="' + CSS.escape(key) + '"]');
        if (errBox) errBox.textContent = res.error;
      } else {
        updatedObj[key] = res.value;
      }
    });

    if (hasError) {
      showToast('Please fix validation errors before saving.', 'error');
      return;
    }

    if (Integrity.hasLockedMutation(editingTarget.draftObj, updatedObj, store.lockedFields)) {
      showToast('Save blocked. A locked field inside this record would change.', 'error');
      return;
    }

    if (editingTarget.mode === 'edit') {
      State.commitMutation('Edit record #' + (editingTarget.recordIndex + 1), (root) => {
        State.replaceRecord(root, editingTarget.recordIndex, updatedObj);
      });
      showToast('Record #' + (editingTarget.recordIndex + 1) + ' updated.', 'success');
    } else {
      State.commitMutation('Add new record', (root) => {
        State.appendRecord(root, updatedObj);
      });
      showToast('New record added.', 'success');
    }

    closeModal('crud-drawer');
    renderAll();
  }

  // ---------------------------------------------------------------------------
  // Field Lock Manager Modal
  // ---------------------------------------------------------------------------
  function openLockManager() {
    const listEl = $('locks-list');
    const suggested = new Set(Integrity.suggestSensitiveKeys(store.allKeys));

    if (!store.allKeys.length) {
      listEl.innerHTML = '<div class="empty-inline">No object keys detected in this dataset.</div>';
    } else {
      listEl.innerHTML = store.allKeys
        .map((k) => {
          const checked = store.lockedFields.has(k);
          const isSug = suggested.has(k);
          return (
            '<label class="lock-item ' +
            (checked ? 'lock-item-active' : '') +
            '">' +
            '<input type="checkbox" value="' +
            escapeHtml(k) +
            '"' +
            (checked ? ' checked' : '') +
            '>' +
            '<span class="lock-item-name">' +
            escapeHtml(k) +
            '</span>' +
            (isSug ? '<span class="badge badge-warn">Sensitive</span>' : '') +
            '</label>'
          );
        })
        .join('');
    }
    openModal('locks-modal');
  }

  // ---------------------------------------------------------------------------
  // Dry-Run Search & Replace Modal
  // ---------------------------------------------------------------------------
  function openSearchReplaceModal() {
    const scopeSel = $('sr-scope-field');
    scopeSel.innerHTML =
      '<option value="__all__">All unlocked fields</option>' +
      store.allKeys
        .map((k) => {
          const locked = Integrity.isKeyLocked(k, store.lockedFields);
          return (
            '<option value="' +
            escapeHtml(k) +
            '"' +
            (locked ? ' disabled' : '') +
            '>' +
            escapeHtml(k) +
            (locked ? ' (Locked)' : '') +
            '</option>'
          );
        })
        .join('');

    lastDryRun = null;
    $('sr-preview-summary').innerHTML =
      'Configure your search and click <strong>Preview Matches (Dry Run)</strong>. No data is modified until you confirm.';
    $('sr-results-list').innerHTML = '';
    $('btn-sr-apply').disabled = true;
    openModal('sr-modal');
  }

  function highlightMatches(text, regex) {
    const parts = [];
    let lastIdx = 0;
    regex.lastIndex = 0;
    let m;
    let guard = 0;
    while ((m = regex.exec(text)) !== null && guard++ < 200) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      parts.push(escapeHtml(text.slice(lastIdx, m.index)));
      parts.push('<mark>' + escapeHtml(m[0]) + '</mark>');
      lastIdx = m.index + m[0].length;
    }
    parts.push(escapeHtml(text.slice(lastIdx)));
    return parts.join('');
  }

  function runDryRunUI() {
    const find = $('sr-find').value;
    const replace = $('sr-replace').value;
    const caseSensitive = $('sr-case').checked;
    const wholeWord = $('sr-whole-word').checked;
    const useRegex = $('sr-regex').checked;
    const scopeField = $('sr-scope-field').value;

    const result = Integrity.dryRunSearchReplace(store.workingData, store.lockedFields, {
      find,
      replace,
      caseSensitive,
      wholeWord,
      useRegex,
      scopeField,
    });

    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }

    lastDryRun = result;
    const summaryEl = $('sr-preview-summary');
    const listEl = $('sr-results-list');

    if (!result.matches.length) {
      summaryEl.innerHTML =
        '<strong>0 editable matches found.</strong>' +
        (result.skippedLockedCount > 0
          ? ' <span class="badge badge-lock">' +
            result.skippedLockedCount +
            ' match(es) safely skipped in locked fields</span>'
          : '');
      listEl.innerHTML = '';
      $('btn-sr-apply').disabled = true;
      return;
    }

    summaryEl.innerHTML =
      '<strong>' +
      result.matches.length +
      ' field(s)</strong> (' +
      result.totalOccurrences +
      ' occurrence' +
      (result.totalOccurrences === 1 ? '' : 's') +
      ') ready to update.' +
      (result.skippedLockedCount > 0
        ? ' <span class="badge badge-lock">' +
          result.skippedLockedCount +
          ' skipped in locked fields</span>'
        : '');

    listEl.innerHTML = result.matches
      .map((item) => {
        const scriptCls = Integrity.detectScriptClass(item.before);
        return (
          '<div class="sr-match-card">' +
          '<label class="sr-match-head">' +
          '<input type="checkbox" class="sr-match-check" data-match-id="' +
          item.id +
          '" checked>' +
          '<code class="sr-path">' +
          escapeHtml(item.pathStr) +
          '</code>' +
          '<span class="badge badge-type">' +
          item.occurrences +
          ' hit' +
          (item.occurrences === 1 ? '' : 's') +
          '</span>' +
          '</label>' +
          '<div class="sr-diff-grid">' +
          '<div class="diff-box diff-before"><span class="diff-label">Before</span><div class="' +
          scriptCls +
          '" dir="auto">' +
          highlightMatches(item.before, result.regex) +
          '</div></div>' +
          '<div class="diff-box diff-after"><span class="diff-label">After</span><div class="' +
          scriptCls +
          '" dir="auto">' +
          escapeHtml(item.after) +
          '</div></div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    $('btn-sr-apply').disabled = false;
  }

  function applySelectedSearchReplace() {
    if (!lastDryRun || !lastDryRun.matches.length) return;
    const checks = document.querySelectorAll('.sr-match-check');
    const selectedIds = new Set();
    checks.forEach((c) => {
      if (c.checked) selectedIds.add(Number(c.getAttribute('data-match-id')));
    });

    const toApply = lastDryRun.matches.filter((m) => selectedIds.has(m.id));
    if (!toApply.length) {
      showToast('Select at least one match to apply.', 'error');
      return;
    }

    State.commitMutation('Search & Replace (' + toApply.length + ' field(s))', (root) => {
      toApply.forEach((m) => {
        if (!Integrity.isPathLocked(m.path, store.lockedFields)) {
          State.setByPath(root, m.path, m.after);
        }
      });
    });

    closeModal('sr-modal');
    renderAll();
    showToast('Applied Search & Replace to ' + toApply.length + ' field(s).', 'success');
  }

  // ---------------------------------------------------------------------------
  // Diff Inspector Modal
  // ---------------------------------------------------------------------------
  function renderDiffModal() {
    const diffs = Integrity.computeDiff(store.originalData, store.workingData);
    const summaryEl = $('diff-summary');
    const listEl = $('diff-list');

    if (!diffs.length) {
      summaryEl.innerHTML = 'Working data matches the original immutable snapshot with <strong>0 differences</strong>.';
      listEl.innerHTML = '<div class="empty-inline">No unsaved changes yet.</div>';
      return;
    }

    const added = diffs.filter((d) => d.kind === 'added').length;
    const modified = diffs.filter((d) => d.kind === 'modified').length;
    const removed = diffs.filter((d) => d.kind === 'removed').length;

    summaryEl.innerHTML =
      '<strong>' +
      diffs.length +
      ' change(s)</strong> since load: ' +
      '<span class="badge badge-ok">+' +
      added +
      ' added</span> ' +
      '<span class="badge badge-modified">~' +
      modified +
      ' modified</span> ' +
      '<span class="badge badge-danger">-' +
      removed +
      ' removed</span>';

    listEl.innerHTML = diffs
      .map((d, idx) => {
        const oldStr =
          d.oldValue === undefined
            ? '(not present)'
            : typeof d.oldValue === 'object'
            ? JSON.stringify(d.oldValue, null, 2)
            : String(d.oldValue);
        const newStr =
          d.newValue === undefined
            ? '(removed)'
            : typeof d.newValue === 'object'
            ? JSON.stringify(d.newValue, null, 2)
            : String(d.newValue);

        const scriptOld = Integrity.detectScriptClass(oldStr);
        const scriptNew = Integrity.detectScriptClass(newStr);

        return (
          '<div class="diff-card">' +
          '<div class="diff-card-head">' +
          '<div>' +
          '<code class="sr-path">' +
          escapeHtml(d.pathStr) +
          '</code> ' +
          '<span class="badge badge-' +
          (d.kind === 'added' ? 'ok' : d.kind === 'removed' ? 'danger' : 'modified') +
          '">' +
          d.kind +
          '</span>' +
          (d.typeDrift
            ? ' <span class="badge badge-warn">Type drift: ' + d.oldType + ' → ' + d.newType + '</span>'
            : '') +
          '</div>' +
          '<button class="btn btn-xs btn-secondary" data-revert-idx="' +
          idx +
          '">Revert</button>' +
          '</div>' +
          '<div class="sr-diff-grid">' +
          '<div class="diff-box diff-before"><span class="diff-label">Original</span><div class="' +
          scriptOld +
          '" dir="auto">' +
          escapeHtml(oldStr) +
          '</div></div>' +
          '<div class="diff-box diff-after"><span class="diff-label">Current</span><div class="' +
          scriptNew +
          '" dir="auto">' +
          escapeHtml(newStr) +
          '</div></div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    listEl.querySelectorAll('[data-revert-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = diffs[Number(btn.getAttribute('data-revert-idx'))];
        if (!d) return;
        State.commitMutation('Revert ' + d.pathStr, (root) => {
          if (d.kind === 'added') {
            State.deleteByPath(root, d.path);
          } else {
            State.setByPath(root, d.path, State.deepClone(d.oldValue));
          }
        });
        renderAll();
        renderDiffModal();
        showToast('Reverted ' + d.pathStr, 'success');
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Pre-Export Integrity Gate Modal
  // ---------------------------------------------------------------------------
  function getSelectedExportIndent() {
    const val = $('export-indent').value;
    if (val === 'tab') return '\t';
    return Number(val);
  }

  function refreshExportGate() {
    const indent = getSelectedExportIndent();
    const report = Integrity.runPreExportGate(
      store.originalData,
      store.workingData,
      store.lockedFields,
      indent,
      store.format.trailingNewline
    );

    const checksHtml = [
      {
        pass: report.ok,
        title: 'Round-Trip JSON Integrity Check',
        detail: report.ok
          ? 'Serialized output re-parsed cleanly with zero structural mismatch.'
          : 'Failed: ' + report.parseError,
      },
      {
        pass: report.lockedViolationCount === 0,
        title: 'Locked-Field Protection Audit',
        detail:
          report.lockedViolationCount === 0
            ? 'All ' + store.lockedFields.size + ' locked field rule(s) remained intact.'
            : report.lockedViolationCount + ' locked field(s) differ from original snapshot.',
      },
      {
        pass: report.typeDriftCount === 0,
        title: 'Schema Type-Safety Audit',
        detail:
          report.typeDriftCount === 0
            ? 'No primitive/structural type drift detected.'
            : report.typeDriftCount + ' field(s) changed JSON data type (review in Diff Inspector).',
      },
    ]
      .map(
        (c) =>
          '<div class="gate-check ' +
          (c.pass ? 'gate-pass' : 'gate-warn') +
          '">' +
          '<span class="gate-icon">' +
          (c.pass ? '✓' : '!') +
          '</span>' +
          '<div><strong>' +
          c.title +
          '</strong><div class="gate-detail">' +
          escapeHtml(c.detail) +
          '</div></div>' +
          '</div>'
      )
      .join('');

    $('export-checks').innerHTML = checksHtml;
    $('export-audit-stats').innerHTML =
      '<span>Output size: <strong>' +
      formatBytes(report.byteSize) +
      '</strong></span>' +
      '<span>Total changes: <strong>' +
      report.totalChanges +
      '</strong> (+' +
      report.added +
      ' / ~' +
      report.modified +
      ' / -' +
      report.removed +
      ')</span>';

    $('btn-confirm-export').disabled = !report.ok;
    $('btn-confirm-export').dataset.ready = report.ok ? '1' : '0';
    return report;
  }

  function openExportModal() {
    const baseName = store.fileName.replace(/\.json$/i, '') || 'dataset';
    $('export-filename').value = baseName + '_updated.json';
    const indentSel = $('export-indent');
    indentSel.value = store.format.indent === '\t' ? 'tab' : String(store.format.indent);
    refreshExportGate();
    openModal('export-modal');
  }

  function downloadVerifiedJson() {
    const report = refreshExportGate();
    if (!report.ok) {
      showToast('Export blocked: integrity verification failed.', 'error');
      return;
    }
    let outName = $('export-filename').value.trim() || 'updated.json';
    if (!outName.toLowerCase().endsWith('.json')) outName += '.json';

    const blob = new Blob([report.serialized], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    closeModal('export-modal');
    showToast('Exported verified file: ' + outName, 'success');
  }

  // ---------------------------------------------------------------------------
  // Event Binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    // File input & Drag/Drop
    const fileInput = $('file-input');
    $('btn-open-file').addEventListener('click', () => fileInput.click());
    $('btn-hero-upload').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFileObject(e.target.files[0]);
        e.target.value = '';
      }
    });

    $('btn-load-sample').addEventListener('click', loadSampleDataset);
    $('btn-hero-sample').addEventListener('click', loadSampleDataset);

    const dropzone = $('dropzone');
    ['dragenter', 'dragover'].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-active');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-active');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFileObject(file);
    });

    // Global drag/drop when workspace is open
    document.body.addEventListener('dragover', (e) => e.preventDefault());
    document.body.addEventListener('drop', (e) => {
      if (!store.loaded) return;
      e.preventDefault();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.name.toLowerCase().endsWith('.json')) {
        handleFileObject(file);
      }
    });

    // View mode switching
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.viewMode = btn.getAttribute('data-view');
        renderAll();
      });
    });

    // Collection switch
    $('collection-select').addEventListener('change', (e) => {
      store.activeCollectionIndex = Number(e.target.value);
      store.scopeParentIndex = null;
      store.page = 1;
      store.visibleColumns = [];
      State.refreshSchema();
      renderAll();
    });

    // Search & filter
    $('filter-input').addEventListener('input', (e) => {
      store.searchQuery = e.target.value;
      store.page = 1;
      renderAll();
    });
    $('filter-field-select').addEventListener('change', (e) => {
      store.searchField = e.target.value;
      store.page = 1;
      renderAll();
    });

    // Font size slider
    $('font-size-slider').addEventListener('input', (e) => {
      store.fontSize = Number(e.target.value);
      document.documentElement.style.setProperty('--reader-font-size', store.fontSize + 'px');
      $('font-size-label').textContent = store.fontSize + 'px';
    });

    // Theme toggle
    $('btn-theme').addEventListener('click', () => {
      store.theme = store.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', store.theme);
      $('btn-theme').textContent = store.theme === 'light' ? 'Dark Mode' : 'Light Mode';
    });

    // Pagination
    $('page-size-select').addEventListener('change', (e) => {
      store.pageSize = Number(e.target.value);
      store.page = 1;
      renderAll();
    });
    $('btn-prev-page').addEventListener('click', () => {
      if (store.page > 1) {
        store.page--;
        renderAll();
      }
    });
    $('btn-next-page').addEventListener('click', () => {
      store.page++;
      renderAll();
    });

    // Undo / Redo
    $('btn-undo').addEventListener('click', () => {
      const lbl = State.undo();
      if (lbl) {
        renderAll();
        showToast('Undid: ' + lbl);
      }
    });
    $('btn-redo').addEventListener('click', () => {
      const lbl = State.redo();
      if (lbl) {
        renderAll();
        showToast('Redid: ' + lbl);
      }
    });

    // Keyboard shortcuts (Ctrl+Z / Ctrl+Y)
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        $('btn-undo').click();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        $('btn-redo').click();
      } else if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open, .drawer-backdrop.open').forEach((m) => closeModal(m.id));
      }
    });

    // Stage delegation (Edit / Duplicate / Delete / Tree Leaf Edit)
    $('view-stage').addEventListener('toggle', (e) => {
      const details = e.target;
      if (!details || !details.classList || !details.classList.contains('tree-branch')) return;
      if (!details.open || details.getAttribute('data-lazy') !== '1' || details.dataset.loaded === '1') return;
      const path = JSON.parse(decodeURIComponent(details.getAttribute('data-tree-node')));
      const depth = Number(details.getAttribute('data-depth'));
      const node = State.getByPath(store.workingData, path);
      const box = details.querySelector('.tree-children');
      if (!box) return;
      box.innerHTML = renderOpenedTreeChildren(node, path, depth);
      details.dataset.loaded = '1';
    });

    $('view-stage').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      if (btn.hasAttribute('data-clear-scope')) {
        store.scopeParentIndex = null;
        store.page = 1;
        renderAll();
        return;
      }

      const openField = btn.getAttribute('data-open-field');
      if (openField != null) {
        openNestedRecords(Number(btn.getAttribute('data-idx')), openField);
        return;
      }

      const action = btn.getAttribute('data-action');
      if (action) {
        const idx = Number(btn.getAttribute('data-idx'));
        if (action === 'edit') {
          openRecordDrawer('edit', idx);
        } else if (action === 'duplicate') {
          State.commitMutation('Duplicate record #' + (idx + 1), (root) => {
            State.duplicateRecord(root, idx);
          });
          renderAll();
          showToast('Duplicated record #' + (idx + 1) + '.', 'success');
        } else if (action === 'delete') {
          if (!window.confirm('Delete record #' + (idx + 1) + '? (You can undo this anytime.)')) return;
          State.commitMutation('Delete record #' + (idx + 1), (root) => {
            State.deleteRecord(root, idx);
          });
          renderAll();
          showToast('Deleted record #' + (idx + 1) + '.');
        }
        return;
      }

      const treePathEnc = btn.getAttribute('data-tree-path');
      if (treePathEnc) {
        const pathArr = JSON.parse(decodeURIComponent(treePathEnc));
        if (Integrity.isPathLocked(pathArr, store.lockedFields)) {
          showToast('This path is locked in Field Lock Manager.', 'error');
          return;
        }
        const currVal = State.getByPath(store.workingData, pathArr);
        const type = Integrity.getValueType(currVal);
        const nextRaw = window.prompt(
          'Edit ' + State.formatPath(pathArr) + ' (' + type + '):',
          String(currVal)
        );
        if (nextRaw === null) return;
        const parsed = Integrity.parseTypedInput(nextRaw, type);
        if (!parsed.ok) {
          showToast(parsed.error, 'error');
          return;
        }
        State.commitMutation('Edit ' + State.formatPath(pathArr), (root) => {
          State.setByPath(root, pathArr, parsed.value);
        });
        renderAll();
        showToast('Updated ' + State.formatPath(pathArr), 'success');
      }
    });

    // Add record button
    $('btn-add-record').addEventListener('click', () => openRecordDrawer('add', -1));

    // Drawer actions
    $('btn-drawer-save').addEventListener('click', saveDrawerChanges);
    $('btn-add-field').addEventListener('click', () => {
      if (!editingTarget) return;
      const key = $('new-field-key').value.trim();
      const type = $('new-field-type').value;
      if (!key) {
        showToast('Enter a field name.', 'error');
        return;
      }
      if (Object.prototype.hasOwnProperty.call(editingTarget.draftObj, key)) {
        showToast('Field "' + key + '" already exists on this record.', 'error');
        return;
      }
      const defaults = { string: '', number: 0, boolean: false, null: null, array: [], object: {} };
      editingTarget.draftObj[key] = defaults[type];
      $('new-field-key').value = '';
      renderDrawerFields();
    });

    // Column Picker modal
    $('btn-columns').addEventListener('click', () => {
      const box = $('columns-list');
      box.innerHTML = store.collectionKeys
        .map((k) => {
          const checked = store.visibleColumns.includes(k);
          return (
            '<label class="lock-item ' +
            (checked ? 'lock-item-active' : '') +
            '">' +
            '<input type="checkbox" value="' +
            escapeHtml(k) +
            '"' +
            (checked ? ' checked' : '') +
            '>' +
            '<span class="lock-item-name">' +
            escapeHtml(k) +
            '</span>' +
            '</label>'
          );
        })
        .join('');
      openModal('columns-modal');
    });
    $('btn-columns-apply').addEventListener('click', () => {
      const checked = Array.from($('columns-list').querySelectorAll('input:checked')).map((i) => i.value);
      if (!checked.length) {
        showToast('Select at least one column.', 'error');
        return;
      }
      store.visibleColumns = checked;
      closeModal('columns-modal');
      renderAll();
    });

    // Lock Manager actions
    $('btn-locks').addEventListener('click', openLockManager);
    $('btn-locks-auto').addEventListener('click', () => {
      const sug = new Set(Integrity.suggestSensitiveKeys(store.allKeys));
      $('locks-list')
        .querySelectorAll('input[type="checkbox"]')
        .forEach((cb) => {
          if (sug.has(cb.value)) cb.checked = true;
        });
    });
    $('btn-locks-clear').addEventListener('click', () => {
      $('locks-list')
        .querySelectorAll('input[type="checkbox"]')
        .forEach((cb) => (cb.checked = false));
    });
    $('btn-locks-save').addEventListener('click', () => {
      const next = new Set();
      $('locks-list')
        .querySelectorAll('input[type="checkbox"]:checked')
        .forEach((cb) => next.add(cb.value));
      store.lockedFields = next;
      closeModal('locks-modal');
      renderAll();
      showToast('Updated Field Locks (' + store.lockedFields.size + ' active).', 'success');
    });

    // Search & Replace actions
    $('btn-search-replace').addEventListener('click', openSearchReplaceModal);
    $('btn-sr-preview').addEventListener('click', runDryRunUI);
    $('btn-sr-apply').addEventListener('click', applySelectedSearchReplace);

    // Diff Inspector actions
    $('btn-diff').addEventListener('click', () => {
      renderDiffModal();
      openModal('diff-modal');
    });

    // Export Gate actions
    $('btn-export').addEventListener('click', openExportModal);
    $('export-indent').addEventListener('change', refreshExportGate);
    $('btn-confirm-export').addEventListener('click', downloadVerifiedJson);

    // Close modal buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });
    document.querySelectorAll('.modal-backdrop, .drawer-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
  });
})(window);

/**
 * SafeJSON Studio — Data Integrity Engine
 * Provides field-lock enforcement, recursive diffing against the immutable
 * original snapshot, dry-run Search & Replace, type-safe parsing, and the
 * pre-export integrity verification gate.
 */
(function (global) {
  'use strict';

  const SafeJSON = (global.SafeJSON = global.SafeJSON || {});

  const SENSITIVE_KEY_PATTERNS = [
    /^id$/i,
    /_id$/i,
    /^uuid$/i,
    /arabic/i,
    /ayah_text/i,
    /quran/i,
    /hadith_ar/i,
    /surah_no/i,
    /ayah_no/i,
    /^surah_number$/i,
    /^verse_key$/i,
  ];

  function getValueType(val) {
    if (val === null) return 'null';
    if (Array.isArray(val)) return 'array';
    return typeof val; // 'string' | 'number' | 'boolean' | 'object'
  }

  function isKeyLocked(key, lockedSet) {
    return Boolean(lockedSet && lockedSet.has(String(key)));
  }

  /**
   * Check whether any segment in a path is a locked field name.
   */
  function isPathLocked(pathArr, lockedSet) {
    if (!lockedSet || !lockedSet.size || !Array.isArray(pathArr)) return false;
    for (let i = 0; i < pathArr.length; i++) {
      const seg = pathArr[i];
      if (typeof seg === 'string' && lockedSet.has(seg)) {
        return true;
      }
    }
    return false;
  }

  function suggestSensitiveKeys(allKeys) {
    return allKeys.filter((k) => SENSITIVE_KEY_PATTERNS.some((rx) => rx.test(k)));
  }

  /**
   * Type-safe value coercion for the CRUD Drawer and inline Tree editor.
   */
  function parseTypedInput(rawStr, targetType) {
    if (targetType === 'string') {
      return { ok: true, value: String(rawStr) };
    }
    if (targetType === 'null') {
      return { ok: true, value: null };
    }
    if (targetType === 'boolean') {
      if (rawStr === true || rawStr === 'true') return { ok: true, value: true };
      if (rawStr === false || rawStr === 'false') return { ok: true, value: false };
      return { ok: false, error: 'Boolean must be true or false.' };
    }
    if (targetType === 'number') {
      const trimmed = String(rawStr).trim();
      if (trimmed === '') return { ok: false, error: 'Number cannot be empty.' };
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        return { ok: false, error: 'Invalid finite number.' };
      }
      return { ok: true, value: num };
    }
    if (targetType === 'object' || targetType === 'array') {
      try {
        const parsed = JSON.parse(rawStr);
        if (targetType === 'array' && !Array.isArray(parsed)) {
          return { ok: false, error: 'Expected a valid JSON Array [...].' };
        }
        if (targetType === 'object' && (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object')) {
          return { ok: false, error: 'Expected a valid JSON Object {...}.' };
        }
        return { ok: true, value: parsed };
      } catch (err) {
        return { ok: false, error: 'JSON syntax error: ' + err.message };
      }
    }
    return { ok: true, value: rawStr };
  }

  /**
   * Compute recursive field-by-field diff between original and working JSON.
   */
  function computeDiff(original, current, basePath, diffs) {
    const path = basePath || [];
    const results = diffs || [];
    const typeA = getValueType(original);
    const typeB = getValueType(current);

    if (original === current) return results;

    if (typeA !== typeB) {
      results.push({
        kind: 'modified',
        typeDrift: true,
        path: path.slice(),
        pathStr: SafeJSON.State.formatPath(path),
        oldType: typeA,
        newType: typeB,
        oldValue: original,
        newValue: current,
      });
      return results;
    }

    if (typeA === 'array') {
      const maxLen = Math.max(original.length, current.length);
      for (let i = 0; i < maxLen; i++) {
        if (i >= original.length) {
          results.push({
            kind: 'added',
            typeDrift: false,
            path: path.concat(i),
            pathStr: SafeJSON.State.formatPath(path.concat(i)),
            oldType: 'undefined',
            newType: getValueType(current[i]),
            oldValue: undefined,
            newValue: current[i],
          });
        } else if (i >= current.length) {
          results.push({
            kind: 'removed',
            typeDrift: false,
            path: path.concat(i),
            pathStr: SafeJSON.State.formatPath(path.concat(i)),
            oldType: getValueType(original[i]),
            newType: 'undefined',
            oldValue: original[i],
            newValue: undefined,
          });
        } else {
          computeDiff(original[i], current[i], path.concat(i), results);
        }
      }
      return results;
    }

    if (typeA === 'object') {
      const keys = new Set([...Object.keys(original), ...Object.keys(current)]);
      keys.forEach((k) => {
        const hasA = Object.prototype.hasOwnProperty.call(original, k);
        const hasB = Object.prototype.hasOwnProperty.call(current, k);
        if (!hasA && hasB) {
          results.push({
            kind: 'added',
            typeDrift: false,
            path: path.concat(k),
            pathStr: SafeJSON.State.formatPath(path.concat(k)),
            oldType: 'undefined',
            newType: getValueType(current[k]),
            oldValue: undefined,
            newValue: current[k],
          });
        } else if (hasA && !hasB) {
          results.push({
            kind: 'removed',
            typeDrift: false,
            path: path.concat(k),
            pathStr: SafeJSON.State.formatPath(path.concat(k)),
            oldType: getValueType(original[k]),
            newType: 'undefined',
            oldValue: original[k],
            newValue: undefined,
          });
        } else {
          computeDiff(original[k], current[k], path.concat(k), results);
        }
      });
      return results;
    }

    // Primitives differ
    results.push({
      kind: 'modified',
      typeDrift: false,
      path: path.slice(),
      pathStr: SafeJSON.State.formatPath(path),
      oldType: typeA,
      newType: typeB,
      oldValue: original,
      newValue: current,
    });
    return results;
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Build search RegExp safely (supports plain text, case sensitivity, whole word, or regex).
   */
  function buildSearchRegex(query, options) {
    if (!query) return { ok: false, error: 'Enter text to search.' };
    const flags = options.caseSensitive ? 'g' : 'gi';
    try {
      let pattern = options.useRegex ? query : escapeRegExp(query);
      if (options.wholeWord && !options.useRegex) {
        pattern = '(?<![\\p{L}\\p{N}_])' + pattern + '(?![\\p{L}\\p{N}_])';
        return { ok: true, regex: new RegExp(pattern, flags + 'u') };
      }
      return { ok: true, regex: new RegExp(pattern, flags) };
    } catch (err) {
      return { ok: false, error: 'Invalid search pattern: ' + err.message };
    }
  }

  /**
   * Dry-Run Search & Replace across the entire JSON dataset.
   * Respects locked fields and never mutates data until user confirms selected matches.
   */
  function dryRunSearchReplace(rootData, lockedSet, params) {
    const built = buildSearchRegex(params.find, params);
    if (!built.ok) return { ok: false, error: built.error };

    const regex = built.regex;
    const targetField = params.scopeField || '__all__';
    const matches = [];
    let skippedLockedCount = 0;
    let totalOccurrences = 0;

    function walk(node, path, parentKey) {
      if (node === null || node === undefined) return;
      if (typeof node === 'string') {
        if (targetField !== '__all__' && parentKey !== targetField) return;
        regex.lastIndex = 0;
        const found = node.match(regex);
        if (!found || !found.length) return;

        if (isPathLocked(path, lockedSet)) {
          skippedLockedCount += found.length;
          return;
        }

        regex.lastIndex = 0;
        const replaced = node.replace(regex, params.replace);
        if (replaced === node) return;

        totalOccurrences += found.length;
        matches.push({
          id: matches.length,
          path: path.slice(),
          pathStr: SafeJSON.State.formatPath(path),
          fieldKey: parentKey || '(root)',
          occurrences: found.length,
          before: node,
          after: replaced,
          selected: true,
        });
        return;
      }

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          walk(node[i], path.concat(i), parentKey);
        }
        return;
      }

      if (typeof node === 'object') {
        Object.keys(node).forEach((k) => {
          walk(node[k], path.concat(k), k);
        });
      }
    }

    walk(rootData, [], '');
    return {
      ok: true,
      matches,
      skippedLockedCount,
      totalOccurrences,
      regex,
    };
  }

  /**
   * Pre-Export Integrity Gate:
   * - Serializes with requested indent
   * - Round-trip JSON.parse verification
   * - Audits locked-field integrity, type drifts, and change counts
   */
  function runPreExportGate(originalData, workingData, lockedSet, indentValue, trailingNewline) {
    const indentArg = indentValue === 0 ? undefined : indentValue;
    let serialized = '';
    let roundTripPassed = false;
    let parseError = null;

    try {
      serialized = JSON.stringify(workingData, null, indentArg);
      if (trailingNewline && indentValue !== 0) {
        serialized += '\n';
      }
      const reparsed = JSON.parse(serialized);
      const verifyDiff = computeDiff(workingData, reparsed);
      roundTripPassed = verifyDiff.length === 0;
      if (!roundTripPassed) {
        parseError = 'Round-trip verification detected ' + verifyDiff.length + ' mismatch(es).';
      }
    } catch (err) {
      parseError = err.message;
    }

    const diffs = computeDiff(originalData, workingData);
    const added = diffs.filter((d) => d.kind === 'added').length;
    const removed = diffs.filter((d) => d.kind === 'removed').length;
    const modified = diffs.filter((d) => d.kind === 'modified').length;
    const typeDrifts = diffs.filter((d) => d.typeDrift);
    const lockedViolations = diffs.filter(
      (d) => d.kind === 'modified' && isPathLocked(d.path, lockedSet)
    );

    return {
      ok: roundTripPassed && !parseError,
      parseError,
      serialized,
      byteSize: new Blob([serialized]).size,
      totalChanges: diffs.length,
      added,
      removed,
      modified,
      typeDriftCount: typeDrifts.length,
      lockedViolationCount: lockedViolations.length,
      diffs,
    };
  }

  /**
   * Script detection helpers for Arabic & Urdu typography.
   */
  /**
   * True when a locked key differs anywhere inside a record, including keys
   * nested inside an array or object field.
   */
  function hasLockedMutation(before, after, lockedSet) {
    if (!lockedSet || !lockedSet.size) return false;
    function walk(a, b) {
      const aArr = Array.isArray(a);
      const bArr = Array.isArray(b);
      if (aArr || bArr) {
        const len = Math.max(aArr ? a.length : 0, bArr ? b.length : 0);
        for (let i = 0; i < len; i++) {
          if (walk(aArr ? a[i] : undefined, bArr ? b[i] : undefined)) return true;
        }
        return false;
      }
      const aObj = a && typeof a === 'object';
      const bObj = b && typeof b === 'object';
      if (aObj || bObj) {
        const keys = new Set();
        if (aObj) Object.keys(a).forEach((k) => keys.add(k));
        if (bObj) Object.keys(b).forEach((k) => keys.add(k));
        const keyList = Array.from(keys);
        for (let i = 0; i < keyList.length; i++) {
          const key = keyList[i];
          const av = aObj ? a[key] : undefined;
          const bv = bObj ? b[key] : undefined;
          if (lockedSet.has(key)) {
            if (JSON.stringify(av) !== JSON.stringify(bv)) return true;
          } else if (walk(av, bv)) {
            return true;
          }
        }
        return false;
      }
      return false;
    }
    return walk(before, after);
  }

  function detectScriptClass(text) {
    if (typeof text !== 'string' || !text.trim()) return '';
    // Urdu-specific Unicode characters (ٹ ڈ ڑ ں ے ہ ھ ک گ پ چ ژ)
    if (/[\u0679\u0688\u0691\u06BA\u06D2\u06C1\u06BE\u06A9\u06AF\u067E\u0686\u0698]/.test(text)) {
      return 'script-urdu';
    }
    // Arabic block including diacritics (harakaat)
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text)) {
      return 'script-arabic';
    }
    return '';
  }

  SafeJSON.Integrity = {
    getValueType,
    isKeyLocked,
    isPathLocked,
    hasLockedMutation,
    suggestSensitiveKeys,
    parseTypedInput,
    computeDiff,
    dryRunSearchReplace,
    runPreExportGate,
    detectScriptClass,
  };
})(window);

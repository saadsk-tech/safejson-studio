# Changelog

All notable changes to **SafeJSON Studio** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-18
### Added
- **Multi-View JSON Workspace:** Reader/Card View, Table/Grid View with customizable columns, and Recursive Tree Inspector.
- **Multilingual RTL/LTR Proofreading:** Script-aware typography (*Amiri* for Arabic diacritics, *Noto Nastaliq Urdu* for Urdu), `dir="auto"`, live font-size slider, and Light/Dark themes.
- **Database-Style CRUD Drawer:** Type-safe editing, record creation with schema scaffolding, record duplication, deletion, and custom field insertion.
- **Field Lock Manager:** Key-level write protection with auto-detection for common sensitive keys.
- **Dry-Run Search & Replace:** Preview matches with exact JSON paths, highlighted before/after diffs, selective checkbox application, and automatic locked-field protection.
- **Diff Inspector & History:** Immutable original snapshot comparison, field-level revert, and Undo/Redo stack (`Ctrl+Z` / `Ctrl+Y`).
- **Pre-Export Integrity Gate:** Round-trip JSON verification, locked-field audit, type-drift check, and original indentation preservation.
- **Modular Zero-Build Structure:** Cleanly separated HTML, CSS, JS modules, and offline-ready Quranic/Tafseer sample dataset.

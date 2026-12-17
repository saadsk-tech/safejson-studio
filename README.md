# SafeJSON Studio

**A privacy-first, client-side JSON Content Studio & CRUD Editor engineered for high-integrity multilingual (RTL/LTR) datasets.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0f766e?style=for-the-badge)](https://<your-username>.github.io/safejson-studio/)
[![Zero Backend](https://img.shields.io/badge/Architecture-100%25%20Client--Side-1e40af?style=for-the-badge)](#architecture--engineering-highlights)
[![License: MIT](https://img.shields.io/badge/License-MIT-b45309?style=for-the-badge)](LICENSE)

## The Problem
Standard JSON editors treat sensitive structured content—such as Quranic text with Arabic diacritics (*harakaat*), Hadith collections, multilingual Urdu/Arabic books, and multi-megabyte Q&A archives—as raw code. One accidental keystroke, broken escape sequence, or blind find-and-replace can silently corrupt production mobile app data.

## The Solution
**SafeJSON Studio** transforms any structured `.json` file into a human-friendly, database-style CMS directly inside the browser while enforcing strict data-integrity guardrails. Every operation happens in local browser memory—no data ever leaves the user's machine.

## Key Features
* **Multi-View Content Inspection:** Switch seamlessly between **Reader/Card View**, customizable **Table/Grid View**, and a **Recursive Tree Inspector**.
* **Native Arabic & Urdu Proofreading Typography:** Automatic `dir="auto"` RTL/LTR detection, script-aware font rendering (*Amiri* for Arabic diacritics, *Noto Nastaliq Urdu* for Urdu), and a live font-size slider (14px–28px).
* **Field-Level Lock Manager:** Lock sensitive keys (e.g., `arabic_text`, `id`, `surah_no`, `ayah_no`) so neither manual edits nor bulk operations can modify them. Includes one-click detection for common sensitive keys.
* **Dry-Run Search & Replace:** Preview every match with its exact JSON path and highlighted before/after diff before selectively applying changes. Locked fields are automatically skipped and reported.
* **Immutable Snapshots & Diff Inspector:** Compare the working state against the original snapshot field-by-field, with full Undo/Redo history (`Ctrl+Z` / `Ctrl+Y`) and single-field revert.
* **Pre-Export Integrity Gate:** Performs round-trip `JSON.stringify` → `JSON.parse` verification, locked-field tamper checks, schema type-drift auditing, and original indentation preservation before download.
* **Built for Large Files:** Client-side pagination (25 / 50 / 100 records per page) keeps multi-megabyte datasets responsive.

## Project Structure
```text
safejson-studio/
├── index.html                      # Semantic HTML5 shell & accessible modal/drawer UI
├── README.md                       # Project documentation
├── LICENSE                         # MIT License
├── CHANGELOG.md                    # Semantic version history
├── .gitignore                      # Standard OS/editor exclusions
├── samples/
│   └── quran_tafseer_sample.json   # Multilingual Arabic/Urdu/English sample dataset
├── assets/
│   └── screenshots/                # Place UI screenshots here for portfolio showcase
└── src/
    ├── styles/
    │   └── main.css                # WCAG-accessible responsive design system (Light/Dark)
    └── js/
        ├── sampleData.js           # Offline-ready sample dataset bundle
        ├── state.js                # Immutable snapshot store, undo/redo stack & schema detection
        ├── integrity.js            # Diff engine, field-lock enforcement, dry-run S&R & export gate
        └── app.js                  # Main UI controller (Views, CRUD Drawer, Modals)
```

## Architecture & Engineering Highlights
* **Zero-Backend / Zero-Telemetry:** Uses browser `FileReader` and `Blob` APIs exclusively—eliminating upload latency and privacy risks.
* **Dual-Mode Zero-Build Execution:** Structured into clean modular JS files that run identically both on **GitHub Pages** and by double-clicking `index.html` locally (`file://`) with zero build steps or CORS issues.
* **Type-Safe CRUD Editing:** Preserves original JSON primitive types (`string`, `number`, `boolean`, `null`, `array`, `object`) to prevent silent schema drift.

## Quick Start
1. Open the **[Live Demo](https://<your-username>.github.io/safejson-studio/)** (or open `index.html` locally in any modern browser).
2. Click **Load Quranic / Tafseer Sample** to explore with pre-locked sensitive fields, or drag and drop any `.json` file.
3. Review **Field Locks** before editing or running **Search & Replace**.
4. Audit changes in the **Diff Inspector**, then click **Verify & Export** to download your validated `.json` file.

## Local Development & GitHub Pages Deployment
```bash
git clone https://github.com/<your-username>/safejson-studio.git
cd safejson-studio
# Open index.html directly in your browser, or run any static server:
npx serve .
```

To host live on GitHub Pages: **Settings → Pages → Build and deployment → Deploy from a branch (`main`, `/ (root)`)**.

## License
Distributed under the MIT License. See [`LICENSE`](LICENSE) for details.

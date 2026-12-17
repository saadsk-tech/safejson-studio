# SafeJSON Studio — Team Guide

SafeJSON Studio ek browser app hai jo JSON files ko database ki tarah kholti hai: cards, table, aur tree. Arabic, Urdu, aur English ek saath proofread ho sakte hain. File aap ke computer par rehti hai. Koi server upload nahi hota. Tab band karne se pehle **Verify & Export** se nayi file download karna hi save hai.

Live app: [https://saadsk-tech.github.io/safejson-studio/](https://saadsk-tech.github.io/safejson-studio/)

---

## What it is for

Use it when a JSON file holds content people must read, not code they should hand-edit.

It is built for:

- Quran text with Arabic diacritics (harakaat), Urdu translation, and English translation
- Tafseer notes, Hadith-style records, books, and Q&A archives
- Mobile-app datasets where one wrong type or a blind replace can break production data

A normal code editor shows the whole file as text. This app shows one record at a time, keeps the original load as a snapshot, and checks the file again before download.

## Where the file stays

**Open JSON** or drag a `.json` file onto the page. The browser reads it with the local file picker. The same live link works for a private file: choosing the file does not send it to GitHub.

The loaded copy in the tab is the working copy. The file on disk stays as it was. **Verify & Export** downloads a separate file, by default named `yourfile_updated.json`.

Closing the tab drops every edit that was not exported. There is no account and no shared cloud draft. One person works in one tab, then hands the downloaded file to the next person.

## Open a file

1. Open the live link above. If the page looks old, hard-refresh it.
2. Click **Choose Local .json File** or **Open JSON**. You can also drop the file on the page.
3. Or click **Load Quranic / Tafseer Sample** to learn the controls on a 7-ayah practice file.

After load, the status bar shows the file name, size, record count, how many fields are locked, and how many changes exist since load.

## Three ways to read the same data

| View | Use it when |
| --- | --- |
| **Reader View** | Proofreading. Each record is a card. Arabic uses Amiri. Urdu uses Jameel Noori Nastaleeq when that font is installed, and Noto Nastaliq Urdu otherwise. Each line picks its own direction. |
| **Table View** | Scanning many rows. **Columns** chooses which fields are visible. |
| **Tree Inspector** | Seeing the real JSON shape. Branches open when you expand them, so a multi-megabyte file does not draw every verse at once. A value can be edited from its tree row. |

**Filter records** narrows the cards, table, and tree to text you type. The field dropdown limits that filter to one key, such as `english`. This filter only changes what is on screen. It does not change the file.

**Aa** sets the proofreading size from 14px to 28px. **Dark Mode** / **Light Mode** switches the theme.

Reader and Table show 25, 50, or 100 records per page.

## Nested files, such as surahs and verses

If the file is a list of objects and each object contains another list of objects, the app offers both levels.

On a Quran translation shaped as `surahs[]`, and each surah has `verses[]`, the collection menu shows:

- **surahs** — one card per surah (name, number, verse count)
- **surahs → verses** — one card per ayah

The larger list opens by default. A full 114-surah file with 6,236 verses opens on **surahs → verses**, page 1 of 250, with 25 ayahs visible.

Each verse card names its surah: number, English name, Arabic name, and Urdu name. Inside one surah, the card number is that surah’s ayah number.

**Open records** on a surah’s `verses` field jumps into only that surah. A banner names the surah. **Show all** returns to every verse.

The same **Open records** control is on the surah card, in the table, and in the edit drawer. A long verse array is never pasted into one text box, so saving a surah cannot overwrite every ayah inside it.

## Edit one record

On a card or table row:

- **Edit** opens the record. String fields keep their script and direction. Numbers stay numbers, booleans stay true/false, and `null` stays null.
- **Duplicate** copies the record into the next position.
- **Delete** removes that record.
- **Add Record** appends a blank record using the fields already in the collection. Inside one surah, the new verse is added to that surah. Across all verses, it is added to the last surah.

Locked fields appear disabled in the drawer. If a save would change a locked key nested inside the record, the save is blocked.

Small objects can be edited as JSON in the drawer. Large nested lists stay summarized, with **Open records** beside them.

## Protect fields before anyone edits

**Field Locks** is the write protection. A locked key is skipped by manual edit, duplicate-style writes, tree edit, and Search & Replace.

The app suggests keys that look sensitive, including names containing `arabic`, plus `id`, `surah_no`, and `ayah_no`. On the practice sample those four start locked. On a real file the lock list starts empty, and a toast names the suggestion. Apply the locks yourself before editing.

For a translation pass, lock `arabic` (and `ayah` or `surah` if those numbers must stay fixed). English and Urdu then remain editable. A lock is for this browser session. It is not written into the JSON.

## Change the same phrase across the whole file

**Search & Replace** walks every string in the loaded JSON, from the root. The current page, the Reader filter, and a surah opened with **Open records** do not limit it.

1. Leave the dropdown on **All unlocked fields**, or pick one key such as `english` to touch only that key wherever it appears.
2. Optional: **Case sensitive**, **Whole word**, or **Regex**.
3. Click **Preview Matches (Dry Run)**. Each row shows the JSON path, the current text, and the text after replacement. Uncheck any row you want to keep.
4. Click **Apply Selected Changes**. That apply is one Undo step.

Locked paths are counted in the summary and left unchanged. The search updates string values. Keys, numbers, and booleans stay as they are.

A rare phrase stays a short list. A very common word can list thousands of fields. Preview that list before applying.

## See what changed, and take it back

The status pill counts changes against the snapshot taken at load. That snapshot is never edited.

- **Undo** and **Redo** step through edits. The stack keeps the latest 60. `Ctrl+Z` and `Ctrl+Y` (or `Cmd+Z` / `Cmd+Shift+Z` on a Mac) work when the cursor is not inside a text field. `Escape` closes the open panel.
- **Diff Inspector** lists every added, modified, and removed value, with the original and the current text. **Revert** puts one path back. A type change is marked as type drift.

## Download only after the checks pass

**Verify & Export** runs three checks, then downloads:

| Check | What passes |
| --- | --- |
| Round-trip | The output parses back to the same structure. |
| Locked fields | Locked keys still match the snapshot from load. |
| Types | No value changed from string to number, object to array, or any other JSON type. |

The panel also shows the output size and the change counts. If the round-trip fails, download stays off.

Indentation follows the file you opened: minified files stay minified unless you pick another indent in the export panel. A trailing newline on the original is kept.

## A safe pass on a real translation file

1. Open the live app and load the JSON from your computer.
2. Confirm the record count. For a 114-surah Quran file that is **6,236 records** on **surahs → verses**.
3. Open **Field Locks** and lock `arabic` before any translation edit.
4. Proof one surah: switch the collection to **surahs**, find the surah, click **Open records**.
5. Edit `urdu` or `english` on a card. Save. Confirm the change count went up by one.
6. For a repeated English phrase, use **Search & Replace**, preview, then apply only the rows you checked.
7. Open **Diff Inspector** and read the paths.
8. Click **Verify & Export**, read the three checks, and download.
9. Keep the original file. Review the downloaded file before it replaces anything in the app or the repo.

Try the 7-ayah sample first if you want to see a locked Arabic field and a blocked search before touching the real file.

## What the team should expect

- The practice sample is 7 ayahs with `id`, `surah_no`, `ayah_no`, and `arabic_text` already locked.
- A real Quran file with `surahs` and nested `verses` opens as thousands of verse records, with surah names on each card.
- Arabic with harakaat renders in Amiri. Urdu prose renders in Jameel Noori Nastaleeq when that font is installed, and in Noto Nastaliq Urdu otherwise.
- Every edit can be undone until the 60-step history rolls off the oldest step, or until the tab closes.
- The exported file is the deliverable. Send that file onward. The browser does not store it for the next person.

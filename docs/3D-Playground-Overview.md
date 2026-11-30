# 3D Playground: Overview

**Live link (Beta V2.0):** https://vinayvarghese-livspace.github.io/3d-playground/ (or `#renamer` / `#available` / `#my`)
**Source code:** https://github.com/vinayvarghese-livspace/3d-playground
**Current version:** Beta V2.0 on `index.html` — Renamer, Tasks (HH + SF + MTS), Product Replacement (incl. M-DIM), Statistics from Settings.

**Additional inclusion — Presentation board:** https://vinayvarghese-livspace.github.io/3d-playground/presentation/

---

## Part 1: What it is and why we built it (non-technical)

### In one line

3D Playground turns product photos or renders into marketplace-ready images: correctly named, correctly sized, in the correct order. It shows which products are ready to work, who should take them, generates Product Replacement shots via Answerly (including Product Dimension overlays), tracks production statistics, and — separately — hosts a Presentation board for PDP reference layouts by sub-category.

### The problem before

Every product we list on a marketplace needs a set of images, and every set has to follow strict rules:

- **Exact file names.** Each image must be named `EAN_Sequence_ShotCode.png`, for example `8909327036353_02_H-FR.png`. The main image is `8909327036353_MAIN.png`.
- **A different shot list for every product type.** A vase needs different shots from a bedsheet or a pressure cooker. The naming sheet lists 227 product types across Decor, Soft Furnishing, Bath, Laundry, Kitchen, Bakeware and Tableware, and 23 of them have variants with their own shot lists.
- **Exact image specifications.** 3000 × 3000 px, square, PNG, white background.
- **Traceability.** Who prepared the image, and when.
- **PDP reference layouts** lived in decks and sheets that were hard to browse by category, filter by USP / Set / Collection, or share in a clean present mode.

Doing this by hand meant:

| Pain point | What it cost us |
|---|---|
| Looking up the right shot list in a large Excel sheet for every product | Time, and wrong shot codes when the wrong row was read |
| Typing long 13-digit EAN file names by copy-paste | Typos that are hard to spot and get images rejected or mismatched |
| Resizing and converting each image in Photoshop or another tool | Repetitive manual work for every single image |
| Images that came in smaller than 3000 px | Someone had to upscale them one by one in Adobe Firefly, then download, rename and resize again |
| No record of who prepared a file without checking the manually maintained sheet. | No traceability when something went wrong from the file. |
| Every person did it slightly differently | Inconsistent workflow across the team |
| Finding the next ready product meant hunting across Shoot Tracker tabs, Drive folders and the Render Tracker | Double-assigns, missed ready work, and no shared view of what was available |
| Assigning work meant typing into the Render Tracker by hand | Slow, easy to skip a row, and hard for the team to see what each person owned |
| Building a new product from a similar completed one meant recreating every shot manually | Slow Product Replacement, inconsistent prompts, and no shared prompt history |
| Soft Furnishing (SF) and MTS Furniture work lived outside the same Available Tasks view | Split workflows and easy-to-miss ready jobs |
| Product Dimension (M-DIM) arrows were drawn by hand after generation | Extra Photoshop steps and inconsistent overlays |
| No personal view of approved output volume | Hard to see week / month production without mining the Prompt Database |
| PDP presentation decks were static and hard to filter or share | Stakeholders could not jump to a sub-category or present a clean view |

### What 3D Playground does

On the live page there are three tabs: **Renamer**, **Available Tasks** and **My Tasks**. Settings opens Setup, Answerly token, **Statistics**, and Refresh.

#### Renamer

1. **Types the EAN** (exactly 13 digits).
2. **Picks the product type** (and variant if any). Instant shot list with final file names.
3. **Drops in the images.** Batch or per-row.

Then **Generate**: checks images, optional Firefly 2x upscale, 3000×3000 PNG with metadata, one `EAN.zip`.

#### Tasks

1. **Available Tasks** — Shoot Tracker products with a Drive folder + template mapping, not yet assigned. Catalog switch: **HH** (includes the **SF** Shoot Tracker tab) or **MTS Furniture**. Search, filter, group, sort.
2. **Assign** (Vinay, Aman or Ananyo) → live Render Tracker (Artist, PDP Images = Blocked, Start Date). HH path; MTS has no Render Tracker assign yet.
3. **My Tasks** — Active / Completed from PDP Images, drawer with shots, Drive, PDP guideline, props, warnings. Job suggestions keep **T** and **SF** template series separate (SF1 does not borrow SF2 or T history).
4. Header shows **Data last updated** and **Data last sync**.

#### Product Replacement (My Tasks › Start)

1. Choose **Primary** or **Product Replacement** (can continue even without a Completed prior match).
2. Map shots: prior (A) + product refs (B, up to 4 extra). Square **crop** before generate. Prompts from Prompt Database Universal templates.
3. **Generate** via local Answerly bridge (no Adobe required). Rate and **Approve** → Prompt DB (Generation count, Answerly execution / job / result / input URLs).
4. **MAIN** regen after Hero Front / seq 01 D exists.
5. **Product Dimension (M-DIM):** dimension arrow overlays on the M-DIM shot; Apply to export; override base image supported.
6. **Export** one EAN zip. Manual drops skip star rating. Firefly upscale only when needed.

#### Statistics (Settings › Statistics)

Opens **Production statistics** in a new tab (`/stats/`). Shows the signed-in author's approved images from the Prompt Database (Week / Month / All time). Weekends and public holidays are excluded (`holidays.json`).

### How it helps

- **4x manual worktime saving** on rename / resize / upscale.
- **No naming mistakes**; problems caught before upload.
- **One place for ready work** (HH + SF + MTS catalog) and **no double-assigns** on HH.
- **Product Replacement end-to-end:** match → crop → multi-ref Answerly → rate / approve → M-DIM → export.
- **Accountability** via file metadata, Assign, Approve rows, and personal Statistics.
- **Private by default for Renamer images**; PR sends only needed images to Answerly via the local bridge.
- **Nothing to install** for Renamer / Tasks browsing / Statistics / Presentation. PR needs **Setup Answerly.bat**; Firefly **Setup.bat** only if AI upscale is required.

---

## Additional inclusion: Presentation board

**Live link:** https://vinayvarghese-livspace.github.io/3d-playground/presentation/

A separate page on the same GitHub Pages site (not a Playground nav tab). Sheet-driven **PDP reference UI** for browsing and presenting product image sequences by sub-category.

### What it is for

- Find a **Division → Dept → Category → Sub-category** and open that board.
- See reference images from the presentation spreadsheet’s **generated** tab, with brand labels (TITLE), sequence list, and optional videos.
- Filter with the left rail: **USP**, **Set / EACH**, **Collection**, **Custom** (tags from the sheet).
- Switch **Classic** grid vs **3D / PDP** (thumbs + hero).
- **Copy URL** for a deep link; **Present mode** (`?present=1`) hides the finder and rail for a clean stakeholder view.
- **Copy sequence** copies the numbered shot list.
- First-time users get an in-page **Allow Google access** dialog (same pattern as MTS).

### How it helps

- One live board instead of static decks for PDP reference layouts.
- Shareable present links without exposing finder controls.
- Sheet edits appear on the board within about 30 seconds (poll).
- Category tree and board images come from separate read-only Apps Script feeds (no Drive edit scope).

### Technical notes (presentation)

| Piece | Role |
|---|---|
| `presentation/` on GitHub Pages | UI (`index.html`, `app.js`, `nav.js`, `styles.css`, `shot-order.json`) |
| Presentation Board Apps Script | Reads the **generated** tab → board payload (`?action=board`) |
| Categories Apps Script | Finder tree Division → Dept → Category → Sub-category (`?action=nav`) |
| Permissions | Sheets read-only only; JSONP for local/file origins |
| Shot order | `presentation/shot-order.json` ranks known shot names; unknowns sort after |

---

## Part 2: Technical explanation

### Architecture at a glance

| Where | What runs there | Role |
|---|---|---|
| GitHub Pages | `index.html`, `/stats/`, `/presentation/`, setup zip | Live playground, statistics, presentation board |
| User's PC: Chrome | Beta V2.0 shell | Renamer, Tasks, Product Replacement, Settings |
| User's PC: local bridge | Node on `127.0.0.1:5175` | Answerly jobs and/or Firefly upscale |
| Answerly | Image-to-image | Product Replacement generation |
| Adobe Firefly | Optional 2x upscale | Only when AI upscale is needed |
| Apps Script — HH Multi Sheet Reader | Shoot Tracker (incl. SF), Naming, Render Tracker | Task feed, thumbs, Assign |
| Apps Script — MTS Furniture | MTS Sheet1 | Available Tasks when catalog = MTS |
| Apps Script — Prompt Database | Universal + All user + stats | Prompts, Approve, Statistics |
| Apps Script — Presentation + Categories | generated tab + category tree | Presentation board |
| Google Sheets / Drive | Trackers, Prompt DB, presentation sheets, product folders | Source of truth |

**Flow:** Live page loads HH (and SF) from the sheet reader; MTS loads in the background for the catalog switch. Assign writes the Render Tracker (HH). Product Replacement uses the Answerly bridge and Prompt DB. Statistics reads Approve rows for the author. Presentation board is a separate URL fed by its own Apps Scripts.

### Part A: The web page (Beta V2.0)

Plain HTML, CSS and JavaScript. No frameworks.

| File / folder | Role |
|---|---|
| `index.html` + `tasks.js` + `tasks.css` | Live shell: tabs, Tasks, PR, Settings (incl. Statistics) |
| `renamer.html` + `app.js` + `styles.css` + `data.js` | Renamer iframe |
| `mdim-*.js` / `mdim-editor.*` | Product Dimension overlays in PR |
| `dist/3d-playground.zip` | Answerly / Firefly installer |
| `stats/` | Production statistics page |
| `presentation/` | Presentation board page |
| `dashboard/apps-script*` | Task feed, MTS, Prompt DB, Presentation, Categories |

Hash routes: `#renamer`, `#available`, `#my`. Catalog preference (`HH` / `MTS`) in `localStorage`. Author shared with Renamer and Statistics.

### Part B: Local bridge — Answerly and optional Firefly

- **Setup Answerly.bat** → Answerly-only bridge (no Adobe). Settings → Answerly token → Connect bridge.
- Multi-ref: A + up to 4 B as separate Answerly slots; square crop before submit.
- **Setup.bat** only if Firefly 2x upscale is needed (same port 5175).
- Chrome must Allow local / loopback network access once.

### Part C: Tasks, SF, MTS, Assign

- **Available (HH):** GDRIVE + template, not assigned; includes **SF** Shoot Tracker tab. Template names like `SF 1` / `SF1` match with spaces ignored.
- **Available (MTS):** separate feed; first-time Google access dialog; SF/MTS thumbs prefer the 3rd preview image when present. No My Tasks / Assign yet for MTS.
- **Assign (HH, live):** EAN, Artist, PDP Images = Blocked, Start Date; ~30s poll.
- **Job prediction:** T series and SF series stay separate.

### Part D: Product Replacement, M-DIM, Prompt DB

- Crop, template reference thumbs, Answerly execution links, Prompt DB URLs (script v14+).
- **M-DIM (V1.8+):** dimension labels/arrows on Product Dimension shots; Apply to export; override preview after apply.
- Approve writes Generation count, prior/product refs, app version, Answerly ids/URLs.
- Export: rated / approved zip; manual drops skip rating.

### Part E: Statistics (V2.0)

- Settings → **Statistics** opens `/stats/` in a new tab.
- Same author name as My Tasks; Week / Month / All time.
- Data from Prompt Database `action=stats`; holidays / roster in `stats/holidays.json`.

### Why the simple hosting approach

| Choice | Why |
|---|---|
| **GitHub Pages** | One push publishes playground, stats, presentation, and setup zip |
| **Separate `/presentation/` URL** | PDP board for stakeholders without mixing into Tasks nav |
| **Answerly bridge local** | PR without Adobe; Firefly optional |
| **Multiple Apps Script web apps** | Each sheet keeps its own read/write surface; no new database server |
| **Plain HTML / CSS / JS** | No build step |
| **`?v=` cache bust** | Fresh assets after each release |

### How the link and required pieces reach each user

**Everyone:** https://vinayvarghese-livspace.github.io/3d-playground/ — Google sign-in for sheet feeds; enter author name.

**Product Replacement:** Settings → Setup → zip → **Setup Answerly.bat** → Answerly token → Connect bridge. Allow Chrome local access if asked.

**AI upscale (optional):** full **Setup.bat**.

**Statistics:** Settings → Statistics (same author).

**Presentation board:** open `/presentation/` directly (or a copied `?sub=…&present=1` link). Allow Google access once if prompted.

**Shipping:** push for Pages; `tools/make-package.ps1` when the zip changes; redeploy Apps Scripts when backends change.

---

## Version history

### Beta (V1.0) → V1.1 → Tasks path (Oct 2026)

Renamer in browser → AI upscale + EAN.zip → Available / My Tasks + Assign to Render Tracker → production Tasks shell with Data last sync.

### Preview V1.4–V1.5: Product Replacement + Answerly (3–4 Nov 2026)

Answerly bridge, Prompt DB, generate / rate / approve / export. Answerly-only setup split from Firefly.

### Beta V1.6: Production cutover + multi-ref PR (5 Nov 2026)

Tasks + PR on production root. Multi-ref Answerly, MAIN regen, Generation count, manual export drops skip rating, Setup menu rename.

### Preview / Beta V1.7: Crop, template refs, Answerly IDs (6–11 Nov 2026)

Square crop; Drive template thumbs + download; rail zoom; Answerly execution link; Prompt DB input URLs; continue PR without Completed prior; large Drive priors via fast high-res preview.

### Beta V1.8: Product Dimension / M-DIM (13 Nov 2026)

M-DIM overlays in Product Replacement; Apply to export. MTS catalog UI kept out of Beta at this step.

### Beta V1.9: SF + MTS (18 Nov 2026)

HH Available Tasks includes **SF** tab; **MTS** catalog switch on both Beta and Preview. Template matching ignores spaces (`SF1` / `SF 1`). Job prediction keeps T and SF series separate. SF thumbs use third image; MTS first-time Google access dialog.

### Presentation board (hosted 16–23 Nov 2026)

Additional inclusion on GitHub Pages `/presentation/`: category finder, USP / Set / Collection / Custom rail, Classic vs 3D view, shot order, copy sequence / copy URL, present mode, Google access prompt. Presentation tab removed from Playground nav (standalone page only).

### Beta V2.0: Statistics (23 Nov 2026)

Settings → **Statistics** opens Production statistics (`/stats/`) from the Prompt Database for the signed-in author. M-DIM override preview fix after Apply to export (Preview V2.0, same entry point on Beta).

### Summary of changes

| | Beta V1.1 | V1.3–V1.6 | Beta V1.8–V1.9 | Beta V2.0 |
|---|---|---|---|---|
| Core | Renamer + Firefly zip | Tasks + Assign + Answerly PR | + M-DIM, SF, MTS catalog | + Statistics from Settings |
| Where | GitHub Pages root | Same | Same | Same (+ `/stats/`, `/presentation/`) |
| Catalogs | — | HH | HH + SF + MTS | Same |
| Product Replacement | — | Multi-ref Answerly + Prompt DB | + crop, M-DIM, Answerly IDs | Same (+ export/M-DIM polish) |
| Presentation board | — | — | Hosted separately | Present mode, USP tags, finder |
| Personal stats | — | — | — | Week / Month / All time |
| Install for PR | Setup.bat (Firefly) | Setup Answerly.bat | Same | Same |

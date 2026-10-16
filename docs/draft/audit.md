# Draft Mode (experimental): UI audit and Figma handoff

Audited 2026-10-16 on `experimental-draft-mode` (commit `3bd18f1`) against [spec.md](spec.md).

**Figma was not updated.** The Figma plugin (`plugin:figma:figma`) needs authorization before its tools load, so no components or frames were written. Section 3 is the build list for when it is connected. Target file: `H8XygLsOxYDmwr881Cxct5` (the spec and `docs/redesign/figma-ledger.json` agree). `docs/design/figma-state.json` names a different file key (`kYiaaH0pFnSpTfz3uAzMXM`), so confirm the key before writing.

## 1. Audit

### What was checked

- **Code:** the header toggle, setup dialog, board, roster, sync view, store draft actions, sync hook and the sheet route.
- **Stock suite:** `npx vitest run` passes, 37 files and 557 tests. None of them touch draft mode.
- **Running app (dev server, guest, pane localStorage only):** header at 320, 390 and desktop widths; the first-time setup dialog; a seeded draft from an uploaded league; the sync view; the phone Browse tab.
- **Not checked:** the Google Sheets link path (the pane has no route to docs.google.com), signed-in persistence, the phone layout of the setup dialog, and anything in Figma.

### Findings

Severity is about user impact. "Spec" points at the section of `spec.md` that the code misses.

| # | Sev | Finding | Where | Spec |
|---|---|---|---|---|
| 1 | High | **The sign-in button is off-screen at 320 px.** The header's content is 358 px wide. The draft toggle adds 36 px (a 28 px button and an 8 px gap), so the account button starts at x = 330. At 390 px the header fits (measured). | `src/components/mobile/MobileApp.tsx:265-268` | §7 says the phone header fits at 320 |
| 2 | High | **Accept all removes picks from teams with no confirm.** `acceptAllSuggestions` calls `dropPicks` directly. One Release goes through `ReleasePickDialog`, which names the teams. | `src/lib/store.ts:955-967`, `dropPicks` at `:382` | §3 release confirm |
| 3 | High | **Accepting a captain mark skips the Tera checks.** `acceptSuggestion` sets `captain` with no check. `setCaptain` checks the species has a Tera value, the Tera Points, and the points left. So accepting a sheet's `T` can take the draft over budget with no message. | `src/lib/store.ts:945-953` vs `setCaptain` | §3 captains fit the Tera Points |
| 4 | High | **Draft mode has no tests.** Nothing covers the draft store actions, `/api/draft/sheet`, the league parser, the draft layouts, or the draft persistence round trip. The spec's §7 guards are all missing, and there is no fixture workbook. | `tests/` (no file mentions draft) | §7 |
| 5 | Med | **Re-priced and newly banned picks get no sync suggestion.** The spec says each gets an acknowledge suggestion. The code only shows a red chip (`pickProblem`), with no Accept or Dismiss. The chip also never checks the budget, though the setup dialog says picks that "no longer fit" are flagged. Over-budget picks are only seen in the red balance. | `src/components/draft/Roster.tsx:17-24`, `src/lib/draft/draft.ts:165-188` | §4, §2 |
| 6 | Med | **Sync adds ignore the budget and pick limit.** This is intended (the code comment says so), but §3 says the roster stays within both. The two sections disagree, so one has to change. | `src/lib/store.ts:947-948`, `src/lib/draft/draft.ts` | §3 vs §4 |
| 7 | Med | **The Teams panel has no balance.** The heading reads "Draft teams" with a count and nothing else. | `src/components/library/TeamLibrary.tsx:50-53` | §3 |
| 8 | Med | **Captain cards show the list price.** A captain costs its Tera value, and the chip and balance use that (Kyurem: "9 pts Tera Captain"). The board card still shows the tier price ("20 pts"). | `src/components/draft/DraftBoard.tsx:142` | §3 |
| 9 | Med | **Taken cards don't say "Taken by".** The status slot shows the coach's name alone ("Ava"). On the 152 px card, "Drafted" clips to "Draf…" and "Tera 9" wraps onto two lines. | `DraftBoard.tsx:113`, `:141-149` | §5 |
| 10 | Med | **The League sheet entry point is unclear.** It uses the `details` icon, which is also the More details icon on the card and the Details tab, and it's labelled "League sheet" where the spec says "Replace sheet". On a phone it sits alone on its own line with no text. | `DraftBoard.tsx:289`, `:331`; `ExpandedCard.tsx:232` | §5 |
| 11 | Med | **Replace sheet rewrites the teams without saying so.** `startDraft` sets every draft team to competitive, gen 9 and the sheet's format. The dialog only says "Your roster and teams stay". | `src/lib/draft/draft.ts:192-`, `src/components/draft/DraftDialogs.tsx:134-135` | §2 |
| 12 | Med | **The phone toggle has no label, and its icon is hard to read.** On a phone the toggle has `tooltip='none'`, so it is an unlabelled clipboard. Its silhouette matches the Moves tab, which is also a clipboard. | `src/components/shell/Header.tsx:186-189`, `MobileApp.tsx:267` | §1 icons |
| 13 | Low | **Unavailable cards are not disabled.** Drafted, over-budget and full-roster cards accept a click and show a toast. Only taken, banned and unlisted get `aria-disabled`. The spec says unavailable cards are disabled with the reason. | `DraftBoard.tsx:99-154` | §5 |
| 14 | Low | **A sync failure shows no reason on screen.** "Sync failed" appears, and the message is only in a `title` tooltip, so touch users never see it. | `DraftBoard.tsx:212-214` | §2 |
| 15 | Low | **The setup dialog doesn't say what Draft Mode is.** It has the title "Draft mode" and then the form. | `DraftDialogs.tsx:211` | §2 |
| 16 | Low | **Empty phone team.** Draft mode shows an "Open the draft board" link where the spec has the top four suggestions. | `MobileApp.tsx:114-121` | §10 |
| 17 | Low | **Copy drift.** The spec says "42 of 95 pts"; the code says "13 of 40 pts left", which reads better. The coach field is labelled "Coach", not the spec's "which coach are you?". Update the spec. | `DraftBoard.tsx:170-189`, `DraftDialogs.tsx:141` | §3, §2 |

### What works

- **The toggle:** it sits just left of Fancy animations on desktop and phone, with `aria-pressed` and a per-viewer saved state. The first turn-on opens setup. Cancel only closes the dialog (`setDialog(null)`), so the toggle stays off.
- **Upload path:** the snapshot warning shows, and an uploaded league reads "Uploaded file, won't sync" with no sync button.
- **Sync view:** the "N changes on the sheet" pill opens it. Accept, Dismiss and Accept all work, and a single Release that a team uses goes through the confirm.
- **Phone at 390 px:** the header fits. Browse shows the party row, the balance, search, role and support filters, the tier tabs, the roster row and a two-column board. There is no Box tab.
- **Stock behavior:** the stock suite is green (557 tests) with draft mode off.

### Spec and code disagreements to settle

1. **Over-budget sync adds (#6).** Allow it, and say so in §3, or block it with a suggestion that says why.
2. **Disabled cards (#13).** Keep the click-to-toast and reword §5, or use real disabled buttons with the reason shown.
3. **Replace sheet (#10, #11).** Pick one name for the entry point. Show a line in the dialog when a team's format will change.

## 2. Fix before drawing (design decisions)

These change what the frames should show, so settle them first:

- The toggle's icon and its phone labelling (#12).
- The League sheet entry point's icon and label (#10).
- Whether captain cards show the captain cost (#8).
- The header at 320 px (#1): either hide the toggle below a width, move it into the account menu on phones, or accept that the header scrolls.

## 3. Figma build list (once the plugin is authorized)

### Placement

- Put the draft frames on a new **Draft** page, so the stock frames stay as they are. The spec (§7) requires the stock app to look the same with draft mode off.
- **Update every frame that shows the header.** Add the toggle left of the Fancy animations icon. Those are the frames in the spec's §0 table, minus Compare (`14:1149`), which was removed from the app.

### New components (Components page)

| Component | Variants | Notes |
|---|---|---|
| DraftToggle | off, on, hover, focus; desktop and phone | Icon button, `draft` glyph (see #12) |
| DraftBalance | default, over budget (danger); row and stacked | Bold number, muted unit. The Tera part shows only when the league has Tera values |
| SyncStatus | changes pill (accent-soft), synced ago, syncing, sync failed (danger), uploaded (won't sync) | Sync icon button: idle, syncing |
| RosterChip | default, on team (accent border and accent-soft), flagged (danger border and warning), captain (Tera Captain line, pressed toggle, Tera type select), taken (dimmed) | 44 px tall, with a release × |
| BoardCard | available, drafted (accent), taken (dimmed, "Taken by {coach}"), can't afford, roster full, dragging (dashed) | 152 × 164 on desktop; wide on phone. Price, Tera and status line |
| SuggestionRow | add (accent), release (secondary), mark, unmark; with Dismiss | Icon, message, two buttons |
| SourceLine | live Google Sheet, uploaded file | Link or upload icon |
| SheetLinkField | empty, typed, reading, error | Read sheet button |
| ReleaseConfirm | danger, lists the teams it leaves | Refund amount in the copy |

Reuse the existing Tab, Select, SearchField, Button, IconButton, TypeBadge, CardSprite, PokemonIcon, Dialog and Sheet components.

### Frames: desktop (1440 × 900), new Draft page

| Frame | Shows |
|---|---|
| D1 Draft board | Toolbar (52), roster block (79), carousel (183). Three picks, a captain, a changes pill |
| D2 Draft team | Center workspace with the draft copy and the party row |
| D3 Draft sync | Inspector view: Accept all, suggestion rows |
| D4 Setup, empty | Link field, upload button, the snapshot warning |
| D5 Setup, reading | Button busy |
| D6 Setup, parsed | Source line, format, coach, points, picks, Tera Points, unmatched names, rules disclosure |
| D7 Setup, replacing | "Your roster and teams stay" note, pre-filled settings |
| D8 Setup, error | Not-shared message (`NOT_SHARED` in `src/app/api/draft/sheet/route.ts`) |
| D9 Release confirm | Names the teams that use the pick |
| D10 Flagged and taken | A flagged chip and a taken card side by side |

### Frames: phone (390 × 844), new Draft page

| Frame | Shows |
|---|---|
| M1 Browse | Party row, balance, sync status, search, role and support, tier tabs, roster row, two-column board |
| M2 Draft sync sheet | The sheet over Browse |
| M3 Party, empty team | "Open the draft board" link |
| M4 Setup dialog | Confirm how the dialog renders at phone width; the code doesn't say |

### Header frames to update

All desktop and mobile frames that show the header: the `9:2`, `56:4104`, `12:421`, `13:840`, `15:1435`, `18:1874`, `20:2193`, `21:2540` and `21:3176` desktop frames; and the `23:2`, `23:190`, `24:252`, `24:505`, `47:3934`, `47:4123`, `24:691`, `48:773` and `56:4791` mobile frames. These IDs come from the spec's §0 table and were not checked in Figma.

### Flows (new Draft flows page)

1. **First time:** toggle on → setup → paste link → Read sheet → Start drafting → board. Cancel leaves the toggle off.
2. **Resume:** toggle on → board at once, no dialog.
3. **Exit:** toggle off → the stock library comes back.
4. **Draft a Pokémon:** click a card → roster chip. A taken card or a full roster → toast, no change.
5. **Sync:** changes pill → sync view → Accept, Dismiss or Accept all. A Release that a team uses → confirm.
6. **Replace sheet:** League sheet icon → setup (replacing) → Save → re-priced roster and flagged chips.
7. **Static upload:** Upload .xlsx → warning → "Uploaded file, won't sync".
8. **Errors:** a link that isn't a Google Sheet, a sheet that isn't shared, a failed sync.

### Icons and tokens

- The code added five icons: `draft`, `sync`, `link`, `upload`, `captain`. Add them to the Icons component at 16 px. `draft` needs a new glyph first (#12).
- `warning`, `external`, `check`, `trash`, `close` and `details` already exist.
- No new color tokens. The draft UI uses `accent`, `accent-soft`, `danger`, `muted`, `line` and `hover`.

## 4. Steps to finish

1. Authorize the Figma plugin (`/mcp`).
2. Settle the four design decisions in section 2.
3. Build the components, then the Draft page frames, then the flows.
4. Update the header frames.
5. Fix the High findings (#1 to #4) and add draft tests before the feature ships. The Figma work doesn't block them.

## 5. Resolution (2026-10-16)

Each finding above, with what changed. "Partly" means something is still open, stated in the row.

| # | Status | What changed | Checked by |
|---|---|---|---|
| 1 | Fixed | The wordmark hides below 360 px, so the sign-in button fits at 320 px. | Browser at 320 px: header 320 px wide, sign-in at x 285–313 |
| 2 | Fixed | Accept all applies the rest. A release that would take a pick off a team stays listed for its own confirm, and a toast says so. | `draft-store`, `draft-app` |
| 3 | Fixed | A sheet captain mark that doesn't fit the Tera Points or points waits, with the reason, and stays listed. The user's own marks were already refused with a reason. | `draft-store` |
| 4 | Partly | 46 draft tests added across the parser and route, the logic and store, and the UI. Still open: phone-layout Draft Mode tests and a signed-in persistence round trip. | `draft-sheet`, `draft-store`, `draft-app` |
| 5 | Fixed | Repriced and newly banned picks raise "Got it" suggestions. The balance says when the draft is over a limit. Over-budget picks are flagged in that line, not on each chip. | `draft-store` |
| 6 | Fixed | Decided 2026-10-16: sync adds and captain marks that don't fit the points, picks or Tera Points are blocked with the reason and stay listed. Accept all checks them in order. Spec §3 and §4 say so. | `draft-store` |
| 7 | Fixed | The Teams panel shows the balance in Draft Mode. | `draft-app` |
| 8 | Fixed | A drafted captain's card shows its Tera cost, as the roster does. | `draft-app`, browser |
| 9 | Fixed | Taken cards read "Taken by Ava". Price and Tera sit on one line and the state on its own, so nothing clips. | `draft-app`, browser at desktop and phone |
| 10 | Fixed | The sheet control is "Replace sheet" with a link icon. On a phone it sits in the sync row. | `draft-app`, browser |
| 11 | Fixed | The dialog says when the draft teams move to the sheet's format. | Code review; not tested |
| 12 | Partly | The toggle's icon is now a trophy, not a clipboard like Moves. On a phone it still has no visible text. A visible label would change the stock header with Draft Mode off, which the spec forbids, so this needs a design call. | Browser |
| 13 | Fixed | Every card that can't be drafted is `aria-disabled`. A click still says why. | `draft-app` |
| 14 | Fixed | A failed sync raises a toast with the reason. | `draft-app` |
| 15 | Fixed | The setup dialog opens with one line on what Draft Mode is. | `draft-app` |
| 16 | Fixed | The phone's empty-team starters are the roster picks first, then the open board picks. The spec describes this. | Browser |
| 17 | Fixed | Spec wording now matches the code: the balance line and the Coach field. | Spec review |

Decision on finding 6 (blocked, not flagged): a sheet pick can't push the draft past a limit, so the only way over is a Replace sheet that lowers a limit or a price rise. Both show in the balance's over-limit line.

Also fixed while here: the sync sheet's error text now reaches the toast, and `normalizeDraft` prices a saved pick that has no price snapshot at the sheet's current price.

Figma was not touched. Everything is uncommitted in the working tree.

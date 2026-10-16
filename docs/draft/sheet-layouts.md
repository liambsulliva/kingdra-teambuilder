# Draft Mode: league sheet layouts

Researched 2026-10-16 on `experimental-draft-mode` (commit `627d112`), for [spec.md](spec.md) §1 (the workbook contract). Every sheet was read the way the app reads it: `export?format=xlsx`, then the raw XML (cells with cached values and formulas, merges, comments, data validations, drawing anchors), then `parseLeague` from `src/lib/draft/league.ts` run on the same bytes. Text in the sheets is quoted as data.

Cell references are `sheet · tab!range`. Sheet short names:

| Short | Sheet id | Title (export file name) | Fetched |
|---|---|---|---|
| **W23** | `1Q9Xxm9kkW1zNlKHJCCIYVVVGVd_tr4Cv-4DI5RFXcV0` | Woodson Drafters Winter League Doc 2023 | yes |
| **S24** | `1JDh4bpWypC3HsTbAOp0gOrmH5394okg452gjj-CRFlY` | Woodson Drafters 2024 Summer League | yes |
| **W24** | `1DJbASS60CrDYndLjnPygHuKAybQNWfyAWZRpUVRQjFA` | Woodson Drafters 2024 Winter | yes |
| **S25** | `1QkmiW-IMUH6Og0PVjHGXmTfzwk2Z9vx0F7qzCWCHpzY` | Woodson Drafters 2025 Summer League | yes |
| **S26** | `1w9kgHgPIwzGx_GyodCHjfgM9Rvx0nLtvtn1gHfY8LVY` | Woodson Drafters 2026 Summer League (current; the parser's model) | yes |
| **PT** | `1Z0sM97Id16_POLZ4Rlh3Hgki5YEVm2RRJ9IVw696h-o` | Template V4.0 - Draft Planning (gid 1029151643 is its READ ME tab) | yes |
| **PD** | `1dgxOZFqTuCbeMBHwAtvKkimhiJvORTilc6GzpaOmHTk` | Spring Seasonal 2026 - Draft Pools Doc (Pools #17-#32). The league sheet PT's example link points at (PT · Draft Planning!C6) | yes |
| **L5** | `1uUEWyjN6dL300PmSH59D2mtt2o2BsGuImZpGO3ox3RI` | Template V5.0 - League Doc (Bo1, 8-20 Coaches, 6-10 Weeks) | yes |
| **L5b** | `1DXTKKgxEYskdvUURBya4MtogR0hEYGdPyA3W5Wko7tA` | Template V5.0 - League Doc (Bo3, 8-20 Coaches, 6-10 Weeks) | yes |
| **L4** | `1AtaH1yNWG8qbovFw0ZoW-pLTWXmQq1brsLjiCtYz2N0` | Draft League Sheet Template - 8-32 Coaches (the "old" league template) | yes |
| **EB** | `1o1xtv7o_eBbxnW3JcMV1aik6YWtvJveAbR_666Z4CqA` | Draft League Example Draft Boards - 2026 | yes |

PD, L5, L5b, L4 and EB were not in the brief. They are the upstream league templates and sample boards that the Smogon resources thread lists next to PT ([Draft League Resources](https://www.smogon.com/forums/threads/draft-league-resources.3716128/)). The `spo.ink` links there resolve through `smogon.com/spoink/…` to these ids: `league_doc_template_8_20_coaches` → L5, `…_bo3` → L5b, `draft_planning_template` → PT, `draft_league_example_draft_boards_2026` → EB. L4 is linked directly as the outdated 8-32 coach template. PT is a coach's planning sheet, not a league sheet: it IMPORTRANGEs a league's pool tab (PT · Current Pool!C3, `IMPORTRANGE('Draft Planning'!C6, 'Draft Planning'!C8&"!C3:EC")`). So "the template's generations" means the league docs PT reads (PD, built from L5) and their format variants. Section 3 covers them.

## 0. How today's parser does

| Sheet | Result |
|---|---|
| W23, S24, W24, S25 | Throws "couldn't find a Tiers tab". No tab is named `Tiers`, `Dex` or `Drafts`. The board is `Draft Board`, the dex is `Pokédex`, the picks are `Draft` (W23) or `Draft list`. Renaming the tabs would not help: the board has no `Pokemon` header row, the dex says `Pts.`, not `Points`, and the pick blocks have no `Coach Info` or `Pick n` labels. |
| S26 | Parses. 261 tiers (17 to 1 pts), **0 with a Tera value** (the Dex `Tera` column E17:E958 is empty), 8 banned, 4 complex bans, 16 coaches (Hudders and Sean have 11 picks, everyone else 10), 0 captains (no `T` anywhere in Drafts), 0 unmatched. Budget points 95 (Drafts!BR16), 95 (Data!E26) and 85 (Rules!B5). Tera Points 10 (Drafts!BW16). Picks 11 (Rules!B5) and 12 (pick rows). Format `gen9championsou`, level 50, 8 enforced lines and 2 not enforced. |
| PT, PD, L5, L5b, L4, EB | Each throws the same Tiers error. |

## 1. Per-sheet inventory

### S26: Woodson 2026 Summer (current)

Tabs: Rules, Projected Schedule, Match List, Drafts, Tiers, Schedule (hidden), Dex, T17–T20 (hidden team sheets), Moves, Data, Pokemon Data (hidden).

- **Tiers.** Row 1 groups the blocks: `Ubers` (I1:BJ1) and `Non-Ubers` (BL1:FA1). Row 3 holds the block labels: `Banned` (B3:C3), `Complex Bans` (E3:G3), then **numbers** 30 … 1 (I3, then N3 `=I3-1` and so on, every 5 columns to EX3). Row 4 holds the sub-headers: `Pokemon` with no accent (B4:C4, E4:G4, I4:J4, … merged two wide) and `Tera` (K4, P4, … EZ4). Each priced block is 5 columns: sprite (I, an `IMAGE` VLOOKUP with no cached value), name (J, a `SORT(FILTER(Dex…=I3))` spill), Tera (K, Dex column E), team (L, a VLOOKUP into Data!P3:W), spacer (M). Banned names are at C5:C12 (Dex points = 99). Complex bans: species F5:F8, move G5:G8 (`=Data!$J$2:$K958`), with move casing varying ("Shed tail" at G7, "Shed Tail" at G8). The data stops at row 25. Comments: CV8 "Floette-Eternal Forme", DF24 "Can be either gender as base form".
- **Dex.** A1 holds an instruction ("…To Ban, put in 99 in the points column. Complex bans are in Data."). A3:E14 is a settings block of T/F flags in column E (Paldea Dex F, National Dex T, sprite sets, level 100/50/5). The header row is 16: A16 `Draft Board`, B16 `Team Sheets`, C16 `Pokémon`, D16 `Points`, E16 `Tera`, F16 `Pokémon - NatDex`, G16 `Spe`, … Y16 `Pokémon - PalDex`. Data starts at row 17. The tab has three "Pokémon" columns.
- **Drafts.** Two bands of 8 coach blocks, 8 columns apart (E, M, U, AC, AK, AS, BA, BI). Band 1: B2 `Coach Info` (B2:B3 merged), coach names E2, M2, …, BI2, with `Pick 1`…`Pick 12` at B4:B15. Band 2: B18 `Coach Info`, `Pick n` at B20:B31. Per block: name E (E:F merged, validated against Dex!C:C), points G, Tera value H, sprite I, `T` marker J, counted cost K (`=IFS(J="",G,J="T",H)`). Coaches 9 and 10 (BQ, BY) are hidden slots for the 20-coach setting (BQ2 `=IFS(Data!$D$24=True,"",…)`). Their pick-12+1 row holds `Total Points:` BQ16 → BR16 95, `Tera Points:` BU16 → BW16 10, and `Total Points:` BY16 → BZ16 95. 18 cell comments say "Mega" (for example E7, U5).
- **Data.** B1 `Coach Data`. Header row 2: B `Team Name`, C `Coach`, D `IGN`, E `Logo`, F `Abbrv`, G `TZ`, with 16 teams at B3:C18. I1 `Complex Bans`, J2:K5 (species, move). B24 `How many people are participating?`, C24:C27 `8?` `12?` `16?` `20?`, flags D24:D27 = 0 0 1 0. E24 `Total Points:` (E24:E25 merged) → E26 95. F24 `Tera Points:` → F26 empty. E27 `Free Agents` / F27 `Coach Trades` → E29 5 / F29 5. B28 `Format?`, C28 `Singles?` D28 0, C29 `VGC?` D29 1. Standings and stats are at M1:CE.
- **Rules.** One column, merged B:J. Headings: B2 `Draft Rules`, B13 `Battle Rules`, B23 `Battle Clauses`, B33 `Transactions`, B41 `Scheduling and Extensions`. Budget: B5 "You have 85 points to draft 10-11 Pokemon". Format: B15 "Champions OU format". Level: B17 "Battles are played at level 50".
- Tera Captains are marked by a `T` in the block's J column (Drafts!J4:J15 and so on). None are set yet.

### W23: Woodson Winter 2023

Tabs: Rules, Projected Schedule, Coach Rules, Draft Board, Draft, Schedule, Data, Pokédex.

- **Draft Board.** Labels sit in row 3, merged two wide: C3 `Banned`, F3 `Tera Banned`, I3 `19 Points`, L3 `18 Points` … BK3 `1 Point` (singular), BP3 `Drafted`. Blocks are 3 columns (sprite, name, spacer): sprite I5 (`IF(…VLOOKUP…'Pokédex'…)`, no cached value), names J5:J421 (`FILTER('Pokédex'!G, 'Pokédex'!D = SPLIT(I3," Points"))`). Banned is C/D (Pokédex points = 99). Tera Banned names are typed at G5:G16 (for example G5 "Basculegion-Female"). The Drafted block lists names at BP5:BP… with `X` at BQ. There is no "Pokemon" or "Tera" header row. Names use regional prefixes ("Alolan Ninetales" Y5, "Galarian Zapdos" V6, "Hisuian Samurott" S9). Comment S14: "Take Heart Banned".
- **Pokédex.** Header row 1: B1 `GitHub Name`, D1 `Pts.`, E1 `Spr.`, F1 `D.Spr.`, G1 `Pokémon`, I1 `Spr.`, J1 `Types`. Row 2 is a `-` placeholder. Data starts at row 3. Banned is D = 99 (D3 "arceus" 99). B is a Showdown-style id (B4 "exeggutor-alola" in the other sheets of this family).
- **Draft.** No coach names and no pick labels. Two bands of 4 team blocks, 8 columns apart (D, L, T, AB). Band 1: the logo is an `IMAGE` at D4:F6, the team name at G4 (G4:J4, "Snowpoint Samurotts"), `5 F/As` at H5, `Record:` at G6. Picks: points D7:D17 (VLOOKUP into Pokédex), names F7:F17 (validated against `'Pokédex'!$G$2:$G39`). Footer row 19: D19 `Pts.Rem.` → F19 `=Data!E17-SUM(D7:D18)`, and H19 `TPts.Rem.` → J19 `=Data!E18-SUM(IF(ISBLANK(H7:H17)=FALSE,D7:D17,""))`. Band 2 has its team names at row 22, picks at 25:35 and the footer at row 37.
- **Tera Captains** are a non-blank cell in column H of the pick row (J19's formula). In this file those cells are `=IMAGE(".../tera_type_normal_symbol…")` formulas with no cached value (Draft!H16, Draft!AF29). `xlsx.ts` drops cells without a `<v>`, so the app can't see them.
- **Data.** Header row 1: B `ID.`, C `Coach Name`, D `Team Name`, E `Acr.`, rows 2–15. Budget: D17 `Budget` → E17 115, D18 `Tera Budget` → E18 15. The team names here ("LA Wakers" …) do not match the Draft tab's teams ("Snowpoint Samurotts" …). This tab is stale.
- **Rules.** Two columns: C holds an item number ("1", "#5") or a section heading, D holds the text. Headings sit in C with D empty (C4 `Draft`, C10 `Terastalisation`, C17 `Free Agency and Trades`, C24 `Battles`, C30 `League Table and Playoffs`, C35 `Battle Clauses`, C44 `Extensions and Uploads`). Picks: D6 "Each coach will draft between 9 and 12 Pokemon". Tera budget: D11 "Teams will have 15 points to spend on Tera Captains". Captain cost: D12 "costs the same as the price you drafted it for". Captain cap: D15 "You can only Tera captain Pokemon 9 points and under". Tera ban list: D16 ("The following Pokemon are banned from being made Tera captains;\n- Basculegion\n- …"). Clauses as a bullet list: D36 ("The following Smogon clauses are in effect:\n- Sleep Clause …\n- Evasion Clause\n- OHKO Clause\n- Endless Battle Clause"). List bans: D37–D39 ("Moody, Sand Veil and Snow Cloak are banned"). Prose complex ban: D41 ("Take Heart is banned on Manaphy"). Level: D27 "Level 100".

### W24: Woodson 2024 Winter

Tabs: LEAGUE (cover), Rules, Projected Schedule, Draft Board, Draft list, Auctionables, Pokédex.

- **Draft Board.** The same layout as W23, with C3 `Banned`, F3 `Tera Banned`, I3 `14 Points` … AV3 `1 Point`, BA3 `Drafted` (14 tiers). The Drafted names are lower case (BA5 "pecharunt", BA7 "hisuian zoroark"). Complex bans are cell **comments** (Y9 "Speed Boost Banned").
- **Pokédex.** Same header as W23 (B1 `GitHub Name` … G1 `Pokémon`, J1 `Types`). Here J holds the 19 Tera types, and I2 is a `HYPERLINK("tera-"&J2, IMAGE(…/sprites/types/Tera…))` list.
- **Draft list.** C3 `Draft Order` with numbers C4:C19 and lower-case coach names D4:D15. Two bands of 6 coach blocks, 8 columns apart (F, N, V, AD, AL, AT). Block header: F4 `Total Points:` (merged F4:H6), the coach name at I4 (I4:L4, "Trystan"), and I6 `=SUM(F7:F18)`. That last cell is the points **spent**, not the budget. Picks: points F7:F18, names H7:H18 (H:I merged), mostly lower case ("galarian zapdos" AN7). Band 2 has its header at row 22, picks at 25:36 and the sum at row 24.
- **Tera Captains** are floating images (`xl/drawings/drawing5.xml`) anchored on cells beside the pick: AB14, AR15, AJ33, J35, K35, AX35 and AZ35. There are comments with the type on those cells ("Ground" K35, "normal" J35). Two images on one row (J35, K35) are one captain with two Tera types.
- **Rules.** The same two-column layout as W23. Budget: D6 "Each coach will draft between 10 and 12 Pokemon within a 100 points budget". Tera budget: D10 "Teams will have 10 points to spend on Tera Captains". Captain cap: D14 "6 points and under". Prose complex bans: D40 ("Speed Boost is banned on Blaziken. Sheer Force is banned on Landorus.").
- **Auctionables.** A2 `15 Points`, with names at B4:B11, plus auction rules D2:E12. This is a fixed-price block outside the board.

### S24: Woodson 2024 Summer

Tabs: LEAGUE, Projected Schedule, Rules, Draft list, Match List, Draft Board, Pokédex, MVP Race.

- **Draft Board.** Like W23, with 19 Points … 1 Point plus Banned, Tera Banned (32 names) and Drafted (C3, F3, I3…BK3, BP3). Comments: J9 ("Don't Draft Me, I am on my Throne."), P10 "Sheer Force Banned", S15 "Take Heart Ban", AN7 "Speed Boost Banned".
- **Draft list.** C3 `Draft Order` with coach names D4:D19 ("Kyle", "Abby", …). Two bands of 8 **team** blocks, 8 columns apart (F, N, V, AD, AL, AT, BB, BJ). Team name at I4 ("Celestic Town Celebis"), F/A count at J5 ("2 F/As"). I5 `=VLOOKUP(I4,{Data!C2:C15,Data!E2:E15},…)` points at a Data tab that doesn't exist. Picks: points F7:F18, names H7:H18. Footer: F19 `Pts Spent` → H19 `=SUM(F7:F18)`. Z19 `TPts Spent` appears once, with no value. Band 2 has teams at row 22, picks 25:36 and the footer at row 37. Nothing in the sheet links a coach to a team.
- **Tera Captains** are floating images (drawing4.xml) anchored at L15, AX15, AA16, AI17, … with no comments.
- **Pokédex** has the same header as W24.
- **Rules.** The same layout. No point budget is stated. Picks: D6 "Each coach will draft between 10 and 12 Pokemon". Tera budget: D10 "16 points to spend on Tera Captains". Captain cap: D14 "9 points and under". The tera ban list at D15 is "- " bullets and includes "Paldean Tauros Aqua".

### S25: Woodson 2025 Summer

Tabs: LEAGUE, Projected Schedule, Draft Board, Draft list, Rules, Pokédex, Match List.

- The layout is identical to S24's (Draft Board labels C3…BK3 and BP3; Draft list blocks F…BJ; footer `Pts Spent` F19 and F37). The differences:
  - The Draft Order D4:D19 lists **team** names ("Turffield Trapinch", "snowpoint spinda"), and they are shortened or re-cased compared with the block headers (I4 "Turffield Trapinchs").
  - Rules D6 "Each coach will draft between 10 and 12 Pokemon with a budget of 120 points.".
  - The tera ban list at D15 is newline-separated with no bullets and mixed case ("vivillon", "munkidori").
  - Captains are floating images on Draft list (36 anchors, for example AP11, AQ11 and AR11 on one row).
  - Draft Board comments: J7, S12 "Sheer Force Ban", S14 "Take Heart Ban".

### PT: Draft Planning template V4.0 (upstream, coach side)

Tabs: READ ME, Draft Planning, Current Pool, Pokémon Search, Data (hidden), Pokédex (hidden), Type Chart (hidden).

- **READ ME** C3:C19: "This document will only work for Smogon Draft League tournaments" (C3). The user pastes the league link at Draft Planning!C6, picks a pool at C8 and a username at C10 (C9–C11). Movesets are Gen 9 National Dex (C16).
- **Draft Planning.** Plan blocks with header row 3 (H3 `C.`, I3 `Spr.`, K3 `Pokémon`, repeating), a plan title at H5 `Plan #1`, and picks at K6:K13. Costs come from `REGEXREPLACE(K6:K13," \((T|Z)\)","")`, using the captain price column when the name ends in `)` (H6). **A captain is a `(T)` (Tera) or `(Z)` (Z-Move) suffix on the pick name.**
- **Current Pool** mirrors the league's `Pool #n!C3:EC` (see PD).
- **Data.** P1 `Pokémon` (with "X (T)" twins in Q), T1 `Pts.`, U1 `Ter.` (the comment on U1 is "Tera Points Cost"). E67 `Gimmick` → E68 `Tera`, E70 `Gim Budget` → E71 28.

### PD: Smogon Spring Seasonal 2026 pools doc (a league sheet built from L5)

Tabs: Cover, Pool #17 … Pool #32, Filterable Draft Board, Data, Pokédex. Cover C21: "Spreadsheet by Princess Autumn."

- **One tab per pool, each a self-contained league** (Pool #17 … #32 have identical shape, 3689 cells each).
  - **Draft order:** C5 `Draft Order`, then rows 6–13 with C (number), D (Smogon ID) and E (name). C14 `Discord Tags`, C24 `Pool Staff`.
  - **Team blocks:** two bands of 4, 5 columns apart (G, L, Q, V). Header row 3: G3 `C.`, H3 `Spr.`, J3 `Pokémon` (the I column holds a hidden dex id like "0908"). The coach name is at G5 (`=$E$6`). Picks are at J6:J13 (8 picks). Footer row 14: G14 `=90-SUM($G$6:$G$13)`, points left, with the budget hard-coded in the formula. J14 is Tera Points left, `IF(Data!$E$68="Tera", Data!$E$71-SUM(… names containing "("))`. Band 2: names at G16, picks 17–24, footer 25. Captains are the `(T)` suffix ("Raging Bolt (T)" J8, "Weezing (T)" J12).
  - **Tier board, in the same row 3 to the right of the team blocks:** AA3 `20 Points` … DR3 `1 Point`, then DW3 `Tera Banned`, EA3 `Banned`, EG3 `Drafted`. Priced blocks are 5 columns: sprite AA, dex id AB (a string, "0038.001" for forms), name AC, Tera cost AD (a number, or `-` when the species can't be a captain), spacer. Row 4 has a helper number above the second block (AG4 `REGEXEXTRACT(AF3,"\d+")`). The data starts at row 5.
- **Data.** P1 `Pokémon`, Q "X (T)", R/S dex ids, T1 `Pts.`, U1 `Ter.`. Values are **text** ("17", "-", "99"). 99 = banned, `-` in Ter. = Tera banned (Garchomp: T 17, U `-`). Gimmick settings at E67:E71 as in PT. Z1 `In Use` → Z2 `SV`. AB1 `Colours` → AB2:AG10 lists the format presets (see §3).
- **Pokédex.** B1 `P.# T/Z.` (the comment on B1 is "Pokédex Number including Tera/Z"), C1 `C.`, F1 `Pokémon`, N1 `GitHub Name`.

### L5 / L5b: League Doc template V5.0 (Bo1 / Bo3)

Tabs: Setup, Cover, Rules, Draft, Draft Board, Schedule, Standings, Pokémon Stats, MVP Race, Match Stats, Transactions, Team Page Template, Data, Pokédex, Type Chart. L5b has the same Draft, Draft Board and Pokédex layout (only sample data differs: L5b · Draft!F6 "Bulbasaur", Draft Board!FG5).

- **Setup.** The `Metrics`/`Inputs` key/value list is F4:G17:
  - F5 `League Name:`
  - F7 `Players:` 10 (validated as a decimal ≥ 8)
  - F8 `Weeks:` 10
  - F9 `Points Budget:` 115
  - F10 `Mechanic:` G10 `Terastallization`, a list of "Terastallization,Z-Moves,None". H10 holds the suffix letter `T` ("DO NOT EDIT THIS CELL").
  - F11 `Mech. Budget:` 28
  - F12 `F/A. Limit:` 7

  The coach table is J4:L24 (`ID.`, `Coach Name`, `Team Name`). The tier list is O4:P (O `C.`, P `Pokémon`), with each species twice, once as "X (T)" carrying its own price (Tera tax).
- **Draft.** Header row 3 repeats `C.` `Spr.` `Pokémon` in 10 blocks, 5 columns apart (C, H, M, …, AV). Identity row 5: C5 the coach id (`=Setup!$J$5`), E5 the coach name. Picks are at F6:F17 (12), validated against `'Pokédex'!$L$2:$M` (names and "(T)" names). Footer row 18, unlabelled: C18 `=Setup!$G$9-SUM(C6:C17)` (points left) and F18 the Tera points left (used only when Setup!H10 = "T"). Band 2: identity row 20, picks 21–32, footer 33. Setup!D56 says to note captain changes as "Spectrier (T)".
- **Draft Board.** C3 `Banned`, G3 `Tera Banned`, K3 `30 Points` … EZ3 `1 Point`, FG3 `Drafted`. Priced blocks are 5 columns: sprite, id, name, Tera cost (`-` = can't captain), spacer (for example BI3 `20 Points`: BJ5 "1006", BK5 "Iron Valiant", BL5 "-"). Banned is a 3-column block (sprite, id, name). There's a helper at BO4.
- **Pokédex.** B1 `PMD#.`, C1 `P.#`, D1 `TP.#`, E1 `GitHub Name`, F1 `Smogon Name`, H1 `Pts.`, I1 `M.Pts.` (Mechanic points, 99 = Tera banned), L1 `Pokémon`, M "X (T)", P1 `Mega Stone`.
- **Rules.** Bullet column C (`✵`), text in D:
  - D4 "You have up to 120 points with which to draft 10-12 Pokémon."
  - D8 "Declare two Tera Captains equal to or less than 28 points."
  - D9 "The following Pokémon may not be Tera-Captains:\n- …"
  - D13 "…played in the [Gen 9] Draft tier…"

### L4: League Sheet template, 8-32 coaches (old)

Tabs: Setup, Cover, Rules, Draft, Draft Board, Pool A Board, Pool B Board, Transactions, Schedule, Match Stats, Standings, MVP Race, Pokémon Stats, Playoffs, Team Page Template, Pokédex, Data.

- **Setup** G5:H18:
  - G7 `Points Budget:` 120
  - G9 `Mechanic:` H9 (a list of "Terastallization,Z-Moves"), I9 `=IFS(…"T"…"Z")`
  - G10 `Mechanic Tax:` H10 (Yes/No) with a multiplier at I10. The comment on I10 says a 19-point Pokémon at 1.25 tax costs 23.
  - G14 `Players` (an even number from 8 to 32; the comment on H14 says more than 16 players needs two draft pools)
  - G15 `Draft Pools` (1 or 2)
  - The tier list is AB4:AC (`Pokémon`, `Pts.`), using "Mega Venusaur" naming (AB8) and `-` for unpriced.
- **Draft.** Row labels: C7 `Coach:`, C8:C19 `Pick #1:` … `Pick #12:`, C20 `Pts.Rem.:`. Header row 3 repeats `Pts.` `Spr.` `Pokémon` in 8 blocks, 4 columns apart (E, I, M, …, AG). The coach id is at E7 and the name at G7. Section titles E5 `Draft Pool A` and E37 `Draft Pool B` each hold two bands.
- **Draft Board** (and Pool A/B Board). C3 `Banned`, F3 `Tera Banned`, I3 `30 Points` … CR3 `1 Point`, CW3 `Drafted Pokémon`. Blocks are 3 columns (sprite, name, spacer), the same shape as W23–S25.
- **Pokédex.** B1 `GitHub Name`, C1 `Smogon Name`, D1 `PMD Reference`, F1 `Pts.`, I1 `Pokémon`.

### EB: Example Draft Boards 2026 (tier lists to copy into L5)

- Cover P4:P17 lists the supported formats: SV, SV NatDex, SS, SS NatDex, USUM, ORAS, BW, DPP, ADV, SV Low Tier, SV NatDex Ubers, SV AAA, SV VGC, SV Doubles (Coming Soon). K15 says EB "does not work directly with our template sheet".
- **Tera Draft Boards:**
  - C3 is a format selector
  - E3 `Banned`, I3 `Tera Banned`
  - M3 `20 Points` … DD3 `1 Point`, in 4-wide label merges with a 5-column stride
  - BF3 reads `11 Point` (singular, a typo)
- **Other Draft Boards** (no Tera): E3 `Banned`, then I3 `20 Points` … CG3 `1 Point` in 3-wide merges with a 4-column stride. There is no Tera Banned block. AS3 also reads `11 Point`.
- **NatDex Ubers Draft Board:** C3 `Banned`, G3 `30 Points` … DS3 `1 Point`. Names use "Mega X" prefixes ("Mega Lucario" AG6, "Mega Mewtwo Y" I7).
- **Format Rules** gives the per-format budgets and gimmicks in prose:
  - D6 "The point limit is 115 points, for 9-12 Pokémon, with draft pools of 8-12 players."
  - D13 "Terastallization is banned." (SV NatDex)
  - D19 "Dynamax/Giganatamax is banned." (SS)
  - D20 complex bans "Cinderace may not have the ability Libero."
  - D38 "The point limit is 90 points, for 8 Pokémon" (BW)

## 2. Differences across the sheets

| Landmark | W23 | S24 | W24 | S25 | S26 | PD / L5 (upstream) |
|---|---|---|---|---|---|---|
| Board tab name | Draft Board | Draft Board | Draft Board | Draft Board | **Tiers** | Pool #n / Draft Board (L4: + Pool A/B Board) |
| Price label | `19 Points`, `1 Point` | same | same | same | **bare number** 30…1 (formulas) | `N Points`, `1 Point` (EB: `11 Point` typo) |
| Label row | 3 | 3 | 3 | 3 | 3 (+ group row 1, sub-header row 4) | 3 |
| Sub-header row | none | none | none | none | `Pokemon` / `Tera` (row 4) | none (L4: none) |
| Block width | 3 (sprite, name, ·) | 3 | 3 | 3 | 5 (sprite, name, Tera, team, ·) | 5 (sprite, id, name, Tera, ·); L4 3 |
| Banned block | `Banned` | `Banned` | `Banned` | `Banned` | `Banned` | `Banned` |
| Tera-banned | `Tera Banned` block | block | block | block | none (blank Tera value) | `Tera Banned` block + `-` in Tera column |
| Complex bans | rules prose + board comment | comments | comments + prose | comments | **`Complex Bans` block** + Data!I1 | rules prose |
| Drafted list | `Drafted` + X | same | same | same | team column in each block | `Drafted` (L4 `Drafted Pokémon`) |
| Dex tab | Pokédex | Pokédex | Pokédex | Pokédex | **Dex** | Pokédex (+ PD Data, L5 Setup O:P) |
| Dex header row | 1 | 1 | 1 | 1 | **16** | 1 |
| Dex name / points / Tera | `Pokémon` / `Pts.` / none | same | same | same | `Pokémon` / `Points` / `Tera` | `Pokémon` / `Pts.` or `C.` / `Ter.` or `M.Pts.` |
| Dex id column | `GitHub Name` | same | same | same | none | `GitHub Name`, `Smogon Name`, `PS! Name`, `P.#` |
| Ban sentinel | 99 | 99 | 99 | 99 | 99 | 99 (text in PD Data) |
| Picks tab | **Draft** | Draft list | Draft list | Draft list | **Drafts** | Pool #n / Draft |
| Block identity | team name | team name | **coach** name | team name | **coach** name | coach name |
| Identity position | G4 above picks | I4 | I4 (beside `Total Points:`) | I4 | `Coach Info` row label | header triple row 3, name row 5 (L4: `Coach:` label) |
| Pick labels | none | none | none | none | `Pick 1` | none (L4: `Pick #1:`) |
| Picks per block / bands | 11 / 2 | 12 / 2 | 12 / 2 | 12 / 2 | 12 / 2 | 8 / 2 (PD), 12 / 2 (L5) |
| Block stride | 8 | 8 | 8 | 8 | 8 | 5 (L4: 4) |
| Footer | `Pts.Rem.`, `TPts.Rem.` | `Pts Spent`, `TPts Spent` | (sum under name) | `Pts Spent` | `Total Points:` / `Tera Points:` in a hidden block | unlabelled points left / Tera left |
| Tera Captain mark | IMAGE formula in col H | floating image | floating image + comment | floating image | `T` in col J | `(T)` / `(Z)` name suffix |
| Budget source | Data `Budget` E17 | none stated | rules prose | rules prose | Drafts/Data `Total Points:` + rules | Setup `Points Budget:` / formula / prose |
| Tera budget source | Data `Tera Budget`, prose | prose | prose | prose | `Tera Points:` | Setup `Mech. Budget:` / Data `Gim Budget` / prose |
| Coach ↔ team map | Data C:D (stale) | none | n/a | none | Data B:C | Setup J:L |
| Rules layout | number col C + text col D | same | same | same | single merged col B | `✵` col C + text col D |
| Species naming | "Alolan X", "Basculegion-Female" | + lower case | lower case | + "Paldean Tauros Aqua" | Showdown ("Tauros-Blaze") | "Alolan X", "Mega X", "X (T)" |

What stays the same everywhere: one label row with a label cell at the start of every block, `Banned` as a label, 99 as the ban sentinel, a dex-like table with a Pokémon name header, pick blocks repeated horizontally in two vertical bands, and Rules as free text. Everything else varies: tab names, the accent on Pokémon, the price label format, whether a sub-header row exists, block widths and strides, where the coach or team identity sits, and how captains are marked.

Name resolution through `resolveSpecies` (tested on every name list): 1185/1195 of W23 Pokédex!G, 1195/1205 of S25 Pokédex!G, 1228/1240 of L5 Pokédex!L, 1174/1176 of EB's Ubers board and 122/123 of W24's picks resolve. `@pkmn/dex` already takes "Alolan X", "Mega X" and lower case. The misses are `Basculegion-Female`/`-Male`, `Indeedee-Female`/`-Male`, `Paldean Tauros`/`… Aqua`/`… Blaze`, `Ogerpon-Heartflame-Mask`, `Eternamax Eternatus`, new Champions megas (`Mega Raichu X`, `Mega Absol Z`), and the `-` placeholder row. W23's GitHub-id column resolves 1231/1239 (misses are only Pikachu caps and `oinkologne-female`).

## 3. Template generations

"Generations" in the upstream templates are concrete in three places:

1. **The mechanic switch.** L5 · Setup!G10 offers `Terastallization`, `Z-Moves` or `None`, and H10 turns it into a suffix letter. L4 · Setup!H9 offers `Terastallization` or `Z-Moves`, I9 gives `T` or `Z`, and H10/I10 add an optional Mechanic Tax multiplier. In PD/PT the switch is Data!E67:E71 (`Gimmick` / `Tera` / `Gim Budget` 28). A sheet derived from these templates therefore varies like this:
   - **Tera** (SV, SV Low Tier): a `Tera Banned` block, a Tera cost column (`Ter.`, `M.Pts.`, or `-`), "X (T)" captains and a Tera budget.
   - **Z-Moves** (USUM): the same structure with `(Z)` suffixes. The "Tera" column becomes the Z price, and the planner's regex already accepts `(T|Z)` (PT · Draft Planning!H6; L5 · Draft!C6). A Z league likely has no `Tera Banned` block. Its label is not confirmed, because no Z sample exists.
   - **None** (SV NatDex "Terastallization is banned", SS "Dynamax/Giganatamax is banned", ORAS/BW/DPP/ADV, AAA, Ubers): no Tera Banned block, no Tera column, 3-column labels on a 4-column stride (EB · Other Draft Boards!E3:CG3), and no captains.
2. **Format presets** (EB · Cover!P4:P17; PD · Data!AB2:AG10 `Default, SV, ND, SS, SS ND, USUM, ORAS, BW, DPP, ADV, Low Tier, Ubers, AAA, VGC, Doubles`; PD · Data!Z2 `In Use` = `SV`). These change the price range and the tier count:
   - 20…1 in SV (EB · Tera Draft Boards!M3:DD3)
   - 30…1 in NatDex Ubers (EB · NatDex Ubers Draft Board!G3:DS3)
   - up to 30 in L5 · Draft Board!K3 (empty tiers above 20 in the template)

   Budgets range from 90 (BW/DPP/ADV/Low Tier, EB · Format Rules!D38, D42, D46, D49) to 200 (Ubers, D56), and picks run 8 or 9–12. Older generations bring Megas ("Mega X" names, EB · NatDex Ubers!AG6; L4 · Setup!AB8), Z-crystals and Dynamax bans.
3. **League size and pools.** L5 supports 8–20 coaches in two bands of 10 blocks (Draft!C5:AX5, E20:AX20). L4 supports 8–32 coaches and 1 or 2 draft pools: `Draft Pool A` and `Draft Pool B` on Draft (E5, E37) and separate `Pool A Board`/`Pool B Board` tabs. PD puts **16 pools in one workbook**, one tab each. S26 reproduces the size switch locally (Data!B24:D27).

Versioning: titles carry the version ("Template V4.0 - Draft Planning"; "Template V5.0 - League Doc …"). PT · READ ME has no changelog tab and no version notes. Older revisions need edit access to the revision history, so they weren't read. The resources thread calls the 8-32 sheet outdated ("does not support modern Tera Tax systems", per the thread's L4 entry) and says the V5 docs were cut down to 8–20 coaches.

Lineage of the Woodson sheets: W23–S25 use the Autumn family's dex columns (`GitHub Name` / `Pts.` / `Spr.` / `D.Spr.` / `Pokémon`, the same sprite repos `Autumnchi/coloured-box-sprites` in W23 · Pokédex!E2) and the same board (`Banned` / `Tera Banned` / `N Points` / `Drafted`, sorted by `SPLIT(I3," Points")`). Their pick tab is custom. S26 matches no Autumn template. Its tabs are named Tiers/Drafts/Dex and use `Coach Info` / `Pick n`, `Pokemon` / `Tera` sub-headers and a `Data` settings block. It is a different lineage (see open questions).

**Not yet seen in the five leagues, and worth preempting:**

- `(T)` or `(Z)` name suffixes as the captain mark (PD, L5, PT).
- A per-species Tera price that differs from the main price ("Tera tax": L5 · Setup!P6 "Bulbasaur (T)"; L4 · Setup!I10 multiplier), and `-` meaning "not a captain".
- Unlabelled footers with points left instead of a budget (L5 · Draft!C18; PD · Pool #17!G14). The budget then lives only in Setup!G9, a formula constant (`=90-SUM(…)`) or prose.
- A dex id column (`P.#`, a string like "0038.001") inside board blocks, beside the name.
- Several pools per workbook (PD: 16 tabs; L4: Pool A/B), which means a pool choice.
- Team blocks and the tier board **sharing one label row** (PD · Pool #17!G3:Y3 team headers and AA3:EG3 price labels).
- Mechanic `None` boards without a Tera Banned block, and Z-Move leagues.
- `Pick #1:` / `Coach:` / `Pts.Rem.:` labels (L4 · Draft!C7:C20).
- Price labels from 30 down to 1 with empty high tiers, and the `11 Point` typo.

## 4. Proposed schema

The idea: each logical table is found by **landmarks** (cell text that matches an alias set), on **any tab**, scored, then read relative to the landmark. Tab names are only a tie-break. Every reader reports where it read from, as `Found.where` does today, and names the landmark it failed to find.

```ts
/** Cell text as the readers compare it: trimmed, NFC, accents folded (é→e), lower case, trailing ':' '.' and leading '#' dropped. */
type Norm = string;

/** An alias set for one label. Exact match after Norm, never substring, unless `pattern`. */
interface Alias { words: Norm[]; pattern?: RegExp }

const A = {
	// Tier board labels (one per block, all on one row)
	price: { words: [], pattern: /^(\d+)\s*(points?|pts?)?$/ },        // "19 Points", "1 Point", "11 Point", 19
	banned: { words: ['banned'] },
	teraBanned: { words: ['tera banned'] },
	complexBans: { words: ['complex bans', 'complex ban'] },
	drafted: { words: ['drafted', 'drafted pokemon'] },
	// Column headers
	name: { words: ['pokemon'] },                                       // "Pokemon", "Pokémon"; not "Pokémon - NatDex"
	points: { words: ['points', 'pts', 'c', 'cost'] },
	tera: { words: ['tera', 'ter', 'm.pts', 'tera points'] },
	speciesId: { words: ['github name', 'smogon name', 'ps! name'] },
	sprite: { words: ['spr', 'd.spr', 'sprite'] },
	// Pick blocks
	coachRow: { words: ['coach info', 'coach'] },                       // "Coach Info", "Coach:"
	pickRow: { words: [], pattern: /^pick\s*#?\s*\d+$/ },               // "Pick 1", "Pick #1:"
	pointsLeft: { words: ['pts.rem', 'pts rem', 'points remaining'] },
	pointsSpent: { words: ['pts spent', 'points spent'] },
	teraLeft: { words: ['tpts.rem', 'tera points remaining'] },
	// Scalars
	budget: { words: ['total points', 'points budget', 'budget'] },
	teraBudget: { words: ['tera points', 'tera budget', 'mech. budget', 'gim budget'] },
	mechanic: { words: ['mechanic', 'gimmick'] },                       // value: Terastallization | Tera | Z-Moves | None
	teamName: { words: ['team name'] },
	coachName: { words: ['coach', 'coach name'] },
} satisfies Record<string, Alias>;

type Orientation = 'blocks-along-row' | 'columns-down';

/** A table found on a tab. `score` ranks candidates; ties go to visible tabs, then to tab-name hints. */
interface Hit<T> { tab: string; at: string; score: number; value: T; notes: string[] }

interface TableSpec<T> {
	id: 'board' | 'dex' | 'picks' | 'coaches' | 'settings' | 'rules';
	/** Tab names that make a candidate win a tie. Never required. */
	hints: RegExp[];
	find(sheet: Sheet): Hit<T>[];
	/** The landmark named in the error when nothing scores. */
	missing: string;
}

/** Tier board: one label row; a block starts at each label and runs to the next label (merges confirm). */
interface Board {
	labelRow: number;
	blocks: { label: 'price' | 'banned' | 'teraBanned' | 'complexBans' | 'drafted'; points?: number; cols: [number, number];
		name: number; tera?: number; id?: number; partner?: number /* complex-ban move/ability */ }[];
}

/** Pick blocks: identity + pick rows, repeated across (stride) and down (bands). */
interface Picks {
	style: 'row-labels' | 'header-triple' | 'footer-anchored';
	bands: { identityRow: number; pickRows: number[]; footerRow?: number }[];
	blocks: { identity: string; kind: 'coach' | 'team'; cols: [number, number]; name: number; points?: number }[];
	captain: 'suffix' | 'marker-cell' | 'image' | 'unknown';
}
```

### Readers, in priority order

1. **Board (tiers).**
   - **Find it:** any row with at least 3 `price` labels. A row qualifies on price labels only. `Pokemon` headers in the same row don't count, and they don't disqualify it either, which keeps PD's team headers out (PD · Pool #17!G3:Y3).
   - **Score:** the number of resolvable names under the blocks.
   - **Block span:** from each label to the next label minus one.
   - **Name column:** the block's `name` sub-header (S26 · Tiers!I4) when a sub-header row (label row + 1) exists. Otherwise the column with the most resolvable species, which skips sprite and id columns (W23 · Draft Board!J5, L5 · Draft Board!BK5).
   - **Tera column:** the `tera` sub-header (S26 · Tiers!K4). With no sub-header, a column in a priced block whose values are all numbers or `-` and that is not the id column, accepted only when the workbook has a `teraBanned` block or the mechanic is Tera or Z (L5 · Draft Board!BL5, PD · Pool #17!AD5).
   - **Sentinels:** `-` in the Tera column marks a species that can't be a captain.
   - **Other blocks:** `teraBanned` names are not captain-eligible. `complexBans` reads name plus partner (S26 · Tiers!F5:G8). `drafted` gives the taken set.
   - **Grouping row:** skip a row like S26 · Tiers!I1 `Ubers` that sits above the labels.
2. **Dex (fallback, and the source of prices when the board is missing or empty).**
   - **Find it:** a header row holding `name` plus `points` on any tab, scanning the first 30 rows (W23 · Pokédex!G1 and D1, S26 · Dex!C16 and D16, L5 · Pokédex!L1 and H1, PD · Data!P1 and T1, L5 · Setup!P4 and O4, L4 · Setup!AB4 and AC4).
   - **Columns:** pick the `name` column nearest the `points` column, which avoids `Pokémon - NatDex` (S26 · Dex!F16). `tera` is optional (S26 · Dex!E16, PD · Data!U1, L5 · Pokédex!I1). A `speciesId` column, when there is one, is resolved first.
   - **Values:** 99 bans in `points`. 99 or `-` in `tera` marks a species that can't be a captain. Numeric strings are numbers.
   - **Twin rows:** "X (T)" rows (L5 · Setup!P6) give the Tera price of X, not a species.
3. **Picks.** Try three styles, in this order.
   - **row-labels:** a column with a `coachRow` label and `pickRow` labels below it (S26 · Drafts!B2, B4:B15; L4 · Draft!C7:C19). Names sit on the coach row, one per block.
   - **header-triple:** a row repeating `points`/`sprite`/`name` headers at least twice (L5 · Draft!C3:AY3; PD · Pool #17!G3:Y3). Identity is the first text cell under each block's header (row 5). Pick rows run until a row with no name.
   - **footer-anchored:** a row repeating `pointsLeft`, `pointsSpent` or `budget` labels at a fixed stride (W23 · Draft!D19; S24 · Draft list!F19; W24 · Draft list!F4). Identity is the first non-numeric text cell above the picks in the block (W23 · Draft!G4, S24 · Draft list!I4). Pick rows are the rows between that cell and the footer that have a resolvable name.
   - **Bands:** every style repeats vertically. Each band is found by its own landmark row.
   - **Identity:** a coach or team name. When a `coaches` table maps team to coach (S26 · Data!B2:C18; L5 · Setup!K4:L24), the dialog shows "Coach (Team)". When there is no map (S24, S25), the identity is offered as-is.
   - **Captain marks, in order:**
     - a `(T)` or `(Z)` suffix on the name, stripped before resolving (PD · Pool #17!J8)
     - a `T` cell inside the block on the pick row (S26 · Drafts!J4:J15)
     - an `IMAGE(…tera_type_…)` formula in the block on the pick row (W23 · Draft!H16), which needs formula text from `xlsx.ts`
     - floating images (W24, S24, S25): `captain: 'unknown'`. The dialog then says the sheet's captains can't be read, rather than syncing "no captain" (see the sync rule in spec §4).
4. **Coaches.** A header row with `teamName` plus `coachName` (S26 · Data!B2:C2; W23 · Data!C1:D1; L5 · Setup!K4:L4). Use it only where its names match the pick blocks' identities, because W23's map is stale.
5. **Settings (scalars).** Key/value pairs found by alias: `budget`, `teraBudget`, `mechanic`.
   - **Where the value is:** right of the label, past its merge, or in the single row below (S26 · Data!E24 → E26).
   - **Inside tables:** a scalar is never read from a cell inside a detected board or pick block. That stops W24 · Draft list!F4 `Total Points:` from reading the first pick price F7 = 16; its I6 is the points spent.
   - **Formula constants:** PD · Pool #17!G14 `=90-SUM` is not readable as a value, because only cached values are kept. Report the points-left figure as such, not as the budget.
   - **Mechanic:** read from Setup!G10 or H10 (L5), Setup!H9 or I9 (L4), or Data!E68 (PD). It turns Tera reading on or off.
6. **Rules (prose).**
   - **Lines:** flatten each cell into lines. Split multi-line cells on `\n` and strip `- ` bullets (W23 · Rules!D16, D36).
   - **Layout:** ignore a leading number or `✵` column (W23 · Rules!C5, L5 · Rules!C4). A cell in that column with no text beside it is a section heading (W23 · Rules!C35 `Battle Clauses`).
   - **Budget phrasings to add,** each with its evidence:
     - "draft between A and B Pokemon within a N points budget" (W24 · Rules!D6)
     - "with a budget of N points" (S25 · Rules!D6)
     - "up to N points with which to draft A-B" (L5 · Rules!D4)
     - "The point limit is N points, for A-B Pokémon" (EB · Format Rules!D6)
     - "draft between A and B Pokemon" for picks only (W23 · Rules!D6)
   - **Tera phrasings:**
     - "N points to spend on Tera Captains" (W23 · Rules!D11)
     - "Tera Captains equal to or less than N points" (L5 · Rules!D8)
     - "Tera captain Pokemon N points and under", a captain cap (W23 · Rules!D15)
     - "banned from being made Tera captains" / "may not be Tera-Captains", a list (W23 · Rules!D16; L5 · Rules!D9)
   - **Bans:**
     - "X, Y and Z are banned", a list (W23 · Rules!D37)
     - "M is banned on S" and "S may not have the ability A", complex bans (W24 · Rules!D40; EB · Format Rules!D20)
   - **Clauses:** a bullet list after "The following … clauses are in effect" (W23 · Rules!D36).
   - **Board comments** like "Speed Boost Banned" (W24 · Draft Board!Y9) need comment reading. List them as not enforced, with the species they sit on.

**Tab discovery.** Score every tab with every spec. Keep the best hit per spec. Several equal board hits on different tabs (PD: Pool #17…#32; L4: Draft Board, Pool A Board, Pool B Board) become a **pool choice** in the setup dialog. The picks and board for a pool come from the same tab when that tab has both (PD). Hidden tabs are scored last (S26 · T17–T20; PT · Data and Pokédex are hidden).

**How unknown layouts degrade.** Board or dex missing: throw an error that names what was looked for. Example: "Kingdra couldn't find a tier list. It looks for a row of point labels ('19 Points', '1 Point' or plain numbers) or a Pokémon column with a Points/Pts. column, on any tab." Picks missing: no error; the dialog says "No draft picks found (looked for Coach / Pick rows, C. Spr. Pokémon headers, or Pts. Rem. / Pts Spent rows)", and the user can still plan. Captains unreadable: the `unknown` state described under Picks. Each partial read adds a line to a new `League.notes` list that the dialog shows, next to `unmatched` and `notEnforced`.

**Name resolution additions** (all evidenced in §2): `-female`/`-male` suffixes (`Basculegion-Female` → `Basculegion-F`, `Indeedee-Male` → `Indeedee`), `Paldean Tauros [Aqua|Blaze]`, the `(T)`/`(Z)` suffix, `-mask` on Ogerpon forms, and the `-` placeholder skipped silently.

### Evidence map

| Schema element | Motivated by |
|---|---|
| `price` alias with "N Points" / "1 Point" / bare number | W23 · Draft Board!I3:BK3; S26 · Tiers!I3:EX3; EB · Tera Draft Boards!BF3 (`11 Point`) |
| Board found by price labels, not `Pokemon` ×2 | W23–S25 boards have no sub-header row; PD · Pool #17!G3:Y3 would satisfy `Pokemon` ×2 with team blocks |
| Name column by resolvability, optional sub-header | S26 · Tiers!I4:J4 (sprite under a merged header); L5 · Draft Board!BJ5:BK5 (an id column beside the name) |
| `-` means not a captain; `teraBanned` block | PD · Data!U (Garchomp `-`); L5 · Draft Board!G3; W23 · Draft Board!F3 |
| `complexBans` block with a partner column | S26 · Tiers!E3:G8; S26 · Data!I1:K5 |
| `drafted` taken set | W23 · Draft Board!BP3:BQ; L5 · Draft Board!FG3; L4 · Draft Board!CW3 |
| Dex header aliases `Pts.`, `C.`, `Ter.`, `M.Pts.`, nearest name column | W23 · Pokédex!D1; PD · Pokédex!C1; PD · Data!U1; L5 · Pokédex!I1; S26 · Dex!C16:F16 |
| `speciesId` column first | W23 · Pokédex!B (`exeggutor-alola`); L5 · Pokédex!E1:F1 |
| Three pick styles plus bands | S26 · Drafts!B2:B31; L4 · Draft!C7:C35; L5 · Draft!C3:AY33; W23 · Draft!D4:AH37; S24 · Draft list!F4:BL37 |
| Coach-or-team identity plus coaches map | W23 · Draft!G4 vs Data!C1:D15 (stale); S26 · Data!B2:C18; S24 · Draft list!I4 with no map |
| Captain marks: suffix, marker cell, image formula, unknown | PD · Pool #17!J8; S26 · Drafts!J4; W23 · Draft!H16; W24 · drawing anchors J35/K35 + comments |
| Scalars never read inside tables | W24 · Draft list!F4 (`Total Points:`), I6 `=SUM(F7:F18)`, F7 16 |
| `mechanic` setting | L5 · Setup!G10:H10; L4 · Setup!H9:I10; PD · Data!E67:E71 |
| Pool choice | PD tabs Pool #17…#32; L4 · Setup!H15 and the Pool A/B Board tabs |
| Prose budget and Tera phrasings | W24 · Rules!D6; S25 · Rules!D6; L5 · Rules!D4, D8; EB · Format Rules!D6; W23 · Rules!D11, D15, D16 |
| Rules bullet and number columns, multi-line cells | W23 · Rules!C3:D48; L5 · Rules!C4:D20 |

### Blast radius

Every change stays in the draft modules:

- `src/lib/draft/league.ts`: the specs and readers. It could split into `src/lib/draft/sheet/*.ts`, which is still a draft path.
- `src/lib/draft/xlsx.ts`:
  - keep merge ranges
  - keep formula text for cells with no cached value (only to spot `IMAGE(` and constants)
  - keep comments (`xl/commentsN.xml` through the sheet rels)
  - keep sheet visibility
  - optionally keep drawing anchors. Today it skips formula-only cells and reads only `SHEETS` by name; discovery needs every tab.
- `src/lib/draft/types.ts` (optional fields only):
  - `TierEntry.captainable?: boolean`
  - `Coach.team?: string`
  - `League.notes?: string[]`
  - `League.pools?: string[]` and `League.pool?: string`
  - `League.captainMarks?: 'read' | 'unknown'`
  - `League.mechanic?: 'tera' | 'z' | 'none'`
- `src/lib/draft/draft.ts`: `teraCost`, `captainRefusal` and `captainsOn` respect `captainable` and `mechanic`.
- `src/lib/draft/normalize.ts`: default the new fields for drafts saved before them.
- `src/app/api/draft/sheet/route.ts`: an optional `pool` query or form field.
- `src/components/draft/DraftDialogs.tsx`: the pool picker, `notes`, and "captains can't be read".
- `tests/simple/draft-sheet.test.ts` and `tests/helpers/workbook.ts`: a fixture per style. The writer needs merges, comments and formula-only cells. `tests/helpers/workbook.ts` is used only by draft-sheet.test.ts.

Files outside those paths: **none need edits.** Shared code the proposal relies on, read-only:

- `@pkmn/dex` (`Dex.species`, `moves`, `abilities`, `items`), as `league.ts` uses it today
- `node:zlib` `inflateRawSync`
- `Team` from `src/lib/model.ts`, through `types.ts`, unchanged

Outside consumers of draft code compile unchanged as long as the new `League`/`TierEntry` fields are optional:

- `src/lib/store.ts` (imports `League`, `Draft`, `DraftSettings` and draft.ts helpers)
- `src/lib/model.ts` (imports `Draft` and `normalizeDraft`)
- `src/lib/hooks.ts` (`draftIssues`)
- `src/components/shell/App.tsx` (`DraftSyncer`)
- `src/components/workspace/ExpandedCard.tsx` and `src/components/inspector/Pickers.tsx` (`teamRefusal`, `teamSpecies`)

Behaviour outside Draft Mode is untouched, because none of these code paths run when it is off.

## 5. Open questions

1. **Where S26's layout comes from.** Tiers/Drafts/Dex with `Coach Info` and `Pick n` match no Smogon template read here. If the 2026 league starts from another community template, its other variants are unknown.
2. **Z-Move leagues.** The templates support them (L5 · Setup!G10; PT's `(T|Z)` regex), but Draft Mode's captains are Tera-only and its teams are gen 9 (`normalize.ts` forces `gen: 9`). Should a `(Z)` sheet be refused, or read with captains off?
3. **Floating-image captains** (W24, S24, S25). They could be recovered from drawing anchors plus image hashes (W24 also has comments naming the type), but that is brittle. Is "captains can't be read" enough for past-season sheets?
4. **Tera price semantics** differ across sheets:
   - W23–S25 rules: the captain costs its drafted price, out of a separate Tera budget (W23 · Rules!D12).
   - S26 and L5: a separate Tera value (L5 · Pokédex!I1 `M.Pts.`).
   - L4: a tax multiplier (L4 · Setup!I10).

   `teraCost` falls back to points, which fits the first case. Does a sheet with an explicit Tera price also replace the main cost, as spec §3 says?
5. **Budget with no number.** S24 states no budget anywhere; only `Pts Spent` totals of 120 (S24 · Draft list!H19). PD hard-codes it in `=90-SUM(…)` (Pool #17!G14). Should Kingdra infer budget = spent + left when both are present, or leave the dialog's default?
6. **Picks per coach** vary within one sheet (S26: Hudders and Sean have 11 against Rules' 10-11; pick rows go to 12). Which wins for the pick limit: the prose maximum, or the number of pick rows?
7. **W23's Data tab** maps coaches to teams that don't appear on its Draft tab. Should a mismatched map be ignored silently, or reported in `notes`?
8. **Auctionables** (W24 · Auctionables!A2:B11): fixed-price picks outside the board. They're priced in Pokédex too, so probably ignore them. Not confirmed.

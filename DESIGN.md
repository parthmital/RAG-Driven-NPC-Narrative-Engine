# Design

Purpose: how the UI looks and behaves. Read when: changing any user-facing UI.
Last verified: 2026-12-22.

The design system of The Obsidian Flask frontend (`Frontend/`). Tokens are in [Frontend/src/index.css](Frontend/src/index.css) and [Frontend/tailwind.config.ts](Frontend/tailwind.config.ts), primitives in [Frontend/src/components/ui/](Frontend/src/components/ui/), and screens in [Frontend/src/pages/](Frontend/src/pages/). Module boundaries are in [ARCHITECTURE.md](ARCHITECTURE.md). Screenshots are in the [README](README.md#screenshots).

## Brief

| Item             | Decision                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject          | A dark fantasy text adventure set in a tavern called The Obsidian Flask, where NPCs talk through an LLM and remember the player                                           |
| Audience         | One player at a time, on phone, tablet, or desktop, with keyboard, mouse, or touch                                                                                        |
| Primary task     | Read the conversation and say the next thing to the right person                                                                                                          |
| Secondary tasks  | Move between rooms, take and drop objects, check who trusts you, review the journal, save and load                                                                        |
| Screens          | Boot gate, Title, New game, Scene, Map, People, Journal, Load game, Not found, plus the Menu dialog and the Scene sheet                                                   |
| Success criteria | The player always knows who is speaking, who they are addressing, where they are, and what changed. No screen scrolls the page sideways or hides text at supported widths |

## The look

A classic cinematic adventure game, after Prince of Persia, Assassin's Creed Origins, and God of War ([research](RESEARCH.md#frontend-redesign-2026-12-22)). Four rules carry it:

- **Words first.** Every screen is plain dark stone. The emblem on the title and loading screens is the only picture.
- **Stone and gold.** Panels are near-black and warm. Gold appears as hairlines, lozenges, and lettering, and as a fill only on the primary action.
- **Restraint.** One ornament, square corners, and flat colour. No gradients, shadows, blur, or textures.
- **One look everywhere.** Styles stay within CSS that every current browser draws alike. Only the layout changes with width.

## Colour

HSL variables on `:root`, exposed by role through `token()`, so each class supports alpha. There is one theme, dark (`theme-color #0f0c0a`).

| Token      | HSL           | Role                                                                                 |
| ---------- | ------------- | ------------------------------------------------------------------------------------ |
| `ground`   | `26 20% 5%`   | Page, scrims, modal backdrop (`ground/85`)                                           |
| `surface`  | `28 17% 8%`   | Side panels, dialogs, message box                                                    |
| `raised`   | `30 16% 13%`  | Selected and hovered items, tooltips, toasts, disabled primary buttons               |
| `line`     | `34 18% 24%`  | Rules between regions and rows, empty track of a scale                               |
| `text`     | `38 36% 89%`  | Sandstone. Body text                                                                 |
| `muted`    | `36 16% 71%`  | Secondary text, narration                                                            |
| `faint`    | `34 11% 58%`  | Captions, placeholders, control borders at 50% to 60%                                |
| `gilt`     | `40 58% 61%`  | Aged gold. The player, primary actions, selection, focus, section headings, ornament |
| `gilt-ink` | `28 40% 7%`   | Text on gilt fills                                                                   |
| `arcane`   | `186 42% 64%` | Turquoise tile. NPC names, trust, live connection, slash commands                    |
| `ember`    | `6 74% 67%`   | Crimson. Distrust, errors, invalid fields, lost connection                           |

- Gilt is you and the interface's own voice, arcane is them, ember is trouble.
- Dialogs, tooltips, and toasts stand out by a border and a lighter fill, not a shadow.

## Type

Self-hosted through Fontsource, imported in `src/main.tsx`.

| Family        | Class          | Weights                    | Use                                                    |
| ------------- | -------------- | -------------------------- | ------------------------------------------------------ |
| Cinzel        | `font-display` | Variable, 500 and 600      | Headings, places, people, navigation, buttons          |
| Alegreya      | `font-read`    | Variable, roman and italic | Dialogue, narration (italic), descriptions, typed text |
| Alegreya Sans | `font-ui`      | 400, 500, 700              | Controls, labels, captions                             |

| Step       | Size / line height | Use                                                 |
| ---------- | ------------------ | --------------------------------------------------- |
| `caption`  | 14px / 18px        | Tooltips, map notes                                 |
| `label`    | 15px / 20px        | Metadata, buttons                                   |
| `body`     | 16px / 24px        | Default, navigation, field labels                   |
| `read`     | 18px / 28px        | Dialogue, narration, descriptions                   |
| `title`    | 18px / 24px        | People, title menu                                  |
| `headline` | 28px / 34px        | Current place, dialog titles, page titles on phones |
| `hero`     | 40px / 1.1         | Page titles from `sm`, the game title on phones     |
| `colossal` | 64px / 1.05        | Game title from `sm`                                |

- Cinzel draws lowercase as small capitals, so the source copy stays in sentence case. Its 1 looks like an I, so counts use `font-ui`.
- Alegreya has a small x-height, so each step is larger than the pixel size suggests.
- `lnum` is on for the whole page, because the default old-style zero reads as the letter o.
- A new step must also be added to `cn()` in `src/lib/utils.ts`. Otherwise `tailwind-merge` takes it for a colour and drops it.

## Shape

- `Ornament`: a gold hairline from a lozenge, under every page, place, and dialog title.
- Current view: a 2px gold rule on the edge of the navigation.
- Lozenges also mark places on the map, the value on a trust scale, the player's standing, the connection, and the title menu.
- Everything else is square and separated by rules.

## Layout

| Region               | Size                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Navigation           | 56px header from `md`, a five-item bar at the bottom below it                             |
| Room panel           | `22rem`, left of the conversation from `xl`, in a sheet from the left below               |
| Conversation         | `max-w-3xl`, centred                                                                      |
| Detail (Map, People) | `26rem` at the right from `lg`, in place of the picker below it                           |
| Split pages          | `20rem` heading column from `lg` (New game, Journal, Load game)                           |
| Title screen         | One centred column (`max-w-lg`): emblem, title, description, menu. The same at every size |

- The document never scrolls. Panels scroll with `.scroll-area`, which is positioned so that hidden text and tooltips cannot stretch the page.
- Buttons and fields are at least 44px high on every device, so mouse and touch get the same controls.
- Target range: 320px to wide desktop.
- Breakpoints are Tailwind's width steps, written upwards (`sm:`, `xl:`). There are no pointer or height queries.

## Components

### Primitives (`components/ui/`)

| Component                                                   | Notes                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Ornament`                                                  | Decorative rule under titles                                                                                             |
| `Button`                                                    | `primary`, `secondary`, `ghost`, plus `loading` and `block`                                                              |
| `IconButton`                                                | Its `label` is the accessible name and the tooltip                                                                       |
| `ChoiceGroup`                                               | Radio group with roving focus, arrow keys, Home, and End: `pills`, `cards`, or `people` (a row that scrolls sideways)    |
| `Modal`                                                     | `center` dialog or `left` sheet, with focus trap, Escape, outside click, and focus return                                |
| `Tooltip`                                                   | Hover after 300ms or keyboard focus at once. Escape dismisses it. Shows a key when there is one                          |
| `Field`, `Stepper`, `EmptyState`, `SectionLabel`, `Toaster` | Form rows with inline errors, numeric entry, missing content with a next step, panel headings, feedback at the top right |

### Layout (`components/layout/`)

| Component        | Notes                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GameLayout`     | Skip link, navigation, routed content, Menu dialog. Redirects to the title screen without a session                  |
| `GameNavigation` | One element that is a header or a bottom bar. Menu is its last item, so phones need no header                        |
| `MasterDetail`   | A picture to pick from (map or list of people) and the chosen thing. On narrow screens focus follows between the two |
| `SplitPage`      | Heading column and content                                                                                           |
| `BootGate`       | Waits for the backend. Explains a slow start after 8 s and a stopped server after 90 s                               |

### Game (`components/game/`)

| Component         | Notes                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DialoguePanel`   | Set like subtitles: a name, then the line. Narration is in italics without a name. A new story opens at its first line, a loaded one at its last                                                                   |
| `PlayerInputDock` | The people present with their mood and trust, which choose the addressee, and the message box. Enter sends, Shift+Enter breaks a line, Up and Down recall earlier lines, a leading `/` turns the text turquoise    |
| `TrustScale`      | Trust from -100 to 100 growing out from the middle, with the relationship steps notched and named. `role="meter"`. `TrustBar` is the compact, decorative form, so its value must be in text beside it              |
| `MapChart`        | Places by distance from the first one. Passages run in the gaps between columns, so they never cross a name. Those open from here are solid gilt, others are dotted. The layout never shifts as the player travels |
| `scene/`          | Place and exits, objects here, then the player's purse, standing, and pack                                                                                                                                         |

## States

| State      | Treatment                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| Hover      | Brighter border or `raised` fill, only on devices that hover                                                     |
| Focus      | 2px gilt outline. The message box turns its border gilt                                                          |
| Selected   | Gilt border or top rule with `gilt/15` or `raised` fill                                                          |
| Disabled   | Primary turns `raised` with `faint` text, others fade to 40% to 60%                                              |
| Loading    | Spinner in the button, "Travelling…" on an exit, bars for exit names, three turquoise dots while someone replies |
| Invalid    | Ember border and message after the first submit. Focus moves to the first invalid field                          |
| Empty      | `EmptyState` says what appears there                                                                             |
| Failed     | What failed, what to check, and a Try again button. A failed turn returns the player's words                     |
| Connection | Turquoise lozenge when live, pulsing ember when not, in the header and the Menu                                  |

## Motion

| Name                | Spec                | Use                                                     |
| ------------------- | ------------------- | ------------------------------------------------------- |
| Trust scales        | 500ms               | Trust changes                                           |
| `.animate-fade`     | 200ms               | Screens, rooms, details, tooltips, new transcript lines |
| `transition-colors` | 150ms               | Buttons and choices                                     |
| `.animate-thinking` | 1.2s pulse          | Reply dots, lost connection                             |
| `Modal`             | 220ms rise or slide | Dialog, sheet                                           |

`prefers-reduced-motion` cuts all of these to 0.01ms, and `MotionConfig` does the same for Framer Motion.

## Icons

Lucide only, `size-4` in buttons and `size-5` in the navigation, always beside a visible label except Close. The header shows labels without icons. No emoji.

## Copy

Sentence case, in the voice of the setting, with controls named by what they do. Typographic quotes and a real ellipsis.

| Concept             | Term used                                                      | Not                |
| ------------------- | -------------------------------------------------------------- | ------------------ |
| Game views          | Scene, Map, People, Journal                                    | Chat, World, NPCs  |
| Addressing someone  | Speak to                                                       | Select NPC, Switch |
| Leaving a room      | Exits, Go, Travel here                                         | Navigate           |
| Inventory           | Carrying, Take, Drop                                           | Pick up            |
| Money and alignment | Purse, Standing (Corrupt to Virtuous)                          | Currency           |
| Occupation          | Background                                                     | Class              |
| Session actions     | New game, Continue, Resume, Save game, Load game, Title screen | Submit, Exit       |

Errors say what happened and what to do next. Slash commands are hidden from the transcript, because they instruct the engine and are not part of the story.

## Decisions

- No background art: a drawn palace needed separate framing for each screen shape and looked wrong on some, so it was removed.
- Square corners: bevelled ones depend on `corner-shape`, which only some browsers support.
- Addressees on the message box, not in the room panel: the choice sits where the player types, once, at every width.
- A drawn map instead of a list: passages are the information, and a list hides them.
- Room panel at the left: the player reads where they are, then what is said.
- Menu in the navigation bar: phones get the header's height back for the transcript.
- Custom controls in place of native selects, spinners, dialogs, and `title` tooltips: they look and behave the same in every browser. Text entry stays native.
- Sentence case kept from the earlier interface: it suits the setting's voice, and the terms are already in the docs and tests.
- One dark theme: the game is set at nightfall.

## Verification

Checked on 22 December 2026. [`Frontend/e2e/game.spec.ts`](Frontend/e2e/game.spec.ts) checks every screen at 1440x900 and on a Pixel 7 profile for axe violations and sideways scroll, and covers keyboard use, focus, retries, and overlaps on the map from 320px to 1440px. Screens were also reviewed by eye at 320x640, 1024x768, and 1920x869.

The suite runs in Chromium. A one-off run on the same day also covered Firefox and WebKit, on desktop and an iPhone 14 profile. One test fails in WebKit: Tab does not reach the skip link, because Safari leaves links out of the Tab order by default. Not checked: a screen reader and physical devices.

# Veldrune design system — The Estate Ledger

Dec 6, 2026, updated Dec 11, 2026. This is the reference for every visual decision in the app. If a
page needs something this document does not cover, add it here first and build
it as a shared thing in `src/styles/` — not in a page's own stylesheet.

The direction: a household ledger, beautifully kept. Strong typography, ruled
columns, one bronze index accent doing structural work, and boxes only where a
box means something. Not a SaaS dashboard.

## What lives where

| Concern | Home |
| --- | --- |
| Colours | `src/lib/theme.ts` (derived per palette, mode and contrast) |
| First-paint colour values | `src/styles/tokens.css` (Deep Forest only) |
| Type, spacing, frames, row heights | `src/styles/tokens.css` |
| Element defaults | `src/styles/base.css` |
| Components (Button, Card, Tabs…) | `src/styles/components.css` |
| Page, rows, tables, figures | `src/styles/primitives.css` |
| The components themselves | `src/components/ui/` |

Never put a colour literal in a stylesheet. Never hardcode a spacing value that
a token already names.

## Colour roles

These are the only names. The older ones (`--color-surface`, `--color-text-muted`,
`--color-gold-text`, and the parchment, forest and gold palette names) were
removed on Dec 11, 2026: every stylesheet and inline style uses the roles
below, and `theme.ts` defines no alias for them.

| Token | Job |
| --- | --- |
| `--color-ground` | The page behind everything |
| `--color-panel` | A panel or card sitting on the ground |
| `--color-well` | An inset block: a note strip, a skeleton, a quiet field |
| `--color-raised` | Overlays only: dialog, popover, the phone sheet |
| `--color-rule` | The hairline between rows and sections |
| `--color-rule-strong` | A section's top rule, a table's heading rule |
| `--color-index` | The accent when it means something: markers, labels, figures |
| `--color-index-rule` | A hairline in the accent: the recipe folio's gold frame |
| `--color-ink` | Primary text |
| `--color-ink-2` | Secondary text (the page's purpose line) |
| `--color-ink-3` | Metadata: times, counts, units |

Status colours (`--color-danger`, `--color-success`, `--color-info`) and their
`-bg` tints stay as they are. `--color-accent` is for fills (a seal, a swatch);
`--color-index` is the same family, dark or light enough to carry text.

Every one of these is derived in `theme.ts` for all 12 palettes × light/dark ×
soft/standard/high contrast. `theme.test.ts` proves `--color-ink`,
`--color-ink-2`, `--color-ink-3` and `--color-index` meet AA on ground, panel,
raised and well. **A new colour role must be added to `SEMANTIC_ROLES` and to
that test in the same commit.**

## Type

Two self-hosted faces, both under the SIL Open Font License 1.1 (which allows
commercial use and needs the licence to travel with the files — `public/fonts/`
holds `cinzel-OFL.txt` and `lora-OFL.txt` beside the woff2 files), with fixed
roles:

- **Cinzel** (engraved caps): the page's one title (`h1`), small labels
  (`.eyebrow`, `.stat__label`, table headings) — nothing else.
- **Lora** (bookish serif): everything else, including section headings
  (`h2`), which are sentence case and never caps.

| Token | Size | Use |
| --- | --- | --- |
| `--text-display` | clamp 1.75–2.4rem | The page title |
| `--text-h2` | 1.25rem | A section heading |
| `--text-h3` | 1.0625rem | A heading inside a section |
| `--text-body` | 1rem | Running text and fields |
| `--text-meta` | 0.8125rem | Times, counts, units. Never smaller on a phone |

Line heights: `--leading-display` for titles, `--leading-snug` for headings,
`--leading-body` for prose. Figures use `font-variant-numeric: tabular-nums`
(`.ledger`, `.ledger-row__figure`, `.stat__value`).

Reading measure is `--measure-read` (44rem). Prose does not run wider.

## Spacing and rhythm

The 4px scale (`--space-1` … `--space-8`) is the only spacing scale.

- `--gutter` (16px, 24px from tablet up): the page's side margin.
- `--block-gap` (24px): between blocks inside a page.
- `--section-gap` (32px): between major sections.
- `--row-h` (40px, `--tap-min` on touch): the height of a ruled row.

Whitespace is the default separator. Reach for a rule before a box, and a box
before a shadow.

## Frames

`<Page frame>` picks how wide the content sits:

- `read` (44rem): prose, the journal, legal pages, the visit summary.
- `work` (72rem, default): lists, forms, cards.
- `wide` (88rem): calendar, planting calendar, trends, budget tables.

## Surfaces

Three layers, one shadow:

1. Ground — the page.
2. Panel — a card or section: `--color-panel`, `1px solid var(--color-rule)`,
   `--radius-panel`. **No shadow, no inner frame.**
3. Raised — dialogs, popovers, sheets: `--color-raised` plus `--shadow-md`.

The gold hairline frame (`card--elevated::before`) is reserved for one
deliberate plate: the recipe folio and the printed emergency card. It is not a
default.

## The shell

The household is the book; the page is the page.

- `HouseholdShell` renders the sections and the household's **name as chrome**.
  The name is never the page's title. On phones it sits in a slim masthead under
  the app header (the household switcher is inside the menu there); wider screens
  read it from the switcher.
- **Every page supplies its own `h1`** — through `<Page>`, or a `page-heading`
  block while a group is still to be restyled. A tab panel that is a page in its
  own right owns the `h1`; a section inside a page uses `h2`.
- On phones the section bar becomes a **bottom tab bar**: the four sections people
  open all day (Overview, Calendar, Shopping, Kitchen), then **More**, a panel with
  every section. Eleven tabs cannot share a phone's width. The More button stays
  lit while you are on one of the sections it holds.
- The shell's grid uses `minmax(0, 1fr)`: an `auto` track sizes to its widest
  child's min-content, which made every phone page scroll sideways.

## Components

Build pages from these; do not re-invent them per page.

```tsx
import { Ledger, Page, Row, RowList, Stat, StatStrip } from '../../components/ui';

<Page eyebrow="Shopping" title="Shopping" purpose="What to buy, and what it costs." frame="work"
      actions={<Button>Add an item</Button>}>
    <StatStrip>
        <Stat label="To buy" value="$42.10" hint="after coupons" />
        <Stat label="Items" value="12" />
    </StatStrip>

    <RowList label="To buy">
        <Row title="Paper towels" meta="Costco · 2 packs" figure="$18.99"
             actions={<Button size="sm" variant="ghost">Edit</Button>} />
        <Row title="Milk" meta="Bought yesterday" done />
    </RowList>

    <Ledger columns={[{ key: 'store', label: 'Store' }, { key: 'total', label: 'Total', numeric: true }]}
            caption="Spending by store this month">
        <tr><th scope="row">Costco</th><td className="ledger__num">$182.40</td></tr>
    </Ledger>
</Page>
```

Everywhere:

- **Buttons**: one height per size (32 / 40 / 48), radius `--radius-control`.
  Primary is filled; secondary is a 1px rule; ghost is text with a hover well.
  Danger is outline + tint except inside a confirmation. `Button` adds
  `btn--sm|md|lg` itself; an `<a>` or a Radix primitive written by hand must
  carry one, because `.btn` alone has no padding or height (a bare
  `class="btn"` renders as a squashed pill — the welcome page had two).
- **Fields**: 40px tall (44px on touch, 16px text so iPhones do not zoom),
  1px rule, focus ring 3px of `--color-accent` at 25%.
- **Badges**: pill, tint, 13px — `--text-badge` is for count badges only.
- **Alerts**: 3px left rule plus a tint, not a rounded card.
- **Empty states**: a rule, one sentence saying what would appear, one action.
- **Loading**: skeleton rows in `--color-well`; a spinner alone is a last resort.
- **Tabs**: a ruled bar, not pills. Labels are Cinzel small caps in
  `--color-ink-2`; the open one is `--color-index` with a 2px index rule under
  it, and the whole bar sits on a `--color-rule-strong` rule. On phones the bar
  scrolls sideways rather than wrapping to three lines. `variant="book"` keeps
  the recipe book's own outlined toggle.
- **Icons**: from `components/icons` (Phosphor, through react-icons), sized by `.app-icon`, always
  labelled on the button around them.
- **Overlays and messages**: Radix dialog and popover styled in `dialogs.css`;
  every question through `useConfirm()`, never `window.confirm`; a long
  dialog's top Close through `DialogCloseButton` (its `dialog--with-close`
  leaves the room); `NoticeBar` for a page's standing message; `Spinner` and
  `Stack` for a wait and a simple vertical rhythm.

## Motion

The standards in `src/lib/motion.ts` and `tokens.css` are unchanged:
`--duration-fast` for feedback, `--duration-base` for something appearing,
`--duration-slow` for a page, `--duration-reveal` for long-list rows. Only
opacity and transform. Reduced motion turns all of it off. Motion never delays
an action and never hides text mid-fade (`opacity` on text fails AA).

## Accessibility

Not negotiable, and already enforced:

- AA at every palette, mode and contrast level (`theme.test.ts`, `axe` in
  `check:pages`). High contrast reaches AAA for body text.
- One `h1` per page, owned by the page (never by the shell).
- Rows are muted when done, never faded.
- Status is never colour alone: pair it with words.
- Focus is visible: a 2px outline in `--color-focus` on every
  `:focus-visible`, and a 3px ring of `--color-accent` at 25% on a field.
- Touch targets at least `--tap-min`.

## Status

- [x] Stage 1 — audit.
- [x] Stage 2 — direction approved.
- [x] Stage 3 — tokens, roles, type roles, `Page` / `Row` / `Ledger` / `Stat`,
      this document.
- [x] Stage 4 — the Overview as the reference page.
- [x] Stage 5 — done. The shell (household name as chrome, the
      page owning its `h1`, the phone bottom bar and More panel), the Overview's
      setup guide as a ruled block, **all of Shopping** (list, lists, deals,
      weekly ad, spending, rewards) on `Page`, `StatStrip` and ruled `Row`s, and
      the **Kitchen overview** as a ruled index with today's meals as rows, the
      **Chores group** (This week, Schedule, Chore list, Home upkeep, Allowance)
      on `Page` with ruled rows, the shared **suggestion list** as ruled rows
      (dinner ideas, Suggested for us, What can I make), the **Pets group**
      (Today, Our pets, Routines, each tab its own page, pets as ruled sections
      with the species as eyebrow and "N of M done today" as the section
      figure), and the **Health group** (Meds, Journal, Emergency: one page per
      section, a ruled section per person, one row per dose, medicine, journal
      entry or appointment, with the hour or the count in the figure column; the
      emergency cards keep their frame as plates). The recipe book's title
      page, plates and folio already read as the ledger and were left as
      designed. The `Tabs` pill became a ruled bar (see below), and `Page` no
      longer takes a `headingLevel`: every page owns its `h1`.
      The **Garden and Houseplants group** is on the primitives too (Garden on
      `Page` with the place line as a ruled note, This month's jobs as ruled
      rows grouped by job, beds as sub-sections, the planting calendar and
      library as sections, each crop page on `Page` with its twelve sections
      ruled in a grid; Houseplants and each plant and species on `Page`, care
      today, plants by room, routines, history and the care guide as sections).
      `Page`'s title now takes a node, so a species can set its scientific name
      in italics. The **Budget and Trends group** is on the primitives too
      (Budget on `Page` with the month's four figures in a `StatStrip`, one
      ruled section per charge and bill, the shares in a real `Ledger` table
      and balances, nets and payments as ruled rows; Trends' summary a
      `StatStrip`, each ranking a section with `BarList`, the per-store trips a
      `Ledger` and price changes ruled rows, with the chart's own caption in
      sentence case instead of engraved caps). The **Messages group** is on
      the primitives (Messages on `Page`, the inbox as ruled rows with the
      unread count in the figure column, the thread a ruled section with
      bubbles as plates under a hairline, the pinned bar a ruled strip, and
      Connections as ruled sections with one row per person), and so is the
      **Calendar and Forecast group** (Calendar on `Page` at the read measure,
      the month a section whose heading is the month, the selected day's
      meals and events ruled rows with the time in the meta column and Share
      and Delete in the actions; the forecast one ruled row per day with the
      icon leading and the high and low in the figure column). The **Manage,
      Account, auth and legal group** closes Stage 5: Manage on `Page` with
      People, Diet and health and Roles as three ruled sections (members and
      roles as rows, the role picker in the actions, invitations a ruled strip
      above the page), Your profile on `Page` with the tab bar and one ruled
      section per tab, the signed-out pages on `Page` at the auth measure
      instead of a floating card, the create-household form a ruled section,
      Privacy, Terms and Contact at the read measure inside their article, and
      the Welcome page's hero on `Page` with its features and questions as ruled
      lists rather than a card each.
- [x] Stage 6 — QA at 390 / 768 / 1280 in light and dark, plus print. This pass
      is now a standing check rather than a one-off: `npm run check:pages` scans
      every page at the three widths for axe, one `h1` and sideways scroll, at
      desktop and phone in light and dark (high contrast is proved by
      `theme.test.ts`, which axe cannot emulate), and prints the emergency card
      and the visit summary to fail the run if they are not black on white.
      Passed: **Budget and Trends** (axe clean in high contrast in both modes;
      a printed sheet drops the tab bar, the month's arrows, the chart's table
      toggle and its pointing hint, with room kept for the top axis label), and
      **Chores, Pets and Health** (axe clean at all three contrast levels,
      light and dark, at all three widths; the printed sheets lose the tab
      bars, the page's buttons, row actions and the push-a-chore form), and
      **Shopping, Kitchen, Garden and Houseplants, Messages, Calendar, Manage
      and Account** (28 pages: axe clean in all six theme combinations at 390,
      768 and 1280, one `h1` a page, nothing scrolling sideways, and every
      printed sheet dark ink on white with its controls gone). That last pass
      found the dark theme printing pale gold and cream text onto white paper;
      the print block now sets a fixed paper palette (see Printing), and one
      `h1` a page is now checked rather than assumed. Passed: all eleven
      groups.
- [x] Stage 7 — done: a read-through of the eleven restyled groups
      (every page at 1280, plus an in-page audit: table headings against their
      columns, cards sharing a grid row, and any block reaching past the page's
      content box) turned up two real alignment faults. A recipe card's fit
      badge was stretched across the whole footer, because `.plate__footer` is
      a column and a flex child stretches: it read as a band cut off by the
      rounded corners. The badge now carries `width: fit-content` (so no column
      layout can stretch it again) and the footer sets `align-items:
      flex-start`, which also made `.plate--static`'s private copy of that rule
      unnecessary. The budget's `Change` heading was left-aligned over a
      right-aligned link; the column is marked numeric like its cells. The
      remaining grid rows with unequal heights are ordinary two- and
      three-column page layouts, not faults.
      Earlier in the stage: The account and member stylesheets lost their
      card and list leftovers (`.member-item`, `.role-item`, `.invitation-item`,
      `.account-card`), the kitchen's old `.recipe-card` / `.recipe-toolbar`
      block, the overview's retired `.today-*` rules, the garden's `.crop-title`
      and the allowance's dead amount rules went too. Alignment turned up three
      hand-written `<a class="btn">` with no size class (the welcome page's two
      calls to action, the pantry's What can I make and the share dialog's
      Open the conversation): `.btn` carries no padding or height of its own,
      so they printed as squashed pills. Left alone on purpose: classes built
      by a template string (`.alert--${tone}`, `.budget-pill--*`, `.spinner--*`,
      `.page--*`) and the button and icon sizes, which have no literal in the
      source but are part of a component's API.

## Printing

Paper gets a palette of its own, and only a fixed one can work: `ThemeProvider`
writes the theme's colours inline on `<html>`, so the print block's `html`
rules need `!important` to win. They set every ink token to black, the grounds
to white and the rules to grey, which turns a dark screen into black on white
instead of pale gold on cream. A badge whose fill the browser leaves off the
sheet keeps black text through `--color-on-accent`.

The print rules live at the **end of `responsive.css`**, which is imported
last: `.tabs` is styled in `shoppingKitchen.css`, so a print block earlier in
the cascade loses. A printed page keeps the figures and drops the controls: the
tab bars, the page's buttons, row actions, `.btn`, `.icon-btn` and
`.text-button`, and the push-a-chore form. A page whose controls are content
styles them itself (the emergency card's phone line is `.emergency-card__call`,
not a button, so it prints). `budget.css` hides the chart's table toggle and its
pointing hint the same way.

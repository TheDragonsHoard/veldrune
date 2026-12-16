# Veldrune

Household management app. Vite, React 19, TypeScript, React Router, plain CSS driven by tokens in src/styles/tokens.css (no Tailwind), Supabase (Postgres with row-level security, Auth, Realtime, Edge Functions on Deno). Shared components live in src/components/ui/. Features live in src/features/<name>/. The full project handbook is in docs/PROJECT.md. Read the relevant section there before working on a feature, the release checklist before a release, and docs/design-system.md before any visual change.

## Commands (run all before reporting a task done)
- Types: npx tsc --noEmit
- Lint: npm run lint (keep it at zero problems)
- Tests: npm test
- Build: npm run build
- Security rules: npm run test:security (needs the linked project; run it when you add or change a privacy rule)
- Page and accessibility checks: npm run check:pages (on UI or data-loading changes)
- Smoke test: npm run check:smoke

## Hard rules
- Never print, copy, move, or commit secrets. Keys belong in Supabase secrets or uncommitted local environment files.
- Never run a remote database command that applies changes. You may run `npx supabase db push --remote --dry-run --yes`. The user applies migrations.
- Never deploy, change production settings, or rotate keys.
- Never edit an applied migration. Add a new one with `npx supabase migration new <name>`.
- A new security-definer function must revoke execute from public and anon, and its grants must be written out in the migration.
- Don't add dependencies without asking. Pin exact versions at least two weeks old (npm install --save-exact), and check package-lock.json for unexpected upgrades before committing.
- Paid services stay off unless the user turns them on. Build the free option first.
- The admin dashboard is reachable only from the top-bar Admin link, shown only to platform admins. Never put an admin link on the Overview tab or any household page.
- Admin views show aggregates only. Never load or display messages, calendar events, private notes, health data, pet medical details, or nutrition logs. Hide any group under 10 households.
- Legal and privacy text is a draft. Mark it "Draft: requires legal review before publishing."

## Conventions
- Colours, spacing, and type come from tokens. Text must pass WCAG AA. Don't dim text with opacity.
- Use the components in src/components/ui/, not raw elements. Use `FormField` with `error` for field errors.
- Confirmations use `const confirm = useConfirm()`. Never window.confirm.
- Dialogs and popovers use Radix primitives.
- Use `Tabs` from components/ui for tab bars. Tab and filter state lives in URL query params.
- Data loads through useAsyncData(queryKey, load). Keys include every input the load uses.
- Use `m.div` from motion/react, never `motion.div`.
- Don't write useEffect(() => { refresh() }).
- Days and hours come from src/lib/dates.ts. Never use toISOString() or hand-rolled month strings for display.
- Errors go through getErrorMessage in src/lib/auth.ts.
- Words: "Remove" takes something off a list and can be undone. "Delete" destroys a record and the confirmation says what goes with it. The shopping list's phrase is "Add to list".
- Row-level security is the real permission check. The UI only hides or shows controls.
- Responsive: two breakpoints only, phone (max-width 600px) and tablet (max-width 960px). Touch targets are at least 44px.

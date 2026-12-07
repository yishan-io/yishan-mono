# Coding Guide

This guide defines how code is written, structured, and reviewed across the yishan monorepo.
It is the source of truth for AI agents and human contributors alike. Follow it for every
change — new features, refactors, and bug fixes.

---

## Table of Contents

1. [Monorepo Structure](#1-monorepo-structure)
2. [General Principles](#2-general-principles)
3. [TypeScript / JavaScript (desktop, api-service, landing)](#3-typescript--javascript)
4. [React and Component Design (desktop)](#4-react-and-component-design)
5. [State Management (desktop)](#5-state-management)
6. [API Design (api-service)](#6-api-design)
7. [Go (cli, relay)](#7-go)
8. [Naming Conventions](#8-naming-conventions)
9. [Error Handling](#9-error-handling)
10. [Testing](#10-testing)
11. [File Size and Splitting](#11-file-size-and-splitting)
12. [Performance Rules](#12-performance-rules)
13. [What AI Agents Must Not Do](#13-what-ai-agents-must-not-do)

---

## 1. Monorepo Structure

```
apps/
  api-service/    Hono REST API — Cloudflare Workers / Bun
  cli/            Go CLI daemon — Cobra + internal packages
  desktop/        Electron app — React + MUI + Zustand
  landing/        Next.js marketing page
  relay/          Go WebSocket relay server
packages/
  core/           Shared cross-app types (bootstrap in progress)
  design-tokens/  MUI + React Native token layer
```

**Rules:**
- Code that is only used by one app lives inside that app. Do not create a shared package
  for a single consumer.
- Code shared between `api-service` and `desktop` belongs in `packages/core`.
- `packages/design-tokens` owns all colour, typography, shape, and elevation tokens.
  Do not define raw colour values elsewhere.
- Path aliases (`@/`) are configured per-app in `tsconfig.json`. Do not use `../../../`
  chains longer than 3 levels — create a path alias instead.

---

## 2. General Principles

### One concern per file
A file owns one thing: one component, one store, one service, one command group.
When a file exceeds **500 lines**, it is a signal to split.

### No business logic in the wrong layer
Each app has a defined layering contract. Do not skip layers.

| App | Layer contract |
|---|---|
| `desktop` | views → actions → store actions → domain helpers |
| `api-service` | routes → handlers → services → db (Drizzle) |
| `cli` | cmd → daemon (transport) → `workspace/application.Service` (create/close) → workspace interfaces → adapters (`instance`, `worktree`, `apiclient`, `dbconv`, `relay`) |
| `relay` | cmd → internal/relay → internal/jobqueue, internal/auth |

**A handler must not query the database.** A view must not call a store action's domain
helper directly. An action must not instantiate a service it does not own.

### No duplication
Before writing a utility function, check if it already exists. If the same logic appears
in two places, extract it on the third occurrence at the latest.

### No magic values
Every string or number that appears more than once, or that has semantic meaning, must be
a named constant. Name it at the point of first definition.

### Explicit over clever
Prefer readable code over short code. Name variables after what they represent in the
domain, not after their type.

---

## 3. TypeScript / JavaScript

### Language settings
- **TypeScript strict mode** is enabled in all apps.
- `any` is banned. Use `unknown` and narrow explicitly.
- `as SomeType` casts are permitted only when the type has already been validated (e.g.
  after a Zod parse or an `instanceof` check). A bare `as` without a preceding check is
  a bug.
- All exported functions, types, and classes must have JSDoc comments.

### Formatting
Enforced by **Biome** (`biome.json` at the repo root):
- 2-space indentation
- 120-character line width
- Organised imports (Biome handles ordering)

Run before committing:
```bash
bun run typecheck
bun run lint
```

### Imports
- Group imports: external packages first, then internal (`@/`, relative).
- Biome's `organizeImports` handles ordering automatically — do not sort manually.
- Prefer named exports. Default exports are only for React components that match the
  filename exactly.
- Never import from a store's internal domain folder directly (e.g., do not import from
  `store/tabs-domain/` outside of `store/tabStore.ts`).

### Async/await
- Always `await` promises. Do not discard them with `void` unless the intent is
  explicitly fire-and-forget, in which case add a `// fire-and-forget: <reason>` comment.
- `try/catch` must never be empty. Always log or re-throw.

### Utility functions
- `getErrorMessage(error: unknown): string` — use this everywhere an error needs to be
  converted to a string. Located at `apps/desktop/src/renderer/errors/getErrorMessage.ts`.
- `generateId(): string` — use this for all UUID/random-ID generation. Located at
  `apps/desktop/src/shared/ids/generateId.ts`.
- Do not inline `error instanceof Error ? error.message : String(error)` — that is what
  `getErrorMessage` is for.
- Do not inline `crypto.randomUUID()` — use `generateId()`.

---

## 4. React and Component Design

### Component rules
- One component per file. The filename matches the component name exactly.
- Components must be functions. No class components.
- Props interfaces are defined in the same file, directly above the component.
- A component that exceeds **300 lines** must be decomposed.

### Feature components and UI components (desktop renderer)
Feature components (`domains/*/features/`, `app/features/`) are stateful:
- Props are identity (`tabId`, `project`) and events (`onClose`). At most **8 props** (`architecture.test.ts` R36).
- A component reads its own data from stores, queries and hooks, and calls actions itself. A dialog owns
  its submit, busy and error state. A menu or popover owns its anchor.
- Rows of a list read a shared Context or call actions. Do not pass a callback through each level.
- Temporary UI state that siblings share goes in a small feature store.
- Do not pass `t` or translated labels; call `useTranslation()` in the component that shows the text.
- A controlled editor (`value`, `onChange`, `onSubmit`) may take more props; list it in `WIDE_PROPS_DEBT`.

UI components (`ui/<group>/`) are presentational:
- They get data through props and have no access to domains, stores or RPC. They may call `useTranslation()`
  and hold view-only state (hover, open, measured size).
- `ui/common/` holds generic components with at least two callers (R37). A component that shows one business
  concept goes in that concept's group.
- Short messages go through `showToast` (`src/renderer/toast/toastStore.ts`). Features render no `Snackbar` (R39).
- Before you add a component, look for one that differs only in a variant. Extend it with a variant or
  with children (composition) instead of more flags.

Names: do not repeat the directory name in a component name (`project-config/GeneralSection`, not
`ProjectConfigGeneralSection`). Name a private props type `Props`.

### Extract when duplicated
If the same JSX structure appears in two files, extract it into a shared component in
the matching group of `apps/desktop/src/renderer/ui/`. Name the component after what it represents,
not what it renders (e.g., `ConfirmationDialog`, not `ModalWithTwoButtons`).

### Hooks
- Custom hooks are co-located with their view if they are single-use; ones shared by several
  Features of a Domain live in that Domain's `hooks/`.
- A hook that exceeds **150 lines** must be split.
- Hooks must not call other hooks conditionally.
- Side effects (`useEffect`) must always return a cleanup function if they start a
  subscription, timer, or async operation.

### MUI usage
- Use `sx` prop for one-off styles. Extract to a named constant if the same `sx` object
  appears in more than one file.
- **Never use `TextField` / input `label` props.** Floating labels that shrink into the top-left outline are
  prohibited (`architecture.test.ts` R40). Wrap each field in `FormField` (`ui/common/FormField.tsx`): its label
  sits above the control, its help or error below. Pass the render-function form `{({ id }) => <TextField id={id} />}`
  so the label names the input (a select takes `slotProps={{ select: { labelId } }}`) instead of a hand-written
  `aria-label`. An on/off setting is a `SwitchField`, labelled by what it turns on, not "Enabled"/"Disabled".
  A placeholder shows an example value (`09:00`, `owner/repo`), never the field's name.
- **Dialogs use one of three frames** (R41): `FormDialog` for a form (cancel and submit, Enter submits, or
  `submitKey="mod-enter"`), `ConfirmDialog` to confirm one action, `ContentDialog` to show something (title,
  close button, `size` sm/md/lg, `fillHeight`, `flush`). Do not compose MUI's `Dialog` yourself.
- Do not use inline `style={{}}` for anything other than dynamic computed values (e.g.
  virtualised row positions).
- Use `Box` for layout. Use `Typography` for text. Do not use raw `<div>` / `<p>` / `<span>`.
- Theme tokens come from `packages/design-tokens`. Do not hardcode hex values.
- Icons come from Lucide (`react-icons/lu`). Simple Icons (`react-icons/si`), and FontAwesome where Simple Icons has
  none, are for brand logos only. Sizes are 12 (inline marks), 14 (default: buttons, menus, cards) or 16
  (navigation and list icons); 24 and up only for empty states. A workspace is `WorkspaceIcon`, the primary one
  `PrimaryWorkspaceIcon` (`ui/workspace/workspaceIcons`).
- Buttons are neutral by default (the theme sets `color="inherit"`). `color="primary"` marks the one action a view
  asks for: a contained submit, or a page's Add/Create entry, at most one per view. A contained button always names
  its color. Red is for the confirming step of a removal (a red text button, which `FormDialog` and `ConfirmDialog` draw
  for `color="error"`) and for destructive items in a menu, not for a row or card
  button. A settings row shows at most two buttons; the rest, and every removal, go in `RowActionsMenu` (`ui/common/RowActionsMenu`), as does any other "⋯" menu.
- A page's Add or Create entry is `AddButton` (`ui/common/AddButton`) at the right end of its heading, never inside
  a card or list: `SettingsSectionHeader`'s `action` on a settings page, `PageHeader`'s `actions` on a main-area page.
- A small-capitals label (table header, list group title, section label) is `variant="overline"` or
  `typography: "overline"`; never build one from `textTransform`, `letterSpacing` and a font size. Small secondary text
  is `caption` (12px); there is no 11px or 10px text outside charts and badges.
- An error in a page is a standard `Alert` (not outlined); only a floating Snackbar alert is filled.
- A state worth a look (invalid, disabled, needs approval, connected) is a `StatusBadge` (`ui/common/StatusBadge`),
  one per row at most, the most urgent. What a thing is (scope, transport, type, access) is secondary text, joined
  with " · " (`SettingsItemCell`'s `meta`), not a chip. Chips stay for user tags and projects.
- An empty page, pane or tab is `EmptyState` (`ui/common/EmptyState`): a 24px icon, one sentence, an optional action,
  in the middle of the space. An empty list, table or card says so with `EmptyListText`. Loading is
  `CenteredSpinner` everywhere; do not build a centered `CircularProgress` by hand. A button that is busy takes `loading`
  (with `loadingPosition="start"` when it has a `startIcon`); never swap its icon for a `CircularProgress`. A line
  saying what is loading or waiting is `LoadingLine` (`ui/common/LoadingLine`). A page's or dialog's section
  navigation is `SideNav` (`ui/common/SideNav`).
- A main-area page (tasks, scheduled jobs, overview) draws its header with `PageHeader` (`app/contracts/pageHeader`):
  sidebar toggle, icon or back button, title, actions. Its actions are neutral text buttons; a removal is an icon
  button or goes in a menu.
- Icon buttons side by side (a toolbar, a header, a row's hover actions) are `ICON_BUTTON_GAP` (4px) apart
  (`ui/common/iconButtonGroup`).
- A shortcut shown beside its action is `<Kbd>` (`ui/common/Kbd`), its text from `getShortcutDisplayLabelById` or
  `formatHotkeyLabel` ("⇧⌘B", "Ctrl+Shift+B"); never a hand-written label. The keybindings settings use the same
  `<Kbd>`, given the keys.
- Fields have one size, set in the theme: 32px single-line, 14px text. Do not resize a form or settings field
  with `sx` on `.MuiInputBase-input` or `size="medium"`. `size="xs"` (28px) on `TextField` is for toolbars and
  search boxes only.
- Use theme variants before `sx`: `Typography variant="mono"` for small code text, `size="xs"` on `IconButton` and
  `TextField` for dense controls, `noWrap` for ellipsis, `color="textSecondary"` for hints. A palette path such as
  `color="text.secondary"` has no effect on `Typography` in MUI 9 (it works in `sx`).

### Rendering performance
- Wrap callbacks in `useCallback` when passed as props to child components.
- Wrap expensive computations in `useMemo`.
- Do not create new object or array literals inside JSX — define them outside the return.

---

## 5. State Management

### Server data (react-query)
- Daemon and REST request/response data lives in react-query, not in Zustand. Each Domain
  defines its keys and `queryOptions` in `domains/<d>/queries/` (no React), and views read
  through hooks in `domains/<d>/hooks/`. Every daemon key starts with the session
  `QueryScope` (user, daemon, organization).
- Mutations use `useMutation` and invalidate the affected keys on success.
- Daemon events map to `invalidateQueries`/`setQueryData` in one place
  (`app/events/queryBindings.ts`), never in views.
- Do not copy query data into a store, and do not hand-roll loading flags, request ids or
  stale-response guards for request/response data.
- Data that many Domains read outside React (projects, workspaces) is read through lookups
  and written locally through the Domain's cache functions, which cancel the in-flight fetch
  first. See "Shared cached data" in `apps/desktop/ARCHITECTURE.md`.

### Zustand store rules
- Zustand holds client state: UI selections and filters, optimistic overlays, and streaming
  data (agent chat, terminal output). Each store owns one domain. Do not mix concerns.
- Do not import one store from inside another store's mutation function. If a mutation
  needs state from another store, the **command** layer is responsible for reading both
  stores and passing the values as arguments to each store's action.
- Persisted stores (using Zustand `persist`) must define a `partialize` function that
  explicitly lists every field to persist. Never persist derived state or function fields.

### Naming: the `Store` suffix is required on the instance and filename

Zustand store instances are used in two ways in the same codebase:

```ts
// As a React hook (inside a component):
const tabs = tabStore((state) => state.tabs);

// As a plain object (outside React):
tabStore.getState().selectTab(tabId);
```

The `Store` suffix disambiguates the object from the domain it describes. Without it,
`workspace((state) => ...)` is unreadable. The suffix is not optional.

Rules:
- Store instance variable: `<domain>Store` — e.g., `tabStore`, `sessionStore`
- Store filename: `<domain>Store.ts` — e.g., `tabStore.ts`, `layoutStore.ts`
- Store state type: `<Domain>StoreState` — e.g., `TabStoreState`

### User settings live in daemon preferences

Everything the user configures (settings pages, and choices the app remembers, such as the
last used external app) is stored in the local daemon database (the `preferences` table),
not in `localStorage` and not in api-service, so every window, the CLI and agents can read
the same value and it can change offline.

- Read and write it with `preferences.get` / `preferences.set`, cached with react-query like
  other server data. Do not copy it into a Zustand store.
- One key per group of settings that change together: `set` replaces the whole value. Scope
  by organization only when the setting differs per organization.
- A `Preference` (key, parsing, defaults) lives in `queries/` of the Domain it belongs to. Only
  settings shared by several Domains live in `preferences`, which otherwise just provides the
  mechanism (`usePreference`, `getPreference`, `updatePreference`).
- Never act on a default because the value has not loaded yet: wait for it.
- While a setting loads, only how things look may use its default (`useDisplayPreference`).
- `localStorage` stays for what is not a setting: session state, window layout and developer
  flags. Do not keep copies of settings there.

Existing settings in `localStorage` or api-service move over step by step; do not add new ones.

### Where stores live
Each Domain keeps its stores in `domains/<domain>/state/` (see
`apps/desktop/ARCHITECTURE.md`). A store holds client state only. When a store would only
mirror daemon data, there is no store: the data stays in the query cache and other code
reads it through the Domain's lookups (`state/<domain>Lookups.ts`).

### Actions vs store actions vs views
- **Views** read query hooks and stores, and call actions or public store actions. They
  never call transport directly.
- **Actions** are business operations that add coordination or policy: they call the
  daemon or API and update stores or invalidate queries. Do not keep actions that only
  forward one call. Server writes live in `mutations/`, others beside their user
  (see `apps/desktop/ARCHITECTURE.md`).
- **Store actions** are synchronous state mutations — no I/O, no API calls.
- **Domain concepts** (`tabs/`, `split-pane/`) are pure functions: they take state
  snapshots and return state patches.

---

## 6. API Design

### Route → handler → service → db
```
routes/*.ts       Zod validation, auth middleware, route registration
handlers/*.ts     Extract params from context, call one service method, return JSON
services/*.ts     Business logic, database queries via Drizzle
db/schema.ts      Table definitions, type exports
```

**A handler must not query the database.** Always delegate to a service method.

### Validation
- Every route that accepts a body or query params must use `zValidator` from
  `@hono/zod-validator`. Never manually parse `c.req.json()`.
- Validation schemas live in `src/validation/`. One file per domain
  (e.g. `validation/project.ts`, `validation/user.ts`).
- Use `nonEmptyStringSchema` from `validation/common.ts` for any required string field.
- Export reusable param schemas (e.g. `orgIdParamSchema`) from `validation/common.ts`
  and compose with `.extend()` or `.merge()` — do not copy-paste `z.object({ orgId })`.

### Error handling
- Throw typed `AppError` subclasses from service methods. Never return error objects.
- All `AppError` subclasses are defined in `src/errors/index.ts`.
- The `handleAppError` middleware formats all thrown `AppError` into a consistent
  `{ error, code, ...details }` response shape. Do not call `c.json({ error: ... })` in
  handlers for domain errors — throw instead.
- Every new error case must have a typed `AppError` subclass. Adding a raw string to an
  existing response is not acceptable.

### Services
- Each service is a class that accepts `private readonly db: AppDb` in its constructor.
- Services must not import from other services' files directly. If service A needs
  service B's logic, service B is injected via constructor at wiring time (`services/index.ts`).
- Repeated access-control patterns must be extracted to shared helpers in
  `services/shared/`. The `assertOrganizationMember(db, organizationId, actorUserId)`
  pattern must not be copy-pasted — import the shared helper.
- Multi-step writes that must be atomic must be wrapped in `db.transaction(async (tx) => ...)`.

### Types
- Domain types exported from `db/schema.ts` must be imported from there. Do not re-declare
  them locally in service files.
- `ScheduledAgentKind`, `WorkspaceKind`, `ProjectSourceType`, `OrganizationMemberRole` are
  canonical exports from `db/schema.ts`. Import them — do not copy the union.

---

## 7. Go

### Package structure and dependency contract (cli)

See `apps/cli/internal/README.md` for the package map and dependency rules.
The `depguard` linter enforces these rules. See `apps/cli/.golangci.yml` for
allowed imports and existing exceptions.

### Workspace lifecycle layering (cli daemon)
- `internal/daemon` hosts the daemon process: it binds the listener, opens
  the account database, serves HTTP, and shuts down on signals.
  `internal/daemon/app` builds one account's component graph: `app.Bootstrap`
  builds stores, infra, state, services and transport, restores workspaces,
  and starts the registered lifecycle; `App.Close` stops it in reverse.
- `daemonctl` starts, stops, and finds the daemon from the CLI. It shares
  the state file format, daemon lock, and log paths in `daemon/runtime`.
- `daemonclient` sends RPC calls and receives notifications over WebSocket.
  The CLI supplies the address from `daemonctl`.
- Feature packages register their RPC methods with typed functions. The daemon
  supplies cross-feature dependencies as callbacks or small interfaces, such
  as `terminal.Deps.Workspace` and `workspace/service.CreateFollowUp`.
- `internal/rpc` owns the JSON-RPC protocol, WebSocket server, connection,
  router, and binary frame transport. It does not import feature or capability
  packages. Feature packages own their handlers and their application logic.
- Use `apperror.Error` for application errors. `rpc.MapError` maps its
  categories to JSON-RPC numeric codes. `cmd/output` owns process exit codes.
- Capability packages (`files`, `files/watch`, `git`, `terminal`) stay
  independent — they are not workspace internals. Workspace concepts such as
  the `.my-context` link name reach them as configuration. `workspace/worktree`
  and `files/watch/fswatch` are single-owner packages under their owner.
- `rpc/relay` handles relay connections. The `platform/` directory groups
  platform packages and contains no Go files of its own.

### Native agent tools stop when their context ends (cli)
- A tool of the Yishan agent (`internal/nativeagent`: the extensions under
  `ext/`, the `Agent` tool) stops soon after the `ctx` of its `Execute` ends.
  Stopping a subagent, aborting or closing its parent, a timeout and a daemon
  shutdown all reach a running tool only as that cancellation. A tool that runs
  on is abandoned after the session's stop grace (`forced`) but keeps working:
  it may still write files, memory or workspaces after its run has ended and
  another run holds the write lock.
- Pass `ctx` down to every RPC, process (`exec.CommandContext`), HTTP request
  and store call. Never swap it for `context.Background()` or
  `context.WithoutCancel`. A wait on a channel or timer selects on
  `ctx.Done()` as well.
- Every tool has a test that cancels a call while it blocks and checks that it
  returns within `canceltest.Bound` (`nativeagent/canceltest`): a fake backend blocks on
  a `canceltest.Blocker`, or a fake process never answers.
- A test that waits for a session to be cancelled while its model replies uses a
  slow streamed reply (a faux provider with `TokensPerSecond`). The factory of a
  faux reply does not see the cancellation, so a test that blocks in it only
  passes by timing.

### Test filename and ownership rules (cli)
- A unit test uses the production-file stem; a use-case test uses the use-case
  name (`create_test.go`); a contract test uses the port name
  (`store_contract_test.go`); an integration test uses the flow name; test
  support uses `test_support_test.go`. No test file exceeds 500 lines — split
  by behavior.
- Test names never reference removed owners (`Manager`, `Dispatch`, `Handle`
  RPC prefixes). A test file maps to one behavior owner or one explicit flow.

## 8. Naming Conventions

### Universal (all languages)
- **Booleans** must be prefixed with `is`, `has`, `can`, `should`, or `did`.
  Bad: `loading`, `enabled`, `dirty`. Good: `isLoading`, `isEnabled`, `isDirty`.
- **Functions** are named with a verb: `getX`, `setX`, `buildX`, `resolveX`, `createX`,
  `parseX`, `normalizeX`. Do not name a function as a noun unless it is a constructor.
- **Event handlers** are prefixed with `handle` (e.g., `handleSubmit`, `handleTabClose`).
- **Async functions that perform network I/O** should not be named as if they are pure
  (e.g., use `fetchUser` or `loadUser`, not `getUser` if it hits the network).
- Generic names (`data`, `result`, `item`, `value`, `temp`, `info`, `record`, `obj`) are
  banned as variable names except inside trivial 2-line closures. Name the variable after
  what it represents in the domain.
- **RPC methods and events use dot namespaces**, the same in Go and TypeScript. A method is
  `<domain>.<verb>` (`workspace.create`, `terminal.listSessions`). An event is
  `<domain>.<subject>.<happening>` (`workspace.create.started`, `git.changed`,
  `terminal.session.changed`). The daemon owns the names; the desktop subscribes with the
  same string and never renames an event.

### TypeScript-specific
- Types and interfaces: `PascalCase`.
- Enums and string union types: `PascalCase`. Members: `camelCase` for string unions,
  `UPPER_SNAKE_CASE` for numeric enums.
- Files: `camelCase.ts` for utilities/hooks/stores, `PascalCase.tsx` for React components.
- Constants exported at module level: `UPPER_SNAKE_CASE` for primitive values,
  `camelCase` for object constants (e.g., `DEFAULT_CONFIG`, `defaultTheme`).

### Go-specific
- Constants: `camelCase` for unexported, `PascalCase` for exported. `ALL_CAPS` is not
  used in Go.
- Test function: `TestFunctionName_Scenario` (e.g., `TestRegister_ReplacesExistingSession`).
- **No stutter.** An exported name does not repeat its package: `git.Service`, not
  `git.GitService`; `localtask.ListParams`, not `localtask.LocalTaskListParams`.
- **Short names in context.** A name does not repeat what its receiver, package or
  parameters already say. Prefer a parameter over a `WithX` variant:
  `detect.Agents(force bool)`, not `ListAgentCLIDetectionStatusesWithRefresh`.
  Test names may stay descriptive.
- **No leftovers.** Do not keep one-line functions that only forward to another
  function, plain aliases (`spec := source`), or a variable assigned only to be
  returned on the next line.
- **Trim only what a user typed.** Trim user-entered text (names, branch names, titles,
  tags, prompts, CLI flags and arguments) once where it enters: the CLI flag parser or
  the RPC handler. Do not trim or re-normalize IDs, kinds, statuses or paths that come
  from the desktop, the database, the instance registry or another service; check
  only that a required value is not empty. Trimming process output or file content
  is parsing, not defence — do it only where the format needs it.
- **Name types by layer.** A type named `Service` registers RPC methods (the
  services layer). An infra type that wraps an external tool or system is a
  `Client` (`git.Client`, `github.Client`, `cloudapi.Client`); one that owns a
  set of running resources is a `Manager` (`terminal.Manager`, `watch.Manager`).
  Stores are named by resource. Do not add `util` or `helpers` packages.
- **One RPC entry point per package.** A package that serves RPC methods
  exposes exactly one `Register(router *rpc.Router)`, on its service type (or
  as a package function when it has no state). Its dependencies come through
  the constructor, not Register parameters. Register must work on a nil
  receiver, because `daemon/app.MethodTable` lists methods from nil services.
  `daemon/app.registerMethods` is the only list of registrations.
- **Import aliases name the domain and role** (`agentchat`, `agentprocess`,
  `workspacesvc`, `workspacepr`, `tokenusagestore`). Do not use legacy
  prefixes such as `node`.
- **Infra holds no feature policy.** Caches with a TTL that serve one screen
  belong to the service that serves it (for example the branch list cache in
  `workspace/service`), not to the infra client.
- **RPC type names are the TS contract.** `tools/tsgen` uses the Go type name as the
  TS name. When renaming a type that is on the wire, add its old TS name to
  `tsNames` in `tools/tsgen/naming.go` so the generated contract stays the same;
  remove the entry when the desktop is renamed too.

### Go file and package layout (cli)
- A file name does not repeat its package or directory: `git/branch.go`, not
  `git/git_branch.go`; `project/store/project.go`, not `project/store/project_store.go`.
  At most one file is named after the package itself (package doc and core types).
- Name files after the concept they hold. Tests use the production file's stem;
  platform suffixes (`_unix`, `_windows`) stay.
- A feature directory (`localtask`, `project`, `scheduledjob`, `workspace`,
  `tokenusage`, `analytics`, `preferences`, …) uses this layout:

  ```
  <feature>/
    types.go     domain types and errors
    service.go   business logic (split by topic into <topic>.go when large)
    rpc.go       method registration plus RPC params and results
    store/       SQLite persistence, one file per table or entity
  ```

- **Store naming.** One word, "store", for persistence everywhere; do not use
  "repository".
  - Concrete type: `store.<Resource>` in plural, built by `store.New<Resource>(…)`
    (`store.Workspaces`, `store.Tasks`, `store.Jobs`). One aggregate has one store:
    counters and side tables of that aggregate are methods on it
    (`Tasks.NextTaskKey`), not a second store.
  - Interface: defined by the consuming service, not the store package. Name it
    `Store` when the service has one, `<Resource>Store` when it has several
    (`localtask.TaskStore`, `localtask.TemplateStore`).
  - `Deps` field: same name as the interface (`Store`, `TaskStore`,
    `WorkspaceStore`, `PullRequestStore`).
  - Import alias from another package: `<feature>store` (`workspacestore`,
    `scheduledjobstore`, `tokenusagestore`).
  - The daemon builds every store once in `newStores` (`internal/daemon/app/stores.go`)
    and passes them to services; a service never builds its own store.
  - `store/` is for SQLite. A small JSON file owned by one service (for example
    `localtask/templates.go` and `task-templates.json`) stays in that service and
    takes its directory from `Deps`. Built-in content ships as files embedded with
    `go:embed`, not as Go string literals.

### Terminology consistency
These concepts have one canonical name in this codebase. Use only the listed name:

| Concept | Correct name | Do not use |
|---|---|---|
| A git repository with app config | **project** | repo, repository (in TS/app code) |
| The local git worktree checkout | **workspace** | branch, worktree (in user-facing code) |
| The local filesystem path of a workspace | **worktreePath** | localPath, path, cwd |
| The currently signed-in user | **currentUser** / **actorUser** | user, me, self |
| Agent CLI tools | **agentKind** | agentType, agentName |

---

## 9. Error Handling

### TypeScript / JavaScript
- All errors thrown from services are typed classes extending a base error class.
  Never `throw new Error("some string")` from a service — create a typed subclass.
- `catch` blocks must not be empty. At minimum, log the error with context.
- `Promise` rejections must be handled. Do not leave `.catch()` off a `void` promise
  unless you have explicitly added a `// fire-and-forget` comment.
- Use `getErrorMessage(error)` from `errors/getErrorMessage.ts` to extract the message from
  an `unknown` catch value. Never write `error instanceof Error ? error.message : String(error)`.

### Go
- Errors are wrapped with `fmt.Errorf("context: %w", err)` — always `%w` for error values.
- Sentinel errors are defined with `var ErrXxx = errors.New(...)` and tested with
  `errors.Is`. Never compare error strings.
- Errors that contain dynamic data use typed structs implementing the `error` interface.
- Never swallow errors silently. If an error is intentionally ignored, comment why:
  ```go
  _ = conn.Close() // best-effort cleanup; error is irrelevant at this point
  ```

---

## 10. Testing

### What requires tests
- **All new service methods** in `api-service` must have at least one test.
- **All new pure functions** (helpers, domain logic, utilities) must have unit tests.
- **All new CLI command flows** that contain branching logic must have tests.
- **Bug fixes must include a regression test** that fails before the fix and passes after.

### What does not require tests
- Cobra command wiring (the `init()` / flag registration blocks).
- Simple passthrough getters with no logic.
- Generated code.

### Test rules
- Tests must assert **behaviour**, not implementation. Do not test private state directly.
- Do not test the happy path only. Every conditional branch should have a test case.
- Tests must be independent — no shared mutable state between tests.
- In Go: use table-driven tests (`[]struct{ name, input, want }`) for functions with
  multiple input variants.
- In TypeScript: use `vitest`. Mock only what crosses a system boundary (network, file
  system, time). Do not mock internal helpers.
- Test files live adjacent to the file they test: `foo.ts` → `foo.test.ts`.

### Test quality bar
A test that only verifies the function did not panic is not a test. Every assertion must
check a concrete output value or a specific side effect.

---

## 11. File Size and Splitting

### Hard limits
- **500 lines**: no source file should exceed this. If it does, it must be split.
- **300 lines**: a React component. If it exceeds this, extract sub-components or hooks.
- **150 lines**: a custom hook. If it exceeds this, split into focused hooks.
- **40 lines** (Go): a single function. If it exceeds this, extract named sub-functions.
- **120 columns** (Go): a single line, with a tab counted as 4. `golangci-lint fmt` wraps code (golines);
  the `lll` linter fails on the rest. Wrap long strings with `+` and rewrap long comments.

### When to split a TypeScript file
- The file contains two or more exported symbols that are independently importable and
  have no dependency on each other.
- The file mixes type definitions with logic.
- The file has grown beyond its original single concern.

### When to split a Go file
- A `switch` statement has more than 10 cases with non-trivial case bodies.
- A struct has methods that belong to more than one concern.
- A function is longer than 40 lines.

### How to split
- New files in the same package (Go) or same directory (TS) do not create new import paths.
  This is the preferred first step.
- Extract a new package (Go) or directory (TS) only when the extracted unit is independently
  reusable by multiple consumers.
- Every split must preserve the existing public API exactly — no renaming of exported
  symbols as part of a structural split.

---

## 12. Performance Rules

### TypeScript / JavaScript
- Do not allocate objects or arrays inside a tight render loop or hot event handler.
  Define them outside or use `useMemo`.
- Do not call `JSON.stringify` / `JSON.parse` in a hot path. If serialisation is needed,
  measure first.
- Do not use `reflect` or deep-equality libraries (`lodash.isEqual`, `reflect.DeepEqual`
  in Go) in hot paths. Write typed field-by-field comparators instead.
- Virtualise long lists. Any list that could have more than 50 items must use
  `@tanstack/react-virtual`.

### Go
- **Goroutine-per-request** patterns (e.g., one goroutine per WebSocket message) require
  a semaphore. Unbounded goroutine spawning is a bug.
- **Subprocesses** (especially `git`, `gh`, `shell env` resolution) are expensive. Cache
  results with a TTL. Never spawn a subprocess to read static data (e.g., PATH resolution)
  on every call — cache with `sync.Once` or a TTL map.
- **Stale-while-revalidate** for blocking operations: if cached data exists (even if
  stale), return it immediately and refresh in the background. Never block a user-facing
  RPC call on a network operation when stale data is acceptable.
- `sync.Mutex` blocks all readers. Use `sync.RWMutex` for state that is read frequently
  and written rarely.
- Batch database or API operations when processing a list. Never issue one query per item
  in a loop.

### api-service (Cloudflare Workers + Neon — both serverless)

`api-service` runs on **Cloudflare Workers** and talks to **Neon** (serverless Postgres).
Both are serverless: a Worker isolate is created per request (or per concurrent burst) and
torn down after the response; Neon compute starts cold when the first connection arrives.
Every design decision must account for this.

#### No persistent in-process state

Module-scope variables (`let`, `const`, class instances at module level) **do not survive
between requests**. A new isolate starts with a fresh module graph on every request (or
after a period of inactivity). This means:

- **In-memory caches with a TTL do not work.** A cache populated in request N is not
  visible to request N+1 if it runs in a different isolate. Do not add module-scope cache
  variables expecting them to persist across requests.
- **The one safe use of module-scope state** is for values that are purely derived from
  the Worker's `env` bindings object, which is the same reference for the entire lifetime
  of a single isolate. `getServiceConfig` caches its result in a `WeakMap<object, ServiceConfig>`
  keyed on `c.env` — this works because `c.env` is stable within an isolate, and the
  `WeakMap` is GC-safe if the isolate is ever torn down.
- **Do not port Go/Node.js caching patterns to `api-service`.** Patterns like "module-scope
  `let cache = null`" or "module-scope `Map` with TTL" are standard in long-lived servers
  but broken in Workers. If cross-request caching is needed, use Cloudflare KV or Cache API.

#### Database connections — always via Hyperdrive in production

In production, Neon is reached through **Cloudflare Hyperdrive**, which terminates
the TCP connection inside Cloudflare's network and maintains a persistent pool on behalf
of the Worker. This is how the two serverless constraints are reconciled: Neon's compute
can stay warm because Hyperdrive holds the actual connections; Workers never hold a raw
connection themselves.

The connection path in `injectRequestContext` (`middlewares/context.ts`):

```
CF Worker request
  → hasHyperdriveBinding? yes (production)
      → createRequestDb(hyperdrive.connectionString)
        opens one pg.Client for this request, routed through Hyperdrive
        closed in the finally block after the response
  → hasHyperdriveBinding? no (local Bun dev)
      → getDb(DATABASE_URL)
        returns a pooled pg.Pool instance cached in module scope
```

Rules that follow from this:

- **`createRequestDb` is the production code path, not the exception.** The `getDb` pool
  path exists only for local development (no Hyperdrive binding). Do not treat it as the
  default.
- **Always close the request-scoped client in a `finally` block.** `injectRequestContext`
  already does this. If you introduce a new request-scoped client anywhere, the same
  pattern is mandatory — a leaked client holds a Hyperdrive slot and will eventually
  exhaust the pool.
- **Do not open additional connections inside a service method.** All DB access goes
  through the `db` instance injected at construction time. A service must never call
  `createRequestDb` or `getDb` directly.
- **Prefer `db.transaction(async (tx) => ...)` over multiple sequential writes.**
  A crash between two sequential `await db.update()` calls leaves the DB in a partial
  state. Wrap multi-step atomic writes in a transaction.
- **Neon auto-pauses idle compute.** The first query after a cold period has a connection
  latency spike (~100–500 ms). Design accordingly: do not assume sub-millisecond DB
  response times on the first query of a cold request.

#### Query discipline

- **`SELECT *` is banned.** Enumerate only the columns needed. Large text columns such as
  `prompt` (up to 4 096 chars) and `lastErrorMessage` cost real bandwidth to Neon and back.
  Fetching them just to perform an existence check is wasteful.
- **Never issue one query per item in a loop.** Use `Promise.all` to fan out independent
  queries, or restructure into a single query with `IN (...)` / `JOIN`.
- Independent queries within a single request must run concurrently with `Promise.all`,
  not `await`-ed in sequence.
- Service methods called on every protected endpoint (e.g., membership checks) must be
  as lean as possible — one query, no extra fetches.

#### External HTTP calls (QStash, relay metrics, OAuth providers)

- **Never loop over a list with sequential `await fetch(...)`** inside the loop.
  Use `Promise.all` with a concurrency limiter (semaphore) to bound simultaneous open
  connections.
- Workers have a per-request wall-clock limit. Long-running evaluators must use
  `Promise.race([work(), timeoutAfter(N)])` so a slow external service cannot cause the
  Worker to hit its CPU/wall-clock limit silently.
- Add a `console.warn` / `console.error` on any failed external HTTP call. An empty
  `catch {}` that silently swallows a failure makes relay downtime invisible.

---

## 13. What AI Agents Must Not Do

These rules exist to prevent common AI-assisted mistakes.

1. **Do not alter business logic while refactoring.** Refactor = structural change only.
   If the behaviour changes, it is a bug fix or feature, not a refactor.

2. **Do not remove or rename exported symbols without updating all import sites.**
   Search for all usages before removing anything exported.

3. **Do not create new files for single-use utilities.** A 3-line helper does not need
   its own file. Only extract to a shared file when there are 2+ consumers.

4. **Do not add `any` to fix a TypeScript error.** Understand the type and fix it
   correctly. If the correct type is complex, use `unknown` + a type guard.

5. **Do not swallow errors to make tests pass.** If a test fails, fix the code or the
   test — do not hide the error.

6. **Do not add a new dependency without checking if the functionality already exists**
   in the standard library, an existing dependency, or a small hand-written utility.

7. **Do not write tests that only test the happy path.** Every test file must include
   at least one error/edge-case scenario.

8. **Do not inline duplicate logic instead of calling the shared helper.** If
   `getErrorMessage`, `generateId`, `assertOrganizationMember`, or any other shared
   utility already exists, use it.

9. **Do not skip the layer contract.** A view must not call a store domain function
   directly. A handler must not query the database. A CLI command must not instantiate
   internal services that it does not own.

10. **Do not leave TODO comments without a linked issue or a concrete plan.** A TODO
    that describes a known deficiency without an action plan is noise.

11. **Do not port long-lived-server caching patterns to `api-service`.** Module-scope
    `let cache = null` or a `Map` with a TTL are correct patterns in Node.js or Go servers
    but **do not work** in Cloudflare Workers — each isolate starts fresh. If you find
    yourself adding a module-scope mutable variable to `api-service` to cache data across
    requests, stop and reconsider. Use Cloudflare KV, the Cache API, or restructure the
    query instead. The only safe module-scope cache is one keyed on `c.env` (a stable
    reference within a single isolate) via a `WeakMap`.

12. **Do not issue sequential `await` DB or HTTP calls in `api-service` when they are
    independent.** Sequential awaits in a serverless context consume wall-clock time that
    counts against the Worker's CPU budget. Use `Promise.all`.

---

## Appendix: Quick Reference

### TypeScript shared utilities
| Utility | Location | Use for |
|---|---|---|
| `generateId()` | `src/shared/ids/generateId.ts` | All UUID/random ID generation |
| `getErrorMessage(e)` | `desktop/src/renderer/errors/getErrorMessage.ts` | Extracting message from `unknown` catch value |

### api-service shared helpers
| Helper | Location | Use for |
|---|---|---|
| `assertOrganizationMember` | `api-service/src/services/shared/` | Auth check before any org-scoped mutation |
| `assertNodeOwnedByActor` | `api-service/src/services/shared/` | Auth check before node-scoped mutations |
| `nonEmptyStringSchema` | `api-service/src/validation/common.ts` | Any required string field in Zod schemas |

### Run commands
```bash
# TypeScript — from repo root or app directory
bun run typecheck        # tsc --noEmit
bun run lint             # biome check
bun run test             # vitest run (api-service) or vitest run (desktop)

# Go — from apps/cli or apps/relay
go build ./...
go test ./...
go vet ./...
```

### Token-usage domain (cli)
- `internal/tokenusage` is split into one-owner sub-packages (Phase 14):
  `collection` (periodic orchestration, scheduling timers, sync-to-API, cost
  backfill), `scanner` (provider parsing — codex/claude/opencode/pi/gemini),
  `ingestion` (source discovery + scan-input assembly), `attribution`
  (workspace/session ownership: CWD → workspace resolution + registry
  enrichment), `pricing` (model pricing catalog + cost estimation),
  `repository` (hourly-row persistence interface + record↔SQLite conversion),
  and `record` (the normalized `UsageRecord` leaf type).
- The collector coordinates but contains no provider parser; each provider
  scanner returns `[]record.UsageRecord` (never the db row type). Provider
  scanners do not access the database; attribution and pricing each have one
  owner. The `tokenusage` root package is a facade: `Service`,
  `NewCollectorWithRepository`.
- `record`, `pricing`, and `attribution` are leaf packages. The `scanner` package
  must not import `collection`, `ingestion`, or `repository`. The collector must
  not import provider parser code.

### Agent setup ownership (cli)
- `internal/agent/setup` is the single owner of agent installation, extension
  setup, and skill discovery (Phase 15). It is partitioned by concept:
  catalog (ListPiExtensions / ListPiAgents / ListSkills + EnumeratePiSkills
  discovery), installation (Install/Remove/Update extension + agent mutations
  + skill add/remove/update + managed-runtime sync — each takes an explicit
  target), and reconciliation (`GetInstalledState` compares desired state with
  installed state). Provider declarations (`defaultPiExtensionNames`,
  `piExtensionInstallSource`) live in `provider.go`, separate from execution.
- Discovery rules have one owner each: extension discovery = ListPiExtensions,
  skill discovery = EnumeratePiSkills, agent discovery = ListPiAgents. The
  reconcile state reuses the catalog's installed-state rule (package.json
  presence) instead of a second subprocess check.
- Setup code never imports rpc or daemon (param decoding lives in the node
  RPC services); no setup function forwards to another package — the
  hook-install forwarder was removed and callers use `setup/hooks` directly.

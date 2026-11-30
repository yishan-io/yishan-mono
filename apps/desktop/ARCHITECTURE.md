# Desktop Renderer Architecture

This document defines the ownership model for the Electron Renderer
(`apps/desktop/src/renderer`). It is the contract enforced by
`src/renderer/architecture.test.ts` and the mandatory reading for any change
in the Renderer.

The Electron main process (`src/main`) is
[documented separately](./src/main/ARCHITECTURE.md). Change it only when a
Renderer boundary requires a host contract change.

The detailed Domain specification is
`../../.my-context/architecture/refactor/desktop-domain-rules.md`.

## Top-Level Owners

| Path | Owner | Examples |
|---|---|---|
| `app/` | Assembly only, no business logic (see [What belongs in app](#what-belongs-in-app)) | `RendererApplication.tsx`, `routes/`, `events/`, `runtime/`, `features/` (screens that lay out several Domains, such as the shell and the project/workspace navigator), `selectors.ts` |
| `domains/` | Product behavior, split by Domain | see the list below |
| `api/`, `rpc/` | Transport | REST transport (`restClient`), daemon JSON-RPC transport core |
| `events/` | The two event sources | `subscribeDaemonEvent` (daemon WebSocket), `subscribeHostEvent` (main process); payload types in `src/shared/contracts/daemonEvents.ts` and `hostEvents.ts` |
| `hooks/` | Domain-free React behavior | request guards, refresh behavior, context-menu state |
| `ui/` | Domain-free stateless presentation | primitive controls, layout, typography, code themes |
| `platform/` | Host facilities | clipboard, platform detection, host bridge |
| `shortcuts/` | Keybinding framework | metadata, runner, display, overrides |

Business-neutral primitives used by both processes live in `src/shared`
(`shared/async`, `shared/ids`, `shared/path`, `shared/version`, ...).

Do not create root `helpers/`, `utils/`, `common/`, `services/`, `stores/`,
`commands/`, `runtime/`, `components/` or generic `shared/` buckets.

The Renderer has 15 Domains: `agent`, `browser`, `files`, `git`, `local-task`,
`notification`, `organization`, `overview`, `project`, `scheduled-job`,
`session`, `settings`, `terminal`, `workbench`, `workspace`.

## Domain Layers

A Domain uses only the directories its responsibilities require:

| Layer | Responsibility |
|---|---|
| `features/<use-case>/` | One use case or smart UI group, including its local UI, Hooks, State, types and helpers |
| `ui/` | Stateless Domain presentation shared by several Features |
| `hooks/` | React behavior or lifecycle shared by several Features |
| `queries/` | react-query keys and `queryOptions` for the Domain's server data (no React) |
| `state/` | Client state (selections, filters, streaming data) and synchronous actions |
| `commands/` | Business operations that add coordination or policy |
| `subscriptions/` | Reactions to asynchronous facts owned by the Domain |
| `runtime/` | Long-lived resources with explicit start, stop or cleanup |
| `daemon/`, `api/`, `host/`, `persistence/` | Concrete external boundaries and DTO mapping |
| `<named-concept>/` | Optional cohesive internal module named in business vocabulary (`chat/`, `tabs/`, `pull-request/`) |

Do not create `model/`, `services/`, `rules/` or `infrastructure/` buckets,
Domain `events/` directories, or empty layers.

Feature-local code stays in its Feature. Domain `ui/` does not read Stores,
call Commands, perform I/O or own lifecycle resources; it receives business
data and actions through props and may own local interaction state. Keep a
Hook only for real React behavior, not to rename one Store selector or action.
Subscriptions own simple subscribe/unsubscribe reactions; Runtime is for
registries, processes, queues, timers and reconnecting subscriptions.

## Domain Public API

A Domain's root `index.ts` is its only cross-Domain public API. Use explicit
named exports, never `export *`. Export only what has a consumer outside the
Domain: intentional Stores and their actions, business operations, stable
concepts, required Hooks and UI entry points. Do not export external clients,
Runtime registries, compatibility aliases or Feature-local details.

External consumers read a public Store and call its public actions. They do not
call `setState()`, mutate returned State or deep-import `state/`.

A Feature or named internal module may have an `index.ts` only when several of
its exports form one API for outside consumers; technical directories never
have one. Domain code imports concrete files and never its own root index.

## Server Data

Daemon and REST request/response data lives in react-query
(`src/renderer/queryClient.ts`), never in a Store:

- A Domain defines one key factory and its `queryOptions` in
  `queries/<domain>Queries.ts`. Every daemon key starts with the session
  `QueryScope` (`useQueryScope()` / `getQueryScope()`: user, daemon,
  organization), so a switch never serves another scope's rows.
- `queryFn` is the typed procedure from the Domain's `daemon/` or `api/`
  boundary, so responses are decoded once.
- Views read through hooks in the Domain's `hooks/` (`useQuery(...)`); code
  outside React uses `queryClient.fetchQuery` or `ensureQueryData`.
- Mutations use `useMutation` and invalidate the affected keys.
- Daemon events that change server data are mapped to `invalidateQueries` or
  `setQueryData` in `app/events/queryBindings.ts`, never in views.
- Do not copy query data into a Store or hand-roll loading flags, request ids
  or stale-response guards.

`domains/overview` is the reference migration for data one view reads.

### Shared cached data (projects, workspaces)

Data that many Domains read outside React follows `domains/project` and
`domains/workspace`:

- **Reads** go through lookups in `state/<domain>Lookups.ts`: `getX()` for
  commands and `useX()` for views, both reading the current scope's cache
  (`useQueryCacheData`, so no provider is needed). Other Domains import the
  lookups, never the query keys. A lookup that combines two queries returns
  one stable reference per pair of inputs.
- **Loads** use `fetchLatestQuery` (`queryClient.ts`): it cancels a fetch of
  the same key still in flight, so the latest load wins.
- **Local writes** after a successful daemon call go through the Domain's
  cache commands (`projectSnapshotCache.ts`, `workspaceCaches.ts`): they
  cancel the in-flight fetch first, then `setQueryData` with an immer recipe,
  so an older load never overwrites a newer write. Revert the write when the
  daemon call fails. No separate mutation fence is needed.
- **Reacting to changes** of the cached list (tab cleanup, create progress) is
  a Subscription on the query cache (`workspace/subscriptions/workspaceListSync.ts`),
  not code in each command. Query cache listeners run synchronously, so a
  command changes the selection *before* it writes the cache
  (`selectAfterClose`). The cache keeps the old reference when new data is
  deeply equal, so an unchanged list does not notify.
- **Derived data** such as the navigator's workspace order is computed from
  the cache by a pure function (`workspace/navigatorOrder.ts`), never written
  back into a Store from a render effect.
- **Tests** seed the cache with `seedProjects` / `seedWorkspaces`
  (`state/*Store.testUtils.ts`); the global test setup clears the cache after
  each test. Tests that mock a Domain build its lookups with
  `createProjectLookupsMock` / `createWorkspaceLookupsMock`.

## Events

The renderer has two event sources, each subscribed once and fanned out by
event name:

- **Daemon** — `subscribeDaemonEvent(topic, listener)`: everything the daemon
  pushes on `events.frontendStream`, including pi session events.
- **Main process** — `subscribeHostEvent(name, listener)`: menu actions, auto
  update, webview key presses and new-window requests.

The daemon connection status is part of the daemon source:
`subscribeDaemonConnectionStatus(listener)`, also from `events/`.

Payloads arrive as sent: no field checks, no second name, no wrapper. Event
names follow the dot-namespace convention (`docs/coding-guide.md`, section 8);
the sender owns them. A Domain subscribes to the events it owns in its own
`subscriptions/`; `app/events/index.ts` only starts and stops them. The
renderer never sends itself messages through either source — request/response
data such as the daemon identity is a query. Per-session streams (terminal
output) are RPC subscriptions in the Domain's `daemon/` client.

## Stores and Selectors

- Each Domain owns its Zustand Stores in `domains/<domain>/state/`. Stores
  hold client state only; server data is in react-query.
- React consumers subscribe with `store(selector)`; non-React consumers read
  `store.getState()` and call `store.getState().action()`.
- Every Store uses the immer middleware; actions change the draft.
- Store actions are synchronous, preserve invariants and own no I/O,
  subscriptions or cross-Domain coordination.
- Keep a selector only for reused or complex pure derivation. Do not add
  getter, Hook or action wrappers that only forward Store access.
- Cross-Domain projections belong in `app/selectors.ts`.

## Hooks

- A Hook used by one Feature stays in that Feature; one shared by several
  Features of a Domain lives in that Domain's `hooks/`; a Domain-free Hook
  lives in root `hooks/`.
- Hooks that own timers or subscriptions move to a Runtime with explicit
  start and stop.
- Pure transforms are functions, not Hooks.

## Composition and Dependency Direction

```text
app -> Domain public APIs
Feature -> own Domain modules -> other Domain public APIs
Domain ui -> React + props + root ui
Command -> own State + own boundary adapters + other Domain public APIs
Subscription -> subscribeDaemonEvent / subscribeHostEvent + own State or Command
boundary adapter (daemon/, api/, host/, persistence/) -> transport + DTO mapping
```

Domains never import `app`, except `app/contracts/`: the interfaces App
offers to Domains (for example `useDialogRegistration`, the pane visibility
context, the tab kind definition, and `useTabs()` for asking where a tab
goes). `app/contracts/` holds types,
contexts and hooks only, imports no Domain and no other app code, and App
provides the implementations. Nothing deep-imports another Domain's
internals.

## What belongs in app

`app/` assembles the Domains; it holds no business logic. It has three jobs:

1. **Startup and lifetime**: the startup sequence, starting and stopping
   each Domain's event handlers, the daemon connection monitor, global
   shortcuts.
2. **Routes and page layout**: the routes, and the screens that place several
   Domains' views together (the shell, the project/workspace navigator, the
   title bar, the app menu).
3. **Registration**: wiring the parts Domains provide (tab kinds, event
   handlers) together.

There are no cross-Domain business flows in `app`. When one action affects
several Domains, one Domain owns the outcome and the others react to its
changes (a subscription) or read its data (a query):

- Server data loads through queries and is refreshed by invalidation, not by
  a load flow that writes into several Domains.
- A Domain keeps its own state valid against data it depends on, for example
  workbench navigation re-selecting when the selected workspace disappears.
- Each tab kind's behavior (rendering, cleanup on close) belongs to its
  Domain; `app` registers the kinds, and callers open and close tabs through
  hooks.

Code that touches only one Domain belongs in that Domain.

Root capabilities and their dependency rules:

| Capability | Rule |
|---|---|
| `rpc/` | Imported only by `app/events`, `app/runtime`, `events/` and Domain boundary directories, and only through `rpc/index` |
| `events/` | Imports `rpc` and `shared` only; never App or Domains |
| `api/` | Per-resource REST clients live in Domain `api/` directories |
| `platform/` | Never imports App or Domains |
| `hooks/`, `ui/` | Never import App, Domains, transport or main-process code |
| `src/shared` | Never imports Renderer, Main or Domains |

Renderer code may type-import main-process bridge contracts only from the files
listed in the architecture test.

## Architecture Test

`src/renderer/architecture.test.ts` scans production files and enforces:

- the layer and import rules above (R1–R28: UI and transport, State layer,
  shared UI, Workbench stays product-free outside `commands/`, cross-Domain
  imports only through `index.ts`, no `app` imports from Domains, the RPC
  whitelist, leaf capabilities, no generic buckets, no technical indexes, no
  `Utils`/`Helpers` file names, synchronous Store actions, business-free
  Domain UI);
- explicit exports in Domain indexes, and removed root directories staying
  deleted;
- **R29, no reciprocal imports between top-level units** (a Domain or a root
  directory such as `api/` or `shortcuts/`), counting static and dynamic
  imports;
- **R30, file size**: 300 lines for `.tsx` files and 500 for other files;
- **R31, query keys** are defined only in Domain `queries/` files;
- **R32, `queries/` stays React-free** so commands and event bindings can use
  it.

R29, R30 and R31 started with existing violations, recorded in
`src/renderer/architecture.debt.ts`. Those lists only shrink: the test fails on
any new violation and on any listed one that no longer occurs. Fix the cycle
or split the file; never add an entry, and remove the entry in the change that
fixes it. All other rules have no debt and must stay at zero.

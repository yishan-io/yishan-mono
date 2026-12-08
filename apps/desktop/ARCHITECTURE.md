# Desktop Renderer Architecture

This document defines the ownership model for the Electron Renderer
(`apps/desktop/src/renderer`). It is the contract enforced by
`src/renderer/architecture.test.ts` and the mandatory reading for any change
in the Renderer.

The Electron main process (`src/main`) is
[documented separately](./src/main/ARCHITECTURE.md). Change it only when a
Renderer boundary requires a host contract change.

The detailed Domain specification is
`../../.my-context/architecture/rules/desktop-domain-rules.md`.

## Top-Level Owners

| Path | Owner | Examples |
|---|---|---|
| `app/` | Assembly and the workspace shell (tabs, panes, layout), no business logic (see [What belongs in app](#what-belongs-in-app)) | `App.tsx`, `AppRoutes.tsx`, `features/` (the shell, which lays out several Domains, the app menu, onboarding, startup), `tabs/` (the whole tab system), `state/` (layout and popup Stores), `events/` (starts every event handler), `contracts/` |
| `domains/` | Product behavior, split by Domain | see the list below |
| `transport/` | The three outside connections, one directory each | `daemon/` (`daemonClient` from its index, `subscribeDaemonEvent` from `events`), `rest/` (`client`), `host/` (`bridge`, `subscribeHostEvent` from `events`); the daemon client, its event types and the generated method types come from `@yishan-io/core/daemon` (`packages/core`); host event types in `src/shared/contracts/hostEvents.ts` |
| `query/` | The shared react-query client and reading its cache; imports no other root unit. Query keys and options stay in Domains | `queryClient.ts` (`rendererQueryClient`, `fetchLatestQuery`), `useQueryCacheData.ts` |
| `ui/` | Reusable stateless presentation shared by all Domains, grouped by business (see [Root ui](#root-ui)) | `common/` (primitive controls, layout), `settings/`, `task/`, `git/`, `file/`, `agent/`, `project/`, `scheduled-job/`, `notification/`, `workspace/`; typography, code themes, `runtimeLayer/` (fixed layers that keep DOM such as webviews alive outside the React tree) |
| `platform/` | Host facilities | clipboard, platform detection |
| `toast/` | App-wide short messages | `showToast` (callable anywhere, also outside React); shown by `app/features/launch/Toaster.tsx` |
| `shortcuts/` | Keybinding framework | metadata, runner, display, overrides |
| `testing/` | Test support shared by all units; never imported by production code. Support for one module stays beside it as `*.testUtils.ts` | `setup.ts` (loaded by vitest), Monaco stubs, `renderWithAppTheme`, `renderWithQueryClient` |

Business-neutral primitives used by both processes live in `src/shared`
(`shared/async`, `shared/ids`, `shared/path`, `shared/version`, ...).

Do not create root `helpers/`, `utils/`, `common/`, `services/`, `stores/`,
`commands/`, `runtime/`, `components/` or generic `shared/` buckets.

The Renderer has 15 Domains: `agent`, `browser`, `files`, `git`, `local-task`,
`model`, `notification`, `overview`, `preferences`, `scheduled-job`,
`session`, `settings`, `subscription-usage`, `terminal`, `workspace`. The tab system is not a Domain: it
is part of `app/` (see [Tabs](#tabs)).

## Root ui

`ui/` holds every reusable stateless component. A group may know business words
(a task status and its icon) but imports no Domain, App, transport or Store;
business types come from `@shared/contracts` or `@yishan-io/core`.

- A component belongs in `ui/` once two Features use it. Until then it stays in
  its Feature.
- `ui/` decides how something looks, never what is allowed: selection and
  validation rules stay in the Domain.
- Prefer plain values (`status`) over whole records (`task`).
- State in `ui/` is interaction mechanics only (dragging, open submenu,
  animation), never business state, loading, submission or a copy of a prop.
- `ui/common` imports no other group; business groups may import `ui/common`.
- Import the file directly; groups have no `index.ts`, and Domains do not
  re-export `ui/` components.

## Domain Layers

A Domain uses only the directories its responsibilities require:

| Layer | Responsibility |
|---|---|
| `features/<use-case>/` | One use case or smart UI group, including its local UI, Hooks, State, types and helpers |
| `hooks/` | React behavior or lifecycle shared by several Features |
| `queries/` | react-query keys, `queryOptions` and cache lookups for the Domain's server data; no components |
| `mutations/` | Server writes as plain async functions: call the daemon or API, update the Domain's cache, restore it on failure |
| `state/` | Client state (selections, filters, streaming data) and synchronous actions |
| `subscriptions/` | Reactions to asynchronous facts owned by the Domain |
| `runtime/` | Long-lived resources with explicit start, stop or cleanup |
| `daemon/`, `api/`, `host/`, `persistence/` | External boundaries that do real work: DTO mapping, caching, binary framing. Not for one-line forwards |
| `<named-concept>/` | Optional cohesive internal module named in business vocabulary (`chat/`, `tabs/`, `pull-request/`) |

The agent Domain's `chat/` holds the types of chat data and pure functions on it, such as
reading pi messages and building the transcript. It imports no other part of the renderer;
handling a pi event, which writes State, belongs to `agent/runtime/`.

Do not create `model/`, `services/`, `rules/` or `infrastructure/` buckets,
Domain `events/` directories, or empty layers.

Feature-local code stays in its Feature, and Domains have no `ui/` directory.
Keep a Hook only for real React behavior, not to rename one Store selector or action.
Subscriptions own simple subscribe/unsubscribe reactions; Runtime is for
registries, processes, queues, timers and reconnecting subscriptions.

Dependencies point down: `features` use `hooks`, `mutations`, `queries` and `state`;
`subscriptions` use `mutations`, `queries` and `state`; `mutations` use `queries`.
A mutation does not select, navigate, or show a toast or dialog: its caller does. It is
a plain function because drag handlers, hotkeys and other Domains call it outside React;
a view that shows pending or failed wraps it in `useMutation`.

Domains have no `commands/` directory: server writes go to `mutations/`, other actions
beside their user (see [Where actions and Hooks live](#where-actions-and-hooks-live)).
The architecture test checks it (R42).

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
(`src/renderer/query/queryClient.ts`), never in a Store:

- A Domain defines one key factory and its `queryOptions` in
  `queries/<domain>Queries.ts`. Every daemon key starts with the session
  `QueryScope` (`useQueryScope()` / `getQueryScope()`: user, daemon,
  organization), so a switch never serves another scope's rows.
- `queryFn` calls the daemon with `daemonClient.call("x.y", params)` from `@renderer/transport/daemon`
  (typed by the generated contract), or a Domain `api/` procedure for REST.
- Views read through hooks in the Domain's `hooks/` (`useQuery(...)`); code
  outside React uses `queryClient.fetchQuery` or `ensureQueryData`.
- Writes live in `mutations/` and update the Domain's cache or invalidate the affected keys.
- Daemon events that change server data are mapped to `invalidateQueries` or
  `setQueryData` in the owning Domain's `subscriptions/`, never in views.
- Do not copy query data into a Store or hand-roll loading flags, request ids
  or stale-response guards.

`domains/overview` is the reference migration for data one view reads.

### Shared cached data (projects, workspaces)

Data that many Domains read outside React follows `domains/workspace`
(projects and workspaces):

- **Reads** go through lookups in `queries/<domain>Lookups.ts`: `getX()` for
  code outside React and `useX()` for views, both reading the current scope's cache
  (`useQueryCacheData`, so no provider is needed). Other Domains import the
  lookups, never the query keys. A lookup that combines two queries returns
  one stable reference per pair of inputs.
- **Loads** use `fetchLatestQuery` (`query/queryClient.ts`): it cancels a fetch of
  the same key still in flight, so the latest load wins.
- **Local writes** after a successful daemon call go through the Domain's
  cache functions (`queries/workspaceCache.ts`): they
  cancel the in-flight fetch first, then `setQueryData` with an immer recipe,
  so an older load never overwrites a newer write. Revert the write when the
  daemon call fails. No separate mutation fence is needed.
- **Reacting to changes** of the cached list (tab cleanup, the selection) is
  a Subscription on the query cache (`workspace/subscriptions/workspaceListSync.ts`),
  not code in each command. Query cache listeners run synchronously, so a
  command changes the selection *before* it writes the cache
  (`selectAfterClose`). The cache keeps the old reference when new data is
  deeply equal, so an unchanged list does not notify.
- **Derived data** such as the navigator's workspace order is computed from
  the cache by a pure function (`workspace/features/navigator/navigatorOrder.ts`), never written
  back into a Store from a render effect.
- **Tests** seed the cache with `seedProjects` / `seedWorkspaces`
  (`queries/workspaceData.testUtils.ts`); the global test setup clears the cache after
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
`daemonClient.subscribeConnectionStatus(listener)`, from the `transport/daemon` index.

Payloads arrive as sent: no field checks, no second name, no wrapper. Event
names follow the dot-namespace convention (`docs/coding-guide.md`, section 8);
the sender owns them. A Domain subscribes to the events it owns in its own
`subscriptions/`; `app/events/index.ts` only starts and stops them. The
renderer never sends itself messages through either source — request/response
data such as the daemon identity is a query. Per-session streams (terminal
output) are RPC subscriptions owned by the Domain's `daemon/` module.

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
- A projection of one Domain's data belongs to that Domain; one that joins
  several Domains belongs to the feature that shows it.

## Where actions and Hooks live

- Server reads go to `queries/` and server writes to `mutations/`. Place other code by
  who uses it: an action or Hook used by one Feature (or subscription) stays there. One
  shared by several goes to the Feature that owns the use case, a Hook to `hooks/`, State
  to `state/`, and a pure rule to a named file at the Domain root.
  An action that other Domains also call is still exported from the root `index.ts`.
  There is no root `hooks/`; interaction Hooks shared across Domains live in `ui/common/`.
- Hooks that own timers or subscriptions move to a Runtime with explicit
  start and stop.
- Pure transforms are functions, not Hooks.
- A name does not repeat what its directory or types already say.

## Daemon Calls

Daemon RPC is typed end to end: `daemonClient.call("git.listChanges", params)` takes its
params and result types from `@yishan-io/core/daemon/generated`
(`packages/core/src/daemon/generated.ts`), generated
from the Go method table. Call it directly from actions, queries, hooks,
features, subscriptions, runtime and app, and use the generated types instead
of local aliases or copies. Do not wrap a method in a one-line function. A
Domain `daemon/` module exists only for real work around the transport (a
cache, binary frames, mapping a wire shape the UI cannot use). Tests mock the
transport with `mockDaemonCalls` from
`transport/daemon/daemonCallMock.testUtils.ts`.

## Composition and Dependency Direction

```text
app -> Domain public APIs
Feature -> own Domain modules -> other Domain public APIs
root ui -> React + props + shared contract types
Command -> own State + daemonClient.call() + own boundary adapters + other Domain public APIs
Subscription -> subscribeDaemonEvent / subscribeHostEvent + own State or Command
boundary adapter (daemon/, api/, host/, persistence/) -> transport + real mapping
```

Domains never import `app`, except `app/contracts/`: the interfaces App
offers to Domains. `app/contracts/` holds types, contexts and hooks only,
imports no Domain and no other app code, and App provides the
implementations. Nothing deep-imports another Domain's internals.

| Contract | What a Domain gets |
|---|---|
| `agentChat` | `useAgentChatComposer()`: put attachments into the composer of a workspace's agent chat (the browser sends a picked page element), or hand text to an agent's input, a terminal tab's or a chat's (the PR pane sends review comments) |
| `dialogs` | `useDialogRegistration`: tells App a dialog is open (popup tracking) |
| `sidePanes` | the side panes' collapsed state and toggles for views placed in the shell |
| `tabs` | `TabKind` and `TabSession` (a Domain's sessions shown as tabs), `useTabs()` (one stable API: select a tab, open one in the opposite pane, `focus` — read and consume the request to take focus when a tab is revealed), `useSelectedTab()` (which tab is shown, read through a subscription) |
| `rightPanels` | `RightPanel`: a Domain's right pane panel |

## What belongs in app

`app/` assembles the Domains; it holds no business logic. It has three jobs:

1. **Startup and lifetime**: the startup sequence, starting and stopping
   each Domain's event handlers, the daemon connection monitor, global
   shortcuts.
2. **Routes and page layout**: the routes, and the screens that place several
   Domains' views together (the shell, the
   app menu).
3. **Registration**: wiring the parts Domains provide (tab kinds, event
   handlers) together.

There are no cross-Domain business flows in `app`. When one action affects
several Domains, one Domain owns the outcome and the others react to its
changes (a subscription) or read its data (a query):

- Server data loads through queries and is refreshed by invalidation, not by
  a load flow that writes into several Domains.
- A Domain keeps its own state valid against data it depends on, for example
  workspace navigation re-selecting when the selected workspace disappears.
- Each tab kind's behavior (rendering, cleanup on close) belongs to its
  Domain; `app` registers the kinds and keeps one tab per session.

Code that touches only one Domain belongs in that Domain.

The shell follows the same layers as the rest of `app`:

| Layer | Holds |
|---|---|
| `state/` | `layoutStore` (side panes, overlay panel), `popupStore` |
| `tabs/` | the whole tab system except its Domain-facing interface (`contracts/tabs`): `tabKinds` (the kinds App assembles from the Domains), `tabSessionSync`, `tabActions` and `paneActions` (what the user does), `tabFocus`, `tabsApi` (implements the interface), `state/` (`tabStore`, `splitPaneStore`, pure helpers in `tab-list/` and `split-pane/`), `view/` (split panes, tab bar, tab surfaces) |
| `events/` | starts every event handler (`index`), and the shell's own syncs: `daemonIdentitySync`, `activationSync`, `workspaceTabSync` |
| `features/` | `shell/` (app frame, `shortcuts/`, `left-pane/`, `main-pane/`, `right-pane/`, whose `rightPanels` lists the Domains' panels), `app-menu/`, `onboarding/`, `startup/`, `notices/` |

## Tabs

Tabs follow Domain sessions. A tab holds only placement: its pane, order,
selection and pinned state. The session it shows lives in the Domain.

- A Domain that shows something as tabs owns a session Store (one entry per
  terminal, chat, open file, browser page, diff) and exports one
  `TabKind` (`app/contracts/tabs`): how to subscribe to its
  sessions, list them (key, workspace, title, icon, modified and preview
  marks, `reveal`), render one, end one (`onClose`), and optionally its icon,
  focus target, `keepMounted`, promotion out of preview.
- Opening a session is the Domain adding it to its own Store; closing a tab
  asks the Domain to end the session. Subscriptions, runtimes and daemon
  events change only Domain state; they import nothing tab-related.
- `app/tabs/tabKinds.tsx` lists the kinds; `app/tabs/tabSessionSync.ts`
  keeps one tab per session (adds, removes, projects title and icon, reveals
  and selects, requests focus).
- Each workspace has one preview slot shared by the kinds that can preview
  (file, media, diff): a new preview replaces the old one in its place, also
  across kinds (`tabSessionSync` ends the other kind's session).
- Domain views ask for placement through `useTabs()` and read focus requests
  through `useTabs().focus`; they never touch the tab Store, which only
  `app/` imports.
- The right pane works the same way: each Domain exports a
  `RightPanel`, `rightPanels.ts` in `shell/right-pane/` lists them, and
  `layoutStore` keeps the selected panel id per workspace.
- `workspaceTabSync` drops the tabs and right pane state of workspaces that
  leave the loaded list.

Root capabilities and their dependency rules:

| Capability | Rule |
|---|---|
| `transport/` | Connections depend only as `rest -> daemon -> host`; never imports App, Domains, `query/`, `ui/`, `platform/` or `toast/`. Product mapping stays in Domain boundaries. It has no common index |
| `transport/daemon/` | Imported only through its index or `events`; never by pure UI (`ui/`) or Domain `state/` |
| `transport/rest/` | Never imported by views, Domain `state/` or Domain `hooks/`; per-resource REST clients live in Domain `api/` directories |
| `transport/host/` | Main-process commands and events |
| `platform/` | Never imports App or Domains |
| `toast/` | Never imports App or Domains; never used by `ui/` |
| `ui/` | Never import App, Domains, transport or main-process code |
| `src/shared` | Never imports Renderer, Main or Domains |

Renderer code may type-import main-process bridge contracts only from the files
listed in the architecture test.

## Architecture Test

`src/renderer/architecture.test.ts` scans production files and enforces:

- the layer and import rules above (R1–R28: UI and transport, State layer,
  shared UI, cross-Domain imports only through `index.ts`, no `app` imports
  from Domains except `app/contracts`, the RPC
  whitelist, leaf capabilities, no generic buckets, no technical indexes, no
  `Utils`/`Helpers` file names, synchronous Store actions, business-free
  Domain UI);
- explicit exports in Domain indexes, and removed root directories staying
  deleted;
- **R29, no reciprocal imports between top-level units** (a Domain or a root
  directory such as `transport/` or `shortcuts/`), counting static and dynamic
  imports;
- **R30, file size**: 300 lines for `.tsx` files and 500 for other files;
- **R31, query keys** are defined only in Domain `queries/` files;
- **R32, `queries/` imports neither React nor the Domain's `features/` and
  `hooks/`**, so code outside React can use it. Its `useX()` lookups go through
  `query/useQueryCacheData`;
- **R33, Domain `subscriptions/` and `runtime/` import nothing tab-related**
  (`app/contracts/tabs`);
- **R34, the tab store is imported only inside `app/`** (never by Domains or
  other root units; `app/contracts` is excluded);
- **R42, no Domain `commands/`**;
- **R43, `mutations/` only write**: no React, UI, toast, or Domain features, hooks, state or
  subscriptions (the session Domain's state is the exception: its store is its cache);
- **R44, `features/` stay on top**: queries, mutations, state and subscriptions never
  import them;
- **R45, `agent/chat/` stays pure**: it imports nothing else from the renderer.

R29, R30 and R31 started with existing violations, recorded in
`src/renderer/architecture.debt.ts`. Those lists only shrink: the test fails on
any new violation and on any listed one that no longer occurs. Fix the cycle
or split the file; never add an entry, and remove the entry in the change that
fixes it. All other rules have no debt and must stay at zero.

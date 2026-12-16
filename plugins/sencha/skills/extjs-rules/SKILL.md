---
name: extjs-rules
description: Ext JS 8.1 Project Rules
---

## 1. Workspace Detection (Run First)
Before writing code, inspect `app.json` (and `workspace.json` if present) to lock in:
- **Toolkit:** `"classic"` vs `"modern"` (or universal build profiles in `builds`). NEVER mix Classic and Modern classes, xtypes, or configs in the same view.
- **Namespace:** `"name"` in `app.json` (e.g., `MyApp`). Every `Ext.define` class name MUST match its file path under `app/` (`MyApp.view.users.Grid` → `app/view/users/Grid.js`).
- **Framework Version:** Verify `8.1.x` in `app.json` or `ext/package.json`.

## 2. Classic vs. Modern Hard Boundaries
Check the active toolkit before choosing components or properties:

| Concept | Classic Toolkit (`ext/classic`) | Modern Toolkit (`ext/modern`) |
| :--- | :--- | :--- |
| **Root Viewport** | `Ext.container.Viewport` (`viewport` plugin) | `Ext.Viewport` (singleton, add items via `Ext.Viewport.add()`) |
| **Layouts** | `layout: 'hbox'`, `'vbox'`, `'border'`, `'fit'`, `'card'` | `layout: { type: 'hbox' }` (CSS Flexbox-backed; no `'border'` layout—use `docked: 'top'/'left'`) |
| **Docked Toolbars** | `dockedItems: [{ xtype: 'toolbar', dock: 'top' }]` | `items: [{ xtype: 'toolbar', docked: 'top' }]` |
| **Grid Columns** | `dataIndex`, `renderer`, `xtype: 'widgetcolumn'` | `dataIndex`, `renderer`, `cell: { xtype: 'widgetcell' }` |
| **Dialogs / Windows** | `Ext.window.Window` (`xtype: 'window'`), `.show()` | `Ext.Dialog` (`xtype: 'dialog'`), `.show()` |
| **Scrolling** | `scrollable: true` | `scrollable: true` (never `autoScroll: true`) |
| **Form Fields** | `fieldLabel`, `allowBlank: false`, `vtype` | `label`, `required: true`, `validators` |

## 3. Ext JS 8.1 API & Lifecycle Rules
- **Declarative Configs Only:** Define custom properties inside `config: { ... }` on `Ext.define` subclasses so Ext JS generates `getX()`, `setX()`, `applyX()`, and `updateX()` hooks automatically. Do not put mutable objects/arrays directly on the class prototype (shared across instances); initialize them in `initComponent` (Classic) or `initialize` (Modern) or via `config`.
- **Lifecycle Hooks:**
  - **Classic:** Override `initComponent()` and ALWAYS call `this.callParent()` **before** accessing `this.items` or child references, or **after** assigning `this.items = [...]`.
  - **Modern:** Override `initialize()` and ALWAYS call `this.callParent()`. Never use `initComponent` in Modern.
- **MVVM & ViewControllers:**
  - Bind dynamic state via `viewModel` (`bind: '{record.name}'`) instead of manual `Ext.getCmp()`.
  - Never use `Ext.getCmp()` in application code. Use `reference: 'myGrid'` + `this.lookup('myGrid')` inside a `ViewController`.
  - Always clean up listeners/stores created manually in `destroy()` (`this.callParent()`).
- **Removed / Deprecated 4.x–6.x Patterns (FORBIDDEN):**
  - Do NOT use `Ext.reg()`, `Ext.extend()`, `Ext.namespace()`, `initComponent` in Modern, `autoScroll`, `Model.set()` without `Ext.data.Model` schema, or synchronous `Ext.Ajax` (`async: false`).
  - Use `Ext.create('MyApp.view.Foo')` or declarative `{ xtype: 'foo' }`—never `new MyApp.view.Foo()`.

## 4. Fashion Theming & SCSS Rules
Ext JS 8 compiles Sass via **Fashion** (JS-based Sass compiler inside Sencha Cmd), NOT Ruby Sass.
- **File Naming Convention:** SCSS files MUST mirror the JS class path and namespace:
  - `MyApp.view.main.Main` → `sass/src/view/main/Main.scss` (component rules) and `sass/var/view/main/Main.scss` (variables).
  - Global theme variables go in `sass/var/all.scss` (or `sass/var/Application.scss`).
- **Variable Syntax:** Use `$var: value !default;` in `sass/var/` files. Do NOT use `@import` for framework partials—Fashion auto-discovers files matching active JS classes in the build dependency graph.
- **UI Mixins:** Create custom component variants with `ui: 'primary'` in JS and `@include extjs-button-small-ui($ui: 'primary', ...)` (Classic) or `@include button-ui($ui: 'primary', ...)` (Modern) inside `sass/src/`.
- **Icon Fonts:** Use FontAwesome classes (`iconCls: 'x-fa fa-save'`) rather than hardcoded `<img>` paths.

## 5. Sencha Cmd Workflows (Run via Bash)
Always execute `sencha` commands from the **app root directory** (where `app.json` lives).
- **Verify Environment:** `sencha which`
- **Development Build (Fast, Uncompressed):** `sencha app build development`
- **Production Build (Minified + Fashion CSS):** `sencha app build production`
- **Live Dev Server + Fashion Watch:** `sencha app watch` (run in background only when verifying live UI; otherwise prefer `sencha app build development` to verify compilation).
- **Refresh Class Manifest (Required after adding/renaming any `.js` file):** `sencha app refresh`
- **Scaffold Views / Models / Controllers:**
  - `sencha generate view mypackage.MyView`
  - `sencha generate model MyModel id:int,name:string`
  - `sencha generate controller MyController`
- **Calling `sencha generate` (Sencha Generate rules):**
  - Run from the app root (where `app.json` lives). If `app.json` is missing, stop and ask for the app root; do not generate elsewhere.
  - Always pass the fully qualified class name, prefixed with the `name` from `app.json` (e.g., `sencha generate view MyApp.view.users.Grid`). Never pass a bare name, and never let the generated path disagree with the namespace rule in section 1.
  - Generate before hand-writing: create new views, models, stores, and controllers with `sencha generate` so the files, class names, and folder paths match what Sencha Cmd expects. Then edit the generated file; do not recreate it by hand.
  - Model fields use `name:type` pairs separated by commas, with types `int`, `string`, `boolean`, `date`, `float` (e.g., `sencha generate model MyApp.model.User id:int,name:string,active:boolean`).
  - Do not overwrite an existing class. If the target file already exists, pick a new name or ask before regenerating.
  - Immediately after any generate call, run `sencha app refresh`, then `sencha app build development` and check the `[ERR]` and `[WRN]` lines.
- **`sencha generate app` (new Ext JS application):**
  - Run from the parent folder that will contain the app, never from inside an existing app. Before running, confirm the target folder does not exist or is empty; never generate over an existing `app.json`.
  - The app name is a valid namespace: starts with a letter, letters and digits only, no spaces or hyphens (e.g., `MyApp`). Ask if the name is not given.
  - Choose the toolkit explicitly (`classic` or `modern`) and do not mix toolkits later (section 1). Pass the Ext JS SDK path explicitly with `-sdk` when it is not already set by the workspace.
  - Check the exact flags with `sencha help generate app` before running; do not guess flags.
  - After generation, `cd` into the app root, run `sencha app build development`, and check `[ERR]` and `[WRN]` lines before adding any views.
- **`sencha generate workspace` (multi-app workspace):**
  - Run from the folder that will become the workspace root. Do not run it inside an existing app or workspace.
  - Generate the workspace first, then generate apps inside it with `sencha generate app` run from the workspace root, so each app is registered in `workspace.json`.
  - Check the exact flags with `sencha help generate workspace` before running.
  - After generation, confirm `workspace.json` lists each app and that `sencha which` reports the expected Sencha Cmd and SDK.
  - Keep one shared SDK per workspace unless the user says otherwise.
- **Error Reading Rule:** When `sencha app build` fails, ignore `[INF]` lines; inspect ONLY `[ERR]` and `[WRN]` lines for missing class requires (`requires: [...]`), syntax errors, or Fashion variable/mixin mismatches.
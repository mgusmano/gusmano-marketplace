---
name: reext-quickstart
description: How to start a ReExt (React + Ext JS) app with the reext-tools MCP server, including creating the app and previewing a deployment with explicit approval.
---

# ReExt quickstart

Use this skill when the user wants to start or preview a ReExt (React + Ext JS) app.

## Create a new app

1. Call the `reext-create-app` tool with:
   - `cwd`: an existing folder the app folder is created in (for example `/Users/demo/test`).
   - `name`: a single folder name for the app (for example `webinarapp`).
2. The tool runs `npm create vite`, installs `@vitejs/plugin-react` and `@sencha/reext`, and copies the ReExt starter files.
3. Next steps for the user: `cd` into the new folder, run `npm install`, then `npm run dev`.

## Preview a deployment

1. Call the `deploy_preview` tool with `service` and, optionally, `environment` (defaults to `staging`).
2. The server asks the client for approval first. Do not assume approval; wait for the user's answer.
3. The tool reports whether the deployment was approved. It does not yet run a real deployment, so say so if the user expects one.

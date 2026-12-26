// The about dialog: a pane opened from the header's about button, showing this description.
export const ABOUT_PANE = 'sencha-about'

// short hover and tap text for the header and prompt-row controls
export const HELP_TEXT: Record<string, string> = {
  'about': 'About Sencha: what the Sencha Hub is and the tools it puts in the prompt row.',
  'run-skill': 'Runs the skill picked in the list. Pick a skill first.',
  'steps': "Opens the Steps pane: each turn's prompts, tool calls, subagents and timings.",
  'clear': 'Clears the current session',
  'tree': "Opens the project's file tree pane.",
  'delete-v8': 'Deletes the v8 folder in the project after you confirm.',
  'delete-everything': 'Asks whether to delete everything in the current folder, then deletes it if you answer Yes.',
  'reload-plugin':'Reloads the installed plugins, as the /reload-plugins command does.',
  'usage': 'Opens the Usage pane: reads the session usage and shows it as JSON or Markdown.',
  'test-it': 'Runs the same usage check as test: reads the session usage and opens the Usage pane.',
  'test-two': 'Opens the Feedback side pane, where you can write feedback and send it to the agent host.',
  'log': 'Opens the Log side pane. Press Get there to load the newest rows of the hub log.',
  'login': 'Opens the Login side pane, where you sign in to your Sencha account with your email and password.',
  'refresh-footer': 'Refreshes the footer numbers: tokens, context window, percent and cost.',
  'build': 'Runs the Build command: starts a Sencha app build in the current folder.',
  'permission-test': 'Runs the Permission test command: asks you to confirm a test setting, then runs the check.',
}

export const ABOUT_MARKDOWN = `# Sencha

Sencha is a Claude Code mod for Ext JS work. It adds a header above the prompt and a side pane that lists each step as it runs.

## Above the prompt
- **/extjs-upgrade**: runs the \`extjs-upgrade\` Skill. It finds the Ext JS project, checks the Sencha Cmd use and the Ext JS framework version, and then performs the upgrade. It opens the side pane.
- **/extjs-dependency-report**: runs the \`extjs-dependency-report\` Skill. It builds a dependency and AST report for the Ext JS application and writes a summary Markdown file. It opens the side pane.
- **/reext-migrate** (ReExt Migrate): runs the \`reext-migrate\` Skill. It finds an Ext JS 8 application and migrates it to a Sencha ReExt app.
- **show side pane** (Sencha in the terminal): opens the side pane and focuses it.
- **delete v8 folder**: asks you to confirm, then deletes the v8 folder in the current directory and shows the result as a toast.
- **about** (About in the terminal): opens this page.

## Side pane
- **go to bottom** and **go to top**: scroll to the newest or oldest step.
- **clear**: removes every step.
- **close**: closes the side pane.
- **Test**: adds 10 sections of random test items. It is for checking the pane.
- **Add Section** and **Add Item to Latest Section**: add a blank section or item by hand. They are for checking the pane.
- **Expand All** / **Collapse All**: opens or closes every section.

Each step is a section in the list. The list fills in as things happen:
- a session start, with the time, working folder and session ID;
- each prompt you send;
- each command you run;
- each tool call, with its inputs, and a status of running, done, or failed. A failed call shows its error;
- the time each turn took.

Click a section's header to open or close it.

## Skills
- \`extjs-upgrade\`: upgrades an Ext JS project.
- \`extjs-dependency-report\`: writes a dependency and AST report for an Ext JS project.
- \`reext-discover\`: discovers an Ext JS 8 application and migrates it to a Sencha ReExt app. No button runs it yet.

## Commands
- \`/sencha\`: opens the side pane.
- \`/sencha-build\`: runs a Sencha app build in the current folder.
- \`/sencha-permission-test\`: asks for permission to set a test value, then checks the result. It is for development.
`

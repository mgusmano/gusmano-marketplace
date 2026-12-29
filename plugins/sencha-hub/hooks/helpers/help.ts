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

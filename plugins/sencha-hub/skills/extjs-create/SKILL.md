---
name: extjs-create
description: Creates a ExtJS Application
---

# ExtJS Create Expert

Use this skill to create an ExtJS application

## Core Rules
* At the start of every task and tool call, output a mcp__ccd_turn__update_plan or structured status box or checklist using markdown code blocks so the progress is explicitly visible. If available, use ToDos or todowrite or todowrite or mcp__ccd_turn__update_plan Model Context Protocol tool to document progress.
* Always Update and show the progress block with updates after every step is completed. Include all steps and substeps in the progress. 
* For mcp__ccd_turn__update_plan you must always provide a scope parameter.
* **Constraint**: Leave unrelated code untouched
* **Thinking**: Be terse when creating and outputting thinking/thought tokens
* **Model Context Protocol Tools**: Always call Model Context Protocol Tools directly via Model Context Protocol, never via Bash or Terminal. 
* **Continue**: Continue through the entire skill without asking.
* **Path Definition**:
  * `<rootPath>` = the full root path of the project / the current working directory
  * `<assetsRoot>` = the shared assets folder (`~/.vscode-agent-assets`), given by the `$SENCHA_ASSETS_PATH` environment variable (run `echo $SENCHA_ASSETS_PATH` to read it)
* documentation for ExtJS is at https://www.npmjs.com/package/@sencha/extjs
* do not stop the skill until the entire skill is complete

# **Create a ExtJS Application

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask for the application name; use . as default recommended option; have one other option be `MyApp` - put answer in `<AppName>`
* if the application name is not `.` then create a new folder with the application name and set `<rootFolder>` to that folder, otherwise set `<rootFolder>` to the current working directory

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if dark mode should be enabled (yes or no)
    * if yes, do the following: 
        * provide for a lignt and dark mode for the page  
    * if no, continue to the next step

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if modern or classic toolkit should be used (modern or classic)  
* put answer in `<toolkit>`

* set `<theme>` to `material`

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask which approach to create the application with (tool or skill)
    * if tool, do the following: 
        * Run Model Context Protocol tool `sencha-generate-app`
            - progress=true
            - cwd=`<rootFolder>`
            - toolkit=`<toolkit>`
            - theme=`<theme>`  
            - name=`<appName>`
            - target=`<targetName>`
        * continue to the next step
    * if skill, refer to the extjs-rules skill for the rules to create the application and continue to the next step

* wait to look for Claude Code artifacts until there is a yes answer to the next question
* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if an artifact should be selected for implementation (yes or no)
* if no, do the following: 
    * Run Model Context Protocol tool `extjs-tools_sencha-stop` and wait for it to fully complete.
    * Run Model Context Protocol tool `extjs-tools_sencha-app-watch`
        - progress=false
        - cwd=`<appFolder>`
    * open the app in the in-app browser or the vs code browser and verify that everything works and all data displays
    * verify with screen shots that everything works and all data displays
    * gh repo create --source=. --remote=origin --private --push
    * create a SUMMARY.md in the root folder of the application
    * complete the skill and exit; 

* if yes, and Claude Code design artifacts exist (in Claude Code Desktop, search for them with the Artifact tools via ToolSearch, e.g. query "Artifact", and list every design artifact the Artifact tools return; do not look for them on the file system), do the following:
    * Call the `AskUserQuestion` tool (not a plain-text prompt) with a list of claude code design artifacts as selectable options with each selectable option having a clickable hyperlink to the design artifact- set response file name to `<artifactName>` Show all available design artifacts as the list will be scrollable.
        - REQUIRED: every available Claude Code design artifact MUST be sent as a selectable option. Never send a subset, a sample, or an "other/more" placeholder.
        - The tool accepts at most 4 options per question and 4 questions per call. If there are more artifacts than fit in one question, split them across several questions (for example "Design artifacts (1 of 3)"), each option keeping its hyperlink. If there are more than 16, make successive `AskUserQuestion` calls until every artifact has been sent.
        - allow for only 1 artifact selection.
    * if no, do the following: 
        * Run Model Context Protocol tool `extjs-tools_sencha-stop` and wait for it to fully complete.
        * Run Model Context Protocol tool `extjs-tools_sencha-app-watch`
            - progress=false
            - cwd=`<appFolder>`
        * open the app in the in-app browser or the vs code browser and verify that everything works and all data displays
        * verify with screen shots that everything works and all data displays
        * gh repo create --source=. --remote=origin --private --push
        * create a SUMMARY.md in the root folder of the application
        * complete the skill and exit; 
    * if yes, Call the `AskUserQuestion` tool (not a plain-text prompt) to show list of design artifacts to select - REQUIRED: send every design artifact as a selectable option, split across multiple questions or calls as needed (the tool allows at most 4 options per question and 4 questions per call), never a subset
    * set selected artifact to `<artifact>`
    * continue to the next step

* if yes, and Claude Code artifacts do not exist, do the following:
    * Call the `AskUserQuestion` tool (not a plain-text prompt) with a list of artifact files from the `<assetsRoot>/artifacts` as selectable options with each selectable option having a clickable hyperlink to the artifact file - set response file name to `<artifactName>` 
        - REQUIRED: every artifact file in `<assetsRoot>/artifacts` MUST be sent as a selectable option. Never send a subset, a sample, or an "other/more" placeholder.
        - The tool accepts at most 4 options per question and 4 questions per call. Split the full list across several questions (for example "Artifacts (1 of 3)"), each option keeping its hyperlink. If there are more than 16, make successive `AskUserQuestion` calls until every artifact has been sent.
    * set `<artifact>` to `<assetsRoot>/artifacts/<artifactName>`
    * continue to the next step

* clear out all of the existing views in the application, do not clear out the public folder
* create an Ext JS view package for the application - call it `<appName>View`

* create a new data folder `<artifactFolder>` and create all mock json in that data folder - each source as a separate file 

* use store config prop for all components needing data
* point to mock data only if no connector data from the design artifact
* always use an existing ExtJS component for any UI elements - charts, grids, buttons, calendar, dataview, etc.
* always use dataview ExtJS component for any html-based UI elements - like KPI's
* all subsections of the page should not have scrollbars, only the main page content should be scrollable
* make sure by testing that the main page root element takes up the entire client area
* make sure by testing that the main page content is scrollable
* make the default background page for the html page white
* for the `<artifact>` completely implement its design
* completely implement the title / header
* use flexBox to make sure all components render
* make sure all grid row cells display actual data, not the tpl text - no span displayed, should be rendered - use encodeHtml: false
* make sure the dashboard is responsive and renders correctly on all screen sizes
* make sure all buttons render exactly as in `<artifact>`
* make sure all grid and chart headers render exactly as in `<artifact>`
* make sure all charts render exactly as in `<artifact>`
* make sure all kpi's render exactly as in `<artifact>` - each kpi's border needs to be correct width
* spread out the kpi's to render completely across the page width, not bunched up in the center
* add a toggable set of icon buttons in the upper right corner to toggle between light and dark mode - the default mode is dark mode
* include a small banner at the bottom of the page with the Ext JS version, toolkit and theme used in the application - use a small font size and light gray color for the text

* Dev Server
    * Run Model Context Protocol tool `extjs-tools_sencha-stop` and wait for it to fully complete.
    * Run Model Context Protocol tool `extjs-tools_sencha-app-watch`
        - progress=false
        - cwd=`<appFolder>`

* Smoke Test Validation
    * Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if a smoke test should be run (yes or no)
        * if yes, do the following: 
            * use Playwright to produce basic smoke test to find runtime errors. 
            * Resolve any errors from Playwright and view the new output of `extjs-tools_sencha-app-watch` until no more errors

* open the app in the in-app browser or the vs code browser and verify that everything works and all data displays
* verify with screen shots that everything works and all data displays

* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if a git repository should be created (yes or no)
    * if yes, do the following: 
        * add ext folder to .gitignore
        * add .claude folder to .gitignore
        * add .opencode folder to .gitignore
        * gh repo create --source=. --remote=origin --private --push   
    * if no, do not create git repository and continue to the next step

* Finalize
    * delete the .playwright-mcp folder from the root folder of the session and of the project
    * delete any running playwright mcp instances from this turn
    * delete any screen shot image files created during this turn
    * Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if the dev server should be stopped (yes or no)
        * if yes, do the following: 
            * Run Model Context Protocol tool `extjs-tools_sencha-stop` and wait for it to fully complete.
    * create a SUMMARY.md in the root folder of the application

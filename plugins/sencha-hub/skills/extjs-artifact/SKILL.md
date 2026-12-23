---
name: extjs-artifact
description: Selects an Artifact
---

# ExtJS Artifact Expert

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

# **Select an Artifact


* Call the `AskUserQuestion` tool (not a plain-text prompt) to ask if an artifact should be selected for implementation (yes or no)
* if no, do the following: 
    * complete the skill and exit; 

* if yes, and Claude Code design artifacts exist (in Claude Code Desktop, search for them with the Artifact tools via ToolSearch, e.g. query "Artifact", and list every design artifact the Artifact tools return; do not look for them on the file system), do the following:
    * Call the `AskUserQuestion` tool (not a plain-text prompt) with a list of claude code design artifacts as selectable options with each selectable option having a clickable hyperlink to the design artifact- set response file name to `<artifactName>` Show all available design artifacts as the list will be scrollable.
        - REQUIRED: every available Claude Code design artifact MUST be sent as a selectable option. Never send a subset, a sample, or an "other/more" placeholder.
        - The tool accepts at most 4 options per question and 4 questions per call. If there are more artifacts than fit in one question, split them across several questions (for example "Design artifacts (1 of 3)"), each option keeping its hyperlink. If there are more than 16, make successive `AskUserQuestion` calls until every artifact has been sent.
        - allow for only 1 artifact selection.

* report the artifact selection
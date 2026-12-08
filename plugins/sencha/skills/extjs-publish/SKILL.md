---
name: extjs-publish
description: Publishes an ExtJS application to a web server (Vercel) and Database server (Neon)
---

# ExtJS Publish Expert

Use this skill to publish an ExtJS application to a web server (Vercel) and Database server (Neon)

# **Publish an ExtJS Application

* Call the `AskUserQuestion` tool (not a plain-text prompt) list the current projects in the current folder and ask the user to select one, storing the selection in `<project>` 

* Call the `AskUserQuestion` tool (not a plain-text prompt) and ask the user to select which cloud server to use (Vercel, Cloudflare Worker), storing the selection in `<cloud>` 


* Call the `AskUserQuestion` tool (not a plain-text prompt) and ask the user to select which database server to use (Neon, Cloudflare D1), storing the selection in `<database>` 



* For `<project>` replace the data that is currently in JSON files with a call to a server and an endpoint. 
* The server will be a Node application running a backend server web framework and have several endpoints
* The endpoints will connect to database tables. 
* The server is served out of the same port as `<project>`.
* Bundle `<project>` and server to push it to `<cloud>`. 
* The database is going to be hosted on a `<database>` server.
* Create the `<database>` database with the name `<project>`. 
* Create all needed tables. 
* Populate those tables with the data that are currently in the JSON files of `<project>`
* The Node Express application needs to be able to connect to that `<database>` server. It will need the correct connection string.
* Create all and deploy to `<cloud>`. 

# Security

## Report a problem

Use **Security > Report a vulnerability** on the [GitHub repository](https://github.com/medevilunknown/revim). If that option is not available, open an issue that asks for a private contact and leave out the details.

## What Revim treats as untrusted

Source files, `.revim` documents, AI answers and edits from coding agents.

| Risk | Protection |
|---|---|
| Script in a document or explanation | Text reaches the page only through text nodes and attributes. The content security policy allows only the bundled script. A test exports hostile text. |
| Reading files outside the project | Source paths are normalised and must stay inside the workspace. Analysis needs workspace trust. |
| An explanation that runs something | The protocol has no commands, links or code. Unknown fields, actions and identities are rejected. |
| Loss of work | Live updates never write source code. A file that cannot be parsed keeps its last complete version on the map. Unsaved typing is never overwritten. |
| Data leaving the computer | Revim sends nothing about you or your project until you choose an AI. Before that, its only request asks GitHub for the latest version, which you can turn off. With an AI, it asks once per project and destination, and can show the full text first. Source is included only if you agree to that separately, and only analysed source files, never `.env` or other data. |
| A project that redirects requests or keys | AI settings are read from your own settings, never from the project's. Addresses must use https unless they are on your computer. Redirects are refused. Keys are in the system's secret storage, one per address. |
| Instructions hidden in code or a map (prompt injection) | The model gets project text marked as data and has no tools. All it can return is an explanation and map edits. Edits wait for your approval. |
| A coding agent that goes too far | The MCP server talks only over standard input and output; it opens no port. It reads source and writes `.revim` files inside one folder, and links that lead out are refused. It cannot run commands or change source. |
| An agent that overclaims | Its changes carry its name. It cannot approve a requirement or confirm a result, and cannot mark a claim confirmed without evidence from source, a test or a run. An agent that edits the `.revim` file directly can get around this, so review changes to that file. |
| A false update | Updates come only from this repository's releases over https, must be newer and must match the checksum GitHub gives for the file. Only the release job can publish, and only from `main`. Someone who controls the repository could still publish a harmful version. |
| Your computer's details | The list of hardware and tools is made only when you or your agent asks. It holds names, starts no program and is not stored. |

What an agent reads through Revim goes to that agent's own provider, under your agreement with them. Text in the project could still try to mislead your agent, so keep its own permission prompts on.

## Know before you share

A `.revim` file, its visual history and an HTML export contain file paths, symbol names and descriptions. Text that looks like a key or password is removed from what is sent to an AI, by pattern, so it can miss some. Files you share are not redacted. A `.revim` file also contains the goal, budget and requirements you wrote. History is kept in VS Code workspace storage, not in the document.

The [threat model](docs/THREAT-MODEL.md) has the details.

# Changelog

## 0.1.20

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.20, with docs re-read from the developer site on December 8, 2026. The security page says each workspace stores its content at rest in one region, the United States or Canada, chosen when you create the workspace, and the shared runtime contract files are the current ones.

## 0.1.19

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.19, with docs re-read from the developer site on December 7, 2026, after the Safety API and Memory API release. The guide gains "The workspace profile", and "Safety and a path to a person" now says your product owns the human handoff and any human review, so `conversations_search` answers "human review" with that section first. The contract files are the current ones.

## 0.1.18

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.18, released alongside the Learn server. Its docs, re-read from the developer site on December 5, 2026, are unchanged since 0.1.17.

## 0.1.17

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.17, with docs re-read from the developer site on December 1, 2026. The guide gains "Safety and a path to a person": a "Flag this reply" or "Talk to a person" control beside every reply, what to do at each safety level, what to give the person who reviews, and the optional safety webhook for Conversations turns. `conversations_search` now ranks the newest changelog entry on a subject above the older ones it updates, so "free text attempts" answers the 100 free attempts entry first.

## 0.1.13

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.13, with docs re-read from the developer site on November 30, 2026: 100 free text attempts in every workspace, in the guide, the examples, the pricing page and the changelog, and in the test turn's cost lines. `conversations_search`, `conversations_guide` and `conversations_starter_file` say when to use each: search when you don't know where something lives, the guide for the runnable examples, the starter file tool for a kit's finished checkpoint files. The README says 100 free text attempts.

## 0.1.10

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.10. `conversations_kit` now lists every kit when called with no kit and reads one with a kit id (`conversations_kits` is gone). New `conversations_search` finds guide sections, pages, contract operations and schemas, examples, kits and checkpoint files by plain words, each with the call that reads it. `conversations_starter_file` lists a kit's checkpoint folder when given only the kit. The docs, re-read from the developer site on November 29, 2026, now carry the changelog.

## 0.1.9

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.9, with docs re-read from the developer site on November 29, 2026 (unchanged in content).

## 0.1.8

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.8, with docs re-read from the developer site on November 29, 2026: the setup section now carries how Conversations uses your content.

## 0.1.7

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.7, with docs re-read from the developer site on November 29, 2026 (unchanged in content).

## 0.1.6

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.6, with docs of November 29, 2026: the shared lifecycle contract as the developer site now publishes it.

## 0.1.5

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.5: your assistant can now read the developer site's pricing page (both APIs) and integration security page, with `conversations_guide` and `page: "pricing"` or `page: "security"`.

## 0.1.4

- A new description. The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.4, the same docs (November 29, 2026) and code as 0.1.3 with its new package description.

## 0.1.3

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.3, with docs re-read from the developer site on November 29, 2026 (unchanged in content).

## 0.1.1

- The bundled Conversations MCP server is `@foreverlearning/conversations-mcp` 0.1.1, with docs of November 28, 2026: the guide adds how long practice sessions work.

## 0.1.0

The first release.

- Registers the Conversations MCP server (`@foreverlearning/conversations-mcp` 0.1.0, docs of November 26, 2026) with VS Code, bundled in the extension and run with VS Code's own runtime.
- **Conversations: Set API key** and **Conversations: Remove API key** keep your server key in VS Code's secret storage and hand it to the running server, with no restart. **Conversations: Set assignment id** keeps your assignment id in your user settings.
- **Conversations: Open Build with Conversations** and **Conversations: Copy the first-room prompt**.
- Settings for the API host and your Conversations assignment.

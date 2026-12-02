// Notion's own MCP tools that Athena writes with, and nothing else (notionWriteProblem, lib/documents-rules.ts).
// The manifest declares them as its documents writeTools, so callTool refuses them on every route but the documents port.
export const NOTION_CREATE_TOOL = "notion-create-pages";
export const NOTION_UPDATE_TOOL = "notion-update-page";
/** Undo only: move a page Athena made under its own "Removed by Athena" page. */
export const NOTION_MOVE_TOOL = "notion-move-pages";
export const NOTION_WRITE_TOOLS: readonly string[] = [NOTION_CREATE_TOOL, NOTION_UPDATE_TOOL, NOTION_MOVE_TOOL];

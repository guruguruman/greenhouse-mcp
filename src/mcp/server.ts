import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import { configTool } from "../tools/config.js";
import { getTool } from "../tools/get.js";
import { healthTool } from "../tools/health.js";
import { listTool } from "../tools/list.js";
import { searchTool } from "../tools/search.js";
import {
  GetInputSchema,
  GetResultSchema,
  ConfigResultSchema,
  HealthResultSchema,
  ListInputSchema,
  ListResultSchema,
  SearchInputSchema,
  SearchResultSchema,
} from "../schemas.js";

export function createServer(): McpServer {
  const server = new McpServer(
    {
      name: "greenhouse-mcp",
      version: "0.1.0",
    },
    {
      instructions:
        "Use these tools for read-only access to Greenhouse Job Board public job posts. Pass a boardToken such as 'stripe' unless GREENHOUSE_BOARD_TOKEN is configured. Do not use for applications, writes, or bulk scraping.",
    },
  );

  server.registerTool(
    "config",
    {
      title: "greenhouse Config",
      description: "Inspect local Greenhouse wrapper configuration without calling the upstream source.",
      inputSchema: {},
      outputSchema: ConfigResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => toToolResult(ConfigResultSchema, await configTool({})),
  );

  server.registerTool(
    "health",
    {
      title: "greenhouse Health",
      description: "Check whether the configured default Greenhouse board is reachable.",
      inputSchema: {},
      outputSchema: HealthResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => toToolResult(HealthResultSchema, await healthTool({})),
  );

  server.registerTool(
    "search",
    {
      title: "Search greenhouse",
      description: "Search public jobs on one Greenhouse board by title, location, team, metadata, and post content.",
      inputSchema: SearchInputSchema.shape,
      outputSchema: SearchResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof SearchInputSchema>) =>
      toToolResult(SearchResultSchema, await searchTool(input)),
  );

  server.registerTool(
    "list",
    {
      title: "List greenhouse Items",
      description: "List public jobs on one Greenhouse board with local cursor pagination.",
      inputSchema: ListInputSchema.shape,
      outputSchema: ListResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof ListInputSchema>) =>
      toToolResult(ListResultSchema, await listTool(input)),
  );

  server.registerTool(
    "get",
    {
      title: "Get greenhouse Item",
      description: "Fetch one Greenhouse job post by numeric job id or composite boardToken:jobId.",
      inputSchema: GetInputSchema.shape,
      outputSchema: GetResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof GetInputSchema>) =>
      toToolResult(GetResultSchema, await getTool(input)),
  );

  return server;
}

interface OutputSchema {
  parse(output: unknown): Record<string, unknown>;
}

function toToolResult(schema: OutputSchema, output: unknown) {
  const parsed = schema.parse(output);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(parsed, null, 2) }],
    structuredContent: parsed,
  };
}

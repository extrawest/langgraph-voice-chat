import { isIP } from "node:net";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const TIMEOUT_MS = 20_000;
const MAX_RESULT_LENGTH = 12_000;

async function callMcpTool(
  endpoint: string,
  apiKey: string,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<string> {
  const client = new Client({ name: "chat-backend", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });
  try {
    const options = { signal, timeout: TIMEOUT_MS };
    await client.connect(transport, options);
    const reply = await client.callTool({ name, arguments: args }, CallToolResultSchema, options);
    const result = CallToolResultSchema.parse(reply);
    if (result.isError) return `${name} could not complete the request.`;
    const content = result.content
      .flatMap((item) => (item.type === "text" ? [item.text] : []))
      .join("\n");
    return content.slice(0, MAX_RESULT_LENGTH) || "The tool returned no text.";
  } catch {
    signal?.throwIfAborted();
    return `${name} is temporarily unavailable.`;
  } finally {
    await client.close().catch(() => undefined);
  }
}

function isPublicWebsite(value: string): boolean {
  const url = URL.parse(value);
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    return false;
  }
  const host = url.hostname.replace(/\.$/, "");
  return host.includes(".") && !isIP(host) && !/\.(localhost|local|internal|test|invalid)$/.test(host);
}

// Tell the model about two explicit read tools rather than loading all remote tools.
export function createTools(): StructuredToolInterface[] {
  const tools: StructuredToolInterface[] = [];
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    tools.push(tool(
      ({ query }, config) => callMcpTool(
        "https://mcp.tavily.com/mcp/",
        tavilyKey,
        "tavily_search",
        { query, max_results: 5 },
        config?.signal,
      ),
      {
        name: "tavily_search",
        description: "Search public websites for current information and source URLs.",
        schema: z.object({ query: z.string().trim().min(1).max(400) }),
      },
    ));
  }
  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (firecrawlKey) {
    tools.push(tool(
      ({ url }, config) => {
        if (!isPublicWebsite(url)) return "A public website URL is required.";
        return callMcpTool(
          "https://mcp.firecrawl.dev/v2/mcp",
          firecrawlKey,
          "firecrawl_scrape",
          { url, formats: ["markdown"], onlyMainContent: true },
          config?.signal,
        );
      },
      {
        name: "firecrawl_scrape",
        description: "Read the main content of a public web page at a given URL.",
        schema: z.object({ url: z.string().trim().url().max(2048) }),
      },
    ));
  }
  return tools;
}

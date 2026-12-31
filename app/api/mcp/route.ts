import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { fail } from "@/lib/api";
import { badAiKey, clientForKey, readAiKey } from "@/lib/ai-key";
import { createMcpServer } from "@/lib/mcp/server";

// Where AI assistants connect: an MCP server over streamable HTTP. Each request
// stands alone, so there is no session to keep.

// Adding a big file makes it smaller first, which takes a while.
export const maxDuration = 60;

export async function POST(request: Request) {
  const key = readAiKey(request);
  if (!key) return badAiKey();

  const { data, error } = await clientForKey(key).rpc("use_ai_key");
  if (error) {
    console.error("Could not check the AI key", error);
    return fail(503, "Pulsar's database is not available");
  }
  const owner = (data as { user_id: string; timezone: string }[])[0];
  if (!owner) return badAiKey();

  const server = createMcpServer({
    supabase: clientForKey(key, owner.timezone), userId: owner.user_id, timezone: owner.timezone,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

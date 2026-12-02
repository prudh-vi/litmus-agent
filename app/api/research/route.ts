import { runLitmusAgent } from "@/lib/agent/graph";
import type { AgentProgress } from "@/lib/agent/types";
import { persistResearchRun } from "@/lib/supabase/server";
import { allowsCodexRequest, checkCodexLogin, usesCodex } from "@/lib/agent/codex";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const encoder = new TextEncoder();
const send = (controller: ReadableStreamDefaultController, event: string, data: unknown) => {
  controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
};

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const companyName = body && typeof body === "object" && "companyName" in body && typeof body.companyName === "string" ? body.companyName.trim() : "";
  if (companyName.length < 2 || companyName.length > 120) return Response.json({ error: "companyName must be between 2 and 120 characters." }, { status: 400 });
  if (!process.env.TAVILY_API_KEY?.trim()) {
    return Response.json({ error: "TAVILY_API_KEY is not configured." }, { status: 503 });
  }
  if (usesCodex()) {
    if (!allowsCodexRequest(request)) return Response.json({ error: "Open this app at localhost to use your Codex subscription." }, { status: 403 });
    try { await checkCodexLogin(); }
    catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Codex login is required." }, { status: 503 }); }
  } else if (!process.env.KIMI_API_KEY?.trim()) {
    return Response.json({ error: "KIMI_API_KEY is not configured." }, { status: 503 });
  }

  // POST + fetch is used instead of EventSource because EventSource is GET-only.
  // Once a stream has started HTTP status cannot change; runtime errors are emitted
  // as an `error` SSE event, while input/configuration failures retain normal 4xx/5xx.
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const progress = (event: AgentProgress) => send(controller, "progress", event);
        const result = await runLitmusAgent(companyName, progress);
        // Persist using the canonical resolved name so the history table shows clean names.
        const persistName = result.resolvedName || companyName;
        let run = null;
        let persistError = null;
        try {
          run = await persistResearchRun(persistName, result.decision);
        } catch (err) {
          persistError = err instanceof Error ? err.message : "Failed to save run to database.";
          console.error("[persist]", persistError);
        }
        send(controller, "complete", { ...result, run, persistError });
      } catch (error) {
        const message = error instanceof Error ? error.message : "The research run failed unexpectedly.";
        send(controller, "error", { error: message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}

import assert from "node:assert/strict";
import { mock } from "bun:test";

const source = "https://news.example/acme";
const external = "https://other.example/unretrieved";
const nominalDecision = {
  decision: "pass",
  confidence: 50,
  reasoning: ["Fixture rationale A", "Fixture rationale B", "Fixture rationale C"],
  sources: [source],
};
const nominalResults = [
  { title: "Fixture A", url: source, content: "Synthetic evidence." },
  { title: "Fixture B", url: source, content: "Another item at the same URL." },
];

type Scenario = {
  id: string;
  input?: string;
  rawBody?: string;
  searchResults?: unknown[];
  searchStatus?: number;
  decision?: Record<string, unknown>;
  ticker?: string;
  storageFails?: boolean;
  stop?: number;
  status?: number;
};

const scenarios: Scenario[] = [
  { id: "R01" },
  { id: "R02", searchResults: [], stop: 3 },
  { id: "R03", decision: { reasoning: ["A", "B"] }, stop: 7 },
  { id: "R04", decision: { sources: [external] } },
  { id: "R05", storageFails: true },
  { id: "R06", input: "A", status: 400 },
  { id: "R07", rawBody: "{", status: 400 },
  { id: "R08", input: "x".repeat(121), status: 400 },
  { id: "R09", input: " Ac ", ticker: "" },
  { id: "R10", searchStatus: 429, stop: 3 },
  { id: "R11", searchResults: [{ url: source, content: "Missing title" }], stop: 3 },
  { id: "R12", searchResults: [{ title: "Malformed URL", url: "not-a-url" }], stop: 3 },
  { id: "R13", decision: { sources: [] } },
  { id: "R14", decision: { confidence: 50.5 } },
  { id: "R15", decision: { confidence: 101 }, stop: 7 },
  { id: "R16", decision: { sources: Array.from({ length: 13 }, (_, i) => source + "/" + i) }, stop: 7 },
  { id: "R17", decision: { sources: [source, source] } },
  { id: "R18", searchResults: [{ title: "Undated and without snippet", url: source }] },
];

const stageOrder = ["resolve", "research", "analyze", "decide"];
const sequence = stageOrder.flatMap((step) => ["started", "done"].map((phase) => step + "/" + phase));
const modelSequence = ["resolve_company", "investment_analysis", "investment_verdict"];
let scenario: Scenario;
let modelCalls: string[];
let searchRequests: Record<string, unknown>[];
let writes: { name: string; decision: unknown }[];

mock.module("@langchain/openai", () => ({
  ChatOpenAI: class {
    withStructuredOutput(_schema: unknown, { name }: { name: string }) {
      return {
        async invoke(messages: [string, string][]) {
          modelCalls.push(name);
          if (name === "resolve_company") {
            assert.equal(messages.at(-1)?.[1], "Resolve this company: " + (scenario.input ?? "Acme").trim());
            return { canonicalName: "Acme Robotics", ticker: scenario.ticker ?? "NASDAQ:ACME" };
          }
          if (name === "investment_analysis") {
            return { strengths: ["Fixture strength"], risks: ["Fixture risk"], sentiment: "neutral" };
          }
          return { ...nominalDecision, ...scenario.decision };
        },
      };
    }
  },
}));

mock.module("@/lib/supabase/server", () => ({
  async persistResearchRun(name: string, decision: unknown) {
    writes.push({ name, decision });
    if (scenario.storageFails) throw new Error("fixture write failure");
    return { id: "fixture-run" };
  },
}));

for (const key of ["KIMI_API_KEY", "TAVILY_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"]) {
  process.env[key] = "fixture";
}
globalThis.fetch = (async (url: string, init: RequestInit) => {
  assert.equal(url, "https://api.tavily.com/search");
  assert.equal(init.method, "POST");
  assert.equal(init.cache, "no-store");
  searchRequests.push(JSON.parse(String(init.body)));
  return Response.json({ results: scenario.searchResults ?? nominalResults }, { status: scenario.searchStatus ?? 200 });
}) as typeof fetch;

const { POST } = await import("../app/api/research/route");

for (scenario of scenarios) {
  modelCalls = [];
  searchRequests = [];
  writes = [];
  const response = await POST(new Request("http://local.test/api/research", {
    method: "POST",
    body: scenario.rawBody ?? JSON.stringify({ companyName: scenario.input ?? "Acme" }),
  }));
  assert.equal(response.status, scenario.status ?? 200);
  if (scenario.status === 400) {
    assert.equal(modelCalls.length + searchRequests.length + writes.length, 0);
    assert.match((await response.json()).error, /valid JSON|between 2 and 120/);
    console.log(scenario.id, "400", "no stream", "writes=0");
    continue;
  }

  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  const events = (await response.text()).trim().split("\n\n").map((frame) => {
    const [event, data] = frame.split("\n");
    return { event: event.slice(7), data: JSON.parse(data.slice(6)) };
  });
  const observed = events.map(({ event, data }) => event === "progress" ? data.step + "/" + data.phase : event);
  const terminal = events.at(-1)!.data;
  const expectedEvent = scenario.stop === undefined ? "complete" : "error";
  assert.deepEqual(observed, [...sequence.slice(0, scenario.stop ?? sequence.length), expectedEvent]);
  assert.deepEqual(modelCalls, modelSequence.slice(0, scenario.stop === 3 ? 1 : 3));
  assert.deepEqual(searchRequests, [{
    api_key: "fixture",
    query: "Acme Robotics latest news financial results revenue earnings business overview",
    search_depth: "advanced",
    topic: "news",
    days: 90,
    max_results: 8,
    include_answer: true,
  }]);

  if (scenario.stop !== undefined) {
    assert.equal(writes.length, 0);
    const errors: Record<string, RegExp> = {
      R02: /no usable sources/, R03: /at least 3 element/, R10: /429/,
      R11: /no usable sources/, R12: /Invalid url/i,
      R15: /less than or equal to 100/, R16: /at most 12 element/,
    };
    assert.match(terminal.error, errors[scenario.id]);
  } else {
    const expectedDecision = { ...nominalDecision, ...scenario.decision };
    assert.deepEqual(writes, [{ name: "Acme Robotics", decision: expectedDecision }]);
    assert.deepEqual(terminal.decision, expectedDecision);
    assert.deepEqual(terminal.research.sources, [source]);
    assert.equal(terminal.research.newsItems.length, scenario.searchResults?.length ?? 2);
    assert.equal(terminal.ticker, scenario.ticker ?? "NASDAQ:ACME");
    if (scenario.id === "R18") {
      assert.equal(terminal.research.newsItems[0].publishedAt, undefined);
      assert.equal(terminal.research.newsItems[0].summary, "No summary returned.");
    }
    if (scenario.storageFails) {
      assert.equal(terminal.run, null);
      assert.equal(terminal.persistError, "fixture write failure");
    } else {
      assert.equal(terminal.run.id, "fixture-run");
      assert.equal(terminal.persistError, null);
    }
  }

  console.log(scenario.id, "200", observed.at(-1), "progress=" + (events.length - 1), "writes=" + writes.length);
}
console.log("All 18 scenario assertions passed.");

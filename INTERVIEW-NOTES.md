# Litmus — Interview Notes
**InsideIIM × Altuni AI Labs · AI Product Intern · Final Round**

---

## 60-Second Pitch (MEMORIZE)

> I built **Litmus** — a 4-step LangGraph investment research agent on Next.js. User types a company name, the agent resolves it to a ticker, searches 90 days of news via Tavily, analyzes strengths/risks with structured LLM output, and returns INVEST or PASS with cited reasoning. Progress streams live via SSE. Results persist to Supabase. Same pattern Altuni uses in Ayana and PotentialAI — multi-step agent, grounded retrieval, structured output, transparent UX.

---

## The Whole App in One Flow

```
USER types "L&T" → clicks Run
        ↓
Frontend: POST /api/research  { companyName: "L&T" }
        ↓
route.ts: SSE stream → runLitmusAgent()
        ↓
graph.ts — 4 nodes in order:
  [1 resolve]     → LLM → "Larsen & Toubro", NSE:LT
  [2 research]  → Tavily → 8 news articles + URLs
  [3 analyze]   → LLM → strengths, risks, sentiment
  [4 decide]    → LLM → INVEST/PASS + reasoning + confidence
        ↓
route.ts: save to Supabase → send "complete" event
        ↓
UI: verdict card + thinking log + history sidebar
```

---

## LangGraph — 3 Words to Know

| Term | Meaning | In Litmus |
|------|---------|-----------|
| **State** | Shared backpack every step reads/writes | companyName, research, decision... |
| **Node** | One function = one step | resolve, research, analyze, decide |
| **Edge** | Execution order | START → resolve → research → analyze → decide → END |

```
START → [resolve] → [conduct_research] → [analyze] → [decide] → END
         LLM          Tavily (web)         LLM          LLM
```

---

## State (The Backpack) — Fills Up Over Time

```
START:        companyName = "L&T"

After resolve: + resolvedName = "Larsen & Toubro"
               + ticker = "NSE:LT"

After research: + research = { newsItems[], sources[], fundamentals }

After analyze:  + analysis = { strengths[], risks[], sentiment }

After decide:   + decision = { invest/pass, confidence, reasoning[], sources[] }
```

---

## The 4 Nodes (graph.ts)

### Node 1: resolve
- **Job:** Messy input → clean company name + ticker
- **Uses:** LLM (Kimi)
- **Input:** `companyName` ("L&T")
- **Output:** `resolvedName`, `ticker` ("NSE:LT")
- **Why:** User might type "LT", "L&T", "Larsen" — need one clean name

### Node 2: conduct_research
- **Job:** Fetch real news from the internet
- **Uses:** Tavily API (NOT the LLM)
- **Input:** `resolvedName`
- **Output:** `research` bundle (8 articles, 90 days, URLs)
- **Why:** Facts must come from the web, not LLM imagination

### Node 3: analyze
- **Job:** Read news → extract insights
- **Uses:** LLM
- **Input:** `research`
- **Output:** `analysis` { strengths[], risks[], sentiment }
- **Prompt:** "Only use supplied evidence. Do not invent facts."

### Node 4: decide
- **Job:** Final INVEST or PASS verdict
- **Uses:** LLM
- **Input:** `research` + `analysis`
- **Output:** `decision` { invest/pass, confidence 0-100, reasoning[], sources[] }
- **Prompt:** "Conservative verdict. Only use provided data."

---

## Key Concepts

### getModel() — The LLM Client
- `ChatOpenAI` from LangChain — talks to Kimi via Azure
- `temperature: 0` → reproducible, less random (good for finance)
- Used in nodes 1, 3, 4 — NOT node 2

### withStructuredOutput + Zod
- Forces LLM to return JSON matching exact schema
- If LLM returns garbage → Zod throws → run fails safely
- **Interview line:** "Structured output with Zod so malformed LLM responses never reach the DB or UI."

### onProgress
- Fires after each step starts/done
- Powers the live Thinking Log in the UI
- Optional callback passed from route.ts

### invoke({ companyName: "L&T" })
- One line that runs the entire 4-node pipeline

---

## File Map

| File | Role |
|------|------|
| `lib/agent/graph.ts` | **THE BRAIN** — 4 nodes, state, LangGraph |
| `lib/agent/search.ts` | Tavily API call — fetches news |
| `lib/agent/types.ts` | Zod schemas — data shapes |
| `app/api/research/route.ts` | HTTP endpoint + SSE streaming + DB save |
| `app/api/quote/route.ts` | Stock metrics via Tavily + LLM (separate) |
| `lib/supabase/server.ts` | Saves verdict to Postgres |
| `components/LitmusDashboard.tsx` | UI — search, thinking log, verdict |

**Know graph.ts cold. Everything else is support.**

---

## Zod Schemas (types.ts)

```
ResolvedCompany → { canonicalName: string, ticker: string }
ResearchBundle  → { newsItems[], fundamentals, sources[] }
Analysis        → { strengths[], risks[], sentiment: positive|neutral|negative }
Decision        → { decision: invest|pass, confidence: 0-100, reasoning[], sources[] }
```

---

## SSE (route.ts)

**Server-Sent Events** = server pushes live updates to browser.

```
event: progress
data: {"step":"resolve","phase":"done","message":"Mapped to: Nvidia [NASDAQ:NVDA]"}

event: complete
data: { ...full result + run id... }
```

**Why POST not GET?** EventSource (browser SSE API) is GET-only. Need POST to send companyName in body. So: fetch + manual stream reader.

**Error handling:**
- Bad input / missing env vars → normal 400/503 HTTP response
- Runtime failure mid-stream → `event: error` over SSE

---

## Supabase

**Table:** `research_runs`
```
id, company_name, decision, confidence, reasoning (jsonb), sources (jsonb), created_at
```

**Service role key** — server only (`lib/supabase/server.ts`), never in browser. Bypasses RLS for inserts.

---

## Quote Endpoint (separate from agent)

`/api/quote?ticker=NSE:LT`
1. Tavily search for stock data
2. LLM extracts price, P/E, mcap etc. with Zod schema
3. Returns JSON to dashboard

**Why not Yahoo Finance API?** Rate limits + server blocks. Trade-off: not tick-by-tick real-time, works globally.

---

## Key Decisions & Trade-offs (README)

| Choice | Why |
|--------|-----|
| LangGraph over 1 big prompt | Debuggable, streamable, explicit state per step |
| Tavily plain fetch | Fixed path, auditable, no LangChain wrapper needed |
| temperature: 0 | Reproducible decisions from same evidence |
| 4 separate LLM calls | Separate facts (research) from opinion (analyze/decide) |
| POST + SSE | Send body + stream progress (EventSource can't POST) |
| Zod everywhere | LLM output validated before DB/UI |

---

## What I'd Improve

1. **Checkpointing** — resume from last node if Tavily fails (don't restart whole run)
2. **Source ranking** — weight by recency, domain authority
3. **Per-user auth** — Supabase Auth + RLS
4. **Eval benchmarks** — golden company set, measure verdict consistency

**Best one to go deep on:** Checkpointing — LangGraph supports it natively.

---

## Value for Altuni AI Labs

| Litmus | Their Products |
|--------|----------------|
| User input (company) | Student query / resume / interview answer |
| 4-node LangGraph | Ayana counseling, PotentialAI shortlisting |
| Tavily + sources | Grounding on brochures, FAQs, interview data |
| Structured output | Scores, rankings, feedback bullets |
| SSE thinking log | "Ayana is analyzing your answer..." live UX |
| Indian + global | NSE + NASDAQ — their audience |

**Products:** Ayana (AI MBA counselor + mock PI), PotentialAI (resume shortlisting), KonverseAI (interview scoring)

**Value line:** "Same architecture I'd use for Ayana — multi-step agent, grounded retrieval, structured evaluation, streamed UX."

---

## 20 Interview Q&A

**1. Walk me through your project.**
→ 60-second pitch above.

**2. Why LangGraph?**
→ Multi-step task needs explicit nodes, typed state, per-step streaming, easy to extend.

**3. Why 4 LLM calls not 1?**
→ Separate facts from opinion. Research = facts. Analyze/decide = interpretation. Less hallucination.

**4. How prevent hallucination?**
→ Tavily grounds with URLs + prompts say "only use evidence" + Zod rejects bad output.

**5. What is Tavily?**
→ Search API for AI agents. Returns news with URLs. LLM only synthesizes in later nodes.

**6. What is Zod?**
→ Validates JSON shape. LLM returns garbage → fails before DB/UI.

**7. What is SSE?**
→ Server pushes progress to browser in real time as each step completes.

**8. Why POST not EventSource?**
→ EventSource is GET-only. Need POST for companyName in body.

**9. Why temperature 0?**
→ Reproducible decisions. Same evidence → similar output.

**10. Why Kimi/Azure?**
→ OpenAI-compatible API. Swap to GPT-4 = change env vars only.

**11. What's in Supabase?**
→ research_runs table. History sidebar reads it.

**12. Why service role key?**
→ Server inserts bypass RLS. Never exposed to browser.

**13. What if Tavily fails?**
→ Run fails, error SSE event. Fix: retry + checkpointing.

**14. What would you improve?**
→ Checkpointing, source ranking, auth, eval benchmarks.

**15. Why separate research from analyze?**
→ Raw evidence stays in state. Analyze only interprets — can't invent facts.

**16. How does quote endpoint work?**
→ Tavily search + LLM extraction with Zod. Avoids finance API rate limits.

**17. Did you use AI while building?**
→ Yes, assignment encouraged it. AI scaffolded boilerplate. I own architecture decisions.

**18. Explain withStructuredOutput.**
→ LLM returns JSON matching Zod schema via tool calling. No fragile markdown parsing.

**19. Scale to 10k users?**
→ Job queue (BullMQ/SQS), workers run graph, cache resolve results, rate limit per user.

**20. Why this approach for open-ended assignment?**
→ Scoped to news + cited sources. Auditable, shippable in 7 days, matches real analyst workflow.

---

## Interview Traps

| Question | WRONG | RIGHT |
|----------|-------|-------|
| Does LLM search the web? | Yes | No — **Tavily** searches. LLM only reads results. |
| Which nodes use LLM? | All 4 | Nodes 1, 3, 4. Node 2 is Tavily only. |
| What's on line 70 of graph.ts? | Panic | `return { resolvedName, ticker }` — puts resolve into state |
| What would you improve? | Nothing | Checkpointing to resume failed runs |

---

## If You're Stuck — Say This

| Situation | Say |
|-----------|-----|
| Don't know a line | "Let me trace the flow — this connects to..." |
| Never saw that file | "Core logic is in graph.ts, that file is UI scaffolding" |
| Don't know concept | "I haven't used that in production, but I'd approach it by..." |
| Live coding panic | "Let me talk through the approach first, then code" |

**NEVER:** "AI wrote that" / "I don't know" / read notes word-for-word

**ALWAYS:** "The design choice here was..." / "Let me open the file..."

---

## Screen Share Setup

**Monitor 1 (shared):**
- Repo: graph.ts, route.ts, types.ts, README
- App running: `bun dev`

**Phone / Monitor 2 (hidden):**
- This cheat sheet

**Tabs ready:** graph.ts → types.ts → route.ts → README.md

---

## Questions to Ask Them

1. "What's the highest-impact thing an intern could ship in 30 days?"
2. "On Ayana or PotentialAI, where do agents break down most — retrieval, evaluation, or UX?"
3. "How do you evaluate agent quality before shipping to students?"
4. "Is the team building new products or improving existing pipelines?"

---

## Why Should We Pick You?

> I shipped a complete agent on your exact stack — not a script, a product with streaming UX, validation, and persistence. I understand the multi-step agent pattern across Ayana and admissions tools. I used AI to build fast — that's the job. I own every architecture decision in the README. I'll ramp fast and ship from week one.

---

## Pre-Interview Checklist

- [ ] `bun dev` works — demo Nvidia + L&T
- [ ] graph.ts, route.ts, types.ts, README open
- [ ] 60-second pitch said out loud once
- [ ] Notifications OFF
- [ ] Share ONE window (not whole desktop)
- [ ] Camera on if possible
- [ ] Slept 6+ hours

---

## Quick Reference Card (Cut This Out)

```
NODES:  resolve → research → analyze → decide
LLM:    1, 3, 4  |  Tavily: 2
STATE:  companyName → resolvedName/ticker → research → analysis → decision
Zod = validate LLM | SSE = live UI | temp 0 = reproducible
FILES:  graph.ts (brain) | search.ts (Tavily) | route.ts (API) | types.ts (schemas)
VALUE:  Same as Ayana — agent + grounded data + structured output + streamed UX
```

---

*6 out of 1500. They already want you. Show you understand what you built.*

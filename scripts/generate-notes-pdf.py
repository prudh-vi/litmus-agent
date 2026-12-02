#!/usr/bin/env python3
"""Generate INTERVIEW-NOTES.pdf from content."""

from fpdf import FPDF

OUT = "/Users/Developer/litmus-agent/INTERVIEW-NOTES.pdf"


class PDF(FPDF):
    def header(self):
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(100, 100, 100)
        self.cell(0, 8, "Litmus Interview Notes | InsideIIM x Altuni AI Labs", align="C", new_x="LMARGIN", new_y="NEXT")
        self.ln(2)

    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(150, 150, 150)
        self.cell(0, 10, f"Page {self.page_no()}", align="C")


def section(pdf, title):
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(0, 80, 160)
    pdf.cell(0, 8, title, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(1)


def body(pdf, text):
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(30, 30, 30)
    pdf.multi_cell(0, 5, text)
    pdf.ln(2)


def bullet(pdf, text):
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(30, 30, 30)
    pdf.multi_cell(0, 5, "  * " + text)
    pdf.ln(1)


def main():
    pdf = PDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 18)
    pdf.set_text_color(20, 20, 20)
    pdf.cell(0, 12, "Litmus - Interview Notes", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(80, 80, 80)
    pdf.cell(0, 6, "InsideIIM x Altuni AI Labs | AI Product Intern | Final Round", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(6)

    section(pdf, "60-SECOND PITCH (MEMORIZE)")
    body(
        pdf,
        'I built Litmus - a 4-step LangGraph investment research agent on Next.js. User types a company name, '
        "the agent resolves it to a ticker, searches 90 days of news via Tavily, analyzes strengths/risks with "
        "structured LLM output, and returns INVEST or PASS with cited reasoning. Progress streams live via SSE. "
        "Results persist to Supabase. Same pattern Altuni uses in Ayana and PotentialAI.",
    )

    section(pdf, "THE WHOLE FLOW")
    body(
        pdf,
        "USER types company -> POST /api/research -> route.ts SSE stream -> graph.ts 4 nodes:\n"
        "  1. resolve (LLM) -> canonical name + ticker\n"
        "  2. research (Tavily) -> 8 news articles + URLs\n"
        "  3. analyze (LLM) -> strengths, risks, sentiment\n"
        "  4. decide (LLM) -> INVEST/PASS + reasoning\n"
        "-> Save Supabase -> UI shows verdict",
    )

    section(pdf, "LANGGRAPH - 3 WORDS")
    bullet(pdf, "STATE = shared backpack (companyName, research, decision...)")
    bullet(pdf, "NODE = one step (resolve, research, analyze, decide)")
    bullet(pdf, "EDGE = order: START -> resolve -> research -> analyze -> decide -> END")

    section(pdf, "STATE FILLS UP OVER TIME")
    body(
        pdf,
        'START: companyName = "L&T"\n'
        "After resolve: + resolvedName, ticker (NSE:LT)\n"
        "After research: + research (news articles, URLs)\n"
        "After analyze: + analysis (strengths, risks, sentiment)\n"
        "After decide: + decision (invest/pass, confidence, reasoning)",
    )

    section(pdf, "THE 4 NODES")
    bullet(pdf, 'Node 1 RESOLVE: LLM turns "L&T" -> "Larsen & Toubro" + NSE:LT')
    bullet(pdf, "Node 2 RESEARCH: Tavily API (NOT LLM) fetches 8 articles, 90 days")
    bullet(pdf, "Node 3 ANALYZE: LLM reads news -> strengths, risks, sentiment")
    bullet(pdf, "Node 4 DECIDE: LLM -> INVEST or PASS + confidence + reasoning")

    section(pdf, "KEY CONCEPTS")
    bullet(pdf, "getModel() = LLM client (Kimi). temperature: 0 = reproducible")
    bullet(pdf, "withStructuredOutput + Zod = force LLM to return exact JSON")
    bullet(pdf, "onProgress = live Thinking Log events")
    bullet(pdf, "invoke({ companyName }) = runs entire pipeline")

    section(pdf, "FILE MAP")
    bullet(pdf, "graph.ts = THE BRAIN")
    bullet(pdf, "search.ts = Tavily API")
    bullet(pdf, "types.ts = Zod schemas")
    bullet(pdf, "route.ts = API + SSE + DB save")
    bullet(pdf, "LitmusDashboard.tsx = UI")

    section(pdf, "TOP Q&A")
    bullet(pdf, "Why LangGraph? Multi-step, explicit state, streaming, extensible")
    bullet(pdf, "Why 4 LLM calls? Separate facts from opinion")
    bullet(pdf, "Prevent hallucination? Tavily URLs + prompts + Zod")
    bullet(pdf, "Does LLM search web? NO - Tavily searches. LLM reads results.")
    bullet(pdf, "Which nodes use LLM? 1, 3, 4. Node 2 is Tavily only.")
    bullet(pdf, "Line 70 graph.ts = return { resolvedName, ticker }")

    section(pdf, "IF STUCK")
    bullet(pdf, '"Let me trace the data flow..."')
    bullet(pdf, '"Let me open the relevant file..."')
    bullet(pdf, 'NEVER: "AI wrote that"')

    section(pdf, "QUICK REFERENCE")
    body(
        pdf,
        "NODES: resolve -> research -> analyze -> decide\n"
        "LLM: 1,3,4 | Tavily: 2\n"
        "FILES: graph.ts | search.ts | route.ts | types.ts\n"
        "VALUE: Same as Ayana - agent + grounded data + structured output",
    )

    pdf.add_page()
    section(pdf, "20 INTERVIEW Q&A")
    qa = [
        ("Walk me through project", "60-second pitch above"),
        ("Why LangGraph?", "Multi-step, typed state, per-step streaming, easy to extend"),
        ("Why 4 LLM calls?", "Separate facts (research) from opinion (analyze/decide)"),
        ("How prevent hallucination?", "Tavily URLs + evidence prompts + Zod validation"),
        ("What is Tavily?", "Search API for AI. Returns news with URLs"),
        ("What is Zod?", "Validates JSON shape before DB/UI"),
        ("What is SSE?", "Server pushes live progress to browser"),
        ("Why POST not GET?", "EventSource is GET-only. Need POST for body"),
        ("Why temperature 0?", "Reproducible decisions"),
        ("What's in Supabase?", "research_runs table - history sidebar"),
        ("Why service role key?", "Server inserts only. Never in browser"),
        ("What if Tavily fails?", "Run fails. Fix: retry + checkpointing"),
        ("What improve?", "Checkpointing, source ranking, auth, evals"),
        ("withStructuredOutput?", "LLM returns JSON matching Zod via tool calling"),
        ("Scale to 10k?", "Job queue, workers, cache, rate limit"),
        ("Did you use AI building?", "Yes - assignment encouraged it. I own architecture"),
        ("Why separate research/analyze?", "Raw facts stay in state. Analyze only interprets"),
        ("Quote endpoint?", "Tavily + LLM extract. Avoids finance API limits"),
        ("Value for Altuni?", "Same pattern as Ayana/PotentialAI"),
        ("Why pick you?", "Shipped full product on their stack. Ready day one"),
    ]
    for q, a in qa:
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(0, 60, 120)
        pdf.multi_cell(0, 5, f"Q: {q}")
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(30, 30, 30)
        pdf.multi_cell(0, 5, f"A: {a}")
        pdf.ln(2)

    section(pdf, "QUESTIONS TO ASK THEM")
    bullet(pdf, "What could an intern ship in 30 days?")
    bullet(pdf, "Where do agents break down - retrieval, evaluation, UX?")
    bullet(pdf, "How do you evaluate agent quality before shipping?")

    section(pdf, "PRE-INTERVIEW CHECKLIST")
    bullet(pdf, "bun dev works - demo Nvidia + L&T")
    bullet(pdf, "graph.ts, route.ts, types.ts, README open")
    bullet(pdf, "60-second pitch out loud once")
    bullet(pdf, "Notifications OFF")
    bullet(pdf, "Sleep 6+ hours")

    pdf.ln(4)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(0, 120, 0)
    pdf.cell(0, 8, "6 out of 1500. They already want you.", align="C")

    pdf.output(OUT)
    print(f"Created: {OUT}")


if __name__ == "__main__":
    main()

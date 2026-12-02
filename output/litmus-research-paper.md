# Litmus: A Staged Language-Model Workflow for Equity Research

*Systems paper · Repository revision 5568315*

## Abstract

Equity research assistants can expose their processing stages and return source URLs while leaving individual claims difficult to verify. Litmus is a web prototype that resolves a company identifier, retrieves recent news, synthesizes strengths and risks, and produces a structured invest-or-pass verdict. The browser receives stage-level progress events, and the API returns the evidence bundle alongside the verdict. We examined the implementation and exercised its research route under six synthetic scenarios with model, search, and storage services replaced by fixtures. The route emitted eight ordered progress events in the nominal scenario, stopped when retrieval was empty or the decision payload was malformed, and returned the verdict when the storage operation failed. A schema-valid URL absent from the retrieval bundle passed validation and reached the persistence boundary. This counterexample identifies where structured output and stage visibility leave a gap in provenance. The study measures software behavior under controlled inputs. Live factual accuracy and investment outcomes remain unmeasured.

**Keywords** equity research, retrieval-augmented generation, source provenance, workflow observability

```mermaid
flowchart LR
    R["Resolve issuer"] --> S["Retrieve news"] --> A["Analyze evidence"] --> D["Write verdict"]
    R -. ticker .-> Q["Fetch display quote"]
```

*Figure 1. The four-stage research workflow. A separate quote request can start once the ticker is available. The verdict uses the retrieved news and intermediate analysis.*

## 1. Introduction

Recent company news can help an analyst identify developments worth investigating, but an automated synthesis has to connect the correct issuer, the relevant evidence, and the claims it presents. These are distinct requirements. A system can report that retrieval succeeded while returning evidence about a different issuer, or supply a well-formed citation that fails to support a claim.

Litmus exposes the execution of a fixed research pipeline through progress events and makes a research bundle available in its API response [5]. This paper asks which aspects of the result a reader or integrator can verify from those artifacts. It contributes an account of the implemented workflow, a controlled assessment of its API behavior, and an evaluation protocol for testing grounding with real financial evidence.

## 2. Related Work

Retrieval-augmented generation conditions outputs on external documents [1]. Litmus applies this idea through a hosted news search and a fixed graph. ReAct interleaves model-generated reasoning and actions [2]. Litmus schedules retrieval and model calls through predetermined transitions. FinanceBench pairs financial questions with evidence strings [3], offering a precedent for evaluating sourced factual claims. ALCE further distinguishes citation quality from answer correctness [4]. These distinctions motivate separate checks for source membership and claim support.

## 3. Method and Implementation

### 3.1 Entity resolution and retrieval

The input is a company name, abbreviation, or ticker. The research endpoint accepts a trimmed string between 2 and 120 characters. In the first node, a language model returns a canonical name and an exchange-qualified ticker, with an empty string allowed for unknown tickers. The lookup relies on model output. The schema checks that both fields are strings, so exchange and share-class accuracy require separate verification.

The retrieval node uses the canonical name in a query for recent news, financial results, revenue, and earnings. It requests advanced Tavily news search, a 90-day window, and up to eight results. The application drops results lacking a title or URL and terminates the research run if no usable results remain. It retains titles, URLs, optional publication dates, and search snippets. The bundle includes a deduplicated list of URLs and a summary from the provider or from available snippets in the first three retained results. Duplicate URLs can still appear in the news-item array.

### 3.2 Analysis and verdict

A fixed LangGraph state graph transfers the research bundle to an analysis node, which produces strengths, risks, and one of three sentiment labels. The decision node receives both the bundle and the analysis. Its prompt requests a conservative invest-or-pass verdict based on the supplied material. The decision schema requires three to six rationale strings and a confidence number in the range 0 to 100. It permits up to twelve syntactically valid URLs, including an empty list. The implementation defaults to Kimi K2.5 at temperature zero for the three model calls. The confidence field is model-generated and has no empirical calibration in this study.

The pipeline uses prompts to request grounding and schemas to enforce output shape. Neither mechanism in the current implementation binds a rationale bullet to a supporting excerpt. The decision URL list has its own schema and is accepted independently of the URLs retrieved during the run.

### 3.3 Delivery and retention

The Next.js research route streams Server-Sent Events on the POST response. Each of the four stages emits a start event and, if it succeeds, a completion event. The final event returns the resolved issuer, ticker, research bundle, analysis, verdict, and persistence result. The dashboard consumes stage messages and presents the verdict and analysis. In the reviewed dashboard, the progress log shows stage summaries. The API returns source URLs, while the dashboard omits them alongside the claims.

Supabase stores the canonical company name, verdict, confidence, rationale, source URLs, and creation time. The original snippets and intermediate analysis are available in the response and omitted from the history row, which limits reconstruction from saved history alone. The chart and search-derived quote metrics are separate display paths. Currency conversion in the quote endpoint is requested via a model prompt and validated as string output, without an exchange-rate source in that path.

## 4. Controlled Evaluation

### 4.1 Setup

We invoked the real POST handler directly in Bun against revision 5568315. The LangGraph orchestration, retrieval response parsing, schemas, and event serialization ran as implemented. Test doubles replaced the model client, the HTTP request to Tavily, and the persistence function. The synthetic company input was “Acme,” resolved by the fixture to “Acme Robotics” and “NASDAQ:ACME.” The nominal search response contained two titled entries with the same URL, and the nominal verdict used three rationale strings and that URL. Each remaining scenario changed one input or dependency response. We recorded HTTP status, event order, and calls to the persistence function. Each scenario ran once.

**Table 1. Observations from six controlled API scenarios.**

| Scenario | Observed behavior | Persistence calls |
| --- | --- | --- |
| Nominal response | HTTP 200. Eight ordered progress events, followed by a completion event. Two news items yielded one unique retrieval URL. | 1 |
| Empty search results | HTTP 200 stream ended in an error after retrieval began. Analysis and decision were skipped. | 0 |
| Verdict with two rationale strings | HTTP 200 stream ended in a schema error after the decision stage began. | 0 |
| Verdict URL outside the retrieval list | HTTP 200 stream completed. The supplied URL appeared in the verdict and in the persistence call. | 1 |
| Persistence function throws | HTTP 200 stream completed with the verdict, a null saved run, and a persistence error. | 1 |
| One-character company input | HTTP 400 before any model or search call. | 0 |

### 4.2 Findings

The workflow exposed stage order and distinguished retrieval or schema failures from a storage failure. The unretrieved URL entered only through the synthetic model response and was accepted even though the retrieval bundle was unchanged. This demonstrates that the application accepts a source URL without verifying that it was retrieved in the same run. It does not establish how often a live model returns such URLs. Even if membership were enforced, judgments about whether a source supports a rationale would still require claim-level evidence.

## 5. Proposed Evaluation with Live Evidence

A fair comparison would freeze a dated corpus and sample public issuers across exchanges, with strata for ambiguous abbreviations, multiple share classes, and sparse coverage. Record the reference issuer and exchange before running the system. Use filings, exchange records, and issuer releases as evidence where appropriate. Restrict sources to material available by the research cutoff. Archive the exact prompts, model version, search responses, and outputs so later reviewers can reconstruct each run.

Compare the staged system against a single synthesis call with the same model and evidence snapshot, and a retrieval-free model with the same output format. Hold the ticker fixed for the synthesis comparison so resolver differences do not obscure the result. Report exact issuer-and-exchange match, the share of cited URLs present in retrieval, and the share of verifiable rationale claims supported by their cited passages. Have two reviewers label claim support independently, adjudicate disagreements, and report uncertainty intervals clustered by issuer. Track latency, cost per run, and service failure rates separately from factual quality. A backtest would require its own decision horizon, transaction assumptions, benchmark, and temporally valid data.

## 6. Limitations and Conclusion

The controlled scenarios isolate specific execution paths with a synthetic company and predictable provider responses. They leave production service behavior, dashboard usability, quote freshness, and model accuracy unmeasured. A short news window can omit older filings or important context, and search snippets may leave ambiguity that the system’s binary verdict does not express. Full replay would require retained evidence, retrieval timestamps, and versioned prompts or model identifiers. Claim-level source links and validation against the retrieved set would make provenance easier to inspect.

Litmus demonstrates a web application that exposes the progress of a staged research workflow and returns a structured result with its underlying retrieval bundle. The fixtures verified that the route exposes the stage sequence and can deliver a verdict despite a storage error. The unretrieved-URL counterexample identifies a concrete boundary for auditability. A source list can help locate evidence, but verification ultimately depends on a traceable link from a specific claim to a supporting passage.

## References

[1] Patrick Lewis et al. (2020). Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks. *NeurIPS*. <https://arxiv.org/abs/2005.11401>

[2] Shunyu Yao et al. (2023). ReAct: Synergizing Reasoning and Acting in Language Models. *ICLR*. <https://arxiv.org/abs/2210.03629>

[3] Pranab Islam et al. (2023). FinanceBench: A New Benchmark for Financial Question Answering. *arXiv*. <https://arxiv.org/abs/2311.11944>

[4] Tianyu Gao, Howard Yen, Jiatong Yu, and Danqi Chen (2023). Enabling Large Language Models to Generate Text with Citations. *EMNLP*. <https://arxiv.org/abs/2305.14627>

[5] Litmus Agent. Implementation at revision `5568315446a610df62896fd259d91d944fe7435c`. <https://github.com/prudh-vi/litmus-agent/tree/5568315446a610df62896fd259d91d944fe7435c>

## Appendix A. Claim and Evidence Review

| Review question | Evidence and status |
| --- | --- |
| What is the contribution? | The fixed workflow and its observability limits are described in Sections 3 and 4. Supported as a systems case study. |
| Can the workflow be reconstructed? | Section 3 and revision [5] describe the stage order, data contracts, dependencies, and retained fields. Supported for the software design. |
| How strong are the results? | Table 1 records six controlled cases. Supported for those behaviors. Model quality and predictive performance need new evidence. |
| Which comparisons were completed? | Section 5 provides a protocol for matched baselines. Empirical comparison and generalization need new evidence. |
| Is the provenance design sound? | The independent URL schema and controlled counterexample identify an enforcement gap. Supported at the API boundary. Claim support under live retrieval needs new evidence. |

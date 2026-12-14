# Agent Orchestration — Istanbul Rota (Aigato)

Execution order for all project agents. Stages run strictly in sequence. A stage starts only after the previous stage finished and its gate passed, so every agent acts on fresh, verified data.

## Pipeline

```yaml
pipeline: istanbul-rota-weekly
mode: sequential          # never run stages in parallel
on_gate_fail: stop        # halt the run, report which stage failed and why
run_log: analytics/reports/_runs/YYYY-MM-DD.md

stages:
  - id: 1
    name: Kaizen Core
    agent: kaizen-core            # .claude/agents/kaizen-core.md
    reads:  [analytics/reports/   # last week's report and its Kaizen proposal
             .claude/orchestration.md]
    writes: [analytics/reports/_runs/YYYY-MM-DD.md]   # this run's goals + accepted/rejected proposal
    gate:
      - run log exists for today
      - exactly one improvement goal is set for this cycle (or "none" stated)

  - id: 2
    name: Transit Data Sync
    agent: transit-data-sync      # .claude/agents/transit-data-sync.md
    reads:  [data/istanbul.json, official sources (see agent)]
    writes: [data/istanbul.json, data/_snapshots/]
    gate:
      - data/istanbul.json parses as valid JSON
      - due fields checked this run; DATA TIMESTAMP logged (unchanged data is still fresh)
      - routes/places/markets counts did not drop more than 10% vs previous version

  - id: 3
    name: Data & Analytics
    agent: data-analytics         # .claude/agents/data-analytics.md
    reads:  [analytics/raw/, data/istanbul.json, analytics/reports/]
    writes: [analytics/reports/YYYY-Www.md, analytics/processed/]
    gate:
      - weekly report exists and follows analytics/reports/_TEMPLATE.md
      - report cites the data timestamp from stage 2
      - contains one Kaizen proposal for the next cycle

  - id: 4
    name: Marketing & Content
    agent: marketing-content      # .claude/agents/marketing-content.md
    reads:  [analytics/reports/YYYY-Www.md, data/istanbul.json, marketing/content-kit.md]
    writes: [marketing/drafts/]
    gate:
      - every route, stop or fact in new content exists in data/istanbul.json
      - drafts only; nothing published without owner approval

  - id: 5
    name: Security & QA
    agent: security-qa            # .claude/agents/security-qa.md
    reads:  [app.js, index.html, sw.js, data/istanbul.json, marketing/drafts/, analytics/reports/]
    writes: [analytics/reports/_runs/YYYY-MM-DD.md]   # appends QA verdict
    gate:
      - no secrets or personal data in changed files
      - app loads locally (node tools/serve.mjs) with no console errors
      - verdict recorded: PASS / FAIL with findings
```

## Rules

1. **Order is fixed:** Kaizen Core → Transit Data Sync → Data & Analytics → Marketing & Content → Security & QA.
2. **Freshness:** each stage checks that its inputs were written during the current run. Stale input means stop, not guess.
3. **Gate fails → stop.** Later stages do not run. The run log records the failed stage and the reason.
4. **One writer per path.** A stage writes only to its own `writes` paths. Every stage appends its own section to the run log; none edits another stage's section.
5. **No auto-publish.** Marketing output and app changes wait for owner approval after Security & QA passes.
6. **Re-run from the failed stage** once fixed; earlier stages that passed in the same run are not repeated.

## How to run

In a Claude Code session, ask: `Run the pipeline in .claude/orchestration.md`. Claude dispatches each stage's agent in order, checks the gate, and appends to the run log.

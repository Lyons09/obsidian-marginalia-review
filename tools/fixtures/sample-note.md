---
title: Synthetic Sample Note for Marginalia Review Tests
tags:
  - sample
  - testing
created: 2026-01-01
---
## Elevator Pitch

- One-sentence summary: This synthetic academic-style note demonstrates hierarchical headings, nested bullets, indented blockquotes, inline equations like $$E = mc^2$$, and tables for deterministic unit testing.
- Key takeaway: Every block is cleanly segmented without touching the note body.

---

## Background & Motivation

### Why RAG Needs Its Own IP Protection

- Knowledge base is the core proprietary asset in retrieval-augmented generation pipelines.
	- It contains curated domain facts, citations, and structured annotations.
	- Exposing raw chunks through a black-box interface enables silent extraction.
		> Nested excerpt line one inside a second-level indented bullet.
		> Nested excerpt line two verifying indentCols equals 8.
- **RAG Two-Stage Workflow**: First retrieve relevant passages from the store, then condition generation on those passages.
	- Retrieval sensitivity determines whether a watermarked fact surfaces in answers.
	- Generation fidelity preserves original meaning while remaining detectable.
	> First-level indented blockquote line 1 for merging check.
	> First-level indented blockquote line 2 for merging check.
	> First-level indented blockquote line 3 for merging check.
	> First-level indented blockquote line 4 for merging check.
	> First-level indented blockquote line 5 for merging check.
	> First-level indented blockquote line 6 for merging check.
	> First-level indented blockquote line 7 for merging check.

---

### ==Prior Watermark Lineages and Why They Fail==

- **Prior Paradigm & Assumptions**: Traditional schemes assume direct access to model logits or training weights.
	- Black-box retrieval services expose neither token probabilities nor internal gradients.
	- Post-hoc paraphrasing rapidly degrades brittle surface-level signals.
- **Text Watermarks**: Statistical token-bias approaches designed for autoregressive generators.
	- Soft green-list biases shift sampling distribution across generated tokens.
	- Retrieval pipelines copy or summarize snippets rather than controlling sampling.
	- Short factual outputs leave insufficient entropy for reliable z-score tests.
- **Red-Green List & WARD**: Representative lexical and semantic watermarking baselines.
	- First child immediately on the next line for deletion conflict regression.
	- Second child verifying subtree status override stays isolated from siblings.
	- Third child ensuring inherited issue state propagates down the tree.
- **Additional Lineage Notes**: Extra structured observations to keep the section rich.
	- Observation A: Entity perturbations must remain factually consistent or clearly scoped.
	- Observation B: Relation-level triples offer stronger invariance than bag-of-words cues.
	- Observation C: Verification queries should stay indistinguishable from benign traffic.
	- Observation D: Keyed hashes prevent adversaries from forging trigger phrases.
	- Observation E: Multi-document aggregation reduces false positives across corpora.
	- Observation F: Low query budgets matter for practical auditing cost.
	- Observation G: Cross-model robustness requires independence from a single tokenizer.
	- Observation H: Coverage should scale smoothly with growing knowledge bases.

---

## Experiments & Evaluation

### Verification Efficacy, Fidelity & Design Ablation

| Dataset | Model A | Model B | Model C | TPR | FPR |
| --- | --- | --- | --- | --- | --- |
| NQ | 18 | 21 | 24 | 1.00 | 0.00 |
| HotpotQA | 20 | 22 | 25 | 1.00 | 0.00 |
| TREC-COVID | 17 | 19 | 23 | 1.00 | 0.00 |
| FiQA | 19 | 22 | 26 | 1.00 | 0.00 |
| SciFact | 21 | 23 | 27 | 1.00 | 0.00 |

- **Reading the Table**: the weakest verification cell is TREC-COVID under PaLM at 17, while NQ at 18 and HotpotQA at 20 remain well above threshold.
- **Binomial Verification**: A one-tailed binomial test over 30 queries cleanly separates watermarked and clean stores.
- **Metric 01**: Synthetic block for progress calculation coverage.
- **Metric 02**: Synthetic block for progress calculation coverage.
- **Metric 03**: Synthetic block for progress calculation coverage.
- **Metric 04**: Synthetic block for progress calculation coverage.
- **Metric 05**: Synthetic block for progress calculation coverage.
- **Metric 06**: Synthetic block for progress calculation coverage.
- **Metric 07**: Synthetic block for progress calculation coverage.
- **Metric 08**: Synthetic block for progress calculation coverage.
- **Metric 09**: Synthetic block for progress calculation coverage.
- **Metric 10**: Synthetic block for progress calculation coverage.
- **Metric 11**: Synthetic block for progress calculation coverage.
- **Metric 12**: Synthetic block for progress calculation coverage.
- **Metric 13**: Synthetic block for progress calculation coverage.
- **Metric 14**: Synthetic block for progress calculation coverage.
- **Metric 15**: Synthetic block for progress calculation coverage.
- **Metric 16**: Synthetic block for progress calculation coverage.
- **Metric 17**: Synthetic block for progress calculation coverage.
- **Metric 18**: Synthetic block for progress calculation coverage.
- **Metric 19**: Synthetic block for progress calculation coverage.
- **Metric 20**: Synthetic block for progress calculation coverage.
- **Metric 21**: Synthetic block for progress calculation coverage.
- **Metric 22**: Synthetic block for progress calculation coverage.
- **Metric 23**: Synthetic block for progress calculation coverage.
- **Metric 24**: Synthetic block for progress calculation coverage.
- **Metric 25**: Synthetic block for progress calculation coverage.
- **Metric 26**: Synthetic block for progress calculation coverage.
- **Metric 27**: Synthetic block for progress calculation coverage.
- **Metric 28**: Synthetic block for progress calculation coverage.
- **Metric 29**: Synthetic block for progress calculation coverage.
- **Metric 30**: Synthetic block for progress calculation coverage.
- **Metric 31**: Synthetic block for progress calculation coverage.
- **Metric 32**: Synthetic block for progress calculation coverage.
- **Metric 33**: Synthetic block for progress calculation coverage.
- **Metric 34**: Synthetic block for progress calculation coverage.
- **Metric 35**: Synthetic block for progress calculation coverage.
- **Metric 36**: Synthetic block for progress calculation coverage.
- **Metric 37**: Synthetic block for progress calculation coverage.
- **Metric 38**: Synthetic block for progress calculation coverage.
- **Metric 39**: Synthetic block for progress calculation coverage.
- **Metric 40**: Synthetic block for progress calculation coverage.
- **Metric 41**: Synthetic block for progress calculation coverage.
- **Metric 42**: Synthetic block for progress calculation coverage.
- **Metric 43**: Synthetic block for progress calculation coverage.
- **Metric 44**: Synthetic block for progress calculation coverage.
- **Metric 45**: Synthetic block for progress calculation coverage.
- **Metric 46**: Synthetic block for progress calculation coverage.
- **Metric 47**: Synthetic block for progress calculation coverage.
- **Metric 48**: Synthetic block for progress calculation coverage.
- **Metric 49**: Synthetic block for progress calculation coverage.
- **Metric 50**: Synthetic block for progress calculation coverage.
- **Metric 51**: Synthetic block for progress calculation coverage.
- **Metric 52**: Synthetic block for progress calculation coverage.
- **Metric 53**: Synthetic block for progress calculation coverage.
- **Metric 54**: Synthetic block for progress calculation coverage.
- **Metric 55**: Synthetic block for progress calculation coverage.
- **Metric 56**: Synthetic block for progress calculation coverage.
- **Metric 57**: Synthetic block for progress calculation coverage.
- **Metric 58**: Synthetic block for progress calculation coverage.
- **Metric 59**: Synthetic block for progress calculation coverage.
- **Metric 60**: Synthetic block for progress calculation coverage.
- **Metric 61**: Synthetic block for progress calculation coverage.
- **Metric 62**: Synthetic block for progress calculation coverage.
- **Metric 63**: Synthetic block for progress calculation coverage.
- **Metric 64**: Synthetic block for progress calculation coverage.
- **Metric 65**: Synthetic block for progress calculation coverage.
- **Metric 66**: Synthetic block for progress calculation coverage.
- **Metric 67**: Synthetic block for progress calculation coverage.
- **Metric 68**: Synthetic block for progress calculation coverage.
- **Metric 69**: Synthetic block for progress calculation coverage.
- **Metric 70**: Synthetic block for progress calculation coverage.
- **Metric 71**: Synthetic block for progress calculation coverage.
- **Metric 72**: Synthetic block for progress calculation coverage.
- **Metric 73**: Synthetic block for progress calculation coverage.
- **Metric 74**: Synthetic block for progress calculation coverage.
- **Metric 75**: Synthetic block for progress calculation coverage.
- **Metric 76**: Synthetic block for progress calculation coverage.
- **Metric 77**: Synthetic block for progress calculation coverage.
- **Metric 78**: Synthetic block for progress calculation coverage.
- **Metric 79**: Synthetic block for progress calculation coverage.
- **Metric 80**: Synthetic block for progress calculation coverage.
- **Metric 81**: Synthetic block for progress calculation coverage.
- **Metric 82**: Synthetic block for progress calculation coverage.
- **Metric 83**: Synthetic block for progress calculation coverage.
- **Metric 84**: Synthetic block for progress calculation coverage.
- **Metric 85**: Synthetic block for progress calculation coverage.
- **Metric 86**: Synthetic block for progress calculation coverage.
- **Metric 87**: Synthetic block for progress calculation coverage.
- **Metric 88**: Synthetic block for progress calculation coverage.
- **Metric 89**: Synthetic block for progress calculation coverage.
- **Metric 90**: Synthetic block for progress calculation coverage.
- **Metric 91**: Synthetic block for progress calculation coverage.
- **Metric 92**: Synthetic block for progress calculation coverage.
- **Metric 93**: Synthetic block for progress calculation coverage.
- **Metric 94**: Synthetic block for progress calculation coverage.
- **Metric 95**: Synthetic block for progress calculation coverage.
- **Metric 96**: Synthetic block for progress calculation coverage.
- **Metric 97**: Synthetic block for progress calculation coverage.
- **Metric 98**: Synthetic block for progress calculation coverage.
- **Metric 99**: Synthetic block for progress calculation coverage.
- **Metric 100**: Synthetic block for progress calculation coverage.
- **Metric 101**: Synthetic block for progress calculation coverage.
- **Metric 102**: Synthetic block for progress calculation coverage.
- **Metric 103**: Synthetic block for progress calculation coverage.
- **Metric 104**: Synthetic block for progress calculation coverage.
- **Metric 105**: Synthetic block for progress calculation coverage.
- **Metric 106**: Synthetic block for progress calculation coverage.
- **Metric 107**: Synthetic block for progress calculation coverage.
- **Metric 108**: Synthetic block for progress calculation coverage.
- **Metric 109**: Synthetic block for progress calculation coverage.
- **Metric 110**: Synthetic block for progress calculation coverage.
- **Metric 111**: Synthetic block for progress calculation coverage.
- **Metric 112**: Synthetic block for progress calculation coverage.
- **Metric 113**: Synthetic block for progress calculation coverage.
- **Metric 114**: Synthetic block for progress calculation coverage.
- **Metric 115**: Synthetic block for progress calculation coverage.
- **Metric 116**: Synthetic block for progress calculation coverage.
- **Metric 117**: Synthetic block for progress calculation coverage.
- **Metric 118**: Synthetic block for progress calculation coverage.
- **Metric 119**: Synthetic block for progress calculation coverage.
- **Metric 120**: Synthetic block for progress calculation coverage.
- **Metric 121**: Synthetic block for progress calculation coverage.
- **Metric 122**: Synthetic block for progress calculation coverage.
- **Metric 123**: Synthetic block for progress calculation coverage.
- **Metric 124**: Synthetic block for progress calculation coverage.
- **Metric 125**: Synthetic block for progress calculation coverage.
- **Metric 126**: Synthetic block for progress calculation coverage.
- **Metric 127**: Synthetic block for progress calculation coverage.
- **Metric 128**: Synthetic block for progress calculation coverage.
- **Metric 129**: Synthetic block for progress calculation coverage.
- **Metric 130**: Synthetic block for progress calculation coverage.
- **Metric 131**: Synthetic block for progress calculation coverage.
- **Metric 132**: Synthetic block for progress calculation coverage.
- **Metric 133**: Synthetic block for progress calculation coverage.
- **Metric 134**: Synthetic block for progress calculation coverage.
- **Metric 135**: Synthetic block for progress calculation coverage.
- **Metric 136**: Synthetic block for progress calculation coverage.
- **Metric 137**: Synthetic block for progress calculation coverage.
- **Metric 138**: Synthetic block for progress calculation coverage.
- **Metric 139**: Synthetic block for progress calculation coverage.
- **Metric 140**: Synthetic block for progress calculation coverage.
- **Metric 141**: Synthetic block for progress calculation coverage.
- **Metric 142**: Synthetic block for progress calculation coverage.
- **Metric 143**: Synthetic block for progress calculation coverage.
- **Metric 144**: Synthetic block for progress calculation coverage.
- **Metric 145**: Synthetic block for progress calculation coverage.
- **Metric 146**: Synthetic block for progress calculation coverage.
- **Metric 147**: Synthetic block for progress calculation coverage.
- **Metric 148**: Synthetic block for progress calculation coverage.
- **Metric 149**: Synthetic block for progress calculation coverage.
- **Metric 150**: Synthetic block for progress calculation coverage.
- **Metric 151**: Synthetic block for progress calculation coverage.
- **Metric 152**: Synthetic block for progress calculation coverage.
- **Metric 153**: Synthetic block for progress calculation coverage.
- **Metric 154**: Synthetic block for progress calculation coverage.
- **Metric 155**: Synthetic block for progress calculation coverage.
- **Metric 156**: Synthetic block for progress calculation coverage.
- **Metric 157**: Synthetic block for progress calculation coverage.
- **Metric 158**: Synthetic block for progress calculation coverage.
- **Metric 159**: Synthetic block for progress calculation coverage.
- **Metric 160**: Synthetic block for progress calculation coverage.
- **Metric 161**: Synthetic block for progress calculation coverage.
- **Metric 162**: Synthetic block for progress calculation coverage.
- **Metric 163**: Synthetic block for progress calculation coverage.
- **Metric 164**: Synthetic block for progress calculation coverage.
- **Metric 165**: Synthetic block for progress calculation coverage.

---

## Limitations & Open Questions

- Future tests may append additional synthetic sections here without referencing any private notes.

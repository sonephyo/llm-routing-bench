---
title: Experiment Setup & Methodology
sidebar_position: 3
---

This page summarizes the experimental design reported in the paper. The benchmark code defines the same three output budgets, two prompt types, and three load patterns. Run counts and hardware details below describe the paper's reported setup.

## Testbed

The experiments use two independent vLLM servers, each running Mistral-7B-v0.1 on an NVIDIA RTX A5500 GPU. A Go HTTP router fronts the servers and selects a backend using the configured strategy. Vegeta generates requests, while Prometheus collects router and vLLM metrics. The backend Prometheus scrape interval is 1 second; the load-aware routing strategies poll backend metrics every 250 ms.

Prefix caching is disabled so repeated prompt prefixes do not reuse cached activations. This isolates routing behavior for requests that each perform a full prefill, but it does not represent workloads that benefit from shared system prompts or prefix reuse.

## Workload dimensions

The experiment matrix combines three dimensions:

### Output token budget

Requests ask vLLM to generate exactly 100, 500, or 2,000 output tokens by setting minimum and maximum tokens and ignoring end-of-sequence. Exact lengths make generation work more comparable across strategies.

### Prompt type

- **Short:** A fixed brief prompt with fewer than 10 tokens.
- **Long:** A domain-rich passage sized to approximately 60% of the output budget. The paper estimates about 4.45 characters per token from a vLLM tokenization check and keeps input plus output within the model's 4,096-token context window.
- **Heterogeneous:** Each request independently samples a token budget and prompt type from the combinations above, mixing request costs in one run.

### Request load pattern

Each pattern schedules 1,000 requests:

- **Uniform:** 10 requests per second for 100 seconds.
- **Bursty:** 2 requests per second for 100 seconds, then 20 per second for 35 seconds, then 2 per second for 50 seconds.
- **Ramp-up:** Six 20-second stages at 1, 4, 7, 10, 13, and 15 requests per second.

## Protocol and measurements

The paper reports 84 unique combinations: four strategies × three load patterns × (three token budgets × two homogeneous prompt types + one heterogeneous condition). Each condition was run in three independent experiment batches, for 252 observations in total.

The paper describes a pre-run queue check. In the [current harness](../reference/benchmarking.md), each run starts with a baseline snapshot. Vegeta waits for outstanding responses between phases, so elapsed time can exceed the scheduled arrival period. After collecting the gauge ranges, the harness checks the queues and waits three seconds before the final snapshot. A 60-second pause separates conditions within each group. The transition from fixed to mixed workloads has no additional cooldown.

Measurements include Vegeta latency percentiles, throughput and errors; router request counts and proxy latency; and backend running/waiting request counts and KV cache utilization. P99 is the primary comparison metric. The [results](results.md) distinguish means of per-run P99 values from variation across repetitions. Each repetition uses two serving replicas.

## Scope and interpretation

These settings describe a controlled two-replica, single-model testbed, not a general production workload. Prefix caching is off, output lengths are fixed, and the paper does not evaluate output quality. The paper also identifies backend count, model size, polling interval, prefix caching, and metric-scraping overhead as areas requiring further study.

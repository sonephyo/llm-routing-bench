---
title: Routing Strategies
sidebar_position: 2
---

This benchmark compares four strategies for selecting between two vLLM replicas. The strategies differ in the information they use: none, request order, current queue depth, or KV cache utilization. The findings below come from the benchmark paper and apply to its two-backend Mistral-7B setup; they are not universal rankings.

## Strategies in the benchmark

### Random

Selects a configured backend uniformly at random for each request. It is stateless and does not observe request size or backend load. Random provides a baseline for measuring whether a routing signal improves on uninformed assignment.

### Round robin

Assigns requests to backends in sequence, wrapping around to the first backend after the last. With two equally provisioned replicas, this distributes request counts evenly without polling backend metrics. It does not account for the different processing costs of short and long requests.

### Least queue

Routes to the backend with the smallest observed queue depth, defined as the sum of vLLM requests running and waiting. A background poller refreshes these values every 250 ms; routing uses the cached values rather than querying vLLM on the request path. A failed scrape makes that backend ineligible until a later successful poll.

Queue depth is a rough proxy for work remaining. It can still be stale between polls, and request counts do not capture the differing costs of requests with different prompt and output lengths.

### Least KV cache

Routes to the backend with the lowest reported `vllm:kv_cache_usage_perc`, also refreshed every 250 ms. The intent is to avoid replicas under memory pressure. However, KV cache occupancy is not a direct measure of how much new work a backend can accept. In the reported experiments, this signal sometimes concentrated traffic on one backend and created a feedback loop.

## What the paper found

In the [Table I subset](results.md#overall-comparison), mean P99 latency was 469.2 seconds for Round Robin, 468.6 seconds for Least Queue, 481.2 seconds for Random, and 589.0 seconds for Least KV Cache. Round Robin and Least Queue were nearly tied overall. Least Queue's advantage appeared mainly for long or heterogeneous requests under bursty or ramp-up loads, and the difference between those two strategies remained small in most conditions.

At 2,000 output tokens, Least KV Cache had a mean P99 of 1,685.6 seconds, compared with 1,331.8 seconds for Round Robin. The paper attributes the degradation to delayed utilization feedback: many requests can be sent to the apparently less-loaded backend before the next poll reflects the resulting pressure. This can saturate its cache and trigger vLLM preemption.

For this testbed, Round Robin is a strong simple default. Least Queue may be useful when request costs vary and the modest gains justify metric scraping. The results do not establish that KV cache metrics are generally unhelpful; they show that this single utilization signal, polled at this interval, performed poorly in the tested setup. See [Results & Analysis](./results.md) for the measurements and qualifications.

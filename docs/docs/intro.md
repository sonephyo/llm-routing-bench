---
title: Introduction
---

How does the choice of an inference replica affect the time a user waits for a response? This project studies that question with a Go HTTP router, a Vegeta load generator and two vLLM replicas. The primary outcome is the 99th percentile (P99) of client response times within each run.

## Choose a starting point

| Goal | Guide | Expected result |
|---|---|---|
| Inspect routing without GPUs | [Local development](getting-started/dev-mode.md) | Two GET requests reach alternating backends |
| Repeat a workload on two GPUs | [GPU experiment setup](getting-started/production-mode.md) | One JSON file per workload condition |
| Understand a routing decision | [Routing strategies](reference/routing-strategies.md) | Trace the handler, strategy and cached measurements |
| Interpret an experiment | [Benchmarking](reference/benchmarking.md) and [Monitoring](reference/metrics.md) | Relate client latency to backend assignments and load |

## System architecture

The router chooses one backend per request. In local mode it sends a GET to a fake server. In server mode it sends the POST body to a vLLM completion endpoint. The client receives the backend address and response body.

```mermaid
flowchart LR
    C["curl or Vegeta"] --> R["Go router"]
    R --> A["Backend 1"]
    R --> B["Backend 2"]
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef backend fill:#dcfce7,stroke:#15803d,color:#14532d
    class R router
    class A,B backend
```

Two replicas can receive equal numbers of requests and still perform different amounts of work. The [research motivation](research/motivation.md) explains why the study compares request counts and memory utilization as routing signals. See the [experiment design](research/experiment-setup.md) and [results](research/results.md) for the scope of the comparison.

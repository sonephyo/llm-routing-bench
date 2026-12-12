---
title: Routing strategies
---

Set `LB_STRATEGY` in `.env` before starting the stack. The [Go HTTP handler](https://github.com/sonephyo/llm-routing-bench/blob/main/router/main.go) creates one strategy at startup. Restart with the appropriate [Make target](makefile-reference.md) after changing the value.

| Value | Selection rule | Suitable environment |
|---|---|---|
| `roundrobin` | Advance a mutex-protected index through the configured backends. | Both |
| `random` | Sample one backend uniformly per request. | Both |
| `leastqueue` | Minimize the sum of running and waiting requests. | GPU |
| `leastkvcache` | Minimize the reported fraction of KV cache in use. | GPU |
| `consistenthashing` | Hash the URL with FNV-1a and choose the next node on a sorted ring, wrapping at the end. | Both, excluded from study |

Every benchmark request has the same URL. Consistent hashing therefore selects one backend even when the prompt changes. The [study](../research/routing-strategies.md) compares the other four implementations.

## Follow a completion request

The [Router interface](https://github.com/sonephyo/llm-routing-bench/blob/main/router/loadbalancer/loadbalancer.go) returns a backend pointer. The handler forwards the body to the chosen replica and returns the backend address with the serialized response.

```mermaid
sequenceDiagram
    participant V as Vegeta
    participant H as Go handler
    participant S as Strategy
    participant B as Selected replica
    V->>H: POST / with prompt and output budget
    H->>S: Route(request)
    alt Backend selected
        S-->>H: Backend address
        H->>H: Count assignment and start timer
        H->>B: POST /v1/completions
        B-->>H: Response body
        H-->>V: Address and encoded body
        H->>H: Record handling duration
    else No eligible backend
        S-->>H: nil
        H-->>V: HTTP 503
    end
```

An unsupported method returns 405. An upstream connection or response-read failure returns 502. If vLLM itself returns an HTTP error with a readable body, the wrapper can still report `OK`. Inspect the nested response during [setup](../getting-started/production-mode.md).

## How adaptive strategies refresh their scores

[Least Queue](https://github.com/sonephyo/llm-routing-bench/blob/main/router/loadbalancer/leastqueue/leastqueue.go) and [Least KV Cache](https://github.com/sonephyo/llm-routing-bench/blob/main/router/loadbalancer/leastkvcache/leastkvcache.go) poll once at startup. A background goroutine then refreshes the snapshot at a target interval of 250 ms.

```mermaid
flowchart TB
    P["Poller"] --> A["Poll backend 1,<br/>then backend 2"]
    A --> M["Build a new<br/>score map"]
    M -->|"Write lock"| S["Cached scores"]
    H["Incoming request"] --> R["Route"]
    R -->|"Read lock"| S
    S --> B["Select the lowest<br/>score"]
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef monitor fill:#f3e8ff,stroke:#9333ea,color:#581c87
    classDef backend fill:#dcfce7,stroke:#15803d,color:#14532d
    class H,R,S router
    class P,A,M monitor
    class B backend
```

The [scraper](https://github.com/sonephyo/llm-routing-bench/blob/main/router/scraper/scraper.go) reads each replica directly with a five-second timeout. Network calls occur outside the lock. A slow poll can leave several requests using the previous scores. Equal scores favor the first configured backend.

A scrape error assigns positive infinity to the affected backend. If both scrapes fail, the strategy returns no backend. A missing gauge in an otherwise successful scrape can instead read as zero. Verify the [required metrics](metrics.md) before running either strategy.

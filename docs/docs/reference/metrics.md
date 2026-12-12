---
title: Monitoring and metrics
---

## Check collection

Open the Prometheus targets page on the host running Docker. Wait for the expected targets to show **UP**. Open Grafana, sign in with the credentials configured for the instance and select **Dashboards**.

| Stack | Prometheus targets | Grafana dashboard |
|---|---|---|
| Local | [Router only](http://localhost:7998/targets) | [Load Balancer & Go Runtime Metrics](http://localhost:8000) |
| GPU | [Router and both vLLM replicas](http://localhost:7779/targets) | [vLLM Routing Metrics](http://localhost:7780) |

For a remote host, use its approved access method to reach these ports. In Grafana, set the time range to include the experiment start and end times.

```mermaid
flowchart TB
    G["Grafana"] -->|"Query"| P["Prometheus"]
    V["Benchmark"] -->|"Run metrics"| P
    P -.->|"Every 1 s"| R["Router /metrics"]
    P -.->|"Every 1 s"| B["vLLM /metrics"]
    A["Adaptive router"] -.->|"Every 250 ms"| B
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef monitor fill:#f3e8ff,stroke:#9333ea,color:#581c87
    class R,A router
    class G,P monitor
    style B fill:#dcfce7,stroke:#15803d,color:#14532d
    style V fill:#fef3c7,stroke:#b45309,color:#78350f
```

Prometheus records experiment measurements independently of the [routing poller](routing-strategies.md). A healthy router endpoint alone does not establish that backend metrics are available.

## Inspect a run in Prometheus

Enter each expression separately in the query view. Generate traffic first so the router creates its labeled series.

| Question | PromQL |
|---|---|
| How many assignments has each backend received since startup? | `lb_requests_total` |
| How many requests per second were assigned over the past minute? | `sum by (backend) (rate(lb_requests_total[1m]))` |
| How many requests are running or waiting on each GPU? | `sum by (backend) (vllm:num_requests_running) + sum by (backend) (vllm:num_requests_waiting)` |
| What fraction of KV cache is in use? | `vllm:kv_cache_usage_perc` |

The first two queries work in either stack. For adaptive routing, confirm both GPU series exist for each required gauge. Router series use backend URLs. The GPU scrape configuration labels backend-1 as `gpu-0` and backend-2 as `gpu-1`.

The router increments `lb_requests_total` on selection, before forwarding. The absolute difference between two counters over a run measures assignment imbalance. Concurrent work requires the running and waiting gauges.

The `lb_request_duration_seconds` histogram measures router handling time after selection. Use Vegeta's per-run latency for client P99. The GPU dashboard's rolling backend P95 panels cover a different window and percentile.

If a query is empty, check the selected time range, target status and [scrape configuration](https://github.com/sonephyo/llm-routing-bench/blob/main/monitoring/prometheus.yml). Inspect the [benchmark output](benchmarking.md) for missing backend measurements before interpreting zero values.

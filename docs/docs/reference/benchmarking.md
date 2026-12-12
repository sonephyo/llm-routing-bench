---
title: Benchmarking
---

Follow [GPU experiment setup](../getting-started/production-mode.md) to start the serving stack and launch one benchmark. Each invocation uses one strategy and experiment ID. Keep other client traffic off the router during measurement because router and vLLM counters include all requests.

## Workload matrix

The [request generator](https://github.com/sonephyo/llm-routing-bench/blob/main/bench/requesthandler.go) sets equal minimum and maximum output lengths and ignores early end-of-sequence tokens.

| Pattern | Scheduled rates and durations | Scheduled requests |
|---|---|---:|
| Uniform | 10 req/s for 100 s | 1,000 |
| Bursty | 2 req/s for 100 s, 20 for 35 s, 2 for 50 s | 1,000 |
| Ramp-up | 1, 4, 7, 10, 13 and 15 req/s for 20 s each | 1,000 |

The harness first runs all 18 fixed combinations of pattern, prompt length (short or long) and output budget (100, 500 or 2,000 tokens). It then runs one mixed workload per pattern, independently sampling a prompt type and token budget for each request.

## How a benchmark run works

One condition combines a routing strategy, a traffic pattern and a workload. Each run produces **one JSON file**, even when the traffic pattern includes several phases.

```mermaid
flowchart TB
    accTitle: Measurement cycle for one benchmark condition
    accDescr: Record baseline counters, repeat traffic phases until all requests finish or time out, then collect final metrics and save one result.
    A("Record baseline<br/>counters") --> B("Send requests<br/>at the scheduled rate")
    B --> C("Wait for responses<br/>or timeouts")
    C -->|"Next phase"| B
    C -->|"After final phase"| D("Read gauges<br/>and check queues")
    D --> E("Wait 3 s, then compute<br/>counter changes")
    E --> F[("Save JSON")]
    classDef measure fill:#f3e8ff,stroke:#9333ea,color:#581c87
    classDef traffic fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef output fill:#fef3c7,stroke:#b45309,color:#78350f
    class A,D,E measure
    class B,C traffic
    class F output
```

### Timing and measurement

The [run loop](https://github.com/sonephyo/llm-routing-bench/blob/main/bench/main.go) waits for outstanding requests before starting the next phase. A bursty workload schedules 185 seconds of arrivals, but long completions can introduce substantial gaps. Inspect dispatch timestamps to measure those gaps.

After the final phase, the harness queries gauges at one-second resolution. It checks running and waiting counts every five seconds while work remains, then waits three seconds for scrape alignment. The drain check can return early if the running gauge is unavailable. There is a 60-second cooldown between conditions within each group, with no extra cooldown at the fixed-to-mixed transition.

## Read a result

Example Compose output is `bench-results/roundrobin/experiment_1/uniform_2000_long.json`. Mixed workloads use the on-disk spelling `heterogenous` and token size `-1`. For host runs, look under `bench/bench-results/`.

| [JSON field](https://github.com/sonephyo/llm-routing-bench/blob/main/bench/jsonparser.go) | Interpretation |
|---|---|
| `metadata` | Strategy, pattern, token budget, prompt type and measurement window |
| `vegeta_metrics` | Request count, success fraction, status codes, errors, throughput and client latency percentiles in nanoseconds |
| `router_metrics` | Changes in assignment counts and handling-duration histograms by backend |
| `backend_metrics` | Optional vLLM counter and histogram changes plus minimum, maximum and mean gauges |
| `raw_requests` | Dispatch time as Unix nanoseconds and end-to-end latency in nanoseconds for each request |

## Validate a batch

Run this Python 3 check from the repository root. Adjust the path to match the strategy and experiment ID. The script checks all 21 expected filenames and prints each P99 in seconds.

```bash
python3 - <<'PY'
import json
from pathlib import Path

root = Path("bench-results/roundrobin/experiment_1")
cases = [f"{n}_{p}" for n in (100, 500, 2000) for p in ("short", "long")]
cases.append("-1_heterogenous")
expected = {f"{pattern}_{case}.json" for pattern in ("uniform", "bursty", "rampup") for case in cases}
actual = {f.name for f in root.glob("*.json")}
if expected != actual:
    raise SystemExit(f"Missing {expected - actual}, unexpected {actual - expected}")
for name in sorted(expected):
    result = json.loads((root / name).read_text())
    m = result["vegeta_metrics"]
    if result["metadata"]["strategy"] != root.parent.name:
        raise SystemExit(f"Strategy mismatch in {name}")
    if m["requests"] != 1000 or m["success"] != 1 or m["errors"]:
        raise SystemExit(f"Review {name} {m['status_codes']} {m['errors']}")
    if not result.get("backend_metrics"):
        raise SystemExit(f"Missing backend metrics in {name}")
    print(name, round(m["latencies"]["99th"] / 1e9, 3))
PY
```

Client success alone cannot establish inference success. For a fixed workload, compare the sum of `vllm_generation_tokens_total` across backends with the request count times the output budget. Investigate discrepancies, missing metrics and timeouts before aggregation.

Report the selected experiment IDs, workload subset and any exclusions. A mean of per-run P99 values gives each run equal weight. A percentile computed from pooled request latencies answers a different question. See [reported results](../research/results.md).

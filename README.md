# llm-routing-bench

**Observability-Aware Routing: Benchmarking Tail Latency in LLM Inference Serving**

A research benchmark that measures how HTTP-level load balancing strategies affect P99 tail latency when serving LLM inference workloads on vLLM. It pairs a custom Go router (implementing five routing strategies) with a factorial benchmark harness driven across token budgets, load patterns, and prompt types, then analyzes the results to characterize when routing choice matters — and when an observability-based strategy actually makes things worse.

Full writeup: [`Observability-Aware-Routing-Benchmark Paper.pdf`](Observability-Aware-Routing-Benchmark%20Paper.pdf) · [`Poster.pdf`](Poster.pdf) · LaTeX source in [`paper/`](paper/)

## Research Summary

**Setup.** Two backend servers, each a single NVIDIA RTX A5500 GPU serving `mistralai/Mistral-7B-v0.1` via vLLM (prefix caching disabled to force a full prefill on every request). A Go router sits in front as the sole entry point, selects a backend per a pluggable strategy, and exports routing metrics to Prometheus. [Vegeta](https://github.com/tsenart/vegeta) drives load; a benchmark harness sweeps a 3D experimental grid: **4 routing strategies × 3 load patterns × 7 token-budget/prompt-type conditions** (100/500/2000 output tokens, short/long/heterogeneous prompts), each replicated 3× — **84 unique conditions, 252 total runs**.

**Key findings:**

- **Observability doesn't automatically help.** Least KV Cache — the strategy with the richest runtime signal — performs *worst* overall, 25.5% worse P99 than Round Robin on average, because the metric is a lagging, load-amplifying signal: by the time a 250ms poll reflects saturation on one backend, dozens of requests have already piled up there.
- **This creates a feedback loop, not just noise.** Least KV Cache drove backend imbalance as high as 592.7 excess in-flight requests on one GPU (a 296× degradation vs. Round Robin's near-perfect 0.0–0.2 imbalance), pushing one backend to 100% KV cache utilization and triggering vLLM sequence preemption, while the other GPU idled.
- **Round Robin is a strong, simple default.** It ties with Least Queue for best P99 (within 0.1–0.2%) across the full grid, needs no Prometheus polling, and guarantees near-perfect load balance by construction.
- **Least Queue is the right incremental upgrade.** It edges out Round Robin by up to 5.3% specifically under heterogeneous, long-prompt, or bursty workloads — where request cost varies enough that request *count* stops being a good proxy for backend load.
- **Strategy choice is load-dependent.** At 100 output tokens, all four strategies converge within 3% of each other; differences only emerge and widen at 500+ tokens under sustained or bursty load.
- **Least KV Cache is also the least reproducible**, with 10–63× higher run-to-run P99 variance than Round Robin under uniform/bursty load — a liability for any latency SLA.

See [`paper/`](paper/) for full methodology, [`analysis/`](analysis/) for the Jupyter notebooks behind these numbers, and the Discussion/Limitations sections of the paper for caveats (two-backend setup, fixed 250ms poll interval, prefix caching disabled).

## Architecture

```
Client/Benchmark Program (Vegeta)
  |
  v
Router (Go, :7999)          <-- pluggable load balancer + Prometheus metrics
  |           |
  v           v
backend-1   backend-2       <-- vLLM servers (Mistral-7B, 1 GPU each) or fake servers in dev mode

Prometheus (:7779 / :7998)  <-- scrapes router + backend /metrics
Grafana    (:7780 / :8000)  <-- dashboards
```

## Routing Strategies

| Strategy | Flag | Description |
|---|---|---|
| Random | `random` | Baseline: uniformly random backend selection |
| Round Robin | `roundrobin` | Cycles through backends; guarantees near-perfect request-count balance |
| Consistent Hashing | `consistenthashing` | FNV-32a hash of request URL maps to a backend on a consistent ring |
| Least Queue | `leastqueue` | Routes to the backend with the lowest `vllm_num_requests_waiting + vllm_num_requests_running`, polled every 250ms |
| Least KV Cache | `leastkvcache` | Routes to the backend with the lowest `vllm:kv_cache_usage_perc`, polled every 250ms |

## Technologies

- **Go** — router (reverse proxy, pluggable strategies, Prometheus instrumentation) and benchmark harness
- **vLLM** — LLM inference/serving engine (PagedAttention), OpenAI-compatible endpoint
- **Mistral-7B-v0.1** — model under test
- **Vegeta** — HTTP load generation library for the benchmark harness
- **Prometheus** — metrics collection (router + vLLM backend scraping) and offline time-series analysis
- **Grafana** — live dashboards
- **Docker / Docker Compose** — orchestration for dev (fake backends) and production (GPU-backed vLLM) stacks
- **Cloudflare Tunnel** — exposes the deployed stack without inbound ports (see `docker-compose.deploy.yml`)
- **Jupyter / pandas** — post-hoc analysis of experiment JSON output (`analysis/`)
- **LaTeX (IEEEtran)** — paper source (`paper/final.tex`)

## Modes

The router supports two modes, set via the `MODE` env var:

- **`server`** — Proxies POST requests to backend `/v1/completions` (production, real vLLM)
- **`local`** — Proxies GET requests to backends (dev/testing with fake servers)

## Quick Start

### Prerequisites

- Docker + Docker Compose
- Copy `.env.example` to `.env` and fill in values

```bash
cp .env.example .env
```

`.env` fields:

```
MODE=server              # or local
LB_STRATEGY=roundrobin   # random | roundrobin | consistenthashing | leastqueue | leastkvcache
```

### Dev Mode (no GPU required)

Uses fake backend servers that return a simple JSON response.

```bash
# Start stack (pass router strategy as make variable)
make local-up router=roundrobin

# Stop stack
make local-down
```

Dev ports:

| Service | Port |
|---|---|
| Backend 1 | 7777 |
| Backend 2 | 7778 |
| Router | 7999 |
| Prometheus | 7998 |
| Grafana | 8000 |

### Production Mode (NVIDIA GPU required)

Runs two vLLM instances serving `mistralai/Mistral-7B-v0.1`, each pinned to a separate GPU.

```bash
make server-up router=roundrobin

make server-down
```

Production ports:

| Service | Port |
|---|---|
| Router | 7999 |
| Prometheus | 7779 |
| Grafana | 7780 |

### Health Check

```bash
make health
```

## Benchmarking

The `bench/` tool sends concurrent requests to the router and reports latency percentiles across the token-budget/load-pattern/prompt-type experimental grid described in the paper.

```bash
cd bench && go run . 
# or via Makefile:
make run-bench
```

Output includes p50, p95, p99 latency, throughput (req/s), per-backend request counts, and a structured JSON result file per run (see [`paper/final.tex`](paper/final.tex) §Result Collection for the full schema).

## Metrics

The router exposes Prometheus metrics at `:7999/metrics`.

| Metric | Type | Description |
|---|---|---|
| `lb_requests_total` | Counter | Total requests routed, labeled by backend |
| `lb_request_duration_seconds` | Histogram | Request latency, labeled by backend |

Backend vLLM metrics consumed by the workload-aware strategies (`num_requests_waiting`, `num_requests_running`, `kv_cache_usage_perc`) are scraped every 250ms by the router's background polling loop and cached for the routing hot path.

## Repository Layout

| Path | Contents |
|---|---|
| `router/` | Go router: load balancer strategies, backend scraper, rate limiting, Prometheus metrics |
| `bench/` | Benchmark harness: load generation, result parsing/compilation |
| `analysis/` | Jupyter notebooks used to produce the paper's figures and tables |
| `paper/` | LaTeX source for the research paper |
| `docs/` | Docusaurus site (includes research notes under `docs/docs/research/`) |
| `monitoring/` | Prometheus/Grafana configuration |

## Makefile Reference

| Target | Description |
|---|---|
| `make server-up router=<strategy>` | Build and start production stack |
| `make server-down` | Stop production stack |
| `make local-up router=<strategy>` | Build and start dev stack |
| `make local-down` | Stop dev stack |
| `make health` | Check health of all services |
| `make local-test` | Send test requests directly to backends |
| `make run-bench` | Run the benchmark harness |
| `make logs` | Follow Docker Compose logs |
| `make docs` | Run the Docusaurus documentation site locally |

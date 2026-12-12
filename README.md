# llm-routing-bench

**Observability-Aware Routing: Benchmarking Tail Latency in LLM Inference Serving**

Can a router reduce the slowest LLM response times by checking how busy each GPU is? This project compares four routing strategies using a Go HTTP router, two vLLM replicas, and a [Vegeta](https://github.com/tsenart/vegeta) load generator.

**Round Robin and Least Queue finished within 0.2% of each other on average.** Routing to the replica with the lowest key-value (KV) cache utilization increased mean P99 latency by 25.5% relative to Round Robin. The gap depended heavily on how many tokens each request generated.

[Research paper (PDF)](Observability-Aware-Routing-Benchmark%20Paper.pdf) · [Poster (PDF)](Poster.pdf) · [Try the router without GPUs](#try-the-router-without-gpus)

## Results

P99 is the time by which 99% of requests have completed. The paper reports the **mean of the per-run P99 values** across the workload grid (Table I). Lower is better.

| Strategy | Mean P99 | Change from Round Robin |
|---|---:|---:|
| Least Queue | 468.6 s | −0.1% |
| Round Robin | 469.2 s | Baseline |
| Random | 481.2 s | +2.6% |
| Least KV Cache | 589.0 s | +25.5% |

The overall averages hide large differences between workloads.

- **Output length mattered most.** At 100 output tokens, mean P99 ranged from 2.54 to 2.60 seconds across all four strategies. At 2,000 tokens, Round Robin averaged 1,331.8 seconds and Least KV Cache averaged 1,685.6 seconds (Table II).
- **Least Queue helped in some workloads.** It reduced P99 by up to 5.3% relative to Round Robin in selected long or mixed prompt workloads under ramp-up or bursty traffic. Most comparisons were within 0.5% (Figure 8).
- **Least KV Cache was less consistent across runs.** With uniform traffic and fixed 2,000-token workloads, the standard deviation of P99 across three repetitions was 71.3 seconds for Least KV Cache and 1.1 seconds for Round Robin (Table V).

### Why did Least KV Cache struggle?

The router can send several requests to the same replica before the next 250 ms poll. KV cache utilization measures memory already in use, so a replica can appear to have spare capacity while work is queuing. When the next snapshot favors the other replica, traffic can swing back the other way.

With uniform traffic, long prompts, and 2,000 output tokens, the time-averaged absolute difference in in-flight requests between replicas was **592.7 for Least KV Cache and 0.0 for Round Robin** (Table IV). The paper links this imbalance to cache saturation and vLLM sequence preemption. The measurements cannot separate the latency cost of preemption from the cost of uneven routing.

## Experiment design

Each replica served `mistralai/Mistral-7B-v0.1` on its own NVIDIA RTX A5500 GPU. Prefix caching was disabled so every request incurred the full prompt processing cost.

| Load pattern | Scheduled request rate |
|---|---|
| Uniform | 10 requests/s for 100 s |
| Bursty | 2 requests/s for 100 s, then 20 for 35 s, then 2 for 50 s |
| Ramp-up | 1, 4, 7, 10, 13, and 15 requests/s for 20 s each |

Each pattern used seven workloads. Six paired a fixed output budget (100, 500, or 2,000 tokens) with either a short prompt or a long passage sized to roughly 60% of the output budget in tokens. The seventh sampled uniformly from those six combinations for each request. The [request generator](bench/requesthandler.go) sets equal minimum and maximum output lengths and ignores early end-of-sequence tokens.

**4 strategies × 3 traffic patterns × 7 workloads = 84 conditions.** Three repetitions per condition produced 252 runs. One invocation of the benchmark covers 21 conditions for one strategy and one repetition.

The study used one model, two identical GPUs, and a fixed polling interval. Larger pools, different hardware, other polling intervals, and workloads that benefit from prefix caching remain open questions. See Section VI of the paper for limitations.

## How routing works

```text
Vegeta → Go router (:7999) ┬→ vLLM replica 1
                           └→ vLLM replica 2
```

The [HTTP handler](router/main.go) calls a shared [Router interface](router/loadbalancer/loadbalancer.go) to select a backend. In server mode it forwards the POST body to the selected replica's `/v1/completions` endpoint and wraps the response with the backend address.

| Strategy | `LB_STRATEGY` | Selection rule |
|---|---|---|
| Round Robin | `roundrobin` | Cycle through replicas using a mutex-protected counter. |
| Random | `random` | Choose a replica uniformly at random. |
| Least Queue | `leastqueue` | Minimize the sum of `vllm:num_requests_running` and `vllm:num_requests_waiting`. |
| Least KV Cache | `leastkvcache` | Minimize `vllm:kv_cache_usage_perc`. |

The router also implements [consistent hashing](router/loadbalancer/consistenthashing/consistenthashing.go) (`consistenthashing`). It hashes the request URL. Because every benchmark request uses the same URL, all requests would map to one replica. The study excluded this fifth strategy.

Two separate processes collect metrics.

- **Routing decisions** use a cached snapshot. Least Queue and Least KV Cache [poll each backend directly](router/scraper/scraper.go) at a target interval of 250 ms. Incoming requests read the snapshot without waiting for network calls.
- **Experiment measurements** come from Vegeta and Prometheus. [Prometheus](monitoring/prometheus.yml) scrapes the router and both replicas every second. The router exposes `lb_requests_total` and `lb_request_duration_seconds` by backend at `/metrics`. The [benchmark harness](bench/main.go) records client latency, counter and histogram changes, and gauge summaries over the run.

## Try the router without GPUs

Install Docker with Docker Compose. From the repository root, copy the template if you don't already have a local configuration.

```bash
cp .env.example .env
```

Set these values in `.env`.

```dotenv
MODE=local
LB_STRATEGY=roundrobin
```

```bash
make local-up
curl http://localhost:7999/
curl http://localhost:7999/
curl http://localhost:7999/metrics
make local-down
```

Look for alternating backend addresses in the two responses. The [fake servers](router/dev/fakeserver/main.go) return static JSON. This demo uses GET requests and provides no vLLM metrics for the two adaptive strategies. The inference benchmark requires server mode.

## Run the GPU benchmark

The [GPU Compose stack](docker-compose.yml) uses NVIDIA devices 0 and 1 and mounts the model cache from `/tmp/mistral-cache`. Follow the [model setup instructions](docs/docs/getting-started/production-mode.md) first.

Update `.env` with the strategy and a unique experiment ID for each repetition. Add `UID` and `GID` using the numeric values from `id -u` and `id -g` so the benchmark container can write results.

```dotenv
MODE=server
LB_STRATEGY=roundrobin
EXPERIMENT_ID=1
```

**`make server-up` starts the benchmark automatically.** To inspect the stack before generating load, start only the serving and monitoring services.

```bash
mkdir -p bench-results
docker compose up -d --build router prometheus grafana
make health
```

Once the completion request succeeds, run the benchmark and stop the stack after it finishes.

```bash
docker compose run --rm --build bench
make server-down
```

Compose writes one JSON file per condition under `bench-results/<strategy>/experiment_<id>/`. Reusing the same strategy and ID overwrites matching files. The [result schema](bench/jsonparser.go) includes run metadata, Vegeta metrics, router and backend measurements, and individual request timestamps and latencies.

Alternatively, with the serving and monitoring services running, use `make run-bench` to run the harness on the host with Go (see [go.mod](go.mod)). It writes to `bench/bench-results/`. Keep the router and harness on the same `LB_STRATEGY` in `.env` so the saved labels match the active strategy.

## Service ports

| Service | Local demo | GPU stack |
|---|---:|---:|
| Router | 7999 | 7999 |
| Prometheus | 7998 | 7779 |
| Grafana | 8000 | 7780 |
| Backends | 7777, 7778 | Internal only |

## Repository layout

| Path | Contents |
|---|---|
| [router/](router/) | HTTP handler, routing strategies, backend polling, and metrics |
| [router/dev/](router/dev/) | Fake servers and local monitoring configuration |
| [bench/](bench/) | Workload generation, measurement, and JSON output |
| [monitoring/](monitoring/) | Prometheus configuration and Grafana dashboards for the GPU stack |
| [utils/run-experiment.sh](utils/run-experiment.sh) | Batch script used to cycle through strategies and repetitions. It rewrites `../.env` and contains machine-specific user and group IDs. |
| [demo/](demo/) | Example requests and load scripts |
| [docs/](docs/) | Docusaurus site and research notes |

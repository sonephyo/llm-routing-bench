# llm-routing-bench

**Observability-Aware Routing: Benchmarking Tail Latency in LLM Inference Serving**

**[Documentation website](https://sonephyo.github.io/llm-routing-bench/docs/intro)** · [Research paper (PDF)](Observability-Aware-Routing-Benchmark%20Paper.pdf) · [Poster (PDF)](Poster.pdf) · [Try the router without GPUs](#try-the-router-without-gpus)

This study investigates whether routing requests according to queue depth or key-value (KV) cache utilization reduces 99th-percentile (P99) response time in distributed large language model (LLM) inference.

The benchmark compares Round Robin, Random, Least Queue, and Least KV Cache using a Go HTTP router and two vLLM replicas on SUNY Oswego’s Indigo server. [Vegeta](https://github.com/tsenart/vegeta) generates requests with varying prompt lengths, output token budgets, and arrival patterns.

The documentation website includes step-by-step setup instructions, routing diagrams, benchmark validation checks and monitoring queries.

## Contents

- [Research motivation](#research-motivation) · [Experiment design](#experiment-design) · [Results](#results)
- [Architecture](#architecture) · [How routing works](#how-routing-works)
- [Prerequisites](#prerequisites) · [Local demo](#try-the-router-without-gpus) · [GPU benchmark](#run-the-gpu-benchmark) · [Service ports](#service-ports)
- [Developer commands](#developer-commands) · [Repository layout](#repository-layout) · [Future work and contributions](#future-work-and-contributions) · [Acknowledgements](#acknowledgements) · [Resources](#resources) · [License](#license)

## Research motivation

This project grew out of a question about performance in distributed AI systems. How does the choice of replica affect the time a user waits for a response? In LLM serving, two replicas can receive the same number of requests yet face different amounts of work. A longer prompt requires more initial processing, and a longer response requires more generation steps.

Queue depth and KV cache utilization offer two ways to estimate replica load. Both measurements can become stale as requests arrive between observations. The study examines when these signals help a router reduce tail latency compared with strategies that select replicas without observing their load.

## Experiment design

Each replica served `mistralai/Mistral-7B-v0.1` on its own NVIDIA RTX A5500 GPU. Prefix caching was disabled so every request incurred the full prompt processing cost.

| Load pattern | Scheduled request rate |
|---|---|
| Uniform | 10 requests/s for 100 s |
| Bursty | 2 requests/s for 100 s, then 20 for 35 s, then 2 for 50 s |
| Ramp-up | 1, 4, 7, 10, 13, and 15 requests/s for 20 s each |

Each pattern schedules 1,000 requests. For bursty and ramp-up traffic, the [load generator](bench/requesthandler.go) waits for outstanding responses from each phase before starting the next. The elapsed time can therefore exceed the sum of the scheduled durations.

Each pattern used seven workloads. Six paired a fixed output budget (100, 500, or 2,000 tokens) with either a short prompt or a long passage sized to roughly 60% of the output budget in tokens. The seventh sampled uniformly from those six combinations for each request. The [request generator](bench/requesthandler.go) sets equal minimum and maximum output lengths and ignores early end-of-sequence tokens.

**4 strategies × 3 traffic patterns × 7 workloads = 84 conditions.** Three repetitions per condition produced 252 runs. One invocation of the benchmark covers 21 conditions for one strategy and one repetition.

## Results

P99 is the time by which 99% of requests have completed. Table I of the paper reports the following **means of per-run P99 values**. Lower is better.

| Strategy | Mean P99 | Change from Round Robin |
|---|---:|---:|
| Least Queue | 468.6 s | −0.1% |
| Round Robin | 469.2 s | Baseline |
| Random | 481.2 s | +2.6% |
| Least KV Cache | 589.0 s | +25.5% |

The Table I values match the 18 fixed workloads per strategy in experiment 3. They should be distinguished from an average over all 252 runs. One Least KV Cache run in that batch recorded 217 client timeouts out of 1,000 requests.

The averages hide large differences between workloads.

- **Output length mattered most.** At 100 output tokens, mean P99 ranged from 2.54 to 2.60 seconds across all four strategies. At 2,000 tokens, Round Robin averaged 1,331.8 seconds and Least KV Cache averaged 1,685.6 seconds (Table II).
- **Least Queue helped in some workloads.** It reduced P99 by up to 5.3% relative to Round Robin in selected long or mixed prompt workloads under ramp-up or bursty traffic. Most comparisons were within 0.5% (Figure 8).
- **Least KV Cache was less consistent across runs.** With uniform traffic, short prompts and 2,000 output tokens, the standard deviation of P99 across three repetitions was 71.3 seconds for Least KV Cache and 1.1 seconds for Round Robin (Table V).

### Why did Least KV Cache struggle?

The router can send several requests to the same replica before the next 250 ms poll. KV cache utilization measures memory already in use, so a replica can appear to have spare capacity while work is queuing. When the next snapshot favors the other replica, traffic can swing back the other way.

With uniform traffic, long prompts, and 2,000 output tokens, the mean absolute difference in requests assigned to the two replicas was **592.7 for Least KV Cache and 0.0 for Round Robin** (Table IV). The paper links this imbalance to cache saturation and vLLM sequence preemption. The measurements cannot separate the latency cost of preemption from the cost of uneven routing.

## Architecture

Both environments use the same Go router. Solid arrows show requests and file writes. Dotted arrows point from a monitoring client to the service it queries.

### Local development

The [development stack](docker-compose.dev.yml) runs two lightweight HTTP servers. Each returns the same JSON body, so the router includes the selected backend address in its reply.

```mermaid
flowchart LR
    C["curl"] -->|"GET /"| R["Go router<br/>localhost:7999"]
    R --> A["backend-1:8000<br/>Fake server"]
    R --> B["backend-2:8000<br/>Fake server"]
    G["Grafana"] -.-> P["Prometheus"]
    P -.->|"GET /metrics every 1 s"| R
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef backend fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef monitor fill:#f3e8ff,stroke:#9333ea,color:#581c87
    class R router
    class A,B backend
    class P,G monitor
```

### Indigo GPU experiments

The [GPU stack](docker-compose.yml) runs Vegeta inside the Compose network. Each request goes to one vLLM replica. The benchmark combines client timings with Prometheus measurements and writes one JSON file per condition.

```mermaid
flowchart TB
    V["Vegeta benchmark"] -->|"POST /"| R["Go router<br/>router:7999"]
    R -->|"POST /v1/completions"| A["backend-1:8000<br/>vLLM · GPU 0"]
    R -->|"POST /v1/completions"| B["backend-2:8000<br/>vLLM · GPU 1"]
    V --> F[("bench-results/")]
    V -.->|"Query run metrics"| P["Prometheus<br/>1 s scrape interval"]
    G["Grafana"] -.-> P
    P -.-> R
    P -.-> A
    P -.-> B
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef backend fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef monitor fill:#f3e8ff,stroke:#9333ea,color:#581c87
    classDef data fill:#fef3c7,stroke:#b45309,color:#78350f
    class R router
    class A,B backend
    class P,G monitor
    class V,F data
```

## How routing works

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

## Prerequisites

| Environment | Requirements |
|---|---|
| Both Compose stacks | Git for cloning, Docker with Compose v2 supporting `up --wait`, Make, curl and grep |
| Local demo | No GPU, model weights or host Go installation required |
| GPU benchmark | Two NVIDIA GPUs available as devices 0 and 1, compatible drivers, NVIDIA Container Toolkit configured for Docker, Python 3 with `venv` for model download, and access to [Mistral-7B-v0.1](https://huggingface.co/mistralai/Mistral-7B-v0.1) |
| Optional host benchmark | Go 1.25.7 or later, as specified in [go.mod](go.mod) |

For a fresh checkout, run the following commands. If you already have a working copy, run subsequent commands from the repository root and preserve any existing `.env`.

```bash
git clone https://github.com/sonephyo/llm-routing-bench.git
cd llm-routing-bench
cp .env.example .env
```

## Try the router without GPUs

Set the following values in `.env`. The local demo uses Round Robin because the [fake servers](router/dev/fakeserver/main.go) expose no vLLM gauges.

```dotenv
MODE=local
LB_STRATEGY=roundrobin
```

Start the stack, wait for the router to respond, then send two requests.

```bash
make local-up
curl -fsS --retry 10 --retry-connrefused --retry-delay 1 http://localhost:7999/metrics > /dev/null
curl -sS http://localhost:7999/
curl -sS http://localhost:7999/
```

On a fresh router with no other traffic, the first two replies should look like this. The `response` field contains the backend JSON encoded as a string.

```json
{"message":"Selected Port Number: http://backend-1:8000","status":"OK","response":"{\"message\":\"Hello World\",\"status\":\"status\"}\n"}
```

```json
{"message":"Selected Port Number: http://backend-2:8000","status":"OK","response":"{\"message\":\"Hello World\",\"status\":\"status\"}\n"}
```

Check `lb_requests_total` for one assignment per backend, then stop the local stack before switching to GPU mode.

```bash
curl -sS http://localhost:7999/metrics | grep '^lb_requests_total'
make local-down
```

## Run the GPU benchmark

### Prepare the model

On the GPU host, download the weights into the directory mounted by both replicas. If the model requires authentication, grant the account access and supply its token to the download process through `HF_TOKEN`.

```bash
mkdir -p /tmp/mistral-cache bench-results
python3 -m venv /tmp/llm-routing-download
/tmp/llm-routing-download/bin/python -m pip install huggingface_hub
HF_HOME=/tmp/mistral-cache /tmp/llm-routing-download/bin/python -c 'from huggingface_hub import snapshot_download; snapshot_download("mistralai/Mistral-7B-v0.1")'
id -u
id -g
```

### Configure and run one repetition

Set these fields in `.env`. Replace the example `UID` and `GID` with the two numbers printed above so the benchmark can write to the host's `bench-results/` directory.

```dotenv
MODE=server
LB_STRATEGY=roundrobin
EXPERIMENT_ID=1
UID=1000
GID=1000
```

**`make server-up` starts the benchmark automatically.** To inspect the stack before generating load, start only the serving and monitoring services.

```bash
mkdir -p bench-results
docker compose up --wait --build router prometheus grafana
make health
```

Check that the nested `response` contains a generated completion. The router can report `OK` even when vLLM returns an error. After confirming inference works, run the benchmark in the foreground and stop the stack when it finishes.

```bash
docker compose run --rm --build bench
make server-down
```

Compose writes one JSON file per condition under `bench-results/<strategy>/experiment_<id>/`. Reusing the same strategy and ID overwrites matching files. The [result schema](bench/jsonparser.go) includes run metadata, Vegeta metrics, router and backend measurements, and individual request timestamps and latencies.

Alternatively, with the serving and monitoring services running, use `make run-bench` to run the harness on the host with Go (see [go.mod](go.mod)). It writes to `bench/bench-results/`. Keep the router and harness on the same `LB_STRATEGY` in `.env` so the saved labels match the active strategy.

### Repeat the experiment

Run the same procedure for `roundrobin`, `random`, `leastqueue` and `leastkvcache`, using three distinct experiment IDs per strategy. Twelve invocations should produce 252 JSON files. For each invocation, check for 21 files and inspect `vegeta_metrics.requests`, `vegeta_metrics.success` and `vegeta_metrics.errors` before aggregating results.

The repository excludes raw runs from version control. To support independent comparisons, record the Git commit, GPU and driver versions, container image digests, model revision and configuration with each batch. The Compose file uses floating image tags, and mixed workloads sample requests independently, so exact replay of the original runs is limited.

Follow the [analysis guide](analysis/README.md) to check the 252 runs and regenerate the figures. To compare strategies without downloading any data, open the [P99 latency heatmap](analysis/figures/fig8_summary_pct_clean.png).

## Service ports

| Service | Local demo | GPU stack |
|---|---:|---:|
| Router | 7999 | 7999 |
| Prometheus | 7998 | 7779 |
| Grafana | 8000 | 7780 |
| Backends | 7777, 7778 | Internal only |

## Developer commands

Run Make and Go commands from the repository root. See the [Makefile and configuration reference](docs/docs/reference/makefile-reference.md) for environment variables and strategy overrides.

| Command | Purpose |
|---|---|
| `make local-up` | Start the fake backends, router and monitoring services with `MODE=local`. |
| `make local-test` | Send requests to both fake backends and then through the router. |
| `make local-down` | Stop the local stack. |
| `make server-up` | Start the GPU stack with `MODE=server`. **This also starts the benchmark.** |
| `make health` | Send a completion request through the GPU router. Inspect the nested response for errors. |
| `make logs` | Follow GPU stack logs. For local logs, use `docker compose -f docker-compose.dev.yml logs -f`. |
| `make run-bench` | Launch a separate benchmark from the host against a running GPU stack. Avoid overlapping runs. |
| `make server-down` | Stop the GPU stack after the benchmark finishes. |
| `go test ./...` | Compile all Go packages and run available tests. |
| `go vet ./...` | Check Go packages for common programming errors. |

### Documentation website

Use Node.js 20 or later and npm. From the repository root, run `cd docs`, then use the commands below.

| Command | Purpose |
|---|---|
| `npm ci` | Install dependencies from the lockfile before the first preview or after a lockfile change. |
| `npm start` | Start the development server. From the repository root, `make docs` runs the same command. |
| `npm run typecheck` | Check the site's TypeScript files. |
| `npm run build` | Generate the static site in `docs/build/` and check internal links. |
| `npm run serve` | Preview the production build locally. |

## Repository layout

| Path | Responsibility |
|---|---|
| [router/main.go](router/main.go) | Select the configured strategy and forward HTTP requests |
| [router/loadbalancer/](router/loadbalancer/) | Define the routing interface and implement the five strategies |
| [router/scraper/](router/scraper/) and [router/metrics/](router/metrics/) | Read vLLM gauges and expose router counters and latency histograms |
| [router/dev/](router/dev/) | Provide fake servers and local monitoring configuration |
| [bench/](bench/) | Generate workloads, query Prometheus and serialize results |
| [analysis/](analysis/README.md) | Check benchmark results and compare routing strategies in Jupyter |
| [monitoring/](monitoring/) | Configure Prometheus and Grafana for the GPU stack |
| [demo/](demo/) | Provide example requests and load scripts |
| [utils/run-experiment.sh](utils/run-experiment.sh) | Automate batches on the original host. Review before use because it overwrites `../.env` and hardcodes user and group IDs. |
| [docs/](docs/) | Maintain the Docusaurus site and research notes |

## Future work and contributions

The study used one model, two identical GPUs, a fixed polling interval and disabled prefix caching. Future experiments could vary the replica count and polling interval, replay identical request sequences across strategies and measure the effect of shared prompt prefixes. Section VI of the paper discusses the limitations.

Contributions can include new workloads, routing strategies and replication reports. To add a strategy, implement the [Router interface](router/loadbalancer/loadbalancer.go) and register it in [router/main.go](router/main.go). See the [contribution guidelines](docs/docs/contributing.md) for issue reporting and pull requests.

## Acknowledgements

I thank Douglas Lea for supervising this research and SUNY Oswego for providing access to the Indigo server used for the experiments.

## Resources

- [Research paper](Observability-Aware-Routing-Benchmark%20Paper.pdf) and [poster](Poster.pdf)
- [Related work on inference serving and routing](docs/docs/research/related-work.md)
- [vLLM](https://github.com/vllm-project/vllm) and [Vegeta](https://github.com/tsenart/vegeta)
- [Prometheus](https://prometheus.io/) and [Grafana](https://grafana.com/)

## License

The repository is distributed under the [MIT License](LICENSE).

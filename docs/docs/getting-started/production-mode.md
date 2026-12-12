---
title: GPU experiment setup
---

The original experiments ran on SUNY Oswego’s Indigo server with two NVIDIA RTX A5500 GPUs. You can use another host that meets the [prerequisites](prerequisites.md). Run the commands on that host from the repository root. All localhost addresses refer to that machine.

The [GPU Compose file](https://github.com/sonephyo/llm-routing-bench/blob/main/docker-compose.yml) assigns device 0 to backend-1 and device 1 to backend-2. Each serves Mistral-7B-v0.1 with prefix caching disabled. Both use the same host model cache.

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

## Check the host

Stop any local demo first. Verify that devices 0 and 1 are visible and available for the experiment.

```bash
nvidia-smi -L
docker info
```


## Prepare the model

On the GPU host, download the weights into the directory mounted by both replicas. If the model requires authentication, grant the account access and supply its token to the download process through `HF_TOKEN`.

```bash
mkdir -p /tmp/mistral-cache bench-results
python3 -m venv /tmp/llm-routing-download
/tmp/llm-routing-download/bin/python -m pip install huggingface_hub
HF_HOME=/tmp/mistral-cache /tmp/llm-routing-download/bin/python -c 'from huggingface_hub import snapshot_download; snapshot_download("mistralai/Mistral-7B-v0.1")'
id -u
id -g
```

## Configure and run one repetition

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
docker compose ps
make health
```

If startup fails, inspect `docker compose logs --tail=100 backend-1 backend-2 router` for device, model or cache errors. Check that the nested `response` contains a generated completion. The router can report `OK` even when vLLM returns an error. After confirming inference works, run the benchmark in the foreground and stop the stack when it finishes.

```bash
docker compose run --rm --build bench
make server-down
```

Compose writes one JSON file per condition under `bench-results/<strategy>/experiment_<id>/`. Reusing the same strategy and ID overwrites matching files. The [result schema](https://github.com/sonephyo/llm-routing-bench/blob/main/bench/jsonparser.go) includes run metadata, Vegeta metrics, router and backend measurements, and individual request timestamps and latencies.

Alternatively, with the serving and monitoring services running, use `make run-bench` to run the harness on the host with Go (see [go.mod](https://github.com/sonephyo/llm-routing-bench/blob/main/go.mod)). It writes to `bench/bench-results/`. Keep the router and harness on the same `LB_STRATEGY` in `.env` so the saved labels match the active strategy.

## Repeat the experiment

Run the same procedure for `roundrobin`, `random`, `leastqueue` and `leastkvcache`, using three distinct experiment IDs per strategy. Twelve invocations should produce 252 JSON files. For each invocation, check for 21 files and inspect `vegeta_metrics.requests`, `vegeta_metrics.success` and `vegeta_metrics.errors` before aggregating results.

The repository excludes raw runs from version control. To support independent comparisons, record the Git commit, GPU and driver versions, container image digests, model revision and configuration with each batch. The Compose file uses floating image tags, and mixed workloads sample requests independently, so exact replay of the original runs is limited.

Use the [result checks](../reference/benchmarking.md#validate-a-batch) after each invocation. The [monitoring guide](../reference/metrics.md) explains how to check scrape targets and inspect queue depth while a run is active.

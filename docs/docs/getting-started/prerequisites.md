---
title: Prerequisites
---

| Environment | Requirements |
|---|---|
| Both Compose stacks | Git for cloning, Docker with Compose v2 supporting `up --wait`, Make, curl and grep |
| Local demo | No GPU, model weights or host Go installation required |
| GPU benchmark | Two NVIDIA GPUs available as devices 0 and 1, compatible drivers, NVIDIA Container Toolkit configured for Docker, Python 3 with `venv` for model download, and access to [Mistral-7B-v0.1](https://huggingface.co/mistralai/Mistral-7B-v0.1) |
| Optional host benchmark | Go 1.25.7 or later, as specified in [go.mod](https://github.com/sonephyo/llm-routing-bench/blob/main/go.mod) |

For a fresh checkout, run the following commands. If you already have a working copy, run subsequent commands from the repository root and preserve any existing `.env`.

```bash
git clone https://github.com/sonephyo/llm-routing-bench.git
cd llm-routing-bench
cp .env.example .env
```

## Verify the environment

Run these commands in the repository root. Docker must be running and accessible to the current user.

```bash
docker info
docker compose version
make --version
curl --version
```

Compose reads `.env` from the project directory. Set `MODE` and `LB_STRATEGY` before starting services. The [configuration reference](../reference/makefile-reference.md) describes the remaining variables.

## Service ports

| Service | Local demo | GPU stack |
|---|---:|---:|
| Router | 7999 | 7999 |
| Prometheus | 7998 | 7779 |
| Grafana | 8000 | 7780 |
| Backends | 7777, 7778 | Internal only |

Both stacks publish port 7999. Stop the active stack before switching modes. Use [local development](dev-mode.md) for routing checks or [GPU experiment setup](production-mode.md) for inference measurements.

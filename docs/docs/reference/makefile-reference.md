---
title: Makefile and configuration
---

Run [Makefile](https://github.com/sonephyo/llm-routing-bench/blob/main/Makefile) targets from the repository root. Use the [prerequisites](../getting-started/prerequisites.md) to prepare `.env`. The stack and `MODE` must agree.

## Commands

| Target | Behavior |
|---|---|
| `make local-up` | Build and start the local stack with fake backends. Set `MODE=local`. |
| `make local-test` | POST directly to each fake server, then GET through the router. |
| `make local-down` | Stop and remove the local containers. |
| `make server-up` | Build and start the GPU stack, **including the benchmark**. Set `MODE=server`. |
| `make health` | Send a 150-token maximum completion request through the server-mode router. Check the response body. |
| `make logs` | Follow logs for the default GPU Compose configuration. |
| `make run-bench` | Run the Go harness on the host against an existing serving stack. |
| `make server-down` | Stop and remove the GPU containers. Wait for the benchmark to finish first. |
| `make docs` | Start the Docusaurus development server after installing dependencies in `docs/`. |

For local logs use `docker compose -f docker-compose.dev.yml logs -f`. To inspect the GPU stack before generating load, follow the [staged startup](../getting-started/production-mode.md#configure-and-run-one-repetition).

## Configuration

| Variable | Value and scope |
|---|---|
| `MODE` | `local` accepts GET requests. `server` accepts POST requests. Set explicitly. |
| `LB_STRATEGY` | Choose `roundrobin`, `random`, `leastqueue`, `leastkvcache` or `consistenthashing`. See [strategy requirements](routing-strategies.md). |
| `EXPERIMENT_ID` | Required for the benchmark. Select a new ID for each repetition of a strategy to avoid overwriting files. |
| `UID` and `GID` | Add numeric values from `id -u` and `id -g` to `.env` for the benchmark container. |
| `ROUTER_URL` | Compose sets `http://router:7999`. The host harness defaults to `http://localhost:7999`. |
| `PROMETHEUS_ADDR` | Compose sets `http://prometheus:9090`. The host harness defaults to port 7779 in server mode and 7998 in local mode. |

For a temporary change, `make local-up router=random` overrides the strategy at startup. The host harness reads `LB_STRATEGY`, `MODE` and `EXPERIMENT_ID` from the root `.env` before checking process variables. Keep those values aligned with the running router. To change host endpoints, export `ROUTER_URL` and `PROMETHEUS_ADDR` in the shell.

The Cloudflare tunnel token in the template applies only to the separate deployment configuration. Leave it blank for both research stacks.

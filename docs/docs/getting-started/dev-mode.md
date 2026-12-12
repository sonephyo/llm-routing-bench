---
title: Local development
---

Complete the [prerequisites](prerequisites.md) first. From the repository root, use the [local Compose file](https://github.com/sonephyo/llm-routing-bench/blob/main/docker-compose.dev.yml) to check request forwarding and assignment counts.

```mermaid
flowchart TB
    C["curl"] -->|"GET /"| R["Go router<br/>localhost:7999"]
    R --> A["backend-1:8000<br/>Fake server"]
    R --> B["backend-2:8000<br/>Fake server"]
    G["Grafana"] -.-> P["Prometheus"]
    P -.->|"Every 1 s"| R
    classDef router fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef backend fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef monitor fill:#f3e8ff,stroke:#9333ea,color:#581c87
    class R router
    class A,B backend
    class P,G monitor
```

## Start the router and verify rotation


Set the following values in `.env`. The local demo uses Round Robin because the [fake servers](https://github.com/sonephyo/llm-routing-bench/blob/main/router/dev/fakeserver/main.go) expose no vLLM gauges.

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

## Inspect and stop the stack

Check `lb_requests_total` for one assignment per backend, then stop the local stack before switching to GPU mode.

```bash
curl -sS http://localhost:7999/metrics | grep '^lb_requests_total'
```

While the stack is running, open [Grafana](http://localhost:8000) and select **Load Balancer & Go Runtime Metrics**. If the requests fail, inspect the containers and their logs before shutting down.

```bash
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml logs --tail=30 router backend-1 backend-2
make local-down
```

To test another strategy, repeat the steps with `random` or `consistenthashing`. Random may choose the same backend twice. Consistent hashing sends repeated requests for the same URL to one backend. See [routing strategies](../reference/routing-strategies.md) for the differences.

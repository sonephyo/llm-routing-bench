---
title: Contributing
sidebar_position: 99
---

Contributions are welcome — whether that's reporting a bug, suggesting a new routing strategy, or submitting a pull request.

## Reporting Issues

If you run into a bug or have a feature request, open an issue on GitHub:

[github.com/sonephyo/llm-routing-bench/issues](https://github.com/sonephyo/llm-routing-bench/issues)

Please include:
- What you were trying to do
- What happened vs. what you expected
- Relevant logs or error output
- Your OS, Docker version, and GPU setup (if applicable)

## Submitting a Pull Request

1. Fork the repository on GitHub
2. Create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. Make your changes and commit them
4. Push your branch and open a pull request against `main`
5. Describe what your PR does and why in the PR description

## Ideas for Contributions

- New load balancing strategies (implement the `loadbalancer.Router` interface in Go)
- Additional benchmark scripts
- Documentation improvements
- Bug fixes

## Extend a routing strategy

1. Add a package under [router/loadbalancer](https://github.com/sonephyo/llm-routing-bench/tree/main/router/loadbalancer) that implements `Route(*http.Request) *backend.Backend`.
2. Register the constructor in [router/main.go](https://github.com/sonephyo/llm-routing-bench/blob/main/router/main.go). Document the configuration name, observed signals, tie handling and failure behavior in the [strategy reference](reference/routing-strategies.md).
3. Test selection with known backend states. Use the [local demo](getting-started/dev-mode.md) for forwarding checks. Adaptive strategies require a source of vLLM metrics.
4. Run the following checks from the repository root with Go installed. Packages reporting `[no test files]` receive compilation coverage only.

```bash
go test ./...
go vet ./...
```

## Report a replication

Include the Git commit, model revision, container image digests, GPU model, driver version, polling interval, strategy, experiment IDs and workload selection. Describe failed requests and exclusions. Attach a summary from the [batch checks](reference/benchmarking.md#validate-a-batch) and explain how you aggregated P99.

## Preview documentation changes

Use Node.js 20 or later and npm. Run these commands from the repository root, then open the URL printed by Docusaurus.

```bash
cd docs
npm ci
npm run typecheck
npm run build
npm start
```

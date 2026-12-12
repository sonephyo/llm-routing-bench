---
title: Results & Analysis
sidebar_position: 4
---

The results below summarize the paper's measurements on two RTX A5500 replicas serving Mistral-7B-v0.1. Latencies are P99 in seconds. They describe this testbed and workload matrix; they should not be read as universal performance guarantees.

## Overall comparison

| Strategy | Mean P99 (s) | Difference vs. Round Robin |
| --- | ---: | ---: |
| Least Queue | 468.6 | -0.1% |
| Round Robin | 469.2 | baseline |
| Random | 481.2 | +2.6% |
| Least KV Cache | 589.0 | +25.5% |

These Table I values match the 18 fixed workloads per strategy in experiment 3. One Least KV Cache run recorded 217 client timeouts in 1,000 requests. The table describes a subset of the 252 runs. Round Robin and Least Queue are close in this subset. Random is modestly slower, while Least KV Cache has the highest overall mean P99.

## Effect of output length

| Strategy | 100 tokens | 500 tokens | 2,000 tokens |
| --- | ---: | ---: | ---: |
| Random | 2.60 | 73.9 | 1,367.2 |
| Round Robin | 2.54 | 73.2 | 1,331.8 |
| Least Queue | 2.55 | 73.2 | 1,330.0 |
| Least KV Cache | 2.56 | 78.9 | 1,685.6 |

At 100 tokens, all strategies are within roughly 3% of one another. Differences widen for longer generations: at 2,000 tokens, Least KV Cache is about 26.6% slower than Round Robin. The absolute P99 values rise sharply with output length in this setup.

## Effect of load pattern

Table III reports experiment 3 means for fixed workloads.

| Load pattern | Random | Round Robin | Least Queue | Least KV Cache |
| --- | ---: | ---: | ---: | ---: |
| Uniform | 711.4 | 686.3 | 684.4 | 840.6 |
| Bursty | 510.7 | 505.1 | 505.4 | 661.0 |
| Ramp-up | 221.6 | 216.1 | 215.9 | 265.5 |

Round Robin and Least Queue are close in all three aggregates. Least KV Cache is substantially worse in each. The paper reports that uniform sustained load most clearly exposed differences; the ramp-up schedule gave the poll-based strategies time to adjust as traffic increased.

## Heterogeneous requests and load balance

The ranking can shift when requests have different costs. Under uniform heterogeneous load, Random's reported P99 was 709.5 seconds and Round Robin's was 714.2 seconds. Least Queue was 3.3% slower than Round Robin in that condition. The paper explains that request count and an instantaneous queue snapshot may not fully represent the mix of short and long work.

Round Robin kept backend request imbalance close to zero by construction. In the long-prompt, 2,000-token uniform condition, the mean absolute difference in requests assigned to the two backends was 0 for Round Robin, 2 for Least Queue, 32 for Random, and 592.7 for Least KV Cache. The authors associate Least KV Cache's imbalance with a feedback loop: routing favors the replica with lower observed utilization, incoming requests then raise its utilization before the next poll, and traffic shifts after the delayed metric catches up.

## Repeatability and practical reading

Table V reports P99 standard deviations across three repetitions. The uniform values below correspond to short prompts with 2,000 output tokens.

| Strategy | Uniform | Ramp-up | Bursty |
| --- | ---: | ---: | ---: |
| Round Robin | 1.1 | 0.2 | 0.9 |
| Least Queue | 1.3 | 1.9 | 4.1 |
| Random | 26.6 | 39.9 | 28.7 |
| Least KV Cache | 71.3 | 5.8 | 45.5 |

These measurements suggest Round Robin is a strong, simple default for the symmetric two-backend testbed. Least Queue can offer small gains for some long or heterogeneous workloads, with the added need to scrape backend metrics. The paper does not support a broad claim that one strategy is best for every cluster.

## Limitations

The study uses two GPUs, one model, fixed output budgets, and disabled prefix caching. At full KV cache utilization, vLLM preemption contributes to observed latency, so the P99 increase cannot be attributed to routing imbalance alone. The 250 ms polling interval was not varied systematically, and the impact of scraping at larger cluster sizes remains untested. Results may differ with more replicas, larger models, shared-prefix workloads, or different hardware.

For the experimental design and run protocol, see [Experiment Setup & Methodology](./experiment-setup.md). For strategy definitions, see [Routing Strategies](./routing-strategies.md).

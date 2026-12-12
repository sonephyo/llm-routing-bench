# Analyze routing benchmark results

> Note: The analysis folder is included for reference. [heterogenous_analysis.ipynb](heterogenous_analysis.ipynb) includes code sources that are referenced in the research [paper](../Observability-Aware-Routing-Benchmark%20Paper.pdf) produced. The output of json from benchmarks contains data that are yet to be discovered. 

Start with the [P99 latency heatmap](figures/fig8_summary_pct_clean.png) to see where each strategy helped. Each row represents one workload and traffic pattern. A negative percentage means lower P99 latency than Round Robin for that row. A positive percentage means higher latency.

For a closer look, compare [backend imbalance](figures/fig3_backend_imbalance.png) with [KV cache utilization](figures/fig4_kv_cache_utilization.png), then check [variation across repetitions](figures/fig6_reproducibility.png). All [ten figures](figures/) are available without running the notebooks.

## Choose a notebook

| Notebook | Input | What it covers |
| --- | --- | --- |
| [heterogenous_analysis.ipynb](heterogenous_analysis.ipynb) | Experiments 9, 10 and 11, all four strategies | The paper's 252 runs, including mixed workloads. Generates figures 1–8. |
| [experiment3_analysis.ipynb](experiment3_analysis.ipynb) | Experiment 3, all four strategies | An earlier 72-run comparison of fixed workloads. Generates [comparison tables](figures/comparison_tables.png) and [latency by token budget](figures/strategy_vs_token_size.png). |
| [RawAnalysis.ipynb](RawAnalysis.ipynb) | Round Robin, experiment 3 | Inspect one JSON file and explore 18 runs interactively. |

The notebooks run independently. For the [paper](../Observability-Aware-Routing-Benchmark%20Paper.pdf), use only the first notebook. It converts latency from nanoseconds to seconds and compares per-run P99 values. Averaging these values gives each run equal weight. Pooling individual requests before calculating P99 answers a different question.

In the exploratory `RawAnalysis.ipynb`, the final heatmap uses `p99_s` in seconds even though its title says milliseconds.

## Place the results

Git excludes the raw JSON files. Use saved results or [run the GPU benchmark](../README.md#run-the-gpu-benchmark). Once the JSON files are available, analysis requires no GPU, Docker or live Prometheus server.

The notebooks read `../bench-results` relative to this directory. Compose writes there by default. If you used `make run-bench`, the files are under `bench/bench-results/` instead. Set `base_path` to `"../bench/bench-results"` in a working copy of the comparison notebook.

For the paper analysis, each of `roundrobin`, `random`, `leastqueue` and `leastkvcache` needs the same three experiment directories. A few example paths from the repository root are shown below.

```text
bench-results/roundrobin/experiment_9/uniform_100_short.json
bench-results/roundrobin/experiment_10/rampup_2000_long.json
bench-results/roundrobin/experiment_11/bursty_-1_heterogenous.json
```

Keep the original filenames. The comparison notebooks parse the traffic pattern, token budget and prompt type from them. In this dataset, `-1_heterogenous` denotes a mixture of prompt lengths and token budgets.

**Use fresh experiment IDs for new runs.** Reusing an ID for the same strategy overwrites matching JSON files. To compare a new batch, set the `experiments` list in a copy of the paper notebook to the three new directory names. Update the sample check that refers to `experiment_9` as well.

## Run the analysis

From the repository root, start JupyterLab with Python 3.13. The commands below keep the virtual environment outside the repository.

```bash
python3.13 -m venv ~/.venvs/llm-routing-analysis
source ~/.venvs/llm-routing-analysis/bin/activate
python -m pip install jupyterlab pandas matplotlib seaborn
cd analysis
jupyter lab
```

Open the notebook and run cells in order. **The plotting cells overwrite matching PNGs in `figures/`.** To keep the checked-in figures intact, copy the entire `analysis/` directory to a sibling directory under the repository root and launch JupyterLab there. This preserves the relative path to the results.

## Check the paper dataset before plotting

Pause after the data verification cells in [heterogenous_analysis.ipynb](heterogenous_analysis.ipynb). Check the following counts before interpreting the charts.

| Check | Expected result |
| --- | --- |
| Rows per strategy and experiment | 21, from 3 traffic patterns × 7 workloads |
| Rows per strategy across three repetitions | 63 |
| Mixed-workload rows across all strategies | 36 |
| Total rows | 252 |

If a count is low, check the working directory, experiment IDs and missing JSON files. The notebook can load a partial dataset. If the counts match, still check run timestamps, request counts, success rates and errors. A rerun can replace only part of a directory while leaving the file count unchanged.

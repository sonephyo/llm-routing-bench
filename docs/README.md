# LLM Routing Benchmark documentation

The [documentation website](https://sonephyo.github.io/llm-routing-bench/docs/intro) uses Docusaurus and Mermaid. Edit guides under `docs/docs/`, navigation in `docs/sidebars.ts` and site settings in `docs/docusaurus.config.ts`.

From the repository root, use Node.js 20 or later and npm.

```bash
cd docs
npm ci
npm run typecheck
npm run build
npm start
```

Open the local URL printed by Docusaurus. To preview the production build instead, run `npm run serve` from `docs/` after building. Review diagrams in both color modes.

The [GitHub Pages workflow](../.github/workflows/deploy-docs.yml) builds and deploys changes under `docs/` pushed to `main`. It also supports manual dispatch.

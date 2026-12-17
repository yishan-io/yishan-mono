# Yishan Landing

The `yishan.io` marketing site (home, docs, about, privacy; English and Chinese at `/zh`), a static Next.js export served by Cloudflare Workers.

- Pages: `src/app/(en)` and `src/app/(zh)`; copy in `src/i18n` and `src/content`
- Docs: Markdown in `content/docs`, one page per file, loaded by `src/docs/load.ts`

## Commands

```bash
bun install                 # from the repo root
bun run dev                 # http://localhost:3100
bun run build               # static export to out/
```

Set `NEXT_PUBLIC_GA_ID` at build time to turn on analytics; without it the build has none.

## Deploy

`.github/workflows/deploy-landing.yml` builds and runs `wrangler deploy` on pushes to `main` that touch this app.
`wrangler.toml` serves `out/` on the `yishan.io` custom domain.

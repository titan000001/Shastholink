# ShasthoLink — One-Command Cloudflare Workers + Static Assets + D1 Deployment
# Prerequisites: Run `npx wrangler login` once in this terminal.

$ErrorActionPreference = "Stop"

Write-Host "1/3 Building React web app (apps/web/dist)..." -ForegroundColor Cyan
npm --workspace=apps/web run build

Write-Host "2/3 Bundling Cloudflare Worker API (apps/worker/dist/worker.js)..." -ForegroundColor Cyan
npx esbuild apps/worker/src/index.ts --bundle --format=esm --target=es2022 --platform=neutral --outfile=apps/worker/dist/worker.js

Write-Host "3/3 Deploying to Cloudflare Workers (shastholink + D1 binding shastholink-db)..." -ForegroundColor Cyan
npx wrangler deploy

Write-Host "`nDone! Live URL: https://shastholink.tawhid-10a.workers.dev" -ForegroundColor Green

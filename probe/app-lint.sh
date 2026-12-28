pnpm exec biome check --diagnostic-level=error --max-diagnostics=200 --colors=off . ; pnpm lint 2>&1 | tail -60; pnpm check:quick 2>&1 | tail -150

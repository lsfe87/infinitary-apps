NODE_OPTIONS=--max-old-space-size=12000 pnpm typecheck 2>&1 | sed "s/\x1b\[[0-9;]*m//g"

V="$(git diff --name-only --diff-filter=AM HEAD~1 | grep -E '\.test\.tsx?$' | tr '\n' ' ') tests/worker-environments"
pnpm exec vitest run $V 2>&1 | sed "s/\x1b\[[0-9;]*m//g" | tail -300

# Contributing

Use the committed Bun lockfile. Run `bun install --frozen-lockfile` and `bun run dev`.

Before opening a pull request:

```bash
bun run lint
bun run tsx --test src/domain/__tests__/domain.test.ts
bun run build
```

- Keep domain logic separate from UI and use small coherent changes.
- Preserve Arabic RTL, English LTR, touch targets and accessibility.
- Preserve offline behavior, data integrity and privacy.
- Add regression tests for domain and synchronization changes.
- Use synthetic household data; never publish private photos, exports or secrets.
- Use isolated test backends; do not enable billing or deploy production changes without approval.
- Update the roadmap when behavior or release gates change.

See [SECURITY.md](SECURITY.md) for private security reporting. No project license has been selected; public visibility does not itself grant reuse rights.

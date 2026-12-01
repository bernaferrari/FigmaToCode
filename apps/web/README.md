# Interface lab and product showcase

This Next.js app runs the shared plugin UI in a browser. The library card and vector icon each use the same sample layers to generate the code, HTML preview, and color palette.

## Requirements

- Node.js `>=24`
- pnpm `^11`

Install dependencies from the repository root:

```sh
pnpm install
```

Start only the website:

```sh
pnpm --filter web dev
```

Open <http://localhost:3000>. Choose a layer, then switch frameworks or change export settings to see how the output changes. Choose **No selection** to check the empty state. The page starts in [`app/page.tsx`](app/page.tsx), and the sample designs live in [`app/sampleSelection.ts`](app/sampleSelection.ts).

## Production check

```sh
pnpm --filter web build
```

Run `pnpm build`, `pnpm lint`, `pnpm format:check`, and `pnpm test` from the repository root before publishing changes that affect shared packages.

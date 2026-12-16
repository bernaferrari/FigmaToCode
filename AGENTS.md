# Working on Figma to Code

Use Node 24 and pnpm 11. Run pnpm install, then pnpm --filter @figma-to-code/core build before running the CLI from source. Run pnpm typecheck, pnpm test and pnpm lint after changes. Run pnpm build for plugin and website changes.

Keep Figma host reads in the plugin adapter. The REST reader and shared generators must run without a global figma object. Preserve the plugin manifest's offline model. Keep the CLI, MCP and HTTP adapters on the same SDK contract. Test a shared fixture across targets when changing normalization, and update apps/web/public/agents when changing the interface.

For using the converter in another project see apps/web/public/agents/guide.md.

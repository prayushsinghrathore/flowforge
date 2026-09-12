# Branding Cleanup

The Manus Vite runtime plugin and development debug collector have been removed
from this export so FlowForge can run without injected Manus browser overlays.

Removed from the active project:

- `vite-plugin-manus-runtime` from `package.json`
- Manus runtime/debug collector plugins from `vite.config.ts`
- `/client/public/__manus__/debug-collector.js`
- `/client/public/__manus__/version.json`
- stale `dist/index.js` build output that still referenced the removed runtime

After installing dependencies, rebuild the project before deployment:

```sh
pnpm install
pnpm build
```


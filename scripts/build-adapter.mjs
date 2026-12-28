// Used only when a host brings its own Next.js build hook, as Vercel does by setting NEXT_ADAPTER_PATH. The host's
// hook takes the finished pages, so they are locked first and then handed over unchanged. See lock-scripts.mjs.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { lockPages } from "./lock-scripts.mjs";

const hostPath = process.env.NEXT_ADAPTER_PATH;
if (!hostPath) throw new Error("scripts/build-adapter.mjs needs a host's build hook to hand the pages to.");
// Loaded the way Next loads an adapter.
const loaded = await import(pathToFileURL(createRequire(import.meta.url).resolve(hostPath)).href);
const host = loaded.default ?? loaded;

const adapter = {
  name: `the page lock, then ${host.name}`,
  modifyConfig: async (config, context) => (host.modifyConfig ? host.modifyConfig(config, context) : config),
  async onBuildComplete(context) {
    lockPages(context.distDir);
    await host.onBuildComplete?.(context);
  },
};
export default adapter;

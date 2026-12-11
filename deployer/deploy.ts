// Deploys a project's build to its Worker: `node deploy.ts` for production, or
// `node deploy.ts <preview>` for a Worker Preview. Runs in the project's checkout after its build,
// with DEPLOY_CONFIG holding its parsed deploy.json, and CLOUDFLARE_API_TOKEN and
// CLOUDFLARE_ACCOUNT_ID from the workflow.
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { DeployConfig } from "./config.ts";

const here = dirname(new URL(import.meta.url).pathname);
const config = JSON.parse(process.env.DEPLOY_CONFIG ?? "") as DeployConfig;
const sha = process.env.DEPLOY_SHA ?? "";
const preview = process.argv[2];
const build = join(here, "build");

rmSync(build, { recursive: true, force: true });
cpSync(resolve(config.assets), join(build, "assets"), { recursive: true });
if (config.entry) cpSync(resolve(dirname(config.entry)), join(build, "server"), { recursive: true });

const hostsPreviews = config.previews;
const sameHost = config.domain === config.previewHost;
const domains = [
  { hostname: config.domain, production: true, previews: sameHost && hostsPreviews },
  ...config.aliases.map((hostname) => ({ hostname, production: true, previews: false })),
  ...(!sameHost && hostsPreviews ? [{ hostname: config.previewHost, production: false, previews: true }] : []),
];
const entry = config.entry && `./build/server/${basename(config.entry)}`;
// Static sites behave as on Pages: their 404.html for unknown paths, or index.html without one
const notFoundHandling = existsSync(join(build, "assets/404.html")) ? "404-page" : "single-page-application";
const worker = {
  name: config.worker,
  compatibilityDate: "2026-10-06",
  ...(entry ? { entrypoint: entry, compatibilityFlags: ["nodejs_compat"] } : { assets: { notFoundHandling } }),
  domains,
  workersDev: false,
  previewUrls: false,
  observability: { enabled: true },
};

writeFileSync(join(here, "cloudflare.config.ts"), `import { bindings, defineConfig } from "cf/config";

const worker = ${JSON.stringify(worker, null, 2)};

export default defineConfig({
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
  worker: { ...worker${entry ? ", env: { ASSETS: bindings.assets() }" : ""} },
});
`);
writeFileSync(join(here, "wrangler.config.ts"), `import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({ assetsDirectory: "build/assets" });
`);

// Custom-domain previews aren't marked noindex by Cloudflare, so the build says so itself
if (preview) {
  const headers = join(build, "assets/_headers");
  appendFileSync(headers, `${existsSync(headers) ? "\n" : ""}/*\n  X-Robots-Tag: noindex\n`);
}

const args = preview ? ["previews", "deploy", preview] : ["deploy", "--tag", sha.slice(0, 7), "--message", `${config.worker}@${sha}`];
execFileSync(join(here, "node_modules/.bin/cf"), args, { cwd: here, stdio: "inherit", env: { ...process.env, CF_SEND_TELEMETRY: "false" } });

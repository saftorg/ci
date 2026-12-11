/** The zone every SAFT project is served from. */
export const zone = "saftapologetics.com";

/** Where and how a project is deployed, from its `.github/deploy.json`. */
export interface DeployConfig {
  /** Production hostname, such as `ccc.saftapologetics.com`, or the apex. */
  domain: string;
  /** More production hostnames, such as `www.saftapologetics.com`. */
  aliases: string[];
  /** The branch whose pushes deploy; the default branch unless set. */
  branch?: string;
  /** The Worker that serves production and previews. */
  worker: string;
  /** Pull request previews are served below this hostname, such as `pr-12.ccc.saftapologetics.com`. */
  previewHost: string;
  /** Replaces the install the lockfile picks, for a repository without one or with an older package manager. */
  install?: string;
  /** Commands that must pass before anything deploys. */
  checks: string[];
  build: string;
  /** Folder of static files the build produces, relative to the repository. */
  assets: string;
  /** Server module for full-stack apps, relative to the repository. */
  entry?: string;
  /** Every same-repository pull request gets a preview. */
  previews: boolean;
}

const fields = ["domain", "aliases", "branch", "install", "checks", "build", "assets", "entry", "previews"];
const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const hostname = new RegExp(`^(?:${label}\\.)*${zone.replaceAll(".", "\\.")}$`);
const isHost = (value: unknown): value is string => typeof value === "string" && hostname.test(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isRelativePath = (value: unknown): value is string =>
  isText(value) && !value.startsWith("/") && !value.split("/").includes("..");

/** Reads a deploy.json, throwing an error that names the repository and the problem. */
export function parseDeploy(repo: string, value: unknown): DeployConfig {
  const fail = (message: string): never => {
    throw new Error(`${repo}/.github/deploy.json: ${message}`);
  };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return fail("must be an object");
  const block = value as Record<string, unknown>;
  const unknown = Object.keys(block).filter((key) => !fields.includes(key));
  if (unknown.length) fail(`has unknown fields: ${unknown.join(", ")}`);

  if (!isHost(block.domain)) fail(`"domain" must be a hostname of ${zone}, such as "${repo}.${zone}"`);
  const domain = block.domain as string;
  const aliases = block.aliases ?? [];
  if (!Array.isArray(aliases) || !aliases.every(isHost)) fail(`"aliases" must be a list of hostnames of ${zone}`);
  if (block.branch !== undefined && !isText(block.branch)) fail(`"branch" must be a branch name`);
  if (block.install !== undefined && !isText(block.install)) fail(`"install" must be the install command`);
  const checks = block.checks ?? [];
  if (!Array.isArray(checks) || !checks.every(isText)) fail(`"checks" must be a list of commands`);
  if (!isText(block.build)) fail(`"build" must be the build command`);
  if (!isRelativePath(block.assets)) fail(`"assets" must be the built static folder, relative to the repository`);
  if (block.entry !== undefined && !isRelativePath(block.entry)) fail(`"entry" must be the built server module, relative to the repository`);
  if (block.previews !== undefined && typeof block.previews !== "boolean") fail(`"previews" must be true or false`);

  const branch = block.branch as string | undefined;
  return {
    domain,
    aliases: aliases as string[],
    ...(branch && { branch }),
    worker: `project-${repo}${branch ? `-${branch.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}`,
    // The apex previews under the repository's name; any other hostname on its own
    previewHost: domain === zone ? `${repo}.${zone}` : domain,
    ...(block.install !== undefined && { install: block.install as string }),
    checks: checks as string[],
    build: block.build as string,
    assets: block.assets as string,
    ...(block.entry !== undefined && { entry: block.entry as string }),
    // A deploy.json for another branch has no pull request previews
    previews: !branch && ((block.previews as boolean | undefined) ?? true),
  };
}

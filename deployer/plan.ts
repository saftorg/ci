// Decides what a workflow run does, from the GitHub event and the checkout's .github/deploy.json,
// and writes it to the step's outputs: mode (production, preview, delete or skip), preview,
// pr and config (the parsed deploy.json).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseDeploy, type DeployConfig } from "./config.ts";

/* eslint-disable @typescript-eslint/no-explicit-any -- the GitHub event payload */
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as Record<string, any>;
const repo = event.repository;
const file = ".github/deploy.json";

function plan(): { mode: string; preview?: string; pr?: number; config?: DeployConfig } {
  if (!existsSync(file)) return { mode: "skip" };
  const config = parseDeploy(repo.name, JSON.parse(readFileSync(file, "utf8")));
  if (process.env.GITHUB_EVENT_NAME === "push") {
    const branch = process.env.GITHUB_REF_NAME;
    if (event.deleted || process.env.GITHUB_REF_TYPE !== "branch" || (config.branch ?? repo.default_branch) !== branch) return { mode: "skip" };
    return { mode: "production", config };
  }
  // A content change (a Sanity webhook) or a manual run rebuilds production from the default branch
  if (["repository_dispatch", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME!)) {
    return (config.branch ?? repo.default_branch) === process.env.GITHUB_REF_NAME ? { mode: "production", config } : { mode: "skip" };
  }
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    const pr = event.pull_request;
    // Branches from forks never run: their code would build next to deploy credentials
    if (pr.head?.repo?.full_name !== repo.full_name || !config.previews) return { mode: "skip" };
    const preview = `pr-${pr.number}`;
    return { mode: event.action === "closed" ? "delete" : "preview", preview, pr: pr.number, config };
  }
  return { mode: "skip" };
}

const result = plan();
const outputs = [
  `mode=${result.mode}`,
  `preview=${result.preview ?? ""}`,
  `pr=${result.pr ?? ""}`,
  `config=${JSON.stringify(result.config ?? {})}`,
];
appendFileSync(process.env.GITHUB_OUTPUT!, `${outputs.join("\n")}\n`);
console.log(result.mode, result.preview ?? "", result.config?.worker ?? "");

# saftorg/ci

Builds and deploys SAFT's websites to Workers on the SAFT Cloudflare account, from GitHub Actions.
Each project keeps two files; everything else lives here.

## Add a project

1. `.github/deploy.json` says where and how it deploys:

   ```json
   {
     "domain": "ccc.saftapologetics.com",
     "build": "bun run generate",
     "assets": ".output/public"
   }
   ```

2. [`templates/deploy.yml`](templates/deploy.yml), copied to `.github/workflows/deploy.yml`, runs
   [the shared workflow](.github/workflows/deploy.yml) on every push and pull request.

3. The repository needs the `CLOUDFLARE_API_TOKEN` secret (see below).

The next push to the default branch deploys it.

## deploy.json

| Field | |
| --- | --- |
| `domain` | Production hostname on saftapologetics.com, the apex included |
| `aliases` | More production hostnames, such as `www.saftapologetics.com` |
| `build` | The build command |
| `assets` | The folder of static files the build produces |
| `entry` | The server module of a full-stack app, such as Nitro's `.output/server/index.mjs` with `NITRO_PRESET=cloudflare-module`; the assets are its `ASSETS` binding |
| `install` | Replaces the install the lockfile picks (bun, pnpm, yarn, npm, or `npm install` without one) |
| `checks` | Commands that must pass before it deploys |
| `branch` | Deploys pushes to this branch instead of the default one, as a Worker of its own; such a project has no previews |
| `previews` | `false` turns pull request previews off |

[`deployer/config.ts`](deployer/config.ts) is the contract.

## What runs

- **A push to the default branch** (or to `branch`): install, checks, build, deploy to production,
  then check every production hostname responds.
- **A same-repository pull request**: the same, deployed as a Worker Preview at
  `pr-<n>.<domain>` (`pr-<n>.<repo>.saftapologetics.com` for the apex) and commented on the pull
  request; the preview is deleted when it closes. Pull requests from forks never run.

Previews add `X-Robots-Tag: noindex`. Static sites serve their `404.html` for unknown paths, or
`index.html` without one.

A full-stack app's secrets, such as API keys, are set once on its Worker with
`wrangler secret put`, and stay across deploys.

## The token

`CLOUDFLARE_API_TOKEN` is the "saft ci deploy" API token: Workers Scripts edit and Account Settings
read on the SAFT account, Workers Routes edit and Zone read on saftapologetics.com. Each project
repository holds it as an Actions secret.

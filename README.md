# homeserver-cv

`https://tilheini.ch`, the personal site, running on the k3s homeserver. The site is static: plain HTML, CSS and JavaScript, see `site/README.md`. It's served by nginx in a container and deployed by the `website` Application in homeserver-argocd.

```
site/                  # the site itself (edit content here)
nginx/                 # nginx config: caching, gzip, security headers, /healthz
Dockerfile             # nginx-unprivileged + site/ (without build/, LICENSES/, README.md)
chart/                 # Deployment, Service, Ingress (Let's Encrypt), http -> https redirect
.github/workflows/
  build.yaml           # tests the image, publishes on main and updates the image tag
  helm-template.yaml   # lints and renders the chart and checks the rules on every PR
renovate.json          # nginx base image + GitHub Actions updates
```

The chart is custom because there is no upstream chart to wrap: the site ships as its own image and needs only a Deployment, a Service, an Ingress and a redirect Middleware.

## First install

What the cluster needs:

- Traefik as the ingress controller, with its `Middleware` CRD (`traefik.io/v1alpha1`). k3s ships both.
- cert-manager with the `letsencrypt-prod` ClusterIssuer, from [homeserver-cert-manager](https://github.com/Tilusch/homeserver-cert-manager).
- DNS: `tilheini.ch` points at the server, and ports 80 and 443 are reachable from the internet.
- The image `ghcr.io/tilusch/homeserver-cv` stays public. The chart sets no pull secret.

No Secret has to be created. cert-manager creates the TLS Secret `website-tls` itself.

1. The `website` Application in [homeserver-argocd](https://github.com/Tilusch/homeserver-argocd) (`apps/website.yaml`) installs `chart/` from `main` into the `website` namespace. Confirm that the image tag committed there is available on GHCR.
2. Wait for the pod and the certificate:
   ```bash
   kubectl -n website get pods,ingress,certificate
   ```
   The pod should be `Running` and the certificate `READY=True`.
3. Open https://tilheini.ch. Plain `http://` is redirected to `https://`.

## Configuration

Everything is set in `chart/values.yaml`. Each value has a row here that says why it is set:

| `chart/values.yaml` | Why it is set |
|---|---|
| `image.repository` | The site's image on GitHub Container Registry. The build workflow pushes it there. |
| `image.tag` | Pins the image that passed the website checks. The workflow updates just this tag after publishing it. |
| `image.pullPolicy` | ? Pulls the image only when the node doesn't have it yet. |
| `host` | Host name of the Ingress and the certificate. |
| `clusterIssuer` | The cert-manager ClusterIssuer that signs the certificate. |
| `replicas` | ? Number of nginx pods. |
| `resources` | Reserves CPU and memory for nginx when Kubernetes schedules the pod. |

A `?` marks an unknown reason. Missing explanations are reminders. A memory limit always needs a reason on its own row.

The templates hold three more decisions:

- The container's root filesystem is read-only. An `emptyDir` at `/tmp` holds nginx's pid file and temp files.
- The `redirect-https` Middleware sends plain `http://` visitors to `https://`. Requests that already use https pass through unchanged.
- The Ingress uses that Middleware through its `router.middlewares` annotation. The format is `<namespace>-<name>@kubernetescrd`.

## How a change goes live

One reviewed merge releases the site. The repository must allow the build workflow's `GITHUB_TOKEN` to push a commit to `main`. No permission to create pull requests is needed.

1. Open a PR. The build starts nginx with a read-only root, checks `/healthz` and compares the served homepage with `site/index.html`. PR builds have read-only access.
2. Merging changes to `site/`, `nginx/`, `Dockerfile`, `.dockerignore` or `build.yaml` into `main` starts a new build. Only the publish job gets `packages: write`. It pushes that tested image to `ghcr.io/tilusch/homeserver-cv:sha-<commit>`.
3. Only the final job gets `contents: write`. It starts at the exact commit that built the image, verifies the repository and requires a one-line edit of `image.tag` in `chart/values.yaml`. An identical tag is a no-op. A normal fast-forward push protects newer commits. A tag-only commit cannot start another build.
4. Argo CD picks up the new tag. Check `kubectl -n website rollout status deployment/website` and the changed page at https://tilheini.ch.

If `main` advanced during publication, check the latest build. If needed, run **Actions → build → Run workflow** on the current `main`. If a branch rule blocks the bot, propose the published tag in a regular PR. Keep the protection in place.

`.dockerignore` lets only the site, the nginx config and the Dockerfile into the image. `site/build`, `site/LICENSES` and `site/README.md` are left out because they are not served, see `site/README.md`.

## Renovate lookup

The [shared lookup](https://github.com/Tilusch/homeserver-ci#renovate-lookup) checks this repository's dependencies on relevant PRs and daily at 01:37 UTC. It uses read-only access and opens no PRs. To retry, use **Actions → Renovate lookup → Run workflow**. Review the workflow pin in `.github/workflows/renovate-lookup.yaml` when approving shared CI updates.

## Rules

Read [AGENTS.md](AGENTS.md) before editing. Human PRs and `feature/*` PRs opened through a user account may omit the `Rendered diff` line. Other agent PRs must include it. To assert an expectation use `none`, `versions` or the changed objects, for example `Rendered diff: Deployment website`. Append JSON pointers only to check the exact fields on an object.

CI shows old and new values in the PR comment and job summary. Secret contents are hidden. A failed comparison or an incorrect expectation fails the check. Bots and `renovate/` branches default to `versions` and may only declare `none` or `versions`. See the [shared rules](https://github.com/Tilusch/homeserver-ci#rules) for the allowed changes, schema checks and secret scan.

When Renovate changes more than versions, review the rendered diff for the current commit before merging manually. Keep `template` required and `renovate-automerge` optional. The latter fails on broader changes or missing eligibility. With `platformAutomerge: false`, Renovate waits for all checks to pass. CI always runs the technical checks and validates any supplied declaration.

Helm validates the image settings and Ingress inputs. The shared check verifies the public hostname and production issuer. The separate `build` job runs the container and compares `/healthz` and `/` with their expected content.

Follow the [local verification steps](https://github.com/Tilusch/homeserver-ci#local-verification) to review the pinned checker and set `checker` to its checkout. From this repository's root run `mise -C "$checker/rules" run --locked verify`. To check an expectation locally, prefix the command with `EXPECTED_DIFF=none`, `EXPECTED_DIFF=versions` or the expected object list.

Renovate tracks the checker and report workflow in `.github/workflows/helm-template.yaml` and the lookup workflow in `.github/workflows/renovate-lookup.yaml`. Review the commit on the [homeserver-ci main branch](https://github.com/Tilusch/homeserver-ci/tree/main) before approving the update in the Dependency Dashboard. Use the same commit for all three pins. Keep repository-specific instructions in `AGENTS.md`. In this workflow only the report job has permission to write a PR comment. After sync, confirm the running revision and [check the affected service](https://github.com/Tilusch/homeserver-argocd#check).

The check doesn't read the `Dockerfile`, the nginx config or the site's code, so their comments stay.

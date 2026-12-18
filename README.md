# homeserver-cv

`https://tilheini.ch`, the personal site, running on the k3s homeserver. The site is static: plain HTML, CSS and JavaScript, see `site/README.md`. It's served by nginx in a container and deployed by the `website` Application in homeserver-argocd.

```
site/                  # the site itself (edit content here)
nginx/                 # nginx config: caching, gzip, security headers, /healthz
Dockerfile             # nginx-unprivileged + site/ (without build/, LICENSES/, README.md)
chart/                 # Deployment, Service, Ingress (Let's Encrypt), http -> https redirect
.github/workflows/
  build.yaml           # builds and pushes the image, then sets chart/values.yaml image.tag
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

1. The `website` Application in [homeserver-argocd](https://github.com/Tilusch/homeserver-argocd) (`apps/website.yaml`) installs `chart/` into the `website` namespace. Push, and Argo CD does the rest.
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
| `image.tag` | Image version. The build workflow sets it on every change to `site/`, `nginx/` or the `Dockerfile`. Don't edit it by hand. |
| `image.pullPolicy` | ? Pulls the image only when the node doesn't have it yet. |
| `host` | Host name of the Ingress and the certificate. |
| `clusterIssuer` | The cert-manager ClusterIssuer that signs the certificate. |
| `replicas` | ? Number of nginx pods. |
| `resources` | Reserves CPU and memory for nginx when Kubernetes schedules the pod. |

A row that starts with `?` says what the value does, because nothing records why it is set. The check lets such a row pass and lists it as a warning until somebody fills in the reason.

The templates hold three more decisions:

- The container's root filesystem is read-only. An `emptyDir` at `/tmp` holds nginx's pid file and temp files.
- The `redirect-https` Middleware sends plain `http://` visitors to `https://`. Requests that already use https pass through unchanged.
- The Ingress uses that Middleware through its `router.middlewares` annotation. The format is `<namespace>-<name>@kubernetescrd`.

## How a change goes live

1. Edit something in `site/`, `nginx/` or the `Dockerfile`, then open a pull request. The build runs when it merges into `main`.
2. build builds `ghcr.io/tilusch/homeserver-cv:sha-<commit>`, pushes it, and commits the new tag into `chart/values.yaml`.
3. Argo CD sees the new tag and rolls out the new pod. The old one keeps serving until the new one is ready, so there's no downtime.

The same build runs when `.dockerignore` or the build workflow itself changes. A pull request only builds the image and pushes nothing. The workflow needs two permissions: `contents: write` to commit the new image tag, and `packages: write` to push to ghcr.io.

`.dockerignore` lets only the site, the nginx config and the Dockerfile into the image. `site/build`, `site/LICENSES` and `site/README.md` are left out because they are not served, see `site/README.md`.

## Rules

Read [AGENTS.md](AGENTS.md) before editing. Include one `Rendered diff:` line in the pull request description. Use `none`, `versions` or the exact list of changed objects, for example `Rendered diff: Deployment website`. Bot and `renovate/` pull requests default to `versions` and can only declare `none` or `versions`.

CI reports changed field paths. A missing comparison or a mismatch fails the check. See the [shared rules](https://github.com/Tilusch/homeserver-argocd#rules) for version checks, schema validation and secret scanning.

Follow the [local verification steps](https://github.com/Tilusch/homeserver-argocd#local-verification) from this repository's root. Renovate tracks the checker and report workflow in `.github/workflows/helm-template.yaml`. Review the proposed commit on the Renovate dashboard after it lands on Argo CD's main branch. Keep both pins and `AGENTS.md` on that same commit. Only the report job can write a PR comment.

The check doesn't read the `Dockerfile`, the nginx config or the site's code, so their comments stay.

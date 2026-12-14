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
| `resources` | Reserves what nginx needs at least. No limit is set, as in every homeserver repo. |

A row that starts with `?` says what the value does, because nothing records why it is set. The check lets such a row pass and lists it as a warning until somebody fills in the reason.

The templates hold three more decisions:

- The container's root filesystem is read-only. An `emptyDir` at `/tmp` holds nginx's pid file and temp files.
- The `redirect-https` Middleware sends plain `http://` visitors to `https://`. Requests that already use https pass through unchanged.
- The Ingress uses that Middleware through its `router.middlewares` annotation. The format is `<namespace>-<name>@kubernetescrd`.

## How a change goes live

1. Edit something in `site/`, `nginx/` or the `Dockerfile`, then push to `main`.
2. build builds `ghcr.io/tilusch/homeserver-cv:sha-<commit>`, pushes it, and commits the new tag into `chart/values.yaml`.
3. Argo CD sees the new tag and rolls out the new pod. The old one keeps serving until the new one is ready, so there's no downtime.

The same build runs when `.dockerignore` or the build workflow itself changes. A pull request only builds the image and pushes nothing. The workflow needs two permissions: `contents: write` to commit the new image tag, and `packages: write` to push to ghcr.io.

`.dockerignore` lets only the site, the nginx config and the Dockerfile into the image. `site/build`, `site/LICENSES` and `site/README.md` are left out because they are not served, see `site/README.md`.

## Rules

`AGENTS.md` holds the rules that need judgment. It is the same file in every homeserver repo. The rules a program can decide are checked by `rules/check.py` in [homeserver-argocd](https://github.com/Tilusch/homeserver-argocd): the YAML style, no comments in YAML, templates and ignore files, and a row in the table above for every value. To run it, clone homeserver-argocd next to this repo:

```bash
pip install -r ../homeserver-argocd/rules/requirements.txt
```
```bash
python3 ../homeserver-argocd/rules/check.py
```

CI runs the same check on every pull request, at the commit of homeserver-argocd that `.github/workflows/helm-template.yaml` pins. On a pull request it also renders the chart twice, from the pull request and from its base, and writes what differs into a comment on the pull request, for which the workflow has `pull-requests: write`. The description can say in one line what that difference should be (`Rendered diff: none`, `Rendered diff: versions`, or the objects that differ, such as `Rendered diff: Deployment web`), and the run then fails when it is another one. Without the line nothing is checked, except in a pull request from a bot or a `renovate/` branch, which is held to `versions`. It also scans the Git history for secrets and validates the rendered manifests against the schemas of Kubernetes and of the CRDs. The README of homeserver-argocd describes all of it.

The checker changes for this repo only when the commit in the `uses:` line of that workflow changes. Renovate leaves it alone. To move it, put a newer commit of homeserver-argocd's `main` there and copy `AGENTS.md` from homeserver-argocd, in one pull request. The check fails when the two don't belong together.

The check doesn't read the `Dockerfile`, the nginx config or the site's code, so their comments stay.

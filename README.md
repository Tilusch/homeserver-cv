# homeserver-cv

`https://tilheini.ch`, the personal site, running on the k3s homeserver. The site is static: plain HTML, CSS and JavaScript, see `site/README.md`. It's served by nginx in a container and deployed by the `website` Application in homeserver-argocd.

```
site/                  # the site itself (edit content here)
nginx/                 # nginx config: caching, gzip, security headers, /healthz
Dockerfile             # nginx-unprivileged + site/ (without build/, LICENSES/, README.md)
chart/                 # Deployment, Service, Ingress (Let's Encrypt), http -> https redirect
.github/workflows/
  build.yaml           # builds and pushes the image, then sets chart/values.yaml image.tag
  helm-template.yaml   # renders the chart on every PR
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

Everything is set in `chart/values.yaml`:

| Value | What |
|---|---|
| `image.tag` | Image version. The build workflow sets it, don't edit it by hand |
| `host` | Host name of the Ingress and the certificate |
| `clusterIssuer` | cert-manager ClusterIssuer that signs the certificate |
| `replicas` | Number of nginx pods |
| `resources` | CPU and memory of the nginx container |

## How a change goes live

1. Edit something in `site/`, `nginx/` or the `Dockerfile`, then push to `main`.
2. build builds `ghcr.io/tilusch/homeserver-cv:sha-<commit>`, pushes it, and commits the new tag into `chart/values.yaml`.
3. Argo CD sees the new tag and rolls out the new pod. The old one keeps serving until the new one is ready, so there's no downtime.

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

## How a change goes live

1. Edit something in `site/`, `nginx/` or the `Dockerfile`, then push to `main`.
2. build builds `ghcr.io/tilusch/homeserver-cv:sha-<commit>`, pushes it, and commits the new tag into `chart/values.yaml`.
3. Argo CD sees the new tag and rolls out the new pod. The old one keeps serving until the new one is ready, so there's no downtime.

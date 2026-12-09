# Tool logos in `icons/tools/`

Each file shows one tool's own logo in its own colours. The logos are used to name the tools
on the page. All product names, logos and brands are the property of their owners; their use
here does not imply endorsement. Before using a logo in another way, read its owner's brand
rules.

| Logo | Source | Terms |
| --- | --- | --- |
| kubernetes, helm, argo, prometheus, harbor, istio, cilium, cert-manager, dex, k3s, velero, logging-operator | Colour icon of each project in [cncf/artwork](https://github.com/cncf/artwork) | [Linux Foundation trademark usage](https://www.linuxfoundation.org/legal/trademark-usage) |
| eso (External Secrets Operator) | `assets/eso-round-logo.svg` in [external-secrets/external-secrets](https://github.com/external-secrets/external-secrets) | Repository licence Apache 2.0; project mark |
| kiali | `assets/icons/logo.svg` in [kiali/kiali.io](https://github.com/kiali/kiali.io) | Repository licence Apache 2.0; project mark |
| gitlab | `gitlab_logo.svg` in [@gitlab/svgs](https://gitlab.com/gitlab-org/gitlab-svgs) 3.175.0 | Package licence MIT, see `gitlab-svgs-MIT.txt`. The logo is a trademark of GitLab Inc. |
| aws, azure, githubactions, grafana | "original" version in [Devicon](https://devicon.dev/) 2.18.0 | Collection licence MIT, see `devicon-MIT.txt`. The logos are trademarks of Amazon Web Services, Microsoft, GitHub and Grafana Labs, each with its own brand rules. |
| terraform, ansible, docker, github, renovate, traefik, nginx | [Simple Icons](https://simpleicons.org/) 16.40.0, filled with the brand colour listed there | Icon files CC0 1.0. The marks stay trademarks of their owners. |

Brand colours taken from Simple Icons: Terraform `#844FBA`, Ansible `#EE0000`, Docker `#6172FF`
(the logo Docker introduced in November 2026), GitHub `#181717`, Renovate `#308BE3`,
Traefik `#24A1C1`, nginx `#009639`.

Changes made to the logos: none to shapes or colours. The files were cleaned with SVGO,
cropped to the drawing and centred in a 64 x 64 box (`build/make-logos.py`). The cleaned
source files are in `build/logos-src/`.

On the 3D model the same files are drawn onto white tiles and tokens.

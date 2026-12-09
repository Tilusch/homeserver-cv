#!/usr/bin/env python3
"""Build the tool logos in icons/tools/ from the files in build/logos-src/.

Every logo keeps its own shapes and colours. This script only crops each source
to its drawing and centres it in the same 64 x 64 box, so that all logos line
up in a row and on the 3D model. Logos that exist in one colour only (the
Simple Icons files) get their brand colour here.

Run from anywhere:   python3 build/make-logos.py
Other target folder: python3 build/make-logos.py --out /some/folder

Needs Python 3 only. To add a logo: put a clean SVG into logos-src/, add a line
to LOGOS with the box of its drawing (in the units of its viewBox), run this.
"""
import argparse
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'logos-src')
BOX = 64.0

# name: (label, box of the drawing in the source [x0, y0, x1, y1], longest side in the 64 box, brand colour or None)
LOGOS = {
    'terraform':        ('Terraform',                 [1.44, 0, 22.56, 24],              52, '#844FBA'),
    'ansible':          ('Ansible',                   [0, 0, 24, 24],                    52, '#EE0000'),
    'aws':              ('AWS',                       [0.64, 26.08, 127.36, 101.92],     60, None),
    'azure':            ('Azure',                     [0.8, 4.4, 127.2, 123.6],          54, None),
    'kubernetes':       ('Kubernetes',                [4.43, 4.39, 225.76, 219.25],      56, None),
    'helm':             ('Helm',                      [35.94, 3.75, 461.88, 496.56],     57, None),
    'docker':           ('Docker',                    [0, 4.99, 24, 19.01],              58, '#6172FF'),
    'k3s':              ('K3s',                       [0, 0, 194.256, 159.089],          54, None),
    'gitlab':           ('GitLab',                    [0, 0, 24.922, 24],                54, None),
    'renovate':         ('Renovate',                  [1.51, 0, 22.49, 24],              54, '#308BE3'),
    'harbor':           ('Harbor',                    [8.06, 5.06, 353.67, 352.93],      54, None),
    'githubactions':    ('GitHub Actions',            [0, 0, 128, 128],                  54, None),
    'github':           ('GitHub',                    [0, 0.28, 24, 23.72],              52, '#181717'),
    'argo':             ('Argo CD',                   [0, 0.47, 580.79, 747],            60, None),
    'cilium':           ('Cilium',                    [9.51, 5.32, 291.1, 296.23],       56, None),
    'istio':            ('Istio',                     [7.56, 4.61, 70.08, 97.89],        56, None),
    'traefik':          ('Traefik',                   [0, 1.18, 24, 22.82],              56, '#24A1C1'),
    'eso':              ('External Secrets Operator', [0, 0, 165.47, 165.47],            52, None),
    'cert-manager':     ('cert-manager',              [19.3, 30.69, 778.14, 762.3],      56, None),
    'dex':              ('Dex',                       [4.83, 3.43, 107.03, 104.93],      54, None),
    'velero':           ('Velero',                    [0, 0, 1080, 1080],                52, None),
    'prometheus':       ('Prometheus',                [4.28, 7.06, 426.46, 423.2],       52, None),
    'grafana':          ('Grafana',                   [5.04, 0, 122.96, 128],            56, None),
    'kiali':            ('Kiali',                     [9.6, 180.8, 1270.4, 1099.2],      60, None),
    'logging-operator': ('Logging operator',          [0, 0, 182.263, 157.564],          58, None),
    'nginx':            ('nginx',                     [1.6, 0, 22.4, 24],                54, '#009639'),
}

DROP = {'viewBox', 'width', 'height', 'x', 'y', 'id', 'xmlns', 'xml:space', 'preserveAspectRatio', 'version', 'role'}


def num(v):
    return f'{v:.3f}'.rstrip('0').rstrip('.')


def build(name):
    label, (x0, y0, x1, y1), size, colour = LOGOS[name]
    with open(os.path.join(SRC, name + '.svg'), encoding='utf-8') as f:
        src = f.read()
    src = re.sub(r'<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<!--.*?-->', '', src, flags=re.S)
    src = re.sub(r'<script.*?</script>|<metadata.*?</metadata>|<title>.*?</title>', '', src, flags=re.S | re.I)
    m = re.match(r'\s*<svg([^>]*)>(.*)</svg>\s*$', src, flags=re.S)
    assert m, f'{name}: not a plain SVG file'
    keep = [(k, v) for k, v in re.findall(r'([\w:.-]+)="([^"]*)"', m.group(1)) if k not in DROP and k != 'xmlns:c2pa']
    if colour:
        keep = [(k, v) for k, v in keep if k != 'fill'] + [('fill', colour)]
    w, h = x1 - x0, y1 - y0
    k = size / max(w, h)
    ow, oh = w * k, h * k
    attrs = ''.join(f' {a}="{v}"' for a, v in keep)
    inner = (f'<svg x="{num((BOX - ow) / 2)}" y="{num((BOX - oh) / 2)}" width="{num(ow)}" height="{num(oh)}" '
             f'viewBox="{num(x0)} {num(y0)} {num(w)} {num(h)}" overflow="visible"{attrs}>{m.group(2).strip()}</svg>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64">'
            f'<title>{label}</title>{inner}</svg>\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--out', default=os.path.join(HERE, '..', 'icons', 'tools'), help='folder to write the logos into')
    ap.add_argument('names', nargs='*', help='only these logos (default: all)')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name in args.names or LOGOS:
        svg = build(name)
        with open(os.path.join(args.out, name + '.svg'), 'w', encoding='utf-8') as f:
            f.write(svg)
        print(f'{name:18s} {len(svg):6d} bytes')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Mirror README and the root user-guide pages to the website, word for word.

Sources -> pages (docs/web/docs/):
  README.md       -> introduction.md  (/docs/introduction/; body from "## What is Rosetta")
  FIRST_TASK.md   -> first-task.md    (/docs/first-task/)
  CORE_SKILLS.md  -> core-skills.md   (/docs/core-skills/)
  WORKFLOWS.md    -> workflows.md     (/docs/workflows/)
  SKILLS.md       -> skills.md        (/docs/skills/)

Only what a web page needs changes:
  - front matter (layout, title, permalink);
  - links: root *.md -> /rosetta/docs/<page>/, docs/web/docs/<x>.md -> /rosetta/docs/<x>/,
    instructions/** and CHANGELOG/SECURITY/LICENSE -> GitHub blob URLs;
  - introduction only: the web logo block (README hero tagline and badges kept) and bare
    https://github.com/user-attachments/assets/<id> lines -> <video> embeds.
Any other relative link is an error: add it to WEB_PAGES or BLOB_FILES.

Usage (from anywhere):
  python3 scripts/sync_guides_web.py           # write the five pages
  python3 scripts/sync_guides_web.py --check   # report drift, write nothing; exit 1 on drift
Exit: 0 in sync / written, 1 drift (--check), 2 unmapped link or missing instructions target.
"""
import argparse
import difflib
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'docs', 'web', 'docs')
BLOB = 'https://github.com/griddynamics/rosetta/blob/main/'

# source -> (site slug, front-matter title)
GUIDES = {
    'FIRST_TASK.md': ('first-task', 'Your First Task'),
    'CORE_SKILLS.md': ('core-skills', 'Core Skills'),
    'WORKFLOWS.md': ('workflows', 'Workflow Cheat Sheet'),
    'SKILLS.md': ('skills', 'Skills Guide'),
}
# repo path -> site slug under /rosetta/docs/
WEB_PAGES = {
    'README.md': 'introduction', 'PLUGINS.md': 'plugins', 'INSTALLATION.md': 'installation',
    'MCPs.md': 'mcps', 'CONFIGURATION.md': 'configuration', 'TROUBLESHOOTING.md': 'troubleshooting',
    'FAQ.md': 'faq', 'QUICKSTART.md': 'quickstart', 'USAGE_GUIDE.md': 'usage-guide',
    'OVERVIEW.md': 'overview', 'CONTRIBUTING.md': 'contributing', 'DEVELOPER_GUIDE.md': 'developer-guide',
    'docs/ARCHITECTURE.md': 'architecture',
}
WEB_PAGES.update({src: slug for src, (slug, _) in GUIDES.items()})
BLOB_FILES = {'CHANGELOG.md', 'SECURITY.md', 'LICENSE'}

LINK_RE = re.compile(r'\]\(([^)\s]+)\)')
VIDEO_RE = re.compile(r'^(https://github\.com/user-attachments/assets/[0-9a-f-]+)$', re.M)
LOGO = (
    """  <img class="intro-logo intro-logo--dark" src="{{ '/assets/brand/rosetta-logo-full-color-white-text.png' | relative_url }}" alt="Rosetta" width="200">\n"""
    """  <img class="intro-logo intro-logo--light" src="{{ '/assets/brand/rosetta-logo-full-color-black-text.png' | relative_url }}" alt="Rosetta" width="200">\n"""
)


def front_matter(title, slug):
    return f'---\nlayout: docs\ntitle: {title}\npermalink: /docs/{slug}/\n---\n\n'


def convert_links(text, src, errors):
    def conv(m):
        target = m.group(1)
        if re.match(r'^(https?:|mailto:|#)', target):
            return m.group(0)
        path, _, frag = target.partition('#')
        frag = '#' + frag if frag else ''
        if path in WEB_PAGES:
            new = f'/rosetta/docs/{WEB_PAGES[path]}/{frag}'
        elif re.fullmatch(r'docs/web/docs/[a-z0-9-]+\.md', path):
            new = f'/rosetta/docs/{os.path.basename(path)[:-3]}/{frag}'
        elif path in BLOB_FILES or path.startswith('instructions/'):
            if not os.path.exists(os.path.join(ROOT, path)):
                errors.append(f'{src}: link target does not exist: {path}')
            new = BLOB + path + frag
        else:
            errors.append(f'{src}: unmapped link: {target}')
            new = target
        return '](' + new + ')'
    return LINK_RE.sub(conv, text)


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def build_guide(src, slug, title, errors):
    return front_matter(title, slug) + convert_links(read(src), src, errors)


def build_intro(errors):
    src = read('README.md')
    cut = src.index('## What is Rosetta')
    head, body = src[:cut], src[cut:]
    hero = re.search(r'  <p><strong>.*?</strong></p>\n', head)
    badges = re.search(r'  <p>\n    <a href=.*?  </p>\n', head, re.S)
    if not hero or not badges:
        errors.append('README.md: hero tagline or badge block not found')
        return None
    badge_html = re.sub(r'href="(?!https?:)([^"]+)"',
                        lambda m: f'href="{BLOB}{m.group(1)}"', badges.group(0))
    body = convert_links(body, 'README.md', errors)
    body = VIDEO_RE.sub(r'<video src="\1" controls width="100%"></video>', body)
    return (front_matter('Introduction', 'introduction') + '<div align="center">\n'
            + LOGO + hero.group(0) + badge_html + '</div>\n\n' + body)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--check', action='store_true', help='report drift, write nothing')
    args = ap.parse_args()

    errors = []
    pages = {'introduction.md': build_intro(errors)}
    for src, (slug, title) in GUIDES.items():
        pages[slug + '.md'] = build_guide(src, slug, title, errors)
    if errors:
        print('\n'.join(errors))
        return 2

    drift = 0
    for name, want in pages.items():
        out = os.path.join(OUT_DIR, name)
        have = open(out, encoding='utf-8').read() if os.path.exists(out) else ''
        if have == want:
            print(f'in sync  docs/web/docs/{name}')
            continue
        drift += 1
        if args.check:
            print(f'DRIFT    docs/web/docs/{name}')
            sys.stdout.writelines(difflib.unified_diff(
                have.splitlines(True), want.splitlines(True),
                f'docs/web/docs/{name} (site)', f'docs/web/docs/{name} (from source)', n=1))
        else:
            with open(out, 'w', encoding='utf-8') as f:
                f.write(want)
            print(f'wrote    docs/web/docs/{name}')
    if args.check and drift:
        print(f'{drift} page(s) drifted; run without --check to rewrite them')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())

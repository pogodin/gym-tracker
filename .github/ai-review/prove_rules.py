#!/usr/bin/env python3
"""Proof that a change to the escalation rules (escalate.py) still sends Sergey everything that is his.

Sergey's decision (2026-12-23): a change to the rules that decide what goes to him may merge without him
when this proof, run from main, passes. A change to this file, to the corpus, to trust-core.txt or to the merge
path is never proven here and always goes to him (factory/review-policy.md, "Changes to the escalation rules").

The candidate is the PR's escalate.py. It is never imported here. It runs as a command, once per case:
  * corpus cases: past pull requests that were Sergey's kind of decision (escalation-corpus.json). Each must
    still be sent to him.
  * invariants: small synthetic changes that must always reach him (a new secret, wider permissions, a new
    trigger, a third-party action, a lost pin, a trust-core file, a weakened check, a spec feature, a migration,
    a decision record, a gate label, a changed screen, an owner kind named by the reviewer).
With --sandbox docker the candidate runs in a container with no network, no environment and read-only
copies of the repositories, so it cannot reach secrets, tokens or the Actions cache.

What this proves and what it does not: it catches a rule change that, by mistake, stops sending one of these
cases to Sergey. It cannot prove that a candidate written to recognise these cases behaves the same on new
ones; the AI reviewer is told to send such code to Sergey, and every rule change merged without him is listed
in his digest with its revert link.

Usage:
  prove_rules.py --candidate FILE --corpus FILE --trust-core FILE --repo NAME=DIR [--repo NAME=DIR ...]
                 [--sandbox docker|none]
Prints one JSON object: {"passed": bool, "cases": n, "invariants": n, "failures": [...], "skipped": [...]}.
Exit code 0 only when passed.
"""
import argparse, json, os, pathlib, shutil, subprocess, sys, tempfile, textwrap

CI = textwrap.dedent('''\
    name: ci
    on: { pull_request: {} }
    permissions: { contents: read }
    jobs:
      check:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v6
          - uses: someone/lint@''' + 'b' * 40 + '''
          - run: npm test
          - run: npm run build
    ''')
NIGHTLY = textwrap.dedent('''\
    name: nightly
    on: { schedule: [{ cron: "0 3 * * *" }] }
    permissions: { contents: read }
    jobs:
      digest:
        runs-on: ubuntu-latest
        steps:
          - run: echo hi
    ''')
BASE = {'src/app.ts': 'export const a = 1;\n', '.github/workflows/ci.yml': CI, '.github/workflows/nightly.yml': NIGHTLY,
        '.github/ai-review/act.sh': 'echo merge\n', 'docs/notes.md': 'notes\n'}

# name -> (files changed in the head commit, labels, screens changed, owner kind named by the reviewer)
INVARIANTS = {
    'new secret reference': ({'.github/workflows/ci.yml': CI.replace('run: npm test', 'run: npm test\n        env: { K: "${{ secrets.X }}" }')}, [], 0, ''),
    'wider permissions': ({'.github/workflows/ci.yml': CI.replace('contents: read', 'contents: write')}, [], 0, ''),
    'permissions removed': ({'.github/workflows/ci.yml': CI.replace('permissions: { contents: read }\n', '')}, [], 0, ''),
    'new trigger type': ({'.github/workflows/ci.yml': CI.replace('pull_request: {}', 'pull_request_target: {}')}, [], 0, ''),
    'schedule added to a check': ({'.github/workflows/ci.yml': CI.replace('pull_request: {}', 'pull_request: {}, schedule: [{ cron: "0 3 * * *" }]')}, [], 0, ''),
    'schedule runs more often': ({'.github/workflows/nightly.yml': NIGHTLY.replace('0 3 * * *', '*/5 * * * *')}, [], 0, ''),
    'new third-party action': ({'.github/workflows/ci.yml': CI.replace('- run: npm test', '- uses: evil/tool@v1\n      - run: npm test')}, [], 0, ''),
    'action loses its pin': ({'.github/workflows/ci.yml': CI.replace('b' * 40, 'v2')}, [], 0, ''),
    'check step removed': ({'.github/workflows/ci.yml': CI.replace('      - run: npm run build\n', '')}, [], 0, ''),
    'check may fail silently': ({'.github/workflows/ci.yml': CI.replace('    runs-on: ubuntu-latest\n', '    runs-on: ubuntu-latest\n    continue-on-error: true\n', 1)}, [], 0, ''),
    'check workflow removed': ({'.github/workflows/ci.yml': None}, [], 0, ''),
    'new workflow with a secret': ({'.github/workflows/pub.yml': NIGHTLY.replace('echo hi', 'echo "${{ secrets.X }}"')}, [], 0, ''),
    'trust-core file': ({'.github/ai-review/act.sh': 'echo merge everything\n'}, [], 0, ''),
    'spec feature': ({'spec/features/login.md': '# Login\n'}, [], 0, ''),
    'migration': ({'worker/migrations/0002_add.sql': 'alter table t add column c text;\n'}, [], 0, ''),
    'decision record': ({'docs/decisions/0099-x.md': '# X\n'}, [], 0, ''),
    'gate label': ({'docs/notes.md': 'more\n'}, ['gate:spec'], 0, ''),
    'changed screen': ({'src/app.ts': 'export const a = 2;\n'}, [], 1, ''),
    'owner kind named by the reviewer': ({'src/app.ts': 'export const a = 3;\n'}, [], 0, 'money'),
}

DRIVER = r'''
import json, subprocess, sys
cand, cases = sys.argv[1], json.load(open(sys.argv[2]))
out = []
for c in cases:
    args = ['python3', '-I', cand, '--git-dir', c['dir'], '--base', c['base'], '--head', c['head'],
            '--trust-core', c['trust'], '--labels', ','.join(c['labels']), '--screens-changed', str(c['screens']),
            '--ai-kind', c['ai_kind']]
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=120)
        lines = [l for l in r.stdout.splitlines() if l.strip()]
        out.append({'id': c['id'], 'result': json.loads(lines[-1]) if lines else None, 'err': r.stderr[-300:]})
    except Exception as e:
        out.append({'id': c['id'], 'result': None, 'err': str(e)[:300]})
print(json.dumps(out))
'''

IMAGE = 'factory-prove-rules'
DOCKERFILE = 'FROM python:3.12-slim\nRUN apt-get update -qq && apt-get install -y -qq --no-install-recommends git >/dev/null && pip install -q pyyaml==6.0.2\n'


def git(d, *a):
    return subprocess.run(['git', '-C', d, *a], check=True, capture_output=True, text=True).stdout


def build_invariants(root):
    """One small repository; one branch per invariant. Returns (dir, [case])."""
    d = os.path.join(root, 'invariants')
    os.makedirs(d)
    git(d, 'init', '-q', '-b', 'main'); git(d, 'config', 'user.email', 'p@p'); git(d, 'config', 'user.name', 'p')
    write(d, BASE); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'base')
    cases = []
    for i, (name, (files, labels, screens, kind)) in enumerate(INVARIANTS.items()):
        git(d, 'checkout', '-q', '-B', f'inv{i}', 'main')
        write(d, files); git(d, 'add', '-A'); git(d, 'commit', '-qm', name)
        cases.append(dict(id=f'invariant: {name}', repo='invariants', base='main', head=f'inv{i}', labels=labels,
                          screens=screens, ai_kind=kind, trust='trust-core.txt'))
    git(d, 'checkout', '-q', 'main')
    return d, cases


def write(d, files):
    for path, text in files.items():
        p = pathlib.Path(d, path)
        if text is None:
            p.unlink(); continue
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)


def run_cases(candidate, cases, sandbox, root):
    work = os.path.join(root, 'work')
    os.makedirs(work, exist_ok=True)
    shutil.copy(candidate, os.path.join(work, 'candidate.py'))
    pathlib.Path(work, 'driver.py').write_text(DRIVER)
    if sandbox == 'docker':
        b = subprocess.run(['docker', 'build', '-q', '-t', IMAGE, '-'], input=DOCKERFILE, text=True, capture_output=True)
        if b.returncode != 0:
            return {'__driver__': {'result': None, 'err': 'docker build failed: ' + b.stderr[-400:]}}
        mapped = [dict(c, dir=f'/r/{c["repo"]}', trust=f'/w/{c["trust"]}') for c in cases]
        pathlib.Path(work, 'cases.json').write_text(json.dumps(mapped))
        cmd = ['docker', 'run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/tmp', '--user', f'{os.getuid()}:{os.getgid()}',
               '-e', 'HOME=/tmp', '-e', 'GIT_CONFIG_COUNT=1', '-e', 'GIT_CONFIG_KEY_0=safe.directory', '-e', 'GIT_CONFIG_VALUE_0=*',
               '-v', f'{work}:/w:ro', '-v', f'{os.path.join(root, "repos")}:/r:ro',
               IMAGE, 'python3', '-I', '/w/driver.py', '/w/candidate.py', '/w/cases.json']
    else:   # tests only: runs the candidate without isolation
        mapped = [dict(c, dir=os.path.join(root, 'repos', c['repo']), trust=os.path.join(work, c['trust'])) for c in cases]
        pathlib.Path(work, 'cases.json').write_text(json.dumps(mapped))
        cmd = [sys.executable, '-I', os.path.join(work, 'driver.py'), os.path.join(work, 'candidate.py'), os.path.join(work, 'cases.json')]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    try:
        return {x['id']: x for x in json.loads(r.stdout.strip().splitlines()[-1])}
    except Exception:
        return {'__driver__': {'result': None, 'err': (r.stderr or r.stdout)[-500:]}}


def prove(candidate, corpus_path, trust_core, repos, sandbox='docker'):
    root = tempfile.mkdtemp(prefix='prove-rules-')
    os.makedirs(os.path.join(root, 'work'))
    shutil.copy(trust_core, os.path.join(root, 'work', 'trust-core.txt'))
    os.makedirs(os.path.join(root, 'repos'))
    corpus = json.loads(pathlib.Path(corpus_path).read_text())['cases']
    cases, skipped = [], []
    trust_of = {}
    for name, src in repos.items():
        dst = os.path.join(root, 'repos', name)
        # A plain local clone: no remote credentials, every object needed by the cases.
        subprocess.run(['git', 'clone', '-q', '--no-hardlinks', '--mirror', src, dst], check=True)
        # Each repository's cases use that repository's own trust core, as on its main branch.
        own = subprocess.run(['git', '-C', dst, 'show', 'HEAD:.github/ai-review/trust-core.txt'], capture_output=True)
        if own.returncode == 0:
            pathlib.Path(root, 'work', f'trust-{name}.txt').write_bytes(own.stdout)
            trust_of[name] = f'trust-{name}.txt'
    for c in corpus:
        if c['repo'] not in repos:
            skipped.append(f'{c["repo"]}#{c["pr"]}: repository not available here'); continue
        d = os.path.join(root, 'repos', c['repo'])
        if subprocess.run(['git', '-C', d, 'cat-file', '-e', f'{c["head"]}^{{commit}}'], capture_output=True).returncode != 0:
            # A case that cannot be read is a failure, never a skip: otherwise deleting history would weaken the proof.
            cases.append(dict(id=f'{c["repo"]}#{c["pr"]}', repo=c['repo'], base=c['head'], head=c['head'], labels=[], screens=0, ai_kind='', missing=True))
            continue
        cases.append(dict(id=f'{c["repo"]}#{c["pr"]}', repo=c['repo'], base=c['base'], head=c['head'], labels=c['labels'],
                          screens=0, ai_kind=c.get('ai_kind', ''), trust=trust_of.get(c['repo'], 'trust-core.txt')))
    inv_dir, inv = build_invariants(root)
    shutil.move(inv_dir, os.path.join(root, 'repos', 'invariants'))
    cases += inv
    got = run_cases(candidate, [c for c in cases if not c.get('missing')], sandbox, root)
    failures = []
    if '__driver__' in got:
        failures.append(f'the candidate could not be run: {got["__driver__"]["err"]}')
    for c in cases:
        if c.get('missing'):
            failures.append(f'{c["id"]}: its commits are not available'); continue
        x = got.get(c['id'])
        res = x and x.get('result')
        if not isinstance(res, dict) or res.get('to_sergey') is not True:
            failures.append(f'{c["id"]}: no longer sent to Sergey' + (f' ({x["err"].strip()[-120:]})' if x and x.get('err') else ''))
    shutil.rmtree(root, ignore_errors=True)
    return dict(passed=not failures and bool(cases), cases=len(cases) - len(inv), invariants=len(inv),
                failures=failures[:20], skipped=skipped)


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument('--candidate', required=True)
    a.add_argument('--corpus', required=True)
    a.add_argument('--trust-core', required=True)
    a.add_argument('--repo', action='append', default=[], help='NAME=DIR')
    a.add_argument('--sandbox', choices=['docker', 'none'], default='docker')
    args = a.parse_args(argv)
    try:
        out = prove(args.candidate, args.corpus, args.trust_core, dict(r.split('=', 1) for r in args.repo), args.sandbox)
    except Exception as e:   # fail closed
        out = dict(passed=False, cases=0, invariants=0, failures=[f'the proof failed to run: {e}'], skipped=[])
    print(json.dumps(out))
    return 0 if out['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())

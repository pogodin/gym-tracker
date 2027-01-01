#!/usr/bin/env python3
"""Adding a scenario is free; changing what the product promises, or weakening a scenario, is the developer's.

Accepted by the developer on 2026-12-23. CI runs this file from the base commit, never from the pull request.
Usage: guard.py BASE HEAD   Exit 1 and one line per finding when the change needs the label gate:spec.

Free: new files under spec/scenarios, new cases in rules/*.json, new steps in a flow, Markdown there; in spec/proof new
cases with a test, a gap that got its test, another test or break for a case (CI plants the break again); a higher floor.
The developer: spec/ outside scenarios and proof; a scenario or case removed; a check removed, changed, reordered or made optional;
a flow added to the list of flows the browser skips; a case removed, reworded, proven on a lower level, or handed to a
person or to the list of gaps; a coverage floor lowered or removed; the guard and ci.yml themselves.
A changed tap or input is not caught here: the reviewer looks at it.
"""
import json, subprocess, sys
import yaml

CHECKS = ('assert', 'extendedWaitUntil', 'launchApp', 'stopApp', 'runFlow')   # restarting the app is how a flow proves that data was saved
CONDITIONAL = ('optional', 'when')
DEVICE_ONLY = 'scripts/flows/device-only.json'
FLOORS = 'scripts/proof/coverage-floors.json'
# How much a proof is worth: a real screen or phone more than a calculation, a promise to look by hand nothing.
RANK = {'gap': 0, 'manual': 0, 'unit': 1, 'flow': 2, 'device': 2, 'release': 2}
OWN = ('.github/workflows/ci.yml', '.github/spec-guard/')
PATHS = ('spec/', DEVICE_ONLY, FLOORS, *OWN)


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True).stdout


def key(x):
    return json.dumps(x, sort_keys=True)


def nested(step):
    """Commands inside a step (retry, repeat, runFlow with commands)."""
    for v in step.values() if isinstance(step, dict) else ():
        if isinstance(v, dict) and isinstance(v.get('commands'), list):
            return v['commands']
    return None


def checks(steps):
    out = []
    for s in steps or []:
        inner = nested(s)
        if inner is not None:
            wrapper = {n: {k: v for k, v in body.items() if k != 'commands'} for n, body in s.items()}
            if any(c in key(wrapper) for c in CONDITIONAL):   # commands that may be skipped prove less
                out += [key([wrapper, c]) for c in checks(inner)]
            else:
                out += checks(inner)
        elif (s if isinstance(s, str) else next(iter(s))).startswith(CHECKS):
            out.append(key(s))
    return out


def flow(text):
    docs = list(yaml.safe_load_all(text))
    if len(docs) != 2 or not isinstance(docs[1], list):
        raise ValueError('expected settings, "---", steps')
    return docs


def weaker_flow(old, new):
    (old_head, old_steps), (new_head, new_steps) = flow(old), flow(new)
    out = []
    if key(old_head) != key(new_head):
        out.append('its settings changed (tags decide where it runs)')
    rest = iter(checks(new_steps))
    lost = next((c for c in checks(old_steps) if c not in rest), None)   # the old checks must still be there, in order
    if lost:
        out.append(f'a check was removed, changed or moved: {lost}')
    return out


def weaker_cases(old, new):
    old, new = json.loads(old), json.loads(new)
    out = [] if key({**old, 'cases': 0}) == key({**new, 'cases': 0}) else ['something other than its cases changed']
    kept = {key(c) for c in new.get('cases', [])}
    out += [f'case removed or changed: {c.get("name", c)}' for c in old.get('cases', []) if key(c) not in kept]
    return out


def weaker_proof(old, new):
    read = lambda text: {(rule, c['case']): c['level'] for rule, cases in (yaml.safe_load(text or '') or {}).items() for c in cases or []}
    old, new = read(old), read(new)
    out = [f'case removed or reworded: {r} "{c}"' for r, c in old if (r, c) not in new]
    for (r, c), level in new.items():
        if RANK[level] < RANK.get(old.get((r, c)), 1):
            out.append(f'case without a test: {r} "{c}"' if RANK[level] == 0 else f'case proven on a lower level: {r} "{c}"')
    # A gap may become a manual check only by the developer's decision too: both rank 0, but the promise differs.
    out += [f'gap turned into a check by hand: {r} "{c}"' for (r, c), level in new.items() if level == 'manual' and old.get((r, c)) == 'gap']
    return out


def judge(status, path, old, new):
    if path == DEVICE_ONLY:
        if status == 'D':
            return ['list removed']
        added = sorted(set(json.loads(new)) - set(json.loads(old or '{}')))
        return [f'the browser would skip {n}' for n in added]
    if path == FLOORS:
        old, new = json.loads(old or '{}'), json.loads(new or '{}')
        return [f'coverage floor of {d} lowered' for d, floor in old.items() if new.get(d, 0) < floor]
    if path.startswith('spec/proof/') and path.endswith('.yaml'):
        return weaker_proof(old, new)
    if path.startswith(OWN):
        return ['the check itself']
    if not path.startswith('spec/scenarios/'):
        return ['what the product promises']
    if status == 'A' or path.endswith('.md'):
        return []
    if status == 'D':
        return ['scenario removed']
    if path.endswith('.yaml'):
        return weaker_flow(old, new)
    if path.endswith('.json'):
        return weaker_cases(old, new)
    return ['unknown kind of scenario changed']


def findings(base, head):
    base = git('merge-base', base, head).strip()   # only what this branch changed, not what main gained since
    out = []
    parts = git('diff', '--name-status', '--no-renames', '-z', base, head, '--', *PATHS).split('\0')
    for status, path in zip(parts[::2], parts[1::2]):
        old = None if status == 'A' else git('show', f'{base}:{path}')
        new = None if status == 'D' else git('show', f'{head}:{path}')
        try:
            out += [f'{path}: {why}' for why in judge(status[0], path, old, new)]
        except Exception as e:   # what cannot be read cannot be shown to be harmless
            out.append(f'{path}: cannot be read ({e})')
    return out


if __name__ == '__main__':
    found = findings(*sys.argv[1:3])
    print('\n'.join(found) or 'Nothing promised or checked before was weakened.')
    sys.exit(1 if found else 0)

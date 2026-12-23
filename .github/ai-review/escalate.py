#!/usr/bin/env python3
"""Decide whether a pull request goes to Sergey, by what the change does rather than where it lives.

Design: factory/review-policy.md, "What goes to Sergey" (escalation by effect, accepted by Sergey on 2026-12-22). Runs from main, never from the
PR, and reads the PR only as data through git. Principles:
  * The AI can only raise: its owner-type (rule 5) can send a PR to Sergey, never release one.
  * Only proof releases: a PR skips Sergey through the facts computed here, never through PR text.
  * Fails closed: anything this script cannot read counts as a reason to ask Sergey.

Usage:
  escalate.py --git-dir DIR --base REV --head REV [--trust-core FILE] [--labels a,b]
              [--screens-changed N] [--ai-kind KIND] [--rules-proof pass|fail]
Prints one JSON object: {"to_sergey": bool, "rule": n, "reasons": [...], "notes": [...]}.
"""
import argparse, fnmatch, json, re, subprocess, sys

try:
    import yaml
except ImportError:  # fail closed: without a YAML reader no workflow change can be proven harmless
    yaml = None

WORKFLOW = re.compile(r'^\.github/workflows/[^/]+\.ya?ml$')
SECRET = re.compile(r'secrets\.([A-Za-z0-9_]+)|secrets\s*:\s*inherit')
GITHUB_OWNED = ('actions/', 'github/')
PINNED = re.compile(r'^[0-9a-f]{40}$')
LEVEL = {'none': 0, 'read': 1, 'write': 2}
SCOPES = ['actions', 'attestations', 'checks', 'contents', 'deployments', 'discussions', 'id-token', 'issues',
          'models', 'packages', 'pages', 'pull-requests', 'repository-projects', 'security-events', 'statuses']
DESTRUCTIVE_SQL = re.compile(r'\b(drop\s+(table|column|index|view)|delete\s+from|truncate|rename\s+(to|column)|alter\s+table\s+\S+\s+drop)\b', re.I)
# The rules themselves. A change to them that touches no other trust-core file may skip Sergey, but only when
# prove_rules.py, run from main, shows that every past decision of his and every invariant still reaches him.
RULE_FILES = ('.github/ai-review/escalate.py',)
OWNER_KINDS = ['money', 'security-access', 'store-release', 'irreversible-data', 'direction', 'spec-feature',
               'ui-layout', 'ui-wording', 'architecture', 'review-rules', 'decision-record', 'dispute',
               # the reviewer's own vocabulary for decision cards
               'ui', 'spec', 'cost', 'security', 'factory-rules']


class Repo:
    def __init__(self, git_dir):
        self.dir = git_dir

    def git(self, *args):
        return subprocess.run(['git', '-C', self.dir, *args], capture_output=True, text=True, check=True).stdout

    def show(self, rev, path):
        r = subprocess.run(['git', '-C', self.dir, 'show', f'{rev}:{path}'], capture_output=True)
        return r.stdout.decode('utf-8', 'replace') if r.returncode == 0 else None


def glob_re(pattern):
    """Glob with ** (any depth) and * (one path segment)."""
    out, i = '', 0
    while i < len(pattern):
        if pattern.startswith('**/', i):
            out += '(?:.*/)?'; i += 3
        elif pattern.startswith('**', i):
            out += '.*'; i += 2
        elif pattern[i] == '*':
            out += '[^/]*'; i += 1
        elif pattern[i] == '?':
            out += '[^/]'; i += 1
        else:
            out += re.escape(pattern[i]); i += 1
    return re.compile(out + '$')


def load_patterns(path):
    if not path:
        return []
    with open(path) as f:
        return [glob_re(l.strip()) for l in f if l.strip() and not l.lstrip().startswith('#')]


# ---------- workflows ----------

def perms(value):
    """Permissions as {scope: level}. A missing block means the repository default: count it as write-all."""
    if value is None or value == 'write-all':
        return {s: 2 for s in SCOPES}
    if value == 'read-all':
        return {s: 1 for s in SCOPES}
    if value == {} :
        return {s: 0 for s in SCOPES}
    if isinstance(value, dict):
        out = {s: 0 for s in SCOPES}
        for k, v in value.items():
            out[str(k)] = LEVEL.get(str(v), 2)
        return out
    raise ValueError(f'unknown permissions value {value!r}')


def triggers(wf):
    return wf.get('on', wf.get(True))   # PyYAML reads the key `on` as True


def is_check(wf):
    t = triggers(wf)
    names = [t] if isinstance(t, str) else list(t or [])
    return any(n in ('pull_request', 'pull_request_target', 'push', 'merge_group') for n in names)


def jobs(wf):
    j = wf.get('jobs') or {}
    if not isinstance(j, dict):
        raise ValueError('jobs is not a mapping')
    return j


def dump(x):
    return json.dumps(x, sort_keys=True, default=str)


def holds_power(wf, job):
    """A job holds power if it can read a secret or write to the repository."""
    text = dump(job) + dump(wf.get('env') or {})
    if SECRET.search(text):
        return True
    p = perms(job.get('permissions', wf.get('permissions')))
    return any(v >= 2 for v in p.values())


def steps(job):
    s = job.get('steps') or []
    if not isinstance(s, list):
        raise ValueError('steps is not a list')
    return [x for x in s if isinstance(x, dict)]


def action_refs(wf):
    out = []
    for jid, job in jobs(wf).items():
        if isinstance(job, dict) and isinstance(job.get('uses'), str):
            out.append(job['uses'])
        for st in steps(job) if isinstance(job, dict) else []:
            if isinstance(st.get('uses'), str):
                out.append(st['uses'])
    return out


def split_ref(uses):
    name, _, ref = uses.partition('@')
    return name, ref


def only_action_versions(old_text, new_text):
    """True if two workflow texts differ only in the version after '@' on `uses:` lines (and its comment)."""
    if old_text is None or new_text is None:
        return False
    norm = lambda t: re.sub(r'^(\s*(?:-\s+)?uses:\s*[^@\s]+)@\S+(?:\s+#.*)?$', r'\1', t, flags=re.M)
    return old_text != new_text and norm(old_text) == norm(new_text)


def compare_workflow(path, old_text, new_text):
    """Returns (gains, weakened, notes) for one workflow file."""
    gains, weak, notes = [], [], []
    if yaml is None:
        return [f'{path}: no YAML reader, cannot prove the change harmless'], [], []
    try:
        old = yaml.safe_load(old_text) if old_text is not None else None
        new = yaml.safe_load(new_text) if new_text is not None else None
    except yaml.YAMLError:
        return [f'{path}: cannot be read as YAML'], [], []
    if new is None and old is not None:
        return ([], [f'{path}: check workflow removed'], []) if isinstance(old, dict) and is_check(old) else ([], [], [f'{path}: workflow removed'])
    if not isinstance(new, dict) or (old is not None and not isinstance(old, dict)):
        return [f'{path}: not a workflow mapping'], [], []

    new_jobs = jobs(new)
    if old is None:
        powered = [j for j, job in new_jobs.items() if isinstance(job, dict) and holds_power(new, job)]
        if powered:
            gains.append(f'{path}: new workflow with secrets or write access (jobs {", ".join(powered)})')
        else:
            notes.append(f'{path}: new workflow without secrets or write access')
        for uses in action_refs(new):
            name, _ = split_ref(uses)
            if not name.startswith('./') and not name.startswith(GITHUB_OWNED):
                gains.append(f'{path}: third-party action {name}')
        return gains, weak, notes

    old_jobs = jobs(old)
    if dump(triggers(old)) != dump(triggers(new)):
        moved = schedule_moved(old, new, old_text, new_text)
        if moved:
            notes.append(f'{path}: {moved}')
        else:
            gains.append(f'{path}: triggers changed')

    old_secrets = {m.group(0) for m in SECRET.finditer(old_text)}
    for s in sorted({m.group(0) for m in SECRET.finditer(new_text)} - old_secrets):
        gains.append(f'{path}: new secret reference {s}')

    old_actions = {split_ref(u)[0]: split_ref(u)[1] for u in action_refs(old)}
    for uses in action_refs(new):
        name, ref = split_ref(uses)
        if name.startswith('./'):
            continue
        if name not in old_actions:
            if not name.startswith(GITHUB_OWNED):
                gains.append(f'{path}: new third-party action {name}')
        elif PINNED.match(old_actions[name]) and not PINNED.match(ref):
            gains.append(f'{path}: action {name} is no longer pinned to a commit')

    check = is_check(old)   # only a workflow that runs on pull requests or pushes is a check that can be weakened
    for jid in old_jobs:
        if jid not in new_jobs and check:
            weak.append(f'{path}: job {jid} removed')
    for jid, job in new_jobs.items():
        if not isinstance(job, dict):
            gains.append(f'{path}: job {jid} cannot be read'); continue
        np_ = perms(job.get('permissions', new.get('permissions')))
        if jid not in old_jobs:
            if holds_power(new, job):
                gains.append(f'{path}: new job {jid} with secrets or write access')
            continue
        ojob = old_jobs[jid]
        if not isinstance(ojob, dict):
            gains.append(f'{path}: job {jid} cannot be read'); continue
        op = perms(ojob.get('permissions', old.get('permissions')))
        wider = sorted(s for s in np_ if np_[s] > op.get(s, 0))
        if wider:
            gains.append(f'{path}: job {jid} gets wider permissions ({", ".join(wider)})')
        if check and dump(ojob.get('if')) != dump(job.get('if')):
            weak.append(f'{path}: condition of job {jid} changed')
        if check and job.get('continue-on-error') and not ojob.get('continue-on-error'):
            weak.append(f'{path}: job {jid} may now fail without failing the check')
        os_, ns = steps(ojob), steps(job)
        if check and len(ns) < len(os_):
            weak.append(f'{path}: job {jid} lost {len(os_) - len(ns)} step(s)')
        old_ifs = {dump(s.get('if')) for s in os_}
        for st in ns:
            if check and 'if' in st and dump(st['if']) not in old_ifs:
                weak.append(f'{path}: job {jid} has a new step condition')
                break
        if check and any(st.get('continue-on-error') for st in ns) and not any(st.get('continue-on-error') for st in os_):
            weak.append(f'{path}: a step of job {jid} may now fail without failing the check')
    return gains, weak, notes


CRON_REF = re.compile(r"""github\.event\.schedule\s*[!=]=\s*['"]([^'"]+)['"]|['"]([^'"]+)['"]\s*[!=]=\s*github\.event\.schedule""")


def cron_field(text, lo, hi):
    """The values one cron field allows, or None when this script does not understand it."""
    out = set()
    for part in text.split(','):
        m = re.fullmatch(r'(\*|\d+(?:-\d+)?)(?:/(\d+))?', part)
        if not m:
            return None
        rng, step = m.group(1), int(m.group(2) or 1)
        if rng == '*':
            a, b = lo, hi
        elif '-' in rng:
            a, b = map(int, rng.split('-'))
        else:
            a = b = int(rng)
            if m.group(2):
                b = hi
        if step < 1 or a < lo or b > hi or a > b:
            return None
        out.update(range(a, b + 1, step))
    return out


def runs_per_year(cron):
    """How many times a cron line fires in a non-leap year, or None if it cannot be read."""
    import datetime
    f = str(cron).split()
    if len(f) != 5:
        return None
    mins, hours, dom, mon, dow = (cron_field(f[0], 0, 59), cron_field(f[1], 0, 23), cron_field(f[2], 1, 31),
                                  cron_field(f[3], 1, 12), cron_field(f[4], 0, 7))
    if None in (mins, hours, dom, mon, dow):
        return None
    dow = {d % 7 for d in dow}
    day, n = datetime.date(2027, 1, 1), 0
    while day.year == 2027:
        wd = (day.weekday() + 1) % 7   # cron: 0 is Sunday
        restricted_dom, restricted_dow = f[2] != '*', f[4] != '*'
        if restricted_dom and restricted_dow:
            hit = day.day in dom or wd in dow
        else:
            hit = day.day in dom and wd in dow
        if hit and day.month in mon:
            n += len(mins) * len(hours)
        day += datetime.timedelta(days=1)
    return n


def schedule_moved(old, new, old_text, new_text):
    """A note when the only trigger change is new times for an existing schedule that runs no more often and
    whose `github.event.schedule` conditions still match; otherwise None (and the change goes to Sergey)."""
    to, tn = triggers(old), triggers(new)
    if not isinstance(to, dict) or not isinstance(tn, dict) or set(to) != set(tn) or 'schedule' not in to:
        return None
    if any(dump(to[k]) != dump(tn[k]) for k in to if k != 'schedule'):
        return None
    def crons(t):
        sched = t.get('schedule')
        if not isinstance(sched, list) or not sched or not all(isinstance(x, dict) and set(x) == {'cron'} for x in sched):
            return None
        return [str(x['cron']) for x in sched]
    oc, nc = crons(to), crons(tn)
    if oc is None or nc is None:
        return None
    before, after = [runs_per_year(c) for c in oc], [runs_per_year(c) for c in nc]
    if None in before or None in after or sum(after) > sum(before):
        return None
    refs = lambda text: {a or b for a, b in CRON_REF.findall(text)}
    old_refs, new_refs = refs(old_text) & set(oc), refs(new_text)
    if 'github.event.schedule' in new_text and (not new_refs <= set(nc) or len(new_refs) < len(old_refs)):
        return None
    return f'schedule moved ({", ".join(oc)} -> {", ".join(nc)}), no more runs than before'


def run_by_powered_job(repo, rev, path):
    """Workflows on `rev` whose jobs holding secrets or write access mention this file."""
    found = []
    for wf_path in repo.git('ls-tree', '-r', '--name-only', rev, '.github/workflows/').split():
        text = repo.show(rev, wf_path) or ''
        if path not in text and path.split('/')[-1] not in text:
            continue
        try:
            wf = yaml.safe_load(text) if yaml else None
        except yaml.YAMLError:
            return [wf_path]
        if not isinstance(wf, dict):
            return [wf_path]
        for jid, job in jobs(wf).items():
            if isinstance(job, dict) and (path in dump(job) or path.split('/')[-1] in dump(job)) and holds_power(wf, job):
                found.append(f'{wf_path}#{jid}')
    return found


# ---------- other signals ----------

def destructive_sql(path, status, old_text, new_text):
    if status == 'M' and old_text is not None:
        return f'{path}: edits a migration that may already have run'
    if status == 'D':
        return f'{path}: deletes a migration'
    added = new_text or ''
    m = DESTRUCTIVE_SQL.search(re.sub(r'--[^\n]*', '', added))
    return f'{path}: destructive statement "{m.group(0)}"' if m else None


def new_dependencies(old_text, new_text):
    def deps(t):
        try:
            j = json.loads(t or '{}')
        except ValueError:
            return set()
        return {n for k in ('dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies')
                for n in (j.get(k) or {})}
    return sorted(deps(new_text) - deps(old_text))


def fingerprint(repo, base, head, paths):
    """The PR's own added and removed lines in these files, without positions: equal fingerprints in two repos
    mean the same change (a twin-repo copy of a change Sergey already signed)."""
    base = repo.git('merge-base', base, head).strip()
    out = []
    for path in sorted(paths):
        diff = repo.git('diff', '--no-ext-diff', '--no-renames', '-U0', base, head, '--', path)
        out.append(path)
        out += [l for l in diff.splitlines() if l[:1] in '+-' and not l.startswith(('+++', '---'))]
    return '\n'.join(out)


def classify(repo, base, head, trust=(), labels=(), screens_changed=0, ai_kind='', owner_kinds=OWNER_KINDS, rules_proof=''):
    base = repo.git('merge-base', base, head).strip()
    changes = []
    for line in repo.git('diff', '--name-status', '--no-renames', base, head).splitlines():
        status, path = line.split('\t', 1)
        changes.append((status[0], path))

    gate = sorted(l for l in labels if l.startswith('gate:'))
    if int(screens_changed or 0) > 0 or gate:
        why = ([f'{screens_changed} screen(s) look different'] if int(screens_changed or 0) > 0 else []) + \
              [f'label {g}' for g in gate]
        return dict(to_sergey=True, rule=1, reasons=why, notes=[])

    core, gains, weak, other, notes = [], [], [], [], []
    for status, path in changes:
        old_text = repo.show(base, path) if status != 'A' else None
        new_text = repo.show(head, path) if status != 'D' else None
        if any(p.match(path) for p in trust):
            if WORKFLOW.match(path) and status == 'M' and only_action_versions(old_text, new_text):
                g, _, _ = compare_workflow(path, old_text, new_text)   # still catches a lost pin or a new action
                gains += g
                notes.append(f'{path}: only action versions changed')
            else:
                core.append(f'{path}: trust core')
            continue
        if WORKFLOW.match(path):
            g, w, n = compare_workflow(path, old_text, new_text)
            gains += g; weak += w; notes += n
        elif path.startswith('.github/') and re.search(r'(\.(sh|py|js|mjs|cjs|ts|rb|pl)|/[^./]+)$', path):
            users = sorted(set(run_by_powered_job(repo, base, path) + run_by_powered_job(repo, head, path)))
            if users:
                gains.append(f'{path}: run by a job with secrets or write access ({", ".join(users)})')
        elif fnmatch.fnmatch(path, 'spec/features/*'):
            other.append(f'{path}: product behaviour (spec feature)')
        elif re.search(r'(^|/)migrations/[^/]+\.(sql|ts|js)$', path) and not re.search(r'(^|/)index\.(ts|js)$|\.test\.', path):
            d = destructive_sql(path, status, old_text, new_text) if path.endswith('.sql') else None
            other.append(d or f'{path}: changes stored data (migration)')
        elif path.startswith('docs/decisions/'):
            other.append(f'{path}: records a decision')
        elif path.endswith('package.json') and '/node_modules/' not in path:
            for dep in new_dependencies(old_text, new_text):
                notes.append(f'{path}: new dependency {dep}')

    rule_paths = [c for c in core if c.split(': ')[0] in RULE_FILES]
    if rule_paths and len(rule_paths) == len(core):
        if rules_proof == 'pass':
            notes += [f'{c.split(": ")[0]}: escalation rules changed; proven from main that every past decision of Sergey '
                      f'and every invariant still reaches him (prove_rules.py)' for c in rule_paths]
            core = []
        else:
            core = [f'{c}: escalation rules changed and {"the proof failed" if rules_proof == "fail" else "no proof was run"}'
                    for c in core]
    reasons = core + gains + weak + other
    if reasons:
        return dict(to_sergey=True, rule=3, reasons=reasons, notes=notes)
    if ai_kind and ai_kind in owner_kinds:
        return dict(to_sergey=True, rule=5, reasons=[f'the reviewer names an owner decision: {ai_kind}'], notes=notes)
    return dict(to_sergey=False, rule=6, reasons=[], notes=notes)


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument('--git-dir', required=True)
    a.add_argument('--base', required=True)
    a.add_argument('--head', required=True)
    a.add_argument('--trust-core')
    a.add_argument('--labels', default='')
    a.add_argument('--screens-changed', default='0')
    a.add_argument('--ai-kind', default='')
    a.add_argument('--rules-proof', default='', help='pass or fail: the result of prove_rules.py on this PR')
    args = a.parse_args(argv)
    try:
        out = classify(Repo(args.git_dir), args.base, args.head, load_patterns(args.trust_core),
                       [l for l in args.labels.split(',') if l], args.screens_changed or 0, args.ai_kind,
                       rules_proof=args.rules_proof)
    except Exception as e:  # fail closed
        out = dict(to_sergey=True, rule=0, reasons=[f'the classifier failed: {e}'], notes=[])
    print(json.dumps(out))


if __name__ == '__main__':
    main()

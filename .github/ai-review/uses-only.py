#!/usr/bin/env python3
"""Exit 0 if every PR file given on stdin (GitHub 'pulls/files' JSON) only changes the
version of actions on `uses:` lines: same actions removed and added, only the part after
'@' (and a trailing comment) differs. Used to let Dependabot action bumps skip the forced
escalation for .github/ (Sergey's decision on dim-forge#88, 2026-12-22)."""
import json, re, sys
from collections import Counter

USES = re.compile(r'^\s*(?:-\s+)?uses:\s*([^@\s]+)@\S+(?:\s+#.*)?$')
files = json.load(sys.stdin)
for f in files:
    if f.get('status') != 'modified' or 'patch' not in f:
        sys.exit(f"{f['filename']}: not a plain modification")
    removed, added = Counter(), Counter()
    for line in f['patch'].splitlines():
        if line.startswith('@@') or not line or line[0] not in '+-':
            continue
        m = USES.match(line[1:])
        if not m:
            sys.exit(f"{f['filename']}: changes a line that is not a 'uses:' version: {line[:80]}")
        (removed if line[0] == '-' else added)[m.group(1)] += 1
    if removed != added:
        sys.exit(f"{f['filename']}: the set of actions changed, not only their versions")
print("only action versions changed")

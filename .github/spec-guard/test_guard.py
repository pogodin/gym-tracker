"""python3 -m unittest discover -s .github/spec-guard"""
import json, os, subprocess, tempfile, unittest
import guard

FLOW = '''appId: a
tags: [x]
---
- launchApp: { clearState: true }
- tapOn: "Save"
- assertVisible: "Saved"
- stopApp
- assertVisible: { id: "list" }
'''
CASES = json.dumps({'rule': 'WR-1', 'cases': [{'name': 'one', 'input': 1, 'expected': 2}]})


class Weakening(unittest.TestCase):
    def flow(self, old, new):
        return guard.judge('M', 'spec/scenarios/flows/f.yaml', FLOW, FLOW.replace(old, new))

    def test_free(self):
        self.assertEqual(self.flow('- stopApp', '- assertVisible: "More"\n- stopApp'), [])
        self.assertEqual(self.flow('- tapOn: "Save"', '- tapOn: { id: "save" }   # comment'), [])
        self.assertEqual(guard.judge('A', 'spec/scenarios/flows/new.yaml', None, FLOW), [])
        self.assertEqual(guard.judge('M', 'spec/scenarios/README.md', 'a', 'b'), [])
        more = json.loads(CASES); more['cases'].append({'name': 'two'})
        self.assertEqual(guard.judge('M', 'spec/scenarios/rules/r.json', CASES, json.dumps(more)), [])

    def test_flow_weakened(self):
        self.assertTrue(self.flow('- assertVisible: "Saved"\n', ''))
        self.assertTrue(self.flow('"Saved"', '".*"'))
        self.assertTrue(self.flow('- stopApp\n', ''))
        self.assertTrue(self.flow('- assertVisible: "Saved"', '- assertVisible: { text: "Saved", optional: true }'))
        self.assertTrue(self.flow('tags: [x]', 'tags: [skip]'))
        self.assertTrue(self.flow('- assertVisible: "Saved"\n- stopApp', '- stopApp\n- assertVisible: "Saved"'))
        self.assertTrue(self.flow('- assertVisible: "Saved"',
                                  '- runFlow: { when: { visible: "Saved" }, commands: [ { assertVisible: "Saved" } ] }'))
        self.assertTrue(guard.judge('D', 'spec/scenarios/flows/f.yaml', FLOW, None))

    def test_retry_keeps_its_checks(self):
        self.assertEqual(self.flow('- assertVisible: "Saved"', '- retry: { maxRetries: 2, commands: [ { assertVisible: "Saved" } ] }'), [])

    def test_rules_weakened(self):
        self.assertTrue(guard.judge('M', 'spec/scenarios/rules/r.json', CASES, CASES.replace('"expected": 2', '"expected": 3')))
        self.assertTrue(guard.judge('M', 'spec/scenarios/rules/r.json', CASES, CASES.replace('WR-1', 'WR-2')))

    def test_proof_map(self):
        proof = '''WR-1:
  - { case: One., level: flow, check: a, break: { file: b, find: c, replace: d } }
  - { case: Two., level: gap, reason: not built }
'''
        change = lambda old, new: guard.judge('M', 'spec/proof/w.yaml', proof, proof.replace(old, new))
        self.assertEqual(change('find: c', 'find: x'), [])
        self.assertEqual(change('level: gap, reason: not built', 'level: unit, check: a'), [])
        self.assertEqual(guard.judge('M', 'spec/proof/w.yaml', proof, proof + '  - { case: Three., level: unit }\n'), [])
        self.assertEqual(guard.judge('A', 'spec/proof/n.yaml', None, 'WR-2:\n  - { case: New., level: flow }\n'), [])
        self.assertTrue(change('case: One.', 'case: Less.'))
        self.assertTrue(change('level: flow', 'level: unit'))
        self.assertTrue(change('level: flow', 'level: manual'))
        self.assertTrue(change('level: gap', 'level: manual'))
        self.assertTrue(change('  - { case: Two., level: gap, reason: not built }\n', ''))
        self.assertTrue(guard.judge('M', 'spec/proof/w.yaml', proof, proof + '  - { case: Three., level: gap }\n'))
        self.assertTrue(guard.judge('D', 'spec/proof/w.yaml', proof, None))

    def test_coverage_floors(self):
        floor = lambda new: guard.judge('M', guard.FLOORS, '{"src/a/**": 90}', new)
        self.assertEqual(floor('{"src/a/**": 91, "src/b/**": 10}'), [])
        self.assertTrue(floor('{"src/a/**": 89}'))
        self.assertTrue(floor('{}'))

    def test_always_sergey(self):
        self.assertTrue(guard.judge('A', 'spec/features/new.md', None, 'x'))
        self.assertTrue(guard.judge('M', 'spec/README.md', 'a', 'b'))
        self.assertTrue(guard.judge('M', '.github/workflows/ci.yml', 'a', 'b'))
        self.assertTrue(guard.judge('M', guard.DEVICE_ONLY, '{"a": "why"}', '{"a": "why", "b": "why"}'))
        self.assertEqual(guard.judge('M', guard.DEVICE_ONLY, '{"a": "why"}', '{}'), [])

    def test_through_git(self):
        with tempfile.TemporaryDirectory() as d:
            here = os.getcwd(); os.chdir(d)
            try:
                run = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], check=True, capture_output=True)
                run('init', '-q', '-b', 'main'); os.makedirs('spec/scenarios/flows')
                for name in 'fg':
                    with open(f'spec/scenarios/flows/{name}.yaml', 'w') as f: f.write(FLOW)
                run('add', '.'); run('commit', '-qm', 'a'); run('tag', 'base')
                with open('spec/scenarios/flows/n.yaml', 'w') as f: f.write(FLOW)
                run('add', '.'); run('commit', '-qm', 'b')
                self.assertEqual(guard.findings('base', 'HEAD'), [])
                run('mv', 'spec/scenarios/flows/f.yaml', 'spec/scenarios/flows/_f.yaml')   # a rename can hide a flow
                with open('spec/scenarios/flows/g.yaml', 'w') as f: f.write('broken: [')
                run('add', '.'); run('commit', '-qm', 'c')
                self.assertEqual(len(guard.findings('base', 'HEAD')), 2)
            finally:
                os.chdir(here)


if __name__ == '__main__':
    unittest.main()

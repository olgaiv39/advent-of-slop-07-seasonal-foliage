import copy
import hashlib
import json
import shutil
from statistics import mean
import subprocess
import tempfile
import unittest
from pathlib import Path

from pipeline.verify_research_export import replay, verify

def example():
    conf = {"schemaVersion": 1, "modelVersion": "jonkershoek-sensor-research-1",
            "datasetVersion": "jonkershoek-2021-2025-a43d211f", "seed": 17011, "method": "idw",
            "date": "2025-01-19", "withheld": [1], "sensors": [{"cell": 0}],
            "failure": {"offline": [], "dropout": 0, "clusterCell": 65, "radiusKm": 0, "clusterLoss": 0,
                        "region": "none", "delayDays": 0, "stalePolicy": "use", "noiseStd": 0, "bias": 0}}
    sha = "91b27491993f5801298bbd4265e27ba7ee001cc5"
    provenance = {key:conf[key] for key in ("modelVersion", "datasetVersion", "seed")}
    provenance.update({"manifestSha256": "a43d211f5209da819490c5f7d7ba6cf00155e42cfab847804841176fb06def64",
                       "coefficientsSha256": hashlib.sha256(Path("public/data/model/coefficients.json").read_bytes()).hexdigest(),
                       "applicationRevision":sha,"manifest":f"https://github.com/example/example/blob/{sha}/public/data/provenance.json",
                       "evidenceType":"synthetic_sensor_experiment"})

    def arm(estimate, residual):
        return {"observations":[{"cell":0,"value":0.5}],"estimate":[estimate]*144,"std":None,
                "evaluation":[{"cell":1,"estimate":estimate,"residual":residual,"std":None}],
                "metrics":{"active":1,"evaluated":1,"rmse":abs(residual),"mae":abs(residual),
                           "signed":residual,"max":abs(residual),"coverage95":None,
                           "meanIntervalWidth":None,"spread":None}}
    return {"schemaVersion":2,"configuration":conf,"baselineConfiguration":copy.deepcopy(conf),
            "evaluation":{"withheld":[1]},"provenance":provenance,
            "result":{"withheld":[1],"relativeDegradation":0.5,"baseline":arm(0.7,0.2),"degraded":arm(0.2,-0.3)}}

class EvidenceVerification(unittest.TestCase):
    def test_digest_and_metric_recompute(self):
        value = verify(example(), Path("public/data"))
        self.assertEqual(value["checkedInputFiles"], ["provenance.json", "model/coefficients.json",
                                                   "chirps.json", "daily.json", "field.json",
                                                   "terrain.json", "vegetation.json"])
        self.assertAlmostEqual(value["baseline"]["rmse"], 0.2)
        self.assertAlmostEqual(value["degraded"]["rmse"], 0.3)

    def test_extended_payload_cannot_replay_with_a_legacy_snapshot(self):
        value = example()
        for section in ('provenance', 'configuration', 'baselineConfiguration'):
            value[section]['datasetVersion'] = 'jonkershoek-2021-2026-eab55525'
        value['provenance'].update(manifestSha256='eab555254f0eee62110354e3889d6bce2ac67a377553a0c19fe5dee25cc12104',
                                   start='2021-01-01', end='2026-11-30')
        self.assertEqual(len(verify(value, Path('public/data-2026'))['checkedInputFiles']), 7)
        with self.assertRaisesRegex(ValueError, 'Dataset digest mismatch'):
            verify(value, Path('public/data'))
        value['configuration']['date'] = value['baselineConfiguration']['date'] = '2026-12-01'
        with self.assertRaisesRegex(ValueError, 'Date outside'):
            verify(value)

    def test_rejects_modified_payload_with_unchanged_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory) / "data"
            shutil.copytree("public/data", data)
            daily = data / "daily.json"
            daily.write_bytes(daily.read_bytes().replace(b"2021", b"2022", 1))
            with self.assertRaisesRegex(ValueError, "Dataset payload mismatch: daily.json"):
                verify(example(), data)

    def test_boolean_cell_identifiers_are_invalid(self):
        value = example()
        value["result"]["baseline"]["evaluation"][0]["cell"] = True
        with self.assertRaisesRegex(ValueError, "alignment mismatch"):
            verify(value)
        value = example()
        value["result"]["degraded"]["observations"][0]["cell"] = False
        with self.assertRaisesRegex(ValueError, "observation mismatch"):
            verify(value)

    def test_schema_one_recalculates_metrics(self):
        value = example()
        value["schemaVersion"] = 1
        self.assertEqual(verify(value)["degraded"]["evaluated"], 1)

    def test_no_observation_arm_uses_null(self):
        value = example()
        arm = value["result"]["degraded"]
        arm["observations"][0]["value"] = None
        arm["estimate"] = None
        arm["evaluation"] = []
        arm["metrics"] = {key:0 if key in ("active","evaluated") else None for key in arm["metrics"]}
        value["result"]["relativeDegradation"] = None
        self.assertIsNone(verify(value)["degraded"]["rmse"])

    def test_rejects_independent_signature_and_alignment_errors(self):
        value = example()
        value["provenance"]["manifestSha256"] = "0"*64
        with self.assertRaisesRegex(ValueError, "fingerprint mismatch"):
            verify(value)
        value = example()
        value["result"]["baseline"]["metrics"]["rmse"] = 0.1
        with self.assertRaisesRegex(ValueError, "Inconsistent metric"):
            verify(value)
        value = example()
        value["result"]["baseline"]["evaluation"][0]["cell"] = 2
        with self.assertRaisesRegex(ValueError, "alignment mismatch"):
            verify(value)
        value = example()
        a = value["result"]["degraded"]
        a["estimate"] = [0.21]*144
        a["evaluation"][0]["estimate"] = 0.21
        with self.assertRaisesRegex(ValueError, "reference mismatch"):
            verify(value)
        value = example()
        value["result"]["baseline"]["evaluation"][0]["residual"] = float("nan")
        with self.assertRaisesRegex(ValueError, "Malformed evaluation row"):
            verify(value)


@unittest.skipUnless(Path('dist/model/index.js').is_file(), 'Replay tests require pnpm build')
class EvidenceReplay(unittest.TestCase):
    data = Path('public/data')
    model = Path('dist/model')

    @classmethod
    def setUpClass(cls):
        fixtures = subprocess.check_output(['node', 'tests/research-replay-fixtures.mjs'], timeout=30)
        cls.examples = json.loads(fixtures)

    def test_paired_model_gp_idw_and_unobserved(self):
        for value in self.examples.values():
            with self.subTest(method=value['configuration']['method']):
                result = replay(value, self.data, self.model)
                self.assertTrue(result['modelReplay']['verified'])
                self.assertFalse(result['optionalStudySummariesVerified'])
                self.assertEqual(len(result['checkedInputFiles']), 7)

    def test_legacy_replay_uses_the_pinned_release(self):
        value = copy.deepcopy(self.examples['gp'])
        value['schemaVersion'] = 1
        for key in ('applicationRevision', 'manifestSha256', 'coefficientsSha256'):
            del value['provenance'][key]
        del value['reproduction']
        self.assertEqual(len(replay(value, self.data, self.model)['checkedInputFiles']), 7)
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory) / 'data'
            shutil.copytree(self.data, data)
            coefficients = data / 'model/coefficients.json'
            coefficients.write_bytes(coefficients.read_bytes() + b' ')
            with self.assertRaisesRegex(ValueError, 'Replay data differs from the pinned release'):
                replay(value, data, self.model)

    def test_rejects_consistently_altered_observation_and_spread(self):
        changed = copy.deepcopy(self.examples['gp'])
        reading = changed['result']['baseline']['observations'][0]
        reading['value'] = .99 if reading['value'] < .5 else .01
        verify(changed, self.data)
        with self.assertRaisesRegex(ValueError, r'result.baseline.observations\[0\].value'):
            replay(changed, self.data, self.model)
        changed = copy.deepcopy(self.examples['gp'])
        arm = changed['result']['degraded']
        arm['std'] = [spread * .5 for spread in arm['std']]
        for row in arm['evaluation']:
            row['std'] = arm['std'][row['cell']]
        spread = mean(row['std'] for row in arm['evaluation'])
        arm['metrics'].update(spread=spread, meanIntervalWidth=3.92*spread,
                              coverage95=mean(abs(row['residual']) <= 1.96*row['std'] for row in arm['evaluation']))
        verify(changed, self.data)
        with self.assertRaisesRegex(ValueError, r'result.degraded.std\[0\]'):
            replay(changed, self.data, self.model)

    def test_rejects_status_only_observation_change(self):
        changed = copy.deepcopy(self.examples['gp'])
        rows = changed['result']['degraded']['observations']
        index, reading = next((index, row) for index, row in enumerate(rows) if row['value'] is not None)
        reading['status'] = 'active' if reading['status'] != 'active' else 'stale'
        verify(changed, self.data)
        with self.assertRaisesRegex(ValueError, rf'result\.degraded\.observations\[{index}\]\.status'):
            replay(changed, self.data, self.model)

    def test_rejects_consistent_wrong_seed_model_and_dataset(self):
        for key, value, message in [('seed', 42, 'Replay numeric mismatch'),
                                    ('modelVersion', 'unknown', 'Model replay rejected'),
                                    ('datasetVersion', 'unknown-a43d211f', 'Unknown dataset version')]:
            with self.subTest(key=key):
                changed = copy.deepcopy(self.examples['gp'])
                for section in ('provenance', 'configuration', 'baselineConfiguration'):
                    changed[section][key] = value
                if key != 'datasetVersion':
                    verify(changed, self.data)
                with self.assertRaisesRegex(ValueError, message):
                    replay(changed, self.data, self.model)

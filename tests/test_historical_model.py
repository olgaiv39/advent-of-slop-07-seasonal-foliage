"""Scientific regression tests for historical pairing and chronological evaluation."""

import json
import unittest
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from pipeline.exploratory import audit, comparison
from pipeline.historical import antecedent, landsat_mask, previous_intervals, recent

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / 'public' / 'data' / 'model'


class HistoricalModelTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = json.loads((MODEL / 'historical-match.json').read_text())
        cls.result = audit(cls.snapshot)

    def test_matches_preserve_site_records_and_isolation(self):
        raw = json.loads((MODEL.parent / 'field.json').read_text())
        original = {r['id']: r for r in raw['observations'] if r['scope'] == 'window'}
        records = self.snapshot['field_observations']
        self.assertEqual(len(records), 51)
        self.assertEqual(len(self.snapshot['events']), 14)
        self.assertEqual(len(original), len(records))
        for row in records:
            source = original[row['id']]
            self.assertEqual((row['isolated'], row['taxon'], row['sample_date'], row['lfmc_pct_dry_mass']),
                             (source['isolated'], source['taxon'], source['date'], source['lfmc_pct_dry_mass']))
        summary = self.result['match_summary']
        self.assertEqual(summary['isolated'], 4)
        self.assertEqual(summary['weather_matched_non_isolated_means'], 47)
        self.assertEqual(summary['weather_and_optical_dates'], 2)

    def test_rain_is_strictly_antecedent_and_missing_windows_remain_null(self):
        day = date(2017, 2, 1)
        values = {(day-timedelta(days=i)).isoformat(): 1 for i in range(1,31)}
        values[day.isoformat()] = 800
        values['2017-01-30'] = 2
        result = antecedent(values,day)
        self.assertEqual((result['rain_7d_mm'],result['rain_14d_mm'],result['rain_30d_mm']),(8,15,31))
        self.assertEqual(result['days_since_2mm_rain'],2)
        del values['2017-01-31']
        result = antecedent(values,day)
        self.assertIsNone(result['rain_7d_mm'])
        self.assertTrue(result['rain_window_censored'])
        self.assertFalse(recent('2017-02-01',day))
        self.assertTrue(recent('2017-01-22',day))
        self.assertFalse(recent('2017-01-21',day))

    def test_query_windows_merge_nearby_dates(self):
        dates = [date(2017,1,1),date(2017,1,8),date(2017,8,7)]
        self.assertEqual(previous_intervals(dates),[(date(2016,12,2),dates[1]),(date(2017,7,8),dates[2])])

    def test_cloud_water_saturation_mask(self):
        quality = np.array([64, 8, 16, 128, 64, np.nan, 2, 4, 32, 1])
        saturation = np.array([0, 0, 0, 0, 2, 0, 0, 0, 0, 0])
        self.assertEqual(landsat_mask(quality,saturation).tolist(),[True]+[False]*9)

    def test_rolls_forward_after_training_only_and_assesses_isolation(self):
        models = self.result['modelling']
        clean = models['predictions_excluding_isolated']
        flagged = models['predictions_including_isolated']
        self.assertEqual((len(clean),len(flagged)),(6,7))
        self.assertEqual(sum(r['isolated'] for r in flagged),1)
        for row in clean+flagged:
            self.assertLess(max(row['train_dates']),row['sample_date'])
        with self.assertRaisesRegex(ValueError,'training'):
            comparison([clean[0]],clean[0])
        future = deepcopy(self.snapshot)
        last_day = max(r['sample_date'] for r in future['field_observations'])
        for row in future['field_observations']:
            if row['sample_date'] == last_day:
                row['lfmc_pct_dry_mass'] += 100
        amended = audit(future)['modelling']['predictions_excluding_isolated']
        self.assertEqual(clean[:-1],amended[:-1])
        self.assertEqual(clean[-1]['ridge'],amended[-1]['ridge'])
        self.assertNotEqual(clean[-1]['actual'],amended[-1]['actual'])

    def test_all_predictors_and_matches_have_traceable_support(self):
        sources = self.snapshot['sources']
        self.assertTrue(sources['reanalysis_urls'])
        self.assertEqual(sources['chirps_cell_bounds'],[18.9,-34.0,18.95,-33.95])
        for event in self.snapshot['events']:
            self.assertLess(event['weather']['previous_day'],event['sample_date'])
            for sensor in ('sentinel2','landsat8'):
                match = event[sensor]['match']
                if match is not None:
                    self.assertGreaterEqual(match['clear_fraction'],0.60)
                    self.assertTrue(all(v.startswith('https://') for v in match['assets'].values()))

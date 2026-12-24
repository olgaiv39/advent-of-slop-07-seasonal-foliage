import json
import math
from pathlib import Path
import unittest

import numpy as np

from tools import visual_terrain as view


class VisualTerrainTests(unittest.TestCase):
    def test_local_metric_projection(self):
        lon, lat = view.geographic(0, 0)
        self.assertEqual((lon, lat), (view.LON, view.LAT))
        metres_east, metres_north = view.local_scales(lat)
        self.assertTrue(92_000 < metres_east < 93_000)
        self.assertTrue(110_000 < metres_north < 112_000)
        east, north, depth = view.rays(3, np.array([1000]))
        self.assertAlmostEqual(math.hypot(east[0,1], north[0,1]), 1000)
        self.assertAlmostEqual(math.degrees(math.atan2(east[0,1],north[0,1])), view.BEARING)
        self.assertAlmostEqual(depth[0,1], 1000)

    def test_sampling_and_elevation(self):
        cells = np.array([[650, 950], [400, 600]])
        bounds = (0, 0, 2, 2)
        self.assertEqual(view.sample(cells, bounds, .5, 1.5), 650)
        self.assertEqual(view.sample(cells, bounds, 1, 1), 650)
        self.assertTrue(np.isnan(view.sample(cells, bounds, 2.01, .5)))

    def test_occlusion_and_horizon(self):
        distance = np.array([[100.], [200.], [800.]])
        # Farther (and higher) terrain is hidden if it subtends a lower angle.
        z = np.array([[130.], [170.], [210.]])
        projected = view.projected_y(z, distance, 100.)
        crest, nearest = view.skyline(projected)
        self.assertEqual(nearest[0], 1)
        self.assertEqual(crest[0], projected[1, 0])
        self.assertLess(projected[1, 0], view.HEIGHT/2)

    def test_profile_metadata_and_grid_independence(self):
        path = Path(__file__).resolve().parents[1]
        profile = json.loads((path/'public/geography/profile.json').read_text())
        study = json.loads((path/'pipeline/study.json').read_text())
        camera = profile['camera']
        self.assertEqual((camera['longitude'],camera['latitude']), (view.LON,view.LAT))
        self.assertEqual((camera['bearing'],camera['fov'],camera['pitch']), (view.BEARING,view.FOV,view.PITCH))
        np.testing.assert_allclose(profile['bounds'], study['bounds'], atol=.0005, rtol=0)
        self.assertEqual(study['vegetation_grid'], [12, 12])
        self.assertEqual(study['terrain_grid'], [32, 32])
        minimum, maximum = profile['elevationRangeM']
        self.assertTrue(0 < minimum < camera['elevationM'] < maximum < 2000)
        self.assertTrue(all(minimum <= z <= maximum for z in profile['section']))
        self.assertTrue(all(math.isfinite(y) and 0 < d <= profile['maxDistanceM'] and minimum <= z <= maximum
                            for y,d,z in profile['horizon']))
        model = path/'src/model'
        self.assertFalse(any('geography/' in p.read_text() for p in model.glob('*.ts')))


if __name__ == '__main__':
    unittest.main()

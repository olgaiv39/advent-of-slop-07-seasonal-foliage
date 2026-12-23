import json
import tempfile
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np

from pipeline.acquire import load_config, days, months, safe_calibration
from pipeline.build import canonical, SCHEMA
from pipeline.field import distance_km, sampling_date
from pipeline.spatial import display_grid, scene_indices, scl_mask, seasonal_anomalies, reflectance, terrain_slopes
from pipeline.validate import validate
from pipeline.weather import aggregate, read_weather, vpd

ROOT = Path(__file__).resolve().parents[1]
CONFIG = load_config(ROOT/'pipeline/study.json')


class TestContract(unittest.TestCase):
    def test_bounds_and_point_rejected(self):
        for key, bad in [('bounds',[-34,19,-33,20]),('weather_point',[11,-34]),('bounds',[19,-33,18,-34])]:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp)/'config.json'
                path.write_bytes(canonical({**CONFIG,key:bad}))
                with self.assertRaises(ValueError):
                    load_config(path)

    def test_five_year_calendar_and_native_support(self):
        self.assertEqual(len(days(CONFIG)),1826)
        self.assertEqual(len(months(CONFIG)),60)
        self.assertIn(date(2024,2,29),days(CONFIG))
        grid = display_grid(CONFIG['bounds'],CONFIG['vegetation_grid'])
        self.assertEqual(grid['shape_rows_cols'],[12,12])
        self.assertTrue(all(m > 1500 for m in grid['cell_size_approx_m']))

    def test_canonical_json_is_stable_and_nan_rejected(self):
        self.assertEqual(canonical({'b': 1,'a':None}),canonical({'a':None,'b':1}))
        with self.assertRaises(ValueError):
            canonical({'bad': float('nan')})

    def test_field_and_model_namespaces_are_disjoint(self):
        self.assertEqual(SCHEMA['field.json']['lfmc_pct_dry_mass'],['direct_observation','lfmc','% dry mass'])
        self.assertEqual(SCHEMA['vegetation.json']['ndmi'],['satellite_derived','sentinel2','1'])
        self.assertEqual(SCHEMA['daily.json']['soil_water_0_7cm_m3_m3'][0],'reanalysis')
        self.assertLess(distance_km((19.05,-34),(19.06,-34.01)),2)
        self.assertEqual(sampling_date(20180305.0),'2018-03-05')

    def test_shipped_snapshot_if_present(self):
        path=ROOT/'public/data'
        if not (path/'provenance.json').exists():
            self.skipTest('Acquisition run creates the release snapshot before this contract check')
        self.assertGreaterEqual(validate(path,CONFIG)['months_with_optical_data'],45)


class TestWeather(unittest.TestCase):
    def test_units_duplicates_and_bounds_rejected(self):
        day=date(2025,12,31)
        k='wind_speed_10m'
        source={'utc_offset_seconds':0,'hourly_units':{k:'m/s','precipitation':'mm'},'hourly':{
            'time':[f'{day}T{h:02d}:00' for h in range(24)],k:[3]*24,'precipitation':[0]*24}}
        self.assertEqual(len(read_weather(source,'era5',day,day)[k]),24)
        source['hourly_units'][k]='km/h'
        with self.assertRaises(ValueError):
            read_weather(source,'era5',day,day)
        source['hourly_units'][k]='m/s'
        source['hourly']['time'][-1]=source['hourly']['time'][-2]
        with self.assertRaises(ValueError):
            read_weather(source,'era5',day,day)
        source['hourly']['time'][-1]=f'{day}T23:00'
        source['hourly'][k][-1]=-2
        with self.assertRaises(ValueError):
            read_weather(source,'era5',day,day)

    def test_vpd_is_computed_from_paired_hours_and_rain_uses_endpoints(self):
        day=date(2021,1,1)
        start=datetime(2021,1,1)
        calendar=[start+timedelta(hours=i) for i in range(25)]
        data={k:dict(zip(calendar, values)) for k,values in {
            'temperature_2m':[10]*12+[30]*13, 'relative_humidity_2m':[80]*12+[20]*13,
            'wind_speed_10m':[2]*25, 'soil_moisture_0_to_7cm':[.18]*25,
            'precipitation':[100]+[0]*23+[3],
        }.items()}
        row, wet = aggregate(data,day,None,2)
        self.assertEqual(row[4],3)
        self.assertEqual(row[7],0)
        self.assertEqual(row[6],round((vpd(10,80)+vpd(30,20))/2,3))
        data['precipitation'][calendar[-1]]=None
        row, wet = aggregate(data,day+timedelta(days=1),wet,2)
        self.assertIsNone(row[4])
        self.assertIsNone(wet)
        self.assertIsNone(row[7])


class TestSatellite(unittest.TestCase):
    def test_extract_exact_band_offsets_from_reprocessed_safe(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'MTD_MSIL2A.xml'
            path.write_text('<meta><BOA_QUANTIFICATION_VALUE>10000</BOA_QUANTIFICATION_VALUE>'
                            '<BOA_ADD_OFFSET band_id="3">-1000</BOA_ADD_OFFSET>'
                            '<BOA_ADD_OFFSET band_id="8">-1000</BOA_ADD_OFFSET>'
                            '<BOA_ADD_OFFSET band_id="11">-1000</BOA_ADD_OFFSET></meta>')
            self.assertEqual(safe_calibration(path),{k:(.0001,-.1) for k in ('red','nir08','swir16')})

    def test_cloud_shadow_and_buffer_excluded(self):
        scl = np.full((7,7),4)
        scl[2,2]=9
        scl[5,5]=3
        scl[0,6]=6
        keep=scl_mask(scl)
        self.assertFalse(keep[1:4,1:4].any())
        self.assertFalse(keep[4:7,4:7].any())
        self.assertFalse(keep[0,6])
        self.assertTrue(keep[0,0])

    def test_reflectance_offsets_and_index_definitions(self):
        calibration={'resolution_m':20,'scale':.0001,'offset':-.1}
        array = np.full((3,3),5000,dtype=np.float32)
        nir=reflectance(array,calibration,'nir08')
        valid, ndvi, ndmi=scene_indices({'red':np.full((3,3),.2),'nir08':nir,'swir16':np.full((3,3),.3),'scl':np.full((3,3),5)})
        self.assertTrue(valid.all())
        self.assertAlmostEqual(ndvi[0,0],(.4-.2)/(.4+.2))
        self.assertAlmostEqual(ndmi[0,0],(.4-.3)/(.4+.3))
        with self.assertRaises(ValueError):
            reflectance(array,{**calibration,'resolution_m':60},'nir08')

    def test_hold_year_out_and_keep_sparse_baselines_missing(self):
        rows=[{'month':f'{n}-02','ndvi':[v, v if n<2024 else None],'ndmi':[v, v if n<2024 else None]}
              for n,v in zip(range(2021,2026), [.2,.3,.4,.5,.9])]
        seasonal_anomalies(rows)
        self.assertEqual(rows[-1]['ndmi_anomaly'],[.55,None])
        self.assertIsNone(rows[0]['ndvi_anomaly'][1])
        self.assertEqual(rows[-1]['reference_year_count'],[4,3])

    def test_slope_and_aspect_are_in_metres_and_degrees(self):
        z=np.tile(np.array([1.,2.,3.]),(3,1))
        slope,aspect=terrain_slopes(z,1,1)
        self.assertTrue(np.allclose(slope,45))
        self.assertTrue(np.allclose(aspect,270))
        self.assertTrue(np.isnan(terrain_slopes(z*0,1,1)[1]).all())


if __name__ == '__main__':
    unittest.main()

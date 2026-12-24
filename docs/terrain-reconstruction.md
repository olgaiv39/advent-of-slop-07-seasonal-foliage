# Terrain reconstruction

The browser loads an offline 1536 × 960 WebP illustration. Geographic Lens loads the horizon transect and a shaded north-up overview on demand. The illustration and the horizon comparison come from the same camera and column projection.

## Viewpoint

| Parameter | Value |
| --- | --- |
| Virtual camera | 33.982° S, 18.948° E |
| Height origin | 294.8 m EGM2008 on the released terrain, using the sampled surface plus 3 m. See the [versioned profile](../public/geography/profile.json) for the value. |
| Heading | 119° clockwise from true north |
| Horizontal field of view | 68° in the full terrain plate. The live canvas crops the portrait view around the valley. |
| Pitch and roll | 0°, 0° |
| Terrain bounds | 18.900–19.150° E and 33.900–34.100° S |
| Maximum range | 18 km, clipped to valid surface coverage |
| Vertical scale | 1× |
| Horizontal coordinates | WGS84 longitude / latitude, degrees. Both directions are converted to metres in an ellipsoidal equirectangular projection centred at the camera. |
| Elevation datum | EGM2008 orthometric metres for GLO-30 |

The camera frames the valley from its northwest approach. Its height uses the DEM surface, which can include vegetation. The viewpoint is virtual. Its visual correspondence to a particular walking path or photograph has not been surveyed. Local metres use the parallel and meridional radii of WGS84 at the camera latitude. Scale varies slightly with latitude over the study area.

## Reproduction

Use Python with NumPy and Pillow. Use GDAL command-line tools and curl for the optional direct GLO-30 build. All raw files can stay outside the checkout.

```sh
python3 -m pip install numpy==2.2.6 Pillow==11.3.0
bash tools/fetch_visual_dem.sh /tmp/jonkershoek-dem
python3 tools/visual_terrain.py --glo30 /tmp/jonkershoek-dem/jonkershoek-glo30.tif --out /tmp/jonkershoek-visual
python3 -m unittest discover -s tests -p test_visual_terrain.py
```

The retrieval script downloads four Copernicus GLO-30 Cloud Optimized GeoTIFFs from the AWS public bucket, constructs a virtual mosaic and crops it to the study bounds using a one-arc-second WGS84 grid. The renderer evaluates perspective columns by casting across the horizontal viewing sector and sampling elevations along each ray. A sample at higher elevation angle occludes farther samples below it. The closest intersected samples determine the rendered surface colour. The visible horizon is the maximum vertical projection on each ray. The profile also stores independently sampled elevations along the central bearing every 150 m, including terrain hidden behind a ridge. Sub-cell sampling is interpolation. It improves continuity without increasing source resolution.

The approximate native GLO-30 support is 30 m. Slope and aspect are obtained using local finite differences. Elevation, slope, aspect, distance and stylised texture set the palette and atmospheric perspective. Fine visual bands and plant positions are illustrative. The scene uses diffuse light and makes no claim to a historical sun position. A bare-earth view might differ where trees or built features affect surface heights. Sub-pixel peaks, sharp cliff faces and mapped stream locations can differ from the illustration.

Without network access, run `python3 tools/visual_terrain.py --out /tmp/jonkershoek-coarse` to recreate the documented fallback from the verified 32 × 32 Copernicus means. It uses the same geometry code and reports the coarser support in its profile. Keep the three output files together. The scientific replay and sensor grid use their own committed exports at the original 12 × 12 support.

## Licence

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. [Copernicus data documentation](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) · [Public tiles](https://registry.opendata.aws/copernicus-dem/) · [GLO-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)

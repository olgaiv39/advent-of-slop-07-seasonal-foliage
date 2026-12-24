#!/usr/bin/env bash
# Retrieve the public GLO-30 tiles required by the visual frustum and crop locally.
set -euo pipefail

cache=${1:?Supply an external cache directory}
mkdir -p "$cache"
tiles=()
for lat in S34 S35; do
  for lon in E018 E019; do
    tile="Copernicus_DSM_COG_10_${lat}_00_${lon}_00_DEM"
    url="https://copernicus-dem-30m.s3.amazonaws.com/$tile/$tile.tif"
    if [[ ! -s "$cache/$tile.tif" ]]; then
      curl --fail --location --retry 2 --output "$cache/$tile.part" "$url"
      mv "$cache/$tile.part" "$cache/$tile.tif"
    fi
    tiles+=("$cache/$tile.tif")
  done
done
gdalbuildvrt -overwrite "$cache/source.vrt" "${tiles[@]}"
gdalwarp -overwrite -te 18.9 -34.1 19.15 -33.9 -tr 0.000277777777778 0.000277777777778 \
  -r bilinear -dstnodata -9999 -co COMPRESS=DEFLATE "$cache/source.vrt" "$cache/jonkershoek-glo30.tif"

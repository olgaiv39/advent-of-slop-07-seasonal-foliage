#!/bin/sh
set -eu

python -m pipeline verify
python -m unittest discover -s tests -v
python -m pipeline.exploratory --check
node pipeline/benchmark.mjs --check
pnpm run test:model

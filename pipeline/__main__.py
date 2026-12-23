"""Run with ``python -m pipeline build`` or ``python -m pipeline verify``."""

import argparse
import json
from pathlib import Path

from .acquire import load_config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['build', 'verify'])
    parser.add_argument('--config', type=Path, default=Path(__file__).with_name('study.json'))
    parser.add_argument('--cache', type=Path, default=Path('.forest-cache'))
    parser.add_argument('--out', type=Path, default=Path('public/data'))
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--lock', type=Path, help='Use the released scene selection instead of searching the catalog')
    parser.add_argument('--include-chirps', action='store_true', help='Request the optional SERVIR ClimateSERV series')
    args = parser.parse_args()
    config = load_config(args.config)
    if args.command == 'build':
        from .build import build
        lock = json.loads(args.lock.read_text()) if args.lock else None
        if lock is not None and lock['study'] != config:
            parser.error('Lock applies to a different study configuration')
        result = build(config, args.cache, args.out, max(1,min(6,args.workers)), lock,
                       args.include_chirps or bool(lock and 'chirps.json' in lock['exports']))
        if lock is not None and result['exports'] != lock['exports']:
            raise SystemExit('Recomputed data differ from the locked snapshot. Check source revisions and tool versions.')
        print(f"Built {len(result['exports'])} datasets using {len(result['sentinel_scenes'])} Sentinel-2 scenes.")
    else:
        from .validate import validate
        summary = validate(args.out, config)
        print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()

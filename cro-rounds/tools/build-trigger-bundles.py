"""CRO round 11: build bundle-complete-sleep.zip and bundle-complete-stillness.zip.

The original bundle build script (scripts/build-bundles.mjs) is not in this repo,
so this rebuilds only the two new zips, from the file list modulesForTier()
gives (via trigger-bundles.mjs). Flat archive names, the same as
bundle-complete.zip. Run from the worktree root:

    python cro-rounds/tools/build-trigger-bundles.py          # dry run, prints the plan
    python cro-rounds/tools/build-trigger-bundles.py --write  # writes the zips
"""
import json
import os
import subprocess
import sys
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DL = os.path.join(ROOT, 'public', 'downloads')
OUT = os.path.join(DL, 'bundles')

specs = json.loads(subprocess.check_output(
    ['node', os.path.join(ROOT, 'cro-rounds', 'tools', 'trigger-bundles.mjs')], cwd=ROOT))

write = '--write' in sys.argv
for spec in specs:
    paths = [os.path.join(DL, f) for f in spec['files']]
    missing = [p for p in paths if not os.path.isfile(p)]
    if missing:
        sys.exit(f"{spec['zip']}: missing {missing}")
    names = [os.path.basename(f) for f in spec['files']]
    if len(set(names)) != len(names):
        sys.exit(f"{spec['zip']}: duplicate archive names")
    print(f"{spec['zip']}: {len(names)} files: {', '.join(names)}")
    if write:
        dest = os.path.join(OUT, spec['zip'])
        with zipfile.ZipFile(dest, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for p, n in zip(paths, names):
                z.write(p, arcname=n)
        print(f"  wrote {dest} ({os.path.getsize(dest):,} bytes)")

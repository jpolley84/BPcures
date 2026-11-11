// CRO round 11: prints, as JSON, the file list for each complete-tier bundle
// that carries an extra trigger (bundle-complete-sleep.zip,
// bundle-complete-stillness.zip). Read by cro-rounds/tools/build-trigger-bundles.py,
// which writes the zips. The list comes from modulesForTier(), so the zip and
// the welcome page / delivery email list cannot drift.
// Usage: node cro-rounds/tools/trigger-bundles.mjs
import { allBundleSpecs, modulesForTier } from '../../api/_kit-manifest.js';

const out = allBundleSpecs()
  .filter((s) => s.tier === 'complete' && s.corner)
  .map((s) => ({ zip: s.file, files: modulesForTier(s.tier, s.corner, s.scores).map((m) => m.file) }));

process.stdout.write(JSON.stringify(out, null, 2));

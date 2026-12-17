# Commander Po 1.2.10 — Mozilla compatibility correction

**Package version:** 1.2.10  
**Minimum Firefox:** 142.0  
**Source base:** Commander Po 1.2.9

## Change

The manifest previously declared `strict_min_version: 140.0` while also
using `browser_specific_settings.gecko.data_collection_permissions`.
Firefox for Android 140 predates support for that manifest key; Firefox 142
introduced support. The minimum version is now `142.0`, so the advertised
minimum matches the manifest feature being used.

No runtime JavaScript, dock, messaging, native-host, or permission behavior
was changed in this compatibility-only release.

## Validation

- Manifest JSON parses successfully.
- Version is `1.2.10`.
- `strict_min_version` is `142.0`.
- `data_collection_permissions` remains present.
- The previous 1.2.9 automated runtime tests are retained in the source package;
  they should be rerun before submission.
- Mozilla AMO validation and review have not been performed here.

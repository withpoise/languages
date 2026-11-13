## Why

Stele issue #174 reports that package imports such as `"#/*": "./src/*"` remain unresolved and widen execution inputs, making unrelated edits stale. Duplicating the map in tsconfig can drift.

## What Changes

Resolve local package imports in the TypeScript/JavaScript adapter, preserving configured resolution precedence and conservative widening. Document fixed import/node/default conditions and the #/ compatibility extension. Add canonical and execution regressions.

## Capabilities

### Modified Capabilities

- `typescript-adapter`: local package imports and their dependency evidence.

## Impact

Coordinated with the sibling repository's `resolve-package-subpath-imports` change. Protocol v1 stays unchanged. Adapter release precedes core pin promotion. Core execution deltas build on active scoped-staleness; adapter deltas build on active typescript-adapter. No changes to their existing IDs.

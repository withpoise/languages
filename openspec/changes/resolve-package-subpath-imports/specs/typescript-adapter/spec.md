<!-- stele: spec v1 -->
## ADDED Requirements

### Requirement: Resolve local package imports for execution inputs
Verification-ID: req.typescriptadapter.174a00000001

The adapter SHALL resolve local package.json imports from the nearest package scope for TypeScript and JavaScript, including #/ as a compatibility extension, using the documented matching, condition and source lookup policy. Unsupported or invalid mappings SHALL remain unresolved. Existing successful tsconfig paths and baseUrl resolution SHALL retain precedence.

#### Scenario: Match exact keys and specific patterns
Verification-ID: scn.typescriptadapter.174a00000001

- **GIVEN** TypeScript or JavaScript uses exact and overlapping wildcard imports keys
- **WHEN** Stele analyzes dependencies and computes evidence
- **THEN** exact keys win, patterns use longest prefix then suffix with a nonempty capture, all target wildcards are substituted, and local targets use existing source/extension/index lookup

#### Scenario: Use the nearest package scope
Verification-ID: scn.typescriptadapter.174a00000002

- **GIVEN** nested manifests and successful tsconfig paths or baseUrl resolutions exist
- **WHEN** Stele analyzes dependencies and computes evidence
- **THEN** configured resolution retains precedence; otherwise only the nearest manifest is consulted, including an empty or malformed one, and responses and manifest inputs are deterministic

#### Scenario: Select conditions and arrays before file lookup
Verification-ID: scn.typescriptadapter.174a00000003

- **GIVEN** imports targets contain nested conditions, arrays, null or unsupported targets
- **WHEN** Stele analyzes dependencies and computes evidence
- **THEN** import, node and default are considered in property order, arrays skip invalid/null/unmatched entries, selected missing files never select another target, direct null blocks, and external targets and alias chains remain unresolved

#### Scenario: Reject unsafe and malformed imports
Verification-ID: scn.typescriptadapter.174a00000004

- **GIVEN** a target or wildcard capture traverses the package boundary or uses unsupported path syntax, or the map is malformed
- **WHEN** Stele analyzes dependencies and computes evidence
- **THEN** the dependency stays unresolved without escaping the analysis root or inheriting another scope

#### Scenario: Collect every supported import form
Verification-ID: scn.typescriptadapter.174a00000005

- **GIVEN** static, require, dynamic and type syntax refer to local imports targets
- **WHEN** Stele analyzes dependencies and computes evidence
- **THEN** all dependencies preserve kind and line and resolve using the fixed condition policy, and a requested manifest is omitted from additional inputs

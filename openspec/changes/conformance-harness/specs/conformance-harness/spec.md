<!-- stele: spec v1 -->
## ADDED Requirements

### Requirement: Pin the Stele artifact strictly
Verification-ID: req.conformanceharness.325b99771247

`stele-artifact.json` SHALL name the package `stele-spec`, an exact version, the repository as `owner/name`, the full source commit, and a `release` that is `null` or has a tag, a `.tgz` asset, and a SHA-256. The installer SHALL refuse a pin with any other field or value, naming the field.

#### Scenario: Reject a pin with an invalid value
Verification-ID: scn.conformanceharness.54d6b66a5afa

- **WHEN** `stele-artifact.json` has a field `mirror`, or a `sourceCommit` that is not a full commit hash
- **THEN** the installer stops with an error that names the field

### Requirement: Install exactly the pinned Stele
Verification-ID: req.conformanceharness.d5d4b834d164

The installer SHALL install the pinned artifact into `.stele/` from exactly one source: a local Stele checkout, which SHALL be at the pinned commit without tracked changes; a fresh clone of the pinned commit; a packed tarball; or the pinned release, whose SHA-256 SHALL equal the pin. It SHALL record the source commit, version, source, and the tarball's SHA-256 in a receipt, and `--check` SHALL fail when the installed version, commit, or release digest differs from the pin. Git SHALL run without inherited `GIT_` variables.

#### Scenario: Refuse a checkout at another commit
Verification-ID: scn.conformanceharness.c9c09946c014

- **WHEN** the installer is given a Stele checkout whose `HEAD` is not the pinned commit, or which has tracked changes
- **THEN** it installs nothing and names the commit it needs, or the tracked changes

#### Scenario: Refuse a release asset with another digest
Verification-ID: scn.conformanceharness.5f4393a02859

- **WHEN** the downloaded release asset's SHA-256 differs from the pin
- **THEN** the installer installs nothing and names both digests

#### Scenario: Report an installed Stele that does not match the pin
Verification-ID: scn.conformanceharness.779914490680

- **WHEN** `.stele/` holds a Stele of another version, from another commit, or not the pinned release asset
- **THEN** `--check` fails and says what differs

#### Scenario: Run Git without a hook's variables
Verification-ID: scn.conformanceharness.a54d70c19934

- **WHEN** the installer runs Git while `GIT_DIR` and `GIT_INDEX_FILE` are set, as in a Git hook
- **THEN** the Git process receives neither

### Requirement: Run every adapter against its conformance cases
Verification-ID: req.conformanceharness.bb2433b10ded

`conformance/adapters.json` SHALL list each adapter once with its language, its command, and optionally its build command, and SHALL be read strictly. The harness SHALL build each adapter, run the pinned `stele language conformance` with the adapter's command and, when `cases/<language>/` exists, `--cases` for it, and exit with the worst exit code. `--self-test` SHALL instead run the pinned Stele against an adapter that handles no language, so only the protocol cases run.

#### Scenario: Reject an adapter entry without a command
Verification-ID: scn.conformanceharness.9578073da653

- **WHEN** an entry of `conformance/adapters.json` has no `command`, an empty one, or an unknown field
- **THEN** the harness stops with an error that names the entry and the field

#### Scenario: Check the harness with the protocol-only adapter
Verification-ID: scn.conformanceharness.35b792e6c94a

- **WHEN** the harness runs `--self-test` with the pinned Stele installed
- **THEN** every protocol case passes and the run exits with code `0`

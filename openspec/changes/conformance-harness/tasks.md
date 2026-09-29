## 1. Repository

- [x] 1.1 Set up the pnpm workspace, `AGENTS.md`, `README.md`, the MIT license, and `.gitignore` with `.stele/`.
- [x] 1.2 Initialize OpenSpec and Stele with the pinned Stele, and configure the Node runner for `languages/` and `conformance/`.

## 2. Pinned Stele

- [x] 2.1 Read `stele-artifact.json` strictly and decide checkout, release, and installed mismatches in `conformance/pin.ts`; test every refusal.
- [x] 2.2 Install from `--checkout`, `--source`, `--package`, or `--release` into `.stele/` with a receipt, and check it with `--check`; run Git without `GIT_` variables.

## 3. Harness

- [x] 3.1 Read `conformance/adapters.json` strictly, build each adapter, and run the pinned conformance command with `cases/<language>/`.
- [x] 3.2 Add the protocol-only adapter and `--self-test`, and test it against the pinned Stele.

## 4. CI and traceability

- [x] 4.1 Add CI on macOS and Linux for package checks, conformance, and self-verification.
- [x] 4.2 Anchor every requirement and planned evidence entry; check with `pnpm stele verify --stage proposal --change conformance-harness`, which reports the unapproved plan until the maintainer approves it.

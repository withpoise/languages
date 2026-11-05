<!-- stele: spec v1 -->
## Purpose

Ensure Kotlin analysis accepts valid function types composed with annotations, parentheses, nullability, suspend modifiers, and receivers.

## ADDED Requirements

### Requirement: Accept composed Kotlin function types
Verification-ID: req.kotlinfunctiontypes.bef600505467

The Kotlin adapter SHALL analyze valid parenthesized and nullable function types, including type annotations with and without arguments, suspend modifiers, receiver types, and nested function types. Function types in parameters with default expressions, properties, return types, and type aliases SHALL preserve the adapter's declaration and annotation-binding behavior. Malformed function types SHALL still produce syntax errors.

#### Scenario: Parse function type compositions
Verification-ID: scn.kotlinfunctiontypes.4f8bd345b7d9

- **WHEN** Kotlin source contains parenthesized, nullable, and annotated function types, including suspend, receiver, nested, and annotation-argument variants in parameter, property, return-type, and type-alias positions, with null and lambda defaults where applicable
- **THEN** analysis succeeds and reports the enclosing declarations and comment annotation bindings

#### Scenario: Analyze the nullable Compose callback repro
Verification-ID: scn.kotlinfunctiontypes.8a2edbf511ab

- **WHEN** source derived from the supplied repro declares `fun content(leading: (@Composable () -> Unit)? = null) {}` with a Compose import
- **THEN** analysis reports `content` and the import without a syntax error, both in process and through the built adapter's conformance entry point

#### Scenario: Reject malformed function types
Verification-ID: scn.kotlinfunctiontypes.dc437e75ccad

- **WHEN** source has a function type with a missing arrow, missing return type, or unbalanced parentheses
- **THEN** the adapter reports a syntax error for that file and continues analyzing valid files in the request

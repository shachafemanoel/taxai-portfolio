# LocalCore

Organizational boundary for the local-first refactor on iOS. **PR 1** adds only `Accounting/TaxPeriodResolver.swift` and this README; future folders are planned in [local-first-architecture.md](../../../docs/local-first-architecture.md).

## PR 1 contents

| Path | Responsibility |
|------|----------------|
| `Accounting/TaxPeriodResolver.swift` | Israeli bimonthly VAT period keys and date ranges |

## Feature flags

See `Core/Config/FeatureFlags.swift`. Defaults preserve current production behavior (`localFirstMode = false`). Flags are not wired into runtime code in PR 1.

## Rules (target state)

- Period keys use `TaxPeriodResolver` only.
- Financial totals continue through `IsraeliVATEngine` + `DeductionRules` (unchanged in PR 1).


Local-first MVP helpers live here. They are pure Swift/SwiftData utilities used
when `FeatureFlags.localFirstMode` is enabled by the `VEGA-LocalFirst` scheme.

Production defaults keep server sync, server tax refresh, and server export
enabled.

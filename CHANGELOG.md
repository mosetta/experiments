# Changelog

## 0.0.5

- Migrate `ExperimentStore` to `@mosetta/db-kit` (`DocumentCollection` and `withStoreErrors`) and the memoized `IDatabase.migrate()` path in `@mosetta/server-action`.

## 0.0.4

- Keep the page inside a narrow Workbench: the workspace padding no longer widens it past the viewport.
- Ask nothing and show no results panel while the list is empty.
- Say that telemetry is not connected for this site when no palette answers.

## 0.0.3

- Show exposures, visitors and conversions of each branch on the Experiments page for a period and a goal event, read from the Telemetry palette over MQL. A small sample is reported as such and the page works without telemetry.

## 0.0.2

- Use the Workbench page root built with the variant-aware SDK.

## 0.0.1

- Add the Experiments Workbench page, project-scoped store and A/B/C selector.
- Add VariantSwitch with a project experiment picker and custom selector references.

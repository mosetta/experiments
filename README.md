# @mosetta/experiments

An MIT palette for weighted A/B/C experiments and audience targeting. It uses the project database and the public mosetta tile and server action APIs.

## Run a test

1. Install the palette in a project with Workbench and a project database. Open **Experiments** at `/workbench/experiments`. The managed page uses the editor's Workbench prefab.
2. Create a draft with a permanent key, such as `pricing_split`. Set whole percentages totaling 100. Leave C at zero for two branches.
3. Add a `VariantSwitch` to a page. Select the experiment, set a fallback, and put child blocks in the slots named `A`, `B` and optionally `C`. Publish the page.
4. Edit the experiment and enter the page path under **Preview branches**. Each QA link requests one branch, for example `/pricing?__exp=@mosetta/experiments:pricing_split=B`. Preview leaves the signed assignment unchanged.
5. Set the status to **running**. Adjust weights, pause or end the test from Workbench. Existing assignments remain valid until their lifetime expires. New assignments use the latest saved settings without a page republish.

A visitor keeps a stable bucket for each experiment key and salt. When weights change, only surplus buckets move. Rotating the salt starts a fresh distribution. The project database stores the assignment map and experiment definitions. Visitor IDs are never persisted there.

All active audience rules must match. Country codes require a host country signal. Language matching honors the highest preference and accepts language prefixes such as `fr` for `fr-CA`. Device classification uses the user agent. UTM values match exactly. Sign-in comes from the host. A missing signal, audience mismatch or inactive status leaves the switch on its default. Use project permissions for access control since a preview can request any branch.

## Actions and permissions

Project owners and holders of the project-wide `@mosetta/experiments.manage` permission can list and save experiment definitions. Saves include the current revision to detect simultaneous edits. Project-wide content editors can read the reference list for the dropdown. The public selector returns only branches and lifetimes. All queries use the project selected by the host.

To use another palette, enter its fully qualified selector reference in the editor, for example `@acme/geo-kit:eu_promo`. Its server action provides `mosetta.variant.selector` and chooses among the same slot names. It receives `missingIds`, `visitorId` and `requestContext`. An example response is

```json
{ "variants": { "@acme/geo-kit:eu_promo": { "branch": "B", "ttlSec": 300 } } }
```

A provider with custom slot names can ship its own component with `variantSlotSwitch: { settingKey: 'experiment', defaultBranchKey: 'defaultBranch' }`.

## Development

Use Node 24 and pnpm 9.15.9. Run `pnpm install --frozen-lockfile` and `pnpm test`. The suite covers SQLite migrations, access checks, batch selection, rollouts, previews, editor choices and form interactions. It builds a standalone release, checks its manifests and exercises the emitted action bundle.

For an authorized staging operator, `node scripts/stage.mjs prepare stage-cf` builds against the staging catalog. Run `node scripts/stage.mjs publish stage-cf` to check and upload it using mosetta CLI credentials. The publish command verifies the resulting catalog and managed page. Run `node scripts/stage.mjs verify stage-cf` to repeat verification. Prepare each target separately, substituting `stage-vps` for the other staging environment.

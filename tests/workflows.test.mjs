import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import yaml from 'js-yaml';

const workflow = async (name) => yaml.load(await fs.readFile(`.github/workflows/${name}.yml`, 'utf8'));
const deploy = await workflow('deploy');
const validate = await workflow('validate-site');
const { scripts } = JSON.parse(await fs.readFile('package.json', 'utf8'));

test('finding 28: only the release job can issue Pages credentials', () => {
  assert.deepEqual(deploy.permissions, { contents: 'read' });
  assert.deepEqual(deploy.jobs.build.permissions ?? deploy.permissions, { contents: 'read' });
  assert.deepEqual(deploy.jobs.deploy.permissions, { pages: 'write', 'id-token': 'write' });
});

test('finding 28: only the Google refresh command sees its key', async () => {
  const refresh = await workflow('owner-sync-google-reviews');
  const job = refresh.jobs.sync;
  assert.equal(refresh.env?.GOOGLE_PLACES_API_KEY, undefined);
  assert.equal(job.env?.GOOGLE_PLACES_API_KEY, undefined);
  const privileged = job.steps.filter((step) => step.env?.GOOGLE_PLACES_API_KEY);
  assert.equal(privileged.length, 1);
  assert.equal(privileged[0].run.trim(), 'node scripts/save-google-reviews-backup.mjs');
  assert.ok(job.steps.slice(job.steps.indexOf(privileged[0]) + 1).some((step) => step.run?.includes('npm run build')));
});

test('finding 7: skipped dispatches and failed owner runs cannot cancel a Pages release', () => {
  const eligible = "github.ref == 'refs/heads/main' && (github.event_name != 'workflow_run' || github.event.workflow_run.conclusion == 'success')";
  assert.equal(deploy.jobs.build.if, eligible);
  // An isolated group also prevents a skipped run from displacing a pending release.
  assert.equal(deploy.concurrency.group, '${{ (' + eligible + ") && 'pages' || github.run_id }}");
});

test('finding 7: main and successful owner runs upload only the validated checkout', () => {
  assert.deepEqual(deploy.on.push.branches, ['main']);
  assert.ok(deploy.on.workflow_run.workflows.includes('Owner Update Price Entry'));
  const { build, deploy: publish } = deploy.jobs;
  assert.match(build.if, /github\.event\.workflow_run\.conclusion == 'success'/);
  const checkout = build.steps.filter((step) => step.uses?.startsWith('actions/checkout@'));
  assert.equal(checkout.length, 1);
  assert.equal(checkout[0].with.ref, '${{ github.sha }}');
  const upload = build.steps.findIndex((step) => step.uses?.startsWith('actions/upload-pages-artifact@'));
  assert.ok(upload > 0);
  assert.equal(build.steps[upload].with.path, 'dist/');
  assert.equal(build.steps[upload - 1].run, 'npm run ci:site');
  assert.equal(validate.jobs.validate.steps.at(-1).run, 'npm run ci:site');
  assert.equal(build.steps[upload - 1].if, undefined);
  assert.equal(build.steps[upload].if, undefined);
  assert.ok(build.steps.every((step) => !step['continue-on-error']));
  assert.equal(publish.needs, 'build');
  assert.equal(publish.if, undefined);
  assert.equal(publish.steps.length, 1);
  assert.match(publish.steps[0].uses, /^actions\/deploy-pages@/);
});

test('finding 7: finding 29: any failed owner, content or browser check stops the shared build', () => {
  const checks = ['content:validate', 'workflows:validate', 'check', 'prices:check', 'stempari:check', 'vendor:check',
    'build', 'assets:validate', 'owner:test:updates', 'test:unit', 'test:browser'];
  const command = scripts['ci:site'];
  assert.deepEqual(command?.split(' && '), checks.map((name) => `npm run ${name}`));
  assert.equal(scripts['owner:test:updates'], 'node scripts/test-owner-updates.mjs');
  assert.match(scripts['test:unit'], /scripts\/test-owner-isolation\.mjs/);
  assert.equal(scripts['test:browser'], 'node --test tests/browser.test.mjs');
  // Use only the allowlisted command chain above. No install or deployment.
  for (const fail of [...checks, 'none']) {
    const result = spawnSync('sh', ['-c', `npm() { echo "$2"; test "$2" != "$FAIL"; }\n${command}`], {
      env: { FAIL: fail }, encoding: 'utf8'
    });
    assert.equal(result.status, fail === 'none' ? 0 : 1);
    const expected = fail === 'none' ? checks : checks.slice(0, checks.indexOf(fail) + 1);
    assert.deepEqual(result.stdout.trim().split('\n'), expected);
  }
});

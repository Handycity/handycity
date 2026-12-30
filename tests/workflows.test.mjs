import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';

const workflow = async (name) => yaml.load(await fs.readFile(`.github/workflows/${name}.yml`, 'utf8'));
const deploy = await workflow('deploy');
const validate = await workflow('validate-site');
const { scripts } = JSON.parse(await fs.readFile('package.json', 'utf8'));

test('repair price refresh is manual only and its display name matches the Pages trigger', async () => {
  const refresh = await workflow('owner-sync-phone-expert');
  assert.equal(refresh.name, 'Refresh Repair Prices');
  assert.deepEqual(Object.keys(refresh.on), ['workflow_dispatch']);
  assert.ok(deploy.on.workflow_run.workflows.includes(refresh.name));
});

test('finding 28: only the release job can issue Pages credentials', () => {
  assert.deepEqual(deploy.permissions, { contents: 'read' });
  assert.deepEqual(deploy.jobs.build.permissions ?? deploy.permissions, { contents: 'read' });
  assert.deepEqual(deploy.jobs.deploy.permissions, { contents: 'read', pages: 'write', 'id-token': 'write' });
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

test('finding 7: finding 33: skipped dispatches and failed or unchanged owner runs cannot cancel Pages', () => {
  const eligible = "github.ref == 'refs/heads/main' && (github.event_name != 'workflow_run' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_sha != github.sha))";
  assert.equal(deploy.jobs.gate?.if, eligible);
  // An isolated group also prevents a skipped run from displacing a pending release.
  assert.equal(deploy.concurrency.group, '${{ (' + eligible + ") && 'pages' || github.run_id }}");
  assert.equal(deploy.concurrency['cancel-in-progress'], false);
});

test('finding 33: an unchanged feed skips the build and records its check time', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'feed-gate-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (const name of ['willhaben', 'google-reviews', 'phone-expert']) {
    const { jobs } = await workflow('owner-sync-' + name);
    const run = jobs.sync.steps.find((step) => step.id === 'sync').run;
    const check = run.indexOf('if git diff --quiet');
    assert.ok(check >= 0 && check < run.indexOf('npm run build'), name);
    const beforeBuild = run.slice(0, run.indexOf('npm run content:validate'));
    assert.ok(beforeBuild.includes('GITHUB_STEP_SUMMARY'));
    assert.ok(!beforeBuild.includes('git push'));
    for (const diff of ['0', '1']) {
      const output = path.join(dir, name + diff);
      const stub = `npm() { :; }
        date() { echo check-time; }
        git() { [[ "$1" == diff ]] || exit 2; return "$DIFF"; }`;
      const result = spawnSync('/bin/bash', ['-e', '-c', stub + '\n' + beforeBuild + '\necho build'], {
        env: { PATH: '/nonexistent', DIFF: diff, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: output }, encoding: 'utf8'
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(await fs.readFile(output, 'utf8'), /check-time/);
      assert.equal(result.stdout.trim(), diff === '1' ? 'build' : '', name);
    }
  }
});

test('finding 33: publish only current main, skip confirmed duplicates and preserve manual recovery', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pages-history-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const gate = deploy.jobs.gate;
  assert.deepEqual(gate?.permissions, { contents: 'read', deployments: 'read' });
  assert.equal(gate.outputs.publish, '${{ steps.history.outputs.publish }}');
  const command = gate.steps.find((step) => step.id === 'history').run;
  for (const [history, status, event, publish, main = 'current'] of [
    ['current', 'success', 'workflow_run', false], ['current', 'success', 'push', false],
    ['current', 'success', 'workflow_dispatch', true], ['older', 'success', 'workflow_run', true],
    ['current', 'failure', 'push', true], ['none', '', 'push', true],
    ['error', '', 'workflow_run', true], ['current', 'error', 'workflow_run', true],
    ['newer', 'success', 'push', false, 'newer'],
    ['newer', 'success', 'workflow_run', false, 'newer'],
    ['newer', 'success', 'workflow_dispatch', false, 'newer'],
    ['none', '', 'push', 'fail', 'error'], ['none', '', 'workflow_dispatch', 'fail', 'empty']
  ]) {
    // No executable search path or credentials. Only the shell fixture below serves history.
    const gh = `gh() {
      [[ "$1" == api ]] || return 1
      case "$2" in
        */git/ref/heads/main)
          [[ "$MAIN" != error ]] || return 1
          if [[ "$MAIN" != empty ]]; then printf '%s\\n' "$MAIN"; fi ;;
        */deployments?environment=github-pages*)
          [[ "$HISTORY" != error ]] || return 1
          if [[ "$HISTORY" != none ]]; then printf '42\\t%s\\n' "$HISTORY"; fi ;;
        */deployments/42/statuses*)
          [[ "$STATUS" != error ]] || return 1
          printf '%s\\n' "$STATUS" ;;
        *) return 1 ;;
      esac
    }`;
    const output = path.join(dir, [history, status, event, main].join('-'));
    const result = spawnSync('/bin/bash', ['-euo', 'pipefail', '-c', gh + '\n' + command], {
      env: { PATH: '/nonexistent', GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: 'example/site',
        GITHUB_SHA: 'current', MAIN: main, HISTORY: history, STATUS: status, GITHUB_OUTPUT: output }, encoding: 'utf8'
    });
    if (publish === 'fail') {
      assert.notEqual(result.status, 0, 'unverified main cannot publish');
      await assert.rejects(fs.access(output), { code: 'ENOENT' });
      continue;
    }
    assert.equal(result.status, 0, result.stderr);
    assert.equal((await fs.readFile(output, 'utf8')).trim(), 'publish=' + publish, `${history}, ${status}, ${event}`);
  }
});

test('finding 33: a delayed or retried deploy must still match main immediately before publication', () => {
  const steps = deploy.jobs.deploy.steps;
  const publish = steps.findIndex((step) => step.uses?.startsWith('actions/deploy-pages@'));
  const guard = steps[publish - 1];
  assert.ok(guard?.run, 'missing final main check');
  assert.equal(guard.if, undefined);
  assert.equal(guard['continue-on-error'], undefined);
  assert.equal(steps[publish].if, undefined);
  assert.equal(guard.env.GH_TOKEN, '${{ github.token }}');
  for (const main of ['current', 'newer', 'missing', 'error']) {
    const stub = `gh() {
      [[ "$1" == api && "$2" == repos/example/site/git/ref/heads/main && "$MAIN" != error ]] || return 1
      if [[ "$MAIN" != missing ]]; then printf '%s\\n' "$MAIN"; fi
    }`;
    const result = spawnSync('/bin/bash', ['-euo', 'pipefail', '-c', stub + '\n' + guard.run + '\necho publish'], {
      env: { PATH: '/nonexistent', MAIN: main, GITHUB_REPOSITORY: 'example/site', GITHUB_SHA: 'current' }, encoding: 'utf8'
    });
    assert.equal(result.status === 0, main === 'current', main);
    assert.equal(result.stdout.includes('publish\n'), main === 'current', main);
  }
});

test('finding 7: main and successful owner runs upload only the validated checkout', () => {
  assert.deepEqual(deploy.on.push.branches, ['main']);
  assert.ok(deploy.on.workflow_run.workflows.includes('Owner Update Price Entry'));
  const { build, deploy: publish } = deploy.jobs;
  assert.equal(build.needs, 'gate');
  assert.equal(build.if, "needs.gate.outputs.publish == 'true'");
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
  assert.equal(publish.steps.length, 2);
  assert.match(publish.steps.at(-1).uses, /^actions\/deploy-pages@/);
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

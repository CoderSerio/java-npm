import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runMaven, runDev } from '../dist/maven.js';

async function fixture(t, body) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-maven-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, 'mvnw'), `#!/usr/bin/env node\n${body}`, { mode: 0o755 });
  return cwd;
}

async function until(check) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(25);
  }
  throw new Error('Timed out waiting for fake Maven');
}

async function events(cwd) {
  try { return (await readFile(path.join(cwd, 'events'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

test('runs wrapper with literal arguments, environment, and exit code', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
fs.writeFileSync('args.json', JSON.stringify({ args: process.argv.slice(2), marker: process.env.JPM_TEST_MARKER }));
process.exitCode = 7;
`);
  const code = await runMaven(cwd, ['test', '-Dvalue=a; echo nope', 'two words'], {
    env: { ...process.env, JPM_TEST_MARKER: 'selected-jdk' }, stdio: 'ignore',
  });
  assert.equal(code, 7);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'args.json'), 'utf8')), {
    args: ['test', '-Dvalue=a; echo nope', 'two words'], marker: 'selected-jdk',
  });
});

test('returns the conventional exit code when the wrapper is killed', async (t) => {
  const cwd = await fixture(t, "process.kill(process.pid, 'SIGKILL');\n");
  assert.equal(await runMaven(cwd, ['test'], { stdio: 'ignore' }), 137);
});

test('missing Maven Wrapper has an actionable error', async () => {
  await assert.rejects(runMaven('/does-not-exist', ['test']), /Maven Wrapper is missing/);
});

test('cancellation terminates the wrapper and its forked children', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
fs.writeFileSync('child.pid', String(child.pid));
setInterval(() => {}, 1000);
`);
  const controller = new AbortController();
  const running = runMaven(cwd, ['test'], { stdio: 'ignore', signal: controller.signal });
  t.after(() => controller.abort());
  let pid;
  await until(async () => {
    try { pid = Number(await readFile(path.join(cwd, 'child.pid'), 'utf8')); return true; }
    catch { return false; }
  });
  controller.abort();
  assert.equal(await running, 143);
  // The killed child was reparented when the wrapper died; it is gone once init reaps it.
  await until(() => {
    try { process.kill(pid, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
  });
});

test('dev recompiles serially, queues edits, and removes stale deleted outputs', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
const args = process.argv.slice(2);
const log = (event) => fs.appendFileSync('events', JSON.stringify(event) + '\\n');
if (args[0] === 'spring-boot:run') {
  log({ event: 'app', trigger: process.env.SPRING_DEVTOOLS_RESTART_TRIGGER_FILE, args });
  setInterval(() => {}, 1000);
} else {
  log({ event: 'compile-start', args });
  setTimeout(() => {
    fs.mkdirSync('target/classes', { recursive: true });
    fs.writeFileSync('target/classes/Current.class', 'compiled');
    log({ event: 'compile-end', completedAt: Date.now() });
  }, 350);
}
`);
  const source = path.join(cwd, 'src/main/java');
  await mkdir(source, { recursive: true });
  await writeFile(path.join(source, 'App.java'), 'first');
  const controller = new AbortController();
  t.after(() => controller.abort());
  const mavenArgs = ['-Pdev', '-s', 'settings with spaces.xml', '-Dtest=value'];
  const running = runDev(cwd, { stdio: 'ignore', signal: controller.signal, args: mavenArgs });
  await until(async () => (await events(cwd)).some((e) => e.event === 'app'));
  await writeFile(path.join(source, 'App.java'), 'second');
  await until(async () => (await events(cwd)).some((e) => e.event === 'compile-start'));
  await writeFile(path.join(source, 'App.java'), 'third');
  await until(async () => (await events(cwd)).filter((e) => e.event === 'compile-end').length === 2);
  await writeFile(path.join(cwd, 'target/classes/Stale.class'), 'stale');
  await rm(path.join(source, 'App.java'));
  await until(async () => (await events(cwd)).filter((e) => e.event === 'compile-end').length === 3);
  await assert.rejects(readFile(path.join(cwd, 'target/classes/Stale.class')), { code: 'ENOENT' });
  const completedAt = (await events(cwd)).filter((e) => e.event === 'compile-end').at(-1).completedAt;
  // The fixture logs before the wrapper exits; jpm publishes the trigger afterward.
  // Wait for this compile's trigger, not a previous value or a partial write.
  await until(async () => {
    const trigger = await readFile(path.join(cwd, 'target/classes/.jpm-reload'), 'utf8');
    return /^\d+\n$/.test(trigger) && Number(trigger) >= completedAt;
  });
  controller.abort();
  assert.equal(await running, 143);
  const recorded = await events(cwd);
  assert.deepEqual(recorded[0], { event: 'app', trigger: '.jpm-reload', args: ['spring-boot:run', ...mavenArgs] });
  for (const event of recorded.filter((e) => e.event === 'compile-start')) {
    assert.deepEqual(event.args, ['compile', ...mavenArgs]);
  }
  assert.deepEqual(recorded.slice(1).map((e) => e.event), [
    'compile-start', 'compile-end', 'compile-start', 'compile-end', 'compile-start', 'compile-end',
  ]);
});

test('failed clean recompilation preserves outputs and cleans again on the next save', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
if (process.argv[2] === 'spring-boot:run') {
  fs.writeFileSync('ready', 'yes');
  setInterval(() => {}, 1000);
} else {
  const source = fs.readFileSync('src/main/java/App.java', 'utf8');
  fs.appendFileSync('events', JSON.stringify({ source }) + '\\n');
  process.exitCode = source === 'broken' ? 1 : 0;
}
`);
  const source = path.join(cwd, 'src/main/java/App.java');
  await mkdir(path.dirname(source), { recursive: true });
  await writeFile(source, 'good');
  const removedSource = path.join(path.dirname(source), 'Removed.java');
  await writeFile(removedSource, 'removed');
  const controller = new AbortController();
  t.after(() => controller.abort());
  const running = runDev(cwd, { stdio: 'ignore', signal: controller.signal });
  await until(async () => {
    try { return await readFile(path.join(cwd, 'ready'), 'utf8'); }
    catch { return false; }
  });
  const trigger = path.join(cwd, 'target/classes/.jpm-reload');
  const original = await readFile(trigger, 'utf8');
  const staleClass = path.join(cwd, 'target/classes/Removed.class');
  await writeFile(staleClass, 'previous output');
  await rm(removedSource);
  await writeFile(source, 'broken');
  await until(async () => (await events(cwd)).length === 1);
  await until(async () => {
    try { return await readFile(staleClass, 'utf8') === 'previous output' && await readFile(trigger, 'utf8') === original; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  });
  assert.equal(await readFile(trigger, 'utf8'), original);
  await writeFile(source, 'fixed');
  await until(async () => {
    try { return /^\d+\n$/.test(await readFile(trigger, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  });
  await assert.rejects(readFile(staleClass), { code: 'ENOENT' });
  controller.abort();
  assert.equal(await running, 143);
  assert.deepEqual(await events(cwd), [{ source: 'broken' }, { source: 'fixed' }]);
});

test('dev fails when the app stops on its own even though Maven reports success', async (t) => {
  const cwd = await fixture(t, `process.exitCode = 0;\n`);
  await mkdir(path.join(cwd, 'src/main/java'), { recursive: true });
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  t.after(() => { console.error = original; });
  assert.equal(await runDev(cwd, { stdio: 'ignore' }), 1);
  assert.match(errors.join('\n'), /stopped on its own.*server\.port/s);
});

test('dev in a module reinstalls the other modules when they change and restarts the app', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
const args = process.argv.slice(2);
const log = (event) => fs.appendFileSync('events', JSON.stringify({ event, args }) + '\\n');
if (args.includes('spring-boot:run')) {
  log('app');
  setInterval(() => {}, 1000);
} else if (args.includes('install')) {
  log('install');
  process.exitCode = fs.readFileSync('common/src/main/java/Greeting.java', 'utf8') === 'broken' ? 1 : 0;
} else log('compile');
`);
  const library = path.join(cwd, 'common/src/main/java/Greeting.java');
  const app = path.join(cwd, 'app/src/main/java/App.java');
  for (const file of [library, app]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'first');
  }
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  const controller = new AbortController();
  t.after(() => { console.error = original; controller.abort(); });
  await mkdir(path.join(cwd, 'common/src/main/resources'), { recursive: true });
  await writeFile(path.join(cwd, 'common/src/main/resources/obsolete.txt'), 'old resource');
  const running = runDev(cwd, { stdio: 'ignore', signal: controller.signal, args: ['-q'], module: { path: 'app', others: ['common'] } });
  const count = async (name) => (await events(cwd)).filter((e) => e.event === name).length;
  await until(async () => await count('app') === 1);
  await writeFile(app, 'second');
  await until(async () => await count('compile') === 1);
  await rm(path.join(cwd, 'common/src/main/resources/obsolete.txt'));
  await until(async () => await count('app') === 2);
  // A failed module build leaves the app stopped until a later save builds again.
  await writeFile(library, 'broken');
  await until(async () => await count('install') === 3);
  await until(async () => errors.some((line) => /building the modules failed/.test(line)));
  await writeFile(library, 'fixed');
  await until(async () => await count('app') === 3);
  controller.abort();
  assert.equal(await running, 143);
  const install = ['-pl', 'app', '-am', 'install', '-DskipTests', '-q'];
  const run = ['-pl', 'app', 'spring-boot:run', '-q'];
  assert.deepEqual((await events(cwd)).map(({ event, args }) => [event, args]), [
    ['install', install], ['app', run], ['compile', ['-pl', 'app', 'compile', '-q']],
    ['install', ['-pl', 'app', '-am', 'clean', 'install', '-DskipTests', '-q']], ['app', run], ['install', install], ['install', install], ['app', run],
  ]);
});

test('dev in a module stops before starting the app when the modules do not build', async (t) => {
  const cwd = await fixture(t, `process.exitCode = process.argv.includes('install') ? 1 : 0;\n`);
  await mkdir(path.join(cwd, 'app/src/main/java'), { recursive: true });
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  t.after(() => { console.error = original; });
  assert.equal(await runDev(cwd, { stdio: 'ignore', module: { path: 'app', others: [] } }), 1);
  assert.match(errors.join('\n'), /building the modules failed/);
});

test('dev in a module rebuilds when a module changes during the first build', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync('events', JSON.stringify(args.includes('install') ? 'install' : args.includes('spring-boot:run') ? 'app' : 'compile') + '\\n');
if (args.includes('spring-boot:run')) setInterval(() => {}, 1000);
else if (args.includes('install') && !fs.existsSync('go')) {
  // The first build has packaged the module and waits while it is edited.
  const wait = setInterval(() => { if (fs.existsSync('go')) clearInterval(wait); }, 20);
}
`);
  const library = path.join(cwd, 'common/src/main/java/Greeting.java');
  for (const file of [library, path.join(cwd, 'app/src/main/java/App.java')]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'first');
  }
  const controller = new AbortController();
  t.after(() => controller.abort());
  const running = runDev(cwd, { stdio: 'ignore', signal: controller.signal, module: { path: 'app', others: ['common'] } });
  await until(async () => (await events(cwd)).length === 1);
  await writeFile(library, 'second');
  await writeFile(path.join(cwd, 'go'), '');
  await until(async () => (await events(cwd)).filter((event) => event === 'app').length === 2);
  controller.abort();
  assert.equal(await running, 143);
  assert.deepEqual(await events(cwd), ['install', 'app', 'install', 'app']);
});

test('stopping dev while the app exits for a module rebuild starts no further build', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
const args = process.argv.slice(2);
const log = (event) => fs.appendFileSync('events', JSON.stringify(event) + '\\n');
if (args.includes('spring-boot:run')) {
  log('app');
  setInterval(() => {}, 1000);
  // The app takes a moment to shut down.
  process.once('SIGTERM', () => { log('stopping'); setTimeout(() => process.exit(0), 500); });
} else log(args.includes('install') ? 'install' : 'compile');
`);
  const library = path.join(cwd, 'common/src/main/java/Greeting.java');
  for (const file of [library, path.join(cwd, 'app/src/main/java/App.java')]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'first');
  }
  const controller = new AbortController();
  t.after(() => controller.abort());
  const running = runDev(cwd, { stdio: 'ignore', signal: controller.signal, module: { path: 'app', others: ['common'] } });
  await until(async () => (await events(cwd)).includes('app'));
  await writeFile(library, 'second');
  await until(async () => (await events(cwd)).includes('stopping'));
  controller.abort();
  assert.equal(await running, 143);
  assert.deepEqual((await events(cwd)).filter((event) => event !== 'stopping'), ['install', 'app']);
});

test('dev says where the app listens once it has started, and notes restarts', async (t) => {
  const cwd = await fixture(t, `
const fs = require('node:fs');
if (process.argv.includes('spring-boot:run')) {
  const log = (line) => process.stdout.write(line + '\\n');
  log('[INFO] --- spring-boot:4.2.0:run (default-cli) @ demo ---');
  log('2026-12-07T10:23:36.565+08:00  INFO 1 --- [demo] [  restartedMain] o.s.boot.tomcat.TomcatWebServer          : Tomcat started on port 8080 (http) with context path \\'/api\\'');
  // Spring's own line arrives in two writes, as from a pipe.
  process.stdout.write('2026-12-07T10:23:36.567+08:00  INFO 1 --- [demo] [  restartedMain] c.e.demo.DemoApplication : Started DemoApp');
  setTimeout(() => {
    log('lication in 0.588 seconds (process running for 0.821)');
    // Several connectors, as Spring Boot 3.5+ logs them.
    log('Tomcat started on ports 8080 (http), 8443 (https) with context path \\'/api\\'');
    log('Started DemoApplication in 0.31 seconds (process running for 9.2)');
    fs.writeFileSync('done', '');
  }, 50);
  setInterval(() => {}, 1000);
}
`);
  await mkdir(path.join(cwd, 'src/main/java'), { recursive: true });
  let output = '';
  const write = process.stdout.write;
  process.stdout.write = (chunk, ...rest) => { output += String(chunk); return typeof rest.at(-1) === 'function' ? (rest.at(-1)(), true) : true; };
  const controller = new AbortController();
  t.after(() => { process.stdout.write = write; controller.abort(); });
  const running = runDev(cwd, { signal: controller.signal });
  await until(async () => { try { await readFile(path.join(cwd, 'done')); return /Restarted/.test(output); } catch { return false; } });
  controller.abort();
  assert.equal(await running, 143);
  process.stdout.write = write;
  // The app's own output still reaches the terminal, followed by the addresses.
  assert.match(output, /Tomcat started on port 8080/);
  assert.match(output, /jpm dev {2}ready in [\d.]+ s\n\n {2}➜ {2}Local: {3}http:\/\/localhost:8080\/api\//);
  assert.match(output, /➜ {2}Restarted in 0\.31 s · http:\/\/localhost:8080\/api\/ · https:\/\/localhost:8443\/api\//);
  assert.equal(output.match(/ready in/g).length, 1);
});

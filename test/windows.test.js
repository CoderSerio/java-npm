import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';
import { shellEnvironment } from '../dist/jdk.js';
import { runMaven } from '../dist/maven.js';
import { extractWindowsJdk, validWindowsPath } from '../dist/windows-archive.js';

const execute = promisify(execFile);
const native = { skip: process.platform !== 'win32' };

test('archive names must map to ordinary Windows files', () => {
  assert.ok(validWindowsPath('jdk-21.0.1/bin/java.exe'));
  for (const name of ['..', 'bin/../java', 'NUL.txt', 'CON ', 'LPT1.class', 'foo:bar', 'a/b.', 'D:/tmp', 'one\\two']) {
    assert.equal(validWindowsPath(name), false, name);
  }
});

test('native Maven wrapper preserves spaces and propagates the exit code', native, async t => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'jpm wrapper '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, 'mvnw.cmd'), '@echo off\r\nif "%~1"=="-Dmessage=hello world" exit /b 19\r\nexit /b 1\r\n');
  assert.equal(await runMaven(cwd, ['-Dmessage=hello world']), 19);
});

test('the Windows wrapper forwards Maven output to the calling terminal', native, async t => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'jpm output '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, 'output.cjs'), "console.log('building'); console.error('diagnostic');");
  await writeFile(path.join(cwd, 'mvnw.cmd'), '@echo off\r\n"%JPM_TEST_NODE%" output.cjs\r\n');
  const maven = new URL('../dist/maven.js', import.meta.url).href;
  const script = `import { runMaven } from ${JSON.stringify(maven)}; process.exitCode = await runMaven(process.cwd(), []);`;
  const { stdout, stderr } = await execute(process.execPath, ['--input-type=module', '-e', script], {
    cwd, env: { ...process.env, JPM_TEST_NODE: process.execPath },
  });
  assert.equal(stdout.trim(), 'building');
  assert.equal(stderr.trim(), 'diagnostic');
});

test('stopping the Windows wrapper stops its long-lived child', native, async t => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'jpm stop '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, 'app.cjs'), "require('fs').writeFileSync('pid', String(process.pid)); setInterval(() => {}, 60000);");
  await writeFile(path.join(cwd, 'mvnw.cmd'), '@echo off\r\n"%JPM_TEST_NODE%" app.cjs\r\n');
  const stop = new AbortController();
  const job = runMaven(cwd, [], { env: { ...process.env, JPM_TEST_NODE: process.execPath }, signal: stop.signal });
  try {
    let pid;
    for (let i = 0; i < 100 && !pid; i++) {
      pid = Number(await readFile(path.join(cwd, 'pid'), 'utf8').catch(() => ''));
      if (!pid) await delay(100);
    }
    assert.ok(pid, 'child started');
    stop.abort();
    assert.equal(await job, 143);
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  } finally { stop.abort(); await job; }
});

test('PowerShell can apply the selected JDK environment literally', native, async () => {
  const home = "C:\\tools\\Bob's JDK";
  const script = shellEnvironment({ home }, { Path: 'C:\\Windows' });
  const encoded = Buffer.from(script + '\nWrite-Output $env:JAVA_HOME\nWrite-Output $env:Path', 'utf16le').toString('base64');
  const { stdout } = await execute('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded]);
  assert.deepEqual(stdout.trim().split(/\r?\n/), [home, home + '\\bin;C:\\Windows']);
});


test('native Temurin ZIP layout is preserved when installing on Windows', native, async t => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'jpm zip '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(path.join(cwd, 'jdk-21', 'bin'), { recursive: true });
  await writeFile(path.join(cwd, 'jdk-21', 'bin', 'release.txt'), 'sample');
  await execute('powershell.exe', ['-NoProfile', '-Command', 'Compress-Archive -LiteralPath jdk-21 -DestinationPath jdk.zip'], { cwd });
  await extractWindowsJdk(path.join(cwd, 'jdk.zip'), path.join(cwd, 'unpacked'));
  assert.equal(await readFile(path.join(cwd, 'unpacked', 'jdk-21', 'bin', 'release.txt'), 'utf8'), 'sample');
});

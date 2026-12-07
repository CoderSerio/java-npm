import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { c as pack } from 'tar';

delete process.env.JPM_ADOPTIUM_API;
delete process.env.JPM_ADOPTIUM_DOWNLOAD;
delete process.env.JPM_INITIALIZR_URL;
delete process.env.JPM_MAVEN_REPOSITORY;

// A Spring Boot POM with 2-space indentation; dependencies as package.json mirrors them.
function pomFor(dependencies = {}, { java = '17', boot = '4.1.2', extra = '' } = {}) {
  const fields = Object.entries(dependencies).map(([coordinate, value]) => {
    const [groupId, artifactId] = coordinate.split(':');
    const entry = typeof value === 'string' ? { version: value } : value;
    return `    <dependency>\n${Object.entries({ groupId, artifactId, ...entry }).map(([key, field]) => `      <${key}>${field}</${key}>`).join('\n')}\n    </dependency>\n`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n  <modelVersion>4.0.0</modelVersion>\n  <parent>\n    <groupId>org.springframework.boot</groupId>\n    <artifactId>spring-boot-starter-parent</artifactId>\n    <version>${boot}</version>\n    <relativePath/>\n  </parent>\n  <groupId>com.example</groupId>\n  <artifactId>demo</artifactId>\n  <version>0.0.1-SNAPSHOT</version>\n  <properties>\n    <java.version>${java}</java.version>\n  </properties>${extra}\n  <dependencies>\n${fields}  </dependencies>\n</project>\n`;
}

// pom.xml declares the dependencies; package.json mirrors them.
async function writeProject(cwd, manifest, options) {
  await writeFile(path.join(cwd, 'pom.xml'), pomFor(manifest.java.dependencies, options));
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
}

const execute = promisify(execFile);
const binary = fileURLToPath(new URL('../bin/jpm.js', import.meta.url));

test('CLI help and invalid commands return useful exit statuses', async () => {
  const { stdout } = await execute(process.execPath, [binary, '--help']);
  assert.match(stdout, /jpm create/);
  const reference = /^Command reference for this installation: (.+)$/m.exec(stdout);
  assert.ok(reference);
  assert.match(await readFile(reference[1], 'utf8'), /### `jpm outdated`/);
  await assert.rejects(execute(process.execPath, [binary, 'unknown']), error => error.code === 1 && /Unknown command/.test(error.stderr));
  await assert.rejects(execute(process.execPath, [binary, 'create', '../bad', '-y']), error => error.code === 1 && /project name/.test(error.stderr));
});

test('noninteractive entry points stay plain and never wait for a welcome or creation prompt', async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-plain-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const options = { cwd, timeout: 5000, env: { ...process.env, TERM: 'xterm-256color', FORCE_COLOR: '1' } };
  const help = (await execute(process.execPath, [binary], options)).stdout;
  assert.match(help, /jpm create/);
  assert.doesNotMatch(help, /\x1b|What would you like to do|[\u2800-\u28ff]/);
  const version = (await execute(process.execPath, [binary, '--version'], options)).stdout;
  assert.match(version, /^\d+\.\d+\.\d+(?:-[\w.]+)?\n$/);
  await assert.rejects(execute(process.execPath, [binary, 'create'], options), error => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /Provide a project name/);
    assert.doesNotMatch(error.stdout, /\x1b|Project name|Java compile target/);
    return true;
  });
  const doctor = (await execute(process.execPath, [binary, 'doctor'], options)).stdout;
  assert.match(doctor, /WARN Project: No jpm project/);
  assert.doesNotMatch(doctor, /ERROR|\x1b|[\u2800-\u28ff]/);
});

test('doctor reports multiple failures as JSON and returns a nonzero exit code without writing files', async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-doctor-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  // Outside a project only the environment is checked, and a healthy environment passes.
  const outside = JSON.parse((await execute(process.execPath, [binary, 'doctor', '--json'], { cwd })).stdout);
  assert.equal(outside.project, false);
  assert.deepEqual(outside.checks.map(check => check.name).filter(name => ['Maven Wrapper', 'POM'].includes(name)), []);
  await writeFile(path.join(cwd, 'package.json'), '{"java": {}}');
  await assert.rejects(execute(process.execPath, [binary, 'doctor', '--json'], { cwd }), error => {
    const report = JSON.parse(error.stdout);
    assert.equal(error.code, 1);
    assert.equal(report.ok, false);
    assert.ok(report.checks.filter(check => check.status === 'error').length >= 2);
    return true;
  });
});

test('sync rewrites the package.json copy from pom.xml, and remove edits pom.xml without touching npm dependencies', async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const manifest = { name: 'demo', version: '0.1.0', dependencies: { example: '1.0.0' }, java: { version: '21', dependencies: { 'org.example:utility': '1.2.3' } } };
  await writeProject(cwd, manifest);
  const run = args => execute(process.execPath, [binary, ...args], { cwd }).then(result => ({ code: 0, ...result }), error => error);
  assert.match((await run(['sync', '--check'])).stdout, /package\.json matches pom\.xml/);

  // An entry written into package.json by hand is reported, never installed, and removed by sync.
  const edited = { ...manifest, java: { ...manifest.java, dependencies: { ...manifest.java.dependencies, 'com.google.guava:guava': '33.0.0-jre' } } };
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(edited));
  const check = await run(['sync', '--check']);
  assert.equal(check.code, 1);
  assert.match(check.stderr, /\+ com\.google\.guava:guava\s+33\.0\.0-jre\s+only in package\.json/);
  assert.match(check.stderr, /jpm add com\.google\.guava:guava@33\.0\.0-jre/);
  assert.doesNotMatch(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), /guava/);
  assert.match((await run(['sync'])).stdout, /Rewrote the dependencies in package\.json from pom\.xml/);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')), manifest);

  await run(['remove', 'org.example:utility']);
  const saved = JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8'));
  assert.deepEqual(saved.dependencies, manifest.dependencies);
  assert.deepEqual(saved.java.dependencies, {});
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pomFor().replace('\n  <dependencies>\n  </dependencies>', ''));
  // Removing an entry that is only in package.json just drops it from the copy.
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(edited));
  await writeFile(path.join(cwd, 'pom.xml'), pomFor(manifest.java.dependencies));
  assert.match((await run(['remove', 'com.google.guava:guava'])).stdout, /was only in package\.json, not in pom\.xml/);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')), manifest);
  assert.match((await run(['remove', 'org.example:absent'])).stderr, /not a direct Java dependency of pom\.xml/);
});

test('updating a dependency preserves its test scope and optional flag', async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-add-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const javaHome = path.join(cwd, 'jdk');
  await mkdir(path.join(javaHome, 'bin'), { recursive: true });
  await writeFile(path.join(javaHome, 'bin', 'java'), `#!${process.execPath}\nconsole.error('java.specification.version = 21');\n`, { mode: 0o755 });
  await writeFile(path.join(javaHome, 'bin', 'javac'), `#!${process.execPath}\nconsole.log('javac 21.0.1');\n`, { mode: 0o755 });
  await writeFile(path.join(cwd, 'mvnw'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const dependencies = { 'org.example:utility': { version: '1.0.0', scope: 'test', optional: true } };
  await writeProject(cwd, { name: 'demo', java: { version: '21', dependencies } });
  await execute(process.execPath, [binary, 'add', 'org.example:utility@2.0.0'], { cwd, env: { ...process.env, JAVA_HOME: javaHome, SDKMAN_CANDIDATES_DIR: cwd, PATH: '' } });
  const saved = JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8'));
  assert.deepEqual(saved.java.dependencies['org.example:utility'], { version: '2.0.0', scope: 'test', optional: true });
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pomFor({ 'org.example:utility': { ...dependencies['org.example:utility'], version: '2.0.0' } }));
});

async function switchingFixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-switch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cwd = path.join(directory, 'project');
  const userDirectory = path.join(directory, 'user');
  const standalone = path.join(directory, 'standalone');
  await Promise.all([cwd, userDirectory, standalone].map(file => mkdir(file)));
  const jdks = path.join(userDirectory, '.sdkman', 'candidates', 'java');
  for (const major of [17, 21, 25]) {
    const bin = path.join(jdks, String(major), 'bin');
    await mkdir(bin, { recursive: true });
    await writeFile(path.join(bin, 'java'), `#!${process.execPath}\nconsole.error('java.specification.version = ${major}');\n`, { mode: 0o755 });
    await writeFile(path.join(bin, 'javac'), `#!${process.execPath}\nconsole.log('javac ${major}.0.1');\n`, { mode: 0o755 });
  }
  const manifest = { name: 'demo', version: '0.1.0', java: { version: '17', dependencies: {} } };
  await writeProject(cwd, manifest);
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\nrequire('node:fs').writeFileSync('selected-java.txt',process.env.JAVA_HOME);\n`, { mode: 0o755 });
  // This HOME belongs only to child processes, so --global cannot touch the real user config.
  const env = { ...process.env, HOME: userDirectory, JAVA_HOME: path.join(jdks, '17'), SDKMAN_CANDIDATES_DIR: path.dirname(jdks), PATH: '/usr/bin:/bin' };
  const run = (args, location = cwd) => execute(process.execPath, [binary, ...args], { cwd: location, env });
  const runWithFetch = async (args, source, location = cwd) => {
    const preload = path.join(directory, 'fetch.mjs');
    await writeFile(preload, source);
    return execute(process.execPath, ['--import', preload, binary, ...args], { cwd: location, env, timeout: 15_000 });
  };
  return { cwd, userDirectory, standalone, jdks, manifest, env, run, runWithFetch };
}

test('JDK list filters locally without fetching or marking an excluded selection current', async t => {
  const { cwd, runWithFetch } = await switchingFixture(t);
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  const noNetwork = 'globalThis.fetch = () => { throw new Error("Unexpected network request"); };';
  const output = (await runWithFetch(['jdk', 'list', '17'], noNetwork)).stdout;
  assert.match(output, /  Java 17\t/);
  assert.doesNotMatch(output, /\(current\)|Java 25/);
  assert.match(output, /Current selection: Java 21 \(outside this filter\)/);
  assert.match((await runWithFetch(['jdk', 'list', '91'], noNetwork)).stdout, /No installed Java 91 JDKs/);
  for (const args of [['list', '21.0.1'], ['list', '100'], ['list', '21', '17'], ['list', '--all'], ['list', '-d', 'temurin']]) {
    await assert.rejects(runWithFetch(['jdk', ...args], noNetwork), error => error.code === 1 && !/Unexpected network/.test(error.stderr));
  }
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
});

test('JDK i installs without selecting, use installs missing JDKs, and both reuse the cache', async t => {
  const { cwd, userDirectory, runWithFetch } = await switchingFixture(t);
  const source = path.join(cwd, 'archive');
  const bin = path.join(source, 'jdk-91', 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'java'), `#!${process.execPath}\nconsole.error('java.specification.version = 91');\n`, { mode: 0o755 });
  await writeFile(path.join(bin, 'javac'), `#!${process.execPath}\nconsole.log('javac 91.0.1');\n`, { mode: 0o755 });
  const archive = path.join(cwd, 'jdk.tar.gz');
  await pack({ gzip: true, cwd: source, file: archive }, ['jdk-91']);
  const data = await readFile(archive);
  const metadata = [{ release_type: 'ga', vendor: 'eclipse', version_data: { major: 91, openjdk_version: '91.0.1+1' }, binaries: [{
    os: process.platform === 'darwin' ? 'mac' : 'linux', architecture: process.arch === 'arm64' ? 'aarch64' : 'x64',
    image_type: 'jdk', jvm_impl: 'hotspot', heap_size: 'normal', project: 'jdk', package: {
    link: 'https://github.com/adoptium/temurin91-binaries/releases/download/test/jdk.tar.gz',
    size: data.length, checksum: createHash('sha256').update(data).digest('hex'),
  } }] }];
  const download = `import { readFile } from 'node:fs/promises';
    globalThis.fetch = async url => {
      const host = new URL(url).hostname;
      if (host === 'api.adoptium.net') return Response.json(${JSON.stringify(metadata)});
      if (host === 'github.com') return new Response(await readFile(${JSON.stringify(archive)}));
      throw new Error('Unexpected network request');
    };`;
  const noNetwork = 'globalThis.fetch = () => { throw new Error("Unexpected network request"); };';
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  assert.match((await runWithFetch(['jdk', 'i', '91'], download)).stdout, /Selection unchanged/);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
  await rm(path.join(userDirectory, '.jpm', 'jdks', '91'), { recursive: true });
  assert.match((await runWithFetch(['jdk', 'use', '91'], download)).stdout, /Downloading Temurin 91[\s\S]*Saved Java 91/);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=91\n');
  assert.doesNotMatch((await runWithFetch(['jdk', 'use', '91'], noNetwork)).stdout, /Downloading/);
  await runWithFetch(['jdk', 'i'], noNetwork);
  await runWithFetch(['jdk', 'install', '91'], noNetwork);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=91\n');
});

test('JDK use rejects incompatible targets before fetching and preserves selection after a download failure', async t => {
  const { cwd, manifest, runWithFetch } = await switchingFixture(t);
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  manifest.java.version = '99';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  const failure = 'globalThis.fetch = async () => new Response("Unavailable", { status: 503 });';
  await assert.rejects(runWithFetch(['jdk', 'use', '91'], failure), error => {
    assert.match(error.stderr, /cannot build/);
    assert.doesNotMatch(error.stdout, /Downloading|Saved/);
    return error.code === 1;
  });
  await assert.rejects(runWithFetch(['jdk', 'use', '99'], failure), error => {
    assert.match(error.stdout, /Downloading Temurin 99/);
    assert.match(error.stderr, /HTTP 503/);
    return error.code === 1;
  });
  await assert.rejects(runWithFetch(['jdk', 'use', '100', '--global'], failure), error => {
    assert.match(error.stderr, /major version/);
    assert.doesNotMatch(error.stdout, /Downloading|Saved/);
    return error.code === 1;
  });
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
});

test('remote JDK listing marks only matching Temurin builds and stays useful when selection is missing', async t => {
  const { cwd, jdks, env, userDirectory, runWithFetch } = await switchingFixture(t);
  const architecture = process.arch === 'arm64' ? 'aarch64' : 'x64';
  const current = path.join(jdks, '21');
  const zulu = path.join(userDirectory, '.jpm', 'jdks', '21');
  await cp(current, zulu, { recursive: true });
  for (const [home, vendor, runtime] of [[current, 'Eclipse Adoptium', '21.0.1+12-LTS'], [zulu, 'Azul Systems, Inc.', '21.0.2+8-LTS']]) {
    await writeFile(path.join(home, 'bin', 'java'), `#!${process.execPath}\nconsole.error(${JSON.stringify(`java.specification.version = 21\njava.runtime.version = ${runtime}\njava.vendor = ${vendor}\nos.arch = ${architecture}`)});\n`, { mode: 0o755 });
  }
  env.JAVA_HOME = current;
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  const releases = ['21.0.2+8', '21.0.1+12-LTS'].map(runtime => ({
    release_type: 'ga', vendor: 'eclipse', version_data: { major: 21, openjdk_version: runtime },
    binaries: [{ os: process.platform === 'darwin' ? 'mac' : 'linux', architecture,
      image_type: 'jdk', jvm_impl: 'hotspot', heap_size: 'normal', project: 'jdk',
      package: { size: 1, checksum: '0'.repeat(64), link: 'https://github.com/adoptium/temurin21-binaries/releases/download/test/jdk.tar.gz' } }],
  }));
  const catalog = `globalThis.fetch = async url => {
    if (!String(url).startsWith('https://api.adoptium.net/v3/assets/feature_releases/21/ga?')) throw new Error('Unexpected network request');
    return Response.json(${JSON.stringify(releases)});
  };`;
  const output = (await runWithFetch(['jdk', 'list', '21', '-r'], catalog)).stdout;
  assert.match(output.split('\n')[1], /^\* 21\.0\.1\+12\s+Temurin\s+current$/);
  assert.match(output, /21\.0\.2\+8\s+Temurin\s+available/);
  assert.equal((await runWithFetch(['jdk', 'list', '--remote', '21'], catalog)).stdout, output);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
  await writeFile(path.join(cwd, '.jpmrc'), 'java=99\n');
  const missing = await runWithFetch(['jdk', 'list', '21', '-r'], catalog);
  assert.match(missing.stdout, /21\.0\.1\+12\s+Temurin\s+installed/);
  assert.match(missing.stderr, /Current selection could not be resolved/);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=99\n');
  await assert.rejects(runWithFetch(['jdk', 'list', '21', '-r'], 'globalThis.fetch = async () => new Response(null, { status: 503 });'), error => error.code === 1 && /HTTP 503/.test(error.stderr));
});

test('project JDK switching affects Maven while keeping the compile target and POM unchanged', async t => {
  const { cwd, manifest, run } = await switchingFixture(t);
  const pom = await readFile(path.join(cwd, 'pom.xml'), 'utf8');
  await run(['jdk', 'use', '21']);
  assert.match(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), /^java=21$/m);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')), manifest);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  await run(['test']);
  assert.match(await readFile(path.join(cwd, 'selected-java.txt'), 'utf8'), /java\/21$/);
  assert.match((await run(['jdk'])).stdout, /^Installed JDKs.*\n\* Java 21 \(current\)[\s\S]+Selected by .*\.jpmrc/);
  manifest.java.version = '21';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  await assert.rejects(run(['jdk', 'use', '17']), error => error.code === 1 && /cannot build/.test(error.stderr));
  const sourceDirectory = path.join(cwd, 'src');
  await mkdir(sourceDirectory);
  await assert.rejects(run(['jdk', 'use', '17'], sourceDirectory), error => error.code === 1 && /cannot build/.test(error.stderr));
  assert.match(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), /java=21/);
  await writeFile(path.join(cwd, '.jpmrc'), 'java=17\n');
  await assert.rejects(run(['build']), error => error.code === 1 && /cannot build/.test(error.stderr));
});

test('global selection stays separate and shell env emits only exports without changing files', async t => {
  const { cwd, userDirectory, standalone, run } = await switchingFixture(t);
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  await run(['jdk', 'use', '25', '--global']);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
  assert.match(await readFile(path.join(userDirectory, '.jpmrc'), 'utf8'), /java=25/);
  assert.match((await run(['jdk'], standalone)).stdout, /^Installed JDKs.*\n\* Java 25 \(current\)/);
  assert.match((await run(['jdk'])).stdout, /^Installed JDKs.*\n\* Java 21 \(current\)/);
  const exports = (await run(['jdk', 'env', '17'])).stdout;
  assert.match(exports, /^export JAVA_HOME='[^\n]+';\nexport PATH='[^\n]+';\n\n?$/);
  assert.doesNotMatch(exports, /Saved|Selected|JDK:/);
  assert.match(exports, /java\/17/);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
  await assert.rejects(run(['jdk', 'env', '16']), error => error.code === 1 && error.stdout === '');
  assert.match((await run(['jdk', 'list'], standalone)).stdout, /Java 25 \(current\)[\s\S]+Java 17[\s\S]+Java 21/);
  await rm(path.join(cwd, '.jpmrc'));
  const child = path.join(cwd, 'src');
  await mkdir(child);
  assert.match((await run(['jdk'], child)).stdout, /\* Java 17 \(current\)[\s\S]+Selected by package\.json/);
});

test('JDK listing marks only the resolved installation and puts it first without changing selection', async t => {
  const { cwd, userDirectory, jdks, env } = await switchingFixture(t);
  const alternate = path.join(userDirectory, 'alternate-21');
  await cp(path.join(jdks, '21'), alternate, { recursive: true });
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  const options = { cwd, env: { ...env, JAVA_HOME: alternate } };
  const output = (await execute(process.execPath, [binary, 'jdk'], options)).stdout;
  assert.equal(output.split('\n')[1], `* Java 21 (current)\t${await realpath(alternate)}`);
  assert.equal((output.match(/\(current\)/g) ?? []).length, 1);
  assert.ok(output.includes(`  Java 21\t${await realpath(path.join(jdks, '21'))}`));
  assert.doesNotMatch(output, /\x1b/);
  assert.equal((await execute(process.execPath, [binary, 'jdk', 'list'], options)).stdout, output);
  assert.equal(await readFile(path.join(cwd, '.jpmrc'), 'utf8'), 'java=21\n');
});

test('JDK listing handles absent, unavailable, and invalid selections without marking another JDK current', async t => {
  const { standalone, run } = await switchingFixture(t);
  const unconfigured = (await run(['jdk'], standalone)).stdout;
  assert.match(unconfigured, /Java 17/);
  assert.match(unconfigured, /No JDK selected for jpm/);
  assert.doesNotMatch(unconfigured, /\(current\)/);
  await assert.rejects(readFile(path.join(standalone, '.jpmrc')), { code: 'ENOENT' });
  for (const [config, message] of [['java=99\n', /JDK 99 was not found/], ['java=invalid\n', /major version/]]) {
    await writeFile(path.join(standalone, '.jpmrc'), config);
    await assert.rejects(run(['jdk', 'list'], standalone), error => {
      assert.equal(error.code, 1);
      assert.match(error.stdout, /Java 17/);
      assert.doesNotMatch(error.stdout, /\(current\)/);
      assert.match(error.stderr, message);
      return true;
    });
    assert.equal(await readFile(path.join(standalone, '.jpmrc'), 'utf8'), config);
  }
});

test('list shows the dependencies pom.xml declares, as text and JSON, without using Java or writing files', async t => {
  const { cwd, manifest, run } = await switchingFixture(t);
  manifest.java.dependencies = {
    'org.example:zebra': '1.2.3',
    'org.example:alpha': { scope: 'test', optional: true },
  };
  await writeProject(cwd, manifest);
  const pom = await readFile(path.join(cwd, 'pom.xml'), 'utf8');
  // package.json says more than pom.xml: list reports pom.xml and warns, but changes nothing.
  const edited = JSON.stringify({ ...manifest, java: { ...manifest.java, dependencies: { ...manifest.java.dependencies, 'org.example:extra': '1.0.0' } } });
  await writeFile(path.join(cwd, 'package.json'), edited);
  await writeFile(path.join(cwd, '.jpmrc'), 'invalid configuration\n');
  const listed = await run(['list', '--json']);
  assert.deepEqual(JSON.parse(listed.stdout), { dependencies: [
    { coordinate: 'org.example:zebra', version: '1.2.3', scope: 'compile', optional: false },
    { coordinate: 'org.example:alpha', version: null, scope: 'test', optional: true },
  ] });
  assert.match(listed.stderr, /package\.json does not match pom\.xml[\s\S]*\+ org\.example:extra[\s\S]*jpm add org\.example:extra@1\.0\.0[\s\S]*package\.json was left as it is/);
  assert.match((await run(['list'])).stdout, /org.example:alpha\tmanaged\ttest\toptional/);
  assert.equal(await readFile(path.join(cwd, 'package.json'), 'utf8'), edited);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  await assert.rejects(readFile(path.join(cwd, 'selected-java.txt')), { code: 'ENOENT' });
  await assert.rejects(run(['list', 'unexpected']), error => error.code === 1 && /Usage: jpm list/.test(error.stderr));
  manifest.java.dependencies = {};
  await writeProject(cwd, manifest);
  const empty = await run(['list']);
  assert.match(empty.stdout, /pom\.xml declares no Java dependencies/);
  assert.equal(empty.stderr, '');
});

test('tree runs the Maven goal and forwards arguments including --help with the original exit code', async t => {
  const { cwd, run } = await switchingFixture(t);
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\nrequire('node:fs').writeFileSync('maven-args.json', JSON.stringify(process.argv.slice(2)));\nprocess.exit(7);\n`, { mode: 0o755 });
  const args = ['-Dincludes=org.apache.commons:*', '--help'];
  await assert.rejects(run(['tree', '--', ...args]), error => error.code === 7);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'maven-args.json'), 'utf8')), ['dependency:tree', ...args]);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pomFor());
  await assert.rejects(run(['tree', '-Dverbose']), error => error.code === 1 && /after --/.test(error.stderr));
  assert.match((await run(['tree', '--help'])).stdout, /jpm tree/);
});

test('add leaves JSON and POM untouched when configuration, JDK compatibility or Wrapper preflight fails', async t => {
  const { cwd, manifest, run } = await switchingFixture(t);
  manifest.java.version = '21';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  const before = await Promise.all(['package.json', 'pom.xml'].map(file => readFile(path.join(cwd, file), 'utf8')));
  const unchanged = async () => assert.deepEqual(await Promise.all(['package.json', 'pom.xml'].map(file => readFile(path.join(cwd, file), 'utf8'))), before);
  const args = ['add', 'org.example:another@1.0.0'];
  await writeFile(path.join(cwd, '.jpmrc'), 'unsupported=true\n');
  await assert.rejects(run(args), error => error.code === 1 && /unsupported setting/.test(error.stderr));
  await unchanged();
  await writeFile(path.join(cwd, '.jpmrc'), 'java=17\n');
  await assert.rejects(run(args), error => error.code === 1 && /cannot build/.test(error.stderr));
  await unchanged();
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  await rm(path.join(cwd, 'mvnw'));
  await assert.rejects(run(args), error => error.code === 1 && /Maven Wrapper/.test(error.stderr));
  await unchanged();
  await mkdir(path.join(cwd, 'mvnw'));
  await assert.rejects(run(args), error => error.code === 1 && /Maven Wrapper/.test(error.stderr));
  await unchanged();
});

test('add retains a saved dependency after Maven failure and explains how to retry', async t => {
  const { cwd, run } = await switchingFixture(t);
  await writeFile(path.join(cwd, 'mvnw'), '#!/bin/sh\nexit 7\n', { mode: 0o755 });
  await assert.rejects(run(['add', 'org.example:another@1.0.0']), error => {
    assert.equal(error.code, 7);
    assert.match(error.stderr, /remains in pom\.xml and package\.json/);
    assert.match(error.stderr, /retry jpm install/);
    return true;
  });
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies['org.example:another'], '1.0.0');
  assert.match(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), /<artifactId>another<\/artifactId>/);
});

test('add without a version pins the latest stable release unless Spring Boot manages the dependency', async t => {
  const { cwd, manifest, runWithFetch } = await switchingFixture(t);
  manifest.java.version = '21';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  // The fake wrapper answers help:effective-pom with one managed dependency and succeeds for every other goal.
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path');
const output = process.argv.find(arg => arg.startsWith('-Doutput='));
if (output) {
  const file = path.resolve(output.slice('-Doutput='.length));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '<project><groupId>com.example</groupId><artifactId>demo</artifactId><dependencyManagement><dependencies><dependency><groupId>org.example</groupId><artifactId>managed</artifactId><version>1.0.0</version></dependency></dependencies></dependencyManagement></project>');
}
`, { mode: 0o755 });
  const metadata = `globalThis.fetch = async url => String(url).includes('/org/example/missing/')
    ? new Response('Not found', { status: 404 })
    : new Response('<metadata><versioning><release>3.0.0-RC1</release><versions><version>1.0.0</version><version>2.4.1</version><version>3.0.0-RC1</version></versions></versioning></metadata>');`;
  const saved = async () => JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies;

  const existingOutput = path.join(cwd, 'target', 'jpm-effective-pom.xml');
  await mkdir(path.dirname(existingOutput), { recursive: true });
  await writeFile(existingOutput, 'keep this file');
  const pinned = await runWithFetch(['add', 'org.example:library'], metadata);
  assert.match(pinned.stdout, /using its latest release, 2\.4\.1/);
  await runWithFetch(['add', 'org.example:managed'], metadata);
  assert.deepEqual(await saved(), { 'org.example:library': '2.4.1', 'org.example:managed': {} });
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pomFor(await saved()));

  await assert.rejects(runWithFetch(['add', 'org.example:missing'], metadata), error => error.code === 1 && /was not found/.test(error.stderr));
  assert.equal(await readFile(existingOutput, 'utf8'), 'keep this file');
  assert.equal(Object.hasOwn(await saved(), 'org.example:missing'), false);
  assert.doesNotMatch(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), /<artifactId>missing<\/artifactId>/);
});

test('outdated lists versions in pom.xml behind their latest release, and update moves them within or across major versions', async t => {
  const { cwd, manifest, runWithFetch } = await switchingFixture(t);
  manifest.java.dependencies = {
    'org.example:library': { version: '1.2.0', scope: 'test' },
    'com.google.guava:guava': '32.0.0-jre',
    'org.example:current': '2.0.0',
    'org.example:private': '1.0.0',
    'org.springframework.boot:spring-boot-starter-webmvc': {},
  };
  await writeProject(cwd, manifest);
  const metadata = `const releases = {
    'org/example/library': ['2.0.0', ['1.2.0', '1.3.1', '2.0.0', '2.1.0-RC1']],
    'com/google/guava/guava': ['33.0.0-android', ['32.0.0-jre', '32.1.3-android', '32.1.3-jre', '33.0.0-android', '33.0.0-jre']],
    'org/example/current': ['2.0.0', ['2.0.0']],
    'org/springframework/boot/spring-boot-starter-parent': ['5.0.0', ['4.1.2', '4.1.5', '4.2.0', '5.0.0']],
  };
  globalThis.fetch = async url => {
    const entry = Object.entries(releases).find(([key]) => String(url).includes('/' + key + '/maven-metadata.xml'));
    if (!entry) return new Response('Not found', { status: 404 });
    const [release, versions] = entry[1];
    return new Response('<metadata><versioning><release>' + release + '</release><versions>' + versions.map(version => '<version>' + version + '</version>').join('') + '</versions></versioning></metadata>');
  };`;
  const result = (args, location = cwd) => runWithFetch(args, metadata, location).then(output => ({ code: 0, ...output }), error => error);
  const saved = async () => JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java;

  // Like npm outdated: wanted stays in the major version, latest does not, and something behind exits with 1.
  const outdated = await result(['outdated', '--json']);
  assert.equal(outdated.code, 1);
  assert.deepEqual(JSON.parse(outdated.stdout).dependencies, [
    { coordinate: 'org.springframework.boot:spring-boot-starter-parent', current: '4.1.2', wanted: '4.2.0', latest: '5.0.0', location: 'pom.xml parent' },
    { coordinate: 'org.example:library', current: '1.2.0', wanted: '1.3.1', latest: '2.0.0', location: 'pom.xml' },
    { coordinate: 'com.google.guava:guava', current: '32.0.0-jre', wanted: '32.1.3-jre', latest: '33.0.0-jre', location: 'pom.xml' },
  ]);
  assert.match(outdated.stderr, /could not check org\.example:private: .*was not found/);

  const updated = await result(['update']);
  assert.equal(updated.code, 1, updated.stderr);
  assert.match(JSON.parse(outdated.stdout).errors['org.example:private'], /not found/);
  assert.match(updated.stdout, /org\.example:library 1\.2\.0 → 1\.3\.1 \(pom\.xml\)/);
  assert.match(updated.stdout, /3 versions have a newer major release; jpm update --latest moves to it\./);
  const expected = {
    'org.example:library': { version: '1.3.1', scope: 'test' },
    'com.google.guava:guava': '32.1.3-jre',
    'org.example:current': '2.0.0',
    'org.example:private': '1.0.0',
    'org.springframework.boot:spring-boot-starter-webmvc': {},
  };
  assert.deepEqual((await saved()).dependencies, expected);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pomFor(expected, { boot: '4.2.0' }));

  assert.equal((await result(['update', 'org.example:library', '--latest'])).code, 0);
  assert.deepEqual((await saved()).dependencies['org.example:library'], { version: '2.0.0', scope: 'test' });
  assert.match(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), /<version>4\.2\.0<\/version>/);
  for (const [args, pattern] of [
    [['update', 'org.springframework.boot:spring-boot-starter-webmvc'], /Spring Boot manages the version.*jpm update org\.springframework\.boot:spring-boot-starter-parent/],
    [['update', 'org.example:absent'], /org\.example:absent is not a direct Java dependency/],
    [['update', 'org.example:library@3.0.0'], /run jpm add org\.example:library@3\.0\.0/],
    [['update', 'org.example:private'], /was not found/],
  ]) {
    const failed = await result(args);
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, pattern);
  }

  // In a multi-module build, versions are checked where they are set: here a root property and a module dependency.
  const managed = '\n  <dependencyManagement>\n    <dependencies>\n      <dependency>\n        <groupId>org.example</groupId>\n        <artifactId>library</artifactId>\n        <version>${library.version}</version>\n      </dependency>\n    </dependencies>\n  </dependencyManagement>';
  const root = pomFor({}, { boot: '5.0.0', extra: `\n  <packaging>pom</packaging>\n  <modules>\n    <module>app</module>\n  </modules>${managed}` }).replace('</java.version>', '</java.version>\n    <library.version>1.2.0</library.version>');
  const module = current => `<project>\n  <parent>\n    <groupId>com.example</groupId>\n    <artifactId>demo</artifactId>\n    <version>0.0.1-SNAPSHOT</version>\n  </parent>\n  <artifactId>app</artifactId>\n  <dependencies>\n    <dependency>\n      <groupId>org.example</groupId>\n      <artifactId>library</artifactId>\n    </dependency>\n    <dependency>\n      <groupId>org.example</groupId>\n      <artifactId>current</artifactId>\n      <version>${current}</version>\n    </dependency>\n  </dependencies>\n</project>\n`;
  await mkdir(path.join(cwd, 'app'), { recursive: true });
  await writeFile(path.join(cwd, 'pom.xml'), root);
  await writeFile(path.join(cwd, 'app', 'pom.xml'), module('1.0.0'));
  assert.deepEqual(JSON.parse((await result(['outdated', '--json'])).stdout).dependencies.map(row => [row.coordinate, row.location]), [
    ['org.example:library', 'pom.xml property library.version'],
    ['org.example:current', 'app/pom.xml'],
  ]);

  await writeFile(path.join(cwd, 'mvnw'), '#!/bin/sh\nprintf "%s\\n" "$@" > args.txt\n', { mode: 0o755 });
  const scoped = await result(['up', '-w', 'app', '--latest']);
  assert.equal(scoped.code, 0, scoped.stderr);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), root);
  assert.equal(await readFile(path.join(cwd, 'app', 'pom.xml'), 'utf8'), module('2.0.0'));
  assert.deepEqual((await saved()).modules, { app: { dependencies: { 'org.example:library': {}, 'org.example:current': '2.0.0' } } });
  assert.deepEqual((await readFile(path.join(cwd, 'args.txt'), 'utf8')).trim().split('\n').slice(0, 3), ['-pl', 'app', '-am']);
  for (const current of ['2.0.0-RC1', '1.0.0.RELEASE']) {
    await writeFile(path.join(cwd, 'app', 'pom.xml'), module(current));
    const report = await result(['outdated', '--json'], path.join(cwd, 'app'));
    assert.deepEqual(JSON.parse(report.stdout).dependencies.map(row => row.latest), ['2.0.0']);
  }
  // Updating from the root sets the shared property once.
  assert.equal((await result(['update', 'org.example:library'])).code, 0);
  assert.match(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), /<library\.version>1\.3\.1<\/library\.version>/);
});

test('npm habits map to jpm: i installs, install <coordinate> adds, and near misses get a suggestion', async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-cli-habits-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const run = args => execute(process.execPath, [binary, ...args], { cwd });
  const fails = (args, pattern) => assert.rejects(run(args), error => error.code === 1 && pattern.test(error.stderr));
  await fails(['i'], /No package.json here/);
  await writeProject(cwd, { name: 'demo', java: { version: '21', dependencies: {} } });
  await fails(['i', 'lodash'], /Use Maven coordinates/);
  await fails(['start'], /Did you mean jpm dev\?/);
  await fails(['instal'], /Did you mean jpm install\?/);
  await fails(['run', 'start'], /Usage: jpm run.*Did you mean jpm dev\?/);
  await fails(['frobnicate'], /Unknown command: frobnicate\. Run jpm --help/);
});

test('JDK use explains a version Adoptium does not publish instead of reporting a network failure', async t => {
  const { runWithFetch } = await switchingFixture(t);
  const missing = 'globalThis.fetch = async () => new Response("Not found", { status: 404 });';
  await assert.rejects(runWithFetch(['jdk', 'use', '99', '--global'], missing), error => {
    assert.match(error.stderr, /Temurin JDK 99 is not available.*jpm jdk list --remote/);
    assert.doesNotMatch(error.stderr, /network/i);
    return error.code === 1;
  });
});

const initializrPom = (extra = '') => `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
\t<modelVersion>4.0.0</modelVersion>
\t<parent>
\t\t<groupId>org.springframework.boot</groupId>
\t\t<artifactId>spring-boot-starter-parent</artifactId>
\t\t<version>4.1.2</version>
\t\t<relativePath/> <!-- lookup parent from repository -->
\t</parent>
\t<groupId>com.example</groupId>
\t<artifactId>demo</artifactId>
\t<version>0.0.1-SNAPSHOT</version>
\t<name>demo</name>
\t<description>Demo project for Spring Boot</description>
\t<url/>
\t<scm><connection/><tag/></scm>
\t<properties>
\t\t<java.version>21</java.version>${extra}
\t</properties>
\t<dependencies>
\t\t<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency>
\t\t<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-devtools</artifactId><scope>runtime</scope><optional>true</optional></dependency>
\t\t<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc-test</artifactId><scope>test</scope></dependency>
\t</dependencies>
\t<build><plugins><plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>
</project>
`;

test('init preserves an Initializr POM, including empty resource-filtering properties', async t => {
  const { cwd, run } = await switchingFixture(t);
  await rm(path.join(cwd, 'package.json'));
  const pom = initializrPom('<banner.suffix/>');
  await writeFile(path.join(cwd, 'pom.xml'), pom);
  await run(['init']);
  const saved = JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8'));
  assert.deepEqual(saved.java, { version: '21', dependencies: {
    'org.springframework.boot:spring-boot-starter-webmvc': {},
    'org.springframework.boot:spring-boot-devtools': { scope: 'runtime', optional: true },
    'org.springframework.boot:spring-boot-starter-webmvc-test': { scope: 'test' },
  } });
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  await assert.rejects(readFile(path.join(cwd, 'pom.xml.bak')), { code: 'ENOENT' });
  await assert.rejects(run(['init']), error => error.code === 1 && /already a jpm project/.test(error.stderr));
});

test('init keeps the POM as it is, and dependency commands edit it in its own style', async t => {
  const { cwd, run } = await switchingFixture(t);
  const pom = initializrPom('\n\t\t<mapstruct.version>1.6.3</mapstruct.version>');
  await writeFile(path.join(cwd, 'pom.xml'), pom);
  await writeFile(path.join(cwd, 'package.json'), '{\n    "name": "web-ui",\n    "version": "1.4.0"\n}\n');
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\nrequire('node:fs').writeFileSync('maven-args.json', JSON.stringify(process.argv.slice(2)));\n`, { mode: 0o755 });
  assert.match((await run(['init'])).stdout, /pom\.xml stays the source of truth/);
  const dependencies = {
    'org.springframework.boot:spring-boot-starter-webmvc': {},
    'org.springframework.boot:spring-boot-devtools': { scope: 'runtime', optional: true },
    'org.springframework.boot:spring-boot-starter-webmvc-test': { scope: 'test' },
  };
  assert.equal(await readFile(path.join(cwd, 'package.json'), 'utf8'), `${JSON.stringify({ name: 'web-ui', version: '1.4.0', java: { version: '21', dependencies } }, null, 4)}\n`);
  await run(['test', '--', '-Dtest=DemoTests']);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'maven-args.json'), 'utf8')), ['test', '-Dtest=DemoTests']);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);

  // jpm's own edits are not a mismatch to warn about.
  assert.doesNotMatch((await run(['add', 'org.mapstruct:mapstruct@1.6.3'])).stderr, /does not match/);
  // The POM writes one dependency per line, and so does jpm.
  const added = pom.replace('<scope>test</scope></dependency>\n', '<scope>test</scope></dependency>\n\t\t<dependency><groupId>org.mapstruct</groupId><artifactId>mapstruct</artifactId><version>1.6.3</version></dependency>\n');
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), added);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'maven-args.json'), 'utf8')), ['dependency:go-offline']);
  assert.equal(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies['org.mapstruct:mapstruct'], '1.6.3');
  assert.match((await run(['list'])).stdout, /org\.mapstruct:mapstruct\t1\.6\.3\tcompile/);
  assert.doesNotMatch((await run(['add', 'org.mapstruct:mapstruct', '--scope', 'provided'])).stderr, /does not match/);
  assert.equal(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies['org.mapstruct:mapstruct'].scope, 'provided');
  assert.equal((await run(['remove', 'org.mapstruct:mapstruct'])).stderr, '');
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies, dependencies);
  // The fixture has no maven-wrapper.properties, so doctor may fail for that alone.
  const doctor = JSON.parse(await run(['doctor', '--json']).then(result => result.stdout, error => error.stdout));
  assert.equal(doctor.checks.find(check => check.name === 'POM').status, 'ok');
});

test('add with a version changes the declaration it names, not a classified variant or an imported BOM', async t => {
  const { cwd, run, manifest } = await switchingFixture(t);
  const bom = '\n  <dependencyManagement>\n    <dependencies>\n      <dependency>\n        <groupId>org.example</groupId>\n        <artifactId>platform</artifactId>\n        <version>1.0.0</version>\n        <type>pom</type>\n        <scope>import</scope>\n      </dependency>\n    </dependencies>\n  </dependencyManagement>';
  await writeProject(cwd, { ...manifest, java: { ...manifest.java, dependencies: { 'org.example:lib': { version: '1.0.0', classifier: 'tests', scope: 'test' } } } }, { extra: bom });
  const pom = (await readFile(path.join(cwd, 'pom.xml'), 'utf8')).replace('  </dependencies>\n</project>', '    <dependency>\n      <groupId>org.example</groupId>\n      <artifactId>lib</artifactId>\n      <version>1.0.0</version>\n    </dependency>\n  </dependencies>\n</project>');
  await writeFile(path.join(cwd, 'pom.xml'), pom);
  await run(['sync']);
  await run(['add', 'org.example:lib@2.0.0']);
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom.replace('<artifactId>lib</artifactId>\n      <version>1.0.0</version>\n    </dependency>\n  </dependencies>', '<artifactId>lib</artifactId>\n      <version>2.0.0</version>\n    </dependency>\n  </dependencies>'));
  // A BOM import manages other libraries; adding the BOM's coordinate declares a dependency of its own.
  await run(['add', 'org.example:platform@2.0.0']);
  const saved = await readFile(path.join(cwd, 'pom.xml'), 'utf8');
  assert.match(saved, /<artifactId>platform<\/artifactId>\n\s+<version>1\.0\.0<\/version>\n\s+<type>pom<\/type>/);
  assert.match(saved, /<artifactId>platform<\/artifactId>\n\s+<version>2\.0\.0<\/version>\n\s+<\/dependency>\n\s+<\/dependencies>\n<\/project>/);
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.dependencies, {
    'org.example:lib:jar:tests': { version: '1.0.0', scope: 'test' }, 'org.example:lib': '2.0.0', 'org.example:platform': '2.0.0',
  });
});

test('init refuses projects it cannot run before writing anything', async t => {
  const { cwd, run } = await switchingFixture(t);
  await rm(path.join(cwd, 'package.json'));
  await rm(path.join(cwd, 'pom.xml'));
  const fails = async (pattern) => {
    await assert.rejects(run(['init']), error => error.code === 1 && pattern.test(error.stderr));
    await assert.rejects(readFile(path.join(cwd, 'package.json')), error => error.code === 'ENOENT');
  };
  await fails(/No pom\.xml here/);
  await writeFile(path.join(cwd, 'pom.xml'), initializrPom().replace('<java.version>21</java.version>', '<java.version>11</java.version>'));
  await fails(/targets Java 11; jpm supports Java 17 or newer/);
  await writeFile(path.join(cwd, 'pom.xml'), initializrPom().replace('<properties>', '<modules><module>api</module></modules>\n\t<properties>'));
  await fails(/Module api has no pom\.xml/);
  await writeFile(path.join(cwd, 'pom.xml'), initializrPom());
  await rm(path.join(cwd, 'mvnw'));
  await fails(/Maven Wrapper.*mvn wrapper:wrapper/);
});

test('init selects a build JDK for execution-specific targets and preserves compiler settings', async t => {
  const { cwd, run } = await switchingFixture(t);
  if (process.platform === 'win32') await writeFile(path.join(cwd, 'mvnw.cmd'), '', { mode: 0o755 });
  const manifest = path.join(cwd, 'package.json');
  const file = path.join(cwd, 'pom.xml');
  await rm(manifest);
  const plugin = '<plugin><artifactId>maven-compiler-plugin</artifactId><executions><execution><id>default-compile</id><configuration><release>${compiler.level}</release></configuration></execution></executions></plugin>';
  const pom = initializrPom('<compiler.level>25</compiler.level>').replace('<build><plugins>', '<build><plugins>' + plugin);
  await writeFile(file, pom);
  await assert.rejects(run(['init', '--java', '21']), /too old/);
  await assert.rejects(readFile(manifest), { code: 'ENOENT' });
  assert.match((await run(['init'])).stdout, /jpm jdk use 25/);
  assert.equal(await readFile(file, 'utf8'), pom);
  await rm(manifest);
  await writeFile(file, pom.replace('<compiler.level>25</compiler.level>', ''));
  await assert.rejects(run(['init']), /Cannot resolve.*compiler.level/);
  await assert.rejects(readFile(manifest), { code: 'ENOENT' });
  await run(['init', '--java', '25']);
  assert.equal(JSON.parse(await readFile(manifest, 'utf8')).java.version, '25');

  // A newer test target selects the JDK, but the main target must still be supported.
  const targets = main => initializrPom().replace('<java.version>21</java.version>', `<maven.compiler.release>${main}</maven.compiler.release><maven.compiler.testRelease>21</maven.compiler.testRelease>`);
  await rm(manifest);
  await writeFile(file, targets(11));
  await assert.rejects(run(['init']), /targets Java 11; jpm supports Java 17 or newer/);
  await assert.rejects(readFile(manifest), { code: 'ENOENT' });
  await writeFile(file, targets(17));
  await run(['init']);
  assert.equal(JSON.parse(await readFile(manifest, 'utf8')).java.version, '21');
});

test('init refuses profile-defined modules before writing files', async t => {
  const { cwd, run } = await switchingFixture(t);
  await rm(path.join(cwd, 'package.json'));
  await writeFile(path.join(cwd, 'pom.xml'), initializrPom().replace('<properties>', '<profiles><profile><id>all</id><modules><module>api</module></modules></profile></profiles><properties>'));
  await assert.rejects(run(['init']), /[Mm]ulti-module|modules in a profile/);
  await assert.rejects(readFile(path.join(cwd, 'package.json')), { code: 'ENOENT' });
});

test('manual dev warns unless the POM itself declares devtools', async t => {
  const { cwd, run } = await switchingFixture(t);
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify({ java: { version: '21', pom: 'manual' } }));
  await mkdir(path.join(cwd, 'src', 'main'), { recursive: true });
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\n`, { mode: 0o755 });
  if (process.platform === 'win32') await writeFile(path.join(cwd, 'mvnw.cmd'), '@echo off\r\nexit /b 0\r\n');
  const warning = /does not declare spring-boot-devtools/;
  const devtools = '<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-devtools</artifactId></dependency>';
  const managedOnly = initializrPom().replace(`\t\t${devtools.replace('</artifactId>', '</artifactId><scope>runtime</scope><optional>true</optional>')}\n`, '')
    .replace('<dependencies>', `<dependencyManagement><dependencies>${devtools}</dependencies></dependencyManagement>\n\t<dependencies>`);
  // spring-boot:run does not put test-scoped devtools on the classpath.
  const testScoped = initializrPom().replace('<scope>runtime</scope><optional>true</optional>', '<scope>test</scope>');
  for (const [pom, warns] of [[initializrPom(), false], [managedOnly, true], [testScoped, true], [initializrPom().replace('<dependencies>', '<!-- ' + devtools + ' -->\n\t<dependencies>').replace(/\t\t<dependency><groupId>org\.springframework\.boot<\/groupId><artifactId>spring-boot-devtools<\/artifactId>.*\n/, ''), true]]) {
    await writeFile(path.join(cwd, 'pom.xml'), pom);
    // The stand-in Maven exits at once, which dev reports as the app stopping.
    const stderr = await run(['dev']).then(result => result.stderr, error => error.stderr);
    // Maven ran, so the failure is the app stopping, not a missing wrapper.
    assert.match(stderr, /stopped on its own/);
    assert.equal(warning.test(stderr), warns);
  }
});

// A Spring Boot build with a library module (common) and an application module (app).
async function multiModuleFixture(t) {
  const fixture = await switchingFixture(t);
  const { cwd } = fixture;
  await rm(path.join(cwd, 'package.json'));
  const child = (artifactId, extra) => `<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">\n\t<modelVersion>4.0.0</modelVersion>\n\t<parent><groupId>com.example</groupId><artifactId>demo</artifactId><version>0.0.1-SNAPSHOT</version></parent>\n\t<artifactId>${artifactId}</artifactId>${extra}\n</project>\n`;
  const poms = {
    'pom.xml': initializrPom().replace('<properties>', '<packaging>pom</packaging>\n\t<modules><module>common</module><module>app</module></modules>\n\t<properties>')
      .replace(/\t<dependencies>[\s\S]*<\/build>\n/, ''),
    'common/pom.xml': child('common', '\n\t<properties><java.version>17</java.version></properties>'),
    'app/pom.xml': child('app', '\n\t<dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-devtools</artifactId></dependency></dependencies>\n\t<build><plugins><plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>'),
  };
  for (const [file, contents] of Object.entries(poms)) {
    await mkdir(path.join(cwd, path.dirname(file), 'src', 'main', 'java'), { recursive: true });
    await writeFile(path.join(cwd, file), contents);
  }
  // The stand-in Maven records where it runs and with which arguments, then exits.
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(require('node:path').join(__dirname, 'maven.log'), JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }) + '\\n');\n`, { mode: 0o755 });
  const maven = async () => {
    const log = await readFile(path.join(cwd, 'maven.log'), 'utf8').catch(() => '');
    await rm(path.join(cwd, 'maven.log'), { force: true });
    return log.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  };
  return { ...fixture, poms, maven };
}

test('init adopts a multi-module build, and commands run for the module they start in', async t => {
  const { cwd, run, poms, maven } = await multiModuleFixture(t);
  const stdout = (await run(['init'])).stdout;
  assert.match(stdout, /pom\.xml stays the source of truth/);
  assert.match(stdout, /inside a module for that module/);
  // The build needs a JDK for its highest target; each module's dependencies are mirrored under its directory.
  assert.deepEqual(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java, { version: '21', dependencies: {}, modules: {
    common: { dependencies: {} }, app: { dependencies: { 'org.springframework.boot:spring-boot-devtools': {} } },
  } });
  for (const [file, contents] of Object.entries(poms)) assert.equal(await readFile(path.join(cwd, file), 'utf8'), contents);

  const root = await realpath(cwd);
  await run(['test']);
  await run(['test', '--', '-Dtest=GreetingTests'], path.join(cwd, 'common'));
  await run(['build'], path.join(cwd, 'app', 'src', 'main', 'java'));
  assert.deepEqual(await maven(), [
    { cwd: root, args: ['test'] },
    { cwd: root, args: ['-pl', 'common', '-am', 'test', '-Dtest=GreetingTests'] },
    { cwd: root, args: ['-pl', 'app', '-am', 'package'] },
  ]);
  await assert.rejects(run(['init'], path.join(cwd, 'app')), error => error.code === 1 && /inside the jpm project at/.test(error.stderr));
  const doctor = JSON.parse(await run(['doctor', '--json'], path.join(cwd, 'app')).then(result => result.stdout, error => error.stdout));
  assert.match(doctor.checks.find(check => check.name === 'POM').detail, /pom\.xml and 2 module POMs declare the dependencies; package\.json mirrors them/);
  // At the root, Maven reads the modules itself, so -N works without them.
  await rm(path.join(cwd, 'app/pom.xml'));
  await run(['build', '--', '-N']);
  assert.deepEqual(await maven(), [{ cwd: root, args: ['package', '-N'] }]);
});

test('init checks the Java targets of every module', async t => {
  const { cwd, run, poms } = await multiModuleFixture(t);
  await writeFile(path.join(cwd, 'common/pom.xml'), poms['common/pom.xml'].replace('<java.version>17', '<java.version>25'));
  await assert.rejects(run(['init', '--java', '21']), /build declares Java 25/);
  await assert.rejects(readFile(path.join(cwd, 'package.json')), { code: 'ENOENT' });

  // A module whose parent is another release of the root POM does not inherit the properties of the POM that lists it.
  await writeFile(path.join(cwd, 'common/pom.xml'), poms['common/pom.xml']
    .replace(/<parent>.*<\/parent>/, '<parent><groupId>com.example</groupId><artifactId>demo</artifactId><version>0.0.0</version><relativePath/></parent>')
    .replace(/<properties>.*<\/properties>/, '<properties><maven.compiler.release>17</maven.compiler.release></properties>'));
  await run(['init']);
  assert.equal(JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')).java.version, '21');
});

test('init refuses a module directory that links outside the project', async t => {
  const { cwd, run, poms } = await multiModuleFixture(t);
  const outside = await mkdtemp(path.join(os.tmpdir(), 'jpm-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await rm(path.join(cwd, 'app'), { recursive: true });
  await writeFile(path.join(outside, 'pom.xml'), poms['app/pom.xml']);
  await symlink(outside, path.join(cwd, 'app'));
  await assert.rejects(run(['init']), error => error.code === 1 && /Module app is outside the project directory/.test(error.stderr));
  assert.equal(await readFile(path.join(outside, 'pom.xml'), 'utf8'), poms['app/pom.xml']);
  await assert.rejects(readFile(path.join(cwd, 'package.json')), error => error.code === 'ENOENT');
});

test('dev in a multi-module build installs the modules the app needs, then runs the app module', async t => {
  const { cwd, run, poms, maven } = await multiModuleFixture(t);
  const plugin = '<plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin>';
  await writeFile(path.join(cwd, 'pom.xml'), poms['pom.xml'].replace('</project>', `<build><plugins>${plugin}</plugins></build></project>`));
  await writeFile(path.join(cwd, 'app/pom.xml'), poms['app/pom.xml'].replace(plugin, ''));
  await run(['init']);
  // The stand-in Maven exits at once, which dev reports as the app stopping.
  const dev = location => run(['dev'], location).then(result => result, error => error);
  // Supply the same effective plugin entries whether declared locally or inherited.
  const effective = async (apps, withDevtools = true) => {
    const dependency = '<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-devtools</artifactId></dependency>';
    const models = ['common', 'app'].map(name => `<project><groupId>com.example</groupId><artifactId>${name}</artifactId>
      <dependencies>${withDevtools && name === 'app' ? dependency : ''}</dependencies>
      <build><plugins>${apps.includes(name) ? plugin : ''}</plugins></build></project>`);
    await writeFile(path.join(cwd, 'effective-fixture.xml'), `<projects>${models.join('')}</projects>`);
  };
  const wrapper = path.join(cwd, 'mvnw');
  const original = await readFile(wrapper, 'utf8');
  const help = `if (process.argv.includes('help:effective-pom')) {
    const output = process.argv.find(arg => arg.startsWith('-Doutput=')).slice('-Doutput='.length);
    require('node:fs').copyFileSync('effective-fixture.xml', output);
    process.exit(0);
  }`;
  await writeFile(wrapper, original.replace('\n', `\n${help}\n`));
  await effective(['app']);
  const fromRoot = await dev(cwd);
  assert.doesNotMatch(fromRoot.stderr, /devtools/);
  const fromApp = await dev(path.join(cwd, 'app', 'src'));
  assert.match(fromApp.stderr, /stopped on its own/);
  const install = ['-pl', 'app', '-am', 'install', '-DskipTests'];
  assert.deepEqual((await maven()).map(call => call.args), [install, ['-pl', 'app', 'spring-boot:run'], install, ['-pl', 'app', 'spring-boot:run']]);

  const fromLibrary = await dev(path.join(cwd, 'common'));
  assert.match(fromLibrary.stderr, /common does not use spring-boot-maven-plugin.*Run jpm dev in app\./);
  await writeFile(path.join(cwd, 'app/pom.xml'), poms['app/pom.xml'].replace(/<dependencies>.*<\/dependencies>/, ''));
  await effective(['app'], false);
  assert.match((await dev(cwd)).stderr, /app\/pom\.xml does not declare spring-boot-devtools/);
  await writeFile(path.join(cwd, 'common/pom.xml'), poms['app/pom.xml'].replace('<artifactId>app</artifactId>', '<artifactId>common</artifactId>'));
  await effective(['app', 'common']);
  assert.match((await dev(cwd)).stderr, /Several modules are Spring Boot applications \(common, app\)/);
});

test('dependency commands edit the POM of the module they run in, or the one named with -w', async t => {
  const { cwd, run, poms, maven } = await multiModuleFixture(t);
  // The root manages AssertJ's version for every module through a property.
  const rootPom = poms['pom.xml'].replace('<java.version>21</java.version>', '<java.version>21</java.version>\n\t\t<assertj.version>3.26.0</assertj.version>')
    .replace('</project>', '\t<dependencyManagement>\n\t\t<dependencies>\n\t\t\t<dependency>\n\t\t\t\t<groupId>org.assertj</groupId>\n\t\t\t\t<artifactId>assertj-core</artifactId>\n\t\t\t\t<version>${assertj.version}</version>\n\t\t\t</dependency>\n\t\t</dependencies>\n\t</dependencyManagement>\n</project>');
  await writeFile(path.join(cwd, 'pom.xml'), rootPom);
  await run(['init']);
  const read = file => readFile(path.join(cwd, file), 'utf8');
  const manifest = async () => JSON.parse(await read('package.json'));

  // Like npm workspaces: the module you are in, or -w, gets the dependency.
  await run(['add', 'com.google.guava:guava@33.0.0-jre'], path.join(cwd, 'app'));
  assert.match(await read('app/pom.xml'), /<artifactId>spring-boot-devtools<\/artifactId><\/dependency><dependency><groupId>com\.google\.guava<\/groupId><artifactId>guava<\/artifactId><version>33\.0\.0-jre<\/version><\/dependency><\/dependencies>/);
  // A version the root manages stays there: the property changes, and the module declares the dependency without one.
  await run(['add', 'org.assertj:assertj-core@3.27.0', '--scope', 'test', '-w', 'common']);
  assert.equal(await read('pom.xml'), rootPom.replace('3.26.0', '3.27.0'));
  assert.match(await read('common/pom.xml'), /\t<dependencies>\n\t\t<dependency>\n\t\t\t<groupId>org\.assertj<\/groupId>\n\t\t\t<artifactId>assertj-core<\/artifactId>\n\t\t\t<scope>test<\/scope>\n\t\t<\/dependency>\n\t<\/dependencies>\n<\/project>/);
  // A module of the build is added at the project version.
  await run(['add', 'com.example:common', '-w', 'app']);
  assert.match(await read('app/pom.xml'), /<artifactId>common<\/artifactId><version>\$\{project\.version\}<\/version><\/dependency><\/dependencies>/);
  assert.deepEqual((await manifest()).java.modules, {
    common: { dependencies: { 'org.assertj:assertj-core': { scope: 'test' } } },
    app: { dependencies: { 'org.springframework.boot:spring-boot-devtools': {}, 'com.google.guava:guava': '33.0.0-jre', 'com.example:common': '0.0.1-SNAPSHOT' } },
  });
  const realRoot = await realpath(cwd);
  assert.deepEqual((await maven()).map(call => [call.cwd, call.args]), [
    [realRoot, ['-pl', 'app', '-am', 'dependency:go-offline']],
    [realRoot, ['-pl', 'common', '-am', 'dependency:go-offline']],
    [realRoot, ['-pl', 'app', '-am', 'dependency:go-offline']],
  ]);
  await assert.rejects(run(['add', 'com.example:common'], path.join(cwd, 'common')), error => error.code === 1 && /common cannot depend on itself/.test(error.stderr));
  await assert.rejects(run(['add', 'x:y@1', '-w', 'web']), error => error.code === 1 && /web is not a module of this project\. Modules: common, app\./.test(error.stderr));
  await assert.rejects(run(['add', 'com.example:common@1.0.0', '-w', 'app']), error => error.code === 1 && /share its version/.test(error.stderr));

  const list = JSON.parse((await run(['list', '--json'])).stdout).dependencies;
  assert.deepEqual(list.map(entry => [entry.module, entry.coordinate, entry.version]), [
    ['common', 'org.assertj:assertj-core', null],
    ['app', 'org.springframework.boot:spring-boot-devtools', null],
    ['app', 'com.google.guava:guava', '33.0.0-jre'],
    ['app', 'com.example:common', '0.0.1-SNAPSHOT'],
  ]);
  assert.equal(JSON.parse((await run(['list', '--json'], path.join(cwd, 'common'))).stdout).dependencies.length, 1);

  // Re-adding keeps the version and adds what is new.
  await run(['add', 'com.google.guava:guava', '--scope', 'test', '-w', 'app']);
  assert.deepEqual((await manifest()).java.modules.app.dependencies['com.google.guava:guava'], { version: '33.0.0-jre', scope: 'test' });
  await run(['remove', 'org.assertj:assertj-core'], path.join(cwd, 'common'));
  assert.equal(await read('common/pom.xml'), poms['common/pom.xml']);
  assert.deepEqual((await manifest()).java.modules.common.dependencies, {});

  // A module written into package.json by hand is not a module; the warning names it, and sync removes it.
  const edited = await manifest();
  edited.java.modules.worker = { dependencies: { 'com.example:common': {} } };
  edited.java.modules.app.dependencies['org.projectlombok:lombok'] = { version: '1.18.36', scope: 'provided' };
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(edited));
  const check = await run(['sync', '--check']).then(() => assert.fail('sync --check passed'), error => error);
  assert.equal(check.code, 1);
  assert.match(check.stderr, /app\/pom\.xml\n\s+\+ org\.projectlombok:lombok\s+1\.18\.36 provided\s+only in package\.json/);
  assert.match(check.stderr, /worker\/pom\.xml \(not a module of this build\)/);
  assert.match(check.stderr, /jpm add org\.projectlombok:lombok@1\.18\.36 --scope provided -w app/);
  await run(['sync']);
  assert.equal((await manifest()).java.modules.worker, undefined);
  assert.match((await run(['sync', '--check'])).stdout, /matches/);
  const doctor = JSON.parse(await run(['doctor', '--json'], path.join(cwd, 'app')).then(result => result.stdout, error => error.stdout));
  assert.equal(doctor.checks.find(check => check.name === 'POM').status, 'ok');
});


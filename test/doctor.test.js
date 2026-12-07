import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inspectDoctor } from '../dist/doctor.js';

async function fixture(t) {
  const directory = await realpath(await mkdtemp(path.join(tmpdir(), 'jpm-doctor-test-')));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const cwd = path.join(directory, 'project');
  const homeDir = path.join(directory, 'user');
  const jdk = path.join(homeDir, 'jdk');
  await mkdir(path.join(cwd, '.mvn', 'wrapper'), { recursive: true });
  await mkdir(path.join(jdk, 'bin'), { recursive: true });
  await writeFile(path.join(jdk, 'bin', 'java'), `#!${process.execPath}\nconsole.error('java.specification.version = 21');\nconsole.error('java.home = ' + require('node:path').resolve(__dirname, '..'));\n`, { mode: 0o755 });
  await writeFile(path.join(jdk, 'bin', 'javac'), `#!${process.execPath}\nconsole.log('javac 21.0.1');\n`, { mode: 0o755 });
  const manifest = { name: 'demo', java: { version: '17', dependencies: { 'org.example:utility': '1.0.0' } } };
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  await writeFile(path.join(cwd, '.jpmrc'), 'java=21\n');
  await writeFile(path.join(cwd, 'pom.xml'), '<project><groupId>com.example</groupId><artifactId>demo</artifactId><version>1</version><dependencies><dependency><groupId>org.example</groupId><artifactId>utility</artifactId><version>1.0.0</version></dependency></dependencies></project>');
  // If doctor ever runs Maven, this fixture creates an observable file.
  await writeFile(path.join(cwd, 'mvnw'), `#!${process.execPath}\nrequire('node:fs').writeFileSync('maven-was-run', 'unexpected');\n`, { mode: 0o755 });
  await writeFile(path.join(cwd, '.mvn', 'wrapper', 'maven-wrapper.properties'), 'distributionUrl=https://example.invalid/maven.zip\n');
  return { cwd, manifest, options: { homeDir, platform: 'linux', nodeVersion: '26.13.0', env: { JAVA_HOME: jdk, PATH: path.join(jdk, 'bin'), SDKMAN_CANDIDATES_DIR: path.join(homeDir, '.sdkman', 'candidates') } } };
}

async function snapshot(directory) {
  const files = await readdir(directory, { recursive: true, withFileTypes: true });
  return Object.fromEntries(await Promise.all(files.filter(file => file.isFile()).map(async file => {
    const absolute = path.join(file.parentPath, file.name);
    return [path.relative(directory, absolute), { content: await readFile(absolute, 'utf8'), mode: (await stat(absolute)).mode }];
  })));
}

const named = (result, name) => result.checks.find(check => check.name === name);

test('healthy doctor reports configuration and JDK without writing files or running Maven', async t => {
  const { cwd, options } = await fixture(t);
  const before = await snapshot(cwd);
  const result = await inspectDoctor(cwd, options);
  assert.equal(result.ok, true);
  assert.ok(result.checks.every(check => check.status === 'ok'));
  assert.match(named(result, 'Java configuration').detail, /selected by .*\.jpmrc/);
  assert.match(named(result, 'Build JDK').detail, /JDK 17 or newer, JDK 21 selected/);
  assert.match(named(result, 'POM').detail, /pom\.xml declares the dependencies; package\.json mirrors them/);
  assert.deepEqual(await snapshot(cwd), before);
});

test('doctor aggregates malformed project/config, unsupported Node, and missing Wrapper', async t => {
  const { cwd, options } = await fixture(t);
  await writeFile(path.join(cwd, 'package.json'), '{broken');
  await writeFile(path.join(cwd, '.jpmrc'), 'java=invalid\n');
  await rm(path.join(cwd, 'mvnw'));
  await rm(path.join(cwd, '.mvn', 'wrapper', 'maven-wrapper.properties'));
  const before = await snapshot(cwd);
  const result = await inspectDoctor(cwd, { ...options, nodeVersion: '21.0.0' });
  assert.equal(result.ok, false);
  for (const name of ['Node.js', 'Project', 'Java configuration', 'Maven Wrapper']) assert.equal(named(result, name).status, 'error');
  assert.match(named(result, 'Project').action, /jpm doctor/);
  assert.match(named(result, 'Maven Wrapper').detail, /mvnw.*missing.*properties.*missing/);
  assert.equal(named(result, 'POM').status, 'warn');
  assert.match(named(result, 'POM').action, /jpm doctor/);
  assert.deepEqual(await snapshot(cwd), before);
});

test('doctor reports a package.json that does not match pom.xml and never rewrites either', async t => {
  const { cwd, options, manifest } = await fixture(t);
  manifest.java.dependencies['com.google.guava:guava'] = '33.0.0-jre';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  const before = await snapshot(cwd);
  let result = await inspectDoctor(cwd, options);
  assert.equal(result.ok, true);
  assert.equal(named(result, 'POM').status, 'warn');
  assert.match(named(result, 'POM').detail, /package\.json does not match pom\.xml: 1 only in package\.json/);
  assert.match(named(result, 'POM').action, /jpm sync --check.*jpm add/);
  assert.deepEqual(await snapshot(cwd), before);
  await rm(path.join(cwd, 'pom.xml'));
  result = await inspectDoctor(cwd, options);
  assert.equal(named(result, 'POM').status, 'error');
  assert.match(named(result, 'POM').detail, /No pom\.xml/);
});

test('doctor reports incompatible or missing JDKs and warns when the shell differs', async t => {
  const { cwd, options, manifest } = await fixture(t);
  const mismatchedShell = await inspectDoctor(cwd, { ...options, env: { ...options.env, PATH: '' } });
  assert.equal(mismatchedShell.ok, true);
  assert.equal(named(mismatchedShell, 'Shell environment').status, 'warn');
  assert.equal(named(mismatchedShell, 'Shell environment').action, 'To switch this terminal too, run: eval "$(jpm jdk env)"');
  const loop = path.join(cwd, 'loop');
  await symlink('loop', loop);
  const unreadablePath = await inspectDoctor(cwd, { ...options, env: { ...options.env, PATH: loop } });
  assert.equal(unreadablePath.ok, true);
  assert.equal(unreadablePath.checks.filter(check => check.name === 'JDK').length, 1);
  assert.equal(named(unreadablePath, 'JDK').status, 'ok');
  assert.equal(named(unreadablePath, 'Shell environment').status, 'warn');
  assert.match(named(unreadablePath, 'Shell environment').action, /Review JAVA_HOME and PATH.*jpm doctor/);
  manifest.java.version = '25';
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest));
  let result = await inspectDoctor(cwd, options);
  assert.equal(named(result, 'Build JDK').status, 'error');
  assert.match(named(result, 'Build JDK').action, /jpm jdk use 25/);
  await writeFile(path.join(cwd, '.jpmrc'), 'java=99\n');
  result = await inspectDoctor(cwd, options);
  assert.equal(named(result, 'JDK').status, 'error');
  assert.match(named(result, 'JDK').action, /jpm jdk install 99/);
});

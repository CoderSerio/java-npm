import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const pom = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
\t<modelVersion>4.0.0</modelVersion>
\t<!-- the comment makes init keep pom.xml.bak -->
\t<parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>4.1.2</version><relativePath/></parent>
\t<groupId>com.example</groupId>
\t<artifactId>demo</artifactId>
\t<version>0.0.1-SNAPSHOT</version>
\t<name>demo</name>
\t<description>Demo</description>
\t<properties><java.version>21</java.version></properties>
\t<dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency></dependencies>
\t<build><plugins><plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>
</project>
`;

async function project(t, packageJson) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'jpm-init-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  await fs.writeFile(path.join(cwd, 'pom.xml'), pom);
  await fs.writeFile(path.join(cwd, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw'), '', { mode: 0o755 });
  if (packageJson) await fs.writeFile(path.join(cwd, 'package.json'), packageJson);
  return cwd;
}

// Fail the rename that completes an atomic write of the named files.
function failRename(t, ...names) {
  const rename = fs.rename;
  mock.method(fs, 'rename', async (from, to) => {
    if (names.includes(path.basename(to))) throw Object.assign(new Error(`cannot write ${path.basename(to)}`), { code: 'EIO' });
    return rename(from, to);
  });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
}

const exists = file => fs.access(file).then(() => true, () => false);

test('init removes its backup when package.json cannot be written, so it can be retried', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  failRename(t, 'package.json');
  await assert.rejects(initProject(cwd), /^Error: cannot write package\.json$/);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
  assert.equal(await exists(path.join(cwd, 'package.json')), false);
  assert.equal(await fs.readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  mock.restoreAll();
  syncBuiltinESMExports();
  assert.equal((await initProject(cwd)).mode, 'managed');
});

test('init restores package.json and removes its backup when pom.xml cannot be written', async t => {
  const { initProject } = await import('../dist/init.js');
  const original = '{\n  "name": "demo",\n  "version": "0.0.1-SNAPSHOT",\n  "description": "Demo"\n}\n';
  const cwd = await project(t, original);
  failRename(t, 'pom.xml');
  await assert.rejects(initProject(cwd), /^Error: cannot write pom\.xml$/);
  assert.equal(await fs.readFile(path.join(cwd, 'package.json'), 'utf8'), original);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
});

test('init says what to undo when package.json cannot be restored', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t, '{\n  "name": "demo",\n  "version": "0.0.1-SNAPSHOT",\n  "description": "Demo"\n}\n');
  const rename = fs.rename;
  let packageWrites = 0;
  mock.method(fs, 'rename', async (from, to) => {
    const name = path.basename(to);
    if (name === 'pom.xml' || (name === 'package.json' && ++packageWrites > 1)) throw new Error(`cannot write ${name}`);
    return rename(from, to);
  });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
  await assert.rejects(initProject(cwd), /cannot write pom\.xml Before running jpm init again, remove the java configuration from package\.json\./);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
});

test('init removes a partial backup it created, but never one that already existed', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  const writeFile = fs.writeFile;
  mock.method(fs, 'writeFile', async (file, data, options) => {
    if (path.basename(String(file)) !== 'pom.xml.bak') return writeFile(file, data, options);
    await writeFile(file, String(data).slice(0, 10), options);
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
  await assert.rejects(initProject(cwd), /disk full/);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
  assert.equal(await exists(path.join(cwd, 'package.json')), false);

  mock.restoreAll();
  syncBuiltinESMExports();
  await fs.writeFile(path.join(cwd, 'pom.xml.bak'), 'mine');
  await assert.rejects(initProject(cwd), /pom\.xml\.bak already exists/);
  assert.equal(await fs.readFile(path.join(cwd, 'pom.xml.bak'), 'utf8'), 'mine');
});

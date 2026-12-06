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

// Make the backup's exclusive open fail, or its write fail after the file exists.
function failBackup(t, { open: openError, rm: rmError } = {}) {
  const { open, rm } = fs;
  mock.method(fs, 'open', async (file, ...rest) => {
    if (path.basename(String(file)) !== 'pom.xml.bak') return open(file, ...rest);
    if (openError) throw Object.assign(new Error('too many open files'), { code: openError });
    const handle = await open(file, ...rest);
    handle.writeFile = async data => {
      await handle.write(String(data).slice(0, 10));
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    };
    return handle;
  });
  if (rmError) mock.method(fs, 'rm', async (file, options) => {
    if (path.basename(String(file)) === 'pom.xml.bak') throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return rm(file, options);
  });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
}

test('init removes a partial backup it created, so it can be retried', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  failBackup(t);
  await assert.rejects(initProject(cwd), /^Error: disk full$/);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
  assert.equal(await exists(path.join(cwd, 'package.json')), false);
  mock.restoreAll();
  syncBuiltinESMExports();
  assert.equal((await initProject(cwd)).mode, 'managed');
});

test('init says to delete a partial backup it could not remove', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  failBackup(t, { rm: true });
  await assert.rejects(initProject(cwd), /disk full Delete pom\.xml\.bak before running jpm init again\./);
});

test('init never removes a backup it did not create', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  await fs.writeFile(path.join(cwd, 'pom.xml.bak'), 'mine');
  await assert.rejects(initProject(cwd), /pom\.xml\.bak already exists/);
  failBackup(t, { open: 'EMFILE' });
  await assert.rejects(initProject(cwd), /too many open files/);
  assert.equal(await fs.readFile(path.join(cwd, 'pom.xml.bak'), 'utf8'), 'mine');
});

test('init undoes a partial multi-module takeover, restoring the POMs it already replaced', async t => {
  const { initProject } = await import('../dist/init.js');
  const cwd = await project(t);
  const root = pom.replace('<properties>', '<packaging>pom</packaging>\n\t<modules><module>app</module></modules>\n\t<properties>').replace(/\t<dependencies>[\s\S]*<\/build>\n/, '');
  const app = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
\t<modelVersion>4.0.0</modelVersion>
\t<!-- the application -->
\t<parent><groupId>com.example</groupId><artifactId>demo</artifactId><version>0.0.1-SNAPSHOT</version></parent>
\t<artifactId>app</artifactId>
\t<build><plugins><plugin><groupId>org.springframework.boot</groupId><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>
</project>
`;
  await fs.writeFile(path.join(cwd, 'pom.xml'), root);
  await fs.mkdir(path.join(cwd, 'app'));
  await fs.writeFile(path.join(cwd, 'app/pom.xml'), app);
  const rename = fs.rename;
  mock.method(fs, 'rename', async (from, to) => {
    if (to === path.join(cwd, 'app', 'pom.xml')) throw new Error('cannot write app/pom.xml');
    return rename(from, to);
  });
  syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
  await assert.rejects(initProject(cwd), /^Error: cannot write app\/pom\.xml$/);
  assert.equal(await fs.readFile(path.join(cwd, 'pom.xml'), 'utf8'), root);
  assert.equal(await fs.readFile(path.join(cwd, 'app/pom.xml'), 'utf8'), app);
  for (const file of ['package.json', 'pom.xml.bak', 'app/pom.xml.bak']) assert.equal(await exists(path.join(cwd, file)), false, file);
  mock.restoreAll();
  syncBuiltinESMExports();
  const result = await initProject(cwd);
  assert.equal(result.mode, 'managed');
  assert.equal(result.backup, 'pom.xml.bak, app/pom.xml.bak');
});

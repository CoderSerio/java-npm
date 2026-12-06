import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const pom = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
\t<modelVersion>4.0.0</modelVersion>
\t<!-- a project comment -->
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

test('a failed manifest write preserves the existing package and POM', async t => {
  const { initProject } = await import('../dist/init.js');
  const original = '{"name":"web"}';
  const cwd = await project(t, original);
  failRename(t, 'package.json');
  await assert.rejects(initProject(cwd), /cannot write package.json/);
  assert.equal(await fs.readFile(path.join(cwd, 'package.json'), 'utf8'), original);
  assert.equal(await fs.readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
  assert.equal(await exists(path.join(cwd, 'pom.xml.bak')), false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { parseDependency, validateManifest } from '../dist/project.js';
import { addDependency, readPom, removeDependency, resolveProperties, setVersion } from '../dist/pom.js';
import { compareMirror, formatDrift, readBuild, refreshMirror, writePom } from '../dist/build.js';

// An Initializr-style POM: tabs, one-line dependencies, comments and a dependency inside a profile.
const pom = `<?xml version="1.0" encoding="UTF-8"?>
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
\t<description>A &amp; B <![CDATA[<demo>]]></description>
\t<properties>
\t\t<java.version>21</java.version>
\t\t<guava.version>32.0.0-jre</guava.version>
\t</properties>
\t<dependencies>
\t\t<!-- <dependency><groupId>commented</groupId><artifactId>out</artifactId></dependency> -->
\t\t<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency>
\t\t<dependency>
\t\t\t<groupId>com.google.guava</groupId>
\t\t\t<artifactId>guava</artifactId>
\t\t\t<version>\${guava.version}</version>
\t\t</dependency>
\t\t<dependency><groupId>org.example</groupId><artifactId>utility</artifactId><version>1.0.0</version><scope>test</scope><optional>true</optional></dependency>
\t</dependencies>
\t<profiles><profile><id>extra</id><dependencies><dependency><groupId>org.example</groupId><artifactId>utility</artifactId><version>9.9.9</version></dependency></dependencies></profile></profiles>
</project>
`;

test('dependency parsing rejects npm ranges and command-like malformed input', () => {
  assert.deepEqual(parseDependency('org.example:utility@1.2.3'), { coordinate: 'org.example:utility', dependency: { version: '1.2.3' } });
  assert.deepEqual(parseDependency('org.example:utility'), { coordinate: 'org.example:utility', dependency: {} });
  for (const invalid of ['lodash', 'org:x@^1.2.3', 'org:x@', 'org:x@1@2', 'org:x;echo@1']) assert.throws(() => parseDependency(invalid));
});

test('the manifest only requires a JDK version; its dependency copy and older settings are not rejected', () => {
  for (const version of [[21], '16', undefined]) assert.throws(() => validateManifest({ java: { version } }), /java.version/);
  const legacy = { java: { version: 21, springBoot: '4.1.2', groupId: 'com.example', dependencies: { 'org:bad': { version: '~1.0' } } } };
  assert.equal(validateManifest(legacy), legacy);
  assert.throws(() => validateManifest({ name: 'web' }), /java configuration/);
});

test('reading a POM resolves entities and CDATA and skips comments and profiles', () => {
  const model = readPom(pom);
  assert.equal(model.parent.version, '4.1.2');
  assert.equal(model.properties['guava.version'], '32.0.0-jre');
  assert.deepEqual(model.dependencies.map(dependency => dependency.artifactId), ['spring-boot-starter-webmvc', 'guava', 'utility']);
  assert.deepEqual(model.dependencies[2], { groupId: 'org.example', artifactId: 'utility', version: '1.0.0', scope: 'test', optional: 'true' });
  assert.throws(() => readPom('<!DOCTYPE x [<!ENTITY a "b">]><project/>'), /not valid XML/);
});

test('reading a hostile POM neither crashes nor expands without bound, and modules may name their group by property', () => {
  const sibling = pom.replace('<artifactId>guava</artifactId>', '<artifactId>guava</artifactId>').replace('<groupId>org.example</groupId><artifactId>utility</artifactId><version>1.0.0</version>', '<groupId>${project.groupId}</groupId><artifactId>core</artifactId><version>&#99999999;</version>');
  const model = readPom(sibling);
  assert.deepEqual([model.dependencies[2].groupId, model.dependencies[2].version], ['com.example', '&#99999999;']);
  assert.equal(removeDependency(sibling, 'com.example:core'), sibling.replace(/\t\t<dependency><groupId>\$\{project\.groupId\}.*\n/, ''));
  const bomb = `\${a}`;
  assert.equal(resolveProperties(bomb, { a: '${a}'.repeat(20) }), bomb);
  assert.equal(resolveProperties('${b}-jre', { b: '1.0' }), '1.0-jre');
});

test('POM edits change only their target and keep the formatting of the file', () => {
  const added = addDependency(pom, { groupId: 'org.assertj', artifactId: 'assertj-core', version: '3.27.0', scope: 'test' });
  // The new declaration follows the one before it, here written on one line.
  assert.equal(added, pom.replace('</optional></dependency>\n', '</optional></dependency>\n\t\t<dependency><groupId>org.assertj</groupId><artifactId>assertj-core</artifactId><version>3.27.0</version><scope>test</scope></dependency>\n'));
  assert.equal(removeDependency(added, 'org.assertj:assertj-core'), pom);
  const multiline = removeDependency(pom, 'org.example:utility');
  assert.equal(addDependency(multiline, { groupId: 'g', artifactId: 'a', version: '1' }), multiline.replace('\t\t</dependency>\n\t</dependencies>', '\t\t</dependency>\n\t\t<dependency>\n\t\t\t<groupId>g</groupId>\n\t\t\t<artifactId>a</artifactId>\n\t\t\t<version>1</version>\n\t\t</dependency>\n\t</dependencies>'));
  // Removing the last dependency removes the section it leaves empty.
  const single = '<project>\n  <artifactId>a</artifactId>\n  <dependencies>\n    <dependency>\n      <groupId>g</groupId>\n      <artifactId>a</artifactId>\n    </dependency>\n  </dependencies>\n</project>\n';
  assert.equal(removeDependency(single, 'g:a'), '<project>\n  <artifactId>a</artifactId>\n</project>\n');
  // Re-adding sets the given fields and keeps the others, here the test scope and optional flag.
  const updated = addDependency(pom, { groupId: 'org.example', artifactId: 'utility', version: '2.0.0' });
  assert.equal(updated, pom.replace('<version>1.0.0</version>', '<version>2.0.0</version>'));
  assert.equal(setVersion(pom, { kind: 'property', name: 'guava.version' }, '33.0.0-jre'), pom.replace('32.0.0-jre', '33.0.0-jre'));
  assert.equal(setVersion(pom, { kind: 'parent' }, '4.2.0'), pom.replace('<version>4.1.2</version>', '<version>4.2.0</version>'));
  const scoped = addDependency(pom, { groupId: 'org.springframework.boot', artifactId: 'spring-boot-starter-webmvc', scope: 'provided' });
  assert.match(scoped, /<artifactId>spring-boot-starter-webmvc<\/artifactId><scope>provided<\/scope><\/dependency>/);
  assert.throws(() => removeDependency(pom, 'commented:out'), /does not declare commented:out/);

  // Without a dependencies section, one is added before <build>, with the file's line endings and indentation.
  const bare = '<?xml version="1.0"?>\r\n<project>\r\n    <artifactId>bare</artifactId>\r\n    <build/>\r\n</project>\r\n';
  assert.equal(addDependency(bare, { groupId: 'g', artifactId: 'a', version: '1' }),
    '<?xml version="1.0"?>\r\n<project>\r\n    <artifactId>bare</artifactId>\r\n    <dependencies>\r\n        <dependency>\r\n            <groupId>g</groupId>\r\n            <artifactId>a</artifactId>\r\n            <version>1</version>\r\n        </dependency>\r\n    </dependencies>\r\n    <build/>\r\n</project>\r\n');
  const empty = '<project>\n  <artifactId>bare</artifactId>\n  <dependencies/>\n</project>\n';
  assert.equal(addDependency(empty, { groupId: 'g', artifactId: 'a' }), '<project>\n  <artifactId>bare</artifactId>\n  <dependencies>\n    <dependency>\n      <groupId>g</groupId>\n      <artifactId>a</artifactId>\n    </dependency>\n  </dependencies>\n</project>\n');
});

async function project(t, manifest, contents = pom) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'jpm-project-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(path.join(cwd, 'pom.xml'), contents);
  await writeFile(path.join(cwd, 'package.json'), JSON.stringify(manifest, null, 4));
  return cwd;
}

test('package.json mirrors pom.xml, and a mismatch is explained with the jpm add command that installs it', async t => {
  const manifest = { name: 'demo', scripts: { dev: 'jpm dev' }, java: { version: '21', springBoot: '4.1.2', dependencies: {
    'org.springframework.boot:spring-boot-starter-webmvc': {},
    'com.google.guava:guava': '31.0.0-jre',
    'org.projectlombok:lombok': { version: '1.18.36', scope: 'provided' },
  } } };
  const cwd = await project(t, manifest);
  const build = await readBuild(cwd);
  const drift = compareMirror(manifest, build);
  assert.equal(drift.current, false);
  assert.deepEqual(drift.unused, ['java.springBoot']);
  assert.deepEqual(drift.differences.map(({ kind, coordinate }) => [kind, coordinate]), [
    ['~', 'com.google.guava:guava'], ['+', 'org.projectlombok:lombok'], ['-', 'org.example:utility'],
  ]);
  const message = formatDrift(drift, 'kept');
  assert.match(message, /pom\.xml is the source of truth/);
  assert.match(message, /\+ org\.projectlombok:lombok\s+1\.18\.36 provided\s+only in package\.json/);
  assert.match(message, /~ com\.google\.guava:guava\s+package\.json 31\.0\.0-jre · pom\.xml 32\.0\.0-jre/);
  assert.match(message, /jpm add org\.projectlombok:lombok@1\.18\.36 --scope provided\n/);
  assert.match(message, /jpm sync --check/);

  // Rewriting keeps the rest of package.json, its indentation and file mode, and drops settings from older jpm versions.
  await chmod(path.join(cwd, 'package.json'), 0o600);
  await refreshMirror(cwd, manifest, build, { quiet: true });
  const text = await readFile(path.join(cwd, 'package.json'), 'utf8');
  assert.equal(text, `${JSON.stringify({ name: 'demo', scripts: { dev: 'jpm dev' }, java: { version: '21', dependencies: {
    'org.springframework.boot:spring-boot-starter-webmvc': {},
    'com.google.guava:guava': '32.0.0-jre',
    'org.example:utility': { version: '1.0.0', scope: 'test', optional: true },
  } } }, null, 4)}\n`);
  assert.equal((await lstat(path.join(cwd, 'package.json'))).mode & 0o777, 0o600);
  assert.equal(compareMirror(JSON.parse(text), build).current, true);
  assert.equal(formatDrift(compareMirror(JSON.parse(text), build), 'kept'), '');
});

test('POMs generated by older jpm versions lose their do-not-edit header when jpm rewrites them', async t => {
  const generated = pom.replace('<?xml version="1.0" encoding="UTF-8"?>\n', `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated by jpm from package.json. Do not edit. sha256:${'a'.repeat(64)} -->\n`);
  const manifest = { java: { version: '21' } };
  const cwd = await project(t, manifest, generated);
  await refreshMirror(cwd, manifest, await readBuild(cwd), { quiet: true });
  assert.equal(await readFile(path.join(cwd, 'pom.xml'), 'utf8'), pom);
});

test('POM writes keep file modes and refuse symlinks, and modules stay inside the project', async t => {
  const cwd = await project(t, { java: { version: '21' } });
  const file = path.join(cwd, 'pom.xml');
  await chmod(file, 0o640);
  const build = await readBuild(cwd);
  await writePom(build.poms[0], addDependency(pom, { groupId: 'g', artifactId: 'a', version: '1' }));
  assert.equal((await lstat(file)).mode & 0o777, 0o640);
  await rename(file, `${file}.real`);
  await symlink(`${file}.real`, file);
  await assert.rejects(writePom(build.poms[0], pom), /symlinked/);
  assert.ok((await lstat(file)).isSymbolicLink());
  await rm(file);
  await rename(`${file}.real`, file);

  const outside = await mkdtemp(path.join(os.tmpdir(), 'jpm-project-outside-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(file, pom.replace('<properties>', '<modules><module>app</module></modules>\n\t<properties>'));
  await writeFile(path.join(outside, 'pom.xml'), '<project><artifactId>app</artifactId></project>');
  await symlink(outside, path.join(cwd, 'app'));
  await assert.rejects(readBuild(cwd), /Module app is outside the project directory/);
  await rm(path.join(cwd, 'app'));
  await mkdir(path.join(cwd, 'app'));
  await writeFile(path.join(cwd, 'app', 'pom.xml'), '<project><parent><groupId>com.example</groupId><artifactId>demo</artifactId><version>0.0.1-SNAPSHOT</version></parent><artifactId>app</artifactId><dependencies><dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId><version>${guava.version}</version></dependency></dependencies></project>');
  const modular = await readBuild(cwd);
  assert.deepEqual(modular.poms.map(entry => entry.label), ['pom.xml', 'app/pom.xml']);
  // The module inherits the root's properties, so its copy shows the resolved version.
  assert.deepEqual(compareMirror({ java: { version: '21' } }, modular).expected.modules, { app: { dependencies: { 'com.google.guava:guava': '32.0.0-jre' } } });
});

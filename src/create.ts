import { validWindowsPath } from './windows-archive.js';
import { errorCode, httpsBase, isJavaMajor, isProjectName, isRecord, readLimitedBody, secureFetch, transferFailure } from './validation.js';
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as tar from 'tar';
import { mirrorConfiguration, readBuild } from './build.js';
import { readJavaConfig } from './config.js';

interface CreateOptions {
  cwd?: string;
  java?: string;
  boot?: string;
  group?: string;
  packageName?: string;
  initializrUrl?: string;
  /** Called once local checks pass, just before contacting Spring Initializr. */
  onStart?: () => void;
}

const INITIALIZR = 'https://start.spring.io';

function initializrBase(options: CreateOptions) {
  return httpsBase(options.initializrUrl ?? process.env.JPM_INITIALIZR_URL ?? INITIALIZR, 'The Initializr URL');
}
const MAX_ARCHIVE = 8 * 1024 * 1024;
const MAX_EXPANDED = 16 * 1024 * 1024;
const JAVA_KEYWORDS = new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _'.split(' '));

function javaPackage(value: unknown) {
  return typeof value === 'string' && value.length <= 160 && value.split('.').every(part => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(part) && !JAVA_KEYWORDS.has(part));
}

async function download(url: string, limit: number, accept: string) {
  const signal = AbortSignal.timeout(30_000);
  const recovery = 'Check network or proxy access, or set JPM_INITIALIZR_URL to a trusted Spring Initializr endpoint.';
  try {
    const response = await secureFetch(fetch, url, { headers: { Accept: accept, 'User-Agent': 'jpm/0.1.0' }, signal });
    if (!response.ok) {
      await response.body?.cancel();
      const hint = response.status === 400 ? 'Check the requested Spring Boot and Java versions.' : recovery;
      throw new Error(`Spring Initializr returned HTTP ${response.status}. ${hint}`);
    }
    return await readLimitedBody(response, limit, 'Spring Initializr');
  } catch (error) {
    throw transferFailure(error, 'Spring Initializr', recovery, signal);
  }
}

async function extractArchive(archive: Buffer, directory: string) {
  // Bound the complete decompressed stream, including headers and padding.
  const unpacked = gunzipSync(archive, { maxOutputLength: MAX_EXPANDED });
  const archiveFile = path.join(directory, 'starter.tar');
  const output = path.join(directory, 'project');
  await writeFile(archiveFile, unpacked, { flag: 'wx' });
  let entries = 0;
  let invalid;
  const seen = new Set();
  await tar.t({
    file: archiveFile,
    strict: true,
    onReadEntry(entry) {
      const normalized = path.posix.normalize(entry.path).replace(/\/$/, '');
      if (++entries > 256 || entry.size > MAX_EXPANDED || !['File', 'OldFile', 'Directory'].includes(entry.type)
          || entry.path.includes('\\') || entry.path.includes('\0') || entry.path.split('/').includes('..')
          || path.posix.isAbsolute(entry.path) || /^[a-zA-Z]:/.test(entry.path)
          || (process.platform === 'win32' && normalized !== '.' && !validWindowsPath(normalized))
          || normalized === '..' || normalized.startsWith('../') || seen.has(normalized)) {
        invalid = new Error('Spring Initializr archive contains unsafe or unsupported entries.');
      }
      seen.add(normalized);
    },
  });
  if (invalid) throw invalid;
  if (!entries) throw new Error('Spring Initializr returned an empty archive.');
  await mkdir(output);
  await tar.x({ file: archiveFile, cwd: output, strict: true, preserveOwner: false, filter: (_name, entry) => 'type' in entry && ['File', 'OldFile', 'Directory'].includes(entry.type) });
  for (const required of ['pom.xml', 'mvnw', 'mvnw.cmd', '.mvn/wrapper/maven-wrapper.properties']) {
    if (!(await lstat(path.join(output, required))).isFile()) throw new Error(`Generated project is missing ${required}.`);
  }
  await chmod(path.join(output, 'mvnw'), 0o755);
  return output;
}

function controller(packageName: string) {
  return `package ${packageName};

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HelloController {
    @GetMapping("/")
    public Map<String, String> hello() {
        return Map.of("message", "Hello from jpm!");
    }
}
`;
}

function controllerTest(packageName: string) {
  return `package ${packageName};

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class JpmHelloTests {
    @LocalServerPort
    private int port;

    @Test
    void servesHelloMessage() throws Exception {
        var client = HttpClient.newHttpClient();
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/")).GET().build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode());
        assertEquals("{\\"message\\":\\"Hello from jpm!\\"}", response.body());
    }
}
`;
}

export async function createProject(name: string, options: CreateOptions = {}) {
  if (!isProjectName(name)) throw new Error('Use a project name such as my-app: lowercase letters, numbers, and single hyphens.');
  const groupId = options.group ?? 'com.example';
  const packageName = options.packageName ?? `${groupId}.${name.replaceAll('-', '')}`;
  if (!javaPackage(groupId) || !javaPackage(packageName)) throw new Error('Group and package names must contain valid Java identifiers separated by dots.');
  if (process.platform === 'win32' && !validWindowsPath(name)) throw new Error('Choose a project name supported by Windows.');
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const javaVersion = String(options.java ?? (await readJavaConfig(cwd)).version ?? '21');
  if (!isJavaMajor(javaVersion)) throw new Error('jpm requires Java 17 or newer.');
  const directory = path.join(cwd, name);
  try {
    await lstat(directory);
    throw new Error(`Destination already exists: ${directory}`);
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
  }
  const initializr = initializrBase(options);
  options.onStart?.();
  const metadata: unknown = JSON.parse((await download(`${initializr}/`, 2 * 1024 * 1024, 'application/vnd.initializr.v2.3+json')).toString());
  if (!isRecord(metadata) || !isRecord(metadata.bootVersion) || !isRecord(metadata.javaVersion)
    || !Array.isArray(metadata.bootVersion.values) || !Array.isArray(metadata.javaVersion.values)) {
    throw new Error('Spring Initializr returned invalid version metadata.');
  }
  const springBoot = options.boot ?? metadata.bootVersion.default;
  if (typeof springBoot !== 'string' || !metadata.bootVersion?.values?.some((item: unknown) => isRecord(item) && item.id === springBoot)) throw new Error('Select a Spring Boot version supported by Spring Initializr.');
  if (!metadata.javaVersion?.values?.some((item: unknown) => isRecord(item) && item.id === javaVersion)) throw new Error(`Spring Initializr does not support Java ${javaVersion}.`);
  const query = new URLSearchParams({ type: 'maven-project', language: 'java', packaging: 'jar', javaVersion, bootVersion: springBoot, groupId, artifactId: name, name, packageName, dependencies: 'web,devtools' });
  const staging = await mkdtemp(path.join(cwd, '.jpm-create-'));
  let reserved = false;
  try {
    const project = await extractArchive(await download(`${initializr}/starter.tgz?${query}`, MAX_ARCHIVE, 'application/x-compress'), staging);
    // Initializr's pom.xml is the project's source of truth; package.json records the JDK and mirrors its dependencies.
    const build = await readBuild(project);
    const target = build.poms[0].pom.properties['java.version'];
    if (target !== javaVersion) throw new Error(`Spring Initializr returned a project for Java ${target ?? 'an unknown version'}, not Java ${javaVersion}.`);
    const manifest = {
      name, private: true,
      scripts: { dev: 'jpm dev', build: 'jpm build', test: 'jpm test' },
      java: mirrorConfiguration(build, javaVersion),
    };
    await writeFile(path.join(project, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
    await writeFile(path.join(project, '.jpmrc'), `# JDK used to run Maven. The compile target is java.version in pom.xml.\njava=${javaVersion}\n`, { flag: 'wx' });
    const relativePackage = packageName.replaceAll('.', '/');
    for (const [relative, content] of [
      [`src/main/java/${relativePackage}/HelloController.java`, controller(packageName)],
      [`src/test/java/${relativePackage}/JpmHelloTests.java`, controllerTest(packageName)],
    ]) {
      const filename = path.join(project, relative);
      await mkdir(path.dirname(filename), { recursive: true });
      await writeFile(filename, content, { flag: 'wx' });
    }
    await writeFile(path.join(project, 'README.md'), `# ${name}\n\nA Spring Boot application created with jpm. Requires jpm on PATH, Node.js 22+ and Java ${javaVersion}.\n\n\`\`\`sh\njpm jdk use ${javaVersion}\njpm install\njpm dev\n# In another terminal:\ncurl http://localhost:8080/\njpm test\njpm build\n\`\`\`\n\nGET / returns \`{"message":"Hello from jpm!"}\`.\n\nJava dependencies live in \`pom.xml\`. Add one with \`jpm add group:artifact\`, which edits \`pom.xml\` and refreshes the read-only copy under \`java.dependencies\` in \`package.json\`. You can also edit \`pom.xml\` directly and run \`jpm sync\` to refresh the copy; editing \`package.json\` does not change the build.\n\nThe project JDK is selected in \`.jpmrc\` (\`java=${javaVersion}\`). \`java.version\` in \`package.json\` is the minimum JDK, and \`pom.xml\` sets the compile target. Use \`jpm jdk list\` to see installed JDKs and \`jpm jdk use <major>\` to install a missing JDK and save a project selection. To also switch your current bash/zsh terminal, run \`eval "$(jpm jdk env)"\`.\n\nInstall the CLI with \`npm install -g java-npm-cli\` or \`brew install coderserio/tap/jpm\`. The [getting started guide](https://coderserio.github.io/java-npm/guide/) walks through the first run. Java dependencies are resolved by Maven through jpm; this project does not need npm install, node_modules, or a bundled CLI archive. npm scripts are optional aliases for an already installed jpm.\n`, { flag: 'wx' });
    const ignore = path.join(project, '.gitignore');
    const originalIgnore = await readFile(ignore, 'utf8').catch(error => { if (errorCode(error) === 'ENOENT') return ''; throw error; });
    await writeFile(ignore, `${originalIgnore.trimEnd()}\nnode_modules/\n.jpm/\n`);
    // Exclusive mkdir prevents a late-created destination from being overwritten.
    await mkdir(directory);
    reserved = true;
    for (const entry of await readdir(project)) await rename(path.join(project, entry), path.join(directory, entry));
    return { directory, manifest };
  } catch (error) {
    if (reserved) await rm(directory, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

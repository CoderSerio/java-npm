import { errorCode, errorMessage, isJavaMajor, isProjectName, isRecord } from './validation.js';
import { parseArgs } from 'node:util';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { createProject } from './create.js';
import { resolveJdk, installJdk, listJdks, listRemoteJdks, majorVersion, shellSwitchCommand, shellEnvironment, type Jdk } from './jdk.js';
import { readJavaConfig, writeJavaConfig } from './config.js';
import { runMaven, runDev, wrapperPath } from './maven.js';
import { compareVersions, latestRelease, managedCoordinates } from './repository.js';
import { findUpdates, springBootParent } from './outdated.js';
import { inspectDoctor } from './doctor.js';
import { findProject, within, parseDependency, isScope, validateManifest } from './project.js';
import { applicationModels, initProject } from './init.js';
import { addDependency, declaresDependency, dependencyKey, modelDeclaresDependency, removeDependency, setVersion } from './pom.js';
import { buildCoordinates, compareMirror, lineage, formatDrift, mirrorOf, pinnedVersions, readBuild, refreshMirror, selectPom, writePom, type Build, type BuildPom } from './build.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { banner, choose, cleanText, color, interactive, PromptCancelled, question, terminalOutput } from './terminal.js';

const help = `jpm — an npm-style CLI for Spring Boot

  jpm                            Open the interactive welcome page
  jpm create <name> [--java 21] [--boot <version>] [--group com.example] [--initializr <url>] [-y]
  jpm init [--java 21]            Use jpm in this Spring Boot Maven project
  jpm doctor [--json]             Inspect the project and environment without changing files
  jpm install                    Resolve Java dependencies with Maven Wrapper (alias: i)
  jpm add <group:artifact[@version]> [--scope test] [--optional] [-w <module>]
                                 Add to pom.xml. Without @version: the Boot-managed version, else the latest release
  jpm remove <group:artifact> [-w <module>]  Remove a Java dependency from pom.xml
  jpm list [--json] [-w <module>]  Show the dependencies pom.xml declares, without resolving them
  jpm outdated [--json] [-w <module>]  Show versions in pom.xml, including Spring Boot, with newer releases
  jpm update [group:artifact...] [--latest] [-w <module>]
                                 Update versions in pom.xml within their major version, or to the latest
  jpm tree [-- <Maven args>]      Show the resolved Maven dependency tree
  jpm sync [--check]             Rewrite package.json's copy of the dependencies from pom.xml
  jpm dev                        Watch, compile, and restart the Spring app
  jpm build                      Test and package an executable JAR
  jpm test                       Run Java tests
  jpm run <dev|build|test>        Aliases for the commands above
  jpm jdk                        List installed JDKs, with the current selection first
  jpm jdk list [major] [-r]       List local JDKs, or available Temurin releases with --remote
  jpm jdk install [major]         Install Temurin without selecting it (alias: jdk i)
  jpm jdk use <major> [--global]  Install if missing, then select in .jpmrc (or ~/.jpmrc)
  jpm jdk env [major]             Print shell settings for the selected JDK

Pass Maven arguments after --, for example jpm build -- -DskipTests.
In a multi-module build, commands apply to the module you run them in; -w names one.
pom.xml is the source of truth. package.json keeps a read-only copy of its dependencies.
.jpmrc selects the JDK; pom.xml keeps the compiler settings.
Requires Node.js 22+. Supports Windows, macOS and Linux.
Command reference for this installation: ${cleanText(fileURLToPath(new URL('../docs/cli.md', import.meta.url)))}
Online documentation index: https://coderserio.github.io/java-npm/llms.txt
`;

const commands = ['create', 'init', 'doctor', 'install', 'add', 'remove', 'list', 'outdated', 'update', 'tree', 'sync', 'dev', 'build', 'test', 'run', 'jdk'];
// npm habits that have a jpm counterpart under another name.
const npmCommands: Record<string, string> = { start: 'dev', serve: 'dev', uninstall: 'remove', un: 'remove', rm: 'remove', ls: 'list', pack: 'build' };

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function didYouMean(command: string) {
  const alias = Object.hasOwn(npmCommands, command) ? npmCommands[command] : undefined;
  const match = alias ?? commands.find(name => distance(command, name) <= (name.length > 4 ? 2 : 1));
  return match ? ` Did you mean jpm ${match}?` : '';
}

async function cliVersion(): Promise<string> {
  return JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
}

async function welcome() {
  let project;
  let problem;
  let root = process.cwd();
  try {
    const found = await findProject(root);
    if (found) ({ root, manifest: project } = found);
  } catch (error) {
    if (!/must contain a java configuration/.test(errorMessage(error))) problem = errorMessage(error);
  }
  const choices = [
    ...(project ? [
      { label: 'Start development', value: 'dev' },
      { label: 'Run tests', value: 'test' },
    ] : []),
    ...(project || problem ? [{ label: 'Check project', value: 'doctor' }] : []),
    { label: 'Create a Spring project', value: 'create' },
    { label: 'View command guide', value: 'help' },
    { label: 'Exit', value: 'exit' },
  ];
  return choose('What would you like to do?', choices, { header: {
    version: await cliVersion(),
    subtitle: 'An npm-style CLI for Spring Boot.',
    details: [
      `Node     ${process.versions.node}`,
      `Project  ${project ? (typeof project.name === 'string' ? cleanText(project.name) : path.basename(root)) : problem ? 'Needs attention' : 'Not selected'}`,
      ...(project ? [`JDK      Java ${project.java.version}`, 'Build    Maven Wrapper'] : []),
      ...(problem ? [problem] : []),
    ],
  } });
}

function printDoctor(report: Awaited<ReturnType<typeof inspectDoctor>>, version: string) {
  if (terminalOutput()) {
    const summary = ['Node.js', 'Platform', 'Project', 'JDK', 'Maven Wrapper', 'POM'].flatMap(name => {
      const check = report.checks.find(check => check.name === name);
      if (!check) return [];
      const detail = name === 'Maven Wrapper' ? 'Ready' : name === 'POM' ? 'In sync'
        : name === 'Project' ? check.detail.replace(/ \(.*\)$/, '')
        : name === 'JDK' ? check.detail.split(': ')[0] : check.detail;
      return [`${name.padEnd(14)}${check.status === 'ok' ? detail : check.status.toUpperCase()}`];
    });
    banner(version, 'Project health', summary);
    console.log(color('  Environment checks', 'text'));
    for (const check of report.checks) {
      const status = check.status === 'ok' ? 'OK' : check.status === 'warn' ? 'WARN' : 'ERROR';
      console.log(`\n  ${color(status.padEnd(5), check.status === 'ok' ? 'blue' : 'red')} ${color(cleanText(check.name), 'text')}`);
      console.log(`        ${cleanText(check.detail)}`);
      if (check.action) console.log(`        ${color('Next:', 'blue')} ${cleanText(check.action)}`);
    }
    const count = (status: string) => report.checks.filter(check => check.status === status).length;
    console.log(`\n  ${count('ok')} passed · ${count('warn')} warning${count('warn') === 1 ? '' : 's'} · ${count('error')} error${count('error') === 1 ? '' : 's'}`);
    console.log(`  ${report.ok ? (report.project ? 'Project checks passed.' : 'Environment checks passed. Run jpm create my-app to start a project.') : 'Resolve the errors above, then run jpm doctor again.'}\n`);
  } else {
    for (const check of report.checks) {
      console.log(`${check.status.toUpperCase()} ${check.name}: ${check.detail}`);
      if (check.action) console.log(`  Next: ${check.action}`);
    }
    console.log(report.ok ? (report.project ? 'Project checks passed.' : 'Environment checks passed. Run jpm create my-app to start a project.') : 'Resolve the errors above, then run jpm doctor again.');
  }
}

async function compileTarget(cwd: string) {
  const userDirectory = await realpath(homedir());
  for (let directory = await realpath(cwd); ; directory = path.dirname(directory)) {
    try {
      const manifest: unknown = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
      return isRecord(manifest) && manifest.java ? validateManifest(manifest).java.version : undefined;
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`Invalid package.json in ${directory}: ${errorMessage(error)}`);
      if (errorCode(error) !== 'ENOENT') throw error;
    }
    if (directory === userDirectory || path.dirname(directory) === directory) return undefined;
    const repository = await lstat(path.join(directory, '.git')).catch(error => { if (errorCode(error) !== 'ENOENT') throw error; });
    if (repository) return undefined;
  }
}

async function configuredJava(cwd: string, explicit?: string) {
  if (explicit !== undefined) return { version: explicit, source: 'command line' };
  const config = await readJavaConfig(cwd, { fallbackVersion: await compileTarget(cwd) });
  if (!config.version) throw new Error('No Java version is configured. Use jpm jdk use <major> [--global], or supply a version.');
  return { ...config, version: config.version };
}

function showDownloadProgress(received: number, total: number) {
  const mib = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
  console.error(`Temurin: ${mib(received)} / ${mib(total)} MiB (${Math.floor(100 * received / total)}%)`);
}

async function showJdks(cwd: string, major?: number, remote = false) {
  const releases = remote ? await listRemoteJdks(major) : undefined;
  const installed = await listJdks();
  let current: Jdk | undefined;
  let source: string | undefined;
  let selectionError: string | undefined;
  try {
    const config = await readJavaConfig(cwd, { fallbackVersion: await compileTarget(cwd) });
    source = config.source;
    if (config.version) current = await resolveJdk(config.version);
  } catch (error) {
    selectionError = errorMessage(error);
  }
  if (releases) {
    const matches = (jdk: Jdk, release: typeof releases[number]) => jdk.distribution === release.distribution && jdk.runtimeVersion === release.runtimeVersion && jdk.architecture === release.architecture;
    const ordered = releases.toSorted((a, b) => Number(Boolean(current && matches(current, b))) - Number(Boolean(current && matches(current, a))));
    console.log(`Available Temurin JDKs · ${process.platform}/${process.arch} · ${major ? `Java ${major} release history` : 'latest release per major'}:`);
    for (const release of ordered) {
      const selected = Boolean(current && matches(current, release));
      const status = selected ? 'current' : installed.some(jdk => matches(jdk, release)) ? 'installed' : 'available';
      const label = `${selected ? '*' : ' '} ${release.runtimeVersion.padEnd(20)} Temurin  ${status}`;
      console.log(selected ? color(label, 'blue') : label);
    }
    if (!ordered.length) console.log('No matching releases are available for this platform.');
    console.log('\nGA releases only. Install with jpm jdk i <major>; select with jpm jdk use <major>.\nExisting cached JDKs are reused. Exact patch selection is not supported yet.');
    if (selectionError) console.error(`jpm: Current selection could not be resolved: ${cleanText(selectionError)}`);
    return 0;
  }
  const matching = installed.filter(jdk => major === undefined || jdk.version === major);
  const selected = current && (major === undefined || current.version === major) ? current : undefined;
  const ordered = selected ? [selected, ...matching.filter(jdk => jdk.home !== selected.home)] : matching;
  console.log(ordered.length ? 'Installed JDKs (current = selected for jpm):' : `No installed ${major ? `Java ${major} JDKs` : 'JDKs'} found. Use jpm jdk use ${major ?? '<major>'}.`);
  for (const jdk of ordered) {
    const selected = jdk.home === current?.home;
    const label = `${selected ? '*' : ' '} Java ${jdk.version}${selected ? ' (current)' : ''}`;
    const details = jdk.runtimeVersion ? `${cleanText(jdk.runtimeVersion)}${jdk.distribution ? ' Temurin' : ''}\t` : '';
    console.log(`${selected ? color(label, 'blue') : label}\t${details}${cleanText(jdk.home)}`);
  }
  if (current && !selected) console.log(`\nCurrent selection: Java ${current.version} (outside this filter).`);
  if (source) console.log(`\nSelected by ${cleanText(source)}.`);
  if (selectionError) {
    console.error(`jpm: ${cleanText(selectionError)}`);
    return 1;
  }
  if (!current && ordered.length) console.log('\nNo JDK selected for jpm. Use jpm jdk use <major> to install if needed and select it.');
  return 0;
}

const mavenGoals: Record<string, string> = { install: 'dependency:go-offline', tree: 'dependency:tree', build: 'package', test: 'test' };

function requireCompatibleJdk(version: string | number | undefined, target: string | number | undefined) {
  if (target !== undefined && Number(version) < Number(target)) throw new Error(`JDK ${version} cannot build this project with its Java ${target} requirement. Select JDK ${target} or newer in .jpmrc.`);
}

async function create(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    java: { type: 'string' }, boot: { type: 'string' }, group: { type: 'string' },
    'package-name': { type: 'string' }, template: { type: 'string' }, initializr: { type: 'string' },
    yes: { type: 'boolean', short: 'y' },
  } });
  if (positionals.length > 1) throw new Error('Usage: jpm create <name> [--java 21] [-y]');
  if (values.template && values.template !== 'spring') throw new Error('The supported template is spring (Spring MVC).');
  let name = positionals[0];
  let java = values.java;
  const defaultJava = java ?? (await readJavaConfig(process.cwd())).version ?? '21';
  const wizard = interactive() && !values.yes;
  if (wizard) {
    banner(await cliVersion(), 'Create a Spring application', ['Spring MVC · Maven Wrapper', 'Downloads a JDK only if the chosen version is not installed.']);
    if (!name) name = await question('Project name', 'my-app', value =>
      isProjectName(value) ? undefined : 'Use lowercase letters, numbers, and single hyphens (for example my-app).');
    console.log(`  ${color('✓', 'blue')} Project name  ${cleanText(name)}`);
    if (!java) {
      const installed = [...new Set((await listJdks()).map(jdk => String(jdk.version)))].filter(version => Number(version) >= 17);
      const versions = [...new Set([defaultJava, ...installed])];
      java = await choose('Java compile target', [
        ...versions.map(version => ({ value: version, label: `Java ${version}${version === defaultJava ? ' (default)' : ''} — ${installed.includes(version) ? 'Installed' : 'Not installed'}` })),
        { label: 'Choose another version', value: 'custom' },
      ]);
      if (java === 'custom') java = await question('Java major version', defaultJava, value =>
        isJavaMajor(value) ? undefined : 'Enter a Java major version from 17 to 99.');
      console.log(`  ${color('✓', 'blue')} Java target   ${java}`);
    }
  }
  if (!name) throw new Error('Provide a project name: jpm create my-app --java 21');
  java ??= defaultJava;
  const result = await createProject(name, { java, boot: values.boot, group: values.group, packageName: values['package-name'], initializrUrl: values.initializr,
    onStart: () => console.log(wizard ? `\n  ${color('›', 'blue')} Creating ${cleanText(name)} from Spring Initializr…` : `Creating ${name} from Spring Initializr…`) });
  // Like npm create vite, leave the user one step from jpm dev: reuse a local JDK or download Temurin now.
  let jdk: Jdk | undefined;
  try {
    jdk = await resolveJdk(java, { installIfMissing: true, onProgress: showDownloadProgress, onInstall: () => console.log(`JDK ${java} is not installed. Downloading Temurin ${java}…`) });
  } catch (error) {
    console.error(`jpm: the project is ready, but JDK ${java} could not be prepared: ${errorMessage(error)}`);
  }
  const steps = [`cd ${name}`, ...(jdk ? [] : [`jpm jdk use ${java}`]), 'jpm dev'];
  if (wizard) {
    console.log(`\n  ${color('✓', 'blue')} Created ${cleanText(result.directory)}${jdk ? `\n  ${color('✓', 'blue')} ${`JDK ${jdk.version}`.padEnd(13)} ${cleanText(jdk.home)}` : ''}\n\n  ${color('Next steps', 'text')}\n\n${steps.map(step => `    ${step}\n`).join('')}\n  After the application starts, open http://localhost:8080.\n`);
  } else console.log(`\nCreated ${result.directory}${jdk ? `\nJDK ${jdk.version}: ${jdk.home}` : ''}\n\n${steps.map(step => `  ${step}\n`).join('')}\nThen open http://localhost:8080.`);
}

export async function main(args = process.argv.slice(2)) {
  let [command, ...rest] = args;
  if (!command && interactive()) {
    command = await welcome();
    if (command === 'exit') return 0;
  }
  if (!command || ['help', '--help', '-h'].includes(command)) { console.log(help); return 0; }
  if (command === '--version' || command === '-v') {
    console.log(await cliVersion());
    return 0;
  }
  if (command === 'up' || command === 'upgrade') command = 'update';
  const ownArgs = rest.includes('--') ? rest.slice(0, rest.indexOf('--')) : rest;
  if (ownArgs.includes('--help') || ownArgs.includes('-h')) { console.log(help); return 0; }
  if (command === 'create') { await create(rest); return 0; }
  if (command === 'init') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { java: { type: 'string' } } });
    if (positionals.length) throw new Error('Usage: jpm init [--java 21]');
    const result = await initProject(process.cwd(), { java: values.java });
    const { version } = result;
    console.log('Added a java configuration to package.json: the build JDK and a read-only copy of the dependencies in pom.xml.\npom.xml stays the source of truth. jpm add, remove and update edit it; jpm sync refreshes the copy after you edit pom.xml yourself.');
    if (result.modules.length) console.log('Run jpm here for the whole build, or inside a module for that module and the modules it needs.');
    // jpm dev watches the standard source layout.
    const sources = result.modules.length > 0 || await lstat(path.join(process.cwd(), 'src', 'main')).then(() => true, () => false);
    if (!sources) console.log('jpm dev watches src/main, which this project does not have; test and build still work.');
    console.log(`\nNext:\n  jpm jdk use ${version}\n  ${sources ? 'jpm dev' : 'jpm test'}`);
    return 0;
  }
  if (command === 'doctor') {
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { json: { type: 'boolean' } } });
    if (positionals.length) throw new Error('Usage: jpm doctor [--json]');
    const report = await inspectDoctor(process.cwd());
    if (values.json) console.log(JSON.stringify(report, null, 2));
    else printDoctor(report, await cliVersion());
    return report.ok ? 0 : 1;
  }
  if (command === 'run') {
    [command, ...rest] = rest;
    if (!['dev', 'build', 'test'].includes(command)) throw new Error(`Usage: jpm run <dev|build|test>.${didYouMean(command ?? '')}`);
  }
  if (command === 'i') command = 'install';
  // As with npm install <package>, a coordinate after install adds it.
  if (command === 'install' && rest.length && rest[0] !== '--') command = 'add';
  const cwd = process.cwd();
  if (command === 'jdk') {
    const [action, ...jdkArgs] = rest;
    if (rest.length === 0) return showJdks(cwd);
    if (action === 'list') {
      const { values, positionals } = parseArgs({ args: jdkArgs, allowPositionals: true, options: { remote: { type: 'boolean', short: 'r' } } });
      if (positionals.length > 1) throw new Error('Usage: jpm jdk list [major] [--remote|-r]');
      return showJdks(cwd, positionals.length ? majorVersion(positionals[0]) : undefined, values.remote);
    }
    if (action === 'use') {
      const { values, positionals } = parseArgs({ args: jdkArgs, allowPositionals: true, options: { global: { type: 'boolean' } } });
      if (positionals.length !== 1) throw new Error('Usage: jpm jdk use <major> [--global]');
      const major = majorVersion(positionals[0]);
      if (!values.global) requireCompatibleJdk(major, await compileTarget(cwd));
      const jdk = await resolveJdk(major, { installIfMissing: true, onProgress: showDownloadProgress, onInstall: () => console.log(`JDK ${major} is not installed. Downloading Temurin ${major}…`) });
      const file = await writeJavaConfig(cwd, jdk.version, { global: values.global });
      console.log(`Saved Java ${jdk.version} in ${file}.\nJDK: ${jdk.home}\nTo switch this terminal too, run: ${shellSwitchCommand(values.global ? String(jdk.version) : '')}`);
    } else if (['env', 'install', 'i'].includes(action) && jdkArgs.length <= 1) {
      const { version } = await configuredJava(cwd, jdkArgs[0]);
      if (action === 'env') console.log(shellEnvironment(await resolveJdk(version)));
      else {
        console.log(`Preparing Temurin JDK ${version}…`);
        const jdk = await installJdk(version, { onProgress: showDownloadProgress });
        console.log(`JDK ${jdk.version}: ${jdk.home}\nSelection unchanged. To select it, run: jpm jdk use ${jdk.version}`);
      }
    } else throw new Error('Usage: jpm jdk [list [major] [--remote|-r] | install|i [major] | use <major> [--global] | env [major]]');
    return 0;
  }
  if (!['install', 'add', 'remove', 'list', 'outdated', 'update', 'tree', 'sync', 'dev', 'build', 'test'].includes(command)) throw new Error(`Unknown command: ${command}.${didYouMean(command)} Run jpm --help for all commands.`);
  const found = await findProject(cwd);
  if (!found) throw new Error('No package.json here. Run this command from a jpm project directory, or adopt a Maven project with jpm init.');
  const { root, manifest } = found;
  const here = await realpath(cwd);
  const inside = (directory: string) => within(path.join(root, directory), here);
  // pom.xml is the source of truth. Commands that change dependencies rewrite package.json's copy of them;
  // the others leave package.json alone and only report a mismatch.
  const writes = ['install', 'add', 'remove', 'update', 'sync'].includes(command);
  let build: Build | undefined;
  try { build = await readBuild(root); }
  catch (error) {
    // Building and testing leave POM problems to Maven, which reports them in context.
    if (!['build', 'test', 'tree'].includes(command)) throw error;
  }
  if (build && !writes) {
    const message = formatDrift(compareMirror(manifest, build), 'kept');
    if (message) console.error(message);
  }
  let jdk: Jdk | undefined;
  const selectJdk = async () => {
    if (jdk) return jdk;
    const { version } = await readJavaConfig(root, { fallbackVersion: manifest.java.version });
    requireCompatibleJdk(version, manifest.java.version);
    return jdk = await resolveJdk(version);
  };
  const workspace = { workspace: { type: 'string', short: 'w' } } as const;
  let added: string | undefined;
  let addedTo: BuildPom | undefined;
  let updated: BuildPom | undefined;
  let incompleteUpdate = false;
  if (build) {
    const reactor = build;
    const rootPom = build.poms[0];
    const internal = buildCoordinates(build);
    if (command === 'sync') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { check: { type: 'boolean' } } });
      if (positionals.length) throw new Error('Usage: jpm sync [--check]');
      const drift = compareMirror(manifest, build);
      if (values.check) {
        if (drift.current) {
          console.log('package.json matches pom.xml.');
          return 0;
        }
        console.error(drift.differences.length ? formatDrift(drift, 'check') : `jpm: package.json has settings jpm sync would rewrite: ${drift.unused.join(', ') || 'formatting'}.`);
        return 1;
      }
      await refreshMirror(root, manifest, build);
      console.log(drift.current ? 'package.json already matches pom.xml.' : 'Rewrote the dependencies in package.json from pom.xml.');
      return 0;
    }
    if (command === 'list') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { json: { type: 'boolean' }, ...workspace } });
      if (positionals.length) throw new Error('Usage: jpm list [--json] [-w <module>]');
      const selected = selectPom(build, values.workspace, inside);
      // At the root of a multi-module build, list every module.
      const poms = selected === rootPom ? build.poms : [selected];
      const dependencies = poms.flatMap(pom => Object.entries(mirrorOf(pom)).map(([coordinate, entry]) => {
        const dependency = typeof entry === 'string' ? { version: entry } : entry;
        return { ...(reactor.poms.length > 1 ? { module: pom.path || null } : {}), coordinate, version: dependency.version ?? null, scope: dependency.scope ?? 'compile', optional: dependency.optional ?? false };
      }));
      if (values.json) console.log(JSON.stringify({ dependencies }, null, 2));
      else {
        console.log(dependencies.length ? 'Java dependencies declared in pom.xml:' : 'pom.xml declares no Java dependencies.');
        for (const dependency of dependencies) {
          const module = 'module' in dependency ? `${dependency.module ?? 'root'}: ` : '';
          console.log([`${module}${dependency.coordinate}`, dependency.version ?? 'managed', dependency.scope, ...(dependency.optional ? ['optional'] : [])].map(cleanText).join('\t'));
        }
      }
      return 0;
    }
    // Like npm workspaces, dependency commands change the module they run in, or the one named with -w; at the root, every module.
    const scopeOf = (selected: BuildPom) => selected === rootPom ? undefined : selected;
    if (command === 'outdated') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { ...workspace, json: { type: 'boolean' } } });
      if (positionals.length) throw new Error('Usage: jpm outdated [--json] [-w <module>]');
      const { updates, failures } = await findUpdates(pinnedVersions(build, scopeOf(selectPom(build, values.workspace, inside))));
      for (const [coordinate, error] of failures) console.error(`jpm: could not check ${cleanText(coordinate)}: ${errorMessage(error)}`);
      const rows = updates.map(({ coordinate, current, wanted, latest, location }) => ({ coordinate, current, wanted, latest, location }));
      if (values.json) console.log(JSON.stringify({ dependencies: rows, errors: Object.fromEntries([...failures].map(([key, error]) => [key, errorMessage(error)])) }, null, 2));
      else if (!rows.length) console.log(failures.size ? 'The other versions are up to date.' : 'All versions set in pom.xml are up to date.');
      else {
        console.log('Coordinate\tCurrent\tWanted\tLatest\tLocation');
        for (const row of rows) console.log([row.coordinate, row.current, row.wanted, row.latest, row.location].map(cleanText).join('\t'));
      }
      // Like npm outdated, exit with 1 when something is behind, so scripts can check.
      return rows.length || failures.size ? 1 : 0;
    }
    if (command === 'update') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { ...workspace, latest: { type: 'boolean' } } });
      const scope = scopeOf(selectPom(build, values.workspace, inside));
      const pins = pinnedVersions(build, scope);
      const selected = positionals.length ? [...new Set(positionals)].flatMap(value => {
        const { coordinate, dependency } = parseDependency(value);
        if (dependency.version) throw new Error(`jpm update picks the version; to set ${coordinate} to ${dependency.version}, run jpm add ${value}.`);
        const matches = pins.filter(pin => pin.coordinate === coordinate);
        if (matches.length) return matches;
        if (internal.has(coordinate)) throw new Error(`${coordinate} belongs to this Maven build and uses the project version.`);
        if (scope && pinnedVersions(reactor).some(pin => pin.coordinate === coordinate)) throw new Error(`${coordinate} is set outside ${scope.label}. Run jpm update ${coordinate} from the project root.`);
        const declared = (scope ? [scope] : reactor.poms).some(pom => pom.pom.dependencies.some(candidate => `${candidate.groupId}:${candidate.artifactId}` === coordinate));
        const bootParent = `${rootPom.pom.parent?.groupId}:${rootPom.pom.parent?.artifactId}` === springBootParent;
        throw new Error(!declared ? `${coordinate} is not a direct Java dependency.`
          : bootParent ? `Spring Boot manages the version of ${coordinate}. To update it, update Spring Boot: jpm update ${springBootParent}`
            : `The parent POM or an imported BOM manages the version of ${coordinate}; update that instead.`);
      }) : pins;
      const { updates, failures } = await findUpdates(selected);
      for (const [coordinate, error] of failures) {
        if (positionals.length) throw error;
        console.error(`jpm: could not check ${cleanText(coordinate)}: ${errorMessage(error)}`);
      }
      incompleteUpdate = failures.size > 0;
      const changes = updates.filter(update => update[values.latest ? 'latest' : 'wanted'] !== update.current);
      const majors = values.latest ? 0 : updates.filter(update => update.latest !== update.wanted).length;
      if (!changes.length) {
        if (majors) console.log(`${majors} ${majors === 1 ? 'version has' : 'versions have'} a newer major release; jpm update --latest moves to it.`);
        console.log(incompleteUpdate ? 'Some versions could not be checked.' : 'No eligible updates.');
        return failures.size ? 1 : 0;
      }
      // Check the JDK and the Maven Wrapper before changing any file.
      await selectJdk();
      await wrapperPath(root);
      // Libraries that share a property move together, to the lowest version chosen for any of them.
      const targetOf = (update: (typeof changes)[number]) => `${update.pin.pom.file}\0${JSON.stringify(update.pin.target)}`;
      const versions = new Map<string, string>();
      for (const update of changes) {
        const version = values.latest ? update.latest : update.wanted;
        const chosen = versions.get(targetOf(update));
        if (!chosen || compareVersions(version, chosen) < 0) versions.set(targetOf(update), version);
      }
      const edited = new Map<BuildPom, string>();
      const written = new Set<string>();
      for (const update of changes) {
        const pom = update.pin.pom;
        if (written.has(targetOf(update))) continue;
        written.add(targetOf(update));
        edited.set(pom, setVersion(edited.get(pom) ?? pom.xml, update.pin.target, versions.get(targetOf(update))!, pom.label));
      }
      for (const [pom, xml] of edited) await writePom(pom, xml);
      for (const update of changes) console.log(cleanText(`${update.coordinate} ${update.current} → ${versions.get(targetOf(update))} (${update.location})`));
      if (majors) console.log(`${majors} ${majors === 1 ? 'version has' : 'versions have'} a newer major release; jpm update --latest moves to it.`);
      updated = scope ?? rootPom;
      command = 'install';
      rest = [];
    }
    if (command === 'add') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { scope: { type: 'string' }, optional: { type: 'boolean' }, ...workspace } });
      if (positionals.length !== 1) throw new Error('Usage: jpm add <group:artifact[@version]> [--scope test] [--optional] [-w <module>]');
      const pom = selectPom(build, values.workspace, inside);
      const { coordinate, dependency } = parseDependency(positionals[0]);
      if (values.scope !== undefined && !isScope(values.scope)) throw new Error(`Unsupported Maven scope: ${values.scope}.`);
      const [groupId, artifactId] = coordinate.split(':');
      if (coordinate === `${pom.pom.groupId}:${pom.pom.artifactId}`) throw new Error(`${pom.path || 'The project'} cannot depend on itself.`);
      const module = internal.get(coordinate);
      const existing = pom.pom.dependencies.find(candidate => dependencyKey(candidate) === coordinate);
      // Check the JDK and the Maven Wrapper before changing any file.
      await selectJdk();
      await wrapperPath(root);
      const edits = new Map<BuildPom, string>();
      let version: string | undefined;
      if (module) {
        if (dependency.version) throw new Error(`Modules of this build share its version; add ${coordinate} without @version.`);
        version = existing?.version ?? (module.pom.version === pom.pom.version ? '${project.version}' : module.pom.version);
      } else if (dependency.version) {
        // A version set elsewhere stays there: in the property the dependency uses, or in dependencyManagement.
        // dependencyManagement applies from the module and the POMs of this build it inherits from.
        const managers = lineage(reactor, pom);
        const pin = existing?.version !== undefined
          ? pinnedVersions(build, pom).find(candidate => !candidate.managed && candidate.key === coordinate)
          : managers.flatMap(candidate => pinnedVersions(reactor, candidate)).find(candidate => candidate.managed && candidate.key === coordinate);
        if (pin) edits.set(pin.pom, setVersion(pin.pom.xml, pin.target, dependency.version, pin.pom.label));
        else version = dependency.version;
      } else if (!existing) {
        // Like npm, a bare name means the latest release, unless the parent POM already manages the version.
        if (!(await managedCoordinates(root, (await selectJdk()).env, pom.project)).has(coordinate)) {
          version = await latestRelease(coordinate);
          console.log(`${coordinate} is not managed by Spring Boot or another parent POM; using its latest release, ${version}.`);
        }
      }
      edits.set(pom, addDependency(edits.get(pom) ?? pom.xml, {
        groupId, artifactId, ...(version === undefined ? {} : { version }),
        ...(values.scope === undefined ? {} : { scope: values.scope }), ...(values.optional ? { optional: 'true' } : {}),
      }, pom.label));
      for (const [target, xml] of edits) await writePom(target, xml);
      console.log(`Added ${coordinate} to ${pom.label}. Resolving Java dependencies…`);
      added = coordinate;
      addedTo = pom;
      command = 'install';
      rest = [];
    }
    if (command === 'remove') {
      const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: workspace });
      if (positionals.length !== 1 || positionals[0].includes('@')) throw new Error('Usage: jpm remove <group:artifact> [-w <module>]');
      const pom = selectPom(build, values.workspace, inside);
      const { coordinate } = parseDependency(positionals[0]);
      if (!pom.pom.dependencies.some(candidate => dependencyKey(candidate) === coordinate)) {
        // An entry someone wrote into package.json was never installed; dropping it from the copy is all there is to do.
        if (compareMirror(manifest, build).differences.some(difference => difference.kind === '+' && difference.coordinate === coordinate && difference.label === pom.label)) {
          await refreshMirror(root, manifest, build, { quiet: true });
          console.log(`${coordinate} was only in package.json, not in ${pom.label}; removed it from package.json.`);
          return 0;
        }
        throw new Error(`${coordinate} is not a direct Java dependency of ${pom.label}.`);
      }
      await writePom(pom, removeDependency(pom.xml, coordinate, pom.label));
      await refreshMirror(root, manifest, await readBuild(root), { before: build });
      console.log(`Removed ${coordinate} from ${pom.label}.`);
      return 0;
    }
    if (command === 'install') {
      const before = build;
      if (added || updated) build = await readBuild(root);
      // A missing JDK stops jpm install before it rewrites anything.
      await selectJdk();
      await refreshMirror(root, manifest, build, { before });
    }
  }
  if (rest.length && rest[0] !== '--') throw new Error('Pass Maven arguments after --, for example jpm build -- -DskipTests.');
  const forwarded = rest.slice(1);
  const { env } = await selectJdk();
  // As in npm workspaces, a command run inside a module applies to that module (and builds what it needs).
  const modules = build?.modules ?? [];
  const selected = added || updated ? (addedTo ?? updated)!.path : undefined;
  const module = selected !== undefined ? modules.find(candidate => candidate.path === selected) : modules.filter(candidate => inside(candidate.path)).sort((a, b) => b.path.length - a.path.length)[0];
  if (command === 'dev') {
    const models = modules.length ? await applicationModels(root, modules, env, forwarded) : undefined;
    const apps = models ? [...models.keys()] : [];
    const app = !modules.length ? undefined : module ? module : apps.length === 1 ? apps[0] : undefined;
    if (modules.length && !app) throw new Error(apps.length ? `Several modules are Spring Boot applications (${apps.map(candidate => candidate.path).join(', ')}). Run jpm dev in one of them, for example cd ${apps[0].path} && jpm dev.` : 'No application module uses spring-boot-maven-plugin, so jpm dev cannot tell which application to start.');
    if (app && !apps.includes(app)) throw new Error(`${app.path} does not use spring-boot-maven-plugin, so it is not an application jpm dev can start.${apps.length ? ` Run jpm dev in ${apps.map(candidate => candidate.path).join(' or ')}.` : ''}`);
    const devtools = app && models ? modelDeclaresDependency(models.get(app), 'org.springframework.boot', 'spring-boot-devtools')
      : declaresDependency(build!.poms[0].xml, 'org.springframework.boot', 'spring-boot-devtools');
    if (!devtools) console.error(`jpm: ${app ? `${app.path}/` : ''}pom.xml does not declare spring-boot-devtools, so the app will not restart after edits. Add it with jpm add org.springframework.boot:spring-boot-devtools --optional${app ? ` -w ${app.path}` : ''}.`);
    return runDev(root, { env, args: forwarded, module: app && { path: app.path, others: modules.filter(candidate => candidate !== app).map(candidate => candidate.path) } });
  }
  const goal = mavenGoals[command];
  if (!goal) throw new Error(`Unknown Maven command: ${command}.`);
  let code;
  try { code = await runMaven(root, [...(module ? ['-pl', module.path, '-am'] : []), goal, ...forwarded], { env }); }
  finally {
    if (added && code !== 0) console.error(`jpm: ${added} remains in ${addedTo!.label} and package.json, but dependency resolution did not complete. Fix the Maven error and retry jpm install, or remove it with jpm remove ${added}${addedTo!.path ? ` -w ${addedTo!.path}` : ''}.`);
    if (updated && code !== 0) console.error('jpm: the updated versions remain in pom.xml and package.json, but dependency resolution did not complete. Fix the Maven error and retry jpm install.');
  }
  if (command === 'build' && code) console.error('jpm: if the tests failed, jpm build -- -DskipTests packages without running them.');
  return code || (incompleteUpdate ? 1 : 0);
}

export async function entry(args: string[]) {
  try { process.exitCode = await main(args); }
  catch (error) {
    if (error instanceof PromptCancelled) {
      console.error('jpm: Cancelled.');
      process.exitCode = error.exitCode;
      return;
    }
    console.error(`jpm: ${errorMessage(error)}`);
    process.exitCode = 1;
  }
}

import { errorCode, errorMessage } from './validation.js';
import { constants } from 'node:fs';
import { access, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { readJavaConfig } from './config.js';
import { resolveJdk, shellSwitchCommand } from './jdk.js';
import { findProject, inspectPom, isManual } from './project.js';
import { readModules } from './init.js';

interface DoctorOptions {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  platform?: string;
  nodeVersion?: string;
}
export interface DoctorCheck {
  name: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
  action?: string;
}

async function pathJava(env: NodeJS.ProcessEnv, cwd: string) {
  for (const directory of (env.PATH ?? '').split(path.delimiter)) {
    const file = path.resolve(cwd, directory, process.platform === 'win32' ? 'java.exe' : 'java');
    try {
      if (!(await stat(file)).isFile()) continue;
      await access(file, constants.X_OK);
      return realpath(file);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(errorCode(error))) throw error;
    }
  }
  return undefined;
}

export async function inspectDoctor(cwd: string, options: DoctorOptions = {}) {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? homedir();
  const platform = options.platform ?? process.platform;
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  const checks: DoctorCheck[] = [];
  const add = (name: string, status: DoctorCheck['status'], detail: string, action?: string) => checks.push({ name, status, detail, ...(action ? { action } : {}) });

  const nodeMajor = Number(String(nodeVersion).replace(/^v/, '').split('.')[0]);
  add('Node.js', nodeMajor >= 22 ? 'ok' : 'error', String(nodeVersion), nodeMajor >= 22 ? undefined : 'Install Node.js 22 or newer.');
  const supportedPlatform = ['darwin', 'linux', 'win32'].includes(platform);
  add('Platform', supportedPlatform ? 'ok' : 'error', platform, supportedPlatform ? undefined : 'Run jpm on Windows, macOS or Linux.');

  // Outside a project, only the environment is checked; project files are not expected.
  // Like other commands, doctor inspects the project that contains cwd.
  let inProject = true;
  let manifest;
  try {
    const found = await findProject(cwd);
    if (!found) {
      inProject = false;
      add('Project', 'warn', `No jpm project in ${path.resolve(cwd)}.`, 'Create one with jpm create my-app, or run jpm doctor in a project directory.');
    } else {
      ({ root: cwd, manifest } = found);
      add('Project', 'ok', `${isManual(manifest) ? path.basename(cwd) : `${manifest.java.groupId}:${manifest.java.artifactId}`} (${cwd})`);
    }
  } catch (error) {
    add('Project', 'error', errorMessage(error), 'Run jpm doctor from the project root and correct its package.json.');
  }

  let configuration;
  try {
    configuration = await readJavaConfig(cwd, { homeDir, fallbackVersion: manifest?.java.version });
    if (configuration.version) add('Java configuration', 'ok', `JDK ${configuration.version}, selected by ${configuration.source}.`);
    else if (!inProject) add('Java configuration', 'warn', 'No JDK is selected outside a project.', 'Projects select one with jpm jdk use <major>; jpm jdk lists the JDKs already installed.');
    else add('Java configuration', 'error', 'No Java version is configured.', 'Use jpm jdk use <major>, or set java=<major> in .jpmrc.');
  } catch (error) {
    add('Java configuration', 'error', errorMessage(error), 'Correct the reported .jpmrc configuration.');
  }

  if (manifest && configuration?.version) {
    const compatible = Number(configuration.version) >= Number(manifest.java.version);
    const requirement = isManual(manifest) ? 'Build JDK' : 'Compile target';
    add(requirement, compatible ? 'ok' : 'error', isManual(manifest) ? `JDK ${manifest.java.version} or newer, JDK ${configuration.version} selected.` : `Java ${manifest.java.version} target, JDK ${configuration.version} selected.`,
      compatible ? undefined : `Run jpm jdk use ${manifest.java.version} (or a newer JDK).`);
  }

  if (configuration?.version && supportedPlatform) {
    let jdk;
    try {
      jdk = await resolveJdk(configuration.version, { env, homeDir, platform });
      add('JDK', 'ok', `Java ${jdk.version}: ${jdk.home}`);
    } catch (error) {
      add('JDK', 'error', errorMessage(error), `Run jpm jdk install ${configuration.version}, or set JAVA_HOME to that installed JDK.`);
    }
    if (jdk) {
      try {
        const terminalHome = env.JAVA_HOME ? await realpath(env.JAVA_HOME).catch(() => env.JAVA_HOME) : undefined;
        const executable = await pathJava(env, cwd);
        const selectedExecutable = await realpath(path.join(jdk.home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'));
        const matches = terminalHome === jdk.home && executable === selectedExecutable;
        add('Shell environment', matches ? 'ok' : 'warn', matches
          ? 'JAVA_HOME and PATH select the same JDK as jpm.'
          : `jpm uses ${jdk.home}; JAVA_HOME is ${env.JAVA_HOME ?? 'unset'} and PATH Java is ${executable ?? 'not found'}.`,
        matches ? undefined : 'To switch this terminal too, run: ' + shellSwitchCommand());
      } catch (error) {
        add('Shell environment', 'warn', `Could not inspect the shell environment: ${errorMessage(error)}`, 'Review JAVA_HOME and PATH, then rerun jpm doctor.');
      }
    }
  }

  if (!inProject) return { ok: checks.every(check => check.status !== 'error'), project: false, checks };

  const wrapperProblems = [];
  const wrapperName = platform === 'win32' ? 'mvnw.cmd' : 'mvnw';
  const wrapper = path.join(cwd, wrapperName);
  try {
    if (!(await stat(wrapper)).isFile()) throw new Error('not a file');
    await access(wrapper, constants.X_OK);
  } catch (error) {
    wrapperProblems.push(errorCode(error) === 'ENOENT' ? `${wrapperName} is missing` : `${wrapperName} is not an executable file`);
  }
  const wrapperProperties = path.join(cwd, '.mvn', 'wrapper', 'maven-wrapper.properties');
  try {
    const properties = await readFile(wrapperProperties, 'utf8');
    if (!/^\s*distributionUrl\s*=\s*\S+/m.test(properties)) wrapperProblems.push('maven-wrapper.properties has no distributionUrl');
  } catch (error) {
    wrapperProblems.push(errorCode(error) === 'ENOENT' ? 'maven-wrapper.properties is missing' : `Cannot read maven-wrapper.properties: ${errorMessage(error)}`);
  }
  add('Maven Wrapper', wrapperProblems.length ? 'error' : 'ok', wrapperProblems.length ? wrapperProblems.join('; ') : `${wrapperName} and its distribution configuration are present.`,
    wrapperProblems.length ? (platform === 'win32' ? 'Restore mvnw.cmd and .mvn/wrapper/maven-wrapper.properties.' : 'Restore the project Maven Wrapper files; if mvnw exists, make it executable with chmod +x mvnw.') : undefined);

  if (manifest && isManual(manifest)) {
    try {
      const present = await stat(path.join(cwd, 'pom.xml')).then(info => info.isFile(), error => { if (errorCode(error) === 'ENOENT') return false; throw error; });
      const modules = present ? await readModules(cwd) : [];
      add('POM', present ? 'ok' : 'error', present ? `pom.xml${modules.length ? ` and ${modules.length} module POM${modules.length === 1 ? '' : 's'} (${modules.map(module => module.path).join(', ')}) are` : ' is'} maintained by hand; jpm does not change ${modules.length ? 'them' : 'it'}.` : 'pom.xml is missing.', present ? undefined : 'Restore pom.xml from version control.');
    } catch (error) {
      add('POM', 'error', errorMessage(error), 'Check access to pom.xml.');
    }
  } else if (manifest) {
    try {
      const pom = await inspectPom(cwd, manifest);
      const modules = Object.keys(manifest.java.modules ?? {}).length;
      if (pom.status === 'current') add('POM', 'ok', modules ? `pom.xml and ${modules} module POM${modules === 1 ? '' : 's'} match package.json.` : 'pom.xml matches package.json.');
      else if (pom.status === 'missing' || pom.status === 'stale') add('POM', 'error', pom.status === 'missing' ? `${pom.file} is missing.` : `${pom.file} is out of date with package.json.`, 'Run jpm sync.');
      else add('POM', 'error', pom.detail ?? `${pom.file} contains manual or unmanaged changes.`, `Back up and review ${pom.file} before removing it and running jpm sync.`);
    } catch (error) {
      add('POM', 'error', errorMessage(error), 'Check access to pom.xml and review the project configuration.');
    }
  } else add('POM', 'warn', 'POM comparison requires a valid project manifest.', 'Correct package.json, then rerun jpm doctor.');

  return { ok: checks.every(check => check.status !== 'error'), project: true, checks };
}

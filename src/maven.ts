import { errorCode } from './validation.js';
import { spawnSync, spawn, type StdioOptions } from 'node:child_process';
import { access, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { constants as osConstants, networkInterfaces } from 'node:os';
import { stripVTControlCharacters } from 'node:util';
import { color } from './terminal.js';
import { setTimeout as delay } from 'node:timers/promises';

interface MavenOptions {
  env?: NodeJS.ProcessEnv;
  stdio?: StdioOptions;
  signal?: AbortSignal;
  args?: string[];
  /** Called with each line Maven and the app print to stdout, which then goes through jpm. */
  onLine?: (line: string) => void;
}

/** Pass a piped stream on to the terminal and report it line by line. */
function forwardLines(stream: NodeJS.ReadableStream, target: NodeJS.WritableStream, onLine?: (line: string) => void) {
  stream.pipe(target, { end: false });
  if (!onLine) return;
  let pending = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) onLine(line.replace(/\r$/, ''));
  });
}

// Output through a pipe is not a console, so Spring and Maven would drop their colors.
function keepColors(env: NodeJS.ProcessEnv, args: string[]): [NodeJS.ProcessEnv, string[]] {
  if (!process.stdout.isTTY || 'NO_COLOR' in env) return [env, args];
  return [
    env.SPRING_OUTPUT_ANSI_ENABLED === undefined ? { ...env, SPRING_OUTPUT_ANSI_ENABLED: 'always' } : env,
    args.some(arg => arg.startsWith('-Dstyle.color=')) ? args : ['-Dstyle.color=always', ...args],
  ];
}

const signalCode = (signal: NodeJS.Signals | null) => signal && osConstants.signals[signal] ? 128 + osConstants.signals[signal] : 1;

export async function wrapperPath(cwd: string) {
  const name = process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw';
  const wrapper = path.join(cwd, name);
  try {
    if (!(await stat(wrapper)).isFile()) throw new Error('not a file');
    await access(wrapper, constants.X_OK);
  }
  catch { throw new Error(`Maven Wrapper is missing or not executable. Run this command in a jpm project containing ./${name}.`); }
  return wrapper;
}

function spawnMaven(wrapper: string, cwd: string, args: string[], options: MavenOptions) {
  if (process.platform === 'win32') return spawnWindowsMaven(cwd, args, options);
  const tap = options.onLine && (options.stdio === undefined || options.stdio === 'inherit');
  const [env, colored] = tap ? keepColors(options.env ?? process.env, args) : [options.env ?? process.env, args];
  const child = spawn(wrapper, colored, {
    cwd, env, stdio: tap ? ['inherit', 'pipe', 'inherit'] : options.stdio ?? 'inherit', detached: true,
  });
  if (tap && child.stdout) forwardLines(child.stdout, process.stdout, options.onLine);
  let requestedSignal: NodeJS.Signals | undefined;
  let forceTimer: NodeJS.Timeout | undefined;
  const kill = (signal: NodeJS.Signals) => {
    if (!child.pid) return;
    try { process.kill(-child.pid, signal); }
    catch (error) {
      if (errorCode(error) === 'ESRCH') return;
      if (errorCode(error) === 'EPERM' && (child.exitCode !== null || child.signalCode !== null)) return;
      throw error;
    }
  };
  const alive = () => {
    if (!child.pid) return false;
    try { process.kill(-child.pid, 0); return true; }
    catch (error) {
      if (errorCode(error) === 'ESRCH') return false;
      if (errorCode(error) === 'EPERM' && (child.exitCode !== null || child.signalCode !== null)) return false;
      throw error;
    }
  };
  // A forked Spring JVM can outlive Maven and hold the output pipe, so reap the group when Maven exits, not when the pipe closes.
  const closed = new Promise(resolve => child.once('close', resolve));
  const done = new Promise<number>((resolve, reject) => {
    child.once('error', (error) => { clearTimeout(forceTimer); reject(error); });
    child.once('exit', async (code, signal) => {
      clearTimeout(forceTimer);
      try {
        // Maven can fork a Spring process; reap the whole group before returning.
        if (alive()) {
          kill(requestedSignal ?? 'SIGTERM');
          const deadline = Date.now() + 2000;
          while (alive() && Date.now() < deadline) await delay(50);
          if (alive()) kill('SIGKILL');
        }
        // Let the last output through; a process that left the group may still hold the pipe.
        await Promise.race([closed, delay(500)]);
        resolve(requestedSignal ? signalCode(requestedSignal) : code ?? signalCode(signal));
      } catch (error) { reject(error); }
    });
  });
  return { done, stop(signal: NodeJS.Signals = 'SIGTERM') {
    requestedSignal ??= signal;
    kill(signal);
    forceTimer ??= setTimeout(() => kill('SIGKILL'), 2000);
  } };
}

// A batch wrapper needs cmd.exe. Keep the wrapper path relative to cwd (which can
// contain spaces) and keep user arguments out of cmd expansion and control syntax.
function spawnWindowsMaven(cwd: string, requested: string[], options: MavenOptions) {
  const forwardOutput = options.stdio === undefined || options.stdio === 'inherit';
  const [env, args] = forwardOutput && options.onLine ? keepColors(options.env ?? process.env, requested) : [options.env ?? process.env, requested];
  // The generated wrapper interpolates its directory into a PowerShell literal.
  if (/['%!"\r\n]/.test(cwd)) throw new Error('The Windows Maven Wrapper needs a project path without quotes, percent or exclamation marks.');
  if (args.some(arg => /[\x00-\x1f"%!&|<>^()]/.test(arg))) {
    throw new Error('Maven arguments on Windows cannot contain cmd.exe control characters.');
  }
  const system = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  const command = ['.\\mvnw.cmd', ...args.map(arg => `"${arg}"`)].join(' ');
  // Detaching cmd.exe loses output from its JVM grandchildren on Windows.
  // Pipe Maven output through jpm so it works with both a terminal and redirects.
  const child = spawn(path.join(system, 'cmd.exe'), ['/d', '/v:off', '/s', '/c', `"${command}"`], {
    cwd, env, stdio: forwardOutput ? ['inherit', 'pipe', 'pipe'] : options.stdio,
    windowsHide: true, windowsVerbatimArguments: true,
  });
  if (forwardOutput) {
    if (child.stdout) forwardLines(child.stdout, process.stdout, options.onLine);
    child.stderr?.pipe(process.stderr, { end: false });
  }
  let requestedSignal: NodeJS.Signals | undefined;
  const done = new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => resolve(requestedSignal ? signalCode(requestedSignal) : code ?? 1));
  });
  return { done, stop(signal: NodeJS.Signals = 'SIGTERM') {
    if (!child.pid || child.exitCode !== null || child.signalCode || requestedSignal) return;
    requestedSignal = signal;
    // The wrapper starts Maven, which can start another JVM for Spring Boot.
    const result = spawnSync(path.join(system, 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
    if (result.error) throw result.error;
  } };
}

function listenForStop(stop: (signal: NodeJS.Signals) => void, signal?: AbortSignal) {
  const onInt = () => stop('SIGINT');
  const onTerm = () => stop('SIGTERM');
  const onAbort = () => stop('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) onAbort();
  return () => {
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
    signal?.removeEventListener('abort', onAbort);
  };
}

export async function runMaven(cwd: string, args: string[], options: MavenOptions = {}) {
  const wrapper = await wrapperPath(cwd);
  if (options.signal?.aborted) return 143;
  const job = spawnMaven(wrapper, cwd, args, options);
  const unlisten = listenForStop((signal) => job.stop(signal), options.signal);
  try { return await job.done; }
  finally { unlisten(); }
}

async function sourceSnapshot(root: string): Promise<Map<string, string>> {
  let entries;
  try { entries = await readdir(root, { recursive: true, withFileTypes: true }); }
  catch (error) { if (errorCode(error) === 'ENOENT') return new Map(); throw error; }
  const snapshot = new Map<string, string>();
  await Promise.all(entries.filter((entry) => entry.isFile()).map(async (entry) => {
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(root, file).replaceAll('\\', '/');
    if (!relative.endsWith('.java') && !relative.startsWith('resources/')) return;
    try {
      const info = await stat(file, { bigint: true });
      snapshot.set(relative, `${info.mtimeNs}:${info.size}`);
    } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
  }));
  return snapshot;
}

/**
 * Like Vite, say where the app listens once it has started: Spring Boot logs each web server's port,
 * then "Started <Application> in N seconds". Restarts, by DevTools or after a module rebuild, get one line.
 */
function readyAnnouncer(began: number) {
  let urls: string[] = [];
  let announced = false;
  const announce = (raw: string) => {
    const line = stripVTControlCharacters(raw);
    // Tomcat started on port 8080 (http) with context path '/api'; ports 8080 (http), 8443 (https); Netty started on port(s): 8080.
    const server = /\b(?:Tomcat|Jetty|Netty|Undertow) started on ports?(?:\(s\))?:? ((?:\d+(?: \([^)]*\))?(?:, )?)+)(?: with context path '([^']*)')?/.exec(line);
    if (server) {
      const context = (server[2] ?? '').replace(/^\/?/, '/').replace(/\/?$/, '/');
      // A port without a protocol is plain HTTP, as Netty logs it.
      for (const [, port, scheme] of server[1].matchAll(/(\d+)(?: \((https?)[^)]*\))?/g)) urls.push(`${scheme ?? 'http'}://localhost:${port}${context}`);
      return;
    }
    const started = /\bStarted \S+ in ([\d.]+) seconds/.exec(line);
    if (!started || !urls.length) return;
    const link = (url: string) => color(url, 'blue');
    if (announced) console.log(`\n  ➜  Restarted in ${started[1]} s · ${urls.map(link).join(' · ')}\n`);
    else {
      const [main, ...others] = urls;
      // Spring Boot listens on every interface unless server.address says otherwise.
      const network = Object.values(networkInterfaces()).flat().filter(address => address?.family === 'IPv4' && !address.internal)
        .map(address => main.replace('localhost', address!.address));
      console.log([
        '', `  ${color('jpm dev', 'blue')}  ready in ${((Date.now() - began) / 1000).toFixed(1)} s`, '',
        `  ➜  Local:   ${link(main)}`,
        ...others.map(url => `  ➜  Also:    ${link(url)}`),
        ...network.map(url => `  ➜  Network: ${link(url)}`),
        '',
      ].join('\n'));
      announced = true;
    }
    urls = [];
  };
  // A new app process starts with no addresses; one stopped before it started leaves none behind.
  return Object.assign(announce, { launch() { urls = []; } });
}

/** The Spring Boot module of a multi-module build, and the other modules whose sources it watches; paths are relative to the root. */
export interface DevModule { path: string; others: string[] }

export async function runDev(cwd: string, options: MavenOptions & { module?: DevModule } = {}) {
  const wrapper = await wrapperPath(cwd);
  if (options.signal?.aborted) return 143;
  const { module } = options;
  const extra = options.args ?? [];
  const base = module ? path.join(cwd, module.path) : cwd;
  const select = module ? ['-pl', module.path] : [];
  // Maven 3 cannot run one module of a build against its siblings' classes, so the
  // other modules reach the app as installed JARs and are reinstalled when they change.
  const install = module ? ['install', '-DskipTests', ...extra] : undefined;
  const libraries = module ? module.others.map(other => path.join(cwd, other, 'src', 'main')) : [];
  const sources = path.join(base, 'src', 'main');
  try { await access(sources); }
  catch { throw new Error(`Cannot watch this project: ${module ? `${module.path}/` : ''}src/main is missing.`); }
  const classes = path.join(base, 'target', 'classes');
  const backup = path.join(base, 'target', '.jpm-classes-backup');
  const trigger = path.join(classes, '.jpm-reload');

  const jobs = new Set<ReturnType<typeof spawnMaven>>();
  const ready = readyAnnouncer(Date.now());
  const start = (args: string[], onLine?: (line: string) => void): ReturnType<typeof spawnMaven> => {
    // A stop can arrive while a rebuild awaits; nothing starts after it.
    if (stopped) return { done: Promise.resolve(signalCode(stopSignal)), stop() {} };
    const job = spawnMaven(wrapper, cwd, args, {
      ...options, onLine, env: { ...(options.env ?? process.env), SPRING_DEVTOOLS_RESTART_TRIGGER_FILE: '.jpm-reload' },
    });
    jobs.add(job);
    job.done.then(() => jobs.delete(job), () => jobs.delete(job));
    return job;
  };
  const librarySnapshot = async () => new Map((await Promise.all(libraries.map(async (root, index) =>
    [...await sourceSnapshot(root)].map(([file, value]) => [`${index}/${file}`, value] as const)))).flat());
  let stopped = false;
  let stopSignal: NodeJS.Signals = 'SIGTERM';
  let dirty = false;
  let clean = false;
  let rebuild = false;
  let cleanReactor = false;
  // The app is stopped for a module rebuild that has not succeeded yet.
  let down = false;
  let wake: (() => void) | undefined;
  let timer: NodeJS.Timeout | undefined;
  let compiling: Promise<void> | undefined;
  let fatalError: unknown;
  let poller: NodeJS.Timeout | undefined;
  let app: ReturnType<typeof spawnMaven> | undefined;
  const stop = (signal: NodeJS.Signals = 'SIGTERM') => {
    if (!stopped) stopSignal = signal;
    stopped = true;
    clearTimeout(timer);
    clearInterval(poller);
    for (const job of jobs) job.stop(signal);
    wake?.();
  };
  const compile = async () => {
    while ((dirty || rebuild) && !stopped) {
      if (rebuild && install && app) {
        rebuild = false;
        dirty = false;
        down = true;
        app.stop();
        await app.done;
        if (clean) {
          clean = false;
          await rm(classes, { recursive: true, force: true });
        }
        const needsCleanReactor = cleanReactor;
        const goals = needsCleanReactor ? ['clean', ...install] : install;
        cleanReactor = false;
        const code = await start([...select, '-am', ...goals]).done;
        if (stopped) break;
        if (code === 0) {
          await mkdir(classes, { recursive: true });
          await writeFile(trigger, `${Date.now()}\n`);
          ready.launch();
          app = start([...select, 'spring-boot:run', ...extra], ready);
          down = false;
          wake?.();
        } else {
          cleanReactor ||= needsCleanReactor;
          console.error('jpm: building the modules failed; fix the source and save again to retry.');
        }
        continue;
      }
      dirty = false;
      const needsClean = clean;
      clean = false;
      if (needsClean) {
        // Renames/deletions must not leave removed classes or resources in the build.
        await rm(backup, { recursive: true, force: true });
        await cp(classes, backup, { recursive: true, preserveTimestamps: true });
        await rm(classes, { recursive: true, force: true });
        await mkdir(classes, { recursive: true });
        await cp(path.join(backup, '.jpm-reload'), trigger, { preserveTimestamps: true });
      }
      const code = await start([...select, 'compile', ...extra]).done;
      if (needsClean && code !== 0) {
        clean = true;
        await rm(classes, { recursive: true, force: true });
        await cp(backup, classes, { recursive: true, preserveTimestamps: true });
      }
      if (needsClean) await rm(backup, { recursive: true, force: true });
      if (stopped) break;
      if (code === 0) {
        await writeFile(trigger, `${Date.now()}\n`);
      } else {
        console.error('jpm: compilation failed; fix the source and save again to retry.');
      }
    }
  };
  const schedule = (needsClean: boolean, modules = false) => {
    if (stopped) return;
    dirty = true;
    clean ||= needsClean;
    // While the app is down, any save retries the module build.
    rebuild ||= modules || down;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (compiling || stopped) return;
      compiling = compile().catch((error) => { fatalError = error; stop(); }).finally(() => { compiling = undefined; });
    }, 200);
  };
  const unlisten = listenForStop(stop, options.signal);
  try {
    // Snapshot first, so edits saved while the first build runs still trigger a rebuild.
    let previous = await sourceSnapshot(sources);
    let previousLibraries = await librarySnapshot();
    if (install) {
      const code = await start([...select, '-am', ...install]).done;
      if (stopped) return code;
      if (code !== 0) {
        console.error('jpm: building the modules failed; see the Maven error above.');
        return code;
      }
    }
    await mkdir(classes, { recursive: true });
    await writeFile(trigger, 'jpm dev started\n');
    if (stopped) return signalCode(stopSignal);
    app = start([...select, 'spring-boot:run', ...extra], ready);
    let polling = false;
    // Polling is portable and handles atomic editor saves without native watcher limits.
    poller = setInterval(async () => {
      if (polling || stopped) return;
      polling = true;
      try {
        const next = await sourceSnapshot(sources);
        const removed = [...previous.keys()].some((file) => !next.has(file));
        const added = [...next.keys()].some((file) => !previous.has(file));
        const changed = [...next].some(([file, value]) => previous.get(file) !== value);
        const nextLibraries = await librarySnapshot();
        const modules = nextLibraries.size !== previousLibraries.size || [...nextLibraries].some(([file, value]) => previousLibraries.get(file) !== value);
        if (modules && [...previousLibraries.keys()].some(file => !nextLibraries.has(file))) cleanReactor = true;
        if (removed || changed || modules) schedule(removed || added, modules);
        previous = next;
        previousLibraries = nextLibraries;
      } catch (error) { fatalError = error; stop(); }
      finally { polling = false; }
    }, 300);
    for (;;) {
      const current: ReturnType<typeof spawnMaven> = app;
      const code = await current.done;
      await compiling;
      if (fatalError) throw fatalError;
      if (stopped) return down || app !== current ? signalCode(stopSignal) : code;
      if (app !== current) continue;
      if (down) {
        await new Promise<void>(resolve => { wake = resolve; });
        if (stopped) return signalCode(stopSignal);
        continue;
      }
      // A web app runs until it is stopped. Maven reports success when the app fails to start, for example on a busy port.
      if (code === 0) {
        console.error('jpm: The Spring application stopped on its own. See the error above. If port 8080 is busy, run jpm dev -- -Dspring-boot.run.arguments=--server.port=8081.');
        return 1;
      }
      return code;
    }
  } finally {
    stop();
    unlisten();
    await Promise.allSettled([...jobs].map((job) => job.done));
    await compiling;
  }
}

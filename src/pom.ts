import { errorCode, isRecord } from './validation.js';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { within } from './project.js';

const parser = new XMLParser({ parseTagValue: false, ignoreAttributes: true });
// Every element as an array, so an edit's expected effect on the model can be stated without special cases.
const listParser = new XMLParser({ parseTagValue: false, ignoreAttributes: true, isArray: () => true });
const records = (value: unknown) => [value].flat().filter(isRecord);
const field = (value: unknown, key: string) => isRecord(value) ? value[key] : undefined;

function checkXml(xml: string, name: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error(`${name} is not valid XML.`);
}

export function parsePom(xml: string, name: string) {
  checkXml(xml, name);
  const project = field(parser.parse(xml), 'project');
  if (!isRecord(project)) throw new Error(`${name} has no <project> element.`);
  return project;
}

/** Whether the POM's own dependencies (not dependencyManagement, plugins or profiles) include the coordinate. */
export function declaresDependency(xml: string, groupId: string, artifactId: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) return false;
  return modelDeclaresDependency(field(parser.parse(xml), 'project'), groupId, artifactId);
}

export function modelDeclaresDependency(project: unknown, groupId: string, artifactId: string) {
  const dependencies = field(field(project, 'dependencies'), 'dependency');
  // spring-boot:run leaves test-scoped dependencies off the classpath.
  return records(dependencies).some(dependency => dependency.groupId === groupId && dependency.artifactId === artifactId && dependency.scope !== 'test');
}

export const plugins = (project: Record<string, unknown>) => records(field(field(project.build, 'plugins'), 'plugin'));

export interface MavenModule {
  /** Directory relative to the build root, with / separators, as Maven's -pl accepts it. */
  path: string;
  /** Builds a Spring Boot application (declares spring-boot-maven-plugin). */
  boot: boolean;
  /** Absolute path of its POM. */
  file: string;
  xml: string;
  project: Record<string, unknown>;
  /** Properties inherited from the aggregating POMs, overridden by its own. */
  properties: Record<string, unknown>;
}

/** The modules of the Maven build rooted at root, depth-first; empty for a single-module project. */
export async function readModules(root: string, project?: Record<string, unknown>): Promise<MavenModule[]> {
  project ??= parsePom(await readFile(path.join(root, 'pom.xml'), 'utf8'), 'pom.xml');
  const real = await realpath(root);
  const found: MavenModule[] = [];
  const visit = async (directory: string, parent: Record<string, unknown>, properties: Record<string, unknown>, depth: number) => {
    for (const name of [field(parent.modules, 'module')].flat()) {
      if (typeof name !== 'string' || !name.trim()) continue;
      const file = path.resolve(directory, name.trim().endsWith('.xml') ? name.trim() : path.join(name.trim(), 'pom.xml'));
      const relative = path.relative(root, path.dirname(file)).split(path.sep).join('/');
      const outside = new Error(`Module ${name.trim()} is outside the project directory or reached through a symlink, which jpm does not support.`);
      if (!relative || !within(root, path.dirname(file))) throw outside;
      if (found.some(module => module.path === relative)) continue;
      if (depth > 8) throw new Error(`Modules are nested too deeply at ${relative}.`);
      let xml;
      try {
        // A symlinked module directory could lead jpm to edit a POM elsewhere, or one POM twice.
        if (await realpath(path.dirname(file)) !== path.join(real, relative)) throw outside;
        xml = await readFile(file, 'utf8');
      } catch (error) {
        if (errorCode(error) === 'ENOENT') throw new Error(`Module ${relative} has no ${path.basename(file)}.`);
        throw error;
      }
      const module = parsePom(xml, `${relative}/${path.basename(file)}`);
      // Listing a module does not make it a child: only a module whose parent is this POM inherits its properties.
      const coordinates = (model: Record<string, unknown>) => [model.groupId ?? field(model.parent, 'groupId'), model.artifactId, model.version ?? field(model.parent, 'version')];
      const child = isDeepStrictEqual(isRecord(module.parent) ? [module.parent.groupId, module.parent.artifactId, module.parent.version] : [], coordinates(parent));
      const merged = { ...(child ? properties : {}), ...(isRecord(module.properties) ? module.properties : {}) };
      found.push({ path: relative, file, boot: plugins(module).some(plugin => plugin.artifactId === 'spring-boot-maven-plugin'), xml, project: module, properties: merged });
      await visit(path.dirname(file), module, merged, depth + 1);
    }
  };
  await visit(root, project, isRecord(project.properties) ? project.properties : {}, 0);
  return found;
}

/** An element of the POM text, by offsets: start <name …> openEnd … closeStart </name> end. */
interface Element { name: string; start: number; openEnd: number; closeStart: number; end: number; children: Element[] }

/** Offsets of the elements in xml. Comments, CDATA and processing instructions are skipped, so edits never land inside them. */
function scan(xml: string, name = 'pom.xml'): Element {
  checkXml(xml, name);
  const stack: Element[] = [];
  let root: Element | undefined;
  const after = (token: string, from: number) => {
    const index = xml.indexOf(token, from);
    if (index < 0) throw new Error(`${name} is not valid XML.`);
    return index + token.length;
  };
  for (let index = xml.indexOf('<'); index >= 0; index = xml.indexOf('<', index)) {
    if (xml.startsWith('<!--', index)) index = after('-->', index + 4);
    else if (xml.startsWith('<![CDATA[', index)) index = after(']]>', index);
    else if (xml.startsWith('<?', index)) index = after('?>', index);
    else if (xml.startsWith('</', index)) {
      const end = after('>', index);
      const element = stack.pop();
      if (!element || xml.slice(index + 2, end - 1).trim() !== element.name) throw new Error(`${name} is not valid XML.`);
      element.closeStart = index;
      element.end = end;
      index = end;
    } else {
      // Attribute values may contain >.
      let end = index + 1;
      for (let quote = ''; end < xml.length && (quote || xml[end] !== '>'); end++) {
        if (quote) { if (xml[end] === quote) quote = ''; } else if (xml[end] === '"' || xml[end] === "'") quote = xml[end];
      }
      const element: Element = { name: /^[^\s/>]+/.exec(xml.slice(index + 1))?.[0] ?? '', start: index, openEnd: end + 1, closeStart: -1, end: -1, children: [] };
      if (stack.length) stack.at(-1)!.children.push(element);
      else root ??= element;
      if (xml[end - 1] === '/') element.closeStart = element.end = end + 1;
      else stack.push(element);
      index = end + 1;
    }
  }
  if (!root || root.name !== 'project') throw new Error(`${name} has no <project> element.`);
  return root;
}

const child = (element: Element | undefined, name: string) => element?.children.find(candidate => candidate.name === name);
const entities: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const codePoint = (value: number, match: string) => value <= 0x10ffff ? String.fromCodePoint(value) : match;
function text(xml: string, element: Element | undefined) {
  if (!element) return undefined;
  return xml.slice(element.openEnd, element.closeStart)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, cdata: string | undefined, entity: string | undefined) =>
      cdata ?? (entity?.startsWith('#') ? codePoint(Number(entity.replace(/^#x/i, '0x').replace(/^#/, '')), match) : entities[entity ?? ''] ?? match))
    .trim();
}
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A dependency as the POM declares it. */
export interface PomDependency { groupId: string; artifactId: string; version?: string; scope?: string; optional?: string; type?: string; classifier?: string }
const fields = ['groupId', 'artifactId', 'version', 'type', 'classifier', 'scope', 'optional'] as const;

/** group:artifact, with type and classifier when they are not the plain JAR, as in Maven's group:artifact[:type[:classifier]]. */
export const dependencyKey = (dependency: PomDependency) =>
  [dependency.groupId, dependency.artifactId, ...(dependency.classifier ? [dependency.type ?? 'jar', dependency.classifier] : dependency.type && dependency.type !== 'jar' ? [dependency.type] : [])].join(':');

function dependencyElements(xml: string, project: Element, section: Element | undefined) {
  // Modules often name a sibling module as ${project.groupId}:core.
  const group = text(xml, child(project, 'groupId')) ?? text(xml, child(child(project, 'parent'), 'groupId'));
  const parentGroup = text(xml, child(child(project, 'parent'), 'groupId'));
  return (section?.children ?? []).filter(element => element.name === 'dependency').map((element, index) => {
    const dependency: Record<string, string> = {};
    for (const name of fields) {
      const value = text(xml, child(element, name));
      if (value !== undefined) dependency[name] = value;
    }
    if (dependency.groupId === '${project.groupId}' && group) dependency.groupId = group;
    else if (dependency.groupId === '${project.parent.groupId}' && parentGroup) dependency.groupId = parentGroup;
    // index counts every <dependency>, as the parsed model does.
    return { element, index, dependency: dependency as unknown as PomDependency };
  }).filter(({ dependency }) => dependency.groupId && dependency.artifactId);
}

/** What jpm reads from one POM: its dependencies, managed versions, properties and parent. */
export interface PomModel {
  groupId?: string;
  artifactId?: string;
  version?: string;
  parent?: { groupId?: string; artifactId?: string; version?: string };
  properties: Record<string, string>;
  dependencies: PomDependency[];
  managed: PomDependency[];
}

export function readPom(xml: string, name = 'pom.xml'): PomModel {
  const project = scan(xml, name);
  const parent = child(project, 'parent');
  const properties: Record<string, string> = {};
  for (const element of child(project, 'properties')?.children ?? []) properties[element.name] = text(xml, element) ?? '';
  return {
    groupId: text(xml, child(project, 'groupId')) ?? text(xml, child(parent, 'groupId')),
    artifactId: text(xml, child(project, 'artifactId')),
    version: text(xml, child(project, 'version')) ?? text(xml, child(parent, 'version')),
    ...(parent ? { parent: { groupId: text(xml, child(parent, 'groupId')), artifactId: text(xml, child(parent, 'artifactId')), version: text(xml, child(parent, 'version')) } } : {}),
    properties,
    dependencies: dependencyElements(xml, project, child(project, 'dependencies')).map(entry => entry.dependency),
    managed: dependencyElements(xml, project, child(child(project, 'dependencyManagement'), 'dependencies')).map(entry => entry.dependency),
  };
}

/** Replace ${name} references with the given properties, as far as they resolve. */
export function resolveProperties(value: string, properties: Record<string, unknown>) {
  let resolved = value;
  for (let depth = 0; depth < 10 && resolved.includes('${'); depth++) {
    resolved = resolved.replace(/\$\{([^}]+)\}/g, (expression, name: string) => typeof properties[name] === 'string' ? properties[name] : expression);
    // A version is short; properties that expand without bound are left as written.
    if (resolved.length > 1024) return value;
  }
  return resolved;
}

/** A single ${name} reference, the usual way a POM shares one version. */
export const propertyReference = (value: string | undefined) => /^\$\{([^}]+)\}$/.exec(value ?? '')?.[1];

// Edits splice the text, so formatting, comments and everything jpm does not change stay as they are.
const newline = (xml: string) => xml.includes('\r\n') ? '\r\n' : '\n';
function indentOf(xml: string, element: Element) {
  const line = xml.lastIndexOf('\n', element.start - 1) + 1;
  const before = xml.slice(line, element.start);
  return /^[ \t]*$/.test(before) ? before : '';
}
function unitOf(xml: string, project: Element) {
  const first = project.children[0];
  return (first ? indentOf(xml, first).slice(indentOf(xml, project).length) : '') || '  ';
}
const childIndent = (xml: string, parent: Element, unit: string) => parent.children[0] ? indentOf(xml, parent.children[0]) : indentOf(xml, parent) + unit;

type Model = Record<string, unknown[]>;
const list = (model: Model, key: string) => (model[key] ??= []) as unknown[];
/** The single record in model[key], replacing an empty element such as <dependencies/>. */
function single(model: Model, key: string): Model {
  const values = list(model, key);
  if (!isRecord(values[0])) values[0] = {};
  return values[0] as Model;
}

const unsafe = (name: string) => new Error(`jpm could not edit ${name} safely, so it left the file unchanged. Edit it by hand, then run jpm sync.`);
// An element with nothing left in it, such as <dependencies> after removing the last dependency, parses as ''.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  const entries = Object.entries(value).map(([key, entry]) => [key, canonical(entry)] as const).filter(([, entry]) => !Array.isArray(entry) || entry.length);
  return entries.length ? Object.fromEntries(entries) : '';
}

/** Check that the edit changed the POM exactly as expected and nothing else. */
function verified(before: string, after: string, expect: (project: Model) => void, name: string) {
  const expected = listParser.parse(before) as Model;
  expect(single(expected, 'project'));
  try { checkXml(after, name); } catch { throw unsafe(name); }
  if (!isDeepStrictEqual(canonical(listParser.parse(after)), canonical(expected))) throw unsafe(name);
  return after;
}

type Section = 'dependencies' | 'dependencyManagement';
const sectionOf = (project: Element, section: Section) =>
  section === 'dependencies' ? child(project, 'dependencies') : child(child(project, 'dependencyManagement'), 'dependencies');
const modelSection = (project: Model, section: Section) =>
  section === 'dependencies' ? single(project, 'dependencies') : single(single(project, 'dependencyManagement'), 'dependencies');
const findDependency = (xml: string, project: Element, section: Section, key: string) =>
  dependencyElements(xml, project, sectionOf(project, section)).find(entry => dependencyKey(entry.dependency) === key);

/** Where a version is set: a dependency, a managed dependency, a property, or the parent. */
export type VersionTarget =
  | { kind: 'dependency'; section: Section; key: string }
  | { kind: 'property'; name: string }
  | { kind: 'parent' };

/** Set a field of the element, inserting it after the fields that come before it in Maven's usual order. */
function setField(xml: string, element: Element, name: string, value: string, order: readonly string[]) {
  const existing = child(element, name);
  if (existing) {
    if (existing.closeStart === existing.openEnd) return xml.slice(0, existing.start) + `<${name}>${escape(value)}</${name}>` + xml.slice(existing.end);
    return xml.slice(0, existing.openEnd) + escape(value) + xml.slice(existing.closeStart);
  }
  const position = order.indexOf(name);
  const anchor = element.children.filter(candidate => order.indexOf(candidate.name) >= 0 && order.indexOf(candidate.name) < position).at(-1);
  const at = anchor ? anchor.end : element.openEnd;
  // Fields written on one line, as in <dependency><groupId>…</groupId>…</dependency>, stay on one line.
  const sibling = anchor ?? element.children[0];
  const indent = sibling ? indentOf(xml, sibling) : childIndent(xml, element, '  ');
  const separator = sibling && !indent ? '' : `${newline(xml)}${indent}`;
  return xml.slice(0, at) + `${separator}<${name}>${escape(value)}</${name}>` + xml.slice(at);
}

export function setVersion(xml: string, target: VersionTarget, version: string, name = 'pom.xml') {
  const project = scan(xml, name);
  if (target.kind === 'parent') {
    const parent = child(project, 'parent');
    if (!child(parent, 'version')) throw new Error(`${name} has no parent version.`);
    return verified(xml, setField(xml, parent!, 'version', version, ['version']), model => { single(model, 'parent').version = [version]; }, name);
  }
  if (target.kind === 'property') {
    const properties = child(project, 'properties');
    if (!child(properties, target.name)) throw new Error(`${name} does not define the property ${target.name}.`);
    return verified(xml, setField(xml, properties!, target.name, version, [target.name]), model => { single(model, 'properties')[target.name] = [version]; }, name);
  }
  const found = findDependency(xml, project, target.section, target.key);
  if (!found) throw new Error(`${name} does not declare ${target.key}.`);
  return verified(xml, setField(xml, found.element, 'version', version, fields), model => {
    (list(modelSection(model, target.section), 'dependency')[found.index] as Model).version = [version];
  }, name);
}

/** Add a dependency, or set the given fields of the one already declared. */
export function addDependency(xml: string, dependency: PomDependency, name = 'pom.xml') {
  const project = scan(xml, name);
  const key = dependencyKey(dependency);
  const values = fields.flatMap(field => dependency[field] === undefined ? [] : [[field, dependency[field]!] as const]);
  const found = findDependency(xml, project, 'dependencies', key);
  if (found) {
    let edited = xml;
    for (const [field, value] of values) {
      if (field === 'groupId' || field === 'artifactId') continue;
      edited = setField(edited, findDependency(edited, scan(edited, name), 'dependencies', key)!.element, field, value, fields);
    }
    return verified(xml, edited, model => {
      const entry = list(modelSection(model, 'dependencies'), 'dependency')[found.index] as Model;
      // The key already matches groupId and artifactId, which may be written as ${project.groupId}.
      for (const [field, value] of values) if (field !== 'groupId' && field !== 'artifactId') entry[field] = [value];
    }, name);
  }
  const nl = newline(xml);
  const unit = unitOf(xml, project);
  const section = child(project, 'dependencies');
  const render = (indent: string) => `${indent}<dependency>${values.map(([field, value]) => `${nl}${indent}${unit}<${field}>${escape(value)}</${field}>`).join('')}${nl}${indent}</dependency>`;
  let edited;
  if (section && section.closeStart > section.openEnd) {
    const last = section.children.filter(element => element.name === 'dependency').at(-1);
    const indent = childIndent(xml, section, unit);
    // Follow the declaration before it: one line per dependency, or one line for all of them.
    const oneLine = last && !xml.slice(last.start, last.end).includes('\n');
    const inline = `<dependency>${values.map(([field, value]) => `<${field}>${escape(value)}</${field}>`).join('')}</dependency>`;
    edited = last && oneLine ? xml.slice(0, last.end) + (indentOf(xml, last) ? nl + indent : '') + inline + xml.slice(last.end)
      : last ? xml.slice(0, last.end) + nl + render(indent) + xml.slice(last.end)
      // An empty section can still hold comments; they stay above the first dependency.
      : xml.slice(0, section.closeStart).replace(/\s*$/, '') + nl + render(indent) + nl + indentOf(xml, section) + xml.slice(section.closeStart);
  } else {
    const indent = childIndent(xml, project, unit);
    const block = `<dependencies>${nl}${render(indent + unit)}${nl}${indent}</dependencies>`;
    const build = child(project, 'build');
    const last = project.children.at(-1);
    // Before <build>, where Maven projects usually declare dependencies; otherwise at the end.
    edited = section ? xml.slice(0, section.start) + block + xml.slice(section.end)
      : build && indentOf(xml, build) ? xml.slice(0, build.start) + block + nl + indentOf(xml, build) + xml.slice(build.start)
        : last ? xml.slice(0, last.end) + nl + indent + block + xml.slice(last.end)
          : xml.slice(0, project.openEnd) + nl + indent + block + nl + xml.slice(project.openEnd);
  }
  return verified(xml, edited, model => {
    list(modelSection(model, 'dependencies'), 'dependency').push(Object.fromEntries(values.map(([field, value]) => [field, [value]])));
  }, name);
}

/** Remove a declared dependency, with the line it stands on. */
export function removeDependency(xml: string, key: string, name = 'pom.xml') {
  const project = scan(xml, name);
  const found = findDependency(xml, project, 'dependencies', key);
  if (!found) throw new Error(`${name} does not declare ${key}.`);
  const section = child(project, 'dependencies')!;
  // A section left with nothing but whitespace goes too.
  const last = section.children.length === 1 && !/<!--|<!\[CDATA\[/.test(xml.slice(section.openEnd, section.closeStart));
  const element = last ? section : found.element;
  const line = xml.lastIndexOf('\n', element.start - 1) + 1;
  const rest = /^[ \t]*(?:\r?\n)?/.exec(xml.slice(element.end))![0];
  const [start, end] = /^[ \t]*$/.test(xml.slice(line, element.start)) && rest.endsWith('\n') ? [line, element.end + rest.length] : [element.start, element.end];
  return verified(xml, xml.slice(0, start) + xml.slice(end), model => {
    if (last) delete model.dependencies;
    else list(modelSection(model, 'dependencies'), 'dependency').splice(found.index, 1);
  }, name);
}

/** The header of POMs that older jpm versions generated from package.json; the POM is now edited directly. */
const generatedHeader = /^(<\?xml[^>]*\?>\r?\n)<!-- Generated by jpm from package\.json\. Do not edit\. sha256:[a-f0-9]{64} -->\r?\n/;
export const withoutGeneratedHeader = (xml: string) => xml.replace(generatedHeader, '$1');

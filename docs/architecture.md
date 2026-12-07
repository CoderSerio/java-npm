# Architecture

jpm is a Node CLI that coordinates standard Java tools. It does not embed Maven, a JVM, or its own dependency resolver.

```mermaid
flowchart LR
  CLI[jpm CLI] --> Create[Spring Initializr]
  Create --> POM[pom.xml]
  POM -. read-only copy .-> Manifest[package.json]
  RC[.jpmrc] --> JDK[Selected JDK]
  POM --> Maven[Maven Wrapper]
  JDK --> Maven
  Maven --> Output[Tests and executable JAR]
  Watch[Java/resource edits] --> Compile[Maven compile]
  Compile --> Restart[Spring DevTools restart]
```

## Module map

| Module | Responsibility |
| --- | --- |
| `src/cli.ts` | Parse arguments, route commands, coordinate preflight checks and exit status |
| `src/create.ts` | Fetch/validate Initializr metadata and archive; write the supported project template |
| `src/project.ts` | Find and validate the manifest, parse dependency arguments, write files atomically with their modes |
| `src/pom.ts` | Read POMs and edit them in place: versions, added and removed dependencies, each edit verified against the parsed result |
| `src/build.ts` | Read the root and module POMs, mirror their dependencies into `package.json`, report drift, list pinned versions |
| `src/config.ts` | Parse `.jpmrc`, resolve boundaries/precedence, write JDK choices |
| `src/jdk.ts` | Discover and verify JDKs, construct child environments, validate/download/install Temurin |
| `src/windows-archive.ts` | Validate Windows archive paths and extract Temurin ZIP entries |
| `src/maven.ts` | Run Wrapper process groups, forward signals, poll source changes, serialize compilation |
| `src/doctor.ts` | Aggregate read-only configuration/environment diagnostics |
| `src/validation.ts` | Narrow external records and unknown errors |
| `bin/` | Check the Node baseline, then load compiled CLI modules |

TypeScript 7 compiles sources to ESM in `dist/`. npm ships compiled JavaScript, not a runtime TypeScript compiler. jpm uses `fast-xml-parser` to read XML, `tar` to extract tar archives, and `yauzl` to read Windows JDK ZIP archives.

## Contracts to preserve

- External JSON/XML is validated at runtime, independently of TypeScript types.
- `pom.xml` is authoritative. jpm edits it in place and keeps a one-way, read-only copy of the dependencies in `package.json`; a mismatch is reported, never written back.
- Failed preflight does not save a dependency; Maven failure after saving keeps the declaration and explains recovery.
- JDK choice and Java compilation target are distinct. A child environment does not mutate the caller's shell.
- Archive validation limits paths, entry types, and size. JDK downloads are checked against size and SHA-256 metadata — the official Adoptium API by default, or the mirror selected by `JPM_ADOPTIUM_API` when configured.
- A failed development compilation does not trigger a successful reload. Signal handling covers Maven's process group.
- Generated Java applications have no npm dependency on jpm or bundled CLI archive. npm is needed to install the CLI, not for each Java build.

Read [configuration](configuration.md), [security](../SECURITY.md), and [validation](../VALIDATION.md) for the practical boundaries of these contracts.

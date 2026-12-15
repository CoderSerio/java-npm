# Scope and roadmap

The [first beta](releases/0.1.0-beta.1.md) focuses on getting a new Spring Boot application running with fewer setup steps.

## Supported workflows

- New single-module Spring MVC projects through Initializr.
- npm-style dependency commands that edit `pom.xml`, with a read-only copy of the dependencies in `package.json`.
- Development compilation/restart, tests, JAR builds, dependency inspection, and diagnostics.
- JDK discovery, major-version selection, shell exports, and explicit verified Temurin installation.
- Node 22+, Windows/macOS/Linux, and a separately installed CLI.

## Added in 0.1.0-alpha.4

- `pom.xml` is the source of truth for every project; `jpm add`, `remove` and `update` edit it, and `package.json` keeps a read-only copy of the dependencies. See [configuration](configuration.md#dependencies).
- `jpm outdated` and `jpm update` for the versions the POMs pin.
- Existing Spring Boot Maven projects can run their own Maven Wrapper through `jpm init`. See the [command reference](cli.md#jpm-init).
- Run, test and build Maven reactors per module. See [multi-module builds](cli.md#multi-module-builds).

## Native Windows

Version 0.1.0-alpha.2 adds support for native PowerShell, Maven Wrapper projects and verified Temurin ZIP installation. See the [Windows quick start](cli.md#windows-powershell).

## Next priorities

1. Exercise first-time project setup on fresh Windows, macOS and Linux machines, including JDK and Maven downloads.
2. Gather feedback on installation, failure messages, and the create-to-dev workflow.
3. Stabilize the supported configuration and document any migrations between prereleases.
4. Improve reproducibility and CI coverage where real user reports reveal gaps.

## Proposals requiring design work

Gradle, creating multi-module projects, additional templates, exact JDK vendor/build pinning, and Java dependency locking need separate designs and tests. They are not part of the current support promise.

Use the feature-request template to explain a concrete workflow, current workaround, and expected benefit. Avoid treating this list as a commitment to implement every item.

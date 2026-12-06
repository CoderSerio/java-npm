# Scope and roadmap

The [first npm alpha](releases/0.1.0-alpha.1.md) is available for feedback on the workflow below.

## Available in the alpha

- New single-module Spring MVC projects through Initializr.
- JSON-managed Maven dependencies and POM synchronization.
- Development compilation/restart, tests, JAR builds, dependency inspection, and diagnostics.
- JDK discovery, major-version selection, shell exports, and explicit verified Temurin installation.
- Node 22+, Windows/macOS/Linux, and a separately installed CLI.

## Unreleased

- Existing single-module Spring Boot Maven projects through `jpm init`, either taken over by `package.json` or with a hand-maintained POM. See the [command reference](cli.md#jpm-init).
- Multi-module builds through `jpm init`: taken over by `package.json` (`java.modules`, shared `java.versions`) when it can describe every POM, otherwise with hand-maintained POMs. Commands apply to the module they run in, and `jpm dev` runs the application module. See [multi-module builds](cli.md#multi-module-builds).

## Native Windows

Version 0.1.0-alpha.2 adds support for native PowerShell, Maven Wrapper projects and verified Temurin ZIP installation. See the [Windows quick start](cli.md#windows-powershell).

## Next priorities

1. Exercise first-time project setup on fresh Windows, macOS and Linux machines, including JDK and Maven downloads.
2. Gather feedback on installation, failure messages, and the create-to-dev workflow.
3. Stabilize the supported configuration and document any migrations between alpha releases.
4. Improve reproducibility and CI coverage where real user reports reveal gaps.

## Proposals requiring design work

Gradle, creating multi-module projects, additional templates, exact JDK vendor/build pinning, and Java dependency locking need separate designs and tests. They are not part of the current support promise.

Use the feature-request template to explain a concrete workflow, current workaround, and expected benefit. Avoid treating this list as a commitment to implement every item.

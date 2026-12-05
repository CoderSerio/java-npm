# Scope and roadmap

The [first npm alpha](releases/0.1.0-alpha.1.md) is available for feedback on the workflow below.

## Available in the alpha

- New single-module Spring MVC projects through Initializr.
- JSON-managed Maven dependencies and POM synchronization.
- Development compilation/restart, tests, JAR builds, dependency inspection, and diagnostics.
- JDK discovery, major-version selection, shell exports, and explicit verified Temurin installation.
- Node 22+, macOS/Linux, and a separately installed CLI.

## Windows preview

The development build supports native PowerShell, Maven Wrapper projects and verified Temurin ZIP installation. The published npm version 0.1.0-alpha.1 predates this support. See the [Windows quick start](cli.md#windows-powershell).

## Next priorities

1. Exercise first-time project setup on fresh macOS and Linux machines, including JDK and Maven downloads.
2. Gather feedback on installation, failure messages, and the create-to-dev workflow.
3. Stabilize the supported configuration and document any migrations between alpha releases.
4. Improve reproducibility and CI coverage where real user reports reveal gaps.

## Proposals requiring design work

Existing Maven project import, Gradle, multi-module projects, additional templates, exact JDK vendor/build pinning, and Java dependency locking need separate designs and tests. They are not part of the current support promise.

Use the feature-request template to explain a concrete workflow, current workaround, and expected benefit. Avoid treating this list as a commitment to implement every item.

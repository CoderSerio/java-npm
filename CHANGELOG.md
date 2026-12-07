# Changelog

## Unreleased

- `jpm dev` prints the app's local and network addresses once Spring Boot has started, like Vite, and a one-line note on each restart.
- `jpm outdated` lists pinned versions, including Spring Boot, that have newer stable releases. `jpm update` moves them to the newest release with the same major version, or with `--latest` to the latest, then syncs the POM and resolves dependencies.
- `jpm init` adds a build JDK selection for existing Spring Boot Maven projects. Dependencies, plugins and compilation targets stay in their original POMs.
- Run Maven builds and development commands in individual modules. Existing reactors retain their POMs. JSON-managed reactors can declare modules and shared dependency versions in `package.json`.
- Commands find the project from the nearest `package.json` with a `java` configuration, so they also work from subdirectories.
- Generated POMs list dependencies in `package.json` order instead of alphabetically, because Maven uses declaration order for the classpath. The next jpm command regenerates existing POMs.

## 0.1.0-alpha.3

[Release notes](docs/releases/0.1.0-alpha.3.md)

- `jpm add group:artifact` without a version saves the latest stable release when Spring Boot does not manage the library, and rejects unknown coordinates before changing files. `JPM_MAVEN_REPOSITORY` points the lookup at a mirror.
- `jpm i` is an alias for `jpm install`, `jpm install <group:artifact>` adds a dependency, and unknown commands suggest the nearest jpm command.
- `jpm dev` exits with an error when the app stops on its own, for example on a busy port, instead of reporting success.
- `jpm jdk use` explains when Temurin does not publish the requested version. `jpm doctor` outside a project checks only the environment.

## 0.1.0-alpha.2

- Run jpm on native Windows with PowerShell, Maven Wrapper and verified Temurin ZIP downloads. [Release notes](docs/releases/0.1.0-alpha.2.md)

## 0.1.0-alpha.1 (npm prerelease)

- Published the first npm alpha as `@seriohhhh/java-npm`, then as the unscoped `java-npm-cli`. Install it with `npm install -g java-npm-cli@alpha` to get the `jpm` command. [Release notes](docs/releases/0.1.0-alpha.1.md)

## 0.1.0-alpha.0 (Homebrew prerelease)

### Added

- Spring MVC project creation through Spring Initializr.
- Java dependency declarations in `package.json`, generated POM synchronization, and protection against overwriting manually edited POMs.
- Maven install, test, build, dependency tree, and development commands.
- JDK discovery, explicit Temurin installation with checksum verification, project/user selection, and shell environment output.
- Read-only environment diagnostics and declared dependency listing.
- Configurable Spring Initializr endpoint (`--initializr` / `JPM_INITIALIZR_URL`) and Adoptium API/download mirrors (`JPM_ADOPTIUM_API` / `JPM_ADOPTIUM_DOWNLOAD`).
- macOS/Linux CI, contribution templates, project documentation, and MIT licensing.

### Changed

- CLI implementation migrated to strict TypeScript 7 with compiled ESM output.
- Minimum Node.js version set to 22.
- Generated projects use a separately installed jpm CLI instead of embedding a CLI archive or npm dependency.

### Fixed

- Java version validation rejects values that only coerce to a version, such as `[21]`.
- Initializr metadata is checked before reading version choices.
- JDK discovery tests are isolated from the host's installed JDKs.

See the [alpha release notes](docs/releases/0.1.0-alpha.0.md) for scope and the [validation record](VALIDATION.md) for evidence.

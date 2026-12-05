# Changelog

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

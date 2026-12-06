# Configuration

## Project manifest

jpm reads the nearest `package.json` with a `java` configuration, from the current directory up to the repository root (in alpha.3, run project commands such as `build` at the root; JDK commands can already discover parent settings). Java settings live under `java`; top-level npm dependency fields, if present, are not handled by `jpm install`.

A complete example for Spring Boot 4:

```json
{
  "name": "my-app",
  "version": "0.0.1-SNAPSHOT",
  "private": true,
  "java": {
    "version": "21",
    "springBoot": "4.1.2",
    "groupId": "com.example",
    "artifactId": "my-app",
    "packageName": "com.example.myapp",
    "dependencies": {
      "org.springframework.boot:spring-boot-starter-webmvc": {},
      "org.springframework.boot:spring-boot-devtools": {
        "scope": "runtime",
        "optional": true
      },
      "org.springframework.boot:spring-boot-starter-webmvc-test": {
        "scope": "test"
      }
    }
  }
}
```

`create` takes the actual dependencies and selected Boot version from Initializr. This example is not a recommendation to overwrite another Boot version's generated dependencies.

| Field | Contract |
| --- | --- |
| `java.version` | Java compilation target, as a string or number; manifest validation accepts major versions 17–99 |
| `java.springBoot` | Exact Boot version; creation also requires Initializr to offer it |
| `java.groupId` | Dotted Java identifiers |
| `java.artifactId` | Lowercase kebab-case artifact name |
| `java.packageName` | Optional Java package name |
| `java.dependencies` | Map of Maven `group:artifact` coordinates; with `java.modules`, the dependencies every module inherits |
| `java.modules` | Multi-module builds: module directory → `{ "dependencies": {…}, "application": true, "artifactId": "…" }`. `application` adds the Spring Boot Maven plugin; `artifactId` defaults to the directory name |
| `java.versions` | Multi-module builds: coordinate → version, shared by every module through the root POM's `dependencyManagement` |
| `version` | Optional project/Maven version, default `0.0.1-SNAPSHOT` |
| `name`, `description` | Optional text used in the generated POM |
| `java.pom` | `"manual"` for projects initialized with `jpm init`; then `java.version` is the only other Java field (the build JDK) |

A dependency value can be an exact version string or an object with `version`, `scope`, and `optional`. Scopes are `compile`, `runtime`, `provided`, and `test`. Empty objects omit the version so Boot dependency management can apply. npm version ranges such as `^` and `~` are not accepted. Unknown Java/dependency settings are rejected rather than silently dropped.

## Generated POM

For projects created with `jpm create`, `package.json` is the source of truth. jpm writes a standard `pom.xml` with a content digest and refuses to overwrite an unmanaged or manually modified POM. To regenerate intentionally, back up and review the existing POM, remove it, and run `jpm sync`. Dependencies appear in the POM in `package.json` order, which is the order Maven puts them on the classpath. An existing project initialized with `jpm init` uses `"pom": "manual"`, and jpm never writes its `pom.xml`.

The supported model uses the Spring Boot parent: a single module with the Spring Boot Maven plugin, or a root POM with modules. Custom BOMs, extra plugins/repositories and profiles are not represented.

### Multi-module manifest

> Not released yet: `java.modules` and `java.versions` are on `main` but not in 0.1.0-alpha.3 or earlier packages.

```json
{
  "name": "shop",
  "version": "0.0.1-SNAPSHOT",
  "java": {
    "version": "21",
    "springBoot": "4.2.0",
    "groupId": "com.example",
    "artifactId": "shop",
    "dependencies": {},
    "versions": { "com.google.guava:guava": "33.8.0-jre" },
    "modules": {
      "common": { "dependencies": { "com.google.guava:guava": {} } },
      "app": {
        "application": true,
        "dependencies": {
          "com.example:common": {},
          "org.springframework.boot:spring-boot-starter-webmvc": {}
        }
      }
    }
  }
}
```

jpm generates the root `pom.xml` (packaging `pom`, the modules, `java.versions` as `dependencyManagement`) and one `pom.xml` per module, each protected by its own digest. Like a pnpm catalog, versions live in `java.versions`, and module dependencies normally omit them; `jpm add` puts versions there. A dependency on another module of the build, such as `com.example:common`, uses the build's version. There are no `package.json` files in the modules. Maven still uses its normal settings for repository access; the JSON format is not a complete Maven model.

Maven resolves transitive dependencies and managed versions. An npm lockfile does not lock Java dependencies, and jpm currently has no separate Java lockfile.

## JDK selection

A project `.jpmrc` can be committed:

```ini
# JDK used to run Maven
java=21
```

Only the `java` key, blank lines, and `#`/`;` comments are supported. Duplicate/unknown keys, sections, interpolation, and shell commands are rejected. `jdk use` preserves existing comments and file permissions and refuses symlinked config files.

Selection order:

1. Explicit command version where supported.
2. Nearest project `.jpmrc`.
3. Existing project's `package.json.java.version` fallback.
4. User `~/.jpmrc`.

Creation has no existing-project fallback and defaults to 21 if no selection is available. Upward project lookup stops at package/repository boundaries or the user home. Running `jdk use` from a subdirectory writes at the nearest applicable project boundary when no nearer rc exists.

The selected JDK runs Maven; `java.version` remains the compilation target. A newer selected JDK can build an older target. A JDK older than that target is rejected before Maven runs; local `jdk use` also checks this before attempting a download.

`jpm jdk use 21` first looks for a usable local Java 21, including installations from other distributions. If none is found, it downloads Temurin, verifies the installation, and then saves `java=21`. A failed download leaves the previous selection intact. `jdk install 21` and its alias `jdk i 21` only install; they do not write a selection. Without a version argument, installation uses the configured major version or reports that one is required.

The selection records only a major version, not a specific installation path or distribution. Matching `JAVA_HOME` is preferred during local discovery. Downloads use the latest available Temurin release for that major and reuse an existing complete jpm cache without upgrading it. Remote lists may show full versions, but exact distribution/build selection is not currently supported.

`jdk use` cannot change its parent shell. To change the current bash/zsh environment, use `eval "$(jpm jdk env)"`. No shell startup files or automatic directory hooks are installed.

## Environment variables and mirrors

Project creation, JDK downloads and version lookups reach external services. These requests can be redirected without changing a project, so jpm keeps working behind mirrors or in restricted networks:

| Variable | Default | Used by |
| --- | --- | --- |
| `JPM_INITIALIZR_URL` | `https://start.spring.io` | `jpm create` — Initializr metadata and project archive |
| `JPM_ADOPTIUM_API` | `https://api.adoptium.net` | `jpm jdk list --remote` and `jdk install` — release metadata |
| `JPM_ADOPTIUM_DOWNLOAD` | `https://github.com/adoptium` | `jdk install` — JDK archive downloads |
| `JPM_MAVEN_REPOSITORY` | `https://repo.maven.apache.org/maven2` | `jpm add` without `@version` — latest release lookup for libraries Spring Boot does not manage; `jpm outdated` and `jpm update` |

`jpm create --initializr <url>` overrides the Initializr endpoint for one invocation. The Adoptium values must use https; a download mirror may host the metadata API, the archives, or both. These are machine-level settings, so they belong in the shell environment or user configuration, not in a committed `.jpmrc`.

`JPM_ADOPTIUM_DOWNLOAD` only relocates the archive bytes; the expected size and SHA-256 still come from the official Adoptium API, so a bad mirror cannot change what jpm verifies against. Setting `JPM_ADOPTIUM_API` as well moves the digest source to that mirror, in which case verification only proves the archive matches what that mirror published — treat a fully mirrored API as a trust boundary you control, not as official Adoptium metadata.

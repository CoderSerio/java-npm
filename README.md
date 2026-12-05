<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/jpm-readme-dark.png">
    <img src="assets/brand/jpm-readme.png" alt="jpm" width="264">
  </picture>
</h1>

<p align="center"><strong>An npm-style CLI for Spring Boot.</strong></p>

<p align="center">
  <a href="https://coderserio.github.io/java-npm/">Website &amp; demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/docs/cli.md">CLI reference</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/README.zh-CN.md">简体中文</a>
</p>

If you already reach for `npm install` and `npm run dev`, jpm gives you a familiar way to start a Java project. Declare Java dependencies in `package.json`, save a controller to restart the app, and build an executable JAR. Maven resolves and builds through the project's Wrapper. The JAR runs on the JVM.

## Quick start

<!-- publication-status:start -->

Install the [npm alpha](https://www.npmjs.com/package/java-npm-cli) on macOS or Linux with Node.js 22 or later.

For native Windows testing, use the [PowerShell preview instructions](docs/cli.md#windows-powershell). The npm release 0.1.0-alpha.1 predates Windows support.

```sh
npm install --global java-npm-cli
```

Prefer Homebrew? `brew install coderserio/tap/jpm` includes Node. The [tap](https://github.com/CoderSerio/homebrew-tap/blob/main/Formula/jpm.rb) currently ships `0.1.0-alpha.0` and npm ships `0.1.0-alpha.1`.

<!-- publication-status:end -->

Create a single-module Spring MVC app with a working controller and an HTTP test.

```sh
jpm create hello-jpm --java 21 -y
cd hello-jpm
jpm jdk use 21
jpm install
jpm dev
```

The first run fetches a template from Spring Initializr and dependencies from Maven repositories. `jpm jdk use 21` reuses a local JDK 21 or downloads Temurin when needed.

Once Spring Boot starts, try the endpoint in a second terminal.

```console
$ curl http://localhost:8080/
{"message":"Hello from jpm!"}
```

Change the greeting in `HelloController.java` and save. Spring DevTools restarts the app after compilation. Run the same curl command to see your edit. The generated `JpmHelloTests.java` checks the greeting, so update its expectation if you keep the change.

## From a dependency to a JAR

Run these commands from the project directory.

```sh
jpm add org.springframework.boot:spring-boot-starter-validation
jpm test
jpm build
```

`jpm add` records the dependency under `java.dependencies` in `package.json`, updates `pom.xml`, and asks Maven to resolve it. For a Spring Boot–managed version, the declaration is just an empty object.

```json
{
  "java": {
    "dependencies": {
      "org.springframework.boot:spring-boot-starter-validation": {}
    }
  }
}
```

If you edit the manifest yourself, run `jpm install` to synchronize the POM. jpm detects manual edits to its generated POM before overwriting it. `jpm build` runs Maven's package phase and puts the executable JAR in `target/`.

## Working with the alpha

This release targets **new, single-module Spring MVC projects on macOS and Linux**. See the roadmap for existing Maven projects, Gradle, multi-module builds, and Windows. [Roadmap](https://github.com/CoderSerio/java-npm/blob/main/docs/roadmap.md) · [Tested environments](https://github.com/CoderSerio/java-npm/blob/main/VALIDATION.md)

| When you want to… | Start here |
| --- | --- |
| Explore commands in your terminal | Run `jpm` for the interactive menu, or `jpm --help` for a list. |
| See which JDK and dependencies a project uses | Run `jpm jdk` and `jpm tree`. [Configuration guide](https://github.com/CoderSerio/java-npm/blob/main/docs/configuration.md) |
| Diagnose a setup problem | Run `jpm doctor`. [Troubleshooting](https://github.com/CoderSerio/java-npm/blob/main/docs/troubleshooting.md) |
| Report a bug or contribute a fix | English and Chinese are both welcome. [Issues](https://github.com/CoderSerio/java-npm/issues) · [Contributing](https://github.com/CoderSerio/java-npm/blob/main/CONTRIBUTING.md) · [Security](https://github.com/CoderSerio/java-npm/blob/main/SECURITY.md) |

An independent open-source project by Carbon and contributors. [MIT license](https://github.com/CoderSerio/java-npm/blob/main/LICENSE)

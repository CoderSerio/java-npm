<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/CoderSerio/java-npm/v0.1.0-alpha.2/assets/brand/jpm-readme-dark.png">
    <img src="https://raw.githubusercontent.com/CoderSerio/java-npm/v0.1.0-alpha.2/assets/brand/jpm-readme.png" alt="jpm" width="264">
  </picture>
</h1>

<p align="center"><strong>An npm-style CLI for Spring Boot.</strong></p>

<p align="center">
  <a href="https://coderserio.github.io/java-npm/">Website &amp; demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="https://coderserio.github.io/java-npm/docs/#command-overview">All commands</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/README.zh-CN.md">简体中文</a>
</p>

Declare Maven dependencies in `package.json`. Run `jpm dev`, edit a Java controller and save to see the change. When you’re ready, `jpm build` runs the tests and packages an executable JAR using the project’s Maven Wrapper.

## Quick start

<!-- publication-status:start -->

Install the [npm alpha](https://www.npmjs.com/package/java-npm-cli) on Windows, macOS or Linux with Node.js 22 or later.

In PowerShell, use `npm.cmd` and `jpm.cmd` if script execution is restricted. [Windows quick start](https://coderserio.github.io/java-npm/docs/#windows-powershell)

```sh
npm install --global java-npm-cli
```

On macOS or Linux, `brew install coderserio/tap/jpm` installs jpm and Node together.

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

## Commands at a glance

| Task | Commands |
| --- | --- |
| Start a project | `jpm create` |
| Manage dependencies | `jpm add`, `jpm remove`, `jpm install`, `jpm list`, `jpm tree`, `jpm sync` |
| Develop and ship | `jpm dev`, `jpm test`, `jpm build` |
| Set up Java and check the project | `jpm jdk list`, `jpm jdk install`, `jpm jdk use`, `jpm jdk env`, `jpm doctor` |

[All commands, aliases and options](https://coderserio.github.io/java-npm/docs/#command-overview)

## Working with the alpha

This release targets **new, single-module Spring MVC projects on Windows, macOS and Linux**. See the roadmap for existing Maven projects, Gradle and multi-module builds. [Roadmap](https://github.com/CoderSerio/java-npm/blob/main/docs/roadmap.md) · [Tested environments](https://github.com/CoderSerio/java-npm/blob/main/VALIDATION.md)

The development branch also supports build and test in existing Maven multi-module projects with a root wrapper. In generated projects, `jpm install` can provision the selected JDK.

| When you want to… | Start here |
| --- | --- |
| Explore commands in your terminal | Run `jpm` for the interactive menu, or `jpm --help` for a list. |
| See which JDK and dependencies a project uses | Run `jpm jdk` and `jpm tree`. [Configuration guide](https://coderserio.github.io/java-npm/docs/configuration/) |
| Diagnose a setup problem | Run `jpm doctor`. [Troubleshooting](https://coderserio.github.io/java-npm/docs/troubleshooting/) |
| Report a bug or contribute a fix | English and Chinese are both welcome. [Issues](https://github.com/CoderSerio/java-npm/issues) · [Contributing](https://github.com/CoderSerio/java-npm/blob/main/CONTRIBUTING.md) · [Security](https://github.com/CoderSerio/java-npm/blob/main/SECURITY.md) |

An independent open-source project by Carbon and contributors. [MIT license](https://github.com/CoderSerio/java-npm/blob/main/LICENSE)

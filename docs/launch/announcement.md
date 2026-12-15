# Announcement drafts

Draft copy for 0.1.0-alpha.4. Call the project “jpm (java-npm)” on first mention so the command, repository and npm package names point to the same tool. [Release notes](../releases/0.1.0-alpha.4.md)

## 中文

我做了一个开源工具 **jpm (java-npm)**，让你用熟悉的 npm 工作方式开发 Spring Boot 应用。现在可以通过 npm 安装，支持 Windows、macOS 和 Linux。

想法很直接：用 `create`、`add`、`dev`、`test`、`build` 这一组熟悉的命令完成日常开发。`jpm add` 直接修改 `pom.xml`，`pom.xml` 是唯一的依据，依赖解析和构建仍然交给项目自带的 Maven Wrapper。`package.json` 里保留一份只读的依赖副本，方便工具和 agent 读取。生成的项目不依赖 jpm，不用 jpm 也能照常用 Maven 构建。

```sh
npm install --global java-npm-cli
jpm create my-app --java 21 -y
cd my-app
jpm jdk use 21
jpm install
jpm dev
```

在 Windows、macOS 或 Linux 上安装 Node.js 22+ 后就可以开始。`jpm jdk use 21` 会优先使用本机已有的 JDK 21，缺少时下载 Temurin。首次创建和下载依赖需要联网。启动后，另开终端执行 `curl http://localhost:8080/` 就能看到 `{"message":"Hello from jpm!"}`。

`jpm create` 新建单模块 Spring MVC 项目。[`jpm init`](https://github.com/CoderSerio/java-npm/blob/main/docs/cli.zh-CN.md#jpm-init) 可以接入已有的 Spring Boot Maven Wrapper 项目。如果根 POM 没有继承 `spring-boot-starter-parent`，就需要在根 POM 或子模块 POM 中声明 `spring-boot-maven-plugin`。对于多模块项目，根 POM 必须在顶层的 `<modules>` 中列出模块，不能在 profile 中声明模块。

另外还有 JDK 选择、`jpm outdated`/`jpm update` 版本升级、依赖查看和 `doctor` 环境检查。Gradle 和新建多模块项目还不在支持范围内。Alpha 阶段的命令和配置可能调整，欢迎带着具体场景来试用和反馈。

[中文主页](https://coderserio.github.io/java-npm/zh/) · [源码与文档](https://github.com/CoderSerio/java-npm) · [npm 包](https://www.npmjs.com/package/java-npm-cli) · MIT 许可

## English

I've been building **jpm (java-npm)**, an open-source CLI that brings an npm-style workflow to Spring Boot. You can install it from npm on Windows, macOS and Linux.

It brings familiar `create`, `add`, `dev`, `test`, and `build` commands to a Java workflow. `jpm add` edits `pom.xml`, which stays the source of truth, and the project's Maven Wrapper handles dependency resolution and builds. `package.json` keeps a read-only copy of the dependencies for tools and agents. Generated projects don't depend on jpm, so Maven builds them with or without it.

```sh
npm install --global java-npm-cli
jpm create my-app --java 21 -y
cd my-app
jpm jdk use 21
jpm install
jpm dev
```

Start with Node.js 22+ on Windows, macOS or Linux. `jpm jdk use 21` reuses a local JDK 21 or downloads Temurin. The initial setup needs network access. In a second terminal, run `curl http://localhost:8080/` to see `{"message":"Hello from jpm!"}`.

`jpm create` starts new single-module Spring MVC projects. [`jpm init`](https://github.com/CoderSerio/java-npm/blob/main/docs/cli.md#jpm-init) adopts existing Spring Boot projects that use the Maven Wrapper. If the root POM doesn't inherit from `spring-boot-starter-parent`, the root POM or a module POM must declare `spring-boot-maven-plugin`. For multi-module builds, the root POM must list its modules directly under `<modules>`, outside any profile.

jpm also includes JDK selection, `jpm outdated` and `jpm update` for pinned versions, dependency inspection, and a `doctor` command. Gradle and creating multi-module projects are outside its current scope. Commands and configuration may change during alpha; concrete bug reports and workflow feedback are welcome.

[Product page](https://coderserio.github.io/java-npm/) · [Source and docs](https://github.com/CoderSerio/java-npm) · [npm package](https://www.npmjs.com/package/java-npm-cli) · MIT licensed

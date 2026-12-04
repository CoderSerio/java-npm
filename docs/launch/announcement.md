# Announcement drafts

Draft copy for the first npm alpha. [Release notes](../releases/0.1.0-alpha.1.md)

## 中文

我做了一个面向 Java / Spring Boot 的命令行工具：**jpm**，全称 java-npm。第一个 alpha 版本现在可以通过 npm 安装了。

想法很直接：用 `create`、`add`、`dev`、`test`、`build` 这一组熟悉的命令完成日常开发，把 Java 依赖写在 `package.json` 里。jpm 生成标准 POM，依赖解析和构建仍然交给 Maven。

```sh
npm install --global @seriohhhh/java-npm@alpha
jpm create my-app --java 21 -y
cd my-app
jpm jdk use 21
jpm install
jpm dev
```

在 macOS 或 Linux 上安装 Node.js 22+ 后就可以开始。`jpm jdk use 21` 会优先使用本机已有的 JDK 21，缺少时下载 Temurin。首次创建和下载依赖需要联网。启动后，另开终端执行 `curl http://localhost:8080/` 就能看到 `{"message":"Hello from jpm!"}`。

这一版聚焦新建的单模块 Spring MVC 项目，也提供 JDK 选择、依赖查看和 `doctor` 环境检查。Windows、Gradle、多模块以及任意现有 Maven 项目的导入还不在支持范围内。Alpha 阶段的命令和配置可能调整，欢迎带着具体场景来试用和反馈。

[项目主页](https://coderserio.github.io/java-npm/) · [源码与文档](https://github.com/CoderSerio/java-npm) · [npm 包](https://www.npmjs.com/package/@seriohhhh/java-npm) · MIT 许可

## English

I've been building **jpm (java-npm)**, a CLI for Java and Spring Boot. The first alpha is now available on npm.

It brings familiar `create`, `add`, `dev`, `test`, and `build` commands to a Java workflow. Declare Java dependencies in `package.json`; jpm generates a standard POM, and Maven handles dependency resolution and builds.

```sh
npm install --global @seriohhhh/java-npm@alpha
jpm create my-app --java 21 -y
cd my-app
jpm jdk use 21
jpm install
jpm dev
```

Start with Node.js 22+ on macOS or Linux. `jpm jdk use 21` reuses a local JDK 21 or downloads Temurin. The initial setup needs network access. In a second terminal, run `curl http://localhost:8080/` to see `{"message":"Hello from jpm!"}`.

This alpha focuses on new single-module Spring MVC projects. It also includes JDK selection, dependency inspection, and a `doctor` command. Windows, Gradle, multi-module builds, and arbitrary existing Maven project imports are outside its current scope. Commands and configuration may change during alpha; concrete bug reports and workflow feedback are welcome.

[Product page](https://coderserio.github.io/java-npm/) · [Source and docs](https://github.com/CoderSerio/java-npm) · [npm package](https://www.npmjs.com/package/@seriohhhh/java-npm) · MIT licensed

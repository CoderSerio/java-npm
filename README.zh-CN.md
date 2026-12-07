<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/CoderSerio/java-npm/v0.1.0-alpha.2/assets/brand/jpm-readme-dark.png">
    <img src="https://raw.githubusercontent.com/CoderSerio/java-npm/v0.1.0-alpha.2/assets/brand/jpm-readme.png" alt="jpm" width="264">
  </picture>
</h1>

<p align="center"><strong>用 npm 风格的命令开发 Spring Boot 应用。</strong></p>

<p align="center">
  <a href="https://coderserio.github.io/java-npm/zh/">官网与演示</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="https://coderserio.github.io/java-npm/zh/docs/">命令速查</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/README.md">English</a>
</p>

用 `jpm add` 等 npm 风格的命令管理 Spring Boot 应用的 Maven 依赖。运行 `jpm dev` 后，修改 Java 控制器并保存，即可看到改动生效。准备交付时，`jpm build` 通过项目自带的 Maven Wrapper 运行测试，打出可执行的 JAR。

## 快速开始

<!-- publication-status:start -->

在 Windows、macOS 或 Linux 上准备好 Node.js 22 或更高版本，然后安装 [npm 上的 alpha 版](https://www.npmjs.com/package/java-npm-cli)。

如果 PowerShell 提示禁止运行脚本，可以直接使用 `npm.cmd` 和 `jpm.cmd`。[Windows 快速开始](https://coderserio.github.io/java-npm/zh/docs/#windows-powershell)

```sh
npm install --global java-npm-cli
```

在 macOS 或 Linux 上，`brew install coderserio/tap/jpm` 会一起安装 jpm 和 Node。

<!-- publication-status:end -->

下面几行会创建并启动一个单模块 Spring MVC 应用，里面已经有一个控制器和对应的 HTTP 测试。

```sh
jpm create hello-jpm --java 21 -y
cd hello-jpm
jpm jdk use 21
jpm install
jpm dev
```

首次运行需要从 Spring Initializr 获取模板，并从 Maven 仓库下载依赖。`jpm jdk use 21` 会优先使用本机已有的 JDK 21，找不到时再下载 Temurin。

等 Spring Boot 启动后，另开一个终端访问首页。

```console
$ curl http://localhost:8080/
{"message":"Hello from jpm!"}
```

试着改一下 `HelloController.java` 里的问候语并保存。编译成功后，Spring DevTools 会重启应用，再运行一次 curl 就能看到改动。如果保留新文案，记得同步修改 `JpmHelloTests.java` 中的预期响应。

## 从添加依赖到打包

在项目目录下运行这几条命令。

```sh
jpm add org.springframework.boot:spring-boot-starter-validation
jpm test
jpm build
```

`jpm add` 会把依赖加到 `pom.xml`，再交给 Maven 解析。`pom.xml` 始终是唯一的依据；jpm 还会在 `package.json` 的 `java.dependencies` 里保留一份只读副本，方便工具和 agent 不解析 XML 也能读到依赖。由 Spring Boot 管理版本的依赖显示为空对象。

```json
{
  "java": {
    "dependencies": {
      "org.springframework.boot:spring-boot-starter-validation": {}
    }
  }
}
```

也可以直接编辑 `pom.xml`，之后运行 `jpm sync` 刷新副本。修改副本不会改变构建：jpm 会提示差异，并给出应改用的 `jpm add` 命令；在 CI 中，`jpm sync --check` 遇到不一致时会失败。0.1.0-alpha.4 之前的版本由 `package.json` 生成 `pom.xml`，这类项目会在第一次执行 `jpm install`、`add`、`remove`、`update` 或 `sync` 时自动切换。`jpm build` 会执行 Maven 的打包阶段，可执行 JAR 在 `target/` 目录下。

## 常用命令

| 要做什么 | 命令 |
| --- | --- |
| 创建项目 | `jpm create` |
| 管理依赖 | `jpm add`、`jpm remove`、`jpm install`、`jpm list`、`jpm outdated`、`jpm update`、`jpm tree`、`jpm sync` |
| 开发、测试和打包 | `jpm dev`、`jpm test`、`jpm build` |
| 选择 Java 和检查项目 | `jpm jdk list`、`jpm jdk install`、`jpm jdk use`、`jpm jdk env`、`jpm doctor` |

[完整命令、别名和选项](https://coderserio.github.io/java-npm/zh/docs/)

## 使用 alpha 版

当前发布版本支持 **Windows、macOS 和 Linux 上的 Spring Boot Maven 项目**，用 `jpm create` 新建单模块项目，用 `jpm init` 接入带 Maven Wrapper 的已有项目（沿用原有 POM，包括多模块构建）。Gradle 的支持情况可以查阅路线图。[路线图](https://github.com/CoderSerio/java-npm/blob/main/docs/roadmap.md) · [已验证的环境](https://github.com/CoderSerio/java-npm/blob/main/VALIDATION.md)

| 想做什么 | 从这里开始 |
| --- | --- |
| 在终端里浏览命令 | 运行 `jpm` 打开交互菜单，或用 `jpm --help` 查看列表。 |
| 查看项目选用的 JDK 和依赖树 | 运行 `jpm jdk` 和 `jpm tree`。[配置指南](https://coderserio.github.io/java-npm/zh/docs/configuration/) |
| 排查环境问题 | 运行 `jpm doctor`。[故障排查](https://coderserio.github.io/java-npm/zh/docs/troubleshooting/) |
| 报告问题或提交修复 | 欢迎用中文或英文交流。[反馈问题](https://github.com/CoderSerio/java-npm/issues) · [贡献指南](https://github.com/CoderSerio/java-npm/blob/main/CONTRIBUTING.md) · [安全问题报告](https://github.com/CoderSerio/java-npm/blob/main/SECURITY.md) |

由 Carbon 与贡献者共同维护的独立开源项目。[MIT 许可证](https://github.com/CoderSerio/java-npm/blob/main/LICENSE)

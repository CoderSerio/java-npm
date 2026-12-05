<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/jpm-readme-dark.png">
    <img src="assets/brand/jpm-readme.png" alt="jpm" width="264">
  </picture>
</h1>

<p align="center"><strong>用 npm 风格的命令开发 Spring Boot 应用。</strong></p>

<p align="center">
  <a href="https://coderserio.github.io/java-npm/zh/">官网与演示</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/docs/cli.md">命令参考</a> ·
  <a href="https://github.com/CoderSerio/java-npm/blob/main/README.md">English</a>
</p>

如果你已经习惯了 `npm install` 和 `npm run dev`，上手 Java 项目也可以沿用这套习惯。用 jpm 把 Java 依赖写进 `package.json`，改好控制器后保存就能重启应用，交付时打成可执行的 JAR。jpm 通过项目自带的 Maven Wrapper 解析依赖、运行构建，打好的 JAR 在 JVM 上运行。

## 快速开始

<!-- publication-status:start -->

在 macOS 或 Linux 上准备好 Node.js 22 或更高版本，然后安装 [npm 上的 alpha 版](https://www.npmjs.com/package/java-npm-cli)。

原生 Windows 测试请使用[PowerShell 预览版说明](docs/cli.md#windows-powershell)。npm 上的 0.1.0-alpha.1 早于这次 Windows 适配。

```sh
npm install --global java-npm-cli
```

习惯 Homebrew 的话，`brew install coderserio/tap/jpm` 会一起装好 Node。当前 [Homebrew 配方](https://github.com/CoderSerio/homebrew-tap/blob/main/Formula/jpm.rb)提供 `0.1.0-alpha.0`，npm 提供 `0.1.0-alpha.1`。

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

`jpm add` 会把依赖写入 `package.json` 的 `java.dependencies`，同步 `pom.xml`，再交给 Maven 解析。由 Spring Boot 管理版本的依赖，写一个空对象就够了。

```json
{
  "java": {
    "dependencies": {
      "org.springframework.boot:spring-boot-starter-validation": {}
    }
  }
}
```

如果手动修改了 `package.json`，运行 `jpm install` 即可同步 POM。同步前，jpm 会检查生成的 POM 是否被手动改过。`jpm build` 会执行 Maven 的打包阶段，可执行 JAR 在 `target/` 目录下。

## 使用 alpha 版

当前支持在 **macOS 和 Linux 上新建单模块 Spring MVC 项目**。已有 Maven 项目的导入、Gradle、多模块构建和 Windows 的支持情况可以查阅路线图。[路线图](https://github.com/CoderSerio/java-npm/blob/main/docs/roadmap.md) · [已验证的环境](https://github.com/CoderSerio/java-npm/blob/main/VALIDATION.md)

| 想做什么 | 从这里开始 |
| --- | --- |
| 在终端里浏览命令 | 运行 `jpm` 打开交互菜单，或用 `jpm --help` 查看列表。 |
| 查看项目选用的 JDK 和依赖树 | 运行 `jpm jdk` 和 `jpm tree`。[配置指南](https://github.com/CoderSerio/java-npm/blob/main/docs/configuration.md) |
| 排查环境问题 | 运行 `jpm doctor`。[故障排查](https://github.com/CoderSerio/java-npm/blob/main/docs/troubleshooting.md) |
| 报告问题或提交修复 | 欢迎用中文或英文交流。[反馈问题](https://github.com/CoderSerio/java-npm/issues) · [贡献指南](https://github.com/CoderSerio/java-npm/blob/main/CONTRIBUTING.md) · [安全问题报告](https://github.com/CoderSerio/java-npm/blob/main/SECURITY.md) |

由 Carbon 与贡献者共同维护的独立开源项目。[MIT 许可证](https://github.com/CoderSerio/java-npm/blob/main/LICENSE)

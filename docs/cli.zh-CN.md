# jpm 命令速查

通过 npm 安装 `java-npm-cli` 后，运行 `jpm` 打开菜单，或用下表查找命令。依赖管理、开发和构建命令在含有项目 `package.json` 的目录下运行。Windows 使用 `mvnw.cmd`，macOS 和 Linux 使用 `mvnw`。

| 命令 | 用途 |
| --- | --- |
| `jpm` | 打开交互菜单；输入或输出被重定向时显示帮助。 |
| `jpm help`, `jpm --help`, `jpm -h` | 查看命令帮助。 |
| `jpm --version`, `jpm -v` | 查看已安装的 jpm 版本。 |
| `jpm create [name]` | 创建 Spring MVC 项目。用 `jpm create hello-jpm --java 21 -y` 跳过向导。 |
| `jpm install` | 同步 POM，让 Maven 下载项目依赖和插件。 |
| `jpm add <group:artifact[@version]> [--scope <scope>] [--optional]` | 声明 Maven 依赖、同步 POM 并解析依赖。 |
| `jpm remove <group:artifact>` | 从项目清单和 POM 移除直接依赖。 |
| `jpm list [--json]` | 列出 `package.json` 声明的直接依赖。 |
| `jpm tree` | 查看 Maven 解析的依赖树，包含传递依赖。 |
| `jpm sync` | 根据 `package.json` 生成 `pom.xml`。 |
| `jpm dev` | 启动 Spring Boot，保存代码并编译成功后重启应用。 |
| `jpm test` | 运行 Maven 测试阶段。 |
| `jpm build` | 运行测试，将可执行 JAR 打包到 `target/`。 |
| `jpm run <task>` | `task` 可取 `dev`、`test` 或 `build`，与直接运行对应的 jpm 命令等效。 |
| `jpm doctor [--json]` | 检查项目、JDK、Maven Wrapper 和 POM，给出修复建议。 |
| `jpm jdk`, `jpm jdk list [major]` | 列出本机 JDK，标出当前选择；`list` 可按主版本筛选。 |
| `jpm jdk list [major] --remote` | 查看当前平台可下载的 Temurin 版本。`--remote` 可简写为 `-r`。 |
| `jpm jdk install [major]`, `jpm jdk i [major]` | 安装或复用缓存中的 Temurin JDK，保留当前选择。 |
| `jpm jdk use <major> [--global]` | 选择 JDK，缺少时下载 Temurin。加 `--global` 设置用户默认版本。 |
| `jpm jdk env [major]` | 打印设置当前终端 `JAVA_HOME` 和 `PATH` 的命令。 |

创建时可用 `--boot` 指定 Spring Boot 版本，`--group` 和 `--package-name` 设置 Java 包信息。`add` 的 `--scope` 支持 `compile`、`runtime`、`provided` 和 `test`。给 Maven 传参时，用 `--` 隔开，例如 `jpm test -- -Dtest=JpmHelloTests`。

## Windows PowerShell

如果 PowerShell 提示禁止运行脚本，可直接使用 `npm.cmd` 和 `jpm.cmd`。例如，`npm.cmd install -g java-npm-cli` 安装工具，`jpm.cmd --version` 查看版本。进入项目后，`jpm.cmd jdk use 21` 为 jpm 选择 Java 21，随后可用 `jpm.cmd dev` 启动应用。

[中文快速开始](https://coderserio.github.io/java-npm/zh/guide/) · [完整参数说明（英文）](cli.md) · [项目配置](configuration.zh-CN.md)

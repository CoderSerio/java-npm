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

## 命令用法

### `jpm add`

```sh
jpm add org.springframework.boot:spring-boot-starter-validation
jpm add org.assertj:assertj-core --scope test
```

坐标写作 `group:artifact[@version]`。由 Spring Boot 管理版本时可以省略 `@version`。`--scope` 支持 `compile`、`runtime`、`provided`、`test`；用 `--optional` 声明可选依赖。jpm 写入清单并同步 POM，然后调用 Maven 解析依赖。

### `jpm build`

**已有 Maven 多模块工程（开发版）**：在包含聚合 `pom.xml` 和 Maven Wrapper 的根目录运行 `jpm build` 或 `jpm test`。例如 `jpm build -- -pl :web -am` 会构建 web 及它依赖的模块。Maven 使用原有 POM；产物在各模块的 `target/`。已有 jpm 的 Java 选择时使用选定的 JDK，否则沿用终端环境。多模块项目的 `dev` 和 JSON 依赖编辑尚未支持。

运行 `jpm build` 会执行测试，并在 `target/` 下生成可执行 JAR。若要跳过测试执行，使用 `jpm build -- -DskipTests`。

### `jpm create`

```sh
jpm create hello-jpm --java 21 -y
```

在当前目录下创建 Spring MVC 项目。`-y` 跳过向导，使用时需提供项目名。`--boot` 指定 Spring Boot 版本，`--group` 设置 Maven groupId，`--package-name` 设置 Java 包名。需要更换模板服务时，用 `--initializr <url>` 指定 HTTPS 地址。

### `jpm dev`

运行 `jpm dev` 后，修改并保存 `src/main` 下的 Java 代码或资源。编译成功后 Spring DevTools 重启应用。要换端口，运行 `jpm dev -- -Dspring-boot.run.arguments=--server.port=8081`。按 Ctrl+C 停止。

### `jpm doctor`

在项目目录下运行 `jpm doctor`，检查 JDK、Maven Wrapper 和 POM。要在脚本里读取诊断结果，使用 `jpm doctor --json`。报告中出现错误时退出码为 1。

### `jpm help`

运行 `jpm help` 打印命令帮助，也可以写成 `jpm --help` 或 `jpm -h`。

### `jpm install`

开发版在新建的 jpm 工程中自动复用选定版本的本机 JDK，缺少时下载并校验 Temurin，再运行项目的 Maven Wrapper。仅对 Maven 子进程设置 Java 环境。已发布的 alpha.2 请先运行 `jpm jdk use 21`。

手动修改 `package.json` 后运行 `jpm install`。它同步 POM，再通过 Maven 的 `dependency:go-offline` 目标获取 Java 依赖和插件。

### `jpm jdk`

运行 `jpm jdk` 列出本机检测到的 JDK。已有选择时，星号标出 jpm 使用的安装。用 `jpm jdk list 21` 可以只看 Java 21。

### `jpm jdk env`

用 `jpm jdk env` 打印当前选择对应的终端设置，也可以显式指定主版本，如 `jpm jdk env 21`。检查输出后，bash/zsh 可运行 `eval "$(jpm jdk env)"`；PowerShell 可运行 `(jpm.cmd jdk env) -join [Environment]::NewLine | Invoke-Expression`。

### `jpm jdk install`

`jpm jdk install 21` 将 Temurin JDK 安装到 jpm 缓存，已有完整缓存时直接复用。别名是 `jpm jdk i 21`。要让项目使用它，再运行 `jpm jdk use 21`。

### `jpm jdk list`

```sh
jpm jdk list 21
jpm jdk list --remote
jpm jdk list 21 -r
```

第一条列出本机的 Java 21。第二条查询当前平台可用的 Temurin 主版本。第三条查询 Java 21 的发行记录。`-r` 是 `--remote` 的简写。

### `jpm jdk use`

`jpm jdk use 21` 为项目选择 Java 21。它先查找本机 JDK，缺少时下载 Temurin，准备成功后才保存选择。要设置用户默认版本，用 `jpm jdk use 21 --global`。

### `jpm`

直接运行 `jpm` 打开交互菜单，用方向键移动、回车选择。在有效项目内还可直接启动开发、测试或环境检查。重定向输入或输出时显示帮助。

### `jpm list`

`jpm list --json` 输出清单中声明的直接依赖，无需联网。想知道 Maven 最终选了哪些版本，以及哪些依赖由其他库引入，可用 `jpm tree`。

### `jpm remove`

例如，`jpm remove org.apache.commons:commons-lang3` 会从清单与 POM 删除这个坐标。删除时只写 `group:artifact`。

### `jpm run`

`jpm run dev`、`jpm run test`、`jpm run build` 分别等效于 `jpm dev`、`jpm test`、`jpm build`。

### `jpm sync`

运行 `jpm sync`，单独从 `package.json` 生成 `pom.xml`。遇到手动修改过的 POM 时，jpm 会停止并提示你检查。

### `jpm test`

`jpm test` 运行项目的 Java 测试。要只运行生成的 HTTP 测试，用 `jpm test -- -Dtest=JpmHelloTests`。

### `jpm tree`

运行 `jpm tree` 查看 Maven 解析后的依赖树，包含传递依赖。用 `jpm tree -- -Dverbose` 向 Maven 传递额外参数。

### `jpm --version`

运行 `jpm --version` 或 `jpm -v` 查看已安装的 jpm 版本。

## Windows PowerShell

如果 PowerShell 提示禁止运行脚本，可直接使用 `npm.cmd` 和 `jpm.cmd`。例如，`npm.cmd install -g java-npm-cli` 安装工具，`jpm.cmd --version` 查看版本。进入项目后，`jpm.cmd jdk use 21` 为 jpm 选择 Java 21，随后可用 `jpm.cmd dev` 启动应用。

[快速开始](https://coderserio.github.io/java-npm/zh/guide/) · [项目配置](configuration.zh-CN.md)

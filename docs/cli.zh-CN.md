# jpm 命令速查

npm 包 `java-npm-cli` 会安装 `jpm` 命令。用 `jpm --help` 和 `jpm --version` 查看已安装的 CLI。需要 Node 22 或更高版本。Windows 从 0.1.0-alpha.2 开始支持。

## <a id="command-overview"></a>命令概览

依赖管理、开发和构建命令在含有项目 `package.json` 的目录下运行。Maven 通过生成的 `mvnw`（macOS/Linux）或 `mvnw.cmd`（Windows）执行。

| 命令 | 用途 |
| --- | --- |
| `jpm` | 打开交互菜单；输入或输出被重定向时显示帮助。 |
| `jpm help`, `jpm --help`, `jpm -h` | 查看命令帮助。 |
| `jpm --version`, `jpm -v` | 查看已安装的 jpm 版本。 |
| `jpm create [name]` | 创建 Spring MVC 项目。用 `jpm create hello-jpm --java 21 -y` 跳过向导。 |
| `jpm init [--java <major>]` | 接入已有的 Spring Boot Maven 项目。 |
| `jpm install` | 让 Maven 下载项目依赖和插件，并刷新 `package.json` 中的依赖副本。 |
| `jpm add <group:artifact[@version]> [--scope <scope>] [--optional]` | 把 Maven 依赖加到 `pom.xml` 并解析依赖。 |
| `jpm remove <group:artifact>` | 从 `pom.xml` 移除直接依赖。 |
| `jpm list [--json]` | 列出 `pom.xml` 声明的直接依赖。 |
| `jpm outdated [--json] [-w <module>]` | 列出有新版本的固定版本，包括 Spring Boot。 |
| `jpm update [group:artifact...] [--latest] [-w <module>]` | 在主版本内更新固定版本，或更新到最新版本。 |
| `jpm tree` | 查看 Maven 解析的依赖树，包含传递依赖。 |
| `jpm sync [--check]` | 根据 `pom.xml` 刷新 `package.json` 中的只读依赖副本。`--check` 只报告不一致。 |
| `jpm dev` | 启动 Spring Boot，保存代码并编译成功后重启应用。 |
| `jpm test` | 运行 Maven 测试阶段。 |
| `jpm build` | 运行测试，将可执行 JAR 打包到 `target/`。 |
| `jpm run <task>` | `jpm dev`、`jpm test` 或 `jpm build` 的别名。 |
| `jpm doctor [--json]` | 检查项目、JDK、Maven Wrapper 和 POM，给出修复建议。 |
| `jpm jdk`, `jpm jdk list [major]` | 列出本机 JDK，标出当前选择。 |
| `jpm jdk list [major] --remote` | 查看当前平台可下载的 Temurin 版本。`-r` 是 `--remote` 的简写。 |
| `jpm jdk install [major]`, `jpm jdk i [major]` | 安装或复用缓存中的 Temurin JDK，保留当前选择。 |
| `jpm jdk use <major> [--global]` | 选择 JDK，缺少时下载 Temurin。加 `--global` 设置用户默认版本。 |
| `jpm jdk env [major]` | 打印设置 `JAVA_HOME` 和 `PATH` 的 shell 命令。 |

要向 Maven 传参，在命令后加 `--`，例如 `jpm test -- -Dtest=JpmHelloTests`。另见[创建项目的选项](#create-a-project)、[依赖 scope](#dependencies-and-pom)、[JDK 选择](#jdk-management)和 [PowerShell 快速开始](#windows-powershell)。

## <a id="interactive-terminal"></a>交互式终端

### `jpm`

不带参数运行 `jpm` 打开欢迎菜单。不在有效的 jpm 项目中时，可以创建项目、查看命令指南或退出；在有效项目中还可以启动开发、运行测试和检查环境。用方向键移动、回车选择，选中后才会执行。

欢迎页、创建向导和 doctor 使用单栏布局。标题栏显示 `; jpm` 和版本号，使用终端的默认前景色。蓝色箭头标出当前选项。菜单按终端可用行数尽量显示选项，空间不足时隐藏标题栏。

交互提示要求输入和输出都是终端。管道、重定向输出、CI 和 `TERM=dumb` 使用纯文本输出，不显示菜单也不移动光标；此时直接运行 `jpm` 显示帮助。`NO_COLOR=1` 关闭颜色，但保留终端交互。`--help`、`--version`、`--json` 和 `jdk env` 不会输出横幅或交互菜单。

### `jpm help`

用 `jpm help`、`jpm --help` 或 `jpm -h` 打印命令指南。

### `jpm --version`

打印已安装的 CLI 版本，简写为 `jpm -v`。

## <a id="create-a-project"></a>创建项目

### `jpm create`

```sh
jpm create my-app --java 21 -y
```

| 选项 | 含义 |
| --- | --- |
| `<name>` | 小写 kebab-case 的目录名和 artifact 名 |
| `--java <major>` | Java 编译目标；未指定时使用已配置的默认版本，否则为 21 |
| `--boot <version>` | Initializr 当前提供的精确版本 |
| `--group <groupId>` | Java group，默认 `com.example` |
| `--package-name <package>` | 显式指定 Java 包名；未指定时由 group 和项目名推导 |
| `--template spring` | 目前唯一支持的模板：Spring MVC |
| `--initializr <url>` | 覆盖 Spring Initializr 地址（必须是 https）；默认取 `JPM_INITIALIZR_URL`，再退回 `start.spring.io` |
| `-y`, `--yes` | 跳过交互提问；需要提供项目名 |

在交互终端中，缺少的项目名和 Java 版本会通过提示补全。Java 选择器列出已配置的默认版本、检测到的本机版本，也可以输入其他主版本。Spring Initializr 会先校验请求的 Java 目标，jpm 再为它准备 JDK。即使在终端中，也可以用 `-y` 加项目名跳过向导。

创建时从配置的 Spring Initializr 地址获取 Maven 模板，并添加 JSON 清单、`.jpmrc`、hello 接口和 HTTP 测试。目标目录已存在时拒绝创建。项目创建后，jpm 会像 `jpm jdk use` 一样优先使用本机已有的同版本 JDK，找不到时下载 Temurin；`.jpmrc` 已经选定了这个版本。JDK 准备失败时项目照常保留，接下来的步骤里会加上 `jpm jdk use`。创建过程不安装依赖，也不启动服务；`jpm dev` 首次运行时会解析依赖。

### `jpm init`

> 自 0.1.0-alpha.4 起提供。更早的版本会报 `Unknown command: init`。

```sh
cd existing-spring-app
jpm init
```

在已有 Spring Boot 项目中运行 `jpm init`，即可通过项目的 Maven Wrapper 运行 `jpm dev`、`test`、`build`、`install` 和 `tree`。jpm 在 `package.json` 中写入 `java` 配置：构建 JDK 版本和 POM 依赖的只读副本。POM 原样保留，依赖、插件和编译设置仍以它为准；`jpm add`、`remove` 和 `update` 会直接修改它。查看已解析的依赖请用 `jpm tree`。

jpm 从项目声明的 Java 版本和编译器插件设置（含 execution）选择最高版本作为构建 JDK。它读取 `release`、`target`、`testRelease`、`testTarget`，以及对应的 `java.version` 和 `maven.compiler.*` 属性，不读取 `source` 设置。Maven 仍按自己的配置编译。若 source 级别或外部配置需要更新的 JDK，可用 `jpm init --java 25` 指定团队构建时使用的 JDK。

#### <a id="multi-module-builds"></a>多模块构建

在仓库根目录运行 `jpm init`，保持根与子模块的 POM。`jpm build` 在根目录构建整个项目，在模块目录构建该模块及其依赖。根目录运行 `jpm dev` 会启动唯一的应用；存在多个候选时，到要运行的模块目录执行。依赖模块删除或重命名文件时，jpm 先清理并重建相关构建产物，再重启应用。

`jpm add -w <模块>` 修改该模块的 POM；`package.json` 在 `java.modules` 下为每个模块保留副本。见[多模块构建](configuration.zh-CN.md#multi-module-builds)。

只在 profile 中声明的模块、位于项目目录之外的模块、没有 Spring Boot parent 或 Maven 插件的项目、低于 17 的 Java 目标，以及已有 jpm 配置或位于 jpm 项目之内的目录，`jpm init` 都会在写入任何文件之前拒绝。

和 npm 一样，命令从最近的、带有 `java` 配置的 `package.json` 找到项目，因此在模块目录或源码目录中也能使用。

## <a id="dependencies-and-pom"></a>依赖与 POM

### `jpm add`

```sh
jpm add org.springframework.boot:spring-boot-starter-validation
jpm add org.assertj:assertj-core --scope test
jpm add com.google.guava:guava
jpm add org.apache.commons:commons-lang3@3.20.0
```

坐标写作 `group:artifact[@version]`，可选加上 `--scope`（`compile`、`runtime`、`provided` 或 `test`）和 `--optional`。新添加的坐标省略版本时，优先使用构建已管理的版本（例如 Spring Boot 管理的版本）。其他库会从 Maven 仓库查询最新稳定版并保存具体版本。指定的版本会更新已经设置该版本的属性或 `dependencyManagement` 条目（如果有）。再次添加已声明的依赖时，只修改传入的 scope、optional 或版本。jpm 把依赖加到 `pom.xml`，刷新 `package.json` 中的副本，然后运行 Maven。预检失败时文件保持不变。如果文件已保存但 Maven 失败，修正坐标或网络问题后用 `jpm install` 重试。

### `jpm install`

`jpm i` 是 `jpm install` 的简写。运行 `jpm install <group:artifact>` 可以添加依赖。在项目目录运行 `jpm install`，通过 Maven 的 `dependency:go-offline` 目标获取 Java 依赖和插件，同时刷新 `package.json` 中的依赖副本。

### `jpm list`

`jpm list` 列出 `pom.xml` 直接声明的依赖，`jpm list --json` 输出结构化结果。两者都不需要 JDK 或网络。省略版本表示交给 Spring Boot 依赖管理；实际解析出的版本用 `jpm tree` 查看。

### `jpm outdated`

> 自 0.1.0-alpha.4 起提供。

和 `npm outdated` 一样，`jpm outdated` 列出 `pom.xml` 中固定的、在 Maven 仓库（`JPM_MAVEN_REPOSITORY`）上有更新稳定版的版本：Spring Boot（即 `org.springframework.boot:spring-boot-starter-parent`），以及依赖和 `dependencyManagement` 条目的版本，包括通过属性设置的版本。输出当前版本、wanted 版本（同一主版本内最新）和 latest 版本；有落后的版本时以 1 退出。由 Spring Boot 管理的版本跟随 Spring Boot。RC 和里程碑版本不会推荐，Guava 的 `-jre` 这类变体会保持不变。

在根目录查询所有固定版本。在模块目录或指定 `-w <module>` 时仅查询该模块自己声明的版本。Spring Boot 和共享版本在根目录管理。程序可读取 `--json` 的 `dependencies` 数组和按坐标列出的 `errors`。有更新或查询失败时退出码为 1，两者均无时为 0。

### `jpm update`

```sh
jpm update                                    # 所有固定版本，保持主版本
jpm update com.google.guava:guava --latest    # 单个依赖，可跨主版本
```

和 `pnpm update` 一样，`jpm update` 把固定版本更新到 wanted 版本，`--latest` 更新到 latest 版本，修改 `pom.xml` 中的版本（版本来自属性时修改该属性），随后像 `jpm install` 一样解析依赖。由 Spring Boot 管理版本的依赖随 Spring Boot 更新：`jpm update org.springframework.boot:spring-boot-starter-parent`。要指定具体版本，用 `jpm add group:artifact@version`。

更新采用同样的模块范围。批量更新可保存已查到的版本；任何查询失败都会以非零状态退出。

### `jpm remove`

`jpm remove org.apache.commons:commons-lang3` 从 `pom.xml` 和 `package.json` 的副本中删除该坐标，不调用 Maven。

### `jpm sync`

`pom.xml` 是唯一的依据，`package.json` 只保留其依赖的只读副本。自己编辑 `pom.xml` 后，运行 `jpm sync` 刷新副本。方向是单向的：修改副本不会改变构建。两者不一致时，jpm 会列出差异，并给出安装你在 `package.json` 中新增条目所需的 `jpm add` 命令。`jpm sync --check` 只报告不一致并以 1 退出，适合 CI。

### `jpm tree`

```sh
jpm tree
jpm tree -- '-Dincludes=org.apache.commons:*'
```

由 Maven 显示解析后的直接依赖和传递依赖。需要可用的 JDK 和 Maven Wrapper，并且可能下载构件。

## <a id="development-tests-and-builds"></a>开发、测试与构建

### `jpm dev`

```sh
jpm dev
jpm dev -- -Dspring-boot.run.arguments=--server.port=8081
```

开发模式需要 Boot DevTools 依赖。它监听 `src/main` 下的 Java 和资源文件，逐次编译，编译成功后触发重启。删除或重命名文件时会清理过期的编译产物。编译出错时修复后再次保存即可重试。修改依赖、JDK 或构建配置后需要重启 jpm。按 Ctrl+C 停止应用和 Maven。

和 Vite 一样，Spring Boot 报告应用启动完成后，jpm 会打印监听地址：`Local` 是本机地址，`Network` 是本机的其他网络地址。jpm 会列出所有网卡地址；如果用 `server.address` 把应用绑定到某一个网卡，只有那个地址能访问。端口来自 Spring Boot 的 `server.port`，默认 8080。每次重启也会打印一行带地址的提示。在终端中，Spring Boot 和 Maven 的输出保留颜色；设置 `NO_COLOR` 可关闭。

### `jpm test`

`jpm test` 运行全部 Java 测试。只运行生成的 HTTP 测试时，用 `jpm test -- -Dtest=JpmHelloTests`。`--` 之后的参数（包括 `--help`）都传给 Maven。

### `jpm build`

`jpm build` 调用 Maven 的 package 阶段，运行测试，并把可执行 JAR 写到 `target/`。用 `jpm build -- -DskipTests` 跳过测试执行；构建失败时 jpm 也会给出这个提示。

### `jpm run`

`jpm run dev`、`jpm run test` 和 `jpm run build` 调用对应的 jpm 命令。只支持这三个任务名。

## <a id="jdk-management"></a>JDK 管理

### `jpm jdk`

`jdk` 列出本机 JDK，jpm 选中的安装排在最前。当前行以蓝色强调，并带有 `*` / `(current)` 标记，后面注明配置来源。这是 jpm 的选择，可能与 shell 中的 `java` 不同。列出操作不会改变选择。

### `jpm jdk list`

`jdk list` 是 `jdk` 的别名。两者都会检测本机安装并验证 `java` 和 `javac`，不访问网络。`jdk list <major>` 按主版本筛选本机列表，不在筛选范围内的当前安装不会显示。没有任何配置时，只列出安装而不标记当前项。配置无效或选中的 JDK 不可用时，先显示已安装版本，再报错。

`jdk list --remote`（或 `-r`）查询当前操作系统和 CPU 可用的 Temurin 发行版，每个支持的主版本显示最新的 GA 版本；`jdk list 21 -r` 显示 Java 21 可用的补丁和构建历史。只列出 JDK，不含 JRE 或抢先体验版。只有检测到运行版本匹配的 Temurin 时才会标注已安装或当前。远程列表只获取元数据，不下载 JDK 压缩包，也不改变选择。

### `jpm jdk install`

`jpm jdk install 21`（或 `jpm jdk i 21`）把 Temurin JDK 安装到 `~/.jpm/jdks/<major>`，并校验大小和校验和。已有完整缓存时直接复用，不升级也不改变选择。省略版本时需要已有选择。Windows 在所选架构有可用构建时使用对应的 Adoptium ZIP 包。

### `jpm jdk use`

`jpm jdk use <major> [--global]` 复用本机可用的该主版本 JDK，不限发行版；找不到时安装 Temurin。下载前会检查与项目编译目标是否兼容，准备成功后才把选择写入项目或用户的 `.jpmrc`；下载失败时保留原有选择。`--global` 保存用户默认版本，不受当前项目编译目标的限制。两种形式都不会改变项目的编译目标。

### `jpm jdk env`

`jpm jdk env [major]` 在 macOS/Linux 上打印带引号的 bash/zsh export 语句，在 Windows 上打印 PowerShell 赋值语句。它不修改 shell 启动文件，执行前请先检查输出。例如在 bash 或 zsh 中运行 `eval "$(jpm jdk env)"`，让当前终端也使用所选 JDK。

版本参数是 17 到 99 的主版本。新下载会选用该主版本最新的 Temurin 发行版。远程列表虽然显示完整的补丁和构建版本，但目前不支持安装或固定到某个具体构建，也不支持选择其他发行版。没有 `--distribution`、`--all` 或 `--versions` 参数；用位置参数指定主版本，用 `--remote` 选择列表范围。

优先级和项目边界见 [JDK 配置](configuration.zh-CN.md#jdk-selection)。

## <a id="diagnostics-and-exit-status"></a>诊断与退出码

### `jpm doctor`

```sh
jpm doctor
jpm doctor --json
```

`doctor` 检查 Node 和平台、JSON 清单、JDK 选择、编译目标兼容性、shell 环境、Maven Wrapper，以及 `package.json` 是否与 POM 一致。它会在本机运行 Java 版本探测，但不调用 Maven、不访问网络、不安装工具，也不修改文件。

在没有项目清单的目录运行时，只检查环境并提示如何创建项目。

在终端中，doctor 先显示环境摘要，再列出带标签的检查结果和修复建议。即使关闭颜色，警告和错误也仍然可见。重定向输出时使用纯文本检查清单，`doctor --json` 始终只输出 JSON 报告。

JSON 输出包含 `ok` 和 `checks`；每项检查有 `name`、`status`（`ok`、`warn`、`error`）、`detail` 和可选的 `action`。任何错误都会让退出码为 1，只有警告时不会。Maven 命令会传递失败状态；被信号终止时使用常规退出码，例如 SIGINT 为 130，SIGTERM 为 143。

## <a id="windows-powershell"></a>Windows PowerShell

安装 Node.js 22 或更高版本，然后用 `npm.cmd install -g java-npm-cli` 安装 jpm。如果 PowerShell 策略禁止运行 npm 生成的 .ps1 脚本，改用 `jpm.cmd`。

```powershell
jpm.cmd create hello-jpm --java 21 -y
cd hello-jpm
jpm.cmd jdk use 21
jpm.cmd dev
# 按 Ctrl+C 停止应用后
jpm.cmd test
jpm.cmd build
```

jpm 会自动为它启动的 Maven 子进程选择 JDK。如果当前 PowerShell 会话也要使用它，先检查 `jpm.cmd jdk env` 的输出，再运行 `(jpm.cmd jdk env) -join [Environment]::NewLine | Invoke-Expression`。
Windows 使用生成的 `mvnw.cmd`。项目路径和 Maven 参数值中可以包含空格。项目路径不要包含引号、百分号或感叹号。包含 cmd 控制字符的参数会被拒绝。

[快速开始](https://coderserio.github.io/java-npm/zh/guide/) · [项目配置](configuration.zh-CN.md)

# 项目配置

## <a id="project-manifest"></a>项目清单

jpm 从当前目录向上（直到仓库根目录）读取最近的、带有 `java` 配置的 `package.json`（alpha.3 的 `build` 等项目命令须从根目录运行；JDK 命令已能向上查找配置），Java 相关设置都放在 `java` 字段中。即使存在顶层的 npm 依赖字段，`jpm install` 也不会处理它们。

Spring Boot 4 项目的完整示例：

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

`create` 生成的实际依赖和 Spring Boot 版本以 Initializr 返回的结果为准。这个示例只用于说明格式，不建议用它覆盖其他 Boot 版本生成的依赖。

| 字段 | 约定 |
| --- | --- |
| `java.version` | Java 编译目标，可写成字符串或数字；清单校验接受 17–99 的主版本 |
| `java.springBoot` | 精确的 Spring Boot 版本；创建项目时还要求 Initializr 当前提供该版本 |
| `java.groupId` | 以点分隔的 Java 标识符 |
| `java.artifactId` | 小写 kebab-case 的构件名 |
| `java.packageName` | 可选的 Java 包名 |
| `java.dependencies` | 以 Maven `group:artifact` 坐标为键的映射；有 `java.modules` 时，是所有模块共同继承的依赖 |
| `java.modules` | 多模块构建：模块目录 → `{ "dependencies": {…}, "application": true, "artifactId": "…" }`。`application` 会加上 Spring Boot Maven 插件；`artifactId` 默认是目录名 |
| `java.versions` | 多模块构建：坐标 → 版本，通过根 POM 的 `dependencyManagement` 供所有模块共用 |
| `version` | 可选的项目/Maven 版本，默认 `0.0.1-SNAPSHOT` |
| `name`, `description` | 可选文本，写入生成的 POM |
| `java.pom` | `jpm init` 保留手动维护的 `pom.xml` 时为 `"manual"`；此时 `java` 中只允许再有 `java.version`（多模块构建取其中最高的编译目标） |

依赖值可以是精确版本字符串，也可以是带有 `version`、`scope` 和 `optional` 的对象。`scope` 支持 `compile`、`runtime`、`provided` 和 `test`。空对象不写版本，交给 Spring Boot 的依赖管理决定。不接受 `^`、`~` 这类 npm 版本范围。未知的 Java 或依赖设置会直接报错，不会被静默忽略。

## <a id="generated-pom"></a>生成的 POM

用 `jpm create` 创建的项目以 `package.json` 为配置来源。jpm 写出标准的 `pom.xml` 并附带内容摘要；遇到不由 jpm 管理或被手动修改过的 POM 时拒绝覆盖。确实需要重新生成时，先备份并检查现有 POM，删除后再运行 `jpm sync`。POM 中依赖的顺序与 `package.json` 一致，这也是 Maven 排列 classpath 的顺序。用 `jpm init` 接入的项目会记录 `"pom": "manual"`，jpm 不会写入它的 `pom.xml`。

支持的模型以 Spring Boot parent 为父 POM：带 Spring Boot Maven 插件的单模块项目，或带有多个模块的根 POM。自定义 BOM、额外的插件或仓库以及 profile 都无法表达。

### <a id="multi-module-manifest"></a>多模块清单

> 尚未发布：`java.modules` 和 `java.versions` 已在 `main` 分支上，但不在 0.1.0-alpha.3 及更早的发布包中。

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

jpm 生成根 `pom.xml`（packaging 为 `pom`，列出模块，并把 `java.versions` 写成 `dependencyManagement`），以及每个模块各自的 `pom.xml`，每个文件都有自己的内容摘要保护。和 pnpm catalog 一样，版本统一放在 `java.versions`，模块中的依赖通常不写版本；`jpm add` 会把版本写到这里。依赖同一构建中的其他模块（比如 `com.example:common`）时，使用构建自己的版本。模块目录中不需要 `package.json`。Maven 访问仓库时仍使用它自己的 settings；这份 JSON 并不是完整的 Maven 模型。

传递依赖和受管版本由 Maven 解析。npm 的 lockfile 不会锁定 Java 依赖，jpm 目前也没有单独的 Java lockfile。

## <a id="jdk-selection"></a>选择 JDK

项目的 `.jpmrc` 可以提交到仓库：

```ini
# 运行 Maven 所用的 JDK
java=21
```

只支持 `java` 这一个键、空行以及 `#`/`;` 注释。重复或未知的键、section、变量插值和 shell 命令都会被拒绝。`jdk use` 会保留已有注释和文件权限，并拒绝写入符号链接形式的配置文件。

查找顺序：

1. 命令显式指定的版本（如果该命令支持）。
2. 最近的项目 `.jpmrc`。
3. 已有项目的 `package.json` 中的 `java.version`。
4. 用户的 `~/.jpmrc`。

创建项目时没有“已有项目”这一步回退；找不到任何选择时默认使用 21。向上查找项目配置时，遇到 package 或仓库边界、或者到达用户主目录就停止。在子目录运行 `jdk use` 且附近没有 rc 文件时，配置写在最近的项目边界处。

选中的 JDK 用来运行 Maven，`java.version` 仍是编译目标。较新的 JDK 可以构建较旧的目标；比目标旧的 JDK 会在运行 Maven 前被拒绝，项目内的 `jdk use` 也会在下载前做这项检查。

`jpm jdk use 21` 先查找本机可用的 Java 21，包括其他发行版的安装。找不到时下载 Temurin，验证安装后再保存 `java=21`。下载失败时保留原有选择。`jdk install 21` 及其别名 `jdk i 21` 只负责安装，不写入选择。不带版本参数时，安装使用已配置的主版本，没有配置则提示需要指定版本。

选择只记录主版本，不记录具体安装路径或发行版。本机查找时优先使用匹配的 `JAVA_HOME`。下载时选用该主版本最新的 Temurin 发行版；已有完整的 jpm 缓存时直接复用，不会自动升级。远程列表虽然显示完整版本号，但目前不支持选择具体的发行版或构建号。

`jdk use` 无法修改父 shell 的环境。要切换当前 bash/zsh 终端，运行 `eval "$(jpm jdk env)"`。jpm 不会修改 shell 启动文件，也不安装进入目录时自动切换的钩子。PowerShell 用法见[命令速查](cli.zh-CN.md#windows-powershell)。

## <a id="environment-variables-and-mirrors"></a>环境变量与镜像

创建项目、下载 JDK 和查询依赖版本时，可通过以下环境变量指定可信的 HTTPS 镜像。

| 环境变量 | 默认地址 | 用于 |
| --- | --- | --- |
| `JPM_INITIALIZR_URL` | `https://start.spring.io` | `jpm create`：Initializr 元数据和项目模板 |
| `JPM_ADOPTIUM_API` | `https://api.adoptium.net` | `jpm jdk list --remote` 和 `jdk install`：发行版元数据 |
| `JPM_ADOPTIUM_DOWNLOAD` | `https://github.com/adoptium` | `jdk install`：JDK 压缩包下载 |
| `JPM_MAVEN_REPOSITORY` | `https://repo.maven.apache.org/maven2` | `jpm add` 为未受 Spring Boot 管理的依赖查询可用版本；`jpm outdated` 和 `jpm update` 查询新版本。Maven 下载依赖仍使用自己的 settings。 |

`jpm create --initializr <url>` 可以为单次创建覆盖 Initializr 地址。Adoptium 相关地址必须使用 https；下载镜像可以只托管元数据 API、只托管压缩包，或两者都托管。这些是机器级设置，应放在 shell 环境或用户配置中，不要写进提交到仓库的 `.jpmrc`。

`JPM_ADOPTIUM_DOWNLOAD` 只改变压缩包的下载位置，预期大小和 SHA-256 仍来自 Adoptium 官方 API，因此有问题的镜像无法改变 jpm 的校验依据。如果同时设置了 `JPM_ADOPTIUM_API`，摘要也改由该镜像提供，此时校验只能证明压缩包与镜像发布的内容一致。完全使用镜像 API 时，应把它视为由你自己负责的信任边界，而不是 Adoptium 官方元数据。

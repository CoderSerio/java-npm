# 项目配置

## Maven 依赖与 POM

在项目根目录的 `package.json` 中，`java.version` 是编译目标，`java.springBoot` 是 Spring Boot 版本，`java.dependencies` 记录直接依赖。创建项目后保留生成的坐标和版本。例如，下面这段写在 `java.dependencies` 中，版本交给 Spring Boot 管理。

```json
{
  "org.springframework.boot:spring-boot-starter-validation": {}
}
```

指定版本时可用精确版本字符串，或带有 `version`、`scope` 和 `optional` 的对象。`scope` 支持 `compile`、`runtime`、`provided` 和 `test`。

运行 `jpm sync` 可从清单生成 `pom.xml`，`jpm install` 还会调用 Maven 解析依赖。若生成的 POM 被手动修改，jpm 会停止并提示检查。Maven 的仓库镜像和认证仍使用 Maven settings。

## 选择 JDK

在项目目录运行 `jpm jdk use 21`，jpm 会优先复用本机的 JDK 21，必要时下载 Temurin，并把 `java=21` 写入项目的 `.jpmrc`。只想安装时可运行 `jpm jdk install 21`。设置用户默认版本使用 `jpm jdk use 21 --global`。

查找版本时依次使用命令显式指定的版本、项目配置、项目的 Java 编译目标、用户配置。JDK 可以高于编译目标。要让当前终端也使用同一个 JDK，先查看 `jpm jdk env` 输出。PowerShell 用法见[命令速查](cli.zh-CN.md#windows-powershell)。

## 下载镜像

| 环境变量 | 用途 | 默认地址 |
| --- | --- | --- |
| `JPM_INITIALIZR_URL` | Spring Initializr 元数据和项目模板 | `https://start.spring.io` |
| `JPM_ADOPTIUM_API` | Temurin 版本信息、归档大小和 SHA-256 摘要 | `https://api.adoptium.net` |
| `JPM_ADOPTIUM_DOWNLOAD` | JDK 压缩包下载 | `https://github.com/adoptium` |
| `JPM_MAVEN_REPOSITORY` | 不写 `@version` 的 `jpm add` 查询最新版本（仅限 Spring Boot 不管理的库） | `https://repo.maven.apache.org/maven2` |

镜像地址使用 HTTPS。单次创建可以用 `--initializr <url>` 覆盖环境变量。只设置下载镜像时，jpm 仍使用 Adoptium 官方 API 的摘要校验文件；同时替换 API 后，摘要也来自所配置的镜像。

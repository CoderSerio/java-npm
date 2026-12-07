# 故障排查

先在项目根目录运行 `jpm --version`、`node --version` 和 `jpm doctor --json`。doctor 的输出有助于定位配置问题，但不能证明网络可达，也不能证明 Maven 构建会成功。

| 现象 | 可以怎么查 |
| --- | --- |
| `jpm: command not found` | 运行 `npm install -g java-npm-cli`。macOS 和 Linux 检查 `npm prefix -g` 下的 `bin` 目录是否在 shell 的 PATH 中；Windows 检查 `npm.cmd prefix -g` 显示的目录是否在 PATH 中。PowerShell 禁止运行脚本时，用 `npm.cmd install -g java-npm-cli` 安装，再运行 `jpm.cmd`。 |
| npm 找不到 `java-npm-cli` | 检查包名拼写：是 `java-npm-cli`，不是 `jpm` 或 `java-npm`。运行 `npm view java-npm-cli version --registry=https://registry.npmjs.org/`（PowerShell 禁止运行脚本时用 `npm.cmd view …`），如果能查到，再检查本机配置的 registry 或镜像。[npm 上的包](https://www.npmjs.com/package/java-npm-cli) |
| 提示需要 Node 22 | 用版本管理工具切换到 Node 22 或更高版本，并在运行 jpm 的同一个终端里确认 `node --version`。 |
| 找不到项目清单 | 在生成的应用根目录运行项目命令，而不是在 jpm 源码仓库或某个源码子目录中。 |
| 找不到 JDK | 运行 `jpm jdk list`，选择同时提供 java 和 javac 的完整 JDK，或显式运行 `jpm jdk install <major>`。 |
| JDK 低于编译目标 | 选择不低于 `package.json` 中 `java.version` 的 JDK；不要为了通过而悄悄降低编译目标。 |
| 终端里的 Java 与 jpm 不一致 | 查看 `jpm jdk env` 的输出；如果也想切换当前终端，在 bash/zsh 中执行它。 |
| Maven Wrapper 缺失或不可执行 | 恢复生成的 Wrapper 文件。macOS 和 Linux 用 `chmod +x mvnw` 恢复执行权限。 |
| `package.json does not match pom.xml` | 以 `pom.xml` 为准，`package.json` 里的依赖只是只读副本。用 jpm 给出的 `jpm add` 命令安装 `+` 和 `~` 条目，再运行 `jpm sync` 刷新副本。 |
| `jpm could not edit … safely` | jpm 无法确认这次 POM 修改是否正确，因此没有写入。请自己修改 `pom.xml`，然后运行 `jpm sync`。 |
| `jpm add` 后 Maven 报错 | 依赖仍保留在 `pom.xml` 和 `package.json` 中。修正坐标、版本或网络问题后运行 `jpm install`，或显式移除这条依赖。 |
| Initializr 拒绝某个版本 | 选择 Initializr 当前提供的版本。旧的 Boot/Java 组合不一定仍然可用。 |
| 8080 端口被占用 | 运行 `jpm dev -- -Dspring-boot.run.arguments=--server.port=8081`。 |
| 开发模式下 Java 编译失败 | 阅读 Maven 输出，修复源码后重新保存。编译失败不会触发重启。 |
| 配置或依赖改动没有生效 | 修改依赖、JDK 或构建配置后，停止并重新启动 `jpm dev`。 |
| 请求成功但示例测试失败 | 生成的 HTTP 测试断言初始问候语。修改 Controller 后，运行测试前恢复问候语或同步更新测试预期。 |
| JDK 安装被中断 | 确认没有安装进程仍在运行后，再删除提示中的过期锁。把不完整的安装目录移开，jpm 不会覆盖它。 |

## <a id="network-and-private-repositories"></a>网络与私有仓库

根据终端最后显示的命令和下载内容，判断是哪一个服务需要网络访问。

1. **创建项目**：`jpm create` 从 Spring Initializr 获取模板。检查对该服务的网络或代理设置，或用 `--initializr` 或 `JPM_INITIALIZR_URL` 指定兼容的 HTTPS 镜像。
2. **选择 Java**：运行 `jpm jdk list 21`。如果已经装有 JDK 21，把 `JAVA_HOME` 指向它的安装目录，再重试 `jpm jdk use 21`。IDE 的 Project SDK 也可以使用，只要其 `bin/java` 和 `bin/javac` 都报告版本 21。本机找不到匹配版本时，jpm 才下载 Temurin。元数据和压缩包的镜像分别设置，见[项目配置](configuration.zh-CN.md#environment-variables-and-mirrors)。
3. **启动 Maven Wrapper**：首次运行 `jpm install` 时，Wrapper 可能需要先下载 Maven 本身。如果卡在这一步，检查 `.mvn/wrapper/maven-wrapper.properties` 中的 `distributionUrl`。
4. **解析项目依赖和插件**：如果 Maven 已经启动但从 Central 下载很慢或卡住，按下面的示例创建用户级 `.m2/settings.xml`，再重试 `jpm install`。文件已存在时，只把 `<mirror>` 条目合并到其中的 `<mirrors>`。示例使用阿里云，有团队镜像时请使用团队提供的地址。

```xml
<settings>
  <mirrors>
    <mirror>
      <id>aliyun-central</id>
      <mirrorOf>central</mirrorOf>
      <url>https://maven.aliyun.com/repository/central</url>
    </mirror>
  </mirrors>
</settings>
```

## <a id="before-filing-an-issue"></a>提交 issue 之前

使用 bug 报告模板，附上最小复现、jpm/Node/JDK 版本、操作系统和 CPU 架构、执行的确切命令，以及去除凭据和隐私信息后的输出。说明问题出现在通过 npm 安装的包里，还是源码检出中。写清改动了什么、预期是什么；不要附上完整的私有项目。可以通过 [GitHub Issues](https://github.com/CoderSerio/java-npm/issues) 反馈。

疑似安全漏洞请按 [SECURITY.md](../SECURITY.md) 处理。

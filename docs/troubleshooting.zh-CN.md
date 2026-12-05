# 故障排查

在生成的项目根目录运行 `jpm doctor --json`，查看 Node、JDK、Maven Wrapper 和 POM 的检查结果。

| 现象 | 可以怎么查 |
| --- | --- |
| 找不到 jpm，或 PowerShell 禁止运行脚本 | 用 `npm.cmd install -g java-npm-cli` 安装，再运行 `jpm.cmd --version`。Windows 的 PATH 应包含 `npm.cmd prefix -g` 所显示的目录。macOS 和 Linux 检查 `npm prefix -g` 下的 `bin`。 |
| 找不到项目清单 | 进入 `jpm create` 生成的目录，确认有 `package.json`。 |
| JDK 缺失或版本过低 | 用 `jpm jdk list` 查看本机安装，再用 `jpm jdk use 21` 选择项目所需的主版本。完整 JDK 同时提供 java 和 javac。 |
| POM 有手动改动 | 备份并检查 `pom.xml`，把要保留的依赖声明写入 `package.json`。确认后移走旧 POM，再运行 `jpm sync`。 |
| 添加依赖后 Maven 报错 | 声明可能已保存。检查坐标、版本与 Maven 仓库连通性，再运行 `jpm install`。 |
| 8080 端口被占用 | 运行 `jpm dev -- -Dspring-boot.run.arguments=--server.port=8081`，然后访问 8081 端口。 |
| 保存后没有看到变化 | 先检查 Maven 编译日志。编译错误修复后重新保存；修改依赖、JDK 或构建配置后重新启动 `jpm dev`。 |
| 请求成功但示例测试失败 | 生成的 HTTP 测试断言初始问候语。改了 Controller 后，在运行测试前恢复问候语或同步修改测试预期。 |

## 首次下载

按终端最后执行的命令排查。校园网、公司网络或国内网络访问较慢时，可以先验证卡住的这一步。

1. **创建项目**：`jpm create` 需要访问 Spring Initializr 获取模板。如果连接失败，检查该服务的网络或代理设置。有兼容的 HTTPS 镜像时，可用 `--initializr` 指定地址，或设置 `JPM_INITIALIZR_URL`。
2. **选择 JDK**：先运行 `jpm jdk list 21`。已有 JDK 时，将 `JAVA_HOME` 指向完整的 JDK 21 安装目录，再运行 `jpm jdk use 21`。使用 IntelliJ IDEA 时，可以从 Project SDK 查看安装路径，确认其 `bin` 目录里的 `java -version` 和 `javac -version` 都返回 21。没有匹配版本时 jpm 才会下载 Temurin。Adoptium 元数据与归档使用独立的镜像设置，见[项目配置](configuration.zh-CN.md)。
3. **首次运行 Maven Wrapper**：`jpm install` 先启动项目的 Wrapper。若卡在下载 Maven 发行包，检查 `.mvn/wrapper/maven-wrapper.properties` 中的 `distributionUrl` 是否可访问。
4. **下载依赖或插件**：如果 Maven 已启动，日志卡在 Central，可按下面的示例创建用户目录下的 `.m2/settings.xml`。已有该文件时，只把 `<mirror>` 条目合并到已有的 `<mirrors>`。阿里云是一个可选示例，使用公司仓库时请采用团队提供的地址。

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

保存后在项目目录重试 `jpm install`。

## 报告问题

附上 jpm、Node 和 JDK 版本、系统和 CPU 架构、执行的命令，以及移除凭据和隐私信息的报错。可以通过 [GitHub Issues](https://github.com/CoderSerio/java-npm/issues) 反馈。

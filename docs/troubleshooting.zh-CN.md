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

npm 分发 CLI，Spring Initializr 提供模板，Adoptium 提供 JDK，Maven 仓库提供 Java 依赖和插件。检查失败请求对应的服务。模板或 JDK 的镜像设置见[项目配置](configuration.zh-CN.md)，Maven 仓库使用自己的 settings。

## 报告问题

附上 jpm、Node 和 JDK 版本、系统和 CPU 架构、执行的命令，以及移除凭据和隐私信息的报错。可以通过 [GitHub Issues](https://github.com/CoderSerio/java-npm/issues) 反馈。

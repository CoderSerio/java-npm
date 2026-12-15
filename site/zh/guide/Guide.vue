<template>
<main class="wrap guide-layout" id="main"><aside class="guide-index"><nav aria-label="本页目录">
  <p>入门指南</p><ol><li><a href="#install">安装 jpm</a></li>
<li><a href="#create">创建项目</a></li>
<li><a href="#dev">看一次改动生效</a></li>
<li><a href="#build">添加依赖并打包</a></li></ol></nav></aside>
<div class="guide-copy"><header><h1>跑起你的第一个 Spring Boot 应用</h1><p class="guide-intro">从一个空目录开始。跟着做完，你会得到一个本地 HTTP 接口、一份能通过的测试，以及一个可以用 Java 直接运行的 JAR。</p></header>
<section id="install"><h2>安装 jpm</h2><p>准备好 Windows、macOS 或 Linux，以及 Node.js 22 或更高版本。本教程将创建一个单模块 Spring MVC 应用。首次安装和创建项目需要联网。</p>
<pre><code>npm install -g java-npm-cli
jpm --version</code></pre>
<p>如果 PowerShell 提示禁止运行脚本，可以使用 <code>npm.cmd</code> 和 <code>jpm.cmd</code>。安装和启动命令见 <a href="../docs/#windows-powershell">PowerShell 说明</a>。</p>
<p>也可以用 <code>brew install coderserio/tap/jpm</code> 一并安装 CLI 和 Node。</p></section>
<section id="create"><h2>创建项目</h2><pre><code>jpm create hello-jpm -y
cd hello-jpm</code></pre>
<p>Spring Initializr 提供项目模板和 Maven Wrapper。jpm 加入控制器和 HTTP 测试。项目的 <code>.jpmrc</code> 会记录选定的 Java 版本，系统的 Java 不受影响。如果创建时提示运行 <code>jpm jdk use</code>，请在项目目录中执行提示中的完整命令，再启动应用。</p>
<p><a href="../docs/troubleshooting/#network-and-private-repositories">国内首次安装较慢？按下载阶段排查</a></p></section>
<section id="dev"><h2>看一次改动生效</h2><p>启动开发服务，保持这个终端开启。首次运行会下载项目依赖。</p>
<pre><code>jpm dev</code></pre>
<p>等 Spring Boot 启动后，打开 <code>localhost:8080</code>，或在另一个终端请求根路径。</p>
<pre><code>$ curl http://localhost:8080/
{&quot;message&quot;:&quot;Hello from jpm!&quot;}</code></pre>
<p>打开 <code>src/main/java/com/example/hellojpm/HelloController.java</code>，改一句问候语并保存。<code>jpm dev</code> 会自己编译改动，用什么编辑器都可以。等 DevTools 重启后再次运行 curl，就能看到新内容。运行测试前，把问候语改回原文，或同步更新 <code>JpmHelloTests.java</code> 中的预期结果。</p></section>
<section id="build"><h2>添加依赖并打包</h2><p>按 Ctrl+C 停止开发服务，在项目目录里加入 Spring 的校验依赖，再运行测试。</p>
<pre><code>jpm add org.springframework.boot:spring-boot-starter-validation
jpm test
jpm build</code></pre>
<p><code>jpm add</code> 把依赖加到 <code>pom.xml</code>，并刷新 <code>package.json</code> 里 <code>java.dependencies</code> 的只读副本。<code>jpm build</code> 调用 Maven 执行测试、打包。要在 bash 或 zsh 中运行产出的 JAR，可以先让当前终端使用项目选定的 JDK。</p>
<pre><code>eval &quot;$(jpm jdk env)&quot;
java -jar target/hello-jpm-0.0.1-SNAPSHOT.jar</code></pre></section>
<section class="guide-more"><h2>继续探索</h2><p>遇到环境问题，可以先在项目目录运行 <code>jpm doctor</code>。下面的文档整理了命令参数、项目配置与常见问题。</p><ul><li><a href="../docs/">命令速查</a></li>
<li><a href="../docs/configuration/">JDK 和项目配置</a></li>
<li><a href="../docs/troubleshooting/">常见问题</a></li></ul></section>
</div></main>
<footer class="site-footer"><div class="wrap footer-row">
  <a class="brand" href="../" aria-label="jpm 首页">
    <img :src="'../../wordmark-dark.png'" width="320" height="247" alt="">
  </a>
  <nav class="footer-links" aria-label="项目链接"><a href="https://www.npmjs.com/package/java-npm-cli">npm</a><a href="https://github.com/CoderSerio/java-npm">GitHub</a><a href="https://github.com/CoderSerio/java-npm/blob/HEAD/LICENSE">MIT 许可证</a></nav></div></footer>
</template>

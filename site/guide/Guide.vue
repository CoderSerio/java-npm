<template>
<main class="wrap guide-layout" id="main"><aside class="guide-index"><nav aria-label="On this page">
  <p>Getting started</p><ol><li><a href="#install">Install jpm</a></li>
<li><a href="#create">Create the project</a></li>
<li><a href="#dev">See a change in your browser</a></li>
<li><a href="#build">Add a dependency and build</a></li></ol></nav></aside>
<div class="guide-copy"><header><h1>Your first Spring Boot app</h1><p class="guide-intro">Start with an empty directory. By the end you’ll have a local HTTP endpoint, a passing test and a JAR you can run with Java.</p></header>
<section id="install"><h2>Install jpm</h2><p>Use Windows, macOS or Linux with Node.js 22 or newer. This guide creates a single-module Spring MVC app. Allow network access for the first setup.</p>
<pre><code>npm install -g java-npm-cli
jpm --version</code></pre>
<p>In PowerShell, if script execution is restricted, use <code>npm.cmd</code> and <code>jpm.cmd</code>. See the <a href="../docs/#windows-powershell">PowerShell commands</a> for selecting Java in your shell.</p>
<p>On Homebrew, <code>brew install coderserio/tap/jpm</code> installs the CLI and Node together.</p></section>
<section id="create"><h2>Create the project</h2><pre><code>jpm create hello-jpm -y
cd hello-jpm</code></pre>
<p>Spring Initializr supplies the template and Maven Wrapper. jpm adds a controller and an HTTP test. It records the Java version in <code>.jpmrc</code> without changing your system Java. If the output includes a <code>jpm jdk use</code> command, run it as shown in the project directory before starting the app.</p>
<p><a href="../docs/troubleshooting/#network-and-private-repositories">Troubleshoot a slow or failed first download</a></p></section>
<section id="dev"><h2>See a change in your browser</h2><p>Start the application and leave this terminal running. The first run downloads the project’s dependencies.</p>
<pre><code>jpm dev</code></pre>
<p>Once Spring Boot starts, open <code>localhost:8080</code> or try the endpoint in a second terminal.</p>
<pre><code>$ curl http://localhost:8080/
{&quot;message&quot;:&quot;Hello from jpm!&quot;}</code></pre>
<p>Open <code>src/main/java/com/example/hellojpm/HelloController.java</code> and edit the greeting. Save, and <code>jpm dev</code> compiles the change itself, in any editor. Wait for the DevTools restart, then run curl again. Restore the greeting before running tests, or update the matching expectation in <code>JpmHelloTests.java</code>.</p></section>
<section id="build"><h2>Add a dependency and build</h2><p>Stop the dev server with Ctrl+C. In the project directory, add Spring’s validation starter and run the tests.</p>
<pre><code>jpm add org.springframework.boot:spring-boot-starter-validation
jpm test
jpm build</code></pre>
<p><code>jpm add</code> adds the dependency to <code>pom.xml</code> and refreshes the read-only copy under <code>java.dependencies</code> in <code>package.json</code>. <code>jpm build</code> runs Maven’s package phase, including tests. To launch the resulting JAR from bash or zsh, select the project’s JDK in this shell.</p>
<pre><code>eval &quot;$(jpm jdk env)&quot;
java -jar target/hello-jpm-0.0.1-SNAPSHOT.jar</code></pre></section>
<section class="guide-more"><h2>Keep going</h2><p>Run <code>jpm doctor</code> from the project directory for an environment check. These references cover the individual commands and common setup problems.</p><ul><li><a href="../docs/#command-overview">All commands</a></li>
<li><a href="../docs/configuration/">JDK and project configuration</a></li>
<li><a href="../docs/troubleshooting/">Troubleshooting</a></li></ul></section>
</div></main>
<footer class="site-footer"><div class="wrap footer-row">
  <a class="brand" href="../" aria-label="jpm home">
    <img :src="'../wordmark-dark.png'" width="320" height="247" alt="">
  </a>
  <nav class="footer-links" aria-label="Project links"><a href="https://www.npmjs.com/package/java-npm-cli">npm</a><a href="https://github.com/CoderSerio/java-npm">GitHub</a><a href="https://github.com/CoderSerio/java-npm/blob/HEAD/LICENSE">MIT license</a></nav></div></footer>
</template>

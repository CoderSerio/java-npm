# Demo recording script

Aim for a 45–60 second edited walkthrough. Install jpm with `npm install -g java-npm-cli` and start in a new disposable directory. Use Node.js 22+ on Windows, macOS or Linux. Check network access, the Maven cache and the application port before recording. Label edits that shorten download time.

| Segment | Action | Explanation |
| --- | --- | --- |
| 0–8 s | Show `jpm --version`, then `jpm create demo -y` | A Spring MVC starting point from Initializr |
| 8–18 s | `cd demo`. If `jpm create` printed a `jpm jdk use` command, run it as shown. Show `pom.xml`, the dependency copy in `package.json`, and `.jpmrc` | Maven dependencies in the POM, a read-only copy in JSON, and a JDK choice for this project |
| 18–28 s | `jpm install`, then `jpm doctor` | Maven resolves dependencies; doctor checks the environment |
| 28–45 s | Start `jpm dev`. In another terminal run `curl http://localhost:8080/`, edit the controller and run curl again | The initial response is `{"message":"Hello from jpm!"}`. After compilation and a DevTools restart, the response shows your edit. |
| 45–60 s | Stop dev with Ctrl-C, restore the original greeting, run `jpm build`, then show the JAR | The generated HTTP test checks the greeting while Maven packages the application |

Use a second terminal or browser for the HTTP response. Find the generated controller under `src/main/java`; change only the response string and wait for a successful restart. Do not show a successful response over a failed compile. If port 8080 is occupied, pass `-- -Dspring-boot.run.arguments=--server.port=8081` to `dev` and use that port consistently.

End with the [product page](https://coderserio.github.io/java-npm/) and `npm install -g java-npm-cli`. Include the output of `jpm --version` and the Node.js and platform requirements in the caption. Use clean terminal paths and public registry URLs.

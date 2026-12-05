<script setup>
import { computed, onMounted } from 'vue'
import { useData, useRouter } from 'vitepress'
import Header from './Header.vue'
import { base, commandId, topics } from '../routes.js'
import enCommands from '../../../docs/cli.md?raw'
import zhCommands from '../../../docs/cli.zh-CN.md?raw'

const { page } = useData()
const path = computed(() => page.value.relativePath.replace(/index\.md$/, ''))
const zh = computed(() => path.value.startsWith('zh/'))
const home = computed(() => path.value === '' || path.value === 'zh/')
const docs = computed(() => path.value.includes('docs/'))
const local = computed(() => base + (zh.value ? 'zh/' : ''))
const commands = computed(() => Array.from((zh.value ? zhCommands : enCommands).matchAll(/^### `(jpm(?: [a-z-]+)*)`$/gm), m => m[1])
  .sort((a, b) => commandId(a).localeCompare(commandId(b), 'en')))

// Production serves independent static pages. Match that navigation in the dev server.
const router = useRouter()
if (import.meta.env.DEV) onMounted(() => {
  router.onBeforeRouteChange = href => {
    const target = new URL(href, location.href)
    if (target.pathname !== location.pathname) { location.assign(target); return false }
  }
  for (const file of home.value ? ['app.js', 'hero.js'] : ['app.js']) {
    const script = document.createElement('script')
    script.src = base + file
    document.body.append(script)
  }
})
</script>

<template>
  <div v-if="page.isNotFound" class="guide-page">
    <a class="guide-skip" href="#main">Skip to content</a>
    <Header path="" :zh="false"/>
    <main id="main" class="wrap not-found">
      <p class="eyebrow">404</p>
      <h1>This page doesn’t exist.</h1>
      <p lang="zh-CN">页面不存在。</p>
      <nav aria-label="Pages"><a class="btn primary" :href="base">Home · 首页</a><a class="btn ghost" :href="base + 'guide/'">Quick start</a><a class="btn ghost" :href="base + 'zh/guide/'">快速上手</a><a class="btn ghost" :href="base + 'docs/'">Docs</a></nav>
    </main>
  </div>
  <div v-else :class="{ 'guide-page': !home }">
    <a :class="home ? 'skip' : 'guide-skip'" href="#main">{{ zh ? '跳到正文' : 'Skip to content' }}</a>
    <Header :path="path" :zh="zh"/>
    <template v-if="docs">
      <main id="main" class="wrap guide-layout">
        <aside class="guide-index docs-index">
          <nav :aria-label="zh ? '文档' : 'Docs'"><p>{{ zh ? '文档' : 'Docs' }}</p><ol>
            <li v-for="topic in topics" :key="topic.path"><a :href="local + topic.path" :aria-current="path.replace(/^zh\//,'') === topic.path ? 'page' : undefined">{{ zh ? topic.zh : topic.en }}</a></li>
          </ol></nav>
          <details class="command-index" open>
            <summary>{{ zh ? '命令索引' : 'Command index' }}</summary>
            <nav :aria-label="zh ? '命令索引' : 'Command index'"><ol>
              <li v-for="name in commands" :key="name"><a :href="local + 'docs/#' + commandId(name)"><code>{{ name.replace(/^jpm /, '') }}</code></a></li>
            </ol></nav>
          </details>
        </aside>
        <article class="guide-copy reference"><Content/></article>
      </main>
      <footer class="site-footer"><div class="wrap footer-row">
        <a href="https://www.npmjs.com/package/java-npm-cli">npm</a><a href="https://github.com/CoderSerio/java-npm">GitHub</a><a href="index.md">Markdown</a><a :href="base + 'llms.txt'">llms.txt</a>
      </div></footer>
    </template>
    <Content v-else/>
  </div>
</template>

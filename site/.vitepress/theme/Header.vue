<script setup>
import { useData } from 'vitepress'
import { base, translations } from '../routes.js'

const props = defineProps({ path: String, zh: Boolean })
const { theme } = useData()
const localized = (en, zh) => props.zh ? zh : en
</script>

<template>
  <header class="site-header">
    <nav class="wrap nav" :aria-label="localized('Main navigation', '主导航')">
      <a class="brand" :href="translations('')[zh ? 'zh-CN' : 'en']" :aria-label="localized('jpm home', 'jpm 首页')">
        <img :src="base + 'wordmark-dark.png'" width="320" height="247" alt="">
      </a>
      <div class="navlinks">
        <a :href="base + (zh ? 'zh/' : '') + 'guide/'" :aria-current="path.endsWith('guide/') ? 'page' : undefined">{{ localized('Quick start', '快速上手') }}</a>
        <a :href="base + (zh ? 'zh/' : '') + 'docs/'" :aria-current="path.endsWith('docs/') ? 'page' : path.includes('docs/') ? 'location' : undefined">{{ localized('Docs', '文档') }}</a>
        <a class="nav-icon repo-stars" href="https://github.com/CoderSerio/java-npm" :title="localized('GitHub stars', 'GitHub 仓库星标')">
          <svg aria-hidden="true" width="20" height="20" fill="currentColor"><use :href="base + 'nav-icons.svg#github'"/></svg>
          <span class="sr-only">{{ localized('GitHub stars: ', 'GitHub 仓库星标：') }}</span>
          <svg aria-hidden="true" width="14" height="14"><use :href="base + 'nav-icons.svg#star'"/></svg>
          <span data-star-count>{{ theme.stars }}</span>
        </a>
        <details class="language-picker">
          <summary class="nav-icon" :aria-label="localized('Select language', '选择语言')" :title="localized('Select language', '选择语言')">
            <svg aria-hidden="true" width="21" height="21"><use :href="base + 'nav-icons.svg#languages'"/></svg>
          </summary>
          <div class="language-options">
            <a :href="translations(path).en" lang="en" hreflang="en" :aria-current="zh ? undefined : 'page'">English</a>
            <a :href="translations(path)['zh-CN']" lang="zh-CN" hreflang="zh-CN" :aria-current="zh ? 'page' : undefined">简体中文</a>
          </div>
        </details>
      </div>
    </nav>
  </header>
</template>

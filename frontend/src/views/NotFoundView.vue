<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
</script>

<template>
  <div class="container page">
    <div class="not-found">
      <span class="nf-code mono">404</span>
      <h1 class="page-title">这个区块上什么都没有</h1>
      <p class="lead">你访问的页面不存在，或者对应的任务记录已被移除。</p>
      <div class="row row-wrap">
        <RouterLink to="/" class="btn btn-primary"><AppIcon name="arrow-left" :size="16" /> 返回首页</RouterLink>
        <RouterLink to="/tasks" class="btn btn-ghost">浏览任务大厅 <AppIcon name="arrow-right" :size="16" /></RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  min-height: 52vh;
  text-align: center;
}
.nf-code {
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--lime-soft);
  color: var(--lime-ink);
  font-size: 13px;
  font-weight: 600;
}
</style>

<template>
  <div class="not-found-wrap">
    <div class="not-found-card">
      <div class="code">404</div>
      <h2 class="title">页面不存在</h2>
      <p class="desc">该页面可能已被移除或改名，也可能是地址输入有误。</p>
      <div class="actions">
        <el-button type="primary" @click="goHome">返回首页</el-button>
        <el-button @click="goBack">返回上一页</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

const router = useRouter()

const goHome = () => {
  router.push('/dashboard')
}

const goBack = () => {
  // 无历史栈时（直接粘贴链接进入）回退会失败，兜底回看板
  if (window.history.length > 1) {
    router.back()
  } else {
    router.push('/dashboard')
  }
}
</script>

<style scoped>
.not-found-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 220px);
}

.not-found-card {
  text-align: center;
  padding: var(--app-space-6) 56px;
}

.code {
  font-size: 64px;
  font-weight: 600;
  line-height: 1;
  color: var(--app-text-4);
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

.title {
  margin: var(--app-space-4) 0 var(--app-space-2);
  font-size: var(--app-font-xl);
  font-weight: 600;
  color: var(--app-text-1);
}

.desc {
  margin: 0 0 var(--app-space-5);
  font-size: var(--app-font-base);
  color: var(--app-text-3);
}

.actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--app-space-3);
}
</style>

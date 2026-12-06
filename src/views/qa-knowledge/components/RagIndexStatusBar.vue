<script setup lang="ts">
import { Refresh } from '@element-plus/icons-vue'
import type { RagStatsVO, RagSyncSummaryVO } from '@/api/qa-knowledge'

defineProps<{
  stats: RagStatsVO | null
  loading: boolean
  syncing: boolean
  lastSummary: RagSyncSummaryVO | null
}>()

const emit = defineEmits<{
  refresh: []
  rebuild: [force: boolean]
}>()
</script>

<template>
  <el-card shadow="never" class="rag-status-card">
    <div class="rag-status-row">
      <div class="rag-status-main">
        <span class="rag-status-label">向量检索索引</span>
        <span class="rag-status-metric">
          活跃分块：<strong>{{ stats ? stats.activeChunkCount : '-' }}</strong>
        </span>

        <el-tag
          size="small"
          effect="plain"
          :type="stats?.embeddingAvailable ? 'success' : 'info'"
        >
          向量模型：{{ stats?.embeddingAvailable ? stats.embeddingModel : '未启用' }}
        </el-tag>

        <el-tag
          size="small"
          effect="plain"
          :type="stats?.rerankAvailable ? 'success' : 'info'"
        >
          精排模型：{{ stats?.rerankAvailable ? stats.rerankModel : '未启用' }}
        </el-tag>

        <span class="rag-status-meta">
          拒答阈值 {{ stats ? stats.minScore : '-' }} · Top {{ stats ? stats.topN : '-' }}
        </span>
      </div>

      <div class="rag-status-actions">
        <el-button
          size="small"
          :icon="Refresh"
          :loading="loading"
          :disabled="syncing"
          @click="emit('refresh')"
        >
          刷新状态
        </el-button>
        <el-button
          type="primary"
          plain
          size="small"
          :loading="syncing"
          @click="emit('rebuild', false)"
        >
          增量同步
        </el-button>
        <el-button
          size="small"
          :disabled="syncing"
          @click="emit('rebuild', true)"
        >
          强制重建
        </el-button>
      </div>
    </div>

    <div v-if="lastSummary" class="rag-sync-summary">
      最近同步：共处理 {{ lastSummary.totalKnowledge }} 条（跳过未变更
      {{ lastSummary.skippedKnowledge }} 条），生成分块 {{ lastSummary.totalChunks }} 个，新嵌入
      {{ lastSummary.embeddedChunks }} 块，耗时 {{ lastSummary.costMs }} ms
    </div>
  </el-card>
</template>

<style scoped>
.rag-status-card {
  border-radius: var(--app-radius-md);
  border: 1px solid var(--app-border-light);
}

.rag-status-card :deep(.el-card__body) {
  padding: 12px 16px;
}

.rag-status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rag-status-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--app-text-1);
}

.rag-status-label {
  font-weight: 600;
  color: var(--app-text-1);
}

.rag-status-metric {
  color: var(--app-text-2);
}

.rag-status-metric strong {
  color: var(--app-primary);
  font-weight: 600;
}

.rag-status-meta {
  font-size: 12px;
  color: var(--app-text-2);
}

.rag-status-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rag-sync-summary {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--app-border-light);
  font-size: 12px;
  color: var(--app-text-2);
}
</style>

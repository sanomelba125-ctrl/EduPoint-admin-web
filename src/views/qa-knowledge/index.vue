<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import { Search, Refresh, Plus, Edit, Delete, View, Cpu } from '@element-plus/icons-vue'
import {
  getQaKnowledgePage,
  createQaKnowledge,
  updateQaKnowledge,
  deleteQaKnowledge,
  toggleQaKnowledgeStatus,
  getQaKnowledgeRagStats,
  rebuildQaKnowledgeRagIndex,
  type QaKnowledgeVO,
  type QaKnowledgeDTO,
  type QaKnowledgeQuery,
  type RagStatsVO,
  type RagSyncSummaryVO
} from '@/api/qa-knowledge'
import { usePageList } from '@/hooks/usePageList'
import RagIndexStatusBar from './components/RagIndexStatusBar.vue'

// 知识库分类字典与标签样式定义
const categoryMap: Record<
  string,
  { label: string; tagType: 'primary' | 'success' | 'warning' | 'danger' | 'info' }
> = {
  SCORE: { label: '积分说明', tagType: 'warning' },
  ACTIVITY: { label: '活动打卡', tagType: 'primary' },
  GIFT: { label: '礼品兑换', tagType: 'danger' },
  RULE: { label: '平台规则', tagType: 'success' },
  OTHER: { label: '其他咨询', tagType: 'info' }
}

const getCategoryLabel = (category: string) => categoryMap[category]?.label || category
const getCategoryTagType = (category: string) => categoryMap[category]?.tagType || 'info'

// 列表与分页状态管理
const {
  loading,
  list: knowledgeList,
  total,
  queryParams,
  load: fetchKnowledge,
  handleSearch,
  handleReset,
  handleCurrentChange,
  handleSizeChange
} = usePageList<Omit<QaKnowledgeQuery, 'page' | 'size'>, QaKnowledgeVO>({
  initialFilters: {
    keyword: '',
    category: undefined,
    status: undefined
  },
  fetcher: (params) => {
    return getQaKnowledgePage({
      ...params,
      keyword: params.keyword?.trim() || undefined,
      category: params.category || undefined,
      status: params.status !== undefined && params.status !== '' ? Number(params.status) : undefined
    })
  }
})

// KPI 统计指标计算
const activeCount = computed(() => {
  return knowledgeList.value.filter((item) => item.status === 1).length
})

const totalConsultations = computed(() => {
  return knowledgeList.value.reduce((acc, cur) => acc + (cur.viewCount || 0), 0)
})

// 新增 / 编辑弹窗表单状态
const dialogVisible = ref(false)
const dialogTitle = ref('新增知识库条目')
const isEdit = ref(false)
const submitLoading = ref(false)
const formRef = ref<FormInstance>()

const formData = reactive<QaKnowledgeDTO>({
  id: undefined,
  category: 'SCORE',
  question: '',
  answer: '',
  keywords: '',
  sortOrder: 1,
  status: 1
})

const formRules = reactive<FormRules>({
  category: [{ required: true, message: '请选择知识分类', trigger: 'change' }],
  question: [
    { required: true, message: '请输入常见问题标题或意图', trigger: 'blur' },
    { min: 3, max: 200, message: '问题长度在 3 到 200 个字符之间', trigger: 'blur' }
  ],
  answer: [
    { required: true, message: '请输入官方权威解答正文', trigger: 'blur' },
    { min: 5, max: 1000, message: '解答内容在 5 到 1000 个字符之间', trigger: 'blur' }
  ],
  sortOrder: [{ required: true, message: '请输入排序权重', trigger: 'blur' }]
})

// 打开新增弹窗
const openCreateDialog = () => {
  isEdit.value = false
  dialogTitle.value = '新增问答知识库条目'
  formData.id = undefined
  formData.category = 'SCORE'
  formData.question = ''
  formData.answer = ''
  formData.keywords = ''
  formData.sortOrder = 1
  formData.status = 1
  dialogVisible.value = true
}

// 打开编辑弹窗
const openEditDialog = (row: QaKnowledgeVO) => {
  isEdit.value = true
  dialogTitle.value = `编辑知识库条目 - #${row.id}`
  formData.id = row.id
  formData.category = row.category
  formData.question = row.question
  formData.answer = row.answer
  formData.keywords = row.keywords || ''
  formData.sortOrder = row.sortOrder ?? 1
  formData.status = row.status ?? 1
  dialogVisible.value = true
}

// 提交表单
const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    submitLoading.value = true
    try {
      if (isEdit.value && formData.id) {
        await updateQaKnowledge(formData)
        ElMessage.success('知识库条目已成功更新')
      } else {
        await createQaKnowledge(formData)
        ElMessage.success('知识库条目新增成功')
      }
      dialogVisible.value = false
      fetchKnowledge()
      fetchRagStats(true)
    } catch (err: any) {
      ElMessage.error(err.message || '操作失败，请重试')
    } finally {
      submitLoading.value = false
    }
  })
}

// 启停状态切换
const handleToggleStatus = async (row: QaKnowledgeVO) => {
  const newStatus = row.status === 1 ? 0 : 1
  const actionText = newStatus === 1 ? '启用' : '禁用'
  try {
    if (newStatus === 0) {
      await ElMessageBox.confirm(
        `确定要禁用知识条目【${row.question}】吗？禁用后学生端提问将不再自动匹配该条解答。`,
        '状态停用确认',
        {
          confirmButtonText: '确定停用',
          cancelButtonText: '取消',
          type: 'warning'
        }
      )
    }
    await toggleQaKnowledgeStatus(row.id, newStatus)
    row.status = newStatus
    ElMessage.success(`知识条目已成功${actionText}`)
    fetchRagStats(true)
  } catch (err: any) {
    if (err !== 'cancel') {
      ElMessage.error(err.message || '状态切换失败')
    }
  }
}

// 删除知识库条目
const handleDelete = async (row: QaKnowledgeVO) => {
  try {
    await ElMessageBox.confirm(
      `确定要彻底删除问题【${row.question}】吗？删除后知识库将无法恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
    await deleteQaKnowledge(row.id)
    ElMessage.success('知识库条目已删除')
    fetchKnowledge()
    fetchRagStats(true)
  } catch (err: any) {
    if (err !== 'cancel') {
      ElMessage.error(err.message || '删除失败')
    }
  }
}

// 学生端问答模拟预览
const previewVisible = ref(false)
const previewRecord = ref<QaKnowledgeVO | null>(null)

const openPreview = (row: QaKnowledgeVO) => {
  previewRecord.value = row
  previewVisible.value = true
}

// 关键词解析工具函数
const parseKeywords = (keywords?: string): string[] => {
  if (!keywords) return []
  return keywords
    .split(/[,，]/)
    .map((k) => k.trim())
    .filter(Boolean)
}

// 格式化时间
const formatTime = (timeStr?: string) => {
  if (!timeStr) return '-'
  return timeStr.replace('T', ' ').substring(0, 19)
}

const router = useRouter()
const goToAiSimulator = () => {
  router.push('/ai-simulator')
}

// Hybrid RAG 索引运维状态条
const ragStats = ref<RagStatsVO | null>(null)
const ragStatsLoading = ref(false)
const ragSyncing = ref(false)
const lastRagSummary = ref<RagSyncSummaryVO | null>(null)

const fetchRagStats = async (silent = false) => {
  ragStatsLoading.value = true
  try {
    ragStats.value = await getQaKnowledgeRagStats(silent)
  } catch {
    if (!silent) {
      ElMessage.warning('获取向量索引状态失败，请稍后重试')
    }
  } finally {
    ragStatsLoading.value = false
  }
}

const handleRebuildRag = async (force: boolean) => {
  if (force) {
    try {
      await ElMessageBox.confirm(
        '强制全量重建将对全部启用知识条目重新生成向量，可能产生额外模型调用耗时，确定继续吗？',
        '强制重建索引',
        {
          confirmButtonText: '确定重建',
          cancelButtonText: '取消',
          type: 'warning'
        }
      )
    } catch {
      return
    }
  }

  ragSyncing.value = true
  try {
    const summary = await rebuildQaKnowledgeRagIndex(force)
    lastRagSummary.value = summary
    ElMessage.success(
      force
        ? `全量重建完成：更新 ${summary.totalChunks} 个分块，耗时 ${summary.costMs} ms`
        : `增量同步完成：跳过 ${summary.skippedKnowledge} 条，嵌入 ${summary.embeddedChunks} 块`
    )
    await fetchRagStats(true)
  } catch (err: any) {
    if (!err?.handled) {
      ElMessage.error(err?.message || '索引同步失败，请稍后重试')
    }
  } finally {
    ragSyncing.value = false
  }
}

onMounted(() => {
  fetchRagStats(true)
})
</script>

<template>
  <div class="page">
    <!-- 顶部指标 -->
    <div class="kpi-row is-3">
      <div class="kpi-item">
        <div class="kpi-label">问答条目</div>
        <div class="kpi-value">{{ total }}<span class="kpi-unit">条</span></div>
      </div>
      <div class="kpi-item">
        <div class="kpi-label">本页启用中</div>
        <div class="kpi-value">{{ activeCount }}<span class="kpi-unit">条</span></div>
      </div>
      <div class="kpi-item">
        <div class="kpi-label">本页累计查阅</div>
        <div class="kpi-value">{{ totalConsultations }}<span class="kpi-unit">次</span></div>
      </div>
    </div>

    <!-- 向量检索索引状态与运维操作条 -->
    <RagIndexStatusBar
      :stats="ragStats"
      :loading="ragStatsLoading"
      :syncing="ragSyncing"
      :last-summary="lastRagSummary"
      @refresh="fetchRagStats(false)"
      @rebuild="handleRebuildRag"
    />

    <!-- 检索与操作卡片 -->
    <el-card shadow="never" class="filter-card">
      <el-form :inline="true" :model="queryParams" class="filter-form">
        <el-form-item label="知识分类">
          <el-select
            v-model="queryParams.category"
            placeholder="全部分类"
            clearable
            style="width: 150px;"
            @change="handleSearch"
          >
            <el-option
              v-for="(val, key) in categoryMap"
              :key="key"
              :label="val.label"
              :value="key"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="关键词检索">
          <el-input
            v-model="queryParams.keyword"
            placeholder="检索问题标题或关联词..."
            clearable
            style="width: 240px;"
            @keyup.enter="handleSearch"
          />
        </el-form-item>

        <el-form-item label="状态">
          <el-select
            v-model="queryParams.status"
            placeholder="全部状态"
            clearable
            style="width: 120px;"
            @change="handleSearch"
          >
            <el-option label="已启用" :value="1" />
            <el-option label="已禁用" :value="0" />
          </el-select>
        </el-form-item>

        <el-form-item>
          <el-button type="primary" :icon="Search" @click="handleSearch">查询</el-button>
          <el-button :icon="Refresh" @click="handleReset">重置</el-button>
        </el-form-item>

        <div class="filter-right">
          <el-button :icon="Cpu" @click="goToAiSimulator">AI 对话测试</el-button>
          <el-button type="primary" :icon="Plus" @click="openCreateDialog">新增问答</el-button>
        </div>
      </el-form>
    </el-card>

    <!-- 知识库列表表格卡片 -->
    <el-card shadow="never" class="table-card">
      <el-table
        v-loading="loading"
        max-height="max(300px, 100vh - 496px)"
        :data="knowledgeList"
        stripe
        style="width: 100%"
        row-key="id"
      >
        <el-table-column label="编号" width="86">
          <template #default="{ row }">
            <span class="qa-code">#QA{{ String(row.id).padStart(3, '0') }}</span>
          </template>
        </el-table-column>

        <el-table-column label="分类" width="100">
          <template #default="{ row }">
            <el-tag :type="getCategoryTagType(row.category)" effect="light" size="small">
              {{ getCategoryLabel(row.category) }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="常见问题 / 匹配意图" min-width="185" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="question-title">{{ row.question }}</div>
          </template>
        </el-table-column>

        <el-table-column label="官方标准解答内容" min-width="200">
          <template #default="{ row }">
            <el-tooltip
              placement="top"
              :show-after="300"
              effect="dark"
              popper-class="qa-tooltip-popper"
            >
              <template #content>
                <div style="max-width: 380px; line-height: 1.6; white-space: pre-wrap;">
                  {{ row.answer }}
                </div>
              </template>
              <div class="answer-text">{{ row.answer }}</div>
            </el-tooltip>
          </template>
        </el-table-column>

        <el-table-column label="匹配关键词" min-width="160">
          <template #default="{ row }">
            <div class="tags-wrap">
              <el-tag
                v-for="(k, idx) in parseKeywords(row.keywords)"
                :key="idx"
                size="small"
                effect="plain"
                class="keyword-tag"
              >
                {{ k }}
              </el-tag>
              <span v-if="!row.keywords" class="empty-text">-</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="查阅热度" width="95" align="center">
          <template #default="{ row }">
            <div class="view-count-badge">
              <el-icon class="view-icon"><View /></el-icon>
              <span>{{ row.viewCount || 0 }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="权重" width="76" align="center" prop="sortOrder" />

        <el-table-column label="生效状态" width="95" align="center">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status === 1"
              style="--el-switch-on-color: var(--app-success); --el-switch-off-color: var(--app-border);"
              @change="handleToggleStatus(row)"
            />
          </template>
        </el-table-column>

        <el-table-column label="操作" width="216" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" :icon="View" size="small" @click="openPreview(row)">
              预览
            </el-button>
            <el-button link type="primary" :icon="Edit" size="small" @click="openEditDialog(row)">
              编辑
            </el-button>
            <el-button link type="danger" :icon="Delete" size="small" @click="handleDelete(row)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 底部分页器 -->
      <div class="pagination-wrapper">
        <el-pagination
          :current-page="queryParams.page"
          :page-size="queryParams.size"
          :page-sizes="[10, 20, 50]"
          :total="total"
          background
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- 新增 / 编辑知识库条目弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="640px"
      append-to-body
      destroy-on-close
      class="qa-dialog"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="110px"
        label-position="right"
      >
        <el-form-item label="知识分类" prop="category">
          <el-select v-model="formData.category" placeholder="请选择分类" style="width: 100%;">
            <el-option
              v-for="(val, key) in categoryMap"
              :key="key"
              :label="val.label"
              :value="key"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="问题意图" prop="question">
          <el-input
            v-model="formData.question"
            placeholder="例如：如何获得活动积分？积分有什么用？"
            maxlength="200"
            show-word-limit
          />
        </el-form-item>

        <el-form-item label="官方解答" prop="answer">
          <el-input
            v-model="formData.answer"
            type="textarea"
            :rows="6"
            placeholder="请输入权威准确的解答内容，支持换行排版..."
            maxlength="1000"
            show-word-limit
          />
        </el-form-item>

        <el-form-item label="检索关键词" prop="keywords">
          <el-input
            v-model="formData.keywords"
            placeholder="多个关键词用英文逗号分隔，例如：积分, 获得, 打卡, 兑换"
          />
          <div class="form-tip">学生提问命中关键词时，这条解答的匹配优先级更高。</div>
        </el-form-item>

        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="排序权重" prop="sortOrder">
              <el-input-number
                v-model="formData.sortOrder"
                :min="1"
                :max="9999"
                controls-position="right"
                style="width: 100%;"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="启用状态">
              <el-radio-group v-model="formData.status">
                <el-radio :value="1">立即启用</el-radio>
                <el-radio :value="0">暂存禁用</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <template #footer>
        <div class="dialog-footer">
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitLoading" @click="handleSubmit">
            确认保存
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 学生端提问效果预览 -->
    <el-dialog
      v-model="previewVisible"
      title="学生端提问效果预览"
      width="520px"
      append-to-body
      destroy-on-close
    >
      <div v-if="previewRecord" class="chat-preview-container">
        <div class="preview-meta-bar">
          <span class="meta-tag">{{ getCategoryLabel(previewRecord.category) }}</span>
          <span class="meta-view">查阅 {{ previewRecord.viewCount }} 次</span>
        </div>

        <div class="chat-mockup-body">
          <!-- 学生提问气泡 -->
          <div class="mockup-row user-row">
            <div class="user-bubble">
              {{ previewRecord.question }}
            </div>
            <div class="avatar user-avatar">学</div>
          </div>

          <!-- AI 客服官方解答气泡 -->
          <div class="mockup-row ai-row">
            <div class="avatar ai-avatar">
              <el-icon><Cpu /></el-icon>
            </div>
            <div class="ai-bubble-box">
              <div class="bubble-header">
                <span class="ai-name">校园助手</span>
                <span class="authority-badge">来自知识库</span>
              </div>
              <div class="bubble-content">
                {{ previewRecord.answer }}
              </div>
            </div>
          </div>
        </div>

        <div class="preview-footer-info">
          <div class="info-item">
            <span class="label">检索关键词</span>
            <span class="value">{{ previewRecord.keywords || '无' }}</span>
          </div>
          <div class="info-item">
            <span class="label">最后更新</span>
            <span class="value">{{ formatTime(previewRecord.updateTime) }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>

  </div>
</template>

<style scoped>
/* 筛选区 */
.filter-card {
  border-radius: var(--app-radius-md);
}

.filter-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--app-space-3);
}

.filter-form :deep(.el-form-item) {
  margin-bottom: 0;
  margin-right: 0;
}

.filter-right {
  margin-left: auto;
  display: flex;
  gap: var(--app-space-2);
}

/* 表格 */
.table-card {
  border-radius: var(--app-radius-md);
}

.qa-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
}

.question-title {
  font-weight: 500;
  color: var(--app-text-1);
  font-size: var(--app-font-sm);
}

.answer-text {
  font-size: var(--app-font-sm);
  color: var(--app-text-3);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.tags-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.keyword-tag {
  border-radius: var(--app-radius-sm);
  color: var(--app-text-3);
}

.empty-text {
  color: var(--app-text-4);
  font-size: var(--app-font-sm);
}

.view-count-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--app-font-sm);
  color: var(--app-text-2);
  font-variant-numeric: tabular-nums;
}

.view-icon {
  font-size: 14px;
  color: var(--app-text-4);
}

.pagination-wrapper {
  margin-top: var(--app-space-4);
  display: flex;
  justify-content: flex-end;
}

.form-tip {
  margin-top: var(--app-space-1);
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
  line-height: 1.5;
}

/* ---------- 学生端提问效果预览 ---------- */
.chat-preview-container {
  display: flex;
  flex-direction: column;
  gap: var(--app-space-4);
}

.preview-meta-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
}

.meta-tag {
  font-weight: 500;
  color: var(--app-text-2);
}

.chat-mockup-body {
  background: var(--app-bg);
  border-radius: var(--app-radius-md);
  padding: var(--app-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--app-space-4);
  min-height: 180px;
}

.mockup-row {
  display: flex;
  gap: var(--app-space-2);
}

.user-row {
  justify-content: flex-end;
}

.ai-row {
  justify-content: flex-start;
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: var(--app-radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--app-font-xs);
  font-weight: 600;
  flex-shrink: 0;
}

.user-avatar {
  background: var(--app-primary-soft);
  color: var(--app-primary);
}

.ai-avatar {
  background: var(--app-surface);
  color: var(--app-text-2);
  border: 1px solid var(--app-border);
  font-size: var(--app-font-lg);
}

.user-bubble {
  background: var(--app-primary);
  color: var(--app-surface);
  padding: 10px 12px;
  border-radius: var(--app-radius-md);
  max-width: 80%;
  font-size: var(--app-font-sm);
  line-height: 1.6;
}

.ai-bubble-box {
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
  padding: var(--app-space-3);
  max-width: 85%;
}

.bubble-header {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  margin-bottom: 6px;
}

.ai-name {
  font-size: var(--app-font-xs);
  font-weight: 600;
  color: var(--app-text-1);
}

.authority-badge {
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
}

.bubble-content {
  font-size: var(--app-font-sm);
  color: var(--app-text-2);
  line-height: 1.65;
  white-space: pre-wrap;
}

.preview-footer-info {
  border-top: 1px solid var(--app-border-light);
  padding-top: var(--app-space-3);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--app-font-xs);
}

.preview-footer-info .info-item {
  display: flex;
  gap: var(--app-space-3);
}

.preview-footer-info .label {
  color: var(--app-text-3);
  min-width: 64px;
  flex-shrink: 0;
}

.preview-footer-info .value {
  color: var(--app-text-2);
}
</style>

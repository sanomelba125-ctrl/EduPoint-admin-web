<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { Position, Delete, Tools, CircleCheck, VideoPause } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/store/user'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  source?: string
  toolCall?: {
    toolName?: string
    description?: string
    status?: string
    arguments?: string
    resultFactJson?: string
    executionTimeMs?: number
  }
  actionConfirm?: {
    actionToken: string
    actionType: string
    targetId?: number
    targetTitle: string
    summary: string
    expiresInSeconds?: number
  }
  time?: string
}

const simulateType = ref<'student1' | 'student2' | 'demo' | 'custom'>('demo')
const customStudentNo = ref('')
const messages = ref<ChatMessage[]>([])
const inputQuestion = ref('')
const isGenerating = ref(false)
const abortController = ref<AbortController | null>(null)

const debugInfo = reactive({
  ttftMs: 0,
  totalMs: 0,
  source: '待测试',
  engine: 'SenseNova / Local Agent',
  lastToolCall: null as ChatMessage['toolCall'] | null
})

const toolNameMap: Record<string, string> = {
  query_my_points: '查询个人积分与流水 (query_my_points)',
  query_my_orders: '查询礼品兑换订单与提货码 (query_my_orders)',
  query_my_activities: '查询校园活动报名与候补 (query_my_activities)',
  query_my_certificates: '查询荣誉证书与防伪验真码 (query_my_certificates)',
  search_platform_knowledge: '检索官方知识库规则 (search_platform_knowledge)',
  search_open_activities: '检索可报名校园活动 (search_open_activities)',
  search_mall_gifts: '检索积分商城在架礼品 (search_mall_gifts)',
  prepare_activity_signup: '生成活动报名确认卡片 (prepare_activity_signup)',
  prepare_gift_exchange: '生成礼品兑换确认卡片 (prepare_gift_exchange)'
}

const getToolLabel = (name?: string) => {
  if (!name) return '业务工具'
  return toolNameMap[name] || name
}

onMounted(() => {
  initMessages()
})

const initMessages = () => {
  messages.value = [
    {
      id: 'init',
      role: 'assistant',
      content: '同学你好！我是校园小助手“小智”。\n\nAI Function Calling 智能调度已就绪。你可以切换上方【模拟身份】，并点击下方快捷指令或输入任意问题，系统将自动决策调用后端只读工具获取实时数据库事实！',
      source: 'TOOL_AGENT',
      time: new Date().toTimeString().substring(0, 5)
    }
  ]
}

const handleQuickAsk = (text: string) => {
  if (isGenerating.value) return
  inputQuestion.value = text
  handleSend()
}

const stopGeneration = () => {
  if (abortController.value) {
    abortController.value.abort()
    abortController.value = null
  }
  isGenerating.value = false
  ElMessage.info('已终止本次生成')
}

const clearMessages = () => {
  if (isGenerating.value) stopGeneration()
  initMessages()
  debugInfo.ttftMs = 0
  debugInfo.totalMs = 0
  debugInfo.source = '已重置'
  debugInfo.lastToolCall = null
}

const handleSend = async () => {
  const text = inputQuestion.value.trim()
  if (!text || isGenerating.value) return

  inputQuestion.value = ''
  const curTime = new Date().toTimeString().substring(0, 5)

  messages.value.push({
    id: 'u_' + Date.now(),
    role: 'user',
    content: text,
    time: curTime
  })

  const assistantMsg = reactive<ChatMessage>({
    id: 'a_' + Date.now(),
    role: 'assistant',
    content: '',
    source: '',
    time: curTime
  })
  messages.value.push(assistantMsg)

  isGenerating.value = true
  const controller = new AbortController()
  abortController.value = controller

  const startTime = Date.now()
  let firstToken = false

  try {
    let studentNo: string | undefined = undefined
    if (simulateType.value === 'demo') {
      studentNo = '2023010401'
    } else if (simulateType.value === 'student1') {
      studentNo = '20220101'
    } else if (simulateType.value === 'student2') {
      studentNo = '20220102'
    } else if (simulateType.value === 'custom') {
      studentNo = customStudentNo.value.trim() || undefined
    }

    const userStore = useUserStore()
    const token = userStore.token || localStorage.getItem('admin_token') || ''
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }
    if (token) {
      headers['satoken'] = token
    }

    const apiBase = (import.meta.env.VITE_API_BASE_URL as string) || '/api'
    const res = await fetch(`${apiBase}/ai/chat/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        question: text,
        simulateStudentNo: studentNo
      }),
      signal: controller.signal
    })

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }

    if (!res.body) {
      throw new Error('未获取到流式响应')
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue

        if (trimmed === 'data: [DONE]' || trimmed === 'data:[DONE]') {
          debugInfo.totalMs = Date.now() - startTime
          break
        }

        if (trimmed.startsWith('data:')) {
          const jsonStr = trimmed.substring(5).trim()
          try {
            const data = JSON.parse(jsonStr)

            if (!firstToken && (data.content || data.toolCall)) {
              firstToken = true
              debugInfo.ttftMs = Date.now() - startTime
            }

            if (data.source && data.source !== 'ACTION_CONFIRM') {
              assistantMsg.source = data.source
              debugInfo.source = data.source
              if (data.source === 'SENSENOVA') {
                debugInfo.engine = '商汤日日新大模型 (Tools)'
              } else if (data.source === 'QWEN') {
                debugInfo.engine = '通义千问 (Qwen 3.8-27B)'
              } else if (data.source === 'TOOL_AGENT') {
                debugInfo.engine = 'Function Calling 调度引擎'
              } else if (data.source === 'LOCAL_AGENT') {
                debugInfo.engine = '本地智能工具引擎 (Local Fallback)'
              } else if (data.source === 'KNOWLEDGE_BASE') {
                debugInfo.engine = '官方知识库直连引擎'
              } else if (data.source === 'SECURITY_GUARD') {
                debugInfo.engine = '安全护栏拦截'
              } else {
                debugInfo.engine = `${data.source} 大模型`
              }
            }

            if (data.toolCall) {
              assistantMsg.toolCall = {
                toolName: data.toolCall.toolName,
                description: data.toolCall.description,
                status: data.toolCall.status,
                arguments: data.toolCall.argumentsJson || data.toolCall.arguments,
                resultFactJson: data.toolCall.resultFactJson,
                executionTimeMs: data.toolCall.executionTimeMs
              }
              debugInfo.lastToolCall = { ...assistantMsg.toolCall }
            }

            if (data.actionConfirm && data.actionConfirm.actionToken) {
              assistantMsg.actionConfirm = { ...data.actionConfirm }
            }

            if (data.content) {
              assistantMsg.content += data.content
            }
          } catch (e) {
            console.warn('[AI Simulator] 解析 SSE 数据包失败:', e)
          }
        }
      }
    }
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      assistantMsg.content = `[请求异常: ${err.message || '网络中断'}]`
    }
  } finally {
    isGenerating.value = false
    abortController.value = null
    debugInfo.totalMs = Date.now() - startTime
  }
}

onUnmounted(() => {
  if (abortController.value) {
    abortController.value.abort()
    abortController.value = null
  }
})
</script>

<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">AI 对话测试</h2>
        <span class="page-sub">模拟学生身份提问，查看模型应答与后端工具调用过程</span>
      </div>
    </div>

    <div class="workbench-layout">
      <!-- 左侧：对话区 -->
      <div class="phone-panel">
        <div class="phone-shell">
          <!-- 身份选择栏 -->
          <div class="sim-identity-bar">
            <span class="bar-label">模拟身份：</span>
            <el-radio-group v-model="simulateType" size="small">
              <el-radio-button value="demo">张晓明 (2023010401)</el-radio-button>
              <el-radio-button value="student1">张伟 (20220101)</el-radio-button>
              <el-radio-button value="student2">王芳 (20220102)</el-radio-button>
              <el-radio-button value="custom">自定义学号</el-radio-button>
            </el-radio-group>
            <el-input
              v-if="simulateType === 'custom'"
              v-model="customStudentNo"
              placeholder="输入学号"
              size="small"
              style="width: 140px;"
            />
          </div>

          <!-- 消息流展示区 -->
          <div class="phone-chat-body">
            <div
              v-for="msg in messages"
              :key="msg.id"
              :class="['chat-bubble-row', msg.role]"
            >
              <div :class="['avatar-icon', msg.role]">
                <!-- 助手头像用线性机器人图标（与移动端 AI 会话保持一致），用户头像用首字母 -->
                <svg
                  v-if="msg.role === 'assistant'"
                  class="avatar-svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 8V4H8" />
                  <rect width="16" height="12" x="4" y="8" rx="2" />
                  <path d="M2 14h2" />
                  <path d="M20 14h2" />
                  <path d="M15 13v2" />
                  <path d="M9 13v2" />
                </svg>
                <span v-else>学</span>
              </div>
              <div class="bubble-content-wrap">
                <!-- 应答来源 -->
                <div v-if="msg.role === 'assistant' && msg.source" class="source-tag">
                  <span class="source-label">{{
                    msg.source === 'SENSENOVA' ? '商汤日日新' : (msg.source === 'QWEN' ? '通义千问' : (msg.source === 'TOOL_AGENT' ? '工具调用' : (msg.source === 'KNOWLEDGE_BASE' ? '知识库' : (msg.source === 'SECURITY_GUARD' ? '安全护栏' : '本地工具'))))
                  }}</span>
                </div>

                <!-- 工具调用动态卡片 -->
                <div v-if="msg.toolCall" class="tool-call-banner">
                  <el-icon><Tools /></el-icon>
                  <span class="tc-name">调用工具 <b>{{ msg.toolCall.toolName }}</b></span>
                  <span v-if="msg.toolCall.executionTimeMs" class="tc-time">{{ msg.toolCall.executionTimeMs }}ms</span>
                </div>

                <div :class="['bubble-text', msg.role]">
                  {{ msg.content }}
                </div>

                <div v-if="msg.role === 'assistant' && msg.actionConfirm" class="action-preview-card">
                  <div class="ap-head">
                    <span class="ap-kind">
                      {{ msg.actionConfirm.actionType === 'ACTIVITY_SIGNUP' ? '活动报名' : '礼品兑换' }}
                    </span>
                    <span class="ap-title">{{ msg.actionConfirm.targetTitle }}</span>
                  </div>
                  <div class="ap-summary">{{ msg.actionConfirm.summary }}</div>
                  <div class="ap-note">此处仅预览确认卡片，学生端点击后才真正执行</div>
                </div>

                <div class="msg-timestamp">{{ msg.time }}</div>
              </div>
            </div>
          </div>

          <!-- 快捷提问气泡（统一中性色：五个指令语义平等，避免用红/绿/橙误导危险或成功语义） -->
          <div class="quick-chips-bar">
            <span class="chips-title">快捷提问</span>
            <button type="button" class="chip" @click="handleQuickAsk('我当前还有多少可用积分？最近有什么收支明细？')">查我的积分</button>
            <button type="button" class="chip" @click="handleQuickAsk('我兑换的奖品订单有哪些？核销码是多少？')">查我的订单</button>
            <button type="button" class="chip" @click="handleQuickAsk('我报名了哪些活动？有在候补排队的吗？')">查我的活动</button>
            <button type="button" class="chip" @click="handleQuickAsk('查一下我的荣誉结项证书和防伪编号')">查我的证书</button>
            <button type="button" class="chip" @click="handleQuickAsk('活动如果人数已满怎么候补？')">候补规则</button>
          </div>

          <!-- 提问输入操作栏 -->
          <div class="input-action-bar">
            <el-input
              v-model="inputQuestion"
              type="textarea"
              :rows="2"
              placeholder="输入测试问题，回车发送"
              :disabled="isGenerating"
              @keydown.enter.exact.prevent="handleSend"
            />
            <div class="action-btns">
              <el-button size="small" :icon="Delete" @click="clearMessages">清空</el-button>
              <el-button
                v-if="isGenerating"
                size="small"
                :icon="VideoPause"
                @click="stopGeneration"
              >
                停止
              </el-button>
              <el-button
                v-else
                type="primary"
                size="small"
                :icon="Position"
                @click="handleSend"
              >
                发送
              </el-button>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧：调用详情 -->
      <div class="debug-panel">
        <el-card shadow="never" class="inspector-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">调用详情</span>
              <span class="card-extra">
                <span class="gen-state" :class="{ 'is-busy': isGenerating }"></span>
                {{ isGenerating ? '生成中' : '空闲' }}
              </span>
            </div>
          </template>

          <!-- 关键性能指标 -->
          <div class="kpi-row is-3">
            <div class="kpi-item">
              <div class="kpi-label">首字延迟</div>
              <div class="kpi-value kpi-value-sm">
                {{ debugInfo.ttftMs ? debugInfo.ttftMs : '-' }}<span v-if="debugInfo.ttftMs" class="kpi-unit">ms</span>
              </div>
            </div>
            <div class="kpi-item">
              <div class="kpi-label">总耗时</div>
              <div class="kpi-value kpi-value-sm">
                {{ debugInfo.totalMs ? debugInfo.totalMs : '-' }}<span v-if="debugInfo.totalMs" class="kpi-unit">ms</span>
              </div>
            </div>
            <div class="kpi-item">
              <div class="kpi-label">应答来源</div>
              <div class="kpi-value kpi-value-sm is-text">{{ debugInfo.engine || '-' }}</div>
            </div>
          </div>

          <!-- 工具调用轨迹 -->
          <div class="trajectory-section">
            <div class="section-title">
              <span>最近一次工具调用</span>
              <el-tag
                v-if="debugInfo.lastToolCall"
                size="small"
                :type="debugInfo.lastToolCall.status === 'SUCCESS' ? 'success' : 'danger'"
              >
                {{ debugInfo.lastToolCall.status === 'SUCCESS' ? '成功' : '失败' }}
              </el-tag>
            </div>

            <div v-if="debugInfo.lastToolCall" class="trajectory-details">
              <div class="traj-item">
                <span class="traj-label">工具</span>
                <span class="traj-val mono">{{ getToolLabel(debugInfo.lastToolCall.toolName) }}</span>
              </div>
              <div v-if="debugInfo.lastToolCall.executionTimeMs" class="traj-item">
                <span class="traj-label">耗时</span>
                <span class="traj-val">{{ debugInfo.lastToolCall.executionTimeMs }} ms</span>
              </div>
              <div class="traj-item is-block">
                <span class="traj-label">模型传入参数</span>
                <pre class="json-code">{{ debugInfo.lastToolCall.arguments || '{}' }}</pre>
              </div>
              <div class="traj-item is-block">
                <span class="traj-label">后端返回数据</span>
                <pre class="json-code">{{ debugInfo.lastToolCall.resultFactJson || '暂无数据' }}</pre>
              </div>
            </div>

            <div v-else class="empty-trajectory">
              <el-empty description="本轮对话没有调用工具" :image-size="60" />
            </div>
          </div>

          <!-- 身份隔离说明 -->
          <div class="guard-note">
            <el-icon><CircleCheck /></el-icon>
            <span>学生身份由登录会话决定，模型无法指定或修改，工具只能读到当前会话学生本人的数据。</span>
          </div>
        </el-card>
      </div>
    </div>
  </div>
</template>

<style scoped>
.workbench-layout {
  display: grid;
  grid-template-columns: 460px minmax(0, 1fr);
  gap: var(--app-space-4);
  align-items: start;
}

@media (max-width: 1100px) {
  .workbench-layout {
    grid-template-columns: 1fr;
  }
}

/* ---------- 左侧：对话区 ---------- */
.phone-panel {
  background: var(--app-surface);
  border-radius: var(--app-radius-md);
  border: 1px solid var(--app-border-light);
  padding: var(--app-space-4);
}

.phone-shell {
  display: flex;
  flex-direction: column;
  gap: var(--app-space-3);
}

.sim-identity-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--app-space-2);
}

.bar-label {
  font-size: var(--app-font-sm);
  color: var(--app-text-3);
}

.phone-chat-body {
  height: 460px;
  overflow-y: auto;
  background: var(--app-bg);
  border-radius: var(--app-radius-md);
  padding: var(--app-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--app-space-4);
}

.chat-bubble-row {
  display: flex;
  gap: var(--app-space-2);
}

.chat-bubble-row.user {
  flex-direction: row-reverse;
}

/* 头像：纯色，不用渐变。助手用描边区分身份 */
.avatar-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--app-radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: var(--app-font-xs);
  flex-shrink: 0;
}

.avatar-icon.user {
  background: var(--app-primary-soft);
  color: var(--app-primary);
}

.avatar-icon.assistant {
  background: var(--app-surface);
  color: var(--app-text-2);
  border: 1px solid var(--app-border);
}

.avatar-svg {
  width: 18px;
  height: 18px;
}

.bubble-content-wrap {
  display: flex;
  flex-direction: column;
  max-width: 82%;
  gap: 4px;
  min-width: 0;
}

.chat-bubble-row.user .bubble-content-wrap {
  align-items: flex-end;
}

.source-label {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
}

.tool-call-banner {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-sm);
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
}

.tool-call-banner b {
  color: var(--app-text-1);
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.tc-time {
  color: var(--app-text-4);
  font-variant-numeric: tabular-nums;
}

.bubble-text {
  padding: 10px 12px;
  border-radius: var(--app-radius-md);
  font-size: var(--app-font-sm);
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.bubble-text.user {
  background: var(--app-primary);
  color: var(--app-surface);
}

.bubble-text.assistant {
  background: var(--app-surface);
  color: var(--app-text-1);
  border: 1px solid var(--app-border);
}

.msg-timestamp {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
  font-variant-numeric: tabular-nums;
}

/* 快捷提问 */
.quick-chips-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.chips-title {
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
  margin-right: 2px;
}

.chip {
  padding: 4px 10px;
  font-size: var(--app-font-xs);
  color: var(--app-text-2);
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-pill);
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background-color 0.15s;
}

.chip:hover {
  border-color: var(--app-primary-border);
  color: var(--app-primary);
  background: var(--app-primary-soft);
}

.input-action-bar {
  display: flex;
  flex-direction: column;
  gap: var(--app-space-2);
}

.action-btns {
  display: flex;
  justify-content: flex-end;
  gap: var(--app-space-2);
}

/* 确认卡片预览 */
.action-preview-card {
  margin-top: 6px;
  padding: var(--app-space-3);
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-md);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ap-head {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
}

.ap-kind {
  font-size: var(--app-font-xs);
  color: var(--app-primary);
  background: var(--app-primary-soft);
  border-radius: var(--app-radius-sm);
  padding: 1px 6px;
}

.ap-title {
  font-size: var(--app-font-sm);
  font-weight: 600;
  color: var(--app-text-1);
}

.ap-summary {
  font-size: var(--app-font-xs);
  color: var(--app-text-2);
  line-height: 1.6;
}

.ap-note {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
}

/* ---------- 右侧：调用详情 ---------- */
.debug-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.inspector-card {
  border-radius: var(--app-radius-md);
  border: 1px solid var(--app-border-light);
}

.gen-state {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--app-text-4);
  display: inline-block;
}

.gen-state.is-busy {
  background: var(--app-primary);
}

/* KPI 数值在此页要小一号：三格并排，宽度有限 */
.kpi-value-sm {
  font-size: var(--app-font-lg);
  margin-top: 6px;
}

.kpi-value-sm.is-text {
  font-size: var(--app-font-base);
  font-weight: 500;
  line-height: 1.5;
}

.trajectory-section {
  margin-top: var(--app-space-4);
  padding-top: var(--app-space-4);
  border-top: 1px solid var(--app-border-light);
}

.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--app-space-2);
  font-size: var(--app-font-base);
  font-weight: 600;
  color: var(--app-text-1);
  margin-bottom: var(--app-space-3);
}

.trajectory-details {
  display: flex;
  flex-direction: column;
  gap: var(--app-space-3);
}

.traj-item {
  display: flex;
  align-items: baseline;
  gap: var(--app-space-3);
}

.traj-item.is-block {
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.traj-label {
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
  flex-shrink: 0;
  min-width: 48px;
}

.traj-val {
  font-size: var(--app-font-sm);
  color: var(--app-text-1);
  font-variant-numeric: tabular-nums;
}

.json-code {
  background: var(--app-fill);
  border: 1px solid var(--app-border-light);
  color: var(--app-text-2);
  padding: var(--app-space-3);
  border-radius: var(--app-radius-sm);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--app-font-xs);
  line-height: 1.6;
  max-height: 200px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
}

.empty-trajectory {
  padding: var(--app-space-4) 0;
}

.guard-note {
  margin-top: var(--app-space-4);
  padding-top: var(--app-space-3);
  border-top: 1px solid var(--app-border-light);
  display: flex;
  align-items: flex-start;
  gap: var(--app-space-2);
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
  line-height: 1.6;
}

.guard-note .el-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--app-success);
}
</style>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import * as echarts from 'echarts/core'
import {
  LineChart,
  PieChart as EPieChart,
  type LineSeriesOption,
  type PieSeriesOption
} from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  type GridComponentOption,
  type TooltipComponentOption,
  type LegendComponentOption,
  type TitleComponentOption
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { CHART_COLORS, CHART_PALETTE, CHART_TEXT } from '@/utils/chartTheme'

// 按需注册 ECharts 核心模块与组件
echarts.use([
  LineChart,
  EPieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  CanvasRenderer
])

// 组合按需图表类型定义
type ECOption = echarts.ComposeOption<
  | LineSeriesOption
  | PieSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | TitleComponentOption
>
import {
  getDashboardOverview,
  getDashboardTopStudents,
  type CategoryStatVO,
  type DailyTrendVO,
  type TopStudentVO,
  type RecentCheckinVO
} from '@/api/dashboard'

// ────────── 响应式状态 ──────────
const loading = ref(false)
const lastUpdatedTime = ref('')

const statCards = ref([
  { title: '注册学生', value: '0', unit: '人' },
  { title: '累计打卡', value: '0', unit: '人次' },
  { title: '签到履约率', value: '0.0%', unit: '' },
  { title: '流通中积分', value: '0', unit: '积分' }
])

const recentCheckins = ref<RecentCheckinVO[]>([])
const topStudents = ref<TopStudentVO[]>([])

// ECharts 实例引用与 DOM 容器
const trendChartRef = ref<HTMLElement | null>(null)
const categoryChartRef = ref<HTMLElement | null>(null)
let trendChartInstance: echarts.ECharts | null = null
let categoryChartInstance: echarts.ECharts | null = null

// 格式化数字（千分位）
function formatNumber(num: number | undefined | null): string {
  if (num === undefined || num === null) return '0'
  return num.toLocaleString()
}

// 初始化 7 日打卡趋势折线图
function initTrendChart(trendData: DailyTrendVO[]) {
  if (!trendChartRef.value) return
  if (!trendChartInstance) {
    trendChartInstance = echarts.init(trendChartRef.value)
  }

  const dates = trendData && trendData.length > 0 
    ? trendData.map(item => item.date) 
    : ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
  const counts = trendData && trendData.length > 0 
    ? trendData.map(item => item.count) 
    : [0, 0, 0, 0, 0, 0, 0]

  const option: ECOption = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: CHART_TEXT.white,
      borderColor: CHART_TEXT.border,
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: CHART_TEXT.regular, fontSize: 13 },
      axisPointer: {
        type: 'line',
        lineStyle: { color: CHART_TEXT.placeholder, width: 1, type: 'dashed' }
      },
      formatter: `{b}<br/>打卡人次：<b style="color:${CHART_TEXT.title}">{c}</b> 人`
    },
    grid: {
      left: 8,
      right: 12,
      bottom: 8,
      top: 16,
      containLabel: true
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dates,
      axisLine: { lineStyle: { color: CHART_TEXT.axisLine } },
      axisTick: { show: false },
      axisLabel: { color: CHART_TEXT.secondary, fontSize: 12, margin: 12 }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: CHART_TEXT.splitLine } },
      axisLabel: { color: CHART_TEXT.secondary, fontSize: 12 }
    },
    series: [
      {
        name: '打卡人次',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        showAllSymbol: false,
        itemStyle: {
          color: CHART_COLORS.primary,
          borderWidth: 2,
          borderColor: CHART_TEXT.white
        },
        lineStyle: {
          width: 2,
          color: CHART_COLORS.primary
        },
        areaStyle: {
          color: 'rgba(37, 99, 235, 0.06)'
        },
        data: counts
      }
    ]
  }

  trendChartInstance.setOption(option)
}

// 初始化活动分类分布环形饼图
function initCategoryChart(categoryData: CategoryStatVO[]) {
  if (!categoryChartRef.value) return
  if (!categoryChartInstance) {
    categoryChartInstance = echarts.init(categoryChartRef.value)
  }

  const seriesData = categoryData && categoryData.length > 0
    ? categoryData.map(item => ({ name: item.name || item.category, value: item.count }))
    : [{ name: '暂无数据', value: 0 }]

  const option: ECOption = {
    tooltip: {
      trigger: 'item',
      backgroundColor: CHART_TEXT.white,
      borderColor: CHART_TEXT.border,
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: CHART_TEXT.regular, fontSize: 13 },
      formatter: '{b}：<b style="font-weight:600">{c}</b> 项（{d}%）'
    },
    legend: {
      orient: 'vertical',
      right: 8,
      top: 'middle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 10,
      icon: 'roundRect',
      textStyle: { color: CHART_TEXT.regular, fontSize: 12 }
    },
    color: CHART_PALETTE,
    series: [
      {
        name: '活动分类',
        type: 'pie',
        radius: ['58%', '80%'],
        center: ['36%', '50%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderColor: CHART_TEXT.white,
          borderWidth: 2
        },
        label: {
          show: false,
          position: 'center'
        },
        emphasis: {
          scale: true,
          scaleSize: 4,
          label: {
            show: true,
            fontSize: 14,
            fontWeight: 600,
            color: CHART_TEXT.title,
            formatter: '{b}\n{d}%'
          }
        },
        labelLine: {
          show: false
        },
        data: seriesData
      }
    ]
  }

  categoryChartInstance.setOption(option)
}

// 窗口尺寸变化自适应
function handleResize() {
  trendChartInstance?.resize()
  categoryChartInstance?.resize()
}

// 加载仪表盘全部数据
async function loadDashboardData() {
  loading.value = true
  try {
    const [overview, topData] = await Promise.all([
      getDashboardOverview(),
      getDashboardTopStudents()
    ])

    // 1. 更新卡片
    if (overview) {
      statCards.value[0].value = formatNumber(overview.totalStudents)
      statCards.value[1].value = formatNumber(overview.totalCheckins)
      statCards.value[2].value = overview.checkinRate || '0.0%'
      statCards.value[3].value = formatNumber(overview.circulatingPoints)

      // 渲染图表
      await nextTick()
      initTrendChart(overview.weeklyCheckinTrend || [])
      initCategoryChart(overview.categoryDistribution || [])
    }

    // 2. 更新表格
    if (topData) {
      recentCheckins.value = topData.recentCheckins || []
      topStudents.value = topData.topStudents || []
    }

    const now = new Date()
    lastUpdatedTime.value = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
  } catch (err: any) {
    console.error('加载看板数据失败:', err)
    ElMessage.error(err.message || '加载仪表盘实时数据失败')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadDashboardData()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  trendChartInstance?.dispose()
  categoryChartInstance?.dispose()
})
</script>

<template>
  <div v-loading="loading" class="page">
    <!-- 头部 -->
    <div class="page-header">
      <div>
        <h2 class="page-title">数据概览</h2>
        <span class="page-sub">活动参与、签到核销与积分流转的整体情况</span>
      </div>
      <div class="page-actions">
        <span v-if="lastUpdatedTime" class="update-hint">更新于 {{ lastUpdatedTime }}</span>
        <el-button :icon="Refresh" size="small" :loading="loading" @click="loadDashboardData">
          刷新
        </el-button>
      </div>
    </div>

    <!-- 1. 核心指标 -->
    <div class="kpi-row">
      <div v-for="item in statCards" :key="item.title" class="kpi-item">
        <div class="kpi-label">{{ item.title }}</div>
        <div class="kpi-value">
          {{ item.value }}<span v-if="item.unit" class="kpi-unit">{{ item.unit }}</span>
        </div>
      </div>
    </div>

    <!-- 2. 图表区 -->
    <el-row :gutter="16">
      <el-col :xs="24" :lg="15">
        <el-card shadow="never" class="chart-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">近 7 天打卡趋势</span>
              <span class="card-extra">单位：人次</span>
            </div>
          </template>
          <div ref="trendChartRef" class="chart-body"></div>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="9">
        <el-card shadow="never" class="chart-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">活动分类分布</span>
              <span class="card-extra">按活动数</span>
            </div>
          </template>
          <div ref="categoryChartRef" class="chart-body"></div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 3. 明细两栏 -->
    <el-row :gutter="16">
      <el-col :xs="24" :lg="15">
        <el-card shadow="never" class="chart-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">最新打卡记录</span>
              <span class="card-extra">最近 10 条</span>
            </div>
          </template>
          <el-table :data="recentCheckins" style="width: 100%" empty-text="暂无打卡记录">
            <el-table-column prop="studentNo" label="学号" width="115" />
            <el-table-column label="姓名" width="110">
              <template #default="{ row }">
                <div class="student-cell">
                  <el-avatar :size="24" :src="row.avatar || undefined" class="avatar-letter">
                    {{ (row.name || '学').slice(0, 1) }}
                  </el-avatar>
                  <span class="student-name">{{ row.name }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="className" label="班级" width="125" show-overflow-tooltip />
            <el-table-column prop="activity" label="参与活动" min-width="140" show-overflow-tooltip />
            <el-table-column prop="points" label="获得积分" width="90" align="right">
              <template #default="{ row }">
                <span class="points-cell">+{{ row.points || 0 }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="time" label="打卡时间" width="90" align="right" />
          </el-table>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="9">
        <el-card shadow="never" class="chart-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">积分排行</span>
              <span class="card-extra">前 5 名</span>
            </div>
          </template>
          <el-table :data="topStudents" style="width: 100%" empty-text="暂无排名数据">
            <el-table-column prop="rank" label="名次" width="62" align="center">
              <template #default="{ row }">
                <span class="rank-badge" :class="`is-${row.rank <= 3 ? row.rank : 'n'}`">{{ row.rank }}</span>
              </template>
            </el-table-column>
            <el-table-column label="学生" min-width="116">
              <template #default="{ row }">
                <div class="student-cell">
                  <el-avatar :size="24" :src="row.avatar || undefined" class="avatar-letter">
                    {{ (row.name || '学').slice(0, 1) }}
                  </el-avatar>
                  <div class="top-student-info">
                    <span class="student-name">{{ row.name }}</span>
                    <span class="top-class">{{ row.className || '' }}</span>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="points" label="累计总积分" width="110" align="right">
              <template #default="{ row }">
                <span class="rank-points">{{ row.points }}</span>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.update-hint {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
}

.chart-card {
  margin-bottom: var(--app-space-4);
}

.chart-body {
  width: 100%;
  height: 280px;
}

.student-cell {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
}

.student-name {
  font-weight: 500;
  color: var(--app-text-1);
}

.top-student-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.top-class {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
  margin-top: 1px;
}

.points-cell {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  color: var(--app-success);
}

/* 名次标识：前三用金/银/铜的浅底 + 深字，其余用中性灰 —— 不用渐变和投影 */
.rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: var(--app-radius-sm);
  font-size: var(--app-font-xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--app-text-3);
  background-color: var(--app-fill-strong);
}

.rank-badge.is-1 {
  color: var(--app-gold);
  background-color: var(--app-gold-soft);
}

.rank-badge.is-2 {
  color: var(--app-silver);
  background-color: var(--app-silver-soft);
}

.rank-badge.is-3 {
  color: var(--app-bronze);
  background-color: var(--app-bronze-soft);
}

.rank-points {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--app-text-1);
}
</style>

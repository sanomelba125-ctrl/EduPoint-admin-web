<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { useWebSocket, onWsMessage } from '@/hooks/useWebSocket'
import {
  Fold,
  Expand,
  SwitchButton,
  Bell,
  Refresh,
  Check,
  Delete,
  ArrowDown
} from '@element-plus/icons-vue'
import {
  getMyNoticesApi,
  getUnreadNoticeCountApi,
  markNoticeAsReadApi,
  markAllNoticesAsReadApi,
  deleteNoticeApi,
  type SysNoticeVO
} from '@/api/notice'
import { logoutApi } from '@/api/auth'
import { ElMessage } from 'element-plus'
import { buildMenuItems } from './menu'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const { connect, disconnect, isConnected } = useWebSocket()

const menuItems = computed(() => buildMenuItems(userStore.userInfo?.role))

const activeMenu = computed(() => {
  if (route.meta?.activeMenu) {
    return route.meta.activeMenu as string
  }
  return route.path
})

// ================= 系统通知中心相关逻辑 =================
const drawerVisible = ref(false)
const noticeTab = ref<'all' | 'unread' | 'read'>('all')
const noticeLoading = ref(false)
const noticeList = ref<SysNoticeVO[]>([])
const unreadCount = ref(0)
const noticePage = ref(1)
const noticeTotal = ref(0)
const noticePageSize = 20
let unsubscribeWs: (() => void) | null = null

const hasMoreNotices = computed(() => noticeList.value.length < noticeTotal.value)

// 拉取未读通知条数
const fetchUnreadCount = async () => {
  try {
    const res = await getUnreadNoticeCountApi()
    unreadCount.value = res || 0
  } catch (err) {
    console.warn('获取未读通知数失败:', err)
  }
}

// 重新加载第一页通知（覆盖模式）
const fetchNotices = async () => {
  noticePage.value = 1
  noticeLoading.value = true
  try {
    const isReadParam = noticeTab.value === 'unread' ? 0 : noticeTab.value === 'read' ? 1 : undefined
    const res = await getMyNoticesApi({
      page: 1,
      size: noticePageSize,
      isRead: isReadParam
    })
    const records = res?.records || []
    noticeList.value = records
    noticeTotal.value = res?.total ?? records.length
  } catch (err) {
    console.warn('获取通知列表失败:', err)
  } finally {
    noticeLoading.value = false
  }
}

// 增量加载更早的历史通知（追加模式）
const loadMoreNotices = async () => {
  if (noticeLoading.value || !hasMoreNotices.value) return
  noticePage.value += 1
  noticeLoading.value = true
  try {
    const isReadParam = noticeTab.value === 'unread' ? 0 : noticeTab.value === 'read' ? 1 : undefined
    const res = await getMyNoticesApi({
      page: noticePage.value,
      size: noticePageSize,
      isRead: isReadParam
    })
    const records = res?.records || []
    noticeList.value = [...noticeList.value, ...records]
    noticeTotal.value = res?.total ?? noticeList.value.length
  } catch (error) {
    console.warn('加载更早通知失败:', error)
    noticePage.value -= 1 // 失败回退页码，防止下次跳页
  } finally {
    noticeLoading.value = false
  }
}

// 打开抽屉
const openNoticeDrawer = () => {
  drawerVisible.value = true
  fetchNotices()
  fetchUnreadCount()
}

// 切换标签
const handleTabChange = () => {
  fetchNotices()
}

// 标记单条已读
const handleMarkRead = async (item: SysNoticeVO) => {
  if (item.isRead === 1) return
  try {
    await markNoticeAsReadApi(item.id)
    item.isRead = 1
    if (unreadCount.value > 0) unreadCount.value--
  } catch (err) {
    console.warn('标记已读失败:', err)
  }
}

// 全部标为已读
const handleMarkAllRead = async () => {
  try {
    await markAllNoticesAsReadApi()
    ElMessage.success('已全部标记为已读')
    unreadCount.value = 0
    fetchNotices()
  } catch {
    ElMessage.error('操作失败')
  }
}

// 删除通知
const handleDeleteNotice = async (item: SysNoticeVO, e: Event) => {
  e.stopPropagation()
  try {
    await deleteNoticeApi(item.id)
    ElMessage.success('通知已删除')
    noticeList.value = noticeList.value.filter((n) => n.id !== item.id)
    if (item.isRead === 0 && unreadCount.value > 0) {
      unreadCount.value--
    }
    if (noticeTotal.value > 0) {
      noticeTotal.value--
    }
  } catch {
    ElMessage.error('删除通知失败')
  }
}

// 格式化时间
const formatNoticeTime = (timeStr?: string) => {
  if (!timeStr) return ''
  const date = new Date(timeStr)
  if (isNaN(date.getTime())) return timeStr
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hours}:${minutes}`
}

// 获取通知标签样式
const getNoticeTagType = (type?: string) => {
  switch (type) {
    case 'gift_exchange':
      return 'warning'
    case 'gift_send':
      return 'success'
    case 'points_adjusted':
      return 'danger'
    case 'activity_card':
    case 'activity_checkin_reward':
      return 'success'
    case 'new_activity':
      return 'primary'
    default:
      return 'info'
  }
}

onMounted(() => {
  const adminId = userStore.userInfo?.id || 1
  connect('admin', adminId)
  fetchUnreadCount()

  // 监听实时 WebSocket 消息，自动刷新未读数及抽屉
  unsubscribeWs = onWsMessage(() => {
    fetchUnreadCount()
    if (drawerVisible.value) {
      fetchNotices()
    }
  })
})

onUnmounted(() => {
  if (unsubscribeWs) {
    unsubscribeWs()
  }
  disconnect()
})

const handleLogout = async () => {
  try {
    await logoutApi()
  } catch (error) {
    console.warn('[Layout] 调用退出登录接口失败:', error)
  } finally {
    disconnect()
    userStore.logout()
    router.push('/login')
  }
}
</script>

<template>
  <el-container class="layout-container">
    <!-- 侧边栏 -->
    <el-aside :width="userStore.isCollapse ? '64px' : '220px'" class="aside">
      <div class="logo-box">
        <svg class="logo-mark" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3L1 9L12 15L21 10.09V17H23V9M5 13.18V17.18L12 21L19 17.18V13.18L12 17L5 13.18Z" />
        </svg>
        <span v-if="!userStore.isCollapse" class="logo-title">EduPoint</span>
      </div>

      <el-menu
        :default-active="activeMenu"
        :collapse="userStore.isCollapse"
        :collapse-transition="false"
        :background-color="'transparent'"
        :text-color="'var(--app-sider-text)'"
        :active-text-color="'var(--app-sider-text-active)'"
        router
        class="menu"
      >
        <el-menu-item v-for="item in menuItems" :key="item.path" :index="item.path">
          <el-icon v-if="item.icon"><component :is="item.icon" /></el-icon>
          <template #title>{{ item.title }}</template>
        </el-menu-item>
      </el-menu>
    </el-aside>

    <!-- 右侧内容区 -->
    <el-container>
      <!-- 顶栏 -->
      <el-header class="header">
        <div class="header-left">
          <el-icon class="collapse-btn" @click="userStore.toggleCollapse">
            <component :is="userStore.isCollapse ? Expand : Fold" />
          </el-icon>
          <span class="page-title">{{ route.meta.title || '系统管理' }}</span>
        </div>

        <div class="header-right">
          <!-- 实时推送连接状态：只用一个圆点 + 文字，不做脉冲动画 -->
          <span class="ws-status" :title="isConnected ? '消息推送已连接' : '消息推送未连接'">
            <span class="ws-dot" :class="{ 'is-active': isConnected }"></span>
            {{ isConnected ? '推送已连接' : '推送未连接' }}
          </span>

          <!-- 消息通知铃铛按钮与红点 -->
          <el-badge :value="unreadCount" :max="99" :hidden="unreadCount === 0" class="notice-badge">
            <button type="button" class="icon-btn" title="系统通知" @click="openNoticeDrawer">
              <el-icon :size="18"><Bell /></el-icon>
            </button>
          </el-badge>

          <!-- 管理员下拉菜单 -->
          <el-dropdown>
            <span class="user-dropdown">
              <el-avatar
                :size="28"
                :src="userStore.userInfo?.avatar || undefined"
                class="avatar-letter"
              >
                {{ (userStore.userInfo?.nickname || userStore.userInfo?.username || '管').charAt(0) }}
              </el-avatar>
              <span class="username">{{ userStore.userInfo?.nickname || userStore.userInfo?.username || '管理员' }}</span>
              <el-icon class="user-caret"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="handleLogout">
                  <el-icon><SwitchButton /></el-icon>退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <!-- 主视图 -->
      <el-main class="main">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </el-main>
    </el-container>
  </el-container>

  <!-- 系统通知中心侧边抽屉 -->
  <el-drawer
    v-model="drawerVisible"
    title="系统通知"
    direction="rtl"
    size="400px"
    class="notice-drawer"
  >
    <div class="drawer-header-actions">
      <el-radio-group v-model="noticeTab" size="small" @change="handleTabChange">
        <el-radio-button value="all">全部</el-radio-button>
        <el-radio-button value="unread">未读 ({{ unreadCount }})</el-radio-button>
        <el-radio-button value="read">已读</el-radio-button>
      </el-radio-group>

      <div class="actions-btn-group">
        <el-button
          link
          type="primary"
          size="small"
          :icon="Check"
          :disabled="unreadCount === 0"
          @click="handleMarkAllRead"
        >
          全部已读
        </el-button>
        <el-button
          link
          size="small"
          :icon="Refresh"
          @click="fetchNotices"
        >
          刷新
        </el-button>
      </div>
    </div>

    <!-- 通知列表容器 -->
    <div v-loading="noticeLoading" class="notice-list-container">
      <div v-if="noticeList.length === 0" class="empty-box">
        <el-empty description="暂无通知记录" :image-size="80" />
      </div>

      <div
        v-for="item in noticeList"
        :key="item.id"
        class="notice-item"
        :class="{ 'is-unread': item.isRead === 0 }"
        @click="handleMarkRead(item)"
      >
        <div class="notice-item-top">
          <div class="tag-and-title">
            <el-tag size="small" :type="getNoticeTagType(item.type)" effect="plain">
              {{ item.typeName || '通知' }}
            </el-tag>
            <span class="notice-title" :title="item.title">{{ item.title }}</span>
          </div>
          <el-button
            link
            type="danger"
            size="small"
            class="delete-btn"
            :icon="Delete"
            @click="(e: Event) => handleDeleteNotice(item, e)"
          />
        </div>

        <div class="notice-content">{{ item.content }}</div>

        <div class="notice-footer">
          <span class="notice-time">{{ formatNoticeTime(item.createTime) }}</span>
          <span v-if="item.isRead === 1" class="read-status">已读</span>
          <span v-else class="read-status">未读</span>
        </div>
      </div>

      <!-- 底部加载更早通知分页入口 -->
      <div v-if="noticeList.length > 0" class="notice-pagination-bar">
        <el-button
          v-if="hasMoreNotices"
          text
          type="primary"
          :loading="noticeLoading"
          class="load-more-btn"
          @click="loadMoreNotices"
        >
          加载更早的通知（已显示 {{ noticeList.length }} / 共 {{ noticeTotal }} 条）
        </el-button>
        <span v-else class="all-loaded-tip">
          已显示全部通知（共 {{ noticeTotal }} 条）
        </span>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
.layout-container {
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

/* ---------- 侧边栏：中性深色，不用模板蓝 ---------- */
.aside {
  background-color: var(--app-sider-bg);
  transition: width 0.2s ease;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--app-sider-bg-deep);
}

.logo-box {
  height: var(--app-header-height);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px;
  flex-shrink: 0;
}

.logo-mark {
  width: 22px;
  height: 22px;
  fill: var(--app-sider-text-active);
  flex-shrink: 0;
}

.logo-title {
  font-size: var(--app-font-base);
  font-weight: 600;
  color: var(--app-sider-text-active);
  white-space: nowrap;
  letter-spacing: 0.01em;
}

.menu {
  border-right: none;
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px;
}

.menu :deep(.el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin-bottom: 2px;
  border-radius: var(--app-radius-sm);
  font-size: 14px;
}

.menu :deep(.el-menu-item:hover) {
  background-color: var(--app-sider-item-active) !important;
  color: var(--app-sider-text-active) !important;
}

/* 选中态：底色 + 左侧主色条，不用整块蓝底 */
.menu :deep(.el-menu-item.is-active) {
  background-color: var(--app-sider-item-active) !important;
  color: var(--app-sider-text-active) !important;
  font-weight: 500;
  position: relative;
}

.menu :deep(.el-menu-item.is-active)::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 0 2px 2px 0;
  background-color: var(--app-primary);
}

/* ---------- 顶栏 ---------- */
.header {
  height: var(--app-header-height);
  background-color: var(--app-surface);
  border-bottom: 1px solid var(--app-border-light);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--app-space-5);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: var(--app-space-3);
}

.collapse-btn {
  font-size: var(--app-font-lg);
  cursor: pointer;
  color: var(--app-text-3);
  display: flex;
  align-items: center;
  padding: 4px;
  border-radius: var(--app-radius-sm);
  transition: color 0.15s, background-color 0.15s;
}

.collapse-btn:hover {
  color: var(--app-text-1);
  background-color: var(--app-fill-strong);
}

.page-title {
  font-size: var(--app-font-base);
  font-weight: 500;
  color: var(--app-text-1);
}

.header-right {
  display: flex;
  align-items: center;
  gap: var(--app-space-4);
}

/* 推送状态：静默呈现，不抢注意力 */
.ws-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--app-font-xs);
  color: var(--app-text-3);
  user-select: none;
}

.ws-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--app-text-4);
  display: inline-block;
}

.ws-dot.is-active {
  background-color: var(--app-success);
}

.notice-badge {
  display: flex;
  align-items: center;
}

.notice-badge :deep(.el-badge__content) {
  border: none;
  font-size: var(--app-font-xs);
  height: 16px;
  line-height: 16px;
  padding: 0 4px;
}

/* 顶栏图标按钮：方形透明，无边框 */
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: var(--app-radius-sm);
  background: transparent;
  color: var(--app-text-2);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

.icon-btn:hover {
  background-color: var(--app-fill-strong);
  color: var(--app-text-1);
}

.user-dropdown {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: var(--app-radius-sm);
  transition: background-color 0.15s;
}

.user-dropdown:hover {
  background-color: var(--app-fill-strong);
}

.username {
  font-size: var(--app-font-sm);
  color: var(--app-text-2);
}

.user-caret {
  font-size: 12px;
  color: var(--app-text-4);
}

/* ---------- 主内容区 ---------- */
.main {
  background-color: var(--app-bg);
  padding: var(--app-space-5);
  overflow-y: auto;
}

/* ---------- 通知抽屉 ---------- */
.drawer-header-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: var(--app-space-3);
  border-bottom: 1px solid var(--app-border-light);
  margin-bottom: var(--app-space-3);
}

.actions-btn-group {
  display: flex;
  align-items: center;
  gap: var(--app-space-1);
}

.notice-list-container {
  max-height: calc(100vh - 130px);
  overflow-y: auto;
}

.empty-box {
  padding: 40px 0;
}

/* 通知条目：靠左侧色条区分未读，不整块铺色 */
.notice-item {
  position: relative;
  padding: var(--app-space-3) var(--app-space-3) var(--app-space-3) 14px;
  border-bottom: 1px solid var(--app-border-light);
  cursor: pointer;
  transition: background-color 0.15s;
}

.notice-item:hover {
  background-color: var(--app-fill);
}

.notice-item.is-unread::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  width: 3px;
  height: 16px;
  border-radius: 0 2px 2px 0;
  background-color: var(--app-primary);
}

.notice-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--app-space-2);
  margin-bottom: 6px;
}

.tag-and-title {
  display: flex;
  align-items: center;
  gap: var(--app-space-2);
  min-width: 0;
}

.notice-title {
  font-size: var(--app-font-sm);
  font-weight: 600;
  color: var(--app-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.notice-item:not(.is-unread) .notice-title {
  font-weight: 500;
  color: var(--app-text-2);
}

.delete-btn {
  opacity: 0;
  flex-shrink: 0;
  transition: opacity 0.15s;
}

.notice-item:hover .delete-btn {
  opacity: 1;
}

.notice-content {
  font-size: var(--app-font-sm);
  line-height: 1.6;
  color: var(--app-text-3);
  margin-bottom: var(--app-space-2);
  word-break: break-word;
}

.notice-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--app-font-xs);
}

.notice-time {
  color: var(--app-text-4);
}

.read-status {
  color: var(--app-text-4);
}

.notice-pagination-bar {
  text-align: center;
  padding: var(--app-space-4) 0 var(--app-space-2);
}

.load-more-btn {
  font-size: var(--app-font-sm);
}

.all-loaded-tip {
  font-size: var(--app-font-xs);
  color: var(--app-text-4);
}
</style>

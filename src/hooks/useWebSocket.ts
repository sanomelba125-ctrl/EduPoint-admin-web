import { ref } from 'vue'
import { ElNotification } from 'element-plus'
import { getCurrentUserApi } from '@/api/auth'

const ws = ref<WebSocket | null>(null)
const isConnected = ref(false)
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let heartbeatTimer: ReturnType<typeof setInterval> | null = null
let reconnectAttempts = 0
const MAX_RECONNECT_ATTEMPTS = 5
const HEARTBEAT_INTERVAL_MS = 30000
const WS_HEARTBEAT_PING = 'ping'
const WS_HEARTBEAT_PONG = 'pong'
let isManualClose = false
let hasOpenedInCurrentAttempt = false
let awaitingPong = false
let connectionEpoch = 0

/**
 * 子协议标记，必须与后端 WebSocketConstants.PROTOCOL_MARKER 保持一致。
 * 浏览器 WebSocket 无法自定义请求头，因此用 [标记, token] 两个子协议把登录凭据带给服务端。
 */
const WS_SUB_PROTOCOL_MARKER = 'satoken'

type MessageListener = (data: any) => void
const messageListeners = new Set<MessageListener>()

export function onWsMessage(listener: MessageListener) {
  messageListeners.add(listener)
  return () => {
    messageListeners.delete(listener)
  }
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

function detachHandlers(socket: WebSocket) {
  socket.onopen = null
  socket.onmessage = null
  socket.onclose = null
  socket.onerror = null
}

export function useWebSocket() {
  const handleConnectionDrop = (
    epoch: number,
    currentWs: WebSocket,
    userType: 'admin' | 'student',
    userId: string | number,
    closedBeforeOpen: boolean,
    closeOldSocket = false
  ) => {
    if (epoch !== connectionEpoch || ws.value !== currentWs) return
    stopHeartbeat()
    awaitingPong = false
    isConnected.value = false
    ws.value = null
    detachHandlers(currentWs)
    if (closeOldSocket) {
      try {
        currentWs.close()
      } catch {
        // ignore
      }
    }
    if (isManualClose) {
      console.log('[WebSocket] 已手动断开连接，无需自动重连')
      return
    }
    console.log('[WebSocket] 连接断开，准备重试')
    scheduleReconnect(userType, userId, closedBeforeOpen, epoch)
  }

  const startHeartbeat = (
    epoch: number,
    currentWs: WebSocket,
    userType: 'admin' | 'student',
    userId: string | number
  ) => {
    stopHeartbeat()
    heartbeatTimer = setInterval(() => {
      if (epoch !== connectionEpoch || ws.value !== currentWs) {
        stopHeartbeat()
        return
      }
      if (currentWs.readyState !== WebSocket.OPEN) {
        return
      }
      if (awaitingPong) {
        console.warn('[WebSocket] 上一周期未收到 pong 响应，判定为半开死连接并触发重连')
        handleConnectionDrop(epoch, currentWs, userType, userId, false, true)
        return
      }
      try {
        awaitingPong = true
        currentWs.send(WS_HEARTBEAT_PING)
      } catch (err) {
        console.warn('[WebSocket] 心跳发送失败，主动断连重连:', err)
        if (epoch === connectionEpoch && ws.value === currentWs) {
          handleConnectionDrop(epoch, currentWs, userType, userId, false, true)
        }
      }
    }, HEARTBEAT_INTERVAL_MS)
  }

  // 建立长连接
  const connect = (userType: 'admin' | 'student', userId: string | number) => {
    if (!userId) return
    if (ws.value && (ws.value.readyState === WebSocket.OPEN || ws.value.readyState === WebSocket.CONNECTING)) {
      return
    }

    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }

    const epoch = ++connectionEpoch
    isManualClose = false
    hasOpenedInCurrentAttempt = false
    awaitingPong = false

    // 握手必须携带登录凭据，缺失时直接跳过，避免反复发起必然被拒绝的连接
    const token = localStorage.getItem('admin_token')
    if (!token) {
      console.warn('[WebSocket] 未获取到登录凭据，跳过连接')
      return
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host || 'localhost:3000'
    const defaultWsUrl = `${protocol}//${host}/api/ws/${userType}/${userId}`
    const wsUrl = (import.meta.env.VITE_WS_BASE_URL as string)
      ? `${import.meta.env.VITE_WS_BASE_URL}/${userType}/${userId}`
      : defaultWsUrl

    let currentWs: WebSocket
    try {
      currentWs = new WebSocket(wsUrl, [WS_SUB_PROTOCOL_MARKER, token])
      ws.value = currentWs
    } catch (err) {
      console.warn('[WebSocket] 创建连接失败:', err)
      ws.value = null
      scheduleReconnect(userType, userId, true, epoch)
      return
    }

    currentWs.onopen = () => {
      if (epoch !== connectionEpoch || ws.value !== currentWs) return
      hasOpenedInCurrentAttempt = true
      awaitingPong = false
      isConnected.value = true
      reconnectAttempts = 0
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      startHeartbeat(epoch, currentWs, userType, userId)
      console.log(`[WebSocket] 连接已就绪: ${userType}_${userId}`)
    }

    currentWs.onmessage = (event) => {
      if (epoch !== connectionEpoch || ws.value !== currentWs) return
      const raw = typeof event.data === 'string' ? event.data.trim() : event.data
      if (!raw) return
      awaitingPong = false
      if (raw === '连接成功' || raw === WS_HEARTBEAT_PONG) return

      console.log('[WebSocket] 收到推送消息:', event.data)

      try {
        const data = JSON.parse(event.data)
        const title = data.title || (data.type === 'gift_exchange' ? '新礼品兑换订单' : '实时系统通知')
        const message = data.content || data.msg || data.message || JSON.stringify(data)

        ElNotification({
          title,
          message,
          type: 'warning',
          position: 'top-right',
          duration: 6000
        })

        // 通知所有订阅监听器
        messageListeners.forEach((listener) => {
          try {
            listener(data)
          } catch (e) {
            console.error('[WebSocket] 监听回调执行异常:', e)
          }
        })
      } catch {
        ElNotification({
          title: '实时系统通知',
          message: event.data,
          type: 'info',
          position: 'top-right',
          duration: 5000
        })

        messageListeners.forEach((listener) => {
          try {
            listener({ text: event.data })
          } catch (e) {
            console.error('[WebSocket] 监听回调执行异常:', e)
          }
        })
      }
    }

    currentWs.onclose = () => {
      handleConnectionDrop(epoch, currentWs, userType, userId, !hasOpenedInCurrentAttempt, false)
    }

    currentWs.onerror = (error) => {
      if (epoch !== connectionEpoch || ws.value !== currentWs) return
      console.warn('[WebSocket] 发生错误:', error)
      if (currentWs.readyState === WebSocket.OPEN || currentWs.readyState === WebSocket.CONNECTING) {
        currentWs.close()
      }
    }
  }

  // 断线重连机制（5秒重试，带上限；握手阶段异常关闭时先静默调用 /auth/me 探活区分鉴权失效）
  const scheduleReconnect = (
    userType: 'admin' | 'student',
    userId: string | number,
    closedBeforeOpen: boolean,
    epoch: number
  ) => {
    if (epoch !== connectionEpoch || isManualClose) return
    if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      console.warn(`[WebSocket] 已达到最大重连次数(${MAX_RECONNECT_ATTEMPTS})，停止自动重连`)
      return
    }
    if (reconnectTimer) return
    reconnectAttempts++
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null
      if (epoch !== connectionEpoch || isManualClose) return
      const token = localStorage.getItem('admin_token')
      if (!token) return

      if (closedBeforeOpen) {
        try {
          await getCurrentUserApi({ silentError: true })
        } catch {
          if (epoch !== connectionEpoch || !localStorage.getItem('admin_token') || isManualClose) {
            if (epoch === connectionEpoch && !localStorage.getItem('admin_token')) {
              console.warn('[WebSocket] 鉴权已失效，停止自动重连')
              disconnect()
            }
            return
          }
        }
        if (epoch !== connectionEpoch || !localStorage.getItem('admin_token') || isManualClose) {
          return
        }
      }

      connect(userType, userId)
    }, 5000)
  }

  // 手动断开
  const disconnect = () => {
    connectionEpoch++
    isManualClose = true
    hasOpenedInCurrentAttempt = false
    awaitingPong = false
    reconnectAttempts = 0
    stopHeartbeat()
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    const oldWs = ws.value
    ws.value = null
    isConnected.value = false
    if (oldWs) {
      detachHandlers(oldWs)
      try {
        oldWs.close()
      } catch {
        // ignore
      }
    }
  }

  return {
    ws,
    isConnected,
    connect,
    disconnect
  }
}

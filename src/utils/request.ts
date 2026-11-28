import axios from 'axios'
import type { AxiosInstance, AxiosResponse, AxiosRequestConfig, AxiosError } from 'axios'
import { ElMessage } from 'element-plus'
import { getActivePinia } from 'pinia'
import { useUserStore } from '@/store/user'

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** 为 true 时跳过非 401 异常（业务错误、5xx、网络超时等）的全局 ElMessage 弹窗 */
    silentError?: boolean
  }
}

let isRedirectingToLogin = false

function extractRequestToken(headers: AxiosRequestConfig['headers']): string {
  if (!headers) return ''
  const raw =
    typeof (headers as { get?: (key: string) => unknown }).get === 'function'
      ? (headers as { get: (key: string) => unknown }).get('satoken')
      : (headers as Record<string, unknown>)['satoken']
  return typeof raw === 'string' ? raw : ''
}

function isStaleSessionRequest(headers: AxiosRequestConfig['headers']): boolean {
  const requestToken = extractRequestToken(headers)
  const currentToken = localStorage.getItem('admin_token')
  return Boolean(requestToken && currentToken && requestToken !== currentToken)
}

function clearAuthAndRedirect(message: string) {
  if (getActivePinia()) {
    useUserStore().logout()
  } else {
    localStorage.removeItem('admin_token')
    localStorage.removeItem('admin_user_info')
  }
  if (window.location.pathname === '/login') {
    ElMessage.error(message)
    return
  }
  if (isRedirectingToLogin) {
    return
  }
  isRedirectingToLogin = true
  ElMessage.error(message)
  window.location.href = '/login'
  setTimeout(() => {
    isRedirectingToLogin = false
  }, 1500)
}

/**
 * 统一 RESTful API 响应数据结构
 */
export interface ApiResponse<T = any> {
  code: number
  message: string
  data: T
  timestamp: number
}

export interface ApiError extends Error {
  code?: number
  isBusiness?: boolean
  handled?: boolean
}

export function isBusinessError(error: unknown): boolean {
  return Boolean(
    (error as ApiError)?.isBusiness ||
    ((error as ApiError)?.code !== undefined && ((error as ApiError).code as number) >= 10000)
  )
}

// 创建 axios 实例：优先读取环境变量中配置的后端服务地址，支持直连后端(如 http://localhost:8080/api)或通过 Vite/Nginx 代理(/api)
const request: AxiosInstance = axios.create({
  baseURL: (import.meta.env.VITE_API_BASE_URL as string) || '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器
request.interceptors.request.use(
  (config) => {
    // 注入 Sa-Token 认证请求头
    const token = localStorage.getItem('admin_token')
    if (token) {
      config.headers['satoken'] = token
    }
    // 若为 FormData 文件上传，删除默认 application/json 让浏览器自动计算 boundary
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type']
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器：严格遵循 RESTful 规范（200 正常，5XX 错误）
request.interceptors.response.use(
  (response: AxiosResponse<ApiResponse>) => {
    const res = response.data

    // 1. 如果响应为二进制文件流 (如导出 Excel/下载附件)，直接返回完整响应对象以便解析 headers 与 Blob
    if (response.config.responseType === 'blob') {
      return response as any
    }

    // 2. 200 状态码：接口正常成功，解包并返回业务数据 data
    if (res.code === 200) {
      return res.data
    }

    // 3. 401 状态码：登录未授权或 Token 过期
    if (res.code === 401) {
      if (!isStaleSessionRequest(response.config.headers)) {
        clearAuthAndRedirect(res.message || '登录已过期，请重新登录')
      }
      return Promise.reject(new Error(res.message || 'Unauthorized'))
    }

    const silentError = Boolean(response.config.silentError)

    // 4. 领域业务异常码 (2xxxx 用户域, 3xxxx 活动域, 4xxxx 积分商城域, 5xxxx 协同域)
    if (res.code >= 10000) {
      const errMsg = res.message || '业务操作未通过'
      if (!silentError) {
        ElMessage.warning(errMsg)
      }
      const err = new Error(errMsg) as ApiError
      err.code = res.code
      err.isBusiness = true
      err.handled = !silentError
      return Promise.reject(err)
    }

    // 5. 5XX 服务端异常码：提取 message 错误信息并告警
    if (res.code >= 500 && res.code < 600) {
      const errMsg = res.message || `服务端内部错误 [${res.code}]`
      if (!silentError) {
        ElMessage.error(errMsg)
      }
      const err = new Error(errMsg) as ApiError
      err.code = res.code
      err.handled = !silentError
      return Promise.reject(err)
    }

    // 6. 其他异常状态码兜底提示
    const fallbackMsg = res.message || `接口请求异常 [${res.code}]`
    if (!silentError) {
      ElMessage.error(fallbackMsg)
    }
    const err = new Error(fallbackMsg) as ApiError
    err.code = res.code
    err.handled = !silentError
    return Promise.reject(err)
  },
  (error: AxiosError<{ message?: string }>) => {
    // 处理 HTTP 网络层面的错误状态码 (如 HTTP 500, 502, 504, 404, 403 等)
    const status = error.response?.status
    const serverMessage = error.response?.data?.message
    const silentError = Boolean(error.config?.silentError)

    if (status === 401) {
      if (!isStaleSessionRequest(error.config?.headers)) {
        clearAuthAndRedirect('登录状态已失效，请重新登录 [HTTP 401]')
      }
    } else if (!silentError) {
      if (status && status >= 500) {
        // 5XX HTTP 错误处理
        const errMsg = serverMessage || `服务器内部错误 [HTTP ${status}]，请稍后重试或联系管理员`
        ElMessage.error(errMsg)
      } else if (status === 404) {
        ElMessage.error('请求的 RESTful 资源路径不存在 [HTTP 404]')
      } else if (status === 403) {
        ElMessage.error('当前登录账号无权限访问该资源 [HTTP 403]')
      } else {
        ElMessage.error(serverMessage || error.message || '网络连接超时或网络异常，请检查网络设置')
      }
    }

    return Promise.reject(error)
  }
)

/**
 * 封装 RESTful 常用请求工具函数，支持强类型泛型推导
 */
export const http = {
  get<T = any>(url: string, params?: any, config?: AxiosRequestConfig): Promise<T> {
    return request.get(url, { params, ...config }) as unknown as Promise<T>
  },
  post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    return request.post(url, data, config) as unknown as Promise<T>
  },
  put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    return request.put(url, data, config) as unknown as Promise<T>
  },
  delete<T = any>(url: string, params?: any, config?: AxiosRequestConfig): Promise<T> {
    return request.delete(url, { params, ...config }) as unknown as Promise<T>
  }
}

export default request

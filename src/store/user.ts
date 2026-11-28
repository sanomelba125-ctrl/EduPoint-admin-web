import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface UserInfo {
  id: number
  username: string
  nickname: string
  avatar?: string
  role?: string
}

export const useUserStore = defineStore('user', () => {
  const token = ref<string>(localStorage.getItem('admin_token') || '')

  // 用户信息（含 role）仅驻留 Pinia 内存，不从 localStorage 读取或持久化，防止角色被篡改及损坏 JSON 导致启动白屏
  localStorage.removeItem('admin_user_info')
  const userInfo = ref<UserInfo | null>(null)
  const isCollapse = ref<boolean>(false)

  const setToken = (newToken: string) => {
    token.value = newToken
    localStorage.setItem('admin_token', newToken)
  }

  const setUserInfo = (info: UserInfo | null) => {
    userInfo.value = info
  }

  const toggleCollapse = () => {
    isCollapse.value = !isCollapse.value
  }

  const logout = () => {
    token.value = ''
    userInfo.value = null
    localStorage.removeItem('admin_token')
    localStorage.removeItem('admin_user_info')
  }

  return {
    token,
    userInfo,
    isCollapse,
    setToken,
    setUserInfo,
    toggleCollapse,
    logout
  }
})

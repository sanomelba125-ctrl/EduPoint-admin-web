<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { loginApi } from '@/api/auth'

const router = useRouter()
const userStore = useUserStore()

const loginFormRef = ref<FormInstance>()
const loading = ref(false)

const form = reactive({
  username: '',
  password: ''
})

const rules = reactive<FormRules>({
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
})

const handleLogin = async () => {
  if (!loginFormRef.value) return
  const valid = await loginFormRef.value.validate().catch(() => false)
  if (!valid) return

  loading.value = true
  try {
    const res = await loginApi({
      username: form.username.trim(),
      password: form.password.trim()
    })

    if (!res?.token) {
      ElMessage.error('登录响应缺少令牌，请检查后端服务')
      return
    }

    userStore.setToken(res.token)
    const loginUser = res.userInfo ?? res.user ?? null
    userStore.setUserInfo(loginUser)
    ElMessage.success('登录成功')
    await router.push('/dashboard')
  } catch {
    // 业务错误已由 request.ts 统一弹出提示，此处不再重复，且严禁伪造登录态
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-wrapper">
    <div class="login-card">
      <!-- 品牌头部区 -->
      <div class="brand-header">
        <svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3L1 9L12 15L21 10.09V17H23V9M5 13.18V17.18L12 21L19 17.18V13.18L12 17L5 13.18Z" />
        </svg>
        <h1 class="brand-title">EduPoint</h1>
        <p class="brand-sub">校园活动积分平台 · 管理端</p>
      </div>

      <!-- 登录表单 -->
      <el-form
        ref="loginFormRef"
        :model="form"
        :rules="rules"
        label-position="top"
        class="login-form"
        @keyup.enter="handleLogin"
      >
        <el-form-item label="账号" prop="username">
          <el-input
            v-model="form.username"
            placeholder="管理员账号"
            size="large"
            autocomplete="username"
            clearable
          />
        </el-form-item>

        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="登录密码"
            size="large"
            autocomplete="current-password"
            show-password
          />
        </el-form-item>

        <el-button
          type="primary"
          size="large"
          class="login-btn"
          :loading="loading"
          @click="handleLogin"
        >
          登录
        </el-button>
      </el-form>
    </div>
  </div>
</template>

<style scoped>
.login-wrapper {
  min-height: 100vh;
  width: 100%;
  background-color: var(--app-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--app-space-5);
}

.login-card {
  width: 100%;
  max-width: 380px;
  background: var(--app-surface);
  border: 1px solid var(--app-border-light);
  border-radius: var(--app-radius-lg);
  padding: 36px 32px 32px;
}

.brand-header {
  margin-bottom: 28px;
}

.brand-mark {
  width: 28px;
  height: 28px;
  fill: var(--app-primary);
  display: block;
}

.brand-title {
  margin: 14px 0 0;
  font-size: var(--app-font-xl);
  font-weight: 600;
  color: var(--app-text-1);
  letter-spacing: -0.01em;
}

.brand-sub {
  margin: 4px 0 0;
  font-size: var(--app-font-sm);
  color: var(--app-text-3);
}

.login-form :deep(.el-form-item__label) {
  font-size: var(--app-font-sm);
  color: var(--app-text-2);
  font-weight: 500;
  padding-bottom: 6px;
}

.login-btn {
  width: 100%;
  height: 40px;
  margin-top: var(--app-space-2);
}
</style>

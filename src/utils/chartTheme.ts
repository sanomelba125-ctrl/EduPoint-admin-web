/**
 * ECharts 图表配色与文字样式（集中管理）
 *
 * ⚠️ 为什么不直接用 CSS 变量：
 * ECharts 基于 Canvas 渲染，**无法解析 `var(--xxx)`** ——
 * 传入 "var(--app-primary)" 会被视为非法色值并回退成默认色。
 * 因此图表色必须以真实色值集中定义在这里，并与 styles/index.css 的设计 token 一一对应。
 * 将来整体换肤时，同步修改本文件与 styles/index.css 两处即可。
 *
 * 配色取向：分类色降饱和、拉开明度差，保证相邻扇区可分辨且整体不刺眼；
 * 文字与轴线沿用全局中性灰阶，图表不自带另一套灰。
 */

export const CHART_COLORS = {
  /** 对应 --app-primary */
  primary: '#2563eb',
  /** 分类色：靛蓝之后依次降饱和 */
  indigo: '#6366f1',
  /** 分类色：青 */
  teal: '#0d9488',
  /** 分类色：琥珀 */
  amber: '#d97706',
  /** 分类色：玫红 */
  rose: '#e11d48',
  /** 分类色：石板蓝 */
  slate: '#64748b',
  /** 分类色：草绿 */
  green: '#65a30d',

  /** 语义色（仅表达状态，不进分类调色板） */
  success: '#16a34a',
  warning: '#d97706',
  danger: '#dc2626',
  info: '#64748b',
} as const

/**
 * 分类调色板（饼图、多系列图等）
 * 顺序即 ECharts 的默认取色顺序 —— 首个色与主色一致，保证全站视觉锚点统一。
 */
export const CHART_PALETTE: string[] = [
  CHART_COLORS.primary,
  CHART_COLORS.teal,
  CHART_COLORS.amber,
  CHART_COLORS.indigo,
  CHART_COLORS.rose,
  CHART_COLORS.green,
  CHART_COLORS.slate,
]

/** 图表文字与坐标轴样式（与 styles/index.css 的中性色阶一一对应） */
export const CHART_TEXT = {
  /** 主文字（对应 --app-text-1） */
  title: '#0f172a',
  /** 常规文字（对应 --app-text-2） */
  regular: '#334155',
  /** 次要文字（对应 --app-text-3） */
  secondary: '#64748b',
  /** 占位文字（对应 --app-text-4） */
  placeholder: '#94a3b8',
  /** 坐标轴线（对应 --app-border） */
  axisLine: '#e2e8f0',
  /** 分隔线（对应 --app-border-light） */
  splitLine: '#edf1f6',
  /** 提示框描边（对应 --app-border-light） */
  border: '#e2e8f0',
  /** 白色（提示框底、饼图描边） */
  white: '#ffffff',
} as const

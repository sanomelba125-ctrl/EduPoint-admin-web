import { http } from '@/utils/request'
import type { PageQuery, PageResult } from './types'

export type QaCategory = 'RULE' | 'ACTIVITY' | 'GIFT' | 'SCORE' | 'OTHER'

export interface QaKnowledgeVO {
  id: number
  category: QaCategory
  question: string
  answer: string
  keywords?: string
  status: number // 0-禁用 1-启用
  sortOrder: number
  viewCount: number
  createTime?: string
  updateTime?: string
}

export interface QaKnowledgeDTO {
  id?: number
  category: string
  question: string
  answer: string
  keywords?: string
  sortOrder?: number
  status?: number
}

export interface QaKnowledgeQuery extends PageQuery {
  category?: string
  keyword?: string
  status?: number | string
}

export interface RagStatsVO {
  enabled: boolean
  embeddingAvailable: boolean
  rerankAvailable: boolean
  embeddingModel: string
  rerankModel: string
  minScore: number
  topN: number
  activeChunkCount: number
}

export interface RagSyncSummaryVO {
  totalKnowledge: number
  indexedKnowledge: number
  totalChunks: number
  embeddedChunks: number
  skippedKnowledge: number
  costMs: number
}

/**
 * 分页获取知识库条目列表 (GET /api/admin/qa-knowledge/page)
 */
export function getQaKnowledgePage(params: QaKnowledgeQuery): Promise<PageResult<QaKnowledgeVO>> {
  return http.get<PageResult<QaKnowledgeVO>>('/admin/qa-knowledge/page', params)
}

/**
 * 根据 ID 获取单条知识库详情 (GET /api/admin/qa-knowledge/{id})
 */
export function getQaKnowledgeById(id: number): Promise<QaKnowledgeVO> {
  return http.get<QaKnowledgeVO>(`/admin/qa-knowledge/${id}`)
}

/**
 * 新增知识库条目 (POST /api/admin/qa-knowledge)
 */
export function createQaKnowledge(data: QaKnowledgeDTO): Promise<boolean> {
  return http.post<boolean>('/admin/qa-knowledge', data)
}

/**
 * 更新知识库条目 (PUT /api/admin/qa-knowledge)
 */
export function updateQaKnowledge(data: QaKnowledgeDTO): Promise<boolean> {
  return http.put<boolean>('/admin/qa-knowledge', data)
}

/**
 * 删除知识库条目 (DELETE /api/admin/qa-knowledge/{id})
 */
export function deleteQaKnowledge(id: number): Promise<boolean> {
  return http.delete<boolean>(`/admin/qa-knowledge/${id}`)
}

/**
 * 切换知识库条目启用状态 (PUT /api/admin/qa-knowledge/{id}/status?status=0|1)
 */
export function toggleQaKnowledgeStatus(id: number, status: number): Promise<boolean> {
  return http.put<boolean>(`/admin/qa-knowledge/${id}/status`, null, {
    params: { status }
  })
}

/**
 * 获取知识库 Hybrid RAG 向量索引与模型配置统计 (GET /api/admin/qa-knowledge/rag/stats)
 */
export function getQaKnowledgeRagStats(silent = false): Promise<RagStatsVO> {
  return http.get<RagStatsVO>('/admin/qa-knowledge/rag/stats', undefined, silent ? { silentError: true } : undefined)
}

/**
 * 触发知识库 Hybrid RAG 索引同步或全量重建 (POST /api/admin/qa-knowledge/rag/rebuild?force=false|true)
 */
export function rebuildQaKnowledgeRagIndex(force = false): Promise<RagSyncSummaryVO> {
  return http.post<RagSyncSummaryVO>('/admin/qa-knowledge/rag/rebuild', null, {
    params: { force },
    timeout: 60000
  })
}

import { useCallback, useEffect, useState } from 'react'
import { Button, IconCloseOutlineRegular, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  DigitalEmployeeProfile,
  EmployeeMemoryCategory,
  EmployeeMemoryEntry,
  EmployeeMemoryProposal,
} from '../../shared.js'
import {
  fetchEmployeeMemories,
  fetchMemoryProposals,
  resolveMemoryProposal,
  rollbackEmployeeMemory,
  saveEmployeeMemory,
} from './api.js'
import { ConfirmModal } from './ConfirmModal.tsx'
import { MEMORY_CATEGORY_LABELS, MEMORY_PROPOSAL_ACTION_LABELS, formatDisplayTime } from './helpers.js'

interface EmployeeMemoryDrawerProps {
  readonly employee: DigitalEmployeeProfile
  readonly initialTab?: 'active' | 'proposals'
  readonly onClose: () => void
  readonly onProposalsChanged?: () => void
}

export function EmployeeMemoryDrawer({
  employee,
  initialTab = 'active',
  onClose,
  onProposalsChanged,
}: EmployeeMemoryDrawerProps) {
  const [subTab, setSubTab] = useState<'active' | 'proposals'>(initialTab)
  const [items, setItems] = useState<readonly EmployeeMemoryEntry[]>([])
  const [proposals, setProposals] = useState<readonly EmployeeMemoryProposal[]>([])
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [categoryFilter, setCategoryFilter] = useState<EmployeeMemoryCategory | 'all'>('all')
  const [query, setQuery] = useState('')
  const [expandedRevisions, setExpandedRevisions] = useState<Record<string, boolean>>({})

  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<EmployeeMemoryCategory>('guideline')
  const [content, setContent] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDeleteMemId, setConfirmDeleteMemId] = useState<string | null>(null)

  const loadMemories = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [list, propList] = await Promise.all([
        fetchEmployeeMemories(employee.id),
        fetchMemoryProposals({ employeeId: employee.id, status: 'pending' }).catch(() => []),
      ])
      setItems(list)
      setProposals(propList)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [employee.id])

  const handleResolveProposal = async (proposalId: string, decision: 'accept' | 'dismiss') => {
    setBusyProposalId(proposalId)
    setError(null)
    try {
      await resolveMemoryProposal({ proposalId, decision })
      await loadMemories()
      onProposalsChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyProposalId(null)
    }
  }

  useEffect(() => {
    void loadMemories()
  }, [loadMemories])

  const resetForm = () => {
    setEditingId(undefined)
    setTitle('')
    setCategory('guideline')
    setContent('')
    setReason('')
  }

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      setError('请填写记忆标题与内容')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveEmployeeMemory({
        employeeId: employee.id,
        ...(editingId ? { id: editingId } : {}),
        title: title.trim(),
        category,
        content: content.trim(),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      })
      resetForm()
      await loadMemories()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleToggleEnabled = async (entry: EmployeeMemoryEntry) => {
    try {
      await saveEmployeeMemory({
        employeeId: employee.id,
        id: entry.id,
        title: entry.title,
        category: entry.category,
        content: entry.content,
        enabled: !entry.enabled,
        reason: entry.enabled ? '停用记忆' : '启用记忆',
      })
      await loadMemories()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDelete = async (memoryId: string) => {
    setConfirmDeleteMemId(null)
    try {
      await saveEmployeeMemory({
        employeeId: employee.id,
        action: 'delete',
        id: memoryId,
      })
      if (editingId === memoryId) resetForm()
      await loadMemories()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRollback = async (memoryId: string, targetRevisionId: string) => {
    try {
      await rollbackEmployeeMemory({
        employeeId: employee.id,
        memoryId,
        targetRevisionId,
      })
      await loadMemories()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const filtered = items.filter((entry) => {
    if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false
    const q = query.trim().toLowerCase()
    if (q) {
      return `${entry.title} ${entry.content}`.toLowerCase().includes(q)
    }
    return true
  })

  return (
    <div className="emp-drawer-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <aside className="emp-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="emp-drawer-head">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>记忆库：{employee.name}</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </div>

        <div className="emp-drawer-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="yunEmpTabBtn"
              data-active={subTab === 'active'}
              onClick={() => setSubTab('active')}
            >
              生效记忆 ({items.length})
            </button>
            <button
              type="button"
              className="yunEmpTabBtn"
              data-active={subTab === 'proposals'}
              onClick={() => setSubTab('proposals')}
            >
              待审提案 ({proposals.length})
            </button>
          </div>

          {error ? <div className="yunEmpNotice">{error}</div> : null}

          {subTab === 'proposals' ? (
            proposals.length === 0 ? (
              <div className="yunEmpEmpty">暂无待审核的记忆沉淀提案</div>
            ) : (
              proposals.map((prop) => {
                const isBusy = busyProposalId === prop.id
                return (
                  <div key={prop.id} className="yunEmpApprovalBox">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <Tag>{MEMORY_PROPOSAL_ACTION_LABELS[prop.action]}</Tag>
                        <Tag>{MEMORY_CATEGORY_LABELS[prop.category]}</Tag>
                        <strong>{prop.title}</strong>
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                        来源任务：{prop.taskId}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{prop.content}</div>
                    <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>
                      提炼理由：{prop.reason}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleResolveProposal(prop.id, 'accept')}
                      >
                        采纳入库
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handleResolveProposal(prop.id, 'dismiss')}
                      >
                        忽略
                      </Button>
                    </div>
                  </div>
                )
              })
            )
          ) : (
            <>
              <div className="yunEmpNotice">
                仅「启用」状态的记忆条目会在任务唤醒时注入数字员工上下文；每次编辑与回滚均保留不可变历史快照。
              </div>

          <div className="yunEmpTriggerCard">
            <div style={{ fontWeight: 600, fontSize: 13 }}>
              {editingId ? '编辑记忆条目' : '新增记忆条目'}
            </div>
            <div className="yunEmpTwoCol">
              <input
                className="yunEmpInput"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="记忆标题"
              />
              <select
                className="yunEmpSelect"
                value={category}
                onChange={(e) => setCategory(e.target.value as EmployeeMemoryCategory)}
              >
                {Object.entries(MEMORY_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              className="yunEmpTextarea"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="输入需要员工长期记住的口径、偏好、事实或经验..."
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="yunEmpInput"
                style={{ flex: 1 }}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="变更说明（可选）"
              />
              {editingId ? (
                <Button size="sm" variant="ghost" onClick={resetForm}>
                  取消编辑
                </Button>
              ) : null}
              <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
                {saving ? '保存中...' : editingId ? '保存新版本' : '添加记忆'}
              </Button>
            </div>
          </div>

          <div className="yunEmpToolbarGroup">
            <input
              className="yunEmpInput"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索记忆标题或内容..."
            />
            <select
              className="yunEmpSelect"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as EmployeeMemoryCategory | 'all')}
            >
              <option value="all">全部分类</option>
              {Object.entries(MEMORY_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="yunEmpEmpty">加载记忆中...</div>
          ) : filtered.length === 0 ? (
            <div className="yunEmpEmpty">暂无匹配的记忆条目</div>
          ) : (
            filtered.map((entry) => {
              const expanded = Boolean(expandedRevisions[entry.id])
              return (
                <div key={entry.id} className="yunEmpTriggerCard">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Tag>{MEMORY_CATEGORY_LABELS[entry.category]}</Tag>
                      <strong>{entry.title}</strong>
                      <Tag>{entry.enabled ? '已启用' : '已停用'}</Tag>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button size="sm" onClick={() => void handleToggleEnabled(entry)}>
                        {entry.enabled ? '停用' : '启用'}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setEditingId(entry.id)
                          setTitle(entry.title)
                          setCategory(entry.category)
                          setContent(entry.content)
                          setReason('')
                        }}
                      >
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          setExpandedRevisions((prev) => ({ ...prev, [entry.id]: !expanded }))
                        }
                      >
                        版本 ({entry.revisions.length})
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteMemId(entry.id)}>
                        删除
                      </Button>
                    </div>
                  </div>
                  <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{entry.content}</div>

                  {expanded ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                      {entry.revisions
                        .slice()
                        .reverse()
                        .map((rev) => (
                          <div
                            key={rev.revisionId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 8,
                              alignItems: 'center',
                              padding: '6px 8px',
                              borderRadius: 6,
                              border: '1px solid var(--dsw-alias-border-l2)',
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <div>
                                <strong>{rev.revisionId}</strong> ·{' '}
                                <span title={new Date(rev.updatedAt).toLocaleString()}>
                                  {formatDisplayTime(rev.updatedAt)}
                                </span>
                                {rev.reason ? ` · ${rev.reason}` : ''}
                              </div>
                              <div style={{ color: 'var(--dsw-alias-label-secondary)' }}>
                                {rev.content.slice(0, 100)}
                              </div>
                            </div>
                            {rev.revisionId === entry.currentRevisionId ? (
                              <Tag>当前版本</Tag>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => void handleRollback(entry.id, rev.revisionId)}
                              >
                                回滚到此版本
                              </Button>
                            )}
                          </div>
                        ))}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
            </>
          )}
        </div>
      </aside>
      {confirmDeleteMemId ? (
        <ConfirmModal
          title="删除记忆条目"
          message="确认删除该记忆条目？删除后不可恢复。"
          onConfirm={() => void handleDelete(confirmDeleteMemId)}
          onCancel={() => setConfirmDeleteMemId(null)}
        />
      ) : null}
    </div>
  )
}

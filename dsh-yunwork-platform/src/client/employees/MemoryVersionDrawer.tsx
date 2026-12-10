import React, { useEffect, useState } from 'react'
import type { EmployeeMemoryEntry, EmployeeMemoryRevision, MemoryDiffLine } from '../../shared.js'
import {
  fetchEmployeeMemories,
  fetchMemoryDiff,
  fetchMemoryDocument,
  fetchMemoryVersions,
  rollbackEmployeeMemory,
  saveMemoryDocument,
} from './api.js'
import { formatDisplayTime } from './helpers.js'

interface MemoryVersionDrawerProps {
  readonly employeeId: string
  readonly memoryId?: string
  readonly memoryTitle: string
  readonly onClose: () => void
  readonly onChanged: () => void
  readonly onToast: (message: string, kind?: 'info' | 'success' | 'error') => void
}

export function MemoryVersionDrawer({
  employeeId,
  memoryId: initialMemoryId,
  memoryTitle,
  onClose,
  onChanged,
  onToast,
}: MemoryVersionDrawerProps) {
  const [entries, setEntries] = useState<readonly EmployeeMemoryEntry[]>([])
  const [activeMemoryId, setActiveMemoryId] = useState<string>(initialMemoryId ?? '')
  const [versions, setVersions] = useState<readonly EmployeeMemoryRevision[]>([])
  const [currentRevId, setCurrentRevId] = useState<string>('')
  const [selectedRevId, setSelectedRevId] = useState<string>('')
  const [diffLines, setDiffLines] = useState<readonly MemoryDiffLine[]>([])
  const [docMode, setDocMode] = useState(false)
  const [docText, setDocText] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const list = await fetchEmployeeMemories(employeeId)
        setEntries(list)
        if (list.length === 0) {
          setActiveMemoryId('')
          setDocMode(true)
          const docRes = await fetchMemoryDocument(employeeId)
          setDocText(docRes.text)
          return
        }
        const preferred =
          initialMemoryId && list.some((e) => e.id === initialMemoryId)
            ? initialMemoryId
            : list[0]!.id
        setActiveMemoryId(preferred)
      } catch (err) {
        onToast(err instanceof Error ? err.message : '读取记忆列表失败', 'error')
      }
    })()
  }, [employeeId, initialMemoryId, onToast])

  useEffect(() => {
    if (!activeMemoryId || docMode) return
    void (async () => {
      try {
        const res = await fetchMemoryVersions(employeeId, activeMemoryId)
        setVersions(res.items)
        setCurrentRevId(res.currentRevisionId)
        const target = res.items[1]?.revisionId ?? res.items[0]?.revisionId ?? res.currentRevisionId
        setSelectedRevId(target)
      } catch (err) {
        onToast(err instanceof Error ? err.message : '读取版本历史失败', 'error')
      }
    })()
  }, [employeeId, activeMemoryId, docMode, onToast])

  useEffect(() => {
    if (!activeMemoryId || !selectedRevId || !currentRevId || docMode) return
    void (async () => {
      try {
        const res = await fetchMemoryDiff(employeeId, activeMemoryId, selectedRevId, currentRevId)
        setDiffLines(res.lines)
      } catch {
        setDiffLines([])
      }
    })()
  }, [employeeId, activeMemoryId, selectedRevId, currentRevId, docMode])

  const handleOpenDoc = async () => {
    setDocMode(true)
    try {
      const res = await fetchMemoryDocument(employeeId)
      setDocText(res.text)
    } catch (err) {
      onToast(err instanceof Error ? err.message : '读取完整记忆失败', 'error')
    }
  }

  const handleSaveDoc = async () => {
    setSaving(true)
    try {
      await saveMemoryDocument(employeeId, docText, '整份记忆编辑')
      onToast('完整记忆已保存', 'success')
      setDocMode(false)
      onChanged()
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleRollback = async (revId: string) => {
    if (!activeMemoryId) return
    setSaving(true)
    try {
      await rollbackEmployeeMemory({ employeeId, memoryId: activeMemoryId, targetRevisionId: revId, reason: '版本对比回滚' })
      onToast('已回滚到选定版本', 'success')
      onChanged()
      onClose()
    } catch (err) {
      onToast(err instanceof Error ? err.message : '回滚失败', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="emp-drawer-backdrop" onClick={onClose}>
      <aside className="emp-drawer" style={{ width: 'min(760px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="emp-drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 className="emp-modal-title">{memoryTitle} · 版本对比</h3>
            {entries.length > 0 && !docMode && (
              <select
                className="emp-select-compact"
                value={activeMemoryId}
                onChange={(e) => setActiveMemoryId(e.target.value)}
                aria-label="选择记忆条目"
              >
                {entries.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.title}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="emp-row-actions">
            <button
              type="button"
              className="emp-btn emp-btn-sm"
              onClick={() => (docMode ? setDocMode(false) : void handleOpenDoc())}
            >
              {docMode ? '返回版本对比' : '编辑完整记忆'}
            </button>
            <button type="button" className="emp-btn emp-btn-ghost emp-btn-sm" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="emp-drawer-body">
          {docMode ? (
            <div>
              <textarea
                className="emp-textarea"
                rows={16}
                value={docText}
                onChange={(e) => setDocText(e.target.value)}
              />
              <div className="emp-modal-footer" style={{ marginTop: 12 }}>
                <button type="button" className="emp-btn" onClick={() => setDocMode(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="emp-btn emp-btn-primary"
                  disabled={saving}
                  onClick={() => void handleSaveDoc()}
                >
                  {saving ? '保存中…' : '保存完整记忆'}
                </button>
              </div>
            </div>
          ) : (
            <div className="emp-mem-diff-split">
              <div className="emp-mem-ver-list">
                {versions.map((v) => (
                  <button
                    key={v.revisionId}
                    type="button"
                    className={`emp-res-cat-row ${selectedRevId === v.revisionId ? 'active' : ''}`}
                    style={{ height: 'auto', padding: '8px 10px', flexDirection: 'column', alignItems: 'flex-start' }}
                    onClick={() => setSelectedRevId(v.revisionId)}
                  >
                    <span style={{ fontWeight: 500 }}>
                      {v.revisionId === currentRevId ? '当前版本' : v.reason || v.revisionId}
                    </span>
                    <span className="emp-res-cat-count" title={new Date(v.updatedAt).toLocaleString()}>
                      {formatDisplayTime(v.updatedAt)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="emp-mem-diff-pane">
                {selectedRevId && selectedRevId !== currentRevId && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                    <button
                      type="button"
                      className="emp-btn emp-btn-primary emp-btn-sm"
                      disabled={saving}
                      onClick={() => void handleRollback(selectedRevId)}
                    >
                      一键回滚到此版本
                    </button>
                  </div>
                )}
                <div className="emp-mem-diff-lines">
                  {diffLines.map((line, idx) => (
                    <div key={idx} className={`emp-mem-diff-line ${line.type}`}>
                      <span className="emp-mem-diff-prefix">
                        {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                      </span>
                      <span>{line.text || ' '}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

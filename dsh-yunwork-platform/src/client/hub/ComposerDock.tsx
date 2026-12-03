import { useCallback, useEffect, useState } from 'react'
import { Button, IconAppsAddOutlineRegular, IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { YUNWORK_ROUTES, type YunworkHubAttachmentsResponse, type YunworkResourceItem, type YunworkResourcesResponse } from '../../shared.js'
import { fetchHubJson } from './hub-http.js'

export interface ComposerDockProps {
  readonly sessionId?: string
  readonly revision: number
  readonly onReportSession?: (sessionId: string) => void
  readonly onTogglePicker: () => void
  readonly onChanged: () => void
}

export function ComposerExpertChip ({ sessionId, revision, onReportSession, onTogglePicker, onChanged }: ComposerDockProps) {
  const [data, setData] = useState<YunworkHubAttachmentsResponse | undefined>()

  useEffect(() => {
    if (sessionId) onReportSession?.(sessionId)
  }, [onReportSession, sessionId])

  useEffect(() => {
    if (!sessionId) {
      setData(undefined)
      return
    }
    let cancelled = false
    fetchHubJson<YunworkHubAttachmentsResponse>(`${YUNWORK_ROUTES.hubAttachments}?sessionId=${encodeURIComponent(sessionId)}`)
      .then(result => {
        if (!cancelled) setData(result)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [revision, sessionId])

  const handleDetach = async () => {
    if (!sessionId) return
    await fetch(YUNWORK_ROUTES.hubDetach, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    }).catch(() => {})
    onChanged()
  }

  return (
    <div className="yunComposerDock">
      <Button
        variant="ghost"
        size="sm"
        icon={<IconAppsAddOutlineRegular size={14} />}
        onClick={onTogglePicker}
      >
        专家
      </Button>
      {data?.expert && (
        <span className="yunExpertChip">
          <span>{data.expert.name}</span>
          <button
            type="button"
            className="yunExpertChipClose"
            aria-label="移除当前专家"
            onClick={() => void handleDetach()}
          >
            <IconCloseOutlineRegular size={12} />
          </button>
        </span>
      )}
    </div>
  )
}

export interface ComposerPickerOverlayProps {
  readonly open: boolean
  readonly sessionId?: string
  readonly onClose: () => void
  readonly onChanged: () => void
}

export function ComposerPickerOverlay ({ open, sessionId, onClose, onChanged }: ComposerPickerOverlayProps) {
  const [items, setItems] = useState<readonly YunworkResourceItem[]>([])
  const [loading, setLoading] = useState(false)

  const loadInstalled = useCallback(async () => {
    setLoading(true)
    try {
      const [expertsRes, teamsRes] = await Promise.all([
        fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?kind=expert&limit=50`),
        fetchHubJson<YunworkResourcesResponse>(`${YUNWORK_ROUTES.resources}?kind=team&limit=50`),
      ])
      const combined = [...expertsRes.items, ...teamsRes.items]
        .filter(item => item.installed === true)
      setItems(combined)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) void loadInstalled()
  }, [loadInstalled, open])

  if (!open) return null

  const handleSelect = async (item: YunworkResourceItem) => {
    if (!sessionId) return
    await fetchHubJson(YUNWORK_ROUTES.hubAttach, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, expertId: item.id }),
    })
    onChanged()
    onClose()
  }

  return (
    <div className="yunPickerOverlay">
      <div className="yunPickerHead">
        <strong>选择已安装专家 / 专家团</strong>
        <Button variant="ghost" size="sm" aria-label="关闭" icon={<IconCloseOutlineRegular size={14} />} onClick={onClose} />
      </div>
      {loading ? (
        <div className="yunPickerEmpty">加载中…</div>
      ) : items.length === 0 ? (
        <div className="yunPickerEmpty">暂无已安装专家，请先在左侧「专家·技能·连接器」面板安装</div>
      ) : (
        <div className="yunPickerList">
          {items.map(item => (
            <button key={item.id} type="button" className="yunPickerItem" onClick={() => void handleSelect(item)}>
              <span>{item.name}</span>
              <span className="yunPickerKind">{item.kind === 'team' ? '专家团' : '专家'}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

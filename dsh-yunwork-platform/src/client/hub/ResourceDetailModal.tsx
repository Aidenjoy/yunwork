import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { YunworkResourceItem } from '../../shared.js'

export interface ResourceDetailModalProps {
  readonly item: YunworkResourceItem
  readonly installing: boolean
  readonly canInstall: boolean
  readonly onInstall: (item: YunworkResourceItem) => void
  readonly onClose: () => void
}

export function ResourceDetailModal ({
  item,
  installing,
  canInstall,
  onInstall,
  onClose,
}: ResourceDetailModalProps) {
  return (
    <div className="yunHubDetailBackdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="yunHubDetailPanel" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>{item.name}</h2>
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              <Tag>{item.kind}</Tag>
              {typeof item.version === 'string' && item.version && <Tag>v{item.version}</Tag>}
              {typeof item.vendor === 'string' && item.vendor && <Tag>{item.vendor}</Tag>}
              {typeof item.source === 'string' && item.source && <Tag>{item.source}</Tag>}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>关闭</Button>
        </div>

        <p style={{ marginTop: 14, fontSize: 13, lineHeight: 1.6 }}>
          {item.description || item.summary || '暂无详细介绍'}
        </p>

        {Array.isArray(item.servers) && item.servers.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <strong style={{ fontSize: 12 }}>MCP 服务列表</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
              {item.servers.map((s, idx) => (
                <li key={idx}>{s.name || 'server'}: {s.url || '未提供直连 URL'}</li>
              ))}
            </ul>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
          {(item.description || item.summary) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(item.description || item.summary || '')
              }}
            >
              复制提示词
            </Button>
          )}
          {typeof item.address === 'string' && item.address && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open(item.address, '_blank', 'noopener,noreferrer')}
            >
              打开链接
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={installing || !canInstall}
            onClick={() => onInstall(item)}
          >
            {installing ? '接入中…' : item.installed ? '覆盖更新' : '一键接入'}
          </Button>
        </div>
      </div>
    </div>
  )
}

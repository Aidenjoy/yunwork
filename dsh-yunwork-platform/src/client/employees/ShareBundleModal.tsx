import { useState } from 'react'
import { Button, IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { importEmployeeBundle, importTeamBundle } from './api.js'
import {
  buildShareBundleFilename,
  parseShareBundleJson,
  type ShareBundleKind,
} from './helpers.js'

interface ShareBundleModalProps {
  readonly mode: 'export' | 'import'
  readonly kind: ShareBundleKind
  readonly title: string
  readonly exportBundle?: unknown
  readonly exportName?: string
  readonly onClose: () => void
  readonly onImported?: () => void
}

export function ShareBundleModal({
  mode,
  kind,
  title,
  exportBundle,
  exportName = 'bundle',
  onClose,
  onImported,
}: ShareBundleModalProps) {
  const formattedExport = exportBundle ? JSON.stringify(exportBundle, null, 2) : ''
  const [rawText, setRawText] = useState('')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [createdTokens, setCreatedTokens] = useState<Record<string, string>>({})

  const handleCopy = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(text)
        .then(() => setCopied(true))
        .catch(() => setError('剪贴板写入失败，请手动全选复制'))
    } else {
      setError('当前环境不支持剪贴板写入，请手动复制')
    }
  }

  const handleDownload = () => {
    if (typeof document === 'undefined' || !formattedExport) return
    const blob = new Blob([formattedExport], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = buildShareBundleFilename(kind, exportName)
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result)
        setError(null)
      }
    }
    reader.onerror = () => setError('读取本地文件失败')
    reader.readAsText(file, 'utf8')
  }

  const handleImport = async () => {
    const parsed = parseShareBundleJson(rawText, kind)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    setImporting(true)
    setError(null)
    try {
      if (kind === 'yunwork-employee-bundle') {
        const res = await importEmployeeBundle(parsed.data)
        onImported?.()
        if (Object.keys(res.createdWebhookTokens).length > 0) {
          setCreatedTokens({ ...res.createdWebhookTokens })
          return
        }
      } else {
        await importTeamBundle(parsed.data)
        onImported?.()
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="yunEmpOverlay" role="dialog" aria-modal="true">
      <div className="yunEmpModal">
        <div className="yunEmpModalHead">
          <h2>{title}</h2>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </div>

        <div className="yunEmpModalBody">
          {error ? <div className="yunEmpNotice">{error}</div> : null}

          {mode === 'export' ? (
            <>
              <div className="yunEmpNotice">
                已自动剥离 Webhook Token、本机工作目录与运行记录，可安全分享给同事导入使用。
              </div>
              <textarea
                className="yunEmpTextarea"
                style={{ minHeight: 260, fontFamily: 'monospace', fontSize: 12 }}
                readOnly
                value={formattedExport}
              />
            </>
          ) : Object.keys(createdTokens).length > 0 ? (
            <div className="yunEmpApprovalBox">
              <strong>导入成功！已为新员工签发 Webhook 明文 Token（仅展示一次）</strong>
              {Object.entries(createdTokens).map(([trgId, tok]) => (
                <div key={trgId} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <code className="yunEmpCode" style={{ flex: 1 }}>
                    {tok}
                  </code>
                  <Button size="sm" onClick={() => handleCopy(tok)}>
                    复制
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="yunEmpField">
                <label>选择本地 .json 分享包文件，或在下方粘贴 JSON 内容</label>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                />
              </div>
              <textarea
                className="yunEmpTextarea"
                style={{ minHeight: 220, fontFamily: 'monospace', fontSize: 12 }}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="粘贴脱敏分享包 JSON..."
              />
            </>
          )}
        </div>

        <div className="yunEmpModalFoot">
          {mode === 'export' ? (
            <>
              <Button size="sm" onClick={() => handleCopy(formattedExport)}>
                {copied ? '已复制' : '复制 JSON'}
              </Button>
              <Button size="sm" onClick={handleDownload}>
                下载 .json 文件
              </Button>
            </>
          ) : Object.keys(createdTokens).length > 0 ? (
            <Button size="sm" onClick={onClose}>
              我已保存，关闭
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={onClose}>
                取消
              </Button>
              <Button size="sm" disabled={importing || !rawText.trim()} onClick={() => void handleImport()}>
                {importing ? '导入中...' : '确认导入'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

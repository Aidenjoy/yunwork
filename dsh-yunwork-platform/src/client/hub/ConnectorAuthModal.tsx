import { useEffect, useRef, useState } from 'react'
import { Button, IconCloseOutlineRegular, Pill } from '@deepseek-ai/dsh-client-ui-primitives'
import { YUNWORK_ROUTES, type YunworkConnectorsStatusResponse, type YunworkConnectorState } from '../../shared.js'
import { getDesktopUpdateBridge } from '../update-notice.tsx'
import { fetchHubJson } from './hub-http.js'
import { QrSvg } from './qr-svg.tsx'

export interface ConnectorAuthModalProps {
  readonly connector: YunworkConnectorState
  readonly onClose: () => void
  readonly onUpdated: (next: YunworkConnectorState) => void
}

export function ConnectorAuthModal ({ connector, onClose, onUpdated }: ConnectorAuthModalProps) {
  const auth = connector.auth
  const [tab, setTab] = useState<'qr' | 'form'>(auth?.mode === 'form' ? 'form' : 'qr')
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(connector.error)

  const onUpdatedRef = useRef(onUpdated)
  const onCloseRef = useRef(onClose)
  onUpdatedRef.current = onUpdated
  onCloseRef.current = onClose

  useEffect(() => {
    setError(connector.error)
    if (connector.auth?.mode === 'form') setTab('form')
  }, [connector])

  useEffect(() => {
    if (connector.status !== 'authorizing') return
    const timer = setInterval(() => {
      void fetchHubJson<YunworkConnectorsStatusResponse>(YUNWORK_ROUTES.connectorsStatus)
        .then((res) => {
          const matched = res.items.find(x => x.id === connector.id)
          if (!matched) return
          if (matched.status === 'connected' || matched.status === 'expired' || matched.status === 'error') {
            onUpdatedRef.current(matched)
            if (matched.status === 'connected') onCloseRef.current()
          }
        })
        .catch(() => {})
    }, 2000)
    return () => clearInterval(timer)
  }, [connector.id, connector.status])

  const handleVerify = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorVerify, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: connector.id }),
      })
      onUpdated(next)
      if (next.status === 'connected') onClose()
      else if (next.error) setError(next.error)
      else setError('尚未检测到授权完成，请确认已在浏览器或手机端完成授权')
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证授权失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRefreshQr = async () => {
    setBusy(true)
    setError(undefined)
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorConnect, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: connector.id }),
      })
      onUpdated(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : '刷新二维码失败')
    } finally {
      setBusy(false)
    }
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const next = await fetchHubJson<YunworkConnectorState>(YUNWORK_ROUTES.connectorConnect, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: connector.id, name: connector.name, description: connector.description, ...formValues }),
      })
      onUpdated(next)
      if (next.status === 'connected') onClose()
      else if (next.error) setError(next.error)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存配置失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRestartApp = async () => {
    const bridge = getDesktopUpdateBridge()
    if (!bridge?.run) {
      setError('当前环境不支持自动重启，请手动退出并重新打开应用')
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      await bridge.run({ type: 'restart-app' })
    } catch (err) {
      setError(err instanceof Error ? err.message : '触发重启失败，请手动重启应用')
      setBusy(false)
    }
  }

  const hasFormFields = Boolean(auth?.formFields && auth.formFields.length > 0)

  return (
    <div
      className="yunConnectorModalMask"
      role="dialog"
      aria-modal="true"
      aria-label={`连接 ${connector.name}`}
      style={{ WebkitAppRegion: 'no-drag' } as Record<string, unknown>}
      onClick={onClose}
    >
      <div
        className="yunConnectorModal"
        style={{ WebkitAppRegion: 'no-drag' } as Record<string, unknown>}
        onClick={e => e.stopPropagation()}
      >
        <header className="yunConnectorModalHead">
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>连接 {connector.name}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.72 }}>{auth?.message || connector.description}</p>
          </div>
          <Button variant="ghost" size="sm" aria-label="关闭" icon={<IconCloseOutlineRegular />} onClick={onClose} />
        </header>

        {auth?.mode === 'qr-scan' && hasFormFields && (
          <div className="yunHubTabs" style={{ padding: '0 20px' }}>
            <Pill active={tab === 'qr'} onClick={() => setTab('qr')}>扫码授权</Pill>
            <Pill active={tab === 'form'} onClick={() => setTab('form')}>Bot ID / Secret 配置</Pill>
          </div>
        )}

        <div className="yunConnectorModalBody">
          {(auth?.mode === 'restart-required' || connector.status === 'needs_restart') && (
            <div className="yunConnectorAuthBlock">
              <p style={{ margin: 0, fontSize: 13 }}>
                {auth?.message || `${connector.name} 插件已安装完成，重启应用后即可挂载并继续授权。`}
              </p>
              <div className="yunConnectorAuthBtns">
                <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
                  稍后重启
                </Button>
                <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleRestartApp()}>
                  {busy ? '正在重启…' : '立即重启应用'}
                </Button>
              </div>
            </div>
          )}

          {auth?.mode === 'oauth-browser' && (
            <div className="yunConnectorAuthBlock">
              <p style={{ margin: 0, fontSize: 13 }}>请在系统浏览器中完成授权，授权完成后系统会自动同步连接状态。</p>
              <div className="yunConnectorAuthBtns">
                {auth.authUrl && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => window.open(auth.authUrl, '_blank', 'noopener,noreferrer')}
                  >
                    重新打开浏览器
                  </Button>
                )}
                <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleVerify()}>
                  {busy ? '正在确认…' : '我已完成授权'}
                </Button>
              </div>
            </div>
          )}

          {auth?.mode === 'qr-scan' && tab === 'qr' && (
            <div className="yunConnectorQrBlock">
              {auth.qrText ? <QrSvg value={auth.qrText} size={180} /> : <div className="yunHubDetailMuted">正在生成二维码…</div>}
              {auth.expiresAt && <div className="yunHubDetailMuted">请使用企业微信手机端扫码（约 3 分钟内有效）</div>}
              <div className="yunConnectorAuthBtns">
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void handleRefreshQr()}>
                  刷新二维码
                </Button>
                <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleVerify()}>
                  {busy ? '检查中…' : '我已扫码授权'}
                </Button>
                {auth.authUrl && (
                  <Button variant="ghost" size="sm" onClick={() => window.open(auth.authUrl, '_blank', 'noopener,noreferrer')}>
                    打开备用链接
                  </Button>
                )}
              </div>
            </div>
          )}

          {(auth?.mode === 'form' || (auth?.mode === 'qr-scan' && tab === 'form')) && hasFormFields && (
            <form className="yunConnectorForm" onSubmit={e => void handleSubmitForm(e)}>
              {auth!.formFields!.map(field => (
                <label key={field.key} className="yunConnectorField">
                  <span>{field.label}{field.required ? ' *' : ''}</span>
                  <input
                    type={field.secret ? 'password' : 'text'}
                    placeholder={field.placeholder ?? ''}
                    required={field.required}
                    value={formValues[field.key] ?? ''}
                    onChange={e => setFormValues(prev => ({ ...prev, [field.key]: e.target.value }))}
                  />
                </label>
              ))}
              <div className="yunConnectorAuthBtns">
                <Button variant="outline" size="sm" type="button" onClick={onClose}>取消</Button>
                <Button variant="primary" size="sm" type="submit" disabled={busy}>
                  {busy ? '正在连接…' : '保存并连接'}
                </Button>
              </div>
            </form>
          )}

          {error && <div className="yw-updateErrorBox" role="alert">{error}</div>}
        </div>
      </div>
    </div>
  )
}

import { useEffect } from 'react'
import { Button, IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'

interface ConfirmModalProps {
  readonly title: string
  readonly message: string
  readonly confirmLabel?: string
  readonly cancelLabel?: string
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

export function ConfirmModal({
  title,
  message,
  confirmLabel = '确认删除',
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div className="yunEmpOverlay" role="dialog" aria-modal="true">
      <div className="yunEmpModal" style={{ width: 'min(440px, 100%)' }}>
        <div className="yunEmpModalHead">
          <h2>{title}</h2>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            <IconCloseOutlineRegular size={16} />
          </Button>
        </div>
        <div className="yunEmpModalBody">
          <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--dsw-alias-label-primary)' }}>
            {message}
          </div>
        </div>
        <div className="yunEmpModalFoot">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

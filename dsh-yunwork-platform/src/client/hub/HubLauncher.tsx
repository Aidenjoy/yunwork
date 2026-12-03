import { Button, IconAppsAddOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { useHubStore, type HubViewStore } from './hub-store.js'

export interface HubLauncherProps {
  readonly store: HubViewStore
  readonly wide?: boolean
}

const LABEL = '专家·技能·连接器'

export function HubLauncher ({ store, wide = true }: HubLauncherProps) {
  const { open } = useHubStore(store)
  return (
    <Tooltip label={LABEL} delayMs={500} disabled={wide}>
      <Button
        variant="ghost"
        className="yunHubLauncher"
        data-wide={wide}
        aria-label={LABEL}
        aria-haspopup="dialog"
        aria-expanded={open}
        icon={<IconAppsAddOutlineRegular size={wide ? 16 : 18} />}
        onClick={() => store.open()}
      >
        {wide ? LABEL : null}
      </Button>
    </Tooltip>
  )
}

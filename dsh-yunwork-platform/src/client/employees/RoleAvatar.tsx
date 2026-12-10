import React from 'react'
import { ROLE_AVATAR_DATA_URI } from './avatars/role-avatars.js'

export type RoleKey =
  | 'frontend'
  | 'backend'
  | 'qa'
  | 'devops'
  | 'product'
  | 'uiUx'
  | 'data'
  | 'operation'
  | 'pmo'
  | 'customerService'
  | 'ai'
  | 'custom'

export type SemanticIconKind =
  | 'shield'
  | 'fileLock'
  | 'wrench'
  | 'lock'
  | 'plugin'
  | 'skill'
  | 'connector'
  | 'expert'
  | 'team'
  | 'bot'

const ROLE_BG: Record<RoleKey, string> = {
  frontend: 'hsl(152 56% 86%)',
  backend: 'hsl(134 48% 85%)',
  qa: 'hsl(264 58% 89%)',
  devops: 'hsl(204 72% 86%)',
  product: 'hsl(32 82% 87%)',
  uiUx: 'hsl(338 74% 89%)',
  data: 'hsl(48 86% 84%)',
  operation: 'hsl(18 82% 86%)',
  pmo: 'hsl(214 34% 86%)',
  customerService: 'hsl(166 56% 85%)',
  ai: 'hsl(235 80% 88%)',
  custom: 'hsl(220 26% 86%)',
}

const ROLE_STROKE = 'hsl(222 28% 18%)'

export function inferRoleKey(input: {
  readonly templateId?: string
  readonly roleTitle?: string
  readonly name?: string
}): RoleKey {
  const raw = `${input.templateId ?? ''} ${input.roleTitle ?? ''} ${input.name ?? ''}`.toLowerCase()
  if (/frontend|前端|web|react|vue|ui 与交互/.test(raw)) return 'frontend'
  if (/backend|后端|服务端|api|数据库/.test(raw)) return 'backend'
  if (/qa|test|测试|质量/.test(raw)) return 'qa'
  if (/devops|运维|发布|ci\/cd|值班/.test(raw)) return 'devops'
  if (/product|产品|prd|需求/.test(raw)) return 'product'
  if (/ui-ux|ui\/ux|设计|视觉|交互体验/.test(raw)) return 'uiUx'
  if (/data|数据|分析|sql|报表/.test(raw)) return 'data'
  if (/operation|运营|内容|文案|增长/.test(raw)) return 'operation'
  if (/pmo|项目经理|进度|周报/.test(raw)) return 'pmo'
  if (/support|customer|客服|答疑|工单/.test(raw)) return 'customerService'
  if (/ai|定制/.test(raw)) return 'ai'
  return 'custom'
}

export function RoleAvatar({
  roleKey,
  name,
  size = 'md',
}: {
  readonly roleKey: RoleKey
  readonly name?: string
  readonly size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  if (roleKey === 'ai') {
    return (
      <span
        className={`emp-role-avatar emp-role-avatar-${size}`}
        style={{ background: ROLE_BG.ai }}
        title={name}
      >
        <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
          <defs>
            <radialGradient id="empAiOrb" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="hsl(196 90% 78%)" />
              <stop offset="52%" stopColor="hsl(248 76% 72%)" />
              <stop offset="100%" stopColor="hsl(316 74% 68%)" />
            </radialGradient>
          </defs>
          <circle cx="20" cy="20" r="15" fill="url(#empAiOrb)" />
          <path
            d="M20 11 L21.8 16.2 L27 18 L21.8 19.8 L20 25 L18.2 19.8 L13 18 L18.2 16.2 Z"
            fill="hsl(0 0% 100%)"
            opacity="0.92"
          />
        </svg>
      </span>
    )
  }

  const src = ROLE_AVATAR_DATA_URI[roleKey] ?? ROLE_AVATAR_DATA_URI.custom
  return (
    <span
      className={`emp-role-avatar emp-role-avatar-${size}`}
      style={{ background: ROLE_BG[roleKey] ?? ROLE_BG.custom }}
      title={name}
    >
      <img
        src={src}
        alt={name ?? roleKey}
        className="emp-role-avatar-img"
      />
    </span>
  )
}

export function RoleWatermark({ roleKey }: { readonly roleKey: RoleKey }) {
  const props = {
    viewBox: '0 0 48 48',
    width: 64,
    height: 64,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'emp-role-watermark',
    'aria-hidden': true,
  }
  switch (roleKey) {
    case 'frontend':
      return (
        <svg {...props}>
          <polyline points="16 16 8 24 16 32" />
          <polyline points="32 16 40 24 32 32" />
          <line x1="27" y1="12" x2="21" y2="36" />
        </svg>
      )
    case 'backend':
      return (
        <svg {...props}>
          <rect x="8" y="10" width="32" height="11" rx="2" />
          <rect x="8" y="27" width="32" height="11" rx="2" />
          <circle cx="15" cy="15.5" r="1.2" fill="currentColor" />
          <circle cx="15" cy="32.5" r="1.2" fill="currentColor" />
        </svg>
      )
    case 'qa':
      return (
        <svg {...props}>
          <path d="M24 6l14 6v11c0 9-6 15.5-14 19-8-3.5-14-10-14-19V12l14-6z" />
          <polyline points="17 24 22 29 31 19" />
        </svg>
      )
    case 'devops':
      return (
        <svg {...props}>
          <circle cx="24" cy="24" r="6" />
          <path d="M24 8v4M24 36v4M8 24h4M36 24h4M12.7 12.7l2.8 2.8M32.5 32.5l2.8 2.8M35.3 12.7l-2.8 2.8M15.5 32.5l-2.8 2.8" />
        </svg>
      )
    case 'product':
      return (
        <svg {...props}>
          <rect x="8" y="10" width="32" height="28" rx="3" />
          <line x1="8" y1="19" x2="40" y2="19" />
          <line x1="20" y1="19" x2="20" y2="38" />
        </svg>
      )
    case 'uiUx':
      return (
        <svg {...props}>
          <path d="M24 8l4 10 10 2-8 7 2 11-8-5-8 5 2-11-8-7 10-2z" />
        </svg>
      )
    case 'data':
      return (
        <svg {...props}>
          <line x1="10" y1="38" x2="38" y2="38" />
          <rect x="13" y="24" width="5" height="14" rx="1" />
          <rect x="22" y="16" width="5" height="22" rx="1" />
          <rect x="31" y="10" width="5" height="28" rx="1" />
        </svg>
      )
    case 'operation':
      return (
        <svg {...props}>
          <path d="M12 36h24M14 28l18-18 6 6-18 18-7 1z" />
        </svg>
      )
    case 'pmo':
      return (
        <svg {...props}>
          <rect x="8" y="10" width="9" height="28" rx="2" />
          <rect x="20" y="10" width="9" height="20" rx="2" />
          <rect x="32" y="10" width="9" height="24" rx="2" />
        </svg>
      )
    default:
      return (
        <svg {...props}>
          <path d="M10 12h28a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H20l-8 6v-6h-2a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3z" />
        </svg>
      )
  }
}

const BADGE_TONES: Record<SemanticIconKind, { bg: string; fg: string }> = {
  shield: { bg: 'hsl(152 60% 45% / 0.14)', fg: 'hsl(152 62% 38%)' },
  fileLock: { bg: 'hsl(36 90% 50% / 0.14)', fg: 'hsl(34 86% 42%)' },
  wrench: { bg: 'hsl(212 88% 55% / 0.14)', fg: 'hsl(212 82% 48%)' },
  lock: { bg: 'hsl(268 72% 58% / 0.14)', fg: 'hsl(268 68% 50%)' },
  plugin: { bg: 'hsl(256 76% 60% / 0.14)', fg: 'hsl(256 70% 52%)' },
  skill: { bg: 'hsl(172 68% 42% / 0.14)', fg: 'hsl(172 72% 35%)' },
  connector: { bg: 'hsl(198 86% 48% / 0.14)', fg: 'hsl(198 82% 40%)' },
  expert: { bg: 'hsl(24 88% 54% / 0.14)', fg: 'hsl(24 82% 45%)' },
  team: { bg: 'hsl(228 78% 58% / 0.14)', fg: 'hsl(228 72% 50%)' },
  bot: { bg: 'hsl(336 78% 56% / 0.14)', fg: 'hsl(336 72% 48%)' },
}

export function SemanticIconBadge({
  kind,
  size = 'md',
}: {
  readonly kind: SemanticIconKind
  readonly size?: 'sm' | 'md'
}) {
  const tone = BADGE_TONES[kind]
  const px = size === 'sm' ? 14 : 18
  const svgProps = {
    width: px,
    height: px,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  return (
    <span
      className={`emp-icon-badge emp-icon-badge-${size}`}
      style={{ background: tone.bg, color: tone.fg }}
    >
      {kind === 'shield' && (
        <svg {...svgProps}>
          <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      )}
      {kind === 'fileLock' && (
        <svg {...svgProps}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <rect x="9" y="13" width="6" height="5" rx="1" />
        </svg>
      )}
      {kind === 'wrench' && (
        <svg {...svgProps}>
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      )}
      {kind === 'lock' && (
        <svg {...svgProps}>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      )}
      {kind === 'plugin' && (
        <svg {...svgProps}>
          <path d="M19 11h-2V7a2 2 0 0 0-2-2h-4V3a2 2 0 0 0-4 0v2H5a2 2 0 0 0-2 2v4h2a2 2 0 0 1 0 4H3v4a2 2 0 0 0 2 2h4v-2a2 2 0 0 1 4 0v2h4a2 2 0 0 0 2-2v-4h2a2 2 0 0 0 0-4z" />
        </svg>
      )}
      {kind === 'skill' && (
        <svg {...svgProps}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      )}
      {kind === 'connector' && (
        <svg {...svgProps}>
          <path d="M12 22v-5" />
          <path d="M9 8V2" />
          <path d="M15 8V2" />
          <path d="M18 8v5a6 6 0 0 1-12 0V8z" />
        </svg>
      )}
      {kind === 'expert' && (
        <svg {...svgProps}>
          <circle cx="12" cy="8" r="5" />
          <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
        </svg>
      )}
      {kind === 'team' && (
        <svg {...svgProps}>
          <circle cx="9" cy="7" r="3" />
          <path d="M3 20a6 6 0 0 1 12 0" />
          <path d="M16 4a3 3 0 0 1 0 6" />
          <path d="M21 20a5 5 0 0 0-4-4.9" />
        </svg>
      )}
      {kind === 'bot' && (
        <svg {...svgProps}>
          <rect x="4" y="8" width="16" height="12" rx="3" />
          <path d="M12 4v4" />
          <circle cx="9" cy="14" r="1" fill="currentColor" />
          <circle cx="15" cy="14" r="1" fill="currentColor" />
        </svg>
      )}
    </span>
  )
}

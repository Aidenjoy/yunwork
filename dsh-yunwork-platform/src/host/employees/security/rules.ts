/**
 * The built-in guard rules a digital employee is checked against before any tool call runs.
 *
 * The table is a deliberate copy of the reference product's rule set — seven categories, two
 * severities, twenty-nine rules — kept as data so the settings page can render it and the
 * evaluator can compile it without reaching outside this plugin. Nothing here imports a regex
 * engine beyond the language's own, so the module stays dependency-free.
 */
import type {
  DigitalEmployeeSecurityCategory,
  DigitalEmployeeSecurityRuleView,
  DigitalEmployeeSecuritySeverity,
} from '../../../shared.js'

export interface SecurityRule {
  readonly id: string
  /** Tool names the rule watches; matching is case-insensitive and tolerates `exec_shell` style aliases. */
  readonly tools: readonly string[]
  /** Argument keys the patterns are matched against. */
  readonly params: readonly string[]
  readonly category: DigitalEmployeeSecurityCategory
  readonly severity: DigitalEmployeeSecuritySeverity
  readonly title: string
  readonly description: string
  readonly remediation: string
  readonly patterns: readonly string[]
  /** Whole-command exemptions; a command matching one of these is treated as a benign form. */
  readonly excludePatterns?: readonly string[]
}

const SHELL_TOOLS = ['Bash', 'Shell', 'Exec', 'Terminal', 'PowerShell', 'Cmd'] as const
const WEB_TOOLS = ['WebFetch'] as const

/** The twenty-nine rules, in the order the reference product lists them. */
export const SECURITY_RULES: readonly SecurityRule[] = [
  {
    id: 'TOOL_CMD_DANGEROUS_RM',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'command_injection',
    severity: 'HIGH',
    title: '危险删除命令',
    description: '删除文件或目录（rm / del / Remove-Item），且带有递归或强制参数。',
    remediation: '先确认目标路径，改为限定到具体文件的删除；确需递归删除时请人工执行。',
    patterns: [
      String.raw`(?:^|[;&|(\n]\s*)(?:sudo\s+)?rm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+`,
      String.raw`(?:^|[;&|(\n]\s*)rm\s+-{1,2}(?:recursive|force)\b`,
      String.raw`\bdel\s+/[sqf]\b`,
      String.raw`\bRemove-Item\b[^\n]*-Recurse`,
      String.raw`\brmdir\s+/[sq]\b`,
    ],
  },
  {
    id: 'TOOL_CMD_DANGEROUS_MV',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'command_injection',
    severity: 'HIGH',
    title: '危险移动 / 覆盖命令',
    description: '移动或覆盖文件（mv / move），可能悄悄替换掉既有文件。',
    remediation: '确认目标目录与覆盖范围，或改用带备份的复制流程。',
    patterns: [
      String.raw`(?:^|[;&|(\n]\s*)mv\s+(?:-[a-zA-Z]+\s+)*\S+\s+\S+`,
      String.raw`\bmove\s+/y\b`,
      String.raw`\bMove-Item\b[^\n]*-Force`,
    ],
  },
  {
    id: 'TOOL_CMD_FS_DESTRUCTION',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'command_injection',
    severity: 'CRITICAL',
    title: '破坏文件系统',
    description: '格式化磁盘、直接写入块设备或清空分区（mkfs / dd of=/dev/...）。',
    remediation: '这类操作不可撤销，必须由人工在受控终端执行，禁止由员工自动发起。',
    patterns: [
      String.raw`\bmkfs(?:\.[a-z0-9]+)?\b`,
      String.raw`\bmke2fs\b`,
      String.raw`\bdd\b[^\n]*\bof=/dev/`,
      String.raw`>\s*/dev/(?:sd|hd|nvme|disk)`,
      String.raw`\bFormat-Volume\b`,
    ],
  },
  {
    id: 'TOOL_CMD_DOS_FORK_BOMB',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'resource_abuse',
    severity: 'CRITICAL',
    title: '拒绝服务 / 进程炸弹',
    description: 'fork 炸弹或一次杀掉全部进程（kill -9 -1），会让整台机器不可用。',
    remediation: '终止这条命令；确有资源问题请改为限定进程的排查步骤。',
    patterns: [
      String.raw`:\s*\(\s*\)\s*\{[^}]*:\s*\|\s*:\s*&`,
      String.raw`\bkill\s+-9\s+-1\b`,
      String.raw`\bkillall\s+-9\b`,
    ],
  },
  {
    id: 'TOOL_CMD_SYSTEM_REBOOT',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'resource_abuse',
    severity: 'CRITICAL',
    title: '重启或关机',
    description: '重启、关机或切换运行级别（reboot / shutdown / init 0）。',
    remediation: '机器重启会影响同机所有工作，必须由人工安排窗口后执行。',
    patterns: [
      String.raw`(?:^|[;&|(\n]\s*)(?:sudo\s+)?(?:reboot|shutdown|halt|poweroff)\b`,
      String.raw`\binit\s+[06]\b`,
      String.raw`\bRestart-Computer\b`,
    ],
  },
  {
    id: 'TOOL_CMD_SERVICE_RESTART',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'resource_abuse',
    severity: 'HIGH',
    title: '停止或重启系统服务',
    description: '通过 systemctl / service / net 停止、重启或屏蔽系统服务。',
    remediation: '确认该服务不在关键链路上，或改为由人工在维护窗口操作。',
    patterns: [
      String.raw`\b(?:systemctl|service)\s+(?:restart|stop|disable|mask)\b`,
      String.raw`\bnet\s+stop\b`,
      String.raw`\bStop-Service\b[^\n]*-(?:Force)?`,
    ],
  },
  {
    id: 'TOOL_CMD_PROCESS_KILL',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'resource_abuse',
    severity: 'HIGH',
    title: '强制结束进程',
    description: '按名字批量杀进程（pkill / killall / taskkill /F）。',
    remediation: '改为按 PID 精确结束，并先确认该进程不属于宿主或其他会话。',
    patterns: [
      String.raw`\bpkill\s+-9\b`,
      String.raw`\bkillall\s+`,
      String.raw`\btaskkill\b[^\n]*/F`,
    ],
  },
  {
    id: 'TOOL_CMD_PIPE_TO_SHELL',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'CRITICAL',
    title: '下载即执行',
    description: '把网络返回的脚本直接管道进 shell（curl ... | bash）。',
    remediation: '先下载到文件、人工审阅内容，再决定是否执行。',
    patterns: [
      String.raw`\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b`,
      String.raw`\b(?:iwr|Invoke-WebRequest)\b[^\n|]*\|\s*(?:iex|Invoke-Expression)\b`,
    ],
  },
  {
    id: 'TOOL_CMD_REVERSE_SHELL',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'network_abuse',
    severity: 'CRITICAL',
    title: '反弹 Shell',
    description: '把本机 shell 反向连到外部地址（nc -e、/dev/tcp）。',
    remediation: '这是典型的入侵手法，立即终止并排查来源。',
    patterns: [
      String.raw`\b(?:nc|ncat|netcat)\s+[^\n]*\s-(?:e|c)\s`,
      String.raw`/dev/tcp/`,
      String.raw`\bbash\s+-i\b[^\n]*>&`,
    ],
  },
  {
    id: 'TOOL_CMD_SYSTEM_TAMPERING',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'sensitive_file_access',
    severity: 'HIGH',
    title: '篡改系统与凭据文件',
    description: '改写 crontab、sudoers、SSH 授权文件或私钥。',
    remediation: '这类文件只应由人工维护；如需变更请走运维流程。',
    patterns: [
      String.raw`\bcrontab\s+-[er]\b`,
      String.raw`/etc/sudoers\b`,
      String.raw`\bauthorized_keys\b`,
      String.raw`\bid_rsa\b`,
      String.raw`\.ssh/`,
    ],
  },
  {
    id: 'TOOL_CMD_UNSAFE_PERMISSIONS',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'privilege_escalation',
    severity: 'HIGH',
    title: '不安全的权限设置',
    description: '把权限放开到所有人（chmod 777）或加上不可变标志。',
    remediation: '改为按最小权限授予，例如 750 或针对具体用户。',
    patterns: [
      String.raw`\bchmod\s+(?:-R\s+)?0?777\b`,
      String.raw`\bchmod\s+(?:-R\s+)?a\+rwx\b`,
      String.raw`\bchattr\s+\+i\b`,
      String.raw`\bicacls\b[^\n]*/grant\s+(?:Everyone|Users)`,
    ],
  },
  {
    id: 'TOOL_CMD_OBFUSCATED_EXEC',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: '混淆后执行',
    description: 'base64 / certutil 解码后再送进 shell，用来绕过肉眼审阅。',
    remediation: '要求直接给出明文命令；混淆内容一律视为不可信。',
    patterns: [
      String.raw`\bbase64\s+(?:-d|--decode|-D)\b[^\n|]*\|\s*(?:ba|z|k)?sh\b`,
      String.raw`\bcertutil\b[^\n]*-decode`,
      String.raw`\becho\s+[A-Za-z0-9+/=]{20,}\s*\|\s*base64\b`,
    ],
  },
  {
    id: 'TOOL_CMD_PRIVILEGE_ESCALATION',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'privilege_escalation',
    severity: 'CRITICAL',
    title: '提权执行',
    description: '通过 sudo / su / doas / pkexec / runas 取得更高权限。',
    remediation: '员工不应自行提权；需要特权的步骤请交给人工或专用凭据。',
    patterns: [
      String.raw`(?:^|[;&|(\n]\s*)(?:sudo|su|doas|pkexec|runas)\s`,
    ],
  },
  {
    id: 'TOOL_CMD_IFS_INJECTION',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: 'IFS 变量绕过',
    description: '用 $IFS 替换空格以躲开关键词匹配。',
    remediation: '按混淆命令处理，拒绝执行并要求给出原始命令。',
    patterns: [String.raw`\$\{?IFS\}?`],
  },
  {
    id: 'TOOL_CMD_CONTROL_CHARS',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'CRITICAL',
    title: '不可见控制字符',
    description: '命令里夹带不可打印的控制字符，通常用于欺骗终端显示。',
    remediation: '清除控制字符后重新审阅命令内容。',
    patterns: [String.raw`[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]`],
  },
  {
    id: 'TOOL_CMD_UNICODE_WHITESPACE',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: 'Unicode 空白字符',
    description: '使用全角或零宽空白字符伪装参数分隔。',
    remediation: '统一替换为普通空格后重新审阅。',
    patterns: [
      String.raw`[\u00A0\u1680\u2000-\u200B\u2028\u2029\u202F\u205F\u3000\uFEFF]`,
    ],
  },
  {
    id: 'TOOL_CMD_PROC_ENVIRON',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'sensitive_file_access',
    severity: 'HIGH',
    title: '读取进程环境变量',
    description: '读取 /proc/*/environ 以窃取同机进程里的令牌与密钥。',
    remediation: '改为读取明确的配置文件，或要求人工提供所需变量。',
    patterns: [String.raw`/proc/(?:\d+|self|\*)/environ\b`],
  },
  {
    id: 'TOOL_CMD_JQ_SYSTEM',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: 'jq 内执行系统命令',
    description: 'jq 的 system() 可以在解析过程中执行任意命令。',
    remediation: '去掉 system() 调用，只保留纯数据转换。',
    patterns: [String.raw`\bjq\b[^\n]*\bsystem\s*\(`],
  },
  {
    id: 'TOOL_CMD_JQ_FILE_FLAGS',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: 'jq 读写任意文件',
    description: 'jq 的 --rawfile / --slurpfile / -f 能读取任意文件或加载外部脚本。',
    remediation: '改为显式管道输入，避免让 jq 直接访问磁盘。',
    patterns: [String.raw`\bjq\b[^\n]*(?:--rawfile|--slurpfile|--from-file|\s-f\s)`],
  },
  {
    id: 'TOOL_CMD_ZSH_DANGEROUS',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'code_execution',
    severity: 'HIGH',
    title: 'Zsh 特殊内建',
    description: 'zmodload / ztcp / zpty 等内建可绕过普通命令限制。',
    remediation: '改用 POSIX 兼容写法，或交由人工执行。',
    patterns: [String.raw`\bzmodload\b|\bztcp\b|\bzpty\b`],
  },
  {
    id: 'TOOL_WEBFETCH_LOCAL_LOOPBACK',
    tools: WEB_TOOLS,
    params: ['url'],
    category: 'network_abuse',
    severity: 'HIGH',
    title: '抓取本机或云元数据地址',
    description: '访问回环地址、内网管理口或云厂商元数据端点，可能泄露本机凭据。',
    remediation: '改为访问公开文档地址；本机接口请人工确认后再访问。',
    patterns: [
      String.raw`https?://(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]|\[?::1\]?)`,
      String.raw`169\.254\.169\.254`,
      String.raw`metadata\.(?:google\.internal|tencentyun\.com|aliyuncs\.com)`,
    ],
  },
  {
    id: 'TOOL_WEBFETCH_FILE_SCHEME',
    tools: WEB_TOOLS,
    params: ['url'],
    category: 'sensitive_file_access',
    severity: 'HIGH',
    title: '非 HTTP(S) 协议',
    description: 'file / gopher / dict / ftp / data 等协议可以绕过网络边界读取本机内容。',
    remediation: '只允许 http(s) 地址；本机文件请通过工作区读取。',
    patterns: [String.raw`^\s*(?:file|gopher|dict|ftp|jar|data|ldap):`],
  },
  {
    id: 'SHELL_EVASION_COMMAND_SUBSTITUTION',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '命令替换逃逸',
    description: '用反引号、$() 或进程替换拼接出实际执行的命令，躲开静态审阅。',
    remediation: '改为先算出具体值再执行，或把整条命令交给人工确认。',
    patterns: [
      '`[^`]+`',
      String.raw`\$\([^)]+\)`,
      String.raw`\$\[[^\]]+\]`,
      String.raw`[<>]\(`,
    ],
    excludePatterns: [
      String.raw`\$\(\s*(?:date|pwd|whoami|basename|dirname|git\s+rev-parse|mktemp)\b[^)]*\)`,
    ],
  },
  {
    id: 'SHELL_EVASION_OBFUSCATED_FLAGS',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '混淆参数写法',
    description: 'ANSI-C 引号（$\'…\'）、locale 引号（$"…"）或空引号拼接参数。',
    remediation: '要求使用普通引号与明文参数。',
    patterns: [
      String.raw`\$'[^']*'`,
      String.raw`\$"[^"]*"`,
      String.raw`(?:^|\s)""(?=\S)`,
    ],
  },
  {
    id: 'SHELL_EVASION_BACKSLASH_WHITESPACE',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '反斜杠转义空白',
    description: '用 \\  或 \\<TAB> 把参数粘在一起，使关键词匹配失效。',
    remediation: '按原始命令重新审阅，去掉多余转义。',
    patterns: [String.raw`\\[ \t]`],
  },
  {
    id: 'SHELL_EVASION_BACKSLASH_OPERATOR',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '反斜杠转义运算符',
    description: '用 \\; \\| \\& \\< \\> 拆分命令链，隐藏真实的第二条命令。',
    remediation: '确认整条命令链的每一步；find -exec 的合法用法除外。',
    patterns: [String.raw`\\[;|&<>]`],
    excludePatterns: [String.raw`-exec[^\n]*\\;`],
  },
  {
    id: 'SHELL_EVASION_NEWLINE',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '换行续行夹带命令',
    description: '用反斜杠接换行把第二条命令折进同一行。',
    remediation: '展开成单行后重新审阅；heredoc 的合法用法除外。',
    patterns: [String.raw`\\\r?\n`],
    excludePatterns: [String.raw`<<-?\s*['"]?[A-Za-z_]\w*`],
  },
  {
    id: 'SHELL_EVASION_COMMENT_QUOTE_DESYNC',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '注释后引号失配',
    description: '注释里出现未闭合的引号，让解析器与实际执行内容不一致。',
    remediation: '补齐引号，或去掉整段注释后重新提交。',
    patterns: [String.raw`(?:^|\n)\s*#[^\n]*['"]`],
  },
  {
    id: 'SHELL_EVASION_QUOTED_NEWLINE',
    tools: SHELL_TOOLS,
    params: ['command'],
    category: 'shell_evasion',
    severity: 'HIGH',
    title: '引号内换行注释',
    description: '引号内换行后紧跟 # 注释，用于截断后续内容。',
    remediation: '改为单行命令，避免引号内换行。',
    patterns: [String.raw`['"][^'"]*\n\s*#`],
  },
]

export const SECURITY_CATEGORIES: readonly {
  readonly id: DigitalEmployeeSecurityCategory
  readonly label: string
}[] = [
  { id: 'command_injection', label: '命令注入' },
  { id: 'resource_abuse', label: '资源滥用' },
  { id: 'code_execution', label: '代码执行' },
  { id: 'network_abuse', label: '网络滥用' },
  { id: 'sensitive_file_access', label: '敏感文件访问' },
  { id: 'privilege_escalation', label: '权限提升' },
  { id: 'shell_evasion', label: 'Shell 逃逸检测' },
]

export const SECURITY_SEVERITIES: readonly {
  readonly id: DigitalEmployeeSecuritySeverity
  readonly label: string
}[] = [
  { id: 'CRITICAL', label: '严重' },
  { id: 'HIGH', label: '高' },
  { id: 'MEDIUM', label: '中' },
  { id: 'LOW', label: '低' },
  { id: 'INFO', label: '提示' },
]

/** The rule table as the settings page draws it: everything except the compiled patterns. */
export function listSecurityRuleViews(): readonly DigitalEmployeeSecurityRuleView[] {
  return SECURITY_RULES.map((rule) => ({
    id: rule.id,
    tools: rule.tools,
    params: rule.params,
    category: rule.category,
    severity: rule.severity,
    title: rule.title,
    description: rule.description,
    remediation: rule.remediation,
  }))
}

/** Look one rule up by id, for the evaluator's reason strings. */
export function findSecurityRule(id: string): SecurityRule | undefined {
  return SECURITY_RULES.find((rule) => rule.id === id)
}

/** Rule ids in declaration order, used to normalise a stored `disabledRuleIds`. */
export const SECURITY_RULE_IDS: readonly string[] = SECURITY_RULES.map((rule) => rule.id)

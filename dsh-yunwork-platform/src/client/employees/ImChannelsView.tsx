import { useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type {
  DigitalEmployeeImChannel,
  DigitalEmployeeProfile,
  DigitalEmployeeTeam,
  ImChannelPlatform,
  ImInboundEventRecord,
  ImKeywordRoute,
} from '../../shared.js'
import {
  deleteImChannel,
  saveImChannel,
  simulateImMessage,
} from './api.js'
import { ConfirmModal } from './ConfirmModal.tsx'
import { IM_PLATFORM_LABELS, buildImInboundUrl } from './helpers.js'

interface ImChannelsViewProps {
  readonly employees: readonly DigitalEmployeeProfile[]
  readonly teams: readonly DigitalEmployeeTeam[]
  readonly channels: readonly DigitalEmployeeImChannel[]
  readonly events: readonly ImInboundEventRecord[]
  readonly onRefresh: () => Promise<void>
  readonly onNotice: (msg: string) => void
}

export function ImChannelsView({
  employees,
  teams,
  channels,
  events,
  onRefresh,
  onNotice,
}: ImChannelsViewProps) {
  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [name, setName] = useState('')
  const [platform, setPlatform] = useState<ImChannelPlatform>('wecom')
  const [enabled, setEnabled] = useState(true)
  const [defaultEmployeeId, setDefaultEmployeeId] = useState('')
  const [defaultTeamId, setDefaultTeamId] = useState('')
  const [outboundWebhookUrl, setOutboundWebhookUrl] = useState('')
  const [keywordRoutes, setKeywordRoutes] = useState<ImKeywordRoute[]>([])
  const [saving, setSaving] = useState(false)
  const [createdToken, setCreatedToken] = useState<{ readonly channelId: string; readonly token: string } | null>(null)

  const [simChannelId, setSimChannelId] = useState(channels[0]?.id ?? '')
  const [simThreadId, setSimThreadId] = useState('group-1001')
  const [simSender, setSimSender] = useState('产品经理')
  const [simText, setSimText] = useState('')
  const [simulating, setSimulating] = useState(false)
  const [lastSimEvent, setLastSimEvent] = useState<ImInboundEventRecord | null>(null)
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState<DigitalEmployeeImChannel | null>(null)

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000'

  const resetForm = () => {
    setEditingId(undefined)
    setName('')
    setPlatform('wecom')
    setEnabled(true)
    setDefaultEmployeeId('')
    setDefaultTeamId('')
    setOutboundWebhookUrl('')
    setKeywordRoutes([])
  }

  const startEdit = (ch: DigitalEmployeeImChannel) => {
    setEditingId(ch.id)
    setName(ch.name)
    setPlatform(ch.platform)
    setEnabled(ch.enabled)
    setDefaultEmployeeId(ch.defaultEmployeeId ?? '')
    setDefaultTeamId(ch.defaultTeamId ?? '')
    setOutboundWebhookUrl(ch.outboundWebhookUrl ?? '')
    setKeywordRoutes([...ch.keywordRoutes])
  }

  const handleSaveChannel = async (rotateToken = false) => {
    if (!name.trim()) {
      onNotice('请填写 IM 频道名称')
      return
    }
    setSaving(true)
    try {
      const res = await saveImChannel({
        ...(editingId ? { id: editingId } : {}),
        name: name.trim(),
        platform,
        enabled,
        defaultEmployeeId: defaultEmployeeId || undefined,
        defaultTeamId: defaultTeamId || undefined,
        outboundWebhookUrl: outboundWebhookUrl.trim() || undefined,
        keywordRoutes: keywordRoutes.filter((r) => r.keyword.trim()),
        rotateToken,
      })
      if (res.createdToken) {
        setCreatedToken({ channelId: res.channel.id, token: res.createdToken })
      }
      if (!simChannelId) setSimChannelId(res.channel.id)
      resetForm()
      await onRefresh()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteChannel = async (ch: DigitalEmployeeImChannel) => {
    setConfirmDeleteChannel(null)
    try {
      await deleteImChannel(ch.id)
      if (editingId === ch.id) resetForm()
      await onRefresh()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    }
  }

  const handleSimulate = async () => {
    const targetChannelId = simChannelId || channels[0]?.id || ''
    if (!targetChannelId || !simText.trim()) {
      onNotice('请选择频道并输入模拟消息内容')
      return
    }
    setSimulating(true)
    try {
      const res = await simulateImMessage({
        channelId: targetChannelId,
        threadId: simThreadId.trim() || 'group-1001',
        senderName: simSender.trim() || undefined,
        text: simText.trim(),
      })
      setLastSimEvent(res.event)
      setSimText('')
      await onRefresh()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setSimulating(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="yunEmpNotice">
        桌面端默认关闭「浏览器访问」，外部 IM 机器人/桥接服务 POST 调用匿名入站 URL 前需在设置中开启该选项；未开启时可直接使用右侧「本地模拟群消息」完整调试多轮会话续接。
      </div>

      {createdToken ? (
        <div className="yunEmpApprovalBox">
          <strong>新生成的 IM 入站明文 Token（仅展示一次，关闭后不可再查看）</strong>
          <code className="yunEmpCode">{createdToken.token}</code>
          <code className="yunEmpCode">
            {`curl -X POST "${buildImInboundUrl(origin, createdToken.channelId)}" -H "Authorization: Bearer ${createdToken.token}" -H "Content-Type: application/json" -d '{"threadId":"group-1","senderName":"张三","text":"@研发工程师 帮忙看下构建"}'`}
          </code>
          <div>
            <Button size="sm" onClick={() => setCreatedToken(null)}>
              我已保存
            </Button>
          </div>
        </div>
      ) : null}

      <div className="yunEmpSplit">
        <div className="yunEmpCard">
          <h3 className="yunEmpCardTitle">{editingId ? '编辑 IM 频道' : '新建 IM 频道'}</h3>
          <div className="yunEmpTwoCol">
            <div className="yunEmpField">
              <label>频道名称 *</label>
              <input
                className="yunEmpInput"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：企微研发值班群"
              />
            </div>
            <div className="yunEmpField">
              <label>平台类型</label>
              <select
                className="yunEmpSelect"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as ImChannelPlatform)}
              >
                {Object.entries(IM_PLATFORM_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="yunEmpField">
              <label>默认兜底员工</label>
              <select
                className="yunEmpSelect"
                value={defaultEmployeeId}
                onChange={(e) => setDefaultEmployeeId(e.target.value)}
              >
                <option value="">无（仅 @点名或关键词触发）</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="yunEmpField">
              <label>默认兜底团队</label>
              <select
                className="yunEmpSelect"
                value={defaultTeamId}
                onChange={(e) => setDefaultTeamId(e.target.value)}
              >
                <option value="">无</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="yunEmpField">
            <label>出站回发 Webhook URL（可选，任务完成后 POST 结果）</label>
            <input
              className="yunEmpInput"
              value={outboundWebhookUrl}
              onChange={(e) => setOutboundWebhookUrl(e.target.value)}
              placeholder="https://example.com/im-callback"
            />
          </div>

          <div className="yunEmpField">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>关键词路由（{keywordRoutes.length}）</label>
              <Button
                size="sm"
                onClick={() =>
                  setKeywordRoutes((prev) => [
                    ...prev,
                    { keyword: '', employeeId: employees[0]?.id },
                  ])
                }
              >
                + 关键词
              </Button>
            </div>
            {keywordRoutes.map((kr, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="yunEmpInput"
                  style={{ minWidth: 120, flex: 1 }}
                  value={kr.keyword}
                  onChange={(e) =>
                    setKeywordRoutes((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, keyword: e.target.value } : item)),
                    )
                  }
                  placeholder="关键词"
                />
                <select
                  className="yunEmpSelect"
                  value={kr.employeeId ?? ''}
                  onChange={(e) =>
                    setKeywordRoutes((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, employeeId: e.target.value || undefined } : item,
                      ),
                    )
                  }
                >
                  <option value="">选择员工</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setKeywordRoutes((prev) => prev.filter((_, i) => i !== idx))}
                >
                  删
                </Button>
              </div>
            ))}
          </div>

          <label className="yunEmpCheckItem" style={{ alignSelf: 'flex-start' }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>启用频道</span>
          </label>

          <div className="yunEmpCardActions">
            {editingId ? (
              <Button size="sm" variant="ghost" onClick={resetForm}>
                取消编辑
              </Button>
            ) : null}
            {editingId ? (
              <Button size="sm" disabled={saving} onClick={() => void handleSaveChannel(true)}>
                保存并重置 Token
              </Button>
            ) : null}
            <Button size="sm" disabled={saving} onClick={() => void handleSaveChannel(false)}>
              {saving ? '保存中...' : editingId ? '保存频道' : '创建频道'}
            </Button>
          </div>
        </div>

        <div className="yunEmpCard">
          <h3 className="yunEmpCardTitle">本地模拟群消息调试</h3>
          <div className="yunEmpField">
            <label>选择频道</label>
            <select
              className="yunEmpSelect"
              value={simChannelId || channels[0]?.id || ''}
              onChange={(e) => setSimChannelId(e.target.value)}
            >
              {channels.length === 0 ? (
                <option value="">请先创建频道</option>
              ) : (
                channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({IM_PLATFORM_LABELS[ch.platform]})
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="yunEmpTwoCol">
            <div className="yunEmpField">
              <label>线程 / 群聊 ID（同 ID 自动多轮续接）</label>
              <input
                className="yunEmpInput"
                value={simThreadId}
                onChange={(e) => setSimThreadId(e.target.value)}
              />
            </div>
            <div className="yunEmpField">
              <label>发送人</label>
              <input
                className="yunEmpInput"
                value={simSender}
                onChange={(e) => setSimSender(e.target.value)}
              />
            </div>
          </div>
          <div className="yunEmpField">
            <label>消息内容（支持 @员工名 或 @团队名）</label>
            <textarea
              className="yunEmpTextarea"
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              placeholder="例如：@研发工程师 请帮我检查一下最近一次构建"
            />
          </div>
          <div className="yunEmpCardActions">
            <Button
              size="sm"
              disabled={simulating || channels.length === 0}
              onClick={() => void handleSimulate()}
            >
              {simulating ? '发送中...' : '发送模拟消息'}
            </Button>
          </div>
          {lastSimEvent ? (
            <div className="yunEmpNotice">
              路由结果：{lastSimEvent.routedToType}
              {lastSimEvent.routedToName ? ` (${lastSimEvent.routedToName})` : ''}
              {lastSimEvent.reusedSession ? ' · 已复用历史会话' : ''}
            </div>
          ) : null}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>
          已配置频道 ({channels.length})
        </div>
        <div className="yunEmpGrid">
          {channels.map((ch) => (
            <div key={ch.id} className="yunEmpCard">
              <div className="yunEmpCardHead">
                <div>
                  <h3 className="yunEmpCardTitle">{ch.name}</h3>
                  <p className="yunEmpCardSub">
                    {IM_PLATFORM_LABELS[ch.platform]} · Token: {ch.inboundTokenPreview}
                  </p>
                </div>
                <Tag>{ch.enabled ? '已启用' : '已停用'}</Tag>
              </div>
              <code className="yunEmpCode">{buildImInboundUrl(origin, ch.id)}</code>
              <div className="yunEmpCardActions">
                <Button size="sm" onClick={() => startEdit(ch)}>
                  编辑
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteChannel(ch)}>
                  删除
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>
          最近入站事件流 ({events.length})
        </div>
        {events.length === 0 ? (
          <div className="yunEmpEmpty">暂无 IM 入站事件</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {events.slice(0, 20).map((ev) => (
              <div key={ev.id} className="yunEmpNotice">
                <strong>[{ev.channelName}]</strong> thread={ev.threadId}
                {ev.senderName ? ` · ${ev.senderName}` : ''} → {ev.routedToType}
                {ev.routedToName ? ` (${ev.routedToName})` : ''}
                {ev.reusedSession ? ' [多轮续接]' : ''}
                {ev.outboundStatus ? ` · 出站:${ev.outboundStatus}` : ''}
                <div style={{ marginTop: 4 }}>{ev.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      {confirmDeleteChannel ? (
        <ConfirmModal
          title="删除 IM 频道"
          message={`确认删除 IM 频道「${confirmDeleteChannel.name}」？`}
          onConfirm={() => void handleDeleteChannel(confirmDeleteChannel)}
          onCancel={() => setConfirmDeleteChannel(null)}
        />
      ) : null}
    </div>
  )
}

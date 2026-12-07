import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { YUNWORK_ROUTES, type YunworkResourcesResponse } from '../../shared.js'

export interface SkillTriggerCandidate {
  readonly name: string
  readonly label?: string
  readonly description?: string
  readonly value?: string
}

export interface SkillTriggerSource {
  readonly trigger: '/'
  readonly name: string
  candidates(_session: unknown, req: { readonly query: string; readonly signal: AbortSignal }): Promise<readonly SkillTriggerCandidate[]>
  onPick(pick: { readonly candidate: SkillTriggerCandidate }): { readonly text: string }
}

export function createSkillInputTriggerSource (): SkillTriggerSource {
  return {
    trigger: '/',
    name: 'yunwork-hub-skills',
    async candidates (_session, req) {
      const res = await fetch(`${YUNWORK_ROUTES.resources}?installed=true&kind=skill`, {
        signal: req.signal,
      })
      const body = await res.json() as { result?: YunworkResourcesResponse }
      const q = req.query.trim().toLowerCase()
      return (body.result?.items ?? [])
        .filter(item => item.installed === true)
        .filter(item => !q || item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || (item.summary ?? item.description ?? '').toLowerCase().includes(q))
        .slice(0, 20)
        .map(item => ({
          name: item.name,
          label: item.name,
          description: item.summary ?? item.description,
          value: item.id,
        }))
    },
    onPick (pick) {
      const cmd = pick.candidate.value ?? pick.candidate.name
      return { text: `/${cmd} ` }
    },
  }
}

export function registerSkillInputTrigger (ctx: ClientContext): void {
  const inject = ctx.inject as unknown as (
    deps: readonly string[],
    fn: (scope: ClientContext & { inputTriggers: { registerSource(src: SkillTriggerSource): () => void } }) => void,
  ) => void
  inject(['inputTriggers'], (scope) => {
    scope.effect(
      () => scope.inputTriggers.registerSource(createSkillInputTriggerSource()),
      'yunwork: skill input trigger',
    )
  })
}

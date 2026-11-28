/** DSH resource grants for shared ThingsBoard browser users. */
import { createHash } from 'node:crypto'
import { mkdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import type { RemoteAccessBinding, RemoteAccessRole } from '@deepseek-ai/dsh-api-remote-access/types'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'

const CHAT_PRESET = 'thingsboard-chat'
const GLOBAL: RemoteAccessRole<'global'> = {
  name: 'thingsboard:chat-discovery', resource: 'global',
  actions: ['session/list', 'session/control', 'session/modelCatalog', 'workspace/follow', 'session/create'],
}
const WORKSPACE: RemoteAccessRole<'workspace'> = {
  name: 'thingsboard:personal-workspace', resource: 'workspace',
  actions: ['workspace/follow', 'session/create'],
}
const SESSION: RemoteAccessRole<'session'> = {
  name: 'thingsboard:personal-session', resource: 'session',
  actions: [
    'session/create', 'session/list', 'session/control', 'workspace/follow', 'session/follow',
    'session/page', 'session/events', 'session/state', 'session/observeState', 'session/observeEvent',
    'session/projections', 'session/observeProjections', 'session/prompt', 'session/rename',
    'session/selectModel', 'session/cancel', 'session/updateQueue',
  ],
}

/** Own personal workspace provisioning and the corresponding Remote access grants. */
export class PersonalWorkspaces {
  private readonly ids = new Map<string, WorkspaceId>()

  /**
   * @param ctx - Host services providing workspace records and Remote access.
   * @param directory - Trusted root containing the users' execution directories.
   */
  constructor(private readonly ctx: Context, private readonly directory: string) {
    if (!isAbsolute(directory)) throw new Error('ThingsBoard personal workspace root must be absolute')
    ctx.remoteAccess.registerPolicy('thingsboard', { bindings: principal => this.bindings(principal.userId) })
  }

  /**
   * Provision the durable workspace before exposing the browser credential.
   * @param userId - Verified ThingsBoard identity from the configured instance.
   */
  async prepare(userId: string): Promise<void> {
    if (this.ctx.agentPresets.defaultId !== CHAT_PRESET) throw new Error('ThingsBoard shared chat requires the thingsboard-chat default preset')
    await mkdir(this.directory, { recursive: true })
    const base = await realpath(this.directory)
    const key = createHash('sha256').update(userId).digest('hex')
    const path = join(base, key)
    await mkdir(path, { recursive: true })
    if (resolve(await realpath(path)) !== resolve(path)) throw new Error('ThingsBoard personal workspace directory must resolve to itself')
    const workspace = await this.ctx.workspaceRegistry.create(path, 'default-workspace')
    this.ids.set(userId, workspace.id)
  }

  private bindings(userId: string): readonly RemoteAccessBinding[] {
    const id = this.ids.get(userId)
    if (id === undefined) return []
    const workspace = this.ctx.workspaceRegistry.get(id)
    if (workspace === undefined) return []
    const createAllowed = (args?: Readonly<Record<string, unknown>>): boolean => {
      if (args === undefined) return true
      const request = args.request
      if (typeof request !== 'object' || request === null) return false
      return 'workspaceId' in request && request.workspaceId === id && !('cwd' in request)
        && (!('agentPreset' in request) ? this.ctx.agentPresets.defaultId === CHAT_PRESET : request.agentPreset === CHAT_PRESET)
        && (!('sessionId' in request) || workspace.sessionIds.some(sessionId => sessionId === request.sessionId))
    }
    const condition = ({ action, args }: { action: string; args?: Readonly<Record<string, unknown>> }) =>
      action === 'session/create' && !createAllowed(args)
        ? { kind: 'deny' as const, reason: 'personal-workspace-required' }
        : action === 'session/prompt' && args !== undefined && !textContent(args.request)
          ? { kind: 'deny' as const, reason: 'text-only-chat' }
          : { kind: 'allow' as const }
    return [
      { role: GLOBAL, resource: { kind: 'global' }, condition },
      { role: WORKSPACE, resource: { kind: 'workspace', id }, condition },
      ...workspace.sessionIds.map(sessionId => ({ role: SESSION, resource: { kind: 'session' as const, id: sessionId }, condition })),
    ]
  }
}

function textContent(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'content' in value && Array.isArray(value.content)
    && value.content.every(part => typeof part === 'object' && part !== null && part.type === 'text')
}

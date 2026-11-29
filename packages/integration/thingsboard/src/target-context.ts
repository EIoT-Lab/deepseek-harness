/**
 * Preset-scoped prompt context plugin that injects the Session's bound
 * ThingsBoard industrial target into model context.
 *
 * @module @deepseek-ai/dsh-thingsboard/target-context
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from './eiot-target.ts'

/** Cordis plugin name. */
export const name = 'eiot-target-context'

/** Required Host services for prompt registration and Session target projection. */
export const inject = ['systemPrompt', 'eiotTarget']

/**
 * Register a required dynamic system-prompt context section describing the
 * Session's bound ThingsBoard equipment or asset target.
 * @param ctx - Preset scope context owning the context registration.
 */
export function apply(ctx: Context): void {
  ctx.systemPrompt.context({
    name: 'eiot:target',
    order: 15,
    required: true,
    interpolate: false,
    text: (assembleCtx) => {
      if (assembleCtx.session === undefined) return ''
      const target = ctx.eiotTarget.targetForSession(assembleCtx.session)
      if (target === null) {
        return 'No ThingsBoard equipment is bound to this session yet. Ask the operator to launch the session from a specific equipment in the Agent Center.'
      }
      const lines = [
        'Bound ThingsBoard target (strict single-target scope):',
        `- Scope kind: ${target.scopeKind}`,
        `- Target: ${target.code} (${target.label})`,
        ...(target.processName === undefined ? [] : [`- Process: ${target.processName}`]),
        `- ThingsBoard ${target.tbEntityType} ID: ${target.tbEntityId}`,
        'Only sensors and historical telemetry directly belonging to this bound target are accessible in this preset.',
      ]
      return lines.join('\n')
    },
  })
}

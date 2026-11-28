import { useState } from 'react'
import { IconUserOutlineMedium, Menu } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AccountSnapshot } from './AccountSource.ts'
import css from './ThingsBoardAccount.module.css'

interface Injected {
  readonly useAccount: SnapshotSelectorHook<AccountSnapshot>
}

type Props = Pick<PropsRuntime<'sidebar.footer.action'>, 'wide'> & InjectFace<Injected> & PropsLocale<'thingsboard.home'> & {
  readonly side?: 'top' | 'bottom'
}

/** ThingsBoard identity and sign-out launcher in the sidebar footer. */
export function ThingsBoardAccount({ useAccount, wide, side = 'top', t }: Props) {
  const account = useAccount(value => value)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const label = account.status === 'ready'
    ? account.user.displayName
    : account.status === 'loading' ? t('accountLoading') : t('accountUnavailable')
  const signOut = async (): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/auth/thingsboard/logout', { method: 'POST' })
      if (!response.ok) throw new Error(`ThingsBoard logout returned ${String(response.status)}`)
      window.location.assign('/login')
    } catch (_error) {
      setBusy(false)
      setFailed(true)
    }
  }
  return <div className={css.root}>
    <Menu
      open={open}
      side={side}
      portal
      autoFocus
      onClose={() => { setOpen(false) }}
      anchor={<button
        type="button"
        className={css.trigger}
        data-collapsed={!wide}
        aria-label={t('accountMenu')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}
      >
        <span className={css.avatar}><IconUserOutlineMedium size={16} /></span>
        {wide && <span className={css.label}>{label}</span>}
      </button>}
      items={[{ id: 'logout', label: busy ? t('signingOut') : t('signOut'), disabled: busy }]}
      onSelect={() => { void signOut() }}
    />
    {failed && wide && <span className={css.error} role="alert">{t('signOutFailed')}</span>}
  </div>
}

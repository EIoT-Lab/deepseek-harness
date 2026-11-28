/** Plant tree, 3D viewport and concept equipment inspector. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { createFactoryScene } from './FactoryScene.ts'
import css from './FactoryViewport.module.css'

type Scene = ReturnType<typeof createFactoryScene>
type Callbacks = Parameters<typeof createFactoryScene>[2]
type Manifest = Parameters<Callbacks['loaded']>[0]
type Equipment = Parameters<Callbacks['select']>[0]
type Failure = Parameters<Callbacks['fail']>[0]
type View = { status: 'loading' } | { status: 'ready'; manifest: Manifest } | { status: Failure }
type Props = PropsLocale<'thingsboard.home'> & { readonly children: ReactNode }

const failureCopy = {
  unconfigured: 'sceneUnconfigured', unavailable: 'sceneUnavailable', graphics: 'sceneGraphics',
} as const

/**
 * Compose the interactive model next to the existing pilot telemetry.
 * @param props - Localized copy and the pilot telemetry inspector.
 * @returns The digital plant viewport.
 */
export function FactoryViewport({ children, t }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | undefined>(undefined)
  const [view, setView] = useState<View>({ status: 'loading' })
  const [selection, setSelection] = useState<Equipment>()
  const [filter, setFilter] = useState('')
  const [attempt, setAttempt] = useState(0)
  const canvasLabel = t('sceneCanvas')
  useEffect(() => {
    const element = host.current
    if (element === null) return
    let cancelled = false
    setView({ status: 'loading' })
    setSelection(undefined)
    void import('./FactoryScene.ts').then(({ createFactoryScene }) => {
      if (cancelled) return
      try {
        scene.current = createFactoryScene(element, canvasLabel, {
          loaded: (manifest) => { setView({ status: 'ready', manifest }) },
          select: setSelection,
          fail: (status) => {
            scene.current?.dispose()
            scene.current = undefined
            setSelection(undefined)
            setView({ status })
          },
        })
      } catch (error) {
        console.warn('Unable to initialize factory graphics', error)
        setView({ status: 'graphics' })
      }
    }, (error) => {
      if (cancelled) return
      console.warn('Unable to load factory renderer', error)
      setView({ status: 'unavailable' })
    })
    return () => {
      cancelled = true
      scene.current?.dispose()
      scene.current = undefined
    }
  }, [attempt, canvasLabel])

  const manifest = view.status === 'ready' ? view.manifest : undefined
  const query = filter.trim().toLocaleLowerCase()
  const selectedUnit = manifest?.units.find(unit => unit.id === selection?.unit_id)
  return <div className={css.stage} data-has-model={manifest !== undefined || undefined}>
    <div ref={host} className={css.canvas} />
    {manifest === undefined && <div className={css.status} role="status">
      <p>{t(view.status === 'loading' || view.status === 'ready' ? 'sceneLoading' : failureCopy[view.status])}</p>
      {view.status === 'unavailable' || view.status === 'graphics'
        ? <button type="button" onClick={() => { setAttempt(value => value + 1) }}>{t('retry')}</button> : null}
    </div>}
    {manifest !== undefined && <>
      <aside className={css.tree} aria-label={t('sceneTree')}>
        <h2>{t('sceneTree')}</h2>
        <input type="search" value={filter} aria-label={t('sceneSearch')} placeholder={t('sceneSearch')}
          onChange={(event) => { setFilter(event.target.value) }} />
        <div className={css.units}>
          {manifest.units.map((unit) => {
            const unitMatches = unit.name.toLocaleLowerCase().includes(query)
            const items = manifest.equipment.filter(item => item.unit_id === unit.id
              && (unitMatches || `${item.name} ${item.id}`.toLocaleLowerCase().includes(query)))
            if (!unitMatches && items.length === 0) return null
            return <details key={unit.id} open={query !== '' || undefined}>
              <summary>{unit.name} <span>{items.length}</span></summary>
              <button type="button" onClick={() => { scene.current?.focusUnit(unit) }}>
                {t('sceneFocusUnit')}
              </button>
              {items.map(item => <button key={item.id} type="button" aria-pressed={selection?.id === item.id}
                onClick={() => { scene.current?.focusEquipment(item) }}>{item.name} <small>{item.id}</small></button>)}
            </details>
          })}
        </div>
      </aside>
      <div className={css.toolbar}>
        <button type="button" onClick={() => { scene.current?.overview() }}>{t('sceneOverview')}</button>
        <button type="button" onClick={() => { scene.current?.top() }}>{t('sceneTop')}</button>
      </div>
      <div className={css.concept}>{t('sceneConcept')}</div>
    </>}
    <aside className={css.inspector} aria-label={t('sceneInspector')}>
      {selection !== undefined && <section className={css.item}>
        <h2>{selection.name}</h2>
        <p>{selection.id}{selectedUnit === undefined ? '' : ` · ${selectedUnit.name}`}</p>
        <button type="button" onClick={() => { scene.current?.focusEquipment(selection) }}>{t('sceneFocusEquipment')}</button>
        <button type="button" onClick={() => { scene.current?.clearSelection() }}>{t('sceneClearSelection')}</button>
      </section>}
      {children}
    </aside>
  </div>
}

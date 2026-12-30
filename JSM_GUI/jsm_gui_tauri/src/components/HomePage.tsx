import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from './icons/Icon'
import { ButtonGlyph } from './glyphs/ButtonGlyph'
import { type StudioTab } from '../shell/pages'
import { PAD_EVENT, type PadEventDetail } from '../nav/useControllerNavigation'
import { associationFor, exeFileName } from '../hooks/useAppIcon'
import { ArtworkSheet } from './library/ArtworkSheet'
import { artworkPosition, artworkTarget, useCustomArtwork, type ArtworkTarget } from './library/customArtwork'
import { fallbackCover } from '../hooks/useGameArt'
import { utilityArtwork } from './library/utilityArtwork'
import { useGameGroups, type GameGroup } from './library/useGameGroups'
import { GameConfigurationSheet } from './library/GameConfigurationSheet'
import { useGameArt as useSteamArt } from './library/gameArt'
import { BasePickerSheet } from './library/LibrarySheets'
import { libraryPath, BUILTIN_CHORD_NAME, readGameMeta } from '../utils/libraryGraph'
import { AppIconImage } from './AppIconImage'
import { useShell } from '../shell/ShellContext'
import { landOn } from '../nav/landing'
import { useLibraryGraph } from '../hooks/useLibraryGraph'
import styles from './HomePage.module.css'

// Home (console v2, Home.dc.html): where the app opens and where View returns
// from anywhere. The game comes first: its hero art, Live, what it launches
// with, its name and a summary line; A edits its layout, X tests it, Y
// switches game. Quick tune changes a few things in place, live. On the right,
// Your games as recent covers, New for a game and the Library, and two doors:
// Settings and the assistant. Tiles are never hidden (D12): one whose feature
// is not in use says so and still opens.

export type HomeTune = 'gyro' | 'mouseFeel' | 'grips'

export type HomeQuickTune = {
  /** Gyro speed: the Gyro page's turn speed, adjusted in place with ◂ ▸.
   *  Null when the configuration sends no gyro speed (motion to the game). */
  gyroSpeed: number | null
  /** "Speed-up is on": the slow end moves, the fast end follows. */
  gyroSpeedNote?: string
  /** "Always", "While holding right grip". */
  gyroOn: string
  /** "Right trackpad" and "Mouse, 4 click zones". */
  pad: { label: string; value: string }
}

type HomePageProps = {
  configName: string | null
  /** The configuration being edited, for its game (the `# @game` line). */
  configText?: string
  currentBase: string | null
  /** Saved and the one live. */
  applied: boolean
  liveVersionDiffers: boolean
  /** "Shooter · gyro aim on right grip · trackpad menus · 3 modes". */
  summary: string
  changeCount: number
  onSwitch: () => void
  onContinue: () => void
  onTest: () => void
  onMakeLive: () => void
  onChangeBase: (name: string, path: string | null) => Promise<void>
  /** Why Test cannot run right now, or null. */
  testReason: string | null
  quickTune: HomeQuickTune
  onGyroSpeed: (value: number) => void
  onOpenTune: (tile: 'gyro' | 'trackpads') => void
  /** How many configurations the library has, for "3 configurations". */
  libraryProfiles: string[]
  /** The library has answered and holds nothing: Home lands on New for a game. */
  firstRun: boolean
  lastUsed: Record<string, number>
  savedAt: number | undefined
  onOpenStudio: (tab: StudioTab) => void
  onApplyGame: (name: string) => void
  applyBusy: boolean
  onOpenGame: (name: string) => void
  onNewGame: () => void
}

const SPEED = { min: 0.1, max: 10, step: 0.1 }
const formatSpeed = (value: number) => `${Number.isInteger(Math.round(value * 100) / 10) ? value.toFixed(1) : value.toFixed(2)}×`
const clampSpeed = (value: number) => Math.min(SPEED.max, Math.max(SPEED.min, Number(value.toFixed(2))))

function GameCover({ group, caption, onOpen, onApply, busy }: {
  group: GameGroup; caption: string; onOpen: () => void; onApply: () => void; busy: boolean
}) {
  const { name, steamAppId, exePath } = group
  const many = group.profiles.length > 1
  const custom = useCustomArtwork(group.key)
  const steam = useSteamArt({ steamAppId, exePath }, ['capsule', 'header']).url ?? utilityArtwork(name)
  const art = custom?.image ?? steam
  const backgroundImage = useMemo(() => art ? `url(${art})` : fallbackCover(name), [art, name])
  return (
    <div className={styles.coverGroup}>
      <button type="button" className={styles.cover} onClick={onOpen} aria-haspopup={many ? 'dialog' : undefined} aria-keyshortcuts={busy ? undefined : 'X'}
        data-hints={many ? 'A:Choose configuration;X:Apply;Y:Switch game' : 'A:Edit;X:Apply;Y:Switch game'}
        data-caption={`${name} · ${caption}`} style={{ backgroundImage, backgroundPosition: custom ? artworkPosition(custom) : undefined }} data-art={custom ? 'custom' : art ? 'steam' : 'flat'}>
        {!art && exePath && <span className={styles.coverIcon} aria-hidden="true"><AppIconImage exePath={exePath} size={24} alt="" fallback={null} /></span>}
        <span className={styles.coverText}>
          <b className={styles.coverName}>{name}</b>
          <span className={styles.coverNote}>{caption}</span>
        </span>
      </button>
      <button type="button" className={styles.coverApply} tabIndex={-1} data-nav-skip disabled={busy} onClick={onApply}
        aria-label={`Apply ${name}`} aria-haspopup={many ? 'dialog' : undefined}
        data-hints="A:Apply;X:Apply" data-game-apply>
        <Icon name="apply" size={15} />Apply
      </button>
    </div>
  )
}

export function HomePage(props: HomePageProps) {
  const library = useLibraryGraph(props.libraryProfiles, props.savedAt)
  const [baseOpen, setBaseOpen] = useState(false)
  // Keep the optional lock-screen reference in Library, away from game suggestions.
  const gameProfiles = useMemo(() => {
    const activity = (name: string) => Math.max(Number(props.lastUsed[name]) || 0, library.meta[name]?.modifiedAtMs ?? 0)
    return Object.keys(library.graph.configs).filter(name => name !== 'Windows Sign-in' && name !== BUILTIN_CHORD_NAME
      && (!library.graph.isBase(name) || library.graph.configs[name].game || associationFor(library.rules, name)))
      .sort((a, b) => activity(b) - activity(a) || a.localeCompare(b))
  }, [library.graph, library.rules, library.meta, props.lastUsed])
  const { groups, unlinked } = useGameGroups(gameProfiles, library.graph.configs, library.rules)
  const games = useMemo(() => {
    // The first member of each group is its most recently used or modified configuration.
    const rank = new Map(gameProfiles.map((profile, index) => [profile, index]))
    const standalone = unlinked.map(name => ({ key: `profile:${name}`, name, profiles: [name] }))
    return [...groups, ...standalone].filter(group => group.profiles.length > 1 || group.profiles[0] !== props.configName)
      .sort((a, b) => rank.get(a.profiles[0])! - rank.get(b.profiles[0])! || a.name.localeCompare(b.name)).slice(0, 6)
  }, [groups, unlinked, gameProfiles, props.configName])
  const [picker, setPicker] = useState<{ key: string; apply: boolean } | null>(null)
  const choosingGroup = groups.find(group => group.key === picker?.key)
  useEffect(() => {
    window.addEventListener('focus', library.reload)
    return () => window.removeEventListener('focus', library.reload)
  }, [library.reload])
  const configurationCount = gameProfiles.length
  const { t } = useTranslation()
  const { family } = useShell()
  const name = props.configName ?? 'No configuration'
  const game = associationFor(library.rules, props.configName)
  const steamAppId = readGameMeta(props.configText ?? '')?.steamAppId
  const [editingArt, setEditingArt] = useState<ArtworkTarget | null>(null)
  const target = artworkTarget(name, groups)
  const custom = useCustomArtwork(props.configName ? target.key : '')
  const steamHero = useSteamArt({ steamAppId, exePath: game?.exePath }, ['hero', 'header']).url ?? utilityArtwork(name)
  const hero = custom?.image ?? steamHero
  const heroImage = useMemo(() => hero ? `url(${hero})` : fallbackCover(name), [hero, name])
  // X tests and Y switches game from anywhere on Home (console v2, 01), unless
  // the focused element claims the button itself.
  const { onTest, onSwitch, testReason } = props
  useEffect(() => {
    const onPad = (event: Event) => {
      const { button } = (event as CustomEvent<PadEventDetail>).detail
      if (event.defaultPrevented || choosingGroup || editingArt) return
      if (button === 'X') {
        event.preventDefault()
        const apply = (event.target as HTMLElement)?.closest?.(`.${styles.coverGroup}`)?.querySelector<HTMLButtonElement>('[data-game-apply]')
        if (apply) apply.click()
        else if (!testReason) onTest()
      }
      if (button === 'Y') { event.preventDefault(); onSwitch() }
    }
    document.addEventListener(PAD_EVENT, onPad)
    return () => document.removeEventListener(PAD_EVENT, onPad)
  }, [onTest, onSwitch, testReason, choosingGroup, editingArt])

  // Home opens with its primary action focused, in every input mode, so the
  // first A or Enter acts (UX review, B5): Edit layout, or New for a game on
  // a first run with nothing to edit. Only when nothing else has focus: a
  // dialog that opened over Home, or a control the person already reached,
  // keeps it.
  const root = useRef<HTMLDivElement>(null)
  const hasConfig = Boolean(props.configName)
  // Nothing is the landing until the library has answered: a first run lands
  // on New for a game, a library still loading on nothing (or the pad would
  // be left on New for a game once the configuration arrived).
  const landing = hasConfig ? 'edit' : props.firstRun ? 'new' : 'none'
  // Also when the hero changes under the pad (A on a game card makes that
  // game the hero and takes its card off the shelf): the result is the new
  // hero's Edit layout (UX review, B3).
  const heroName = props.configName
  useEffect(() => {
    if (landing === 'none') return
    return landOn(root.current, () => root.current?.querySelector<HTMLElement>('[data-autofocus]'))
  }, [landing, heroName])

  const speed = props.quickTune.gyroSpeed
  const adjustSpeed = (direction: 1 | -1, fine: boolean) => {
    if (speed === null) return
    props.onGyroSpeed(clampSpeed(speed + direction * (fine ? 0.01 : SPEED.step)))
  }
  const onSpeedKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    event.stopPropagation()
    adjustSpeed(event.key === 'ArrowRight' ? 1 : -1, event.shiftKey)
  }
  const unsaved = props.changeCount > 0 ? `${props.changeCount} unsaved ${props.changeCount === 1 ? 'change' : 'changes'}` : null
  const homeHints = `A:Edit layout;${props.testReason ? '' : 'X:Test;'}Y:Switch game`

  return (
    <div ref={root} className={styles.home}>
      <section className={styles.main} aria-labelledby="home-config-title" data-nav-region="config">
        <div className={styles.hero} style={{ backgroundImage: heroImage, backgroundPosition: custom ? artworkPosition(custom) : undefined }} data-art={custom ? 'custom' : hero ? 'steam' : 'flat'}>
          <span className={styles.heroShade} aria-hidden="true" />
          {hasConfig && <button className={styles.artButton} type="button" data-nav-entry-skip="" aria-haspopup="dialog" data-hints="A:Change artwork;B:Back"
            data-caption="Change the artwork on Home and in the Library" onClick={() => setEditingArt(target)}>
            <Icon name="appearance" size={18} />Artwork
          </button>}
          <div className={styles.heroText}>
            <div className={styles.heroMeta}>
              {props.applied || props.liveVersionDiffers
                ? <span className={styles.livePill}><span className={styles.liveDot} aria-hidden="true" />{props.liveVersionDiffers ? `Live · ${unsaved ?? 'saved layout differs'}` : 'Live'}</span>
                : <span className={styles.pausedPill}>{unsaved ?? 'Not live'}</span>}
              {game?.exePath && <span className={styles.launches}>Auto-switches with {exeFileName(game.exePath)}</span>}
            </div>
            <h1 id="home-config-title" className={styles.name} aria-live="polite">{name}</h1>
            {props.summary && <p className={styles.summary}>{props.summary}</p>}
          </div>
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.primary} data-autofocus={hasConfig ? '' : undefined} data-home-continue onClick={props.onContinue}
            aria-disabled={hasConfig ? undefined : true} data-reason={hasConfig ? undefined : 'Make a configuration first: New for a game'}
            data-hints={homeHints} data-caption={hasConfig ? `Edit layout · Edit ${name}. Use Switch game to resume another configuration.` : undefined}>
            <ButtonGlyph button="A" size={30} family={family} className={styles.primaryGlyph} />Edit layout
          </button>
          <button type="button" className={styles.secondary} onClick={() => { if (!props.testReason) props.onTest() }}
            aria-disabled={props.testReason ? true : undefined} data-reason={props.testReason ?? undefined} title={props.testReason ?? undefined}
            data-caption={props.testReason ? undefined : `Test it · play with ${name} while the app stays open; B stops`}
            data-hints={props.testReason ? 'Y:Switch game' : 'A:Test it;Y:Switch game'}>
            <ButtonGlyph button="X" size={26} family={family} className={styles.actionGlyph} />Test it
          </button>
          {!props.applied && hasConfig && <button type="button" className={`${styles.secondary} ${styles.makeLive}`} onClick={props.onMakeLive} data-hints="A:Make live" data-caption={`Make ${name} live`}>
            <Icon name="apply" size={26} />Make live
          </button>}
          <button type="button" className={styles.secondary} onClick={props.onSwitch} data-hints={`A:Switch game${props.testReason ? '' : ';X:Test'}`}
            data-caption="Switch game · pick another configuration from your library">
            <ButtonGlyph button="Y" size={26} family={family} className={styles.actionGlyph} />Switch game
          </button>
          <button type="button" className={styles.secondary} onClick={() => setBaseOpen(true)} disabled={!hasConfig}
            data-hints="A:Change base" data-caption="Change the shared base this configuration is built on">
            <Icon name="base" size={26} />Change base
          </button>

        </div>

        <div className={styles.tune}>
          <span className={styles.sideTitle}>Quick tune · {props.applied && !props.changeCount ? 'changes apply live' : 'editing this configuration'}</span>
          <div className={styles.tuneGrid}>
            <button type="button" className={styles.tuneTile} data-arrows={speed === null ? undefined : 'horizontal'}
              onKeyDown={onSpeedKey} onClick={() => props.onOpenTune('gyro')}
              aria-disabled={speed === null ? true : undefined} data-reason={speed === null ? 'The game sets the gyro speed here. A opens Gyro.' : undefined}
              data-hints={speed === null ? 'A:Open Gyro' : 'MOVE:Adjust;A:Open Gyro'}
              data-caption={speed === null ? undefined : 'Gyro speed · how far your aim turns for each turn of the controller. ◂ ▸ change it now'}
              role={speed === null ? undefined : 'slider'} aria-valuemin={SPEED.min} aria-valuemax={SPEED.max} aria-valuenow={speed ?? undefined}
              aria-label="Gyro speed">
              <span className={styles.tuneLabel}>Gyro speed</span>
              <span className={styles.tuneValueLine}>
                <b className={styles.tuneValue}>{speed === null ? 'Varies' : formatSpeed(speed)}</b>
                <span className={styles.tuneHint}>{speed === null ? 'Open Gyro' : props.quickTune.gyroSpeedNote ?? '◂ ▸ to adjust'}</span>
              </span>
              {speed !== null && <span className={styles.bar} aria-hidden="true"><span style={{ width: `${Math.min(100, (speed / 6) * 100)}%` }} /></span>}
            </button>
            <button type="button" className={styles.tuneTile} onClick={() => props.onOpenTune('gyro')} data-hints="A:Open Gyro"
              data-caption={`Gyro is on · ${props.quickTune.gyroOn}`}>
              <span className={styles.tuneLabel}>Gyro is on</span>
              <b className={styles.tuneWords}>{props.quickTune.gyroOn}</b>
            </button>
            <button type="button" className={styles.tuneTile} onClick={() => props.onOpenTune('trackpads')} data-hints="A:Open Trackpads"
              data-caption={`${props.quickTune.pad.label} · ${props.quickTune.pad.value}`}>
              <span className={styles.tuneLabel}>{props.quickTune.pad.label}</span>
              <b className={styles.tuneWords}>{props.quickTune.pad.value}</b>
            </button>
          </div>
        </div>
      </section>

      {editingArt && <ArtworkSheet target={editingArt} onClose={() => setEditingArt(null)} />}
      {baseOpen && props.configName && <BasePickerSheet open onClose={() => setBaseOpen(false)} name={name}
        current={props.currentBase} builtin={library.builtinBases}
        userBases={library.graph.bases.filter(base => base !== name && base !== BUILTIN_CHORD_NAME)}
        loops={path => {
          const seen = new Set<string>()
          const walk = (candidate: string): boolean => {
            const key = candidate.toLowerCase()
            if (key === libraryPath(name).toLowerCase()) return true
            if (seen.has(key)) return false
            seen.add(key)
            return Boolean(Object.values(library.graph.configs).find(item => item.path.toLowerCase() === key)?.imports.some(walk))
          }
          return walk(path)
        }}
        onPick={path => { setBaseOpen(false); void props.onChangeBase(name, path) }} />}
      <section className={styles.side} aria-labelledby="home-studio-title" data-nav-region="studio">
        <div className={styles.sideHead}>
          <h2 id="home-studio-title" className={styles.sideTitle}>Your games</h2>
          <span className={styles.sideNote}>{configurationCount} {configurationCount === 1 ? 'configuration' : 'configurations'}</span>
        </div>
        <div className={styles.shelf}>
          {games.map(group => {
            const count = group.profiles.length
            const profile = group.profiles[0]
            const caption = group.key.startsWith('profile:')
              ? library.fallback?.enabled && library.fallback.profileName === profile ? 'When no game matches' : 'Configuration'
              : `${count} ${count === 1 ? 'configuration' : 'configurations'}`
            return <GameCover key={group.key} group={group} caption={caption}
              busy={props.applyBusy}
              onOpen={() => count > 1 ? setPicker({ key: group.key, apply: false }) : props.onOpenGame(profile)}
              onApply={() => count > 1 ? setPicker({ key: group.key, apply: true }) : props.onApplyGame(profile)} />
          })}
          <button type="button" className={`${styles.tile} ${styles.tileNew}`} onClick={props.onNewGame} data-hints="A:New for a game" data-autofocus={landing === 'new' ? '' : undefined}
            data-caption="New for a game · start from a game and a play style, or import from Steam or a file">
            <Icon name="add" size={30} />
            <b>New for a game</b>
          </button>
          <button type="button" className={styles.tile} onClick={() => props.onOpenStudio('configurations')} data-hints="A:Open"
            data-caption="Library · every game, the bases they're built on, and which game launches which">
            <Icon name="library" size={30} />
            <b>{t('app.nav.library', 'Library')}</b>
          </button>
        </div>
        {choosingGroup && <GameConfigurationSheet group={choosingGroup} selected={choosingGroup.profiles[0]}
          note={profile => profile === props.configName ? props.applied ? 'Live' : 'On overview' : undefined}
          apply={picker?.apply} onClose={() => setPicker(null)}
          onPick={profile => { setPicker(null); if (picker?.apply) props.onApplyGame(profile); else props.onOpenGame(profile) }} />}
        <div className={styles.doors}>
          <button type="button" className={styles.door} onClick={() => props.onOpenStudio('settings')} data-hints="A:Open">
            <Icon name="preferences" size={26} />
            <span className={styles.doorText}><b>{t('app.nav.settingsGroup', 'Settings')}</b><span>Hold to swap, timing, devices, help</span></span>
          </button>
          <button type="button" className={styles.door} onClick={() => props.onOpenStudio('ai')} data-hints="A:Open">
            <Icon name="ai" size={26} />
            <span className={styles.doorText}><b>Ask the assistant</b><span>“Make jumping easier”</span></span>
          </button>
        </div>
      </section>
    </div>
  )
}

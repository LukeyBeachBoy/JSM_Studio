import { Sheet } from '../ui/Sheet'
import type { GameGroup } from './useGameGroups'
import styles from './Library.module.css'

export function GameConfigurationSheet({ group, selected, apply, note, onPick, onClose }: {
  group: GameGroup
  apply?: boolean
  selected?: string | null
  note: (profile: string) => string | undefined
  onPick: (profile: string) => void
  onClose: () => void
}) {
  const action = apply ? 'Apply configuration' : 'View configuration'
  return <Sheet open onClose={onClose} title={group.name} eyebrow={apply ? 'Choose a configuration to apply' : 'Choose configuration'} width={480}
    hints={[{ button: 'A', label: action }, { button: 'B', label: 'Back' }]}>
    {group.profiles.map(profile => {
      const subtitle = note(profile)
      return <button key={profile} type="button" className={styles.member}
        data-autofocus={profile === selected ? '' : undefined} data-hints={`A:${action};B:Back`}
        onClick={() => onPick(profile)}>
        <strong>{profile}</strong>{subtitle && <small>{subtitle}</small>}
      </button>
    })}
  </Sheet>
}

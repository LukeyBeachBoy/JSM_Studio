import { useEffect, useState } from 'react'
import { scrollHostTo } from '../nav/scroller'
import { Select } from '../components/ui/Select'
import { ButtonGlyph } from '../components/glyphs/ButtonGlyph'

export type ShellSection = {
  id: string
  label: string
  active: boolean
  onSelect: () => void
  /** Console v2: the line under the label ("Move", "Aim · right mouse"). */
  status?: string
  /** Console v2 (ButtonList): how many are set, "4" or "1 of 4". */
  count?: string
  /** A rule above this item (Settings: Guides, the log and credits sit apart). */
  divider?: boolean
}

type SectionListProps = {
  sections: ShellSection[]
  ariaLabel: string
  /** What LT/RT step here: "Section", or "Category" on the Settings rail. */
  stepLabel?: string
}

/**
 * The in-page section list (HANDOFF.md, "Shell decisions"): 216px (184 below
 * 1280), 40px items, stepped by LT/RT (console v2, V1). The current section carries the row
 * fill; there is no second highlight for focus, the ring does that.
 */
export function SectionList({ sections, ariaLabel, stepLabel = 'Section' }: SectionListProps) {
  // Pages discover their sections after they mount, often after focus has
  // already landed; the capsule only offers LB/RB Section once the list is
  // there, so tell it when that changes.
  const count = sections.length
  useEffect(() => { window.dispatchEvent(new Event('jsm:interaction-hint')) }, [count])
  return (
    <nav className={`section-list${ariaLabel === 'Settings categories' ? ' section-list--settings' : ''}`} data-focus-scope="sections" aria-label={ariaLabel}>
      {ariaLabel === 'Settings categories' && <div className="section-list__picker">
        <label htmlFor="settings-category">Settings category</label>
        <Select id="settings-category" ariaLabel="Settings category" value={sections.find(section => section.active)?.id ?? ''}
          options={sections.map(section => ({ value: section.id, label: section.label }))}
          onValueChange={id => sections.find(section => section.id === id)?.onSelect()} />
      </div>}
      {count > 1 && <span className="section-list__keys" aria-hidden="true"><ButtonGlyph button="LT" size={20} /><span>{stepLabel}</span><ButtonGlyph button="RT" size={20} /></span>}
      {sections.map(section => (
        <button key={section.id} type="button" className="section-item" data-section-id={section.id} data-state={section.active ? 'current' : undefined} data-divider={section.divider ? 'true' : undefined}
          aria-current={section.active ? 'true' : undefined} onClick={section.onSelect}>
          <span className="section-item__label">{section.label}{section.count && <span className="section-item__count">{section.count}</span>}</span>
          {section.status && <span className="section-item__status">{section.status}</span>}
        </button>
      ))}
    </nav>
  )
}

export const SECTION_PICKED_EVENT = 'jsm:section-picked'

export const scrollToSection = (id: string, attempt = 0) => {
  const target = document.getElementById(id)
  // The list is known before a lazy page has drawn every section; a click in
  // that moment waits for its section (up to 2s) instead of doing nothing.
  if (!target) {
    if (attempt < 40) window.setTimeout(() => scrollToSection(id, attempt + 1), 50)
    return
  }
  // Tell the scroll spy which one was asked for: on a page whose left and
  // right sit side by side both are equally near the top, and position alone
  // would always answer "the left one".
  window.dispatchEvent(new CustomEvent(SECTION_PICKED_EVENT, { detail: id }))
  const host = target.closest<HTMLElement>('.shell-scroll')
  if (!host) { target.scrollIntoView({ block: 'start' }); return }
  // Through the page's one scroll animation (nav/scroller.ts): pressing LB/RB
  // again before this one lands retargets it from where it is, rather than
  // several smooth scrolls and a catch-up timer pulling the page about.
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
  const top = host.scrollTop + target.getBoundingClientRect().top - host.getBoundingClientRect().top - margin
  scrollHostTo(host, top, { smooth: true, section: id })
}

/**
 * Sections a page declares in its own markup: any element in the page with
 * an id and a data-section="Label". Pages rebuilt on the design mark their
 * groups this way, so the shell needs no per-page list for them.
 */
export function useDiscoveredSections(pageKey: string) {
  const [found, setFound] = useState<{ id: string; label: string }[]>([])
  useEffect(() => {
    const host = document.querySelector('.shell-scroll')
    if (!host) return
    const read = () => {
      const next = Array.from(host.querySelectorAll<HTMLElement>('[data-section][id]'))
        .map(element => ({ id: element.id, label: element.dataset.section ?? element.id }))
      setFound(previous => previous.length === next.length && previous.every((item, index) => item.id === next[index].id && item.label === next[index].label) ? previous : next)
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-section', 'id'] })
    return () => observer.disconnect()
  }, [pageKey])
  return found
}

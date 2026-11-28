/** A linked editor can mount lazily and set its own initial focus. Give the
 * destination the final focus once its control has mounted. Cancel the request
 * as soon as the user starts another interaction. */
export function focusReviewControl(find: () => HTMLElement | null, onMissing?: () => void) {
  let frame = 0
  let timeout: number | undefined
  const observer = new MutationObserver(schedule)
  const abort = new AbortController()
  function stop() {
    window.clearTimeout(timeout)
    cancelAnimationFrame(frame)
    observer.disconnect()
    abort.abort()
  }
  function schedule() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0
        const control = find()
        if (!control || !control.getClientRects().length) return
        stop()
        control.focus({ preventScroll: true })
        control.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      })
    })
  }
  for (const event of ['keydown', 'pointerdown', 'jsm:pad']) {
    window.addEventListener(event, stop, { capture: true, signal: abort.signal })
  }
  // A conditional setting can disappear when a preset or output mode changes.
  // Offer its exact file record without switching modes or altering the profile.
  if (onMissing) timeout = window.setTimeout(() => { stop(); onMissing() }, 3000)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'data-setting', 'aria-current'] })
  schedule()
  return stop
}

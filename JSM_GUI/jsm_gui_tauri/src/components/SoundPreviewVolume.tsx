export function SoundPreviewVolume({ gain, onChange }: { gain: number; onChange: (gain: number) => void }) {
  return <label className="sound-preview-volume">
    <span>Preview volume</span>
    <input type="range" min={-18} max={6} step={3} value={gain} data-arrows="horizontal" data-hints="MOVE:Adjust;B:Back"
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        onChange(Math.min(6, Math.max(-18, gain + (event.key === 'ArrowRight' ? 3 : -3))))
      }}
      onChange={event => onChange(Number(event.target.value))} />
    <output>{gain > 0 ? `+${gain}` : gain} dB</output>
  </label>
}

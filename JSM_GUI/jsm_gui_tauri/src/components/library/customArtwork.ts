import { useEffect, useSyncExternalStore } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { GameGroup } from './useGameGroups'

export type Artwork = { image: string; x: number; y: number }
export type ArtworkTarget = { key: string; name: string }

export function artworkTarget(name: string, groups: GameGroup[]): ArtworkTarget {
  const match = groups.find(group => group.profiles.includes(name))
  return match ? { key: match.key, name: match.name } : { key: `profile:${name}`, name }
}

export const artworkPosition = (art: Artwork) => `${art.x}% ${art.y}%`
export const nativeArtwork = () => '__TAURI_INTERNALS__' in window

// Covers on Home and in the Library all see the same saved copy. Avoid
// reading image data again on each telemetry update or when changing screens.
const saved = new Map<string, Artwork | null>()
const loading = new Set<string>()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function publish(key: string, value: Artwork | null) {
  saved.set(key, value)
  listeners.forEach(listener => listener())
}

async function load(key: string) {
  if (!key || saved.has(key) || loading.has(key)) return
  loading.add(key)
  try {
    const value = nativeArtwork()
      ? await invoke<Artwork | null>('load_game_artwork', { key })
      : JSON.parse(localStorage.getItem('jsm.artwork.' + key) ?? 'null') as Artwork | null
    if (!saved.has(key)) publish(key, value)
  } catch {
    // Missing or damaged artwork must never block access to the game.
    if (!saved.has(key)) publish(key, null)
  } finally { loading.delete(key) }
}

export function useCustomArtwork(identity: string) {
  const key = identity.toLowerCase()
  useEffect(() => { void load(key) }, [key])
  return useSyncExternalStore(subscribe, () => saved.get(key))
}

export async function saveArtwork(identity: string, art: Artwork | null) {
  const key = identity.toLowerCase()
  if (nativeArtwork()) await invoke('save_game_artwork', { key, art })
  else if (art) localStorage.setItem('jsm.artwork.' + key, JSON.stringify(art))
  else localStorage.removeItem('jsm.artwork.' + key)
  publish(key, art)
}

export async function pickArtwork(file?: File): Promise<Artwork | null> {
  let image: string | null
  if (file) {
    if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image up to 12 MB.')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP image.')
    image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Could not read the selected image.'))
      reader.readAsDataURL(file)
    })
  } else image = await invoke<string | null>('pick_game_artwork')
  if (!image) return null
  const preview = new Image()
  preview.src = image
  try { await preview.decode() } catch { throw new Error('Could not open this image. Choose a different file.') }
  return { image, x: 50, y: 50 }
}

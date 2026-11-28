import desktop from '../../assets/library/desktop.webp'
import gamepad from '../../assets/library/gamepad.webp'
import signin from '../../assets/library/signin.webp'
import quick from '../../assets/library/quick.webp'

const covers: Record<string, string> = {
  desktop, gamepad, 'windows sign in': signin, 'windows signin': signin,
  'quick access': quick, 'quick access chord': quick,
}

export const utilityArtwork = (name: string) => {
  const key = name.toLowerCase().replace(/-/g, ' ').trim()
  return Object.prototype.hasOwnProperty.call(covers, key) ? covers[key] : undefined
}

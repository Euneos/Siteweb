import { internalEnvironment } from './internal-context'

type PhotoStorage = {
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>
  put(key: string, bytes: ArrayBuffer): Promise<void>
}

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
export const temoignagePhotoKey = (receipt: string, type: string) =>
  `temoignages/${receipt}.${extensions[type]}`

export function temoignagePhotoType(key: string) {
  const match = /^[a-f0-9]{64}\.(jpg|png|webp)$/.exec(key)
  return match ? `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}` : null
}

export function temoignagePhotoStorage(locals: unknown) {
  return internalEnvironment(locals).CA_VISUALS as PhotoStorage | undefined
}

export function matchesPhotoType(buffer: ArrayBuffer, type: string) {
  const bytes = new Uint8Array(buffer)
  if (type === 'image/png')
    return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
  if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (type === 'image/webp')
    return (
      String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
    )
  return false
}

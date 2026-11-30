import type { APIRoute } from 'astro'
import { getInternalContext, privateHeaders } from '../../../lib/internal-context'
import { temoignagePhotoStorage, temoignagePhotoType } from '../../../lib/temoignages-photos'

export const prerender = false
export const GET: APIRoute = async ({ request, locals }) => {
  const access = await getInternalContext(request, locals)
  if (access instanceof Response) return access
  const key = new URL(request.url).searchParams.get('photo') ?? ''
  const type = temoignagePhotoType(key)
  if (!type) return new Response('Photo introuvable.', { status: 404, headers: privateHeaders })
  const image = await temoignagePhotoStorage(locals)?.get(`temoignages/${key}`, 'arrayBuffer')
  if (!image) return new Response('Photo introuvable.', { status: 404, headers: privateHeaders })
  return new Response(image, {
    headers: {
      ...privateHeaders,
      'Content-Type': type,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

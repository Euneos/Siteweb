import type { APIRoute } from 'astro'
import { ajouterEtablissementNewsletter, brevoEnv } from '../../../lib/brevo'
import { emailValide, modeApercu, origineAutorisee } from '../../../lib/forms'
import { hashOperational, operationalRequest } from '../../../lib/operational-data'
import { operationalError, operationalJson } from '../../../lib/operational-links'
import { limitPublicForm, publicFormsConfig } from '../../../lib/public-forms'
import {
  activeTemoignagesQuestions,
  temoignagesFlowVersion,
  maxPhotoBytes,
  photoTypes,
  temoignagesPrompts,
  temoignagesQuestions,
  temoignagesVersion,
} from '../../../lib/temoignages'
import {
  matchesPhotoType,
  temoignagePhotoKey,
  temoignagePhotoStorage,
} from '../../../lib/temoignages-photos'

export const prerender = false
export const POST: APIRoute = async ({ request, locals }) => {
  if (!origineAutorisee(request)) return operationalJson({ message: 'Origine non autorisée.' }, 403)
  if (Number(request.headers.get('Content-Length')) > maxPhotoBytes + 100_000)
    return operationalJson({ message: 'La photo doit faire 5 Mo maximum.' }, 413)
  try {
    const config = modeApercu(request) ? null : publicFormsConfig(locals)
    if (config) await limitPublicForm(config.db, request)
    const data = await request.formData().catch(() => null)
    const version = data?.get('version')
    if (
      !data ||
      data.get('website') !== '' ||
      (version !== temoignagesVersion && version !== temoignagesFlowVersion)
    )
      return operationalJson({ message: 'Rechargez le formulaire et réessayez.' }, 400)

    const answers: Record<string, string> = {}
    const questions =
      version === temoignagesFlowVersion
        ? activeTemoignagesQuestions(data.get('audience'), data.get('status'))
        : [...temoignagesQuestions, ...temoignagesPrompts]
    for (const q of questions) {
      const answer = data.get(q.key) ?? (q.required ? null : '')
      if (
        typeof answer !== 'string' ||
        answer.length > q.maxLength ||
        (q.required && !answer.trim()) ||
        (q.choices.length > 0 && !q.choices.some(choice => choice === answer)) ||
        (q.type === 'email' && !emailValide(answer.trim()))
      )
        return operationalJson({ message: `Vérifiez le champ « ${q.label} ».` }, 400)
      answers[q.key] = answer.trim()
    }

    const anonymous = data.has('anonymous')
    const newsletterOptOut = data.has('newsletterOptOut')
    const photos = data.getAll('photo')
    const photo = photos[0]
    if (
      photos.length > 1 ||
      (photo &&
        (typeof photo === 'string' ||
          (photo.size > 0 && (photo.size > maxPhotoBytes || !photoTypes.includes(photo.type)))))
    )
      return operationalJson(
        {
          message: 'Choisissez une seule photo JPG, PNG ou WebP de 5 Mo maximum.',
        },
        400,
      )
    const image = typeof photo === 'object' && photo.size ? await photo.arrayBuffer() : null
    const photoType = typeof photo === 'object' ? photo.type : ''
    if (image && !matchesPhotoType(image, photoType))
      return operationalJson(
        { message: 'Le fichier ne correspond pas au format de photo indiqué.' },
        400,
      )

    if (!config) return operationalJson({ preview: true })
    const { db, token, table } = config
    const storage = image ? temoignagePhotoStorage(locals) : undefined
    if (image && !storage)
      return operationalJson({ message: 'Le dépôt de photo est momentanément indisponible.' }, 503)
    const digest = image
      ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', image))).join(',')
      : null
    const receipt = await hashOperational(
      JSON.stringify({
        version,
        answers,
        anonymous,
        newsletterOptOut,
        digest,
      }),
    )
    const photoKey = image ? temoignagePhotoKey(receipt, photoType) : null
    const payload = JSON.stringify({
      version,
      kind: 'temoignages',
      anonymous,
      answers,
      photo: photoKey?.split('/')[1] ?? null,
    })
    const fields = {
      cle_reponse: receipt,
      formulaire: 'Témoignages WISE-UP',
      etablissement: answers.school ?? 'Établissement non renseigné',
      referent_email: answers.email,
      reponses: payload,
      source_url: 'https://euneos.fr/suivi/temoignages',
    }
    await db
      .prepare(
        'INSERT OR IGNORE INTO public_form_receipts(receipt,kind,answers_hash) VALUES (?,?,?)',
      )
      .bind(receipt, 'temoignages', receipt)
      .run()
    const records = `/tables/${table}/records`
    const result = (await operationalRequest(
      token,
      `${records}?${new URLSearchParams({
        where: `(cle_reponse,eq,${receipt})`,
        limit: '2',
      })}`,
    )) as { list: Record<string, unknown>[] }
    if (!Array.isArray(result.list) || result.list.length > 1)
      throw new Error('Invalid journal lookup')
    let source = result.list[0]
    if (!source) {
      const claim = await db
        .prepare(
          'UPDATE public_form_receipts SET capture_started=1 WHERE receipt=? AND capture_started=0 AND noco_id IS NULL',
        )
        .bind(receipt)
        .run()
      if (claim.meta.changes !== 1) return operationalJson({ state: 'processing' }, 202)
      const saved = (await operationalRequest(token, records, 'POST', [fields])) as
        { Id: number } | { Id: number }[]
      const id = Array.isArray(saved) ? saved[0]?.Id : saved?.Id
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid journal receipt')
      source = (await operationalRequest(token, `${records}/${id}`)) as Record<string, unknown>
    }
    if (
      !Number.isSafeInteger(source.Id) ||
      Object.entries(fields).some(([k, v]) => source[k] !== v)
    )
      throw new Error('Journal readback mismatch')
    if (storage && image && photoKey && !(await storage.get(photoKey, 'arrayBuffer')))
      await storage.put(photoKey, image)
    await db
      .prepare(
        "UPDATE public_form_receipts SET noco_id=?,state='complete',code='received' WHERE receipt=?",
      )
      .bind(Number(source.Id), receipt)
      .run()

    if (!newsletterOptOut) {
      try {
        if (
          await ajouterEtablissementNewsletter(brevoEnv(locals), answers.email, {
            fullName: answers.name,
          })
        )
          return operationalJson({ state: 'complete' })
      } catch {
        /* Le témoignage est conservé même si Brevo est indisponible. */
      }
      return operationalJson({ state: 'complete', newsletterUnavailable: true })
    }
    return operationalJson({ state: 'complete' })
  } catch (error) {
    return operationalError(error)
  }
}

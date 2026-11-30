import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { POST } from '../src/pages/api/questionnaires/temoignages'
import { publicRespondent } from '../src/lib/form-response-overview'

const identity = {
  name: 'Camille Martin',
  email: 'camille@example.invalid',
  school: 'École fictive',
}
test('témoignages : journal privé, photo facultative, anonymat et aperçu sans écritures', async () => {
  const sql = new Database(':memory:')
  sql.run(
    readFileSync(new URL('../migrations/0009_public_form_receipts.sql', import.meta.url), 'utf8'),
  )
  const db = {
    prepare: (query: string) => ({
      bind: (...args: any[]) => ({
        run: async () => ({ meta: { changes: sql.query(query).run(...args).changes } }),
        first: async () => sql.query(query).get(...args),
      }),
    }),
  }
  const photos = new Map<string, ArrayBuffer>()
  const locals = {
    runtime: {
      env: {
        FORM_SUBMISSIONS: db,
        NOCODB_TOKEN: 'fictional',
        OPERATIONAL_FORMS_ENABLED: 'true',
        PUBLIC_FORMS_TABLE: 'fictionalsources01',
        CA_VISUALS: {
          get: async (key: string) => photos.get(key),
          put: async (key: string, buffer: ArrayBuffer) => {
            photos.set(key, buffer)
          },
        },
      },
    },
  }
  const records: Record<string, unknown>[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: any, init: any) => {
    const url = new URL(String(input))
    if (!url.pathname.includes('/tables/fictionalsources01/records'))
      throw new Error('Destination inattendue')
    if (init.method === 'POST') {
      const [row] = JSON.parse(init.body)
      const Id = records.length + 1
      records.push({ ...row, Id })
      return Response.json([{ Id }])
    }
    const where = url.searchParams.get('where')
    if (where)
      return Response.json({
        list: records.filter((row) => where === `(cle_reponse,eq,${row.cle_reponse})`),
      })
    return Response.json(records[Number(url.pathname.split('/').pop()) - 1])
  }) as typeof fetch
  const submit = (origin: string, anonymous = false, photo = false) => {
    const form = new FormData()
    for (const [key, value] of Object.entries({
      ...identity,
      website: '',
      version: 'temoignages-v1',
      benefits: 'Une pratique',
      practice: '',
      highlight: '',
      recommendation: '',
      newsletterOptOut: 'on',
    }))
      form.set(key, value)
    if (anonymous) form.set('anonymous', 'on')
    if (photo)
      form.set(
        'photo',
        new File(
          [
            Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+tmHcAAAAASUVORK5CYII=',
              'base64',
            ),
          ],
          'pixel.png',
          { type: 'image/png' },
        ),
      )
    return POST({
      locals,
      request: new Request(origin + '/api/questionnaires/temoignages', {
        method: 'POST',
        headers: { Origin: origin },
        body: form,
      }),
    } as any)
  }
  try {
    expect(await (await submit('http://localhost', false, true)).json()).toEqual({ preview: true })
    expect(records).toHaveLength(0)
    expect(photos.size).toBe(0)
    expect(await (await submit('https://euneos.fr', true, true)).json()).toEqual({
      state: 'complete',
    })
    expect(await (await submit('https://euneos.fr', false, true)).json()).toEqual({
      state: 'complete',
    })
    expect(await (await submit('https://euneos.fr', false, true)).json()).toEqual({
      state: 'complete',
    })
    expect(records).toHaveLength(2)
    expect(photos.size).toBe(2)
    const testimony = JSON.parse(String(records[0].reponses))
    expect(testimony.anonymous).toBe(true)
    expect(photos.has(`temoignages/${testimony.photo}`)).toBe(true)
    const archived = JSON.stringify(records[0])
    expect(archived).toContain(identity.name)
    expect(archived).toContain(identity.email)
    expect(archived).toContain(identity.school)
    expect(publicRespondent(records[1]).key).toBe('temoignages')
    expect(publicRespondent(records[1]).person.name).toBe(identity.name)
  } finally {
    globalThis.fetch = originalFetch
    sql.close()
  }
})

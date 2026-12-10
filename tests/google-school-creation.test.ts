import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { readFileSync } from 'node:fs'
import {
  run,
  validateSources,
  type Env,
  type PushSnapshot,
  type Source,
} from '../workers/google-transition/worker'
import {
  enregistrerCandidature,
  schoolReceiptKey,
  type SubmissionDatabase,
} from '../src/lib/candidature-store'
import { digest } from '../src/lib/google-form-sync'
import { NC } from '../src/lib/nocodb'
import { nearSchool, SCHOOL_CHOICES } from '../src/lib/google-form-school'
import {
  prepareGoogleApplication,
  validateApplicationFields,
} from '../src/lib/google-form-application'

// Entirely fictional schools, people and identifiers.
const JOURNAL = 'fictionaljournal01',
  SCHOOLS = 'fictionalschools01',
  RECORDS = 'fictionalrecords01',
  COHORTS = 'fictionalcohorts01',
  LINK_SCHOOL = 'fictionallinka001',
  LINK_COHORT = 'fictionallinkb001'
const headers = [
  'Horodateur',
  'Adresse e-mail',
  'Nom',
  'Type',
  'Adresse',
  'Ville',
  'CP',
  'Région',
  'Académie',
  'Porteur',
  'Fonction',
  'Email pro',
  'Téléphone',
  'Besoin',
  'Email formateur',
  'Commentaire',
]
const answer = (overrides: Record<string, string> = {}) => {
  const values: Record<string, string> = {
    Horodateur: '03/12/2026 12:12:50',
    'Adresse e-mail': '',
    Nom: 'Collège des Tilleuls',
    Type: 'Collège',
    Adresse: '1 rue Imaginaire',
    Ville: 'Villefictive',
    CP: '01234',
    Région: 'Bretagne',
    Académie: 'Rennes',
    Porteur: 'Dominique Exemple',
    Fonction: "Chef d'établissement",
    'Email pro': 'Direction@Tilleuls.example.invalid',
    Téléphone: '',
    Besoin: 'Oui, clairement',
    'Email formateur': 'formation@example.invalid',
    Commentaire: '',
    ...overrides,
  }
  return headers.map((h) => values[h])
}

let sql: Database,
  env: Env,
  clock: number,
  tables: Record<string, Record<string, unknown>[]>,
  calls: { url: string; method: string; body: unknown }[],
  fault: ((url: string, method: string) => Response | void) | null,
  pageSize: number,
  nextId: number,
  queryCounts: number[]
const originalFetch = globalThis.fetch
const db = (onQuery: () => void = () => {}): SubmissionDatabase => ({
  prepare: (query) => ({
    bind: (...values) => ({
      run: async () => {
        onQuery()
        return { meta: { changes: sql.query(query).run(...values).changes } }
      },
      first: async <T>() => {
        onQuery()
        return sql.query(query).get(...values) as T | null
      },
      all: async <T>() => {
        onQuery()
        return { results: sql.query(query).all(...values) as T[] }
      },
    }),
  }),
})
const fakeFetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const url = String(input),
    u = new URL(url),
    method = init.method ?? 'GET',
    body = init.body ? JSON.parse(String(init.body)) : null
  calls.push({ url, method, body })
  expect(u.origin).toBe('https://app.nocodb.com')
  const path = u.pathname.split('/'),
    table = path[4],
    rows = tables[table]
  expect(rows).toBeDefined()
  if (fault) {
    const result = fault(url, method)
    if (result) return result
  }
  if (path[5] === 'links') {
    expect(method).toBe('POST')
    const record = rows.find((r) => r.Id === Number(path[8]))!
    record[path[6] === LINK_SCHOOL ? 'etablissements_id' : 'cohortes_id'] = body[0].Id
    return Response.json(true)
  }
  if (method === 'POST') {
    const row = { Id: table === JOURNAL ? rows.length + 1 : nextId++, ...body }
    rows.push(row)
    return Response.json({ Id: row.Id })
  }
  if (method === 'PATCH') {
    Object.assign(
      rows.find((r) => r.Id === body.Id)!,
      body,
    )
    return Response.json({ Id: body.Id })
  }
  expect(method).toBe('GET')
  if (path[6]) return Response.json(rows.find((r) => r.Id === Number(path[6])))
  const where = u.searchParams.get('where') ?? ''
  let list = rows
  const key = /\(cle_reponse,eq,([a-f0-9]+)\)/.exec(where)?.[1]
  const mail = /\(referent_email,eq,([^)]+)\)/.exec(where)?.[1]
  const school = /\(etablissements_id,eq,(\d+)\)/.exec(where)?.[1]
  const cohort = /\(cohortes_id,eq,(\d+)\)/.exec(where)?.[1]
  if (key) list = list.filter((r) => r.cle_reponse === key)
  if (mail)
    list = list.filter((r) =>
      ['referent_email', 'email_direction', 'email_institutionnel', 'email_logistique'].some(
        (f) => r[f] === mail,
      ),
    )
  if (school) list = list.filter((r) => r.etablissements_id === Number(school))
  if (cohort) list = list.filter((r) => r.cohortes_id === Number(cohort))
  const offset = Number(u.searchParams.get('offset') ?? 0)
  const size = where ? list.length || 1 : pageSize
  return Response.json({
    list: list.slice(offset, offset + size),
    pageInfo: { isLastPage: offset + size >= list.length },
  })
}) as typeof fetch

const config = (
  overrides: Partial<NonNullable<Source['personProjection']>> = {},
): NonNullable<Source['personProjection']> => ({
  family: 'candidature_etablissement',
  headerDigest: '',
  mapping: { timestamp: 'Horodateur', email: 'Email pro', name: 'Nom' },
  captureOnly: ['Adresse e-mail', 'Commentaire'],
  tables: { people: SCHOOLS, records: RECORDS },
  cohorts: [{ id: 2 }],
  fixedCohort: 2,
  businessFields: {
    version: 1,
    fields: [
      {
        field: 'besoin_partage',
        type: 'choice',
        header: 'Besoin',
        options: [{ source: 'Oui, clairement', value: 'Oui, clairement' }],
      },
    ],
  },
  createMissingSchool: {
    version: 1,
    columns: {
      type_etab: 'Type',
      adresse: 'Adresse',
      ville: 'Ville',
      cp: 'CP',
      region: 'Région',
      academie: 'Académie',
      referent_nom: 'Porteur',
      referent_fonction: 'Fonction',
      referent_telephone: 'Téléphone',
      apporteur_email: 'Email formateur',
    },
    cohortsTable: COHORTS,
    links: { school: LINK_SCHOOL, cohort: LINK_COHORT },
  },
  ...overrides,
})
let source: Source
async function configure(overrides: Partial<NonNullable<Source['personProjection']>> = {}) {
  const personProjection = {
    ...config(overrides),
    headerDigest: await digest(JSON.stringify(headers)),
  }
  source = {
    label: 'Candidature fictive',
    spreadsheetId: 'fictional_sheet_id_00001',
    sheetId: 0,
    firstRow: 2,
    projectionFirstRow: 2,
    personProjection,
  }
  env.SOURCES = JSON.stringify([source])
}
const snapshot = (rows: string[][]): PushSnapshot => ({
  version: 1,
  source: { spreadsheetId: source.spreadsheetId, sheetId: 0 },
  headers,
  rows,
})
async function poll(rows: string[][] = [answer()]) {
  let queries = 0
  const before = calls.length
  const result = await run(
    { ...env, STATE: db(() => queries++) },
    {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
      },
      fetch: fakeFetch,
    },
    snapshot(rows),
  )
  queryCounts.push(queries)
  // Free-plan ceilings, counted at the real boundaries.
  expect(queries).toBeLessThanOrEqual(48)
  expect(calls.length - before).toBeLessThanOrEqual(48)
  return result
}
const posts = (table: string) =>
  calls.filter((c) => c.method === 'POST' && c.url.includes(`/tables/${table}/records`))
const journal = () => tables[JOURNAL]
const receipts = () =>
  sql.query('SELECT * FROM form_submissions').all() as Record<string, unknown>[]

beforeEach(async () => {
  sql = new Database(':memory:')
  sql.exec(
    readFileSync(new URL('../workers/google-transition/schema.sql', import.meta.url), 'utf8'),
  )
  sql.exec(
    readFileSync(new URL('../migrations/0001_form_submissions.sql', import.meta.url), 'utf8'),
  )
  clock = Date.parse('2026-12-10T13:00:00Z')
  tables = {
    [JOURNAL]: [],
    [SCHOOLS]: [
      {
        Id: 21,
        nom: "Jeanne d'Arc",
        cp: '76044',
        ville: 'Rouen',
        referent_email: 'a@example.invalid',
      },
      {
        Id: 30,
        nom: 'Lycée du Parc',
        cp: 1234,
        ville: 'Villefictive',
        referent_email: 'b@example.invalid',
      },
    ],
    [RECORDS]: [
      {
        Id: 7,
        etablissements_id: 30,
        cohortes_id: 2,
        fusionne_vers: null,
        statut: 'Établissement engagé',
      },
    ],
    [COHORTS]: [
      { Id: 1, active: false },
      { Id: 2, active: true },
    ],
  }
  calls = []
  fault = null
  pageSize = 1 // NocoDB may clamp pages: the inventory must still be complete
  nextId = 100
  queryCounts = []
  env = {
    STATE: db(),
    NOCODB_TOKEN: 'fake-token',
    JOURNAL_TABLE: JOURNAL,
    SOURCES: '[]',
    ENABLED: 'true',
    INPUT_MODE: 'push',
    PROJECTION_ENABLED: 'true',
    PROJECTION_START_AT: '2026-09-29T17:09:28Z',
    RUN_SECRET: 'fictional-run-secret-over-32-characters',
  }
  await configure()
})
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('a new school is created once with its application at the initial status, linked, verified and journaled', async () => {
  for (let i = 0; i < 4; i++) {
    await poll()
    clock += 120000
  }
  expect(posts(SCHOOLS)).toHaveLength(1)
  expect(posts(RECORDS)).toHaveLength(1)
  const school = tables[SCHOOLS].at(-1)!,
    record = tables[RECORDS].at(-1)!
  expect(school).toEqual({
    Id: 100,
    nom: 'Collège des Tilleuls',
    referent_email: 'direction@tilleuls.example.invalid',
    type_etab: 'Collège',
    adresse: '1 rue Imaginaire',
    ville: 'Villefictive',
    cp: '01234',
    region: 'Bretagne',
    academie: 'Rennes',
    referent_nom: 'Dominique Exemple',
    referent_fonction: "Chef d'établissement",
  })
  expect(record).toEqual({
    Id: 101,
    besoin_partage: 'Oui, clairement',
    statut: 'Candidature reçue',
    date_candidature: '2026-12-03',
    apporteur_email: 'formation@example.invalid',
    etablissements_id: 100,
    cohortes_id: 2,
  })
  expect(journal()).toHaveLength(1)
  expect(journal()[0].statut_reprise).toBe('Repris dans le dossier')
  const detail = String(journal()[0].detail_reprise)
  expect(detail).toContain('"state":"integrated"')
  expect(detail).toContain(`{"table":"${RECORDS}","id":101,`)
  expect(detail).toContain(`{"table":"${SCHOOLS}","id":100,`)
  // The source answer itself is kept whole in the journal.
  expect(JSON.parse(String(journal()[0].reponses))).toHaveLength(headers.length)
  expect(receipts()).toEqual([
    expect.objectContaining({ state: 'complete', parent_id: 100, record_id: 101, cohort_id: 2 }),
  ])
})

test('the public form then recognises the same school under another spelling and writes nothing', async () => {
  await poll()
  const identity = { nom: '  COLLEGE des  tilleuls ', cp: '1234', ville: 'villefictive' }
  expect(receipts()[0].submission_key).toBe(await schoolReceiptKey(identity, 2))
  const remote: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    remote.push(`${init.method ?? 'GET'} ${String(input)}`)
    expect(String(input)).toContain(`/tables/${NC.tables.cohortes}/records`)
    return Response.json({ list: [{ Id: 2, active: true }], pageInfo: { isLastPage: true } })
  }) as typeof fetch
  const result = await enregistrerCandidature({
    db: db(),
    token: 'fake-token',
    kind: 'etablissement',
    identity,
    application: { statut: 'Candidature reçue' },
  })
  expect(result).toEqual({ duplicate: true })
  expect(remote.every((call) => call.startsWith('GET '))).toBe(true)
})

test('answers kept raw leave the journal line to be read, but the dossier is created', async () => {
  await poll([answer({ Commentaire: 'Une précision libre' })])
  expect(posts(SCHOOLS)).toHaveLength(1)
  expect(journal()[0].statut_reprise).toBe('À rapprocher')
  expect(String(journal()[0].detail_reprise)).toContain('"state":"partial"')
})

for (const [label, known, code] of [
  [
    'same name, postcode and town under another contact',
    { nom: 'collège des tilleuls', cp: 1234, ville: 'VILLEFICTIVE' },
    'school_already_known',
  ],
  [
    'two letters apart in the same town',
    { nom: 'Colège des Tileuls', cp: '99999', ville: 'Villefictive' },
    'school_near_duplicate',
  ],
  [
    'a shorter name contained in the new one, same postcode',
    { nom: 'Tilleuls', cp: '01234', ville: 'Autreville' },
    'school_near_duplicate',
  ],
] as const)
  test(`no creation when a school is already known: ${label}`, async () => {
    tables[SCHOOLS].push({ Id: 40, ...known, referent_email: 'autre@example.invalid' })
    for (let i = 0; i < 3; i++) await poll()
    expect(posts(SCHOOLS)).toHaveLength(0)
    expect(posts(RECORDS)).toHaveLength(0)
    expect(receipts()).toHaveLength(0)
    expect(journal()[0].statut_reprise).toBe('À rapprocher')
    expect(String(journal()[0].detail_reprise)).toContain(code)
  })

test('the same name in another town and postcode is another school', async () => {
  tables[SCHOOLS].push({ Id: 40, nom: 'Collège des Tilleuls', cp: '75001', ville: 'Paris' })
  expect(
    nearSchool(
      { nom: "Jeanne d'Arc", cp: '76044', ville: 'Rouen' },
      { nom: "Collège sainte Jeanne d'Arc", cp: '37000', ville: 'Tours' },
    ),
  ).toBe(false)
  await poll()
  expect(posts(SCHOOLS)).toHaveLength(1)
})

test('a requester already attached to a school under another name is never turned into a new school', async () => {
  tables[SCHOOLS][1].referent_email = 'direction@tilleuls.example.invalid'
  for (let i = 0; i < 3; i++) await poll()
  expect(posts(SCHOOLS)).toHaveLength(0)
  expect(String(journal()[0].detail_reprise)).toContain('identity_conflict')
})

for (const [label, overrides] of [
  ['a region outside the published list', { Région: 'Bretagne Sud' }],
  ['a missing address', { Adresse: '' }],
  ['an impossible postcode', { CP: 'non communiqué' }],
] as const)
  test(`no creation with ${label}`, async () => {
    await poll([answer(overrides)])
    expect(posts(SCHOOLS)).toHaveLength(0)
    expect(String(journal()[0].detail_reprise)).toContain('school_value_invalid')
  })

test('no creation unless the audited cohort is the single active one', async () => {
  tables[COHORTS][0].active = true
  await poll()
  expect(posts(SCHOOLS)).toHaveLength(0)
  expect(String(journal()[0].detail_reprise)).toContain('cohort_unresolved')
})

for (const state of ['processing', 'review'] as const)
  test(`a ${state} reservation of the public form is respected`, async () => {
    const key = await schoolReceiptKey(
      { nom: 'Collège des Tilleuls', cp: '01234', ville: 'Villefictive' },
      2,
    )
    sql
      .query(
        "INSERT INTO form_submissions(submission_key,form_type,cohort_id,state,phase) VALUES(?,'etablissement',2,?,'creating_identity')",
      )
      .run(key, state)
    for (let i = 0; i < 3; i++) await poll()
    expect(posts(SCHOOLS)).toHaveLength(0)
    expect(String(journal()[0].detail_reprise)).toContain('school_claim_pending')
    expect(receipts()[0]).toMatchObject({ state, phase: 'creating_identity' })
  })

test('an unreconciled historical receipt of the cohort blocks creation, as it does on the public form', async () => {
  sql
    .query(
      "INSERT INTO form_submissions(submission_key,form_type,cohort_id,state,phase) VALUES('a1b2','etablissement',2,'review','creating_identity')",
    )
    .run()
  await poll()
  expect(posts(SCHOOLS)).toHaveLength(0)
  expect(String(journal()[0].detail_reprise)).toContain('school_receipt_pending')
})

test('a failure after the school exists is never replayed and stays visible with both identifiers', async () => {
  fault = (url, method) => {
    if (method === 'POST' && url.includes(`/links/${LINK_COHORT}/`)) throw new Error('network_lost')
  }
  await poll()
  fault = null
  for (let i = 0; i < 4; i++) {
    clock += 3600000
    await poll()
  }
  expect(posts(SCHOOLS)).toHaveLength(1)
  expect(posts(RECORDS)).toHaveLength(1)
  expect(journal()[0].statut_reprise).toBe('À rapprocher')
  expect(String(journal()[0].detail_reprise)).toContain('business_write_uncertain')
  expect(receipts()).toEqual([
    expect.objectContaining({ state: 'review', parent_id: 100, record_id: 101 }),
  ])
})

test('a lost answer to the school creation never creates a second school', async () => {
  let once = true
  fault = (url, method) => {
    if (once && method === 'POST' && url.includes(`/tables/${SCHOOLS}/records`)) {
      once = false
      tables[SCHOOLS].push({ Id: nextId++, ...(calls.at(-1)!.body as object) })
      throw new Error('lost_create_response')
    }
  }
  for (let i = 0; i < 4; i++) {
    await poll()
    clock += 3600000
  }
  expect(posts(SCHOOLS)).toHaveLength(1)
  expect(posts(RECORDS)).toHaveLength(0)
  expect(String(journal()[0].detail_reprise)).toContain('business_write_uncertain')
  expect(receipts()[0]).toMatchObject({ state: 'review' })
})

test('an explicit refusal of the first write is retried later and creates exactly one school', async () => {
  let refusals = 3
  fault = (url, method) => {
    if (refusals && method === 'POST' && url.includes(`/tables/${SCHOOLS}/records`)) {
      refusals--
      return new Response('', { status: 429, headers: { 'retry-after': '1' } })
    }
  }
  await poll()
  expect(tables[SCHOOLS]).toHaveLength(2)
  for (let i = 0; i < 3; i++) {
    clock += 3600000
    await poll()
  }
  expect(tables[SCHOOLS]).toHaveLength(3)
  expect(posts(RECORDS)).toHaveLength(1)
  expect(journal()[0].statut_reprise).toBe('Repris dans le dossier')
  expect(receipts()[0]).toMatchObject({ state: 'complete', parent_id: 100, record_id: 101 })
})

test('a second answer for the same school does not create a second school or application', async () => {
  const second = answer({
    Horodateur: '04/12/2026 09:00:00',
    'Email pro': 'autre@tilleuls.example.invalid',
  })
  for (let i = 0; i < 4; i++) {
    await poll([answer(), second])
    clock += 120000
  }
  expect(posts(SCHOOLS)).toHaveLength(1)
  expect(posts(RECORDS)).toHaveLength(1)
  expect(journal()).toHaveLength(2)
  expect(String(journal()[1].detail_reprise)).toContain('school_already_known')
})

test('answers older than the audited first row are kept but never turned into dossiers', async () => {
  source.projectionFirstRow = 3
  env.SOURCES = JSON.stringify([source])
  for (let i = 0; i < 3; i++) await poll()
  expect(posts(SCHOOLS)).toHaveLength(0)
  expect(journal()).toHaveLength(1)
  expect(journal()[0].statut_reprise).toBe('À rapprocher')
})

test('creation is opt-in, school applications only, and needs one audited cohort', async () => {
  const valid = { ...config(), headerDigest: 'a'.repeat(64) }
  const sources = (personProjection: unknown) => JSON.stringify([{ ...source, personProjection }])
  expect(() => validateSources(sources(valid))).not.toThrow()
  for (const broken of [
    { ...valid, family: 'bilan_etablissement' },
    {
      ...valid,
      createMissingSchool: {
        ...valid.createMissingSchool!,
        links: { school: LINK_SCHOOL, cohort: LINK_SCHOOL },
      },
    },
    {
      ...valid,
      createMissingSchool: { ...valid.createMissingSchool!, columns: { ville: 'Ville' } },
    },
    {
      ...valid,
      createMissingSchool: { ...valid.createMissingSchool!, statut: 'Candidature acceptée' },
    },
  ])
    expect(() => validateSources(sources(broken))).toThrow()
})

test('the accepted choices are exactly those of the public form', () => {
  const form = readFileSync(
    new URL('../src/pages/api/candidature-etablissement.ts', import.meta.url),
    'utf8',
  )
  for (const [field, values] of Object.entries(SCHOOL_CHOICES)) {
    const line = form.split('\n').find((l) => l.trim().startsWith(`${field}: [`))!
    const listed = [...line.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map(
      (m) => m[1] ?? m[2],
    )
    expect(listed).toEqual([...values!])
  }
})

test('choices stored exactly as published may be declared in short form, with the same checks', async () => {
  const besoin = (options: unknown[]) => ({
    version: 1 as const,
    fields: [{ field: 'besoin_partage', type: 'choice' as const, header: 'Besoin', options }],
  })
  await configure({ businessFields: besoin(['Oui, clairement', 'Je ne sais pas']) as never })
  await poll()
  expect(tables[RECORDS].at(-1)).toMatchObject({
    besoin_partage: 'Oui, clairement',
    statut: 'Candidature reçue',
  })
  for (const options of [
    ['Peut-être'],
    [' Oui, clairement'],
    ['Oui, clairement', 'Oui, clairement'],
    ['Oui, clairement', { source: 'Oui, clairement', value: 'Je ne sais pas' }],
  ])
    expect(() =>
      validateApplicationFields('candidature_etablissement', besoin(options) as never),
    ).toThrow()
  const several = prepareGoogleApplication(
    'candidature_etablissement',
    {
      version: 1,
      fields: [
        {
          field: 'enjeux',
          type: 'multiChoice',
          header: 'Enjeux',
          separator: ', ',
          options: ['Usages numériques', { source: 'Autre chose', value: 'Autre' }],
        },
      ],
    },
    () => 'Usages numériques, Autre chose',
  )(
    {
      family: 'candidature_etablissement',
      table: RECORDS,
      id: 1,
      before: {},
      after: {},
      guard: [],
      remaining: false,
      linkOnly: true,
    },
    {},
    '2026-12-03',
  )
  expect(several).toMatchObject({
    state: 'planned',
    plan: { after: { enjeux: 'Usages numériques,Autre' } },
  })
})

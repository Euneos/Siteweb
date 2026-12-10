import { sameSchool, schoolParts, schoolReceiptKey } from './candidature-store'
import { validHeader } from './google-form-application'
import type { SheetHeader } from './google-form-sheet'
import type { PersonOutcome, PersonPlan, PersonRead } from './google-form-person'

type Fields = Record<string, unknown>
type Row = Fields & { Id: number }

/** Columns of the Google application that describe the school itself. They are
 * the same fields the public form (api/candidature-etablissement) writes. */
export const SCHOOL_COLUMNS = [
  'type_etab',
  'adresse',
  'ville',
  'cp',
  'region',
  'academie',
  'referent_nom',
  'referent_fonction',
  'referent_telephone',
  'apporteur_email',
] as const
type SchoolColumn = (typeof SCHOOL_COLUMNS)[number]
const REQUIRED: readonly SchoolColumn[] = [
  'type_etab',
  'adresse',
  'ville',
  'cp',
  'region',
  'academie',
  'referent_nom',
  'referent_fonction',
]
/** Exact choices of the public form. A different answer is left to a person. */
export const SCHOOL_CHOICES: Readonly<Partial<Record<SchoolColumn, readonly string[]>>> = {
  type_etab: [
    'École primaire',
    'Collège',
    'Lycée général et technologique',
    'Lycée professionnel',
    'Autre',
  ],
  region: [
    'Auvergne-Rhône-Alpes',
    'Bourgogne-Franche-Comté',
    'Bretagne',
    'Centre-Val de Loire',
    'Corse',
    'Grand Est',
    'Guadeloupe',
    'Guyane',
    'Hauts-de-France',
    'Île-de-France',
    'La Réunion',
    'Martinique',
    'Mayotte',
    'Normandie',
    'Nouvelle-Aquitaine',
    'Occitanie',
    'Pays de la Loire',
    "Provence-Alpes-Côte d'Azur",
  ],
  referent_fonction: [
    "Chef d'établissement",
    'Direction adjointe',
    'CPE',
    'Enseignant·e',
    'Enseignant·e référent·e',
    'Personnel éducatif / vie scolaire',
    'Personnel médico-social',
    'Autre',
  ],
}
/** The only status a new application may receive. Never derived from answers. */
export const NEW_SCHOOL_STATUS = 'Candidature reçue'

export type SchoolCreationConfig = {
  version: 1
  columns: Partial<Record<SchoolColumn, SheetHeader>>
  cohortsTable: string
  links: { school: string; cohort: string }
}
export type SchoolPlan = {
  table: string
  id: number
  fields: Fields
  cohortId: number
  links: { school: string; cohort: string }
}

const id = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const empty = (v: unknown) => v === null || v === undefined || v === ''
const plain = (v: unknown): v is Record<string, unknown> =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v))
const exactKeys = (value: object, keys: string[]) =>
  Object.keys(value).length === keys.length && Object.keys(value).every((k) => keys.includes(k))
const review = (code: string): PersonOutcome => ({ state: 'review', code })

export function validateSchoolCreation(
  family: string,
  fixedCohort: unknown,
  config?: SchoolCreationConfig,
) {
  if (config === undefined) return
  if (
    family !== 'candidature_etablissement' ||
    // A creation needs one audited cohort, never a year guessed from an answer.
    !id(fixedCohort) ||
    !plain(config) ||
    !exactKeys(config, ['version', 'columns', 'cohortsTable', 'links']) ||
    config.version !== 1 ||
    !plain(config.columns) ||
    Object.keys(config.columns).some((k) => !SCHOOL_COLUMNS.includes(k as SchoolColumn)) ||
    REQUIRED.some((k) => config.columns[k] === undefined) ||
    Object.values(config.columns).some((h) => !validHeader(h)) ||
    typeof config.cohortsTable !== 'string' ||
    !/^[a-z0-9]{10,30}$/.test(config.cohortsTable) ||
    !plain(config.links) ||
    !exactKeys(config.links, ['school', 'cohort']) ||
    ![config.links.school, config.links.cohort].every(
      (v) => typeof v === 'string' && /^[a-z0-9]{10,30}$/.test(v),
    ) ||
    config.links.school === config.links.cohort
  )
    throw new Error('person_school_configuration_invalid')
}

const compact = (name: unknown) => schoolParts({ nom: name })[0].replace(/[^a-z0-9]/g, '')
/** Bounded edit distance: anything above `max` is reported as max + 1. */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      best = Math.min(best, current[j])
    }
    if (best > max) return max + 1
    previous = current
  }
  return previous[b.length]
}
/** A school already known under a slightly different spelling in the same town
 * or postcode. Two letters of tolerance is the team's own reconciliation rule;
 * a name contained in the other one ("Jeanne d'Arc" / "Collège Jeanne d'Arc")
 * is treated the same way. The decision then belongs to a person. */
export function nearSchool(known: Fields, candidate: Fields) {
  const [, knownCp, knownCity] = schoolParts(known),
    [, cp, city] = schoolParts(candidate)
  if (!((knownCp && knownCp === cp) || (knownCity && knownCity === city))) return false
  const a = compact(known.nom),
    b = compact(candidate.nom)
  if (!a || !b) return false
  if (distance(a, b, 2) <= 2) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length >= 5 && long.includes(short)
}

async function inventory(
  table: string,
  read: PersonRead,
  fields = 'Id,nom,cp,ville',
): Promise<Row[] | null> {
  const rows: Row[] = [],
    ids = new Set<number>()
  // NocoDB may clamp the page size: advance by what was actually returned.
  for (let page = 0; page < 10; page++) {
    const result = (await read(
      `tables/${table}/records?fields=${encodeURIComponent(fields)}&limit=200&offset=${rows.length}`,
    )) as { list?: Row[]; pageInfo?: { isLastPage?: boolean } }
    if (!Array.isArray(result?.list)) return null
    for (const row of result.list) {
      if (!row || !id(row.Id) || ids.has(row.Id)) return null
      ids.add(row.Id)
      rows.push(row)
    }
    if (result.pageInfo?.isLastPage === true) return rows
    if (!result.list.length) return null
  }
  return null
}

/** Read-only planning of a brand-new school and its application. Called only
 * when no school carries the requester's email. Anything that could be an
 * existing school under another spelling or contact stays for a person. */
export async function planGoogleSchool(input: {
  family: PersonPlan['family']
  config: SchoolCreationConfig
  tables: { people: string; records: string }
  cohortId: number
  name: string
  email: string
  values: Partial<Record<SchoolColumn, string>>
  sourceDate: string
  application: (base: PersonPlan, row: Fields, sourceDate: string) => PersonOutcome
  remaining: boolean
  read: PersonRead
}): Promise<PersonOutcome> {
  const { config, tables, cohortId, values, read } = input
  const text = (key: SchoolColumn) => (values[key] ?? '').trim().replace(/\s+/g, ' ')
  const name = input.name.trim().replace(/\s+/g, ' ')
  const bounded = (value: string, max: number) =>
    value.length <= max && !/[\u0000-\u001f\u007f]/.test(value)
  if (
    !bounded(name, 300) ||
    REQUIRED.some((key) => !text(key)) ||
    SCHOOL_COLUMNS.some((key) => !bounded(text(key), key === 'adresse' ? 1000 : 300)) ||
    !/^[0-9A-Za-z][0-9A-Za-z -]{1,9}$/.test(text('cp')) ||
    Object.entries(SCHOOL_CHOICES).some(
      ([key, choices]) =>
        text(key as SchoolColumn) && !choices!.includes(text(key as SchoolColumn)),
    )
  )
    return review('school_value_invalid')

  const cohorts = await inventory(config.cohortsTable, read, 'Id,active')
  const active = cohorts?.filter((c) => c.active === true || c.active === 1)
  if (active?.length !== 1 || active[0].Id !== cohortId) return review('cohort_unresolved')

  const fields: Fields = { nom: name, referent_email: input.email }
  for (const key of SCHOOL_COLUMNS)
    if (key !== 'apporteur_email' && text(key)) fields[key] = text(key)
  const schools = await inventory(tables.people, read)
  if (!schools) return review('school_inventory_incomplete')
  if (schools.some((row) => sameSchool(row, fields))) return review('school_already_known')
  if (schools.some((row) => nearSchool(row, fields))) return review('school_near_duplicate')

  const prepared = input.application(
    {
      family: input.family,
      table: tables.records,
      id: 0,
      before: {},
      after: {},
      guard: [],
      remaining: input.remaining,
      linkOnly: true,
    },
    {},
    input.sourceDate,
  )
  if (prepared.state === 'review') return prepared
  let remaining = prepared.plan.remaining
  const after: Fields = {
    ...prepared.plan.after,
    statut: NEW_SCHOOL_STATUS,
    date_candidature: input.sourceDate,
  }
  const referrer = text('apporteur_email').toLowerCase()
  if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(referrer)) after.apporteur_email = referrer
  else if (referrer) remaining = true
  return {
    state: 'planned',
    plan: {
      family: input.family,
      table: tables.records,
      id: 0,
      before: {},
      after,
      guard: [],
      remaining,
      create: { key: await schoolReceiptKey(fields, cohortId) },
      school: { table: tables.people, id: 0, fields, cohortId, links: config.links },
    },
  }
}

/** 'after' only when exactly this school exists once, with exactly one active
 * application in the audited cohort at the initial status and source date.
 * 'before' only when no such school exists and nothing was recorded. */
export async function checkGoogleSchoolPlan(
  plan: PersonPlan,
  read: PersonRead,
): Promise<'before' | 'after' | 'conflict'> {
  const school = plan.school!
  const schools = await inventory(school.table, read)
  if (!schools) return 'conflict'
  const matches = schools.filter((row) => sameSchool(row, school.fields))
  if (!matches.length) return school.id === 0 && plan.id === 0 ? 'before' : 'conflict'
  if (matches.length > 1 || (school.id !== 0 && school.id !== matches[0].Id)) return 'conflict'
  const records = (await read(
    `tables/${plan.table}/records?where=${encodeURIComponent(`(etablissements_id,eq,${matches[0].Id})`)}&limit=100`,
  )) as { list?: Row[]; pageInfo?: { isLastPage?: boolean } }
  if (!Array.isArray(records?.list) || records.pageInfo?.isLastPage !== true) return 'conflict'
  const live = records.list.filter((r) => empty(r.fusionne_vers))
  if (
    live.length !== 1 ||
    !id(live[0].Id) ||
    (plan.id !== 0 && plan.id !== live[0].Id) ||
    live[0].etablissements_id !== matches[0].Id ||
    live[0].cohortes_id !== school.cohortId ||
    live[0].statut !== plan.after.statut ||
    String(live[0].date_candidature ?? '').slice(0, 10) !== plan.after.date_candidature
  )
    return 'conflict'
  school.id = matches[0].Id
  plan.id = live[0].Id
  return 'after'
}

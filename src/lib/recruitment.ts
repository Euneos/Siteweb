import { WorkspaceError, type WorkspaceDatabase } from './internal-workspace'

export const recruitmentStatuses = ['À contacter', 'À rappeler', 'Brochure à envoyer', 'En attente de retour', 'Intéressé', 'Non intéressé'] as const
export const recruitmentCampaignStatuses = [
  { value: 'to_contact', label: 'À contacter', color: 'yellow' },
  { value: 'in_progress', label: 'En cours', color: 'orange' },
  { value: 'abandoned', label: 'Abandon', color: 'red' },
  { value: '', label: '', color: 'unverified' },
] as const
// Explicit priorities requested by Charlotte, not inferred interest or acceptance.
// Presentation only: no campaign decision or historical field is rewritten.
const recruitmentPriorityIds = ['PROS-0006', 'PROS-0004']
export const recruitmentDisplayStatuses = [
  { value: 'priority', label: 'Contact prioritaire', color: 'green' },
  recruitmentCampaignStatuses[1],
  recruitmentCampaignStatuses[0],
  recruitmentCampaignStatuses[2],
] as const
export const recruitmentSteps = [
  { field: 'first_email', label: '1er email envoyé' },
  { field: 'first_call', label: '1er appel effectué' },
  { field: 'recall_requested', label: 'Rappel demandé' },
  { field: 'second_email', label: '2e email envoyé' },
  { field: 'first_follow_up', label: '1re relance effectuée' },
] as const
export const recruitmentProgressFields = [...recruitmentSteps.map(s => s.field), 'campaign_status'] as const
export const recruitmentFields = ['establishment', 'city', 'origin', 'contact', 'email', 'address_type', 'phone', 'sent_on', 'response', 'status', 'last_contact_on', 'call_report', 'next_action', 'follow_up_on', 'notes', 'vigilance', 'source', ...recruitmentProgressFields] as const
export type RecruitmentData = Record<typeof recruitmentFields[number], string>
export type RecruitmentContact = RecruitmentData & { id: string; version: number; updated_at: string; updated_by: string }
export function recruitmentId(value: unknown): string {
  if (typeof value !== 'string' || !/^PROS-\d{4,8}$/.test(value))
    throw new WorkspaceError(400, 'Identifiant de prospection invalide.')
  return value
}
export function parseRecruitment(input: unknown): RecruitmentData {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new WorkspaceError(400, 'Fiche invalide.')
  const x = input as Record<string, unknown>
  const data = {} as RecruitmentData
  for (const field of recruitmentFields) {
    // Older manifests have no progress fields. Never infer a completed step.
    if (recruitmentProgressFields.some(f => f === field) && x[field] === undefined) { data[field] = ''; continue }
    const max = ['notes', 'vigilance', 'call_report'].includes(field) ? 6000 : 1000
    if (typeof x[field] !== 'string' || (x[field] as string).length > max)
      throw new WorkspaceError(400, `Champ absent ou trop long : ${field}.`)
    data[field] = (x[field] as string).trim()
  }
  if (!data.establishment || !data.source || !recruitmentStatuses.includes(data.status as typeof recruitmentStatuses[number]))
    throw new WorkspaceError(400, 'Établissement, source ou suivi invalide.')
  if (!recruitmentCampaignStatuses.some(c => c.value === data.campaign_status))
    throw new WorkspaceError(400, 'Statut de prospection invalide.')
  if (recruitmentSteps.some(s => !['', 'yes', 'no'].includes(data[s.field])))
    throw new WorkspaceError(400, 'Étape de prospection invalide.')
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
    throw new WorkspaceError(400, 'Adresse e-mail invalide.')
  for (const field of ['sent_on', 'last_contact_on', 'follow_up_on'] as const) {
    const value = data[field]
    if (value && (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value))
      throw new WorkspaceError(400, 'Date invalide.')
  }
  return data
}
export async function listRecruitment(db: WorkspaceDatabase) {
  return (await db.prepare(`SELECT * FROM recruitment_contacts ORDER BY COALESCE(NULLIF(last_contact_on,''),NULLIF(sent_on,''),'9999-12-31'), id`).bind().all<RecruitmentContact>()).results
}
export async function readRecruitment(db: WorkspaceDatabase, id: string) {
  return db.prepare('SELECT * FROM recruitment_contacts WHERE id=?').bind(recruitmentId(id)).first<RecruitmentContact>()
}
export async function saveRecruitment(db: WorkspaceDatabase, id: string, input: unknown, version: unknown, actor: string) {
  recruitmentId(id)
  if (!Number.isSafeInteger(version) || (version as number) < 1)
    throw new WorkspaceError(400, 'Version invalide.')
  // An old page still open during deployment must not erase any new progress field.
  const current = input && typeof input === 'object' && !Array.isArray(input) && recruitmentProgressFields.some(f => !(f in input))
    ? await readRecruitment(db, id) : null
  const preserved = current ? Object.fromEntries(recruitmentProgressFields.map(f => [f, current[f]])) : {}
  const data = parseRecruitment(current ? { ...preserved, ...input as object } : input)
  const result = await db.prepare(`UPDATE recruitment_contacts SET ${recruitmentFields.map(f => `${f}=?`).join(',')}, version=version+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_by=? WHERE id=? AND version=?`)
    .bind(...recruitmentFields.map(f => data[f]), actor, id, version as number).run()
  if (result.meta.changes !== 1) throw new WorkspaceError(409, 'Cette fiche a changé. Rechargez avant de modifier à nouveau.')
  const saved = await readRecruitment(db, id)
  if (!saved || saved.version !== (version as number) + 1 || recruitmentFields.some(f => saved[f] !== data[f]))
    throw new WorkspaceError(503, 'Enregistrement non confirmé. Ne répétez pas : rechargez la fiche.')
  return saved
}
export function recruitmentStopped(c: Pick<RecruitmentContact, 'campaign_status' | 'status'>) {
  return c.campaign_status === 'abandoned' || c.status === 'Non intéressé'
}
export function recruitmentNextAction(c: RecruitmentContact) {
  if (recruitmentStopped(c)) return 'Ne plus solliciter'
  // Keep the team's precise instructions, not the generic placeholder from import.
  if (c.next_action && !['Attendre / vérifier la réponse', 'Prochaine action à préciser', 'À préciser'].includes(c.next_action.trim()))
    return c.next_action
  if (c.recall_requested === 'yes') return 'Rappeler l’établissement'
  if (c.second_email === 'yes') {
    if (c.first_follow_up === 'yes') return 'Attendre la réponse à la relance'
    if (c.first_follow_up === 'no') return 'Faire la 1re relance'
    return 'Prévoir la 1re relance'
  }
  if (c.first_call === 'yes') {
    if (c.second_email === 'no') return 'Envoyer le 2e email'
    return 'Reprendre contact pour la suite'
  }
  if (c.first_email === 'yes') return 'Appeler l’établissement'
  if (c.first_email === 'no') return 'Envoyer le 1er email'
  return 'Prendre contact'
}
/** Presentation only: an action recommendation is never proof a step did/didn't occur. */
export function recruitmentDisplayStatus(c: RecruitmentContact) {
  const value = recruitmentStopped(c) ? 'abandoned'
    : recruitmentPriorityIds.includes(c.id) ? 'priority'
    : c.campaign_status || (
      [c.recall_requested, c.second_email, c.first_follow_up].includes('yes')
        || (c.first_call === 'yes' && ['Brochure à envoyer', 'En attente de retour', 'Intéressé'].includes(c.status))
        ? 'in_progress' : 'to_contact'
     )
  return recruitmentDisplayStatuses.find(s => s.value === value)!
}
export function sortRecruitmentActions(contacts: RecruitmentContact[]) {
  const date = (c: RecruitmentContact) => c.follow_up_on || c.last_contact_on || c.sent_on || '9999-12-31'
  const rank = (c: RecruitmentContact) => {
    const status = recruitmentDisplayStatus(c).value
    if (status === 'priority') return 0
    if (status === 'in_progress') return c.second_email === 'yes' || c.status === 'En attente de retour' ? 1 : 2
    if (status === 'abandoned') return 5
    return c.first_email === 'yes' ? 3 : 4
  }
  return [...contacts].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 0 ? recruitmentPriorityIds.indexOf(a.id) - recruitmentPriorityIds.indexOf(b.id) : 0)
    || date(a).localeCompare(date(b)) || a.id.localeCompare(b.id))
}
/** Import additive only. Existing rows are never overwritten or silently merged. */
export async function importRecruitment(db: WorkspaceDatabase, input: unknown, actor: string) {
  const x = input as RecruitmentContact
  const id = recruitmentId(x?.id), data = parseRecruitment(input)
  const existing = await readRecruitment(db, id)
  if (existing) throw new WorkspaceError(409, `La fiche ${id} existe déjà : import arrêté, aucune réécriture.`)
  await db.prepare(`INSERT INTO recruitment_contacts (id,${recruitmentFields.join(',')},updated_by) VALUES (${Array(recruitmentFields.length + 2).fill('?').join(',')})`)
    .bind(id, ...recruitmentFields.map(f => data[f]), actor).run()
  const saved = await readRecruitment(db, id)
  if (!saved || recruitmentFields.some(f => saved[f] !== data[f]))
    throw new WorkspaceError(503, 'Import non confirmé. Ne pas répéter sans relecture.')
  return saved
}

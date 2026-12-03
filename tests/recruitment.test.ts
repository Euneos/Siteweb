import { test, expect } from 'bun:test'
import { Database } from 'bun:sqlite'
import { readFileSync } from 'node:fs'
import type { WorkspaceDatabase } from '../src/lib/internal-workspace'
import { recruitmentFields, recruitmentProgressFields, recruitmentCampaignStatuses, recruitmentStopped, recruitmentNextAction, recruitmentDisplayStatus, sortRecruitmentActions, parseRecruitment, recruitmentId, importRecruitment, listRecruitment, saveRecruitment, readRecruitment } from '../src/lib/recruitment'
function fixture() {
  const sql = new Database(':memory:')
  sql.exec(readFileSync('migrations/interne/0031_recruitment_campaign.sql', 'utf8'))
  sql.exec(readFileSync('migrations/interne/0032_recruitment_steps.sql', 'utf8'))
  const db: WorkspaceDatabase = {
    prepare(q) { return { bind(...v: any[]) { return {
      all: async <T>() => ({ results: sql.query(q).all(...v) as T[] }),
      first: async <T>() => sql.query(q).get(...v) as T | null,
      run: async () => ({ meta: { changes: sql.query(q).run(...v).changes } }),
    } } } },
    batch: async () => [],
  }
  return { sql, db }
}
export const exampleRecruitment = () => ({
  ...Object.fromEntries(recruitmentFields.map(f => [f, ''])),
  id: 'PROS-0001', establishment: 'Collège exemple', city: 'Toulouse',
  email: 'direction@example.test', sent_on: '2026-11-20',
  response: 'Non vérifiée', status: 'En attente de retour', source: 'Document exemple',
})
test('contact import is additive, read back, preserves separate contacts and sorts oldest first', async () => {
  const {db, sql} = fixture(), row = exampleRecruitment()
  await importRecruitment(db, row, 'charlotte@example.test')
  await importRecruitment(db, {...row,id:'PROS-0002', sent_on:'2026-11-01'}, 'charlotte@example.test')
  expect((await listRecruitment(db)).map(c => c.id)).toEqual(['PROS-0002','PROS-0001'])
  await expect(importRecruitment(db, {...row,notes:'Écraser'}, 'actor')).rejects.toMatchObject({status:409})
  expect((await readRecruitment(db, row.id))?.notes).toBe('')
  sql.close()
})
test('saves read back every field and reject stale updates', async () => {
  const {db,sql} = fixture(), row = exampleRecruitment()
  await importRecruitment(db,row,'actor')
  const changed = await saveRecruitment(db,row.id,{...row,status:'À rappeler',call_report:'Appel sans date : rappeler le lendemain matin.'},1,'actor')
  expect(changed?.version).toBe(2)
  expect(changed?.last_contact_on).toBe('')
  await expect(saveRecruitment(db,row.id,row,1,'actor')).rejects.toMatchObject({status:409})
  expect((await readRecruitment(db,row.id))?.status).toBe('À rappeler')
  sql.close()
})
test('invalid dates, email, status, text, identity and versions cannot be written', async () => {
  const row=exampleRecruitment()
  for(const changes of [{campaign_status:'inventé'},{first_email:'envoyé'},{recall_requested:'demain'},{sent_on:'2026-02-30'},{follow_up_on:'demain'},{email:'pas un mail'},{status:'Établissement engagé'},{establishment:''},{source:''},{notes:'x'.repeat(6001)}])
    expect(()=>parseRecruitment({...row,...changes})).toThrow()
  expect(()=>recruitmentId('1 OR 1')).toThrow()
  const {db,sql}=fixture()
  await expect(saveRecruitment(db,row.id,row,undefined,'actor')).rejects.toMatchObject({status:400})
  sql.close()
})
test('additive migration preserves every existing field and leaves progress unverified', () => {
  const sql = new Database(':memory:')
  sql.exec(readFileSync('migrations/interne/0031_recruitment_campaign.sql', 'utf8'))
  sql.exec("INSERT INTO recruitment_contacts (id, establishment, status, call_report, source, updated_by) VALUES ('PROS-0001','Exemple','Non intéressé','Appel sans date, mauvais accueil','Test','actor')")
  const before = sql.query('SELECT * FROM recruitment_contacts').get() as Record<string, unknown>
  sql.exec(readFileSync('migrations/interne/0032_recruitment_steps.sql', 'utf8'))
  expect(sql.prepare('SELECT * FROM recruitment_contacts').get()).toEqual({...before, ...Object.fromEntries(recruitmentProgressFields.map(f=>[f,'']))})
  expect(() => sql.exec("UPDATE recruitment_contacts SET campaign_status='inventé'")).toThrow()
  expect(() => sql.exec("UPDATE recruitment_contacts SET recall_requested='demain'")).toThrow()
  sql.close()
})
test('progress saves and reads back without changing legacy follow-up; recall requires no date', async () => {
  const {db,sql} = fixture(), row = exampleRecruitment()
  await importRecruitment(db,row,'actor')
  let version = 1
  for (const group of recruitmentCampaignStatuses) {
    const saved = await saveRecruitment(db,row.id,{...row,campaign_status:group.value,first_email:'yes',first_call:'yes',recall_requested:'yes',second_email:'no',first_follow_up:'no'},version++,'actor')
    expect(saved?.campaign_status).toBe(group.value)
    expect(saved?.recall_requested).toBe('yes')
    expect(saved?.follow_up_on).toBe('')
    expect(saved?.status).toBe(row.status)
  }
  await saveRecruitment(db,row.id,{...row,campaign_status:'in_progress',first_call:'yes',recall_requested:'no'},version++,'actor')
  const legacy: Record<string, unknown> = {...row, notes:'Ancienne page'}
  for (const field of recruitmentProgressFields) delete legacy[field]
  const saved = await saveRecruitment(db,row.id,legacy,version,'actor')
  expect(saved?.campaign_status).toBe('in_progress')
  expect(saved?.first_call).toBe('yes')
  expect(saved?.recall_requested).toBe('no')
  sql.close()
})
test('both new and legacy refusals stop solicitation; oldest action first', () => {
  expect(recruitmentStopped({campaign_status:'abandoned', status:'À rappeler'})).toBe(true)
  expect(recruitmentStopped({campaign_status:'in_progress', status:'Non intéressé'})).toBe(true)
  expect(recruitmentStopped({campaign_status:'', status:'À rappeler'})).toBe(false)
  expect(recruitmentNextAction({...exampleRecruitment(),campaign_status:'abandoned',next_action:'Rappeler'} as any)).toBe('Ne plus solliciter')
  const rows = [
    {id:'PROS-0001', follow_up_on:'2026-12-03', last_contact_on:'',sent_on:''},
    {id:'PROS-0002', follow_up_on:'2026-11-25',last_contact_on:'',sent_on:''},
    {id:'PROS-0003', follow_up_on:'',last_contact_on:'',sent_on:''},
  ] as any
  expect(sortRecruitmentActions(rows).map(c=>c.id)).toEqual(['PROS-0002','PROS-0001','PROS-0003'])
})
test('explicit priorities, advanced contacts, emailed contacts, empty contacts, then refusals; no mutation', () => {
  const row = {...exampleRecruitment(), version:1} as any
  const rows = [
    {...row,id:'PROS-0001',status:'Non intéressé',first_email:'yes'},
    {...row,id:'PROS-0002',first_email:'yes',sent_on:'2026-11-15'},
    {...row,id:'PROS-0003',status:'À rappeler',first_email:'yes',first_call:'yes',sent_on:'2026-11-01'},
    {...row,id:'PROS-0004'},
    {...row,id:'PROS-0005',first_email:'yes',first_call:'yes',second_email:'yes'},
    {...row,id:'PROS-0006'},
    {...row,id:'PROS-0007',sent_on:''},
    {...row,id:'PROS-0008',campaign_status:'abandoned'},
    {...row,id:'PROS-0009',first_email:'yes',first_call:'yes',second_email:'yes',sent_on:'2026-11-01'},
  ]
  const before = JSON.stringify(rows)
  expect(sortRecruitmentActions(rows).map(c=>c.id)).toEqual([
    'PROS-0006','PROS-0004','PROS-0009','PROS-0005',
    'PROS-0003','PROS-0002','PROS-0007','PROS-0001','PROS-0008',
  ])
  expect(recruitmentDisplayStatus(rows[2]).color).toBe('yellow')
  expect(recruitmentDisplayStatus(rows[3]).color).toBe('green')
  expect(recruitmentDisplayStatus({...rows[3],status:'Non intéressé'}).color).toBe('red')
  expect(recruitmentDisplayStatus({...rows[5],campaign_status:'abandoned'}).color).toBe('red')
  expect(JSON.stringify(rows)).toBe(before)
  expect(sortRecruitmentActions([
    {...row,id:'PROS-0011',campaign_status:'in_progress',status:'À rappeler',recall_requested:'yes',sent_on:'2026-01-01'},
    {...row,id:'PROS-0013',campaign_status:'in_progress',second_email:'yes'},
  ]).map(c=>c.id)).toEqual(['PROS-0013','PROS-0011'])
})
test('recommended next action follows known steps, keeps precise team instructions and never rewrites data', () => {
  const base = {...exampleRecruitment(),next_action:'Attendre / vérifier la réponse'} as any
  const cases = [
    [{}, 'Prendre contact', 'to_contact'],
    [{first_email:'no'}, 'Envoyer le 1er email', 'to_contact'],
    [{first_email:'yes'}, 'Appeler l’établissement', 'to_contact'],
    [{first_email:'yes',first_call:'yes'}, 'Reprendre contact pour la suite', 'in_progress'],
    [{first_call:'yes',recall_requested:'yes'}, 'Rappeler l’établissement', 'in_progress'],
    [{first_call:'yes',second_email:'no'}, 'Envoyer le 2e email', 'in_progress'],
    [{second_email:'yes'}, 'Prévoir la 1re relance', 'in_progress'],
    [{second_email:'yes',first_follow_up:'no'}, 'Faire la 1re relance', 'in_progress'],
    [{second_email:'yes',first_follow_up:'yes'}, 'Attendre la réponse à la relance', 'in_progress'],
    [{campaign_status:'abandoned'}, 'Ne plus solliciter', 'abandoned'],
    [{status:'Non intéressé',first_email:'yes'}, 'Ne plus solliciter', 'abandoned'],
    [{first_email:'yes',campaign_status:'in_progress',next_action:'Attendre le retour de la CPE'}, 'Attendre le retour de la CPE', 'in_progress'],
  ] as const
  for (const [changes,action,status] of cases) {
    const row={...base,...changes}, before=JSON.stringify(row)
    expect(recruitmentNextAction(row)).toBe(action)
    expect(recruitmentDisplayStatus(row).value).toBe(status)
    expect(JSON.stringify(row)).toBe(before)
  }
})

export {}
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const search = document.querySelector<HTMLInputElement>('#recruitment-search')
const status = document.querySelector<HTMLSelectElement>('#recruitment-campaign-status')
const action = document.querySelector<HTMLSelectElement>('#recruitment-action')
const cards = [...document.querySelectorAll<HTMLElement>('[data-recruitment-card]')]
function filter() {
  let visible = 0
  for (const card of cards) {
    card.hidden = !normalize(card.dataset.search ?? '').includes(normalize(search?.value ?? ''))
      || Boolean(status && status.value !== 'all' && card.dataset.campaignStatus !== status.value)
      || Boolean(action?.value && card.dataset.stopped === 'true')
      || Boolean(action?.value === 'active' && !['priority', 'to_contact', 'in_progress'].includes(card.dataset.campaignStatus ?? ''))
      || Boolean(action?.value === 'first_call' && card.dataset.firstCall !== 'no')
      || Boolean(action?.value === 'recall' && card.dataset.recall !== 'yes')
      || Boolean(action?.value === 'second_email' && card.dataset.secondEmail !== 'no')
      || Boolean(action?.value === 'follow_up' && !(card.dataset.secondEmail === 'yes' && card.dataset.followUp === 'no'))
    if (!card.hidden) visible++
  }
  const count = document.querySelector('#recruitment-count')
  if (count) count.textContent = `${visible} contact${visible > 1 ? 's' : ''} affiché${visible > 1 ? 's' : ''}`
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-category-filter]'))
    button.setAttribute('aria-pressed', String(status?.value === button.dataset.categoryFilter))
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-category-filter]'))
  button.addEventListener('click', () => {
    if (status) status.value = status.value === button.dataset.categoryFilter ? 'all' : button.dataset.categoryFilter ?? 'all'
    filter()
  })
search?.addEventListener('input', filter)
status?.addEventListener('change', filter)
action?.addEventListener('change', filter)
filter()
for (const form of document.querySelectorAll<HTMLFormElement>('[data-recruitment-form]')) {
  const feedback = form.querySelector<HTMLElement>('[data-save-status]')!
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
  let uncertain = false
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (button.disabled || uncertain) return
    button.disabled = true
    feedback.textContent = 'Enregistrement et vérification…'
    try {
      const response = await fetch('/api/interne/recrutement', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({id: form.dataset.id, version: Number(form.dataset.version), contact: Object.fromEntries(new FormData(form))}),
      })
      const result = await response.json()
      if (!response.ok) {
        if (response.status >= 500 || response.status === 409) uncertain = true
        throw new Error(result.error || 'Enregistrement non confirmé. Rechargez la fiche.')
      }
      if (!result.contact || result.contact.id !== form.dataset.id) {
        uncertain = true
        throw new Error('Réponse non confirmée. Rechargez avant toute nouvelle tentative.')
      }
      // Re-read by the server is required before displaying success.
      feedback.textContent = 'Fiche enregistrée et relue. Rechargement…'
      window.location.reload()
    } catch (error) {
      if (!(error instanceof Error) || error instanceof TypeError) uncertain = true
      feedback.textContent = error instanceof Error ? error.message : 'Enregistrement incertain. Rechargez avant de réessayer.'
    } finally {
      button.disabled = uncertain
    }
  })
}

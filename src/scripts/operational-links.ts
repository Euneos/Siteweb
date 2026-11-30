type Kind = 'contact' | 'deploiement' | 'participants' | 'activites-jeunes'
type PersonalLink = { url: string; expiresAt: string }
type Dossier = {
  participationId: number
  schoolName: string
  city: string
  cohortLabel: string
  code: string
  links?: Partial<Record<Kind, PersonalLink>>
}
type Submission = {
  participationId: number
  kind: Kind
  state: string
  code?: string
  createdAt: string
}
const kinds: Record<Kind, string> = {
  contact: 'Fiche contact',
  deploiement: 'Organisation de la formation',
  participants: 'Participants adultes',
  'activites-jeunes': 'Organisation des activités avec les jeunes',
}
// Only these kinds existed before the API advertised its per-kind availability.
const legacyKinds: Kind[] = ['contact', 'deploiement', 'participants']
const reviewReasons: Record<string, string> = {
  youth_declaration_conflict:
    'Les effectifs déclarés diffèrent du dossier. La réponse détaillée est conservée pour vérification.',
  preformation_conflict:
    'Le passage du questionnaire pré-formation diffère de la déclaration précédente. Vérifiez la nouvelle réponse.',
  evaluation_interest_conflict:
    'L’intention d’évaluation scientifique a changé. Vérifiez la nouvelle déclaration.',
  dates_conflict:
    'Les dates proposées diffèrent de celles du dossier. Vérifiez avec le référent les dates à retenir.',
  source_dates_conflict:
    'Les dates proposées diffèrent d’une réponse antérieure. Vérifiez avec le référent les dates à retenir.',
  dates_outside_cohort:
    'Les dates proposées dépassent les années de cette cohorte. Vérifiez l’année de formation.',
  participants_ambiguous:
    'Certains noms ou e-mails de participants se contredisent. Vérifiez les identités avant de compléter la liste.',
  historical_issues:
    'Le dossier contient déjà des incohérences à résoudre. Consultez le suivi avant de confirmer cette réponse.',
  pending_team_review: 'Une réponse antérieure attend encore la vérification de l’équipe.',
  formation_status_review:
    'Le statut actuel de la formation demande une vérification avant de reprendre ces informations.',
  deployment_already_declared:
    'Une organisation de la formation a déjà été déclarée. Vérifiez quelle version conserver.',
  read_failed:
    'Le dossier n’a pas pu être lu ; les nouvelles réponses n’ont pas été enregistrées. Un nouvel essai manuel est possible.',
  target_busy:
    'Une autre transmission est en cours pour ce dossier. Les nouvelles réponses n’ont pas été enregistrées ; réessayez après vérification.',
  concurrent_change:
    'Le dossier a changé pendant la transmission. Vérifiez son état actuel avant de réessayer.',
  write_uncertain:
    'L’enregistrement n’a pas pu être confirmé. Vérifiez les informations déjà présentes dans le dossier avant tout nouvel envoi.',
  payload_changed:
    'Une nouvelle saisie a été refusée après une réponse antérieure. Créez un nouveau lien si une correction est nécessaire.',
  link_renewed: 'Le lien a été remplacé. Utilisez le lien actuel conservé dans le dossier.',
}
const app = document.querySelector<HTMLElement>('#operational-links')
if (app) {
  const form = app.querySelector<HTMLFormElement>('#operational-link-form')!
  const dossier = form.querySelector<HTMLSelectElement>('[name=participationId]')!
  const kind = form.querySelector<HTMLSelectElement>('[name=kind]')!
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const feedback = app.querySelector<HTMLElement>('#link-feedback')!
  const result = app.querySelector<HTMLElement>('#link-result')!
  const urlInput = app.querySelector<HTMLInputElement>('#link-url')!
  const expiration = app.querySelector<HTMLElement>('#link-expiration')!
  const copyFeedback = app.querySelector<HTMLElement>('#copy-feedback')!
  const receptionFeedback = app.querySelector<HTMLElement>('#submissions-feedback')!
  const list = app.querySelector<HTMLElement>('#submissions-list')!
  const refresh = app.querySelector<HTMLButtonElement>('#links-refresh')!
  const choices = app.querySelectorAll<HTMLButtonElement>('[data-prepare-kind]')
  const catalogState = (state: string, label: string) => {
    for (const badge of app.querySelectorAll<HTMLElement>('[data-operational-state]')) {
      const isPlanned =
        state === 'active' && !availableKinds.includes(badge.dataset.operationalState as Kind)
      badge.dataset.state = isPlanned ? 'planned' : state
      badge.textContent = isPlanned ? 'À préparer' : label
      const card = badge.closest<HTMLElement>('[data-catalog-kind]')!
      card.classList.toggle('fc-card--planned', isPlanned)
      const publicAccess = card.querySelector<HTMLElement>('[data-public-access]')
      if (publicAccess) publicAccess.hidden = state !== 'active' || isPlanned
      card.querySelector<HTMLElement>('[data-kind-note]')!.textContent = isPlanned
        ? 'Ce formulaire n’est pas encore ouvert. Aucun lien à diffuser pour le moment.'
        : state === 'active'
          ? 'Partagez le lien public. Le lien prérempli par dossier reste facultatif.'
          : state === 'preview'
            ? 'Les liens personnels se préparent depuis le site en production.'
            : 'La disponibilité de ce formulaire doit être vérifiée avant de préparer un lien.'
    }
  }
  let pending = false,
    loading = false,
    enabled = false
  let dossiers: Dossier[] = []
  let availableKinds: Kind[] = []
  const setMessage = (target: HTMLElement, message: string, error = false) => {
    target.textContent = message
    target.setAttribute('role', error ? 'alert' : 'status')
    target.classList.toggle('is-error', error)
  }
  const dateLabel = (value: string) =>
    new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Europe/Paris',
    }).format(new Date(value))
  const lock = () => {
    dossier.disabled = kind.disabled = submit.disabled = pending || loading || !enabled
    for (const button of choices)
      button.disabled =
        pending ||
        loading ||
        !enabled ||
        !availableKinds.includes(button.dataset.prepareKind as Kind)
  }
  function linkUrl(value: PersonalLink, chosenKind: Kind) {
    if (
      typeof value?.url !== 'string' ||
      typeof value.expiresAt !== 'string' ||
      !Number.isFinite(Date.parse(value.expiresAt))
    )
      throw new Error('invalid link')
    const url = new URL(value.url, location.origin)
    if (
      (url.origin !== location.origin && url.origin !== 'https://euneos.fr') ||
      url.pathname.replace(/\/$/, '') !==
        `/suivi/${chosenKind === 'contact' ? 'fiche-contact' : chosenKind}` ||
      !url.searchParams.get('t') ||
      url.username ||
      url.password
    )
      throw new Error('invalid link')
    return url.href
  }
  function showExisting() {
    result.hidden = true
    urlInput.value = ''
    copyFeedback.textContent = ''
    submit.textContent = 'Créer le lien'
    if (!enabled || !availableKinds.includes(kind.value as Kind)) return
    const current = dossiers.find((d) => String(d.participationId) === dossier.value)?.links?.[
      kind.value as Kind
    ]
    if (current && Date.parse(current.expiresAt) > Date.now()) {
      urlInput.value = linkUrl(current, kind.value as Kind)
      expiration.textContent = `Valable jusqu’au ${dateLabel(current.expiresAt)}.`
      result.hidden = false
      submit.textContent = 'Renouveler le lien'
      setMessage(
        feedback,
        'Un lien valide est déjà conservé dans ce dossier. Copiez-le pour le transmettre. Le renouveler invalide le précédent lien non utilisé.',
      )
    } else if (enabled)
      setMessage(
        feedback,
        'Choisissez le dossier et le formulaire, puis créez le lien à transmettre.',
      )
  }
  async function load() {
    if (loading || pending) return
    loading = true
    enabled = false
    availableKinds = []
    catalogState('unknown', 'Vérification en cours…')
    lock()
    refresh.disabled = true
    list.hidden = true
    result.hidden = true
    urlInput.value = ''
    setMessage(receptionFeedback, 'Lecture des réceptions en cours…')
    try {
      const response = await fetch('/api/interne/formulaires', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new Error('unavailable')
      const data = await response.json()
      if (
        !data ||
        typeof data.enabled !== 'boolean' ||
        !Array.isArray(data.dossiers) ||
        !Array.isArray(data.submissions) ||
        !data.dossiers.every(
          (d: Dossier) =>
            Number.isSafeInteger(d.participationId) &&
            d.participationId > 0 &&
            ['schoolName', 'city', 'cohortLabel', 'code'].every(
              (k) => typeof d[k as keyof Dossier] === 'string',
            ),
        ) ||
        !data.submissions.every(
          (s: Submission) =>
            Number.isSafeInteger(s.participationId) &&
            Object.hasOwn(kinds, s.kind) &&
            typeof s.state === 'string' &&
            Number.isFinite(Date.parse(s.createdAt)),
        )
      )
        throw new Error('invalid response')
      if (
        data.kinds !== undefined &&
        (!Array.isArray(data.kinds) ||
          !data.kinds.every((key: unknown) => typeof key === 'string' && Object.hasOwn(kinds, key)))
      )
        throw new Error('invalid kinds')
      // A preview must never display a production dossier or a personal token.
      if (
        data.preview === true &&
        (data.enabled || data.dossiers.length || data.submissions.length)
      )
        throw new Error('invalid preview response')
      dossiers = data.dossiers
      availableKinds = data.kinds === undefined ? legacyKinds : [...new Set<Kind>(data.kinds)]
      const selectedKind = kind.value as Kind
      kind.replaceChildren(...availableKinds.map((key) => new Option(kinds[key], key)))
      if (availableKinds.includes(selectedKind)) kind.value = selectedKind
      for (const d of dossiers)
        for (const key of Object.keys(kinds) as Kind[]) {
          if (d.links?.[key]) linkUrl(d.links[key]!, key)
        }
      const selected = dossier.value || new URLSearchParams(location.search).get('dossier') || ''
      dossier.replaceChildren(new Option('Choisir un dossier', ''))
      for (const d of dossiers)
        dossier.add(
          new Option(
            [d.schoolName, d.city, d.cohortLabel, d.code].filter(Boolean).join(' · '),
            String(d.participationId),
          ),
        )
      dossier.value = dossiers.some((d) => String(d.participationId) === selected) ? selected : ''
      enabled = data.enabled && dossiers.length > 0 && availableKinds.length > 0
      catalogState(
        data.preview ? 'preview' : data.enabled ? 'active' : 'unavailable',
        data.preview
          ? 'Aperçu · création désactivée'
          : data.enabled
            ? 'Actif · lien public'
            : 'Indisponible',
      )
      setMessage(
        feedback,
        data.preview
          ? 'Aperçu du catalogue : les liens personnels se préparent depuis le site en production.'
          : !data.enabled
            ? 'La création des liens est momentanément indisponible. Les réponses déjà reçues restent consultables.'
            : !availableKinds.length
              ? 'Aucun formulaire disponible pour créer un lien.'
              : dossiers.length
                ? 'Choisissez le dossier et le formulaire à transmettre.'
                : 'Aucun dossier disponible pour créer un lien.',
      )
      list.replaceChildren()
      const submissions = [...data.submissions] as Submission[]
      submissions.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      for (const s of submissions) {
        const d = dossiers.find((d) => d.participationId === s.participationId)
        const card = document.createElement('article')
        card.className = 'of-submission'
        const heading = document.createElement('h3')
        heading.textContent = d
          ? `${d.schoolName} · ${d.cohortLabel}`
          : 'Dossier non disponible dans cette liste'
        const state = document.createElement('p')
        state.className = 'of-state'
        state.textContent = `${kinds[s.kind]} — ${s.state === 'complete' ? 'Réponse enregistrée' : s.state === 'retryable' ? 'Réponses non enregistrées' : s.state === 'review' ? 'Vérification nécessaire' : s.state === 'processing' ? 'Traitement à confirmer' : 'État à vérifier'}`
        const when = document.createElement('p')
        when.textContent = `${s.state === 'complete' ? 'Reçue le' : 'Tentative le'} ${dateLabel(s.createdAt)}`
        card.append(heading, state, when)
        if (s.state !== 'complete') {
          const info = document.createElement('p')
          info.textContent =
            (s.code && reviewReasons[s.code]) ||
            'Consultez le dossier et vérifiez les informations avec l’équipe avant de faire renvoyer une réponse.'
          card.append(info)
        }
        if (d) {
          const link = document.createElement('a')
          link.href = `/etat-candidatures#dossier-${d.participationId}`
          link.textContent = 'Consulter le suivi'
          card.append(link)
        }
        list.append(card)
      }
      const incidents = submissions.filter((s) => s.state !== 'complete').length
      setMessage(
        receptionFeedback,
        submissions.length
          ? `${submissions.length} tentative(s) consultée(s), dont ${incidents} à vérifier.${submissions.length >= 100 ? ' Seules les 100 dernières sont affichées.' : ''}`
          : 'Aucune tentative de transmission dans ce suivi pour le moment.',
      )
      const publicResponses = Array.isArray(data.publicResponses) ? data.publicResponses : []
      for (const response of publicResponses) {
        const card = document.createElement('article')
        card.className = 'of-submission'
        const heading = document.createElement('h3')
        heading.textContent = `${response.school} · ${response.city} · ${response.year}`
        const state = document.createElement('p')
        state.textContent = `${response.form} — ${response.state}`
        const details = document.createElement('details')
        const summary = document.createElement('summary')
        summary.textContent = 'Lire la réponse reçue'
        details.append(summary)
        for (const [label, value] of response.details) {
          const line = document.createElement('p')
          line.style.whiteSpace = 'pre-line'
          const title = document.createElement('strong')
          title.textContent = `${label} : `
          line.append(title, document.createTextNode(String(value)))
          details.append(line)
        }
        if (typeof response.photo === 'string' && /^[a-f0-9]{64}\.(jpg|png|webp)$/.test(response.photo)) {
          const image = document.createElement('a')
          image.href = `/api/interne/temoignage-photo?photo=${encodeURIComponent(response.photo)}`
          image.textContent = 'Ouvrir la photo jointe'
          details.append(image)
        }
        card.append(heading, state, details)
        if (Number.isSafeInteger(response.participationId) && response.participationId > 0) {
          const link = document.createElement('a')
          link.href = `/etat-candidatures#dossier-${response.participationId}`
          link.textContent = 'Consulter le suivi'
          card.append(link)
        }
        list.prepend(card)
      }
      if (publicResponses.length) receptionFeedback.textContent += ` ${publicResponses.length} réponse(s) aux liens publics affichée(s).`
      list.hidden = submissions.length === 0 && publicResponses.length === 0
      if (enabled) showExisting()
    } catch {
      enabled = false
      availableKinds = []
      dossiers = []
      dossier.replaceChildren(new Option('Dossiers indisponibles', ''))
      kind.replaceChildren()
      catalogState('unknown', 'État non vérifié')
      setMessage(feedback, 'Les dossiers n’ont pas pu être lus. Actualisez pour réessayer.', true)
      setMessage(
        receptionFeedback,
        'Les réceptions n’ont pas pu être vérifiées. Aucun bilan ne peut être affiché pour le moment.',
        true,
      )
    } finally {
      loading = false
      refresh.disabled = false
      lock()
    }
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (pending || loading || !enabled || !form.reportValidity()) return
    const participationId = Number(dossier.value),
      chosenKind = kind.value as Kind
    if (
      !dossiers.some((d) => d.participationId === participationId) ||
      !availableKinds.includes(chosenKind)
    )
      return
    pending = true
    lock()
    refresh.disabled = true
    result.hidden = true
    urlInput.value = ''
    copyFeedback.textContent = ''
    form.setAttribute('aria-busy', 'true')
    setMessage(feedback, 'Préparation du lien…')
    // A failed renewal may still have replaced the previous link on the server.
    // Do not offer a cached old link; a manual refresh will verify the current one.
    const previous = dossiers.find((d) => d.participationId === participationId)
    if (previous?.links) delete previous.links[chosenKind]
    try {
      const response = await fetch('/api/interne/formulaires', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ participationId, kind: chosenKind }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) throw new Error('unavailable')
      const data = await response.json()
      const personalLink = { url: linkUrl(data, chosenKind), expiresAt: data.expiresAt }
      const selected = dossiers.find((d) => d.participationId === participationId)!
      selected.links = { ...selected.links, [chosenKind]: personalLink }
      showExisting()
      setMessage(
        feedback,
        'Lien conservé dans le dossier. Vous pouvez le copier et le transmettre ; aucun e-mail n’a été envoyé.',
      )
    } catch {
      setMessage(
        feedback,
        'La création du lien n’a pas pu être confirmée. Aucun nouvel essai automatique n’a été effectué. Vérifiez avant de renouveler le lien.',
        true,
      )
    } finally {
      pending = false
      form.removeAttribute('aria-busy')
      refresh.disabled = false
      lock()
      feedback.focus({ preventScroll: true })
    }
  })
  app.querySelector<HTMLButtonElement>('#link-copy')!.addEventListener('click', async () => {
    if (!urlInput.value) return
    try {
      await navigator.clipboard.writeText(urlInput.value)
      copyFeedback.textContent = 'Lien copié.'
    } catch {
      urlInput.focus()
      urlInput.select()
      copyFeedback.textContent = 'Sélectionnez puis copiez le lien ci-dessus.'
    }
  })
  for (const button of choices) {
    button.addEventListener('click', () => {
      const chosenKind = button.dataset.prepareKind!
      if (pending || loading || !enabled || !availableKinds.includes(chosenKind as Kind)) return
      kind.value = chosenKind
      showExisting()
      document.querySelector('#preparer-lien')?.scrollIntoView({ block: 'start' })
      dossier.focus({ preventScroll: true })
    })
  }
  for (const card of app.querySelectorAll<HTMLElement>('[data-public-form],[data-catalog-kind]')) {
    const input = card.querySelector<HTMLInputElement>('[data-public-url]')!
    const button = card.querySelector<HTMLButtonElement>('[data-copy-public]')!
    const status = card.querySelector<HTMLElement>('[data-public-copy-feedback]')!
    button.disabled = false
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(input.value)
        status.textContent = 'URL publique copiée. Elle peut être utilisée dans un guide partagé.'
      } catch {
        input.focus()
        input.select()
        status.textContent = 'Sélectionnez puis copiez l’URL publique ci-dessus.'
      }
    })
  }
  for (const card of app.querySelectorAll<HTMLElement>('[data-private-form]')) {
    const input = card.querySelector<HTMLInputElement>('[data-private-url]')!
    const button = card.querySelector<HTMLButtonElement>('[data-copy-private]')!
    const status = card.querySelector<HTMLElement>('[data-private-copy-feedback]')!
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(input.value)
        status.textContent = 'Lien privé copié. À partager uniquement avec les formateurs autorisés.'
      } catch {
        input.focus()
        input.select()
        status.textContent = 'Sélectionnez puis copiez le lien privé ci-dessus.'
      }
    })
  }
  form.addEventListener('change', showExisting)
  refresh.addEventListener('click', () => {
    void load()
  })
  void load()
}

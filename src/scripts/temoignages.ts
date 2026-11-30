import { maxPhotoBytes, photoTypes } from '../lib/temoignages'

const form = document.querySelector<HTMLFormElement>('#temoignages-form')
const feedback = document.querySelector<HTMLElement>('#temoignages-feedback')
const button = form?.querySelector<HTMLButtonElement>('button[type="submit"]')
const anonymous = form?.querySelector<HTMLInputElement>('[name="anonymous"]')
const photo = form?.querySelector<HTMLInputElement>('[name="photo"]')
if (form && feedback && button && photo && anonymous) {
  const syncPhoto = () => {
    photo.disabled = anonymous.checked
  }
  anonymous.addEventListener('change', syncPhoto)
  syncPhoto()
  photo.addEventListener('change', () => {
    const file = photo.files?.[0]
    photo.setCustomValidity(
      file && (file.size > maxPhotoBytes || !photoTypes.includes(file.type))
        ? 'Choisissez une photo JPG, PNG ou WebP de 5 Mo maximum.'
        : '',
    )
    photo.reportValidity()
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (button.disabled || !form.reportValidity()) return
    button.disabled = true
    feedback.hidden = false
    feedback.textContent = 'Envoi en cours…'
    try {
      const data = new FormData(form)
      data.set('version', form.dataset.version ?? '')
      const response = await fetch(form.action, { method: 'POST', body: data })
      const result = await response.json()
      feedback.textContent =
        response.ok && result.preview
          ? 'Envoi simulé. Les réponses et la photo ne sont pas enregistrées.'
          : response.ok && result.state === 'complete'
            ? result.newsletterUnavailable
              ? 'Votre témoignage est enregistré. L’inscription à la newsletter n’a pas pu être confirmée.'
              : 'Votre témoignage est enregistré. Merci !'
            : result.state === 'processing'
              ? 'La réception est en cours de vérification. Réessayez avec la même saisie.'
              : (result.message ?? 'L’envoi n’a pas pu être confirmé.')
    } catch {
      feedback.textContent = 'L’envoi n’a pas pu être confirmé.'
    } finally {
      button.disabled = false
      feedback.focus()
    }
  })
}

export const temoignagesVersion = 'temoignages-v1'
export const maxPhotoBytes = 5_000_000
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp']
export const temoignagesQuestions = [
  { key: 'name', label: 'Prénom et nom', type: 'text' },
  { key: 'email', label: 'Email professionnel', type: 'email' },
  { key: 'school', label: 'Établissement', type: 'text' },
].map((question) => ({
  ...question,
  type: question.type as 'text' | 'email',
  section: 'Informations générales',
  required: true,
  description: '',
  choices: [],
  maxLength: question.type === 'email' ? 254 : 300,
}))

export const temoignagesPrompts = [
  { key: 'benefits', label: 'A. Qu’est-ce que cette formation vous a apporté jusqu’ici ?' },
  {
    key: 'practice',
    label:
      'B. Y a-t-il une pratique que vous avez déjà réutilisée pour vous-même ou avec les élèves ?',
  },
  {
    key: 'highlight',
    label: 'C. Quel moment ou quel outil vous a particulièrement marqué, et pourquoi ?',
  },
  { key: 'recommendation', label: 'D. Que diriez-vous à un collègue qui découvre WISE-UP ?' },
].map((question) => ({
  ...question,
  type: 'textarea' as const,
  section: 'Témoignages',
  required: false,
  description: '',
  choices: [],
  maxLength: 5000,
}))

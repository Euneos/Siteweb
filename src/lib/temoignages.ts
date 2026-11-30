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

export const temoignagesFlowVersion = 'temoignages-v2'
export const educator = 'Un·e enseignant·e ou un·e éducateur·ice'
export const trainer = 'Un·e formateur·ice WISE-UP'
export const ongoing = 'Formation en cours'
export const finished = 'Formation terminée'
const general = 'Informations générales'
const statusSection = 'Statut'
const radio = (key: string, label: string, section: string, choices: string[]) => ({
  key,
  label,
  section,
  choices,
  type: 'radio' as const,
  required: true,
  description: '',
  maxLength: 300,
})
const prompt = (key: string, label: string, audience: string, status: string) => ({
  key,
  label,
  audience,
  status,
  section: statusSection,
  type: 'textarea' as const,
  required: false,
  description: '',
  choices: [],
  maxLength: 5000,
})
export const temoignagesFlowQuestions = [
  radio('audience', 'Vous êtes ?', '', [educator, trainer]),
  ...temoignagesQuestions.map((q) => ({
    ...q,
    audience: q.key === 'school' ? educator : undefined,
  })),
  {
    key: 'role',
    label: 'Fonction',
    audience: educator,
    section: general,
    type: 'text' as const,
    required: true,
    description: '',
    choices: [],
    maxLength: 300,
  },
  radio('status', 'Statut de la formation', statusSection, [ongoing, finished]),
  prompt(
    'educatorStartMotivation',
    'Qu’est-ce qui vous a donné envie de vous inscrire à la formation ?',
    educator,
    ongoing,
  ),
  prompt(
    'educatorStartBenefits',
    'Qu’est-ce que cette formation vous a apporté jusqu’ici ?',
    educator,
    ongoing,
  ),
  prompt(
    'educatorStartPractice',
    'Y a-t-il une notion ou une pratique que vous avez déjà partagée avec un·e collègue, un·e proche, vos élèves ?',
    educator,
    ongoing,
  ),
  prompt(
    'educatorEndRecommendation',
    'Que diriez-vous à un·e collègue qui découvre WISE-UP ?',
    educator,
    finished,
  ),
  prompt(
    'educatorEndChanges',
    'Qu’est-ce que vous faites différemment depuis, en classe et/ou pour vous ?',
    educator,
    finished,
  ),
  prompt(
    'educatorEndPupils',
    'Quelles réactions vos élèves ont eues pendant les ateliers ? Qu’avez-vous observé chez vos élèves depuis (attention, climat de classe, échanges sur les écrans…) ?',
    educator,
    finished,
  ),
  prompt(
    'educatorEndMemory',
    'Une phrase ou une réaction d’élève qui vous est restée ?',
    educator,
    finished,
  ),
  prompt(
    'trainerStartMotivation',
    'Qu’est-ce qui vous a amené·e à rejoindre le programme ?',
    trainer,
    ongoing,
  ),
  prompt(
    'trainerStartNeeds',
    'Quelles problématiques ou quels besoins sont évoqués par les enseignant·e·s en début de formation ?',
    trainer,
    ongoing,
  ),
  prompt(
    'trainerStartExpectations',
    'Quelles attentes ou quelles réticences avez-vous perçues dans le groupe ?',
    trainer,
    ongoing,
  ),
  prompt(
    'trainerEndTool',
    'Quel outil ou approche a particulièrement retenu l’attention de votre groupe ?',
    trainer,
    finished,
  ),
  prompt(
    'trainerEndPractice',
    'Qu’est-ce que les participant·e·s disent avoir déjà testé, pour leur propre usage ou en classe ?',
    trainer,
    finished,
  ),
  prompt(
    'trainerEndMemory',
    'Pourriez-vous nous partager un moment ou un retour d’un·e enseignant·e qui vous a marqué·e ?',
    trainer,
    finished,
  ),
]

export function activeTemoignagesQuestions(audience: unknown, status: unknown) {
  return temoignagesFlowQuestions.filter(
    (q) =>
      (!('audience' in q) || !q.audience || q.audience === audience) &&
      (!('status' in q) || !q.status || q.status === status),
  )
}

// Versión en inglés de las páginas de aterrizaje y de las preguntas
// generales (src/lib/seo-landings.ts). Las cabañas que aparecen en cada
// página las sigue decidiendo el filtro de la versión en español.
import type { Lang } from './i18n'
import { GENERAL_FAQS, type Landing, type LandingFaq } from './seo-landings'

type LandingText = Pick<Landing, 'label' | 'title' | 'description' | 'h1' | 'eyebrow' | 'intro' | 'listHeading' | 'faqs'>

export const GENERAL_FAQS_EN: LandingFaq[] = [
  {
    q: 'How far is Huasca de Ocampo from Mexico City?',
    a: 'Huasca de Ocampo, Hidalgo, is about a 2-hour drive from Mexico City, which makes it perfect for a weekend getaway. It was Mexico’s first “Pueblo Mágico” (Magic Town) and is surrounded by forest.',
  },
  {
    q: 'How do I book a cabin with Huasca Retreats?',
    a: 'Pick your dates on huascaretreats.com, see the total price instantly and pay securely online by card. Your booking is confirmed right away, directly with us and without fees from platforms like Airbnb or Booking.',
  },
  {
    q: 'Can I cancel or change my booking?',
    a: 'Yes. Within the first 24 hours after booking you can cancel or change your dates without penalty (only the payment processor fee is deducted). Up to 5 business days before arrival you can change your dates or cancel with a 20% penalty. See all the details in our policies.',
  },
  {
    q: 'What is there to do near the cabins?',
    a: 'From Huasca de Ocampo you can visit the Basaltic Prisms, Peña del Aire, the Bosque de las Truchas trout forest, the Santa María Regla and San Miguel Regla haciendas, and quickly reach Real del Monte and Mineral del Chico.',
  },
]

const EN: Record<string, LandingText> = {
  'cabanas-con-jacuzzi-huasca-de-ocampo': {
    label: 'Cabins with hot tub',
    title: 'Cabins with a private hot tub in Huasca de Ocampo',
    description:
      'Cabins with a hot tub in Huasca de Ocampo, Hidalgo, 2 hours from Mexico City. Private hot tub in the forest, fireplace and firepit. Book direct with no fees.',
    h1: 'Cabins with a hot tub in Huasca de Ocampo',
    eyebrow: 'A private hot tub in the forest',
    intro: [
      'Few things beat a hot tub on a cold night in the Huasca forest. These cabins have a private hot tub just for you and your partner, family or friends — never shared with anyone else.',
      'They are perfect for anniversaries, romantic getaways or a relaxing weekend only 2 hours from Mexico City. Book directly with us, see the total price instantly and pay online.',
    ],
    listHeading: 'Cabins with a hot tub',
    faqs: [
      { q: 'Is the hot tub private?', a: 'Yes. The hot tub is for the exclusive use of the cabin’s guests during their stay; it is not shared with other cabins.' },
      {
        q: 'Which hot tub cabin is best for couples?',
        a: 'Cozy Cabin and Pistache Camper are designed for couples. If you are traveling as a group, A Frame House has an outdoor hot tub and room for large groups.',
      },
    ],
  },
  'cabanas-romanticas-huasca-de-ocampo': {
    label: 'Romantic cabins',
    title: 'Romantic cabins for couples in Huasca de Ocampo',
    description:
      'Romantic cabins for couples in Huasca de Ocampo: hot tub, fireplace, glass roof to watch the stars and special decorations. A getaway 2 hours from Mexico City.',
    h1: 'Romantic cabins in Huasca de Ocampo',
    eyebrow: 'Getaways for two',
    intro: [
      'If you are looking for a couple’s getaway near Mexico City, Huasca de Ocampo is the place: forest, mist, cold nights and starry skies. These cabins are intimate, private and made for two.',
      'Choose a cabin with a hot tub, a fireplace or a glass roof to fall asleep under the stars. You can also add extras when you book, like a romantic decoration with dinner, a couples massage, firewood or a s’mores kit.',
    ],
    listHeading: 'Cabins for couples',
    faqs: [
      {
        q: 'Can you set up a romantic decoration?',
        a: 'Yes. When booking you can add the decoration with dinner for two, or a relaxing couples massage in your cabin. See all the extras on the extras page.',
      },
      {
        q: 'Which cabin do you recommend for an anniversary?',
        a: 'For an anniversary we recommend a cabin with a hot tub like Cozy Cabin, or a Glasshouse with a glass roof to sleep under the stars.',
      },
    ],
  },
  'glamping-huasca-de-ocampo': {
    label: 'Glamping & glass roofs',
    title: 'Glamping in Huasca de Ocampo: cabins with a glass roof',
    description:
      'Glamping in Huasca de Ocampo: glass-roof cabins to sleep under the stars and a retro camper in the forest. Hotel comfort in the middle of nature.',
    h1: 'Glamping in Huasca de Ocampo',
    eyebrow: 'Sleep under the stars',
    intro: [
      'Our Glasshouses are glass-roof cabins in the Huasca de Ocampo forest: full of natural light during the day, and at night you can see the stars without leaving your bed.',
      'This is real glamping: a comfortable bed, hot water, WiFi and everything you need, surrounded by nature. For something different, the Pistache is a restored retro camper with a hot tub, perfect for couples.',
    ],
    listHeading: 'Glamping options',
    faqs: [
      { q: 'Can you see the stars from the bed?', a: 'Yes, the Glasshouses have a glass roof above the bed. On clear nights you can see the starry sky over the Huasca forest.' },
      {
        q: 'Is it cold in the glass cabins?',
        a: 'Huasca gets cold at night, especially in winter. The brick Glasshouses (Finlandia, Islandia, Noruega and Suecia) have an indoor fireplace; we recommend bringing warm clothes in any case.',
      },
    ],
  },
  'cabanas-con-chimenea-huasca-de-ocampo': {
    label: 'Cabins with fireplace',
    title: 'Cabins with a fireplace in Huasca de Ocampo',
    description:
      'Cabins with a fireplace in Huasca de Ocampo, Hidalgo: cold forest nights by the fire, firepit and grill. For couples, families and groups. Book direct.',
    h1: 'Cabins with a fireplace in Huasca de Ocampo',
    eyebrow: 'Nights by the fire',
    intro: [
      'Huasca de Ocampo is cold and misty for much of the year, and there is no better plan than a fire burning inside your cabin. These cabins have an indoor fireplace, and most also have a firepit and grill in the garden.',
      'You can add a load of firewood as an extra when booking so it is ready when you arrive.',
    ],
    listHeading: 'Cabins with an indoor fireplace',
    faqs: [{ q: 'Is firewood included?', a: 'You can add a load of firewood as an extra when you book so it is waiting for you at the cabin.' }],
  },
  'cabanas-pet-friendly-huasca-de-ocampo': {
    label: 'Pet-friendly cabins',
    title: 'Pet-friendly cabins in Huasca de Ocampo',
    description:
      'Pet-friendly cabins in Huasca de Ocampo: bring your dog to the forest. Gardens and outdoor space 2 hours from Mexico City. Book online, direct.',
    h1: 'Pet-friendly cabins in Huasca de Ocampo',
    eyebrow: 'Travel with your pet',
    intro: [
      'Your dog deserves a weekend in the forest too. These cabins in Huasca de Ocampo welcome pets and have a garden or outdoor space to enjoy together.',
      'When you search for dates, enter how many pets you are bringing to see the total price. Before you arrive, check our house rules for traveling with pets.',
    ],
    listHeading: 'Cabins that welcome pets',
    faqs: [
      {
        q: 'How many pets can I bring?',
        a: 'Enter the number of pets when you search for dates; the site shows you the total price and whether the cabin accepts them. If you have questions, message us on WhatsApp.',
      },
    ],
  },
  'cabanas-para-grupos-huasca-de-ocampo': {
    label: 'Cabins for groups',
    title: 'Cabins for groups and families in Huasca de Ocampo',
    description:
      'Cabins and houses for groups and families in Huasca de Ocampo, Hidalgo: from 7 up to 14 people, with kitchen, grill and firepit. Ideal for weekends and celebrations.',
    h1: 'Cabins for groups in Huasca de Ocampo',
    eyebrow: 'Family and friends',
    intro: [
      'Traveling with family or friends? These cabins and houses in Huasca de Ocampo host groups of 7 up to 14 people, with a fully equipped kitchen, grill, firepit and space to spend time together.',
      'They are ideal for long weekends, birthdays and get-togethers, only 2 hours from Mexico City. If your group is bigger, message us on WhatsApp and we will help you book more than one cabin.',
    ],
    listHeading: 'Cabins for groups',
    faqs: [
      {
        q: 'Which is the largest cabin?',
        a: 'A Frame House hosts up to 14 people and has an outdoor hot tub, fireplace and grill. Casa del bosque and the brick Glasshouses host up to 7 people each.',
      },
    ],
  },
  'cabanas-con-techo-de-cristal-huasca-de-ocampo': {
    label: 'Glass-roof cabins',
    title: 'Glass-roof cabins in Huasca de Ocampo',
    description:
      'Cabins with a glass roof in Huasca de Ocampo, Hidalgo: fall asleep under the stars in the forest, 2 hours from Mexico City. Book direct with no fees.',
    h1: 'Glass-roof cabins in Huasca de Ocampo',
    eyebrow: 'Sleep under the stars',
    intro: [
      'The Glasshouse cabins have a glass roof over the bed, right in the Huasca de Ocampo forest. By day they fill with natural light, and on clear nights you fall asleep looking at the stars.',
      'There are versions for couples and for families or small groups, and the brick ones have an indoor fireplace for cold nights. They are about 2 hours from Mexico City and you book directly with us, with the total price upfront.',
    ],
    listHeading: 'Glass-roof cabins',
    faqs: [
      { q: 'Do all Glasshouse cabins have a glass roof?', a: 'Yes, every Glasshouse has a glass roof over the bed area so you can see the sky from inside.' },
      { q: 'Is there privacy with a glass roof?', a: 'The glass is in the roof, facing the sky and the trees, so the view is upward and not toward other cabins.' },
      { q: 'Which one is best in winter?', a: 'In winter we recommend the brick Glasshouses (Finlandia, Islandia, Noruega and Suecia), which have an indoor fireplace.' },
    ],
  },
  'cabanas-economicas-huasca-de-ocampo': {
    label: 'Budget cabins',
    title: 'Budget cabins in Huasca de Ocampo from $1,100 MXN',
    description:
      'Affordable cabins in Huasca de Ocampo, Hidalgo, 2 hours from Mexico City: options for couples and small groups with the total price upfront. Book direct with no fees.',
    h1: 'Budget cabins in Huasca de Ocampo',
    eyebrow: 'A forest getaway that fits your budget',
    intro: [
      'A getaway to Huasca de Ocampo does not have to be expensive. These are our best-priced options, ideal for couples or small groups who want forest, a campfire and rest 2 hours from Mexico City.',
      'Booking directly with us means no Airbnb or Booking fees, and you see the total price from the start. Weeknights cost less than weekends.',
    ],
    listHeading: 'Best-priced cabins',
    faqs: [
      { q: 'Which is the cheapest cabin?', a: 'Our best-priced options are Habitación Azul and Pistache Camper, for 2 people. The exact price depends on your dates; search them on the site to see the total.' },
      { q: 'Is it cheaper on weeknights?', a: 'Yes. Friday and Saturday nights have weekend rates; Sunday to Thursday is cheaper.' },
    ],
  },
  'cabanas-cerca-de-cdmx': {
    label: 'Cabins near Mexico City',
    title: 'Cabins near Mexico City in the Huasca de Ocampo forest',
    description:
      'Cabins near Mexico City: a 2-hour drive, in the forest of Huasca de Ocampo, Hidalgo. Hot tub, fireplace, glass roof and pet friendly. Book direct.',
    h1: 'Cabins near Mexico City',
    eyebrow: '2 hours from Mexico City',
    intro: [
      'If you are looking for cabins near Mexico City for a weekend, Huasca de Ocampo is one of the closest places with real forest: about 2 hours by car on the México-Pachuca highway.',
      'Leave Friday afternoon and arrive in time for dinner by the fireplace or in the hot tub. We have cabins for couples, families and groups of up to 14, many pet friendly, with direct booking and the total price upfront.',
    ],
    listHeading: 'Cabins 2 hours from Mexico City',
    faqs: [
      { q: 'How do I get to Huasca from Mexico City?', a: 'By car, take the México-Pachuca highway and then the Pachuca-Tulancingo road with the turnoff to Huasca; about 2 hours depending on traffic. There are also buses to Pachuca and from there to Huasca.' },
      { q: 'Is one night worth it?', a: 'Yes, it is close enough for one night. On weeknights you can book a single night; some high-demand dates require a 2-night minimum.' },
    ],
  },
  'que-hacer-en-huasca-de-ocampo': {
    label: 'Things to do in Huasca',
    title: 'Things to do in Huasca de Ocampo and where to stay',
    description:
      'A guide to Huasca de Ocampo, Mexico’s first Pueblo Mágico: Basaltic Prisms, Peña del Aire, Bosque de las Truchas, haciendas and where to stay in forest cabins.',
    h1: 'Things to do in Huasca de Ocampo and where to stay',
    eyebrow: 'A guide to the Magic Town',
    intro: [
      'Huasca de Ocampo, in Hidalgo, was Mexico’s first Pueblo Mágico (Magic Town) and is one of the favorite getaways from Mexico City: about a 2-hour drive, surrounded by forest, with cool weather and mist most of the year.',
      'Don’t miss the Basaltic Prisms, volcanic rock columns with waterfalls, and the old mining haciendas of Santa María Regla and San Miguel Regla. You can also visit Peña del Aire, eat trout at the Bosque de las Truchas, stroll around the town center and visit the San Antonio dam.',
      'Very close by are Real del Monte, famous for its pastes (Cornish-style pasties), and Mineral del Chico, with its national park and viewpoints, so you can plan a full weekend of nature and magic towns.',
      'The best place to stay is a cabin in the forest: privacy, a fireplace or hot tub depending on the cabin, a campfire at night and a calm you won’t get in a hotel downtown. These are our cabins in Huasca de Ocampo, booked directly with no fees.',
    ],
    listHeading: 'Where to stay in Huasca de Ocampo',
    faqs: [
      {
        q: 'How many days do you need to see Huasca de Ocampo?',
        a: 'A 2-night weekend is enough to see the Basaltic Prisms, the haciendas and the town. With 3 nights you can also visit Real del Monte and Mineral del Chico at a relaxed pace.',
      },
      {
        q: 'When is the best time to visit Huasca?',
        a: 'Huasca is lovely all year round. In the rainy season the Basaltic Prisms have more water and the waterfalls look their best; in winter it is cold, ideal for cabins with a fireplace or hot tub.',
      },
    ],
  },
}

/** Landing con sus textos en el idioma pedido (si falta el inglés, español). */
export function localizedLanding(lang: Lang, l: Landing): Landing {
  if (lang !== 'en' || !EN[l.slug]) return l
  return { ...l, ...EN[l.slug] }
}

export function generalFaqs(lang: Lang): LandingFaq[] {
  return lang === 'en' ? GENERAL_FAQS_EN : GENERAL_FAQS
}

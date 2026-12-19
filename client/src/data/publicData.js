export const HERO_MEDIA = {
  homeHero: '/images/hero-gym.jpg',
  aboutFacility: '/images/about-facility.jpg',
};

export const HOME_STATS = [
  { value: '18,000+', label: 'Sq. Ft. Training Floor', highlight: true },
  { value: '24+', label: 'Certified Coaches', highlight: false },
  { value: '4.9/5', label: 'Member Rating', highlight: false },
];

export const ABOUT_STATS = [
  { value: '2,400+', label: 'Active Members', highlight: true },
  { value: '18,000', label: 'Sq. Ft. Facility', highlight: false },
  { value: '24', label: 'Certified Coaches', highlight: false },
  { value: '94%', label: 'Annual Retention', highlight: true },
];

export const WHY_CHOOSE_ITEMS = [
  {
    id: 'hours',
    iconKey: 'clock',
    title: '5 AM – 11 PM Access',
    description:
      'Extended daily hours with instant QR check-in so your schedule never blocks a session.',
  },
  {
    id: 'coaches',
    iconKey: 'award',
    title: 'Certified Coaches',
    description:
      'NSCA & ACE accredited trainers on the floor to correct form and guide programming.',
  },
  {
    id: 'climate',
    iconKey: 'wind',
    title: 'Climate Controlled',
    description:
      'HEPA-filtered ventilation, spacious rack spacing, and hospital-grade sanitization.',
  },
  {
    id: 'transparent',
    iconKey: 'receipt',
    title: 'Zero Hidden Fees',
    description:
      'Transparent monthly, half-yearly, and yearly memberships managed directly online.',
  },
];

export const FACILITIES = [
  {
    id: 'strength-power',
    title: 'Strength & Power Zone',
    description:
      '12 Olympic lifting platforms, competition squat racks, and dumbbells up to 60 kg.',
    image: '/images/facility-strength.jpg',
    alt: 'Olympic Strength Zone',
  },
  {
    id: 'cardio-endurance',
    title: 'Cardio & Endurance Deck',
    description:
      'Non-motorized curved sprint treadmills, Concept2 rowers, and assault air bikes.',
    image: '/images/facility-cardio.jpg',
    alt: 'Cardio Conditioning Deck',
  },
  {
    id: 'functional-turf',
    title: 'Functional Turf Arena',
    description:
      '35-meter sprint turf, prowler sleds, kettlebells, battle ropes, and plyometric rigs.',
    image: '/images/facility-turf.jpg',
    alt: 'Functional Turf Arena',
  },
];

export const PHILOSOPHY_PILLARS = [
  {
    id: 'overload',
    title: 'Progressive Overload',
    description:
      'Lasting transformation comes from tracking reps, load, and movement quality week over week.',
    image: FACILITIES[0].image,
    alt: 'Progressive Overload',
  },
  {
    id: 'longevity',
    title: 'Engine & Longevity',
    description:
      'Zone 2 aerobic base paired with high-output intervals keeps your heart and joints resilient.',
    image: FACILITIES[1].image,
    alt: 'Engine & Recovery',
  },
  {
    id: 'athletic',
    title: 'Athletic Movement',
    description:
      'Carry, sprint, push, and rotate—our turf arena builds strength that transfers outside the gym.',
    image: FACILITIES[2].image,
    alt: 'Functional Movement',
  },
];

export const SERVICES = [
  {
    id: 'strength-training',
    iconKey: 'dumbbell',
    category: 'Barbell & Power',
    title: 'Strength Training',
    shortTitle: 'Strength Training',
    shortDescription:
      'Progressive barbell programming focused on squat, bench, deadlift, and overhead press mastery.',
    description:
      'Master compound lifts with progressive overload blocks, Olympic platforms, and calibrated competition plates.',
    image: '/images/service-strength.jpg',
    ctaLabel: 'Join Program',
    ctaTo: '/membership',
    featuredOnHome: true,
  },
  {
    id: 'personal-training',
    iconKey: 'user-check',
    category: '1-on-1 Coaching',
    title: 'Personal Training',
    shortTitle: 'Personal Training',
    shortDescription:
      'Dedicated 1-on-1 coaching with custom weekly splits, nutrition targets, and form audits.',
    description:
      'Dedicated coach-led sessions with tailored programming, macro guidance, and bi-weekly body composition check-ins.',
    image: '/images/service-personal-training.jpg',
    ctaLabel: 'Meet Coaches',
    ctaTo: '/trainers',
    featuredOnHome: true,
  },
  {
    id: 'cardio-training',
    iconKey: 'activity',
    category: 'Endurance & VO2',
    title: 'Cardio Training',
    description:
      'Boost cardiovascular capacity on curved sprint treadmills, Concept2 rowers, and heart-rate zone intervals.',
    image: '/images/service-cardio.jpg',
    ctaLabel: 'Join Program',
    ctaTo: '/membership',
    featuredOnHome: false,
  },
  {
    id: 'weight-loss',
    iconKey: 'flame',
    category: 'Fat Loss & HIIT',
    title: 'Weight Loss',
    shortTitle: 'Weight Loss & HIIT',
    shortDescription:
      'Metabolic conditioning circuits designed to torch calories while preserving lean muscle mass.',
    description:
      'High-energy metabolic circuits combined with sustainable calorie-deficit coaching to drop fat without losing strength.',
    image: '/images/service-weight-loss.jpg',
    ctaLabel: 'Join Program',
    ctaTo: '/membership',
    featuredOnHome: true,
  },
  {
    id: 'muscle-building',
    iconKey: 'trending-up',
    category: 'Hypertrophy',
    title: 'Muscle Building',
    description:
      'Structured push-pull-legs and upper-lower hypertrophy splits engineered for maximal lean muscle growth.',
    image: '/images/service-muscle-building.jpg',
    ctaLabel: 'Join Program',
    ctaTo: '/membership',
    featuredOnHome: false,
  },
  {
    id: 'functional-training',
    iconKey: 'zap',
    category: 'Turf & Agility',
    title: 'Functional Training',
    description:
      'Sled pushes, kettlebell complexes, battle ropes, and core stability drills on our 35-meter athletic turf.',
    image: '/images/service-functional.jpg',
    ctaLabel: 'Join Program',
    ctaTo: '/membership',
    featuredOnHome: false,
  },
];

export const TRAINERS = [
  {
    id: 'vikram-rao',
    name: 'Vikram Rao',
    experience: '8 Yrs',
    homeExperience: '8+ yrs coaching competitive lifters',
    specialty: 'Strength & Powerlifting',
    bio: 'NSCA-CSCS coach specializing in barbell mechanics, squat/deadlift peaking, and injury-free strength progression.',
    image: '/images/trainer-vikram.jpg',
  },
  {
    id: 'ananya-sharma',
    name: 'Ananya Sharma',
    experience: '6 Yrs',
    homeExperience: '6+ yrs body recomposition specialist',
    specialty: 'Personal Training & Mobility',
    bio: 'ACE-certified personal trainer focused on sustainable fat loss, core stability, and joint-friendly strength.',
    image: '/images/trainer-ananya.jpg',
  },
  {
    id: 'kabir-verma',
    name: 'Kabir Verma',
    experience: '9 Yrs',
    homeExperience: '9+ yrs hypertrophy & physique prep',
    specialty: 'Muscle Building',
    bio: 'Hypertrophy specialist and physique coach guiding intermediate and advanced lifters through structured volume blocks.',
    image: '/images/trainer-kabir.jpg',
  },
  {
    id: 'meera-nair',
    name: 'Meera Nair',
    experience: '5 Yrs',
    homeExperience: '5+ yrs athletic conditioning',
    specialty: 'Functional & HIIT',
    bio: 'Former track athlete leading high-intensity turf conditioning, sled work, and metabolic endurance sessions.',
    image: '/images/trainer-meera.jpg',
  },
];

// Display order preserves Stitch layout: Monthly | Yearly (Most Popular) | Half-Yearly
export const DEFAULT_PLANS = [
  {
    slug: 'monthly',
    name: 'Monthly Plan',
    durationLabel: 'Duration: 1 Month',
    durationMonths: 1,
    price: 999,
    billingSuffix: '/ month',
    description:
      'Flexible month-to-month access ideal for trying out FitZone or short stays.',
    isPopular: false,
    homeFeatures: [
      'Standard gym floor access',
      'Locker & shower facilities',
      'Digital QR member pass',
    ],
    features: [
      'Standard gym access (5 AM – 11 PM)',
      'Strength floor & cardio deck',
      'Locker room & shower amenities',
      'QR digital member pass',
    ],
  },
  {
    slug: 'yearly',
    name: 'Yearly Plan',
    durationLabel: 'Duration: 12 Months',
    durationMonths: 12,
    price: 8999,
    billingSuffix: '/ year (Save 25%)',
    description:
      'Best value for committed members with full club privileges and quarterly assessments.',
    isPopular: true,
    homeFeatures: [
      'Full unlimited gym & turf access',
      'Quarterly fitness & InBody assessment',
      '2 guest passes & priority locker',
    ],
    features: [
      'Full gym access + Functional Turf Arena',
      'Quarterly fitness & InBody composition assessment',
      '2 complimentary guest passes every month',
      'Priority locker & 30-day membership freeze',
    ],
  },
  {
    slug: 'half-yearly',
    name: 'Half-Yearly Plan',
    durationLabel: 'Duration: 6 Months',
    durationMonths: 6,
    price: 4999,
    billingSuffix: '/ 6 months',
    description:
      'Designed for 24-week transformation blocks with a baseline trainer evaluation.',
    isPopular: false,
    homeFeatures: [
      'Full gym & cardio deck access',
      '1-on-1 personal fitness assessment',
      'Custom starter training split',
    ],
    features: [
      'Full gym & cardio deck access',
      'Personal fitness assessment on Day 1',
      'Custom 6-month starter training split',
      '15-day membership freeze option',
    ],
  },
];

export const TESTIMONIALS = [
  {
    id: 'rohan',
    quote:
      'Dropped 11 kg in five months while hitting a 140 kg deadlift PR. The coaches actually watch your form and adjust your program.',
    author: 'Rohan Kulkarni',
    tenure: 'Yearly Member • 14 Months',
  },
  {
    id: 'sneha',
    quote:
      'Zero wait times for squat racks even at 7 PM. Cleanest locker rooms in Indiranagar and super smooth subscription renewal online.',
    author: 'Sneha Iyer',
    tenure: 'Half-Yearly Member',
  },
  {
    id: 'devansh',
    quote:
      'Training on the functional turf zone completely transformed my stamina for marathon prep. Worth every rupee.',
    author: 'Devansh Patel',
    tenure: 'Yearly Member • 2 Years',
  },
];

export const CONTACT_DETAILS = {
  address: 'NIT Hamirpur (NITH), Hamirpur, Himachal Pradesh 177005',
  phone: '+91 88108 64858',
  email: 'adminfitzone123@gmail.com',
  coordinates: '31.7054° N, 76.5286° E',
  landmark: 'Near NIT Hamirpur (NITH) Campus',
  parkingBadge: 'Parking Available',
};

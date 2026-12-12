export const HERO_MEDIA = {
  homeHero:
    'https://lh3.googleusercontent.com/aida/ALJJyrAVKuvjQrr_SgPLf-VkdXl3o71EOtoqBC8QEyK_vEZEoJmXOqc2VvAG_RGKniwsYwS9pm3iwKuAx6wXX6Fq7FPDnqEWIqOtus3sDiQoQcPhPyyyzOqeDmpiQIGmhxvAHIYGTVf7Dg_Xto2d9aZpcHPgQSxY4x0-LAIuvqSTK3ezmy2WoWCB5AwJ2s6sDA1SLwtO0UVY2cRJduRyIaiipy-s6x6PmqKq3ntY-Alh_Q5cKmoQ4mO-',
  aboutFacility:
    'https://lh3.googleusercontent.com/aida/ALJJyrDpMPQ2zOv0T67-cso-EFTuSPYwl5MXVI662n0RQKOOHTbx9rPYdYbWyBBwwIEwQZMZSQydW0Hvr_nGf25uCUi7X-j2nsufEfXSJqCdN-rdhZKPykXOWwT4W3a4bblDm2LlpfoNxgH-0U3Xi_IEVHH3B249ERuTssABtMjKoFNSue6HMXKFYQM7puGroLueJcT2dep0BUo8QD2jawZfHDQJga478hC_7nOP1UcVZPv83zpM',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAoJj5Ol6zIpwa4QKYnBxykR4YUi1HDB-pnRIpXmgx2eEko9KjgXr306YXRnfDx-cLWtoYnoBRd6KUqVjth4N9g1omF3Sc88KHPY8u2ofDLBgExeISHqUqOY4Lbbx1jWASwxZETbEtTU73ePz7a3QDGjR9m8s-Ttvf0nMw2vpseTh-cftWxDWOdkyHB_SJDU_44Bb1DzaPAurTv1ULILKUthfYOaiKCOEQaBA-_E2V4HLTX3RSucAZlXNp5',
    alt: 'Olympic Strength Zone',
  },
  {
    id: 'cardio-endurance',
    title: 'Cardio & Endurance Deck',
    description:
      'Non-motorized curved sprint treadmills, Concept2 rowers, and assault air bikes.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCgQ7FykMbSyfu0XWDVlEYYC5Hnk4XG7oSceNsxitu5zNyL7laSQQ99lRG489vxsCedSD2ib-s2anGa3caxa7wpWh7G6vF2sVyP2KUVxSshMoBx30p00jwy68TGDwc1vg_mMaQ3Qndb17T8fXghJqSWen2oYn_T4iAneKej62xLMtCaRS0E-OEy9i0qhmXBJCVTR3CJAjKbNs36JW1KxXEhaPIxnV-Q96Zv3z9tvCAna3-q6sTXSfCqYA',
    alt: 'Cardio Conditioning Deck',
  },
  {
    id: 'functional-turf',
    title: 'Functional Turf Arena',
    description:
      '35-meter sprint turf, prowler sleds, kettlebells, battle ropes, and plyometric rigs.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAqDDR093e6axMN629pOB9yKhnhafEaplIdHFwCbdWKtMOkRd82_NQdG4Nu5vkPFZ6aVB-S4ovKPtqYhuvqjsjh5mht4XFuGumqTIbT-otKIvHA4uJ9w8apcovb3sRoUxzgewwe8ycvhe4iK-9a6gwcWq-GJ1PyBKBWqZ8UQRqyagFKcj6PL8GcLGS0pt8Ti6YnwZCioN2qeI98U2x-No1SHNVb6YifVi2YcofX3GipQ6vLWdVDqfc_5gUz8jo',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAYWs06VT9BnE0opDs4hYP4OCYj4ES5IR7wjrNyVTk1x18fB5GKd8HTjT88hbkabjfjnf1xTZmZ9UJuzofKTf3IH3uNSDn23oOLbM8dY552KutTFogrbRDV-LuPtkWH43UwO9k7sSOYo6m5ZDpXIxxxM1NcNbpCNjw-7zZ85VZ13tBouZhpJINsTTZPkWE1RZAee9tbJ2Z0tf9Dv2QI2xOzNfRu9IhmFdi1FhUeICYAKX01sCoI0Yz0SsM',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrASxR8gMw_IbZBTXuIeYibohz4ssZuG3BHXxKkCHKYoNoIPt8pgBprdlWsou9mQMdwi82YDoPsQE0IAo7vX_zqHgkv87p0vlCaH_3DLQ4VX5u5uS-ATD082O9un5LAkAN_Fg7s8OP2IBX2skIBXc3FqdwDX_0kLMa5wRv5zj-yKjyOp4ZJWl9aqiglbu6ZkUd7PUPPa01qNluHHTkryUV-g6zRcRl447oHVGr7Jvwrho1rUu_QBgF6r-Y4',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrDjrQng0YqoOgEzq9kqBR_PRYVlqV71zcDWuE2ywdIH7OBY1uRhmwh0fpc39FSa26lEqc8ymDbeeD9-ku-Qjj4XalCDeNFu5dzyvzf8Xu24BXdIWj0Fcfxn6KkTmCIaOCihCU20OUvGe99j9PB7eKmwv5No6_VxXqErpmf5ay4GTv-7igHkrhs8Cu1Nenyskjqyt9in1Ow-MRT-B5mpRGriSMY6X66Wm5cUrPbTiZM8M1euCx3unknr',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrC5ba70ZoK7SXX6dMcjTExbZ83oK3os5zlpOYIL6py5O5b0UsZvsK-KpK_8eoiB78XDH9IKcthT8TJWCTr60rWiZMzer4pdjU1wFwuy2_oGO3R-T5yYWiR1yTKvVJKNd50A8bOqha7FWcYxf4-bU3bQHN-XvKhiFiTqNI3SE-jRsgiC_OsF4c21QfOHXgNa5jWDF8vtXKqfeTZ0R4l4EobWFwOaTRRPOrstVD0k1BVzlWvvrt2Bhkf2mCfw',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrD9T0lYFkyiSh_Nm1OXeKths8PkE2HGzN2HsWHfiDFFcDr4YdyE7bUrkcBIyub5nm3OKcFtPFlewpXewS4EGzGlrymxqKkT2NKt9k0Fo42vfdCRe180XIG3zIMpAjwSr-nnBcBmoPrT4bWtAtdQ7RTzfWojCXo_FwVlzwVFWf3hqF7MAPj5Cx6VcbYbfmBGOzkZgRYe9W3Z0bWRoliW6tCwMq0rh2OtftOpuEWiuuSWbhdYezJO8xk',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrBqwt_X6qLHc6T7xmr8v834pOvvo8Wu31Xt4AlbqpoUF9XidOqoT4ukNCcnwZBwkP7R7Zu3CKzYT4v2HltAMQnURMmPEw1kVz1tXnHfyZsKoG253oheaLI46N-r7qgydDBGfCJxwyLxO5jAw5KSprWWEFwmaP72BaHiIOgwsOVIQdmaEKGpUZg965PVbZGbEXNfjutyLHbX0ujdsU6Ggs5nJokClaNdospyk2vm6_SzKoNvb6gCv0HbeUEJ',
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
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrA42YqEQ2QqrQX8Tntwh3qxBrCe05rMjc5-kfvsXT7ZVpBOwjTfgDzthVdMhH6FF_SOS4L_1h4oZP3BOC0UkWjlz1-kGvgjqQsxBfCfXY0b1XDc178pQV3wfLNNAYe7-p0Tox9EcAi41HMJKC_fkMuZmW0l-k4QFYXOHzC7TJl13J2nnLeWlwM4LspfB3jlbkvgP-P5SAPxH9dDbXi3TeHNyon_mx6kXrtS6uljzfgq1btO',
  },
  {
    id: 'ananya-sharma',
    name: 'Ananya Sharma',
    experience: '6 Yrs',
    homeExperience: '6+ yrs body recomposition specialist',
    specialty: 'Personal Training & Mobility',
    bio: 'ACE-certified personal trainer focused on sustainable fat loss, core stability, and joint-friendly strength.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAt_BhJEiVYSNxP13QGVjlxsuOmMFE-2d6-q9xkVyVeDHiSjUeE5IaePlFaVRI0OF3JXi7LVmo_gazVYhAC7CvZgnanRrYD4d3Iy18kRcaIRFw369fvlFAa9zzBt1nosGhrJHm2tov4sxhlLUbW3qdHczSEAHqGwXsMz9vDCOfCW2cCS0hpc9_MO2f9bvd3dG3bLudy7aLepgVIu9wvBopOCuOytvXOvzwAACRPKWmmwRCX',
  },
  {
    id: 'kabir-verma',
    name: 'Kabir Verma',
    experience: '9 Yrs',
    homeExperience: '9+ yrs hypertrophy & physique prep',
    specialty: 'Muscle Building',
    bio: 'Hypertrophy specialist and physique coach guiding intermediate and advanced lifters through structured volume blocks.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAyYHtUMYrxTAd9QmCcxJCd0I2IudISbEIOl7hbM4yOUHnsftwN0gt73e6zJfh1FCZ6lKEz_QIWTkuWIaZI3s6u7iGy_FNpyWGBgki6UYmSzUW4HCTiW9NmxOWVLUR4f-fbAUrL89UkNvceOCerIhDJ-LQ3GtiXioXLnhN1YVFqRonKBAblxO5VC63kDIWlNgejCqhDsIUDYppKHAv7tbDKjnOrpAXYdr5sUeGGqPNZ8SzH',
  },
  {
    id: 'meera-nair',
    name: 'Meera Nair',
    experience: '5 Yrs',
    homeExperience: '5+ yrs athletic conditioning',
    specialty: 'Functional & HIIT',
    bio: 'Former track athlete leading high-intensity turf conditioning, sled work, and metabolic endurance sessions.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAZy--b5IsbNskjquWNtJ7BPLEsFCrtsLcmRIJpDM25Ttg5k_6hu1qI4ToQ8cQqtVECZ4xDTZ8anbEmARKOfTR8MqLLWD3eqlV-sdtd8lhExngFmyYSCmGZ3yUxy9s0KaDt0ElvIMl1FzopxanrzPdIrH4kYAQXQCvY3i--Fqh08BBCzQVX5nNy5c1ri_fQ9vE3W10rH8K3CfHoxLMMouSoiyeK0VAIk8cOI-1l3SxLS8I',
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
  address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru, Karnataka 560038',
  phone: '+91 80 4123 9800',
  email: 'hello@fitzone.in',
  coordinates: '12.9716° N, 77.6412° E',
  landmark: '2 min walk from Indiranagar Metro Station',
  parkingBadge: 'Valet Parking Available',
};

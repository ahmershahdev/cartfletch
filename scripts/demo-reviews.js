import { randomInt } from 'node:crypto';

const notes = [
  [
    /lamp/i,
    [
      'The light falls neatly across my book.',
      'I can reach the switch without moving the lamp.',
      'The silhouette works nicely beside my bed.',
    ],
    ['The shade takes more space than I expected.', 'I wish the light spread a little further.'],
  ],
  [
    /vase|planter/i,
    [
      'The opening works well with a few stems.',
      'The curved profile looks good against a plain wall.',
      'It sits securely on a narrow shelf.',
    ],
    ['Check the opening before choosing a plant.', 'It looks smaller next to my other pots.'],
  ],
  [
    /mug|cup|tumbler|bottle|flask/i,
    [
      'The rim is comfortable to drink from.',
      'It is easy to hold with one hand.',
      'The size works well for my morning drink.',
    ],
    ['It takes up more space in my cupboard than expected.', 'I would go for a larger size next time.'],
  ],
  [
    /stool|chair|table/i,
    [
      'It fits the small corner near my window.',
      'The proportions work with my other furniture.',
      'It feels stable on our wooden floor.',
    ],
    ['Measure the height before ordering.', 'It is a little heavier than I wanted.'],
  ],
  [
    /speaker|radio|headphone/i,
    [
      'Voices come through clearly on podcasts.',
      'I can make out the quieter instruments at low volume.',
      'The controls were easy to learn.',
    ],
    ['I wish there was a little more bass.', 'The sound gets slightly sharp at higher volumes.'],
  ],
  [
    /clock|watch/i,
    [
      'The dial is easy to read at a glance.',
      'Setting the time only took a moment.',
      'I like the proportions of the face.',
    ],
    ['The markings could use more contrast.', 'It is harder to read in dim light.'],
  ],
  [
    /drawer/i,
    [
      'The drawer opens smoothly.',
      'It keeps the smaller things off my desk.',
      'My charging cables finally have a home.',
    ],
    ['There is less room inside than I expected.', 'Check the depth if you want to store stationery.'],
  ],
  [
    /tee|shirt|hoodie/i,
    [
      'The stitching is tidy around the edges.',
      'It held its shape after a week of wear.',
      'The fabric feels soft from the first wear.',
    ],
    ['The fit is a bit snug for me.', 'I would size up for a looser fit.'],
  ],
  [
    /sneakers/i,
    [
      'The soles grip well on the pavement.',
      'The laces stay put on a long walk.',
      'I like the cushioning under the heel.',
    ],
    ['I wanted more room in the toe box.', 'The heel took a couple of walks to break in.'],
  ],
  [
    /backpack/i,
    ['The straps feel comfortable on my commute.', 'The main compartment fits my lunch and a notebook.'],
    ['I could use another outside pocket.'],
  ],
  [
    /sunglasses/i,
    ['The frames feel light even after a long walk.', 'They sit comfortably on my nose.'],
    ['The arms feel a little tight.'],
  ],
  [
    /camera/i,
    ['The controls are easy to reach one-handed.', 'I like the detail in my daylight shots.'],
    ['Images look softer indoors.'],
  ],
  [
    /notebook/i,
    ['The pages work well with pencil.', 'The binding stays open while I write.'],
    ['My fountain pen shows through the paper.'],
  ],
];

const pick = (list) => (list.length ? list[randomInt(list.length)] : null);
const finishes = {
  Cobalt: ['The blue really stands out.', 'The cobalt looks deep in daylight.'],
  Clay: ['The clay is warmer than it looks on my screen.', 'The earthy tone goes well with warm wood.'],
  Jade: ['The jade has a subtle blue undertone.', 'I like the shade of green in sunlight.'],
  Sand: ['The sand color is easy to match.', 'This is a warmer neutral than I expected.'],
  Graphite: ['The graphite looks almost black indoors.', 'I like the understated grey.'],
  Burgundy: ['The red looks deeper in the evening.', 'The burgundy is rich without being too bright.'],
  Porcelain: ['The porcelain is a soft off-white.', 'The pale finish picks up the light nicely.'],
};

export function sampleReview(product, used, rating = pick([2, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5])) {
  const [, likes, issues] = notes.find(([pattern]) => pattern.test(product.name));
  const { Finish, Size } = JSON.parse(product.attributes_json);
  const name = product.name.split(' · ')[0];
  const extras = finishes[Finish] || [
    'The packaging arrived intact.',
    'The photos gave me a good sense of the proportions.',
    'The finish matches the photos.',
    'I picked this up as a gift.',
  ];
  const options = [Finish, Size].filter(Boolean).join(', ');
  const selection = options
    ? [
        'I picked ' + options + ' for the ' + name + '.',
        'My choice was the ' + name + ' in ' + options + '.',
        'I went with ' + options + '.',
        'I ordered the ' + name + ' in ' + options + '.',
      ]
    : ['I picked the ' + name + '.', 'This was my first ' + name + '.'];
  const candidates = [];
  for (const like of likes) {
    for (const issue of issues) {
      for (const extra of extras) {
        const opinion =
          rating === 5
            ? like + ' ' + extra
            : rating === 4
              ? like + ' ' + issue
              : rating === 3
                ? issue + ' ' + like
                : issue + ' ' + extra;
        candidates.push(opinion);
        for (const opening of selection) candidates.push(opening + ' ' + opinion);
      }
    }
  }
  const available = [...new Set(candidates)].filter((text) => !used.has(text));
  if (!available.length) throw Error('No more sample descriptions for ' + name);
  const body = pick(available);
  used.add(body);
  return { product: product.id, rating, body };
}

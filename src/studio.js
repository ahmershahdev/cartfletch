import { randomUUID } from 'node:crypto';

const designs = [
  ['Halo Dome Lamp', 119, 'A broad metal dome directs light down onto a book or sketchpad. A slim brass stem keeps the bedside footprint small.'],
  ['Slope Task Lamp', 108, 'A tapered shade frames a pool of light. Set it just behind your writing hand to keep shadows off the page.'],
  ['Drum Reading Lamp', 135, 'The cylindrical shade draws a vertical line above a low round base. Pair two on a long console.'],
  ['Disc Table Lamp', 145, 'A shallow saucer spreads light over a wide surface without blocking the view across a low shelf.'],
  ['Funnel Accent Lamp', 125, 'A flared canopy and slender central column bring a little theatre to a small reading corner.'],
  ['Pear Bud Vase', 39, 'Rounded shoulders gather a few stems at the neck. Leave space above for a single arching branch.'],
  ['Waist Flower Vase', 58, 'A cinched center supports long stems while the flared mouth lets a loose bouquet fan out.'],
  ['Spire Stem Vase', 52, 'A long narrow neck holds one tall bloom upright on a mantel or windowsill.'],
  ['Taper Column Vase', 47, 'A clean ceramic taper for dried grasses. Group with a shorter piece for a stepped silhouette.'],
  ['Basin Planter', 65, 'A low, wide vessel for a trailing plant. Use a separate nursery pot and remove it for watering.'],
  ['Pace Water Bottle', 29, 'A smooth, straight body and screw cap for cold drinks. Remove the lid and air dry between fills.'],
  ['Trek Loop Flask', 42, 'The loop above the insulated body gives you a comfortable grip when your hands are full.'],
  ['Rise Coffee Mug', 26, 'A tall ceramic cup for filter coffee or a generous pour of tea. The open handle leaves room for your fingers.'],
  ['Shot Espresso Cup', 19, 'A shallow cup for a short pull. Warm the ceramic with hot water before brewing to hold the temperature.'],
  ['Transit Straw Tumbler', 35, 'A reusable straw and fitted lid keep cold drinks within reach at your desk. Carry upright.'],
  ['Axis Side Table', 189, 'One central pedestal leaves room for feet beside a sofa. A round top makes a natural landing spot for a book.'],
  ['Four Dining Stool', 149, 'Four slim metal legs lift a circular seat. Slide it under a dining table between meals.'],
  ['Duet Tier Table', 229, 'Two shelves share a center post. Stash books below and keep the upper surface clear for a drink.'],
  ['Rail Counter Stool', 215, 'A higher seat for kitchen counters with a circular footrest that works from every direction.'],
  ['Bell Plinth Stool', 175, 'A flared base anchors a sculptural seat. Use it as a low display plinth when guests leave.'],
  ['Mono Shelf Speaker', 129, 'A compact cabinet pairs a round driver with a smaller tweeter. Leave a little space behind it on a bookshelf.'],
  ['Stereo Console Speaker', 229, 'Two drivers span a long cabinet. Center it on a sideboard for listening across the room.'],
  ['Dial Digital Radio', 155, 'A horizontal display and tactile controls put station changes within reach on the kitchen counter.'],
  ['Tower Floor Speaker', 329, 'The upright enclosure puts sound above low furniture. Sold individually for a flexible listening setup.'],
  ['Air Portable Radio', 119, 'An extendable antenna makes this compact receiver a useful companion for mornings on the balcony.'],
  ['Dawn Desk Clock', 65, 'An ivory dial sets off slim hands. The round case sits neatly beside a stack of books.'],
  ['Dusk Mantel Clock', 72, 'A dark dial and contrasting hands keep the time legible against a pale wall or desk.'],
  ['Folio Desk Drawer', 69, 'One shallow drawer keeps small tools together under a clean work surface.'],
  ['Stack Double Drawer', 99, 'Separate stationery from charging cables in two drawers with contrasting pulls.'],
  ['Archive Triple Drawer', 139, 'Three tiers for sorting paper, accessories and daily essentials in the footprint of a single tray.'],
];
const finishes = ['Cobalt', 'Clay', 'Jade', 'Sand', 'Graphite'];

export function seedStudio({ get, run, tx }) {
  tx(() => {
    if (get("SELECT 1 FROM metadata WHERE key='studio-v1'")) return;
    for (const [j, finish] of finishes.entries()) {
      for (let position = 0; position < designs.length; position++) {
        const i = (position % 6) * 5 + Math.floor(position / 6);
        const [name, dollars, description] = designs[i];
        const group = name.toLowerCase().replaceAll(' ', '-');
        const id = group + '-' + finish.toLowerCase();
        const category = i >= 20 && i < 25 ? 'Technology' :
          (i >= 10 && i < 15) || i >= 27 ? 'Everyday' : 'Living';
        const seller = category === 'Technology' ? 'Form & Field' :
          category === 'Everyday' ? 'Orbit Goods' : 'Fieldwork';
        const stock = 8 + (i * 7 + j) % 20;
        const location = get("SELECT id FROM stock_locations WHERE seller=? AND code='MAIN'", seller).id;
        run(
          'INSERT INTO products(id,name,category,seller,price,stock,image,description,barcode,variant_group,attributes_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          id, name + ' · ' + finish, category, seller, dollars * 100, stock,
          'studio-' + String(i+1).padStart(2,'0') + '-' + (j+1),
          description, String(820000000000 + i*5 + j), group, JSON.stringify({ Finish: finish }),
        );
        run('INSERT INTO stock_levels(product,location,quantity) VALUES(?,?,?)', id, location, stock);
        run('INSERT INTO stock_moves(id,product,delta,reason,location,reference) VALUES(?,?,?,?,?,?)',
          randomUUID(), id, stock, 'opening-reconciliation', location, id);
      }
    }
    run("INSERT INTO metadata VALUES('studio-v1','1')");
  });
}

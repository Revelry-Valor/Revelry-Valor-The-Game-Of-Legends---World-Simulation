# Revelry & Valor: Redesign

This document records the design decisions for rebuilding the game from the ground up. Nothing here is built yet. The rule for this rebuild: the whole design is agreed first, step by step, and only then is any of it coded.

Items marked **Proposed** are suggestions waiting for a decision. Items marked **Open** are questions still to answer.

---

## 1. Principles

- **A nation simulation first.** The world exists to simulate peoples and nations. The terrain serves that; it is not a terrain simulation.
- **No tiles.** Nothing in the simulation lives on a grid of squares. Positions are real distances (miles/km). Areas such as territory are shapes with real boundaries.
- **No elevation.** Land is not stored as heights. Height is shown only by drawing: the size of features, light and shadow, texture and similar art techniques, like a painted map.
- **Painted, not simulated.** Terrain is created like an art program (Photoshop-style) and drawn to look realistic. No erosion simulation.
- **Layers that don't fight.** Each kind of feature is its own layer. Editing one never changes another.

---

## 2. Start screen

- **Create world:** opens the world builder (this document mostly covers the builder).
- **Continue sim:** loads a saved world.
  - Inside a running world, almost everything can be changed except the land itself (terrain, rivers and other land features). This is for steering the world while watching it run.
  - **Edit world** goes back into the builder to change the land.

---

## 3. Map types

### Flat map world
- A region of a world: one continent or part of one.
- **Size:** three presets, or a custom width and height.
  - Proposed presets: Region about 500 × 300 miles; Continent about 2,000 × 1,200 miles; Large continent about 4,000 × 2,400 miles.
- **Expanding:** in the canvas options, choose which directions to expand and how far. Expanding north or south extends the map's latitudes to match. Nothing already on the map moves or changes.
- **Edges (a setting per world):** the ocean wraps east to west, or anything off the map simply has no effect. North and south edges never wrap.
- A flat map world stays flat. It cannot be turned into a globe.
- **Where the equator is (decided):** by default the middle of a flat map is the equator (0°). You can move the equator up or down the map, at creation and later in World settings, to put a continent where you want its climate to be. Globes can't do this; their latitudes only change when the planet is made bigger or smaller.

### Globe world
- A whole planet with continents. It must be started as a globe.
- Two views, both editable: a **3D globe** and a **flat view** of it. You can switch between them, or show both side by side. A stroke made on one view appears on the other when the stroke is finished.
- **Growing:** the planet grows around what is already there. Nothing stretches: continents keep their real size, new ocean appears between them, and since each continent now spans fewer degrees, climate is recalculated.
- The size presets apply to flat maps only.
- 3D uses three.js.

### While the simulation runs
- You switch between the globe and the flat view.

---

## 4. World settings (part of Create world)

- Size (see map types)
- Axial tilt: how harsh the seasons are and how far the climate belts shift between seasons
- Day length (rotation rate): changes where the wind belts sit (see 7.3)
- Rotation direction (eastward assumed; flip the map for westward)
- Average world temperature (default 15 °C): drives rainfall automatically; also widens the tropical belt about 1° per 4 °C warmer
- **Rainfall override:** rainfall can be unlocked from the automatic setting and set directly. It works by shifting how far moisture reaches inland and the wet/dry thresholds.
- Seed: one number that fixes all randomness, so the same drawing gives the same world
- Climate sliders (see 7.2)

---

## 5. World layers

The world can have up to five layers. The extra layers are optional and shown when you choose.

| Layer | What it is |
|---|---|
| Sky layer 3 (highest) | Sky islands |
| Sky layer 2 | Sky islands |
| Sky layer 1 (lowest) | Sky islands |
| **Surface** (main layer) | Continents, seas, all painted land features |
| **Underdark** | Caverns, tunnels and underground seas beneath the land |

- Viewing a sky layer draws it over the land below. Each higher sky layer is drawn over the ones below it.
- **Canopy view** (between the surface and sky layer 1): shows only the crowns of giant trees, with their limbs and settlements, drawn over the land the same way the sky layers are.

### Underdark
- Drawn only where the land is above it; everything outside the land is sea.
- You draw caverns, tunnels and underground seas into the rock.
- Cave entrances are symbols linked to a spot on the surface. Shafts can also reach down.
- Races can dig permanent tunnels that act as underground roads, for example dwarf kingdoms connecting to each other, and Rabbit-race warrens. More races will dig later.
- Has its own ground cover brushes (for example fungus forests, glowing caves, crystal caverns).

### Sky layers and sky islands
- Sky islands are land on the sky layers.
- Islands don't block sunlight, rain or wind for the land below.
- Each sky layer has its own climate: colder and windier the higher it is.
- Islands are mostly fixed. They can optionally drift, either following the wind or along a path you set. This works differently on flat maps and globes.
- A drifting island's waterfalls have no effect on the land below.

### Giant vines
- A brush for huge vines that act as land bridges, for races to travel up, down and across.
- Drawn point to point, on one layer (between islands) or from one layer to another.
- Also decorative.
- Cannot be cut, for now.

### Travel between layers
- Airships and flying races travel between layers. Designed later, with the simulation.

### Phase 12 decisions (agreed)

- **Four steps**, each tried before the next:
  1. the Underdark;
  2. sky islands;
  3. the canopy and giant vines;
  4. the peoples on every layer.
- **Seeing a layer:** a layer is chosen under View → Layers (or its own tab is opened). A sky layer or the canopy is drawn over a faded copy of the land below; the Underdark is only under land.
- **Who lives where:** cave-, sky- and tree-dwelling races prefer their layer, but anyone can live where the land suits them.
- **Underdark climate:** steady temperature, no rain. Water comes from underground seas, food from fungus.
- **Mana and rifts** work on every layer, so a tide can come up from below through the cave entrances.
- **Airships** arrive with a later technology. Until then only flyers and vines reach the sky islands.

**Built (Phase 12, step 1): the Underdark.**

- *Brushes* (the Underdark tab):
  - Cavern (area), Tunnel (line) and Underground sea (area).
  - Cover: Fungus forest, Glowing caves and Crystal caverns.
  - Ways down: Cave entrance and Shaft (points).
  - Each brush has only a size, plus roughness for areas.
- *How painting works:* the strokes go in the world's one stroke list, so undo, erase and saving work as on the surface. They never change the surface, its climate or its provinces, and painting them doesn't rerun the climate.
- *Painting rules:*
  - Caverns and tunnels hollow the rock; erasing fills it back.
  - A sea floods whatever is there; erasing drains it back to what was under it.
  - Cover grows only on open, dry floor; erasing any cover brush clears the cover there.
  - Only what lies under land counts. Beyond the coast is sea.
- *Ways down:* each entrance or shaft opens into what lies under it (or within about 2 miles). One over solid rock is marked red as leading nowhere. Entrances are walked; shafts are sheer drops (climbers, flyers, ropes or lifts).
- *On the map:*
  - The Underdark tab (or View → Layers → Show: Underdark) draws it in place of the surface: dark rock under the land, the deep beyond it, shadowed hollows, blue seas and coloured cover. The surface's labels, provinces and peoples are hidden.
  - On the surface, entrances show as small cave mouths and shafts as ringed wells.
  - The tab sums up the caverns, tunnels, seas and cover, and counts the ways down. The hover readout says what is below.
  - Painting the Underdark switches the layer on.
- *Still to come (step 4):* the peoples living, digging tunnels (dwarf holds, rabbit warrens) and travelling down here.

**Built (Phase 12, step 2): sky islands.**

- *Brushes* (the Sky tab, painting on the sky layer chosen there):
  - Sky island (area); strokes that touch on a layer are one island.
  - Cover: Sky meadow, Sky forest and Bare rock.
  - Island waterfall (point) and Drift path (line).
  - Each brush has only a size, plus roughness for areas.
  - The strokes carry their layer, go in the world's one stroke list, and never change the surface, its climate or its provinces. The one exception is a fixed island's waterfalls (below).
- *Heights and climate:* the layers float about 0.9, 1.9 and 3.1 miles up. Up there:
  - the air cools with height at the world's altitude cooling, from sea level;
  - winds blow 1.4×, 1.9× and 2.5× harder than at the ground;
  - rain is 100%, 70% and 45% of the rain below (over the sea, at least a "wet" share of sea air).
  - An island with no painted cover takes meadow, windswept tundra (cool or gale-swept) or snow and ice (summer at or below freezing) from its climate.
- *Waterfalls:* a fall belongs to the island it is on or beside (within about 10 miles). Under a fixed island the water lands as a pool and greens the ground below, as a hand-placed waterfall does. A drifting island's falls blow away to mist and change nothing below.
- *Drift:* each island is Fixed, With the wind (the layer's wind there; about 20–120 miles a year by its strength) or Along its path (a Drift path drawn starting on it, about 25 miles a year). Erasing over a path takes it away. The islands start moving when the peoples live (step 4). On a globe, drift is worked out in Phase 13.
- *On the map:*
  - The Sky tab, or View → Layers → Show: Sky layer N, draws the layer over a hazy copy of the land. The lower sky layers show faint beneath it, and the surface's labels are left off.
  - Islands show their cover over a dark rocky underside and cast a soft shadow.
  - Falls are white streaks, ending in a pool if they land or dashed if they blow away. Drift shows as an arrow with the wind, or the dashed path.
  - The tab lists each island on the layer (size, cover, waterfalls, summer and winter climate, winds) with its drift. The hover readout gives the island and the climate up there.
  - Painting a sky layer switches it on.

**Built (Phase 12, step 3): giant trees, the canopy and giant vines.**

- *Brushes* (the Trees & vines tab):
  - **Giant tree** (point): its width is the crown's, about a tenth of that is the trunk, and the crown is lobed and leafy.
  - **Limb** (line): roads through the canopy, and bridges where they reach another crown. Erasing cuts them.
  - **Tree city** (point): a site on a crown or limb.
  - **Giant vine** (line, dragged from start to end): the tab sets the layer each end is on (surface, canopy, or sky 1–3).
  - None of it changes the surface, its climate or its provinces.
  - Erasing at a trunk fells its tree. Erasing over a vine or city takes it away.
- *Checks:*
  - A tree city on neither crown nor limb is marked red.
  - A vine's ends must hold, each within a few miles: a surface end on land, a canopy end on a crown or limb, a sky end on an island of that layer. If one doesn't, the vine is outlined red and the tab says which end and why.
  - Vines can't be cut.
- *On the map:*
  - The Trees & vines tab, or View → Layers → Show: Canopy, draws the canopy over a hazy copy of the land, with crowns, limbs, tree cities (gold, or red) and every vine. Each vine end is marked S, C, 1, 2 or 3 for its layer.
  - On the surface, trunks show with the crown's outline dashed around them, along with the vines with an end on the surface. Each sky layer shows the vines that reach it.
  - The tab sums up the trees, limbs, cities and vines. The hover readout gives the crown, limb, city or vine.
  - Painting switches the canopy (and a vine's sky layers) on.
- *Still to come (step 4):* the peoples climbing, crossing and building up here.

**Built (Phase 12, step 4): the peoples on every layer.** (`sim/layers.ts`)

- *Towns on other layers:* a town can stand in the Underdark, the canopy or on a sky island. It is tagged with its layer and stands at a place on the map like any town, holding the province over or under it.
- *Which layers a race likes:*
  - From its species' preferred layers (Underdark, Trees, Sky), its movement (Digs, Tree-dwelling) and its traits' effects (Digs tunnels, Lives in trees, Flies between layers, Sees in the dark).
  - Tunnelers count as at home below.
- *Founding:* a full town sending out a village may found it on another layer when the way there is open. Peoples at home on a layer (or a town already up or down there) try that 80% of the time and take it if the way is open. Others try 15% of the time and take it when it suits them about as well as the land at hand. Only worlds with something painted on another layer make these rolls.
  - *The Underdark:* down a cave entrance within about 95 miles (anyone), a shaft (climbers and flyers), or a way the people dig themselves (tunnelers; it is recorded as a dug way down). It favours fungus, crystal caverns, glowing caves and a nearby underground sea. Those who can't see in the dark like it less.
  - *The canopy:* up a giant tree within about 135 miles (anyone can climb the bark). Tree-city sites come first, then crowns.
  - *A sky layer:* on wings (about 250 miles), by airship (Airships or Mana airships, about 370 miles), or up a giant vine whose foot is within about 95 miles on the town's own layer. Island spots score by good ground, cold, and height.
- *Food:* a town on another layer gets a share of what the land below gives, with a floor from its layer:
  - Underdark: fungus farms, more with fungus and water close by.
  - Canopy: the tree's fruit.
  - Sky: the island's fields, by its ground and climate.
- *Room:* towns there fill sooner.
  - Underdark: by the open floor round them.
  - Canopy: by the crown, shared.
  - Sky: about 3 people per km² of island, shared.
- *Defence:* storming a town on another layer is harder:
  - Sky: ×1.8, or ×1.15 against flyers and airships.
  - Underdark: ×1.4, or ×1.1 against diggers.
  - Canopy: ×1.3, or ×1.1 against flyers.
  - Monster tides and hordes can't reach the treetops or the islands.
- *Tunnels:* each year a tunneling realm may dig a tunnel between two of its towns not yet joined, up to about 160 miles apart. A town it founds below is joined to its mother town. A realm's orders travel a tunnel at twice the walking pace (an underground road).
- *Drift:* drifting islands move each year and carry their towns with them (now on hold: see "Provinces on the other layers" below). With the wind, they are blown back off the edge of a map that leads nowhere. Along a path, they go there and back.
- *On the map:*
  - On the surface, a town on another layer carries a badge: ▼ the Underdark, ♣ the canopy, or the sky layer's number.
  - Each layer's view draws its own towns in their realm's colours. The Underdark view adds the dug tunnels (dashed) and dug ways down.
  - Islands are drawn where they have drifted to.
  - The town card says which layer it is on, and the hover readouts name the town there.
- *Saving:* tunnels, dug ways and drift are saved with the peoples.
- *Painting while they live:* the peoples pick up new painting on the other layers as it happens.

**Phase 12 is complete.**

### Provinces on the other layers (agreed with the designer)

- **The Underdark:**
  - All the rock under the land is split into provinces, and the caves, tunnels and seas reshape them.
  - Solid-rock provinces can be held.
  - Roads work two ways down here. The main roads run, as on the surface, through the open caverns and tunnels. Through the solid rock, the tunnels the peoples dig are the roads, and towns are built along them.
- **The canopy:** the canopy layer is the flying airspace of the ground layer, whether or not there are trees.
  - All of it has air provinces, which are where airships fly.
  - Giant trees show only their trunk, where the limbs reach out: what matters there is travel and settlements, not the leaves.
  - Limbs and vines get provinces along them.
  - Sky islands can be in the canopy layer too.
- **Sky layers 1–3:** like the canopy, open-air provinces everywhere, with their islands' land provinces.
- **Sizes:** each layer has its own province-size sliders.
- **Between layers:** cave entrances, shafts, trunks and vine ends link provinces of one layer to another.
- **Drifting islands:** on hold until it is worked out how they should work. Every island is fixed for now and the Drift path brush is hidden; the code stays behind a switch, `DRIFT` in core/sky.ts.
- **Order:** (1) Underdark provinces; (2) canopy and sky provinces (with the canopy changes); (3) the peoples on them (holding them, roads and tunnels, travel between layers, airships). The canopy is also the ground's own airspace for islands: the Sky tab can paint islands there.

**Built (layers' provinces, step 1): Underdark provinces** (`core/underprov.ts`, `ui/underprovinces.ts`)

- *Painting:* the Underdark's painting is laid onto a fine grid in the order painted. Points beyond the land have nothing below. Tunnels are at least one point wide, so even a narrow tunnel runs unbroken.
- *Zones and kinds:* each connected stretch of rock, of cavern, of tunnel or of sea is a zone no province crosses.
  - Rock and caverns get provinces across their area.
  - Tunnels are strips, a province every so far along (like rivers).
  - Seas get bigger provinces.
- *Sizes:* four sliders, in miles: rock (60), caverns (40), tunnels (40 along), and underground seas (80).
- *Seeds:* as on the surface, provinces grow from seeds kept with the world. "Update to the map" keeps each province, and its id, where it was. New sizes start afresh.
- *Each province* records its kind, its terrain name, its main cover (fungus, glowing caves or crystal caverns, when they cover a quarter or more of its floor), its area and its neighbours.
- *In the Provinces tab:* under the surface's settings, an Underdark section with its sliders, Generate, Update, Remove and a "Show the Underdark" switch. The provinces are made away from the page (the province worker).
- *On the map:*
  - In the Underdark view, the provinces are coloured while the Provinces tab is open (rock brown, caverns tan, tunnels ochre, seas blue). Elsewhere they are outlined, as View → Map look sets for provinces.
  - A click in the tab shows a province's card. The hover readout gives the province.
- *Saving:* saved with the world (`underProvinces`), grown again from their seeds when it opens, and moved with the land when the map grows.

**Built (layers' provinces, step 2): canopy and sky provinces** (`core/airprov.ts`, `ui/airprovinces.ts`; the growing shared with the Underdark's in `core/layerprov.ts`)

- *The canopy changed:*
  - A giant tree's width is now its trunk's (3 miles by default); its limbs can reach about five times that.
  - The canopy view shows each trunk, where its limbs reach out, with its limbs, tree cities, vines and the islands floating in the canopy. There are no crowns or leaves.
  - On the surface, only the trunk shows.
  - Canopy ground is a trunk, a limb or a canopy island. Tree cities and canopy vine ends must be on one of those.
- *Islands in the canopy:* the Sky tab's layer choice now begins with "Canopy" (about a quarter of a mile up). Its islands have their own climate and count as canopy towns' ground in the simulation.
- *Air provinces:* the canopy (always: it is the ground's airspace) and each sky layer in use are split all over, land and sea alike, into open-air provinces, where airships fly.
- *On each layer:*
  - its islands get land provinces of their own;
  - in the canopy, the limbs (with the trunks they reach out from) run as strings of provinces;
  - its vines run as strings of provinces too.
  - A vine belongs to the layer of its lower end, the surface's counting as the canopy's (the ground's airspace it climbs through).
- *Sizes:* three sliders, in miles: open air (120), islands (40), and limbs and vines (30 along).
- *Seeds:* each layer's provinces grow from its own seeds kept with the world, so "Update to the map" keeps each province and its id.
- *In the Provinces tab:* a "Canopy and sky provinces" section, with Generate (all the layers in use at once), Update, Remove, and Show (Surface, Canopy, Sky layer N).
- *On the map:* each layer's view draws its provinces:
  - coloured while the tab is open (air pale blue, islands green, limbs brown, vines green), outlined elsewhere;
  - a click shows a province's card, and the hover readout names the province.
- *Saving:* saved with the world (`airProvinces`), grown again when it opens, and moved with the land when the map grows.

**Hard edges (after testing, both steps):** the provinces on the other layers keep exactly to what is painted. A cave's, tunnel's, sea's, limb's, trunk's, vine's or island's edge is a hard line that provinces form around.
- *No merging across kinds:* nothing is ever merged across kinds of ground. A small cave pocket keeps its own province, and the open air between two limbs or vines stays open air.
- *Grid fine enough for the narrowest feature:* each layer's grid is fine enough for its narrowest painted feature (two and a half points across a tunnel's, limb's or vine's width), down to the map's limit of points. A strip's provinces are as wide as the strip itself.
- *The coastline:* the Underdark takes its coastline from a coarser grid, which needs no finer.

**Built (layers' provinces, step 3): the peoples on the layers' provinces** (`sim/layerprovs.ts`)

- *Holding:* each year every town on another layer holds the provinces of its layer round it: its own, and those whose near side lies within its reach. Where two reach the same province, it goes to the nearest town's realm.
  - Rock, caverns, tunnels, limbs and trunks, vines and islands can be held.
  - Open air and underground seas are nobody's: airships cross the air, boats the seas.
  - Holdings are saved with the peoples (`layerHold`).
  - The layer views tint held provinces in their realm's colour, and the hover readout names the holder.
- *Roads below:*
  - The Underdark's main roads run through its open caverns and tunnels, province to province. Between two towns below that are joined that way, a realm's orders travel at one and a half times the walking pace.
  - Through solid rock, the only roads are the tunnels the peoples dig (twice the walking pace).
  - Tunnelers can dig out into the rock and found a town there, at the end of the tunnel they dig. Those towns are built along the tunnels.
- *Between layers:* a province's hover readout lists its links.
  - Underdark: the cave entrances and shafts that open into it (ways up to the surface).
  - Canopy: the trunks in it (down to the ground).
  - Any air layer: the ends of vines that reach other layers.
- *Airships:* a town that knows Airships (or Mana airships) sends caravans by air to towns with sky docks or airships of their own.
  - They fly straight through the open-air provinces, over land and sea alike, four times a walker's pace.
  - A town on a sky island trades only by air: by airship, or on its people's wings.
  - Airships show on the map as small gasbags with a gondola, and hovering one says "Airship".
- *Still to come:* armies by airship or through the tunnels, and travel by vine (for now a vine opens the way for settling only).

---

## 6. The builder

### 6.1 Land & Sea (the base)
- **Continents:** flat land, the base everything else is drawn on.
- **Shallow sea:** continental shelves and banks. Reefs can only form here.
- **Deep sea.**

### 6.2 Painted feature brushes

**Look:** realistic painted terrain in every view, with no icons. Forests have their own canopy pattern (a texture of treetops, not tree symbols).

**How they work:**
- You paint, and the program draws realistic-looking terrain where you painted.
- Each feature type is its own layer. Layers stack in order: land, plateaus, hills, mountains, cliffs, canyons, ground cover, water.
- The simulation reads only *which feature is where* (for example, "this spot is mountains": slow travel, poor farming, ore). It never reads a height.

**Brush settings:** size, strength (density or boldness; for mountains, bigger peaks), softness, roughness of the outline, detail scale (the size of individual peaks or bumps), variation (so repeated strokes don't look copied).

**Brushes:**

| Brush | How you use it | Notes |
|---|---|---|
| Mountains | Spray brush (below) | Lit on one side, shadowed on the other |
| Hills | Paint an area | Soft rolling bumps |
| Plateau | Paint the shape of the top | Flat raised top, steep shaded rim |
| Cliffs | Draw a line | Sheer face, inland or on a coast |
| Canyon / gorge | Draw a line | Blocks travel (see 6.6) |
| Ravines | Draw a line | Narrow cracks in the earth; block travel |
| Badlands | Paint an area | |
| Craters | Place or paint | |
| Volcanoes | Their own tool (see 6.5) | |
| Dunes | Paint an area | |
| Glaciers | Paint an area | |
| Salt flats | Paint an area | |
| Marsh | Paint an area | |
| Beach / shoreline | Paint along coasts | Sandy or rocky strip |
| Forest and other ground cover | Paint an area | Canopy texture |
| Giant trees | Their own tool (see 6.4) | |
| Whirlpools | Place at sea | Each has a "dangerous to ships" setting |
| Eraser | Per layer | Removes only the selected layer |
| Blend / smudge | Per layer | Softens edges, pushes paint around |

**How brushes paint (decided after trying Phase 1):** like Wonderdraft or Photoshop. A stroke is a row of stamps laid as you drag; what you see while painting is what stays.
- Land, sea and ground cover are opaque paint.
- **Mountains are a spray brush.** Paint builds up and the crest forms where it is thickest. Painting beside a mountain widens it, over it raises it, and a small, weak brush along its edges adds shoulders and spurs. Ridges and gullies are cut straight down the slopes of whatever shape is built (a **Ridges & gullies** setting). Hills work the same way, lower.
- **Erosion brush:** a spray that cuts gullies, lowers peaks and roughens coasts. Outlines are rough by default (Roughness setting).
- **Look:** shaded relief like an atlas; mountains tinted from olive foothills through tan and rock to snow.
- **Cliffs:** drawn along the top edge; only the face is drawn, on the low side (rock lip, layered face, scree, cast shadow). The high side is implied.
- **Plateaus:** flat top ringed by layered rock faces, scree and a cast shadow; an **Erosion** setting notches the rim. Plateaus, cliffs and canyons all have the Erosion setting.
- **Ramp brush:** draw from the ground floor up onto a plateau or cliff top, or down into a canyon. It joins the two (a graded slope with a worn track) and is recorded as an **access point**: the peoples of the world use ramps to reach these places, and travel through cliffs, rims and canyon walls is open only there.
- **Canyons:** terraced, layered walls, flat floor, side canyons cutting an irregular rim. **Ravines:** narrow, deep, jagged cracks.
- **Craters:** size means meteor size. Small: simple bowls. Large: flat floor, slumped terraces, central peak, rocky layered walls, rays. A new crater blasts away what was there, older craters included.

### 6.2a Mountain zones
Every mountain area has altitude zones, like the bands on a real mountain. They exist only in the simulation and in a view you can turn on; nothing is drawn by height.

| Zone | Travel | Who can settle |
|---|---|---|
| Foothills | Slightly slow | Anyone |
| Highlands | Slow | Most races: villages, mining camps, forts |
| High mountains | Impassable except by roads, passes or able races | Only mountain-adapted races (such as the goat-like race) |
| Peaks | Impassable | Nobody, except special cases |

- **Automatic:** when you paint mountains, zones fill in by themselves: foothills along the outer edge, then highlands, then high mountains toward the middle, and peaks along the crest where the paint is boldest. Bigger, denser ranges get more high ground.
- **Zone brush:** repaint zones by hand (for example a high plateau, or an easier crossing).
- Zones also feed the climate (higher is colder, peaks hold snow) and animals (mountain species live higher up).
- The Rain Shadow Pen stays separate, for rain only.

**Ground cover** (forest, jungle, swamp, dunes, grassland, tundra, ice): either worked out from the climate automatically, or painted by hand. Painted cover overrides the climate in that spot.

### 6.3 Rain Shadow Pen
**Decided (Phase 3 discussion):** painted mountains, plateaus, cliffs, hills and volcanoes cast rain shadows and cool the land by themselves, using hidden climate heights (see 7.7). The Pen is kept for adjusting that: drawing lines where extra high ground should block moisture, overriding a feature's height, and cutting gaps (passes). **Built as one tool** with three modes, High ground, Gap (pass) and Erase; whatever is drawn last wins in a spot, so a gap cuts high ground, high ground fills a gap, and Erase clears both.

A separate tool. You draw lines along crests and edges by hand (never suggested automatically). They tell the climate where high ground is. Nothing is drawn on the map from them.

| Type | Hidden height class (climate only) | Shape |
|---|---|---|
| Low hills | ~0.5 km | Gentle both sides, weak shadow |
| High hills | ~1 km | Light shadow |
| Mountains | ~2.5 km | Full shadow for most air |
| High mountains | ~4 km+ | Full shadow even for moist tropical air |
| Escarpment / plateau edge | ~1.5 km | One-sided: steep face, high flat top behind |
| Coastal cliff | ~0.3–1 km | One-sided: steep face to the sea |
| Plateau (closed outline) | ~1–2 km | Edges act as escarpments; top raised, cooler, drier further in |

**Settings per line:** height class (presets or slider, can vary along the line), slope width on each side, and which side is steep for one-sided types (shown with tick marks like escarpment symbols).

**How the climate uses it:**
1. Moist air hitting the windward slope drops most of its rain in a strip about as wide as the slope. That slope is wet and forested.
2. Only a share carries over. The share depends on the height class and the air: tropical air needs over 3 km to be fully blocked, polar air about 1 km.
3. Behind the line, the rain shadow runs downwind until new moisture arrives.
4. Plateaus and cliffs: rain falls at the steep face; what's left continues across the top, so a plateau gets drier further in.
5. **Gap tool:** cuts a pass in a line so moisture slips through.
6. The same height class cools the land (about 6.5 °C per km) and, later, can make travel harder.

**Seeing it:** a toggle shows the lines, with a rainfall preview that updates as you draw.

### 6.4 Giant trees
- A physical feature, like a mountain. Huge: the crown can reach mountaintops and sometimes the lower sky islands.
- **Species**, for example oak-like, fern-like and mushroom-like. A few types, and for each you choose what it can do:
  - produce (huge) fruit;
  - bark farming (plants that grow on the bark);
  - shelter for certain races;
  - settlements **inside** the tree, **on** it, or **under** it. For example, the mushroom-like tree's crown is wide enough for a smaller settlement on the ground beneath its canopy.
- **Tree settlements:** the biggest settlement in the trunk or centre, with up to towns along the limbs (mainly bird races).
- The tree can't be mined. People can farm its bark, harvest what it produces, and hunt there (especially avian races).

### 6.5 Volcanoes
- Placed anywhere (on mountains or elsewhere). Lava flows are drawn from them the way rivers are.
- Active volcanoes and lava flows produce resources: obsidian, sulfur, pumice and basalt stone, rich ash soil (good farming), geothermal heat and hot springs, gems, rare metals.
- **Eruptions:** a god-mode function. You trigger one, or set them to happen every so often.

### 6.6 Travel blockers
- Canyons and ravines block travel. People cross only where there's an opening, or where the simulation builds a bridge because trade or travel needs one.
- Whirlpools can be set as dangerous to ships, or harmless.

### 6.7 Climate crystals
- Natural formations that change the climate around them. You place them and set strength and reach; nearby crystals add together.
- **Kinds:** heat (sun crystals), cold, rain.
- Example: enough sun crystals in the lakes of a cold continent warm it into a humid jungle.
- Smaller crystals grow around the large ones over time. Small ones can be harvested; large ones cannot.

### 6.8 Water: rivers, lakes, rifts and waterfalls
**Rivers**
- **Drawn by hand:** draw the course yourself.
- **Point mode:**
  1. Click where the river starts (its source).
  2. Click points along the general path you want it to take. The order of the points is the direction it flows: the river runs from the first point down to the last.
  3. It ends when you press Enter after the last point, or as soon as you place a point on water (sea, lake or another river).
  4. The river is then generated through your points, following their direction.
- **How the course is generated (decided):** with no heights, the river uses the painted features as terrain. Between your points it winds through low ground and the valleys between ranges, goes around mountains, hills and plateaus, and follows ravines and canyons where they lead the right way.
- **Joining:** each river that flows into another makes the river below it bigger from that point on.
- Rivers look realistic, winding naturally.
- **Built (Phase 2):** a click near a river (on screen) snaps onto it, so joining is easy. River brush sliders: **Width** (at the source) and **Wandering** (how far it may bend from its course, in miles; 0 = none). A river's width comes from the water it carries: its source width, plus what it gathers along its length, plus every river that joins it. Rivers are drawn a little wider than life on the map, as map makers do, so they read at any zoom. Waterfalls form where a course runs off a plateau top, over a cliff face or into a gorge (only going down; one per drop).

**Rivers drawn by hand (decided, replaces point mode, Wandering and rivers widening by themselves)**
The author's message: rivers had gaps where they met the sea and where they met each other (most plainly once provinces were made), and struggled to widen downstream as rivers joined. Rivers become a plain drawing tool, all by hand:
- **Width is the brush:** the ring on the map is the river's width, bank to bank. Keys [ and ] narrow or widen it, even while drawing, so a river widens downstream where its author widens it. Nothing widens by itself any more.
- **Roughness** gives the banks definition (in and out by up to half the width). No more Wandering.
- **Its width is kept at every point**, source to mouth (for ships and trade on rivers later), and its width at the mouth (for beaches and coasts later).
- **It meets what it ends on:** ended near another river (close on screen), it joins it on its middle line; ended near the sea or a lake, it runs on into it. River provinces reach the coast and the river they join.
- **Rivers too wide to wade part provinces:** borders run along them, never across. Set in the Provinces tab ("Rivers part provinces", 330 feet by default); wide ones still have provinces of their own.
- The rest of the author's list, in order: beaches and coastlines (with river mouths); settlement spots (those by water nearer it, more varied spacing, no empty bands between counties); paths (no crossing a border twice, no missing links); river routes for trade.

**Built: the river brush** (`core/water.ts` `widthAt`, `mouthOf`, `finishCourse`, `runOnToWater`; `core/paint.ts` `widths`; `core/terrain.ts`; `core/finegeo.ts` `ford`, `FORD_KM`; `core/provinces.ts` `fordKm`, river courses; `ui/mapview.ts`, `ui/toolpanel.ts`, `ui/provinces.ts`).
- A river stroke keeps `widths`, one for each point of its course, the brush's width as it was drawn. Everything that asks how wide a river is (the map, climate, geography, provinces) reads it with `widthAt`. Older rivers, routed through points, keep their widths from the water they carry, so old worlds look as they did.
- Drawn with roughness, its banks wander in and out by up to half its width (never drawn narrower than about a point of the map, so a stream still shows).
- Settled when the drag ends: its last point goes onto the nearest point of the middle line of a river it ends within reach of (that river's half width and the larger of 1.5 km, twice its own width, or 14 pixels on screen). Otherwise, ended on land with the sea or a lake within that reach (at least 4 km, or three times its width), it runs on to the water's edge and past it by its width.
- River provinces go a step and a half past the last land point into the sea or lake (and start that far inside a lake a river leaves), and always include the river's very end; their banks are borders only over land.
- Rivers at least `fordKm` wide (0.1 km by default) are traced unbroken on the provinces' grid as cuts: no province grows across one, and borders beside one are laid on its line.

**Built: beaches and coastlines** (`core/coast.ts` `coastOf`, `coastAt`; `core/terrain.ts` `mouth`, `mouthWidth`; `render/paintmap.ts` `shoreline`; the "Under the cursor" readout).
- Every stretch of sea coast has a shore, a band inland from the water's edge, worked out from what meets the sea there:
  - **Ice shore** on an ice cap or glacier.
  - **Sea cliffs** where rock faces, plateaus or high mountains meet the sea.
  - **Rocky shore** by foothills, hills and volcanic ground, and on the odd headland along any coast.
  - **Round a river's mouth: mud flats, salt marsh, or mangroves** (in the tropics). They are deepest at the mouth and thin away along the coast. How far they reach depends on the mouth's width (up to about 6 km), and the silt spreads further for a wider river.
  - **Shingle beaches** on cold coasts (subarctic, tundra).
  - **Sandy beaches** elsewhere, their width varying along the coast (about 130 to 1,500 feet). They are wider either side of a river mouth, from the sand the river brings down.
- A river joining no other (into the sea or a lake) gives the ground round its mouth `mouth` (1 there, fading out over 3 km plus six times the square root of its width in km) and `mouthWidth`.
- The map paints the band from how far each point is from the water's edge, worked out from how fast the ground changes there, so the band is as wide in miles at any zoom (a soft edge a point wide). The readout names the shore under the cursor and how deep it is.
- Lake shores keep their reeds and salt.

**Built: settlement spots by the water, unevenly spaced** (`core/counties.ts` `spotsOf`; `sim/sim.ts` `addDawnCity`, `moveSettlement`).
- A county keeps as many spots as its room, but crowds them closer within walking distance of water (8 km, about 5 miles): up to four times as crowded at the shore, half the spacing. Up to 40% of its spots (was a quarter) stand on its water, the rest filling in the county.
- The crowding also varies from place to place (a slow noise, about 12 km across, the same each time), so the spacing is no ruled grid: nearest neighbours now vary by about a fifth, against a seventh before.
- Each county spaces its spots against those already placed in the counties round it, and evens them out only twice, half way each time (was six times, all the way), so spots keep near the borders and no empty band runs along them.
- On the counties test world: spots within 5 km of a river went from 20 to 39, and from 5 to 10 km from 78 to 100.
- A settlement placed or moved by hand goes straight onto the nearest free spot where it is dropped (only where there are no counties is it first put on the climate's land), so a spot right by the shore is kept.

**Built: paths that keep to the ground** (`core/spotnet.ts` `spotNet`; `core/provinces.ts` `ford`, `fordLines`).
- One rule for every link: each spot walks to its near neighbours (five at most) in its own county and the counties round it, but not to one it reaches by way of another barely out of the way (20% at most). Before, neighbouring counties had one link, between their two nearest spots, so settlements side by side across a border often had no path. Now most neighbouring counties are joined by several.
- A link is kept only if its straight way keeps to its own county, or between neighbouring counties goes from the one into the other once and through no third, and never over the sea or a lake. (The counties' grid is coarse: a stretch under half a point is its roughness.)
- Over a river too wide to wade (its line, kept on the province map), a way is a crossing, where a bridge, ford or ferry goes. It runs only between spots on that river, one on each bank, and other settlements cross by way of those bank towns.
- Each county's spots are all joined up, and no stretch of country is cut off from its neighbours: where a piece would be, it takes its best pair, over the river if need be.
- On a test world with two rivers, measured the same way before and after:

| | Before | After |
|---|---|---|
| Same-county links leaving their county | 829 | 1 |
| Links crossing a border more than once | 99 | 0 |
| Links through a third county | 1,247 | 1 |
| Links over the sea | 38 | 0 |
| Links between counties | 7,588 | 16,961 |

  The network takes under a second to build (a quarter of a second before).

**Built: river routes** (`core/spotnet.ts` `riverLinks`, `netRoute`; `sim/countyroads.ts` `spotVoyage`; `sim/traders.ts`).
- Rivers too wide to wade (the "Rivers part provinces" width, 330 ft by default) carry boats. The spot network gains boat links: down each bank, each spot beside the river (and the port at its mouth) to the next one down it. Where a river runs into another, its last spot links to the next one down the other, on the bank it comes in from. A boat link's length is measured along the river, and it knows which way is downstream (the way the river was drawn).
- Walkers, village paths and county roads never take a boat link. Traders may: a market that knows rafts or sailing opens its trade roads by water where that is quicker, counting a boat link at three quarters of its length (down and back up again against walking there and back).
- On the way, boats go 60 km a day downstream and 20 km a day upstream. The rest of the road goes at the trader's walking pace, as before. A round is out and back, so a river road is quick one way and slow the other.
- A trader carries up to three times as much on a river road, in proportion to the share of the road it goes by boat. Boats don't wear the land into trails. A road mostly by water is called "the river road from … to …", and its card shows how many of its miles are by river.

**Lakes**
- Placed by you, or created automatically by rifts and waterfalls. Rainfall never creates lakes on its own.

**Rifts**
- Sources of fresh water, for example on sky islands. All rifts are the same size, but you can set a larger lake to form around one.
- Permanent rifts, and temporary ones that come and go.
- Rivers flow out of a rift's lake, drawn by hand or by selecting points.

**Waterfalls**
- A river that reaches a sky island edge or a cliff becomes a waterfall automatically. You can also place waterfalls.
- A wider river makes a wider waterfall.
- A lake forms where a waterfall lands.
- The ground under and around a waterfall becomes more fertile and wetter. For example, waterfalls over a desert make an oasis.
- Water is tracked from island to island and from island down to the land.

---

## 6A. Mana, ley lines, world tree roots and rifts

Mana flows through the world along two kinds of lines. Both are metaphysical: they are not physical features on the land. Where lines meet, cross or run alongside each other, more mana is released, shown as a **mana heat map**.

### Ley lines (the traditional kind)
- **Nodes:** special structures such as pyramids, temples, towers (mage towers and schools of magic), dawn cities, and places of mass worship.
- **Natural nodes:** volcanoes, whirlpools and similar features, the poles, and high-pressure zones.
- Nodes connect to each other with ley lines, forming a loose web across the world.
- **Growth:** early in the simulation there are few nodes. As towers, temples and places of worship are built, more connections appear, making more lines and more intersections.
- Paths and intersections carry denser mana: the more lines meet, the stronger the spot on the heat map.

### World tree roots (this world's own kind)
- **Anchor:** you choose one place on the world as the main connection where the world tree's roots enter the world.
- **Main roots:** spread out from the anchor across the surface, following mountain chains, deep seas and coastlines, and running generally away from the anchor.
- **Sprouts:** smaller roots branch off toward nearby areas of note. For example, a mountain range next to one with a main root gets a sprout reaching out to it.
- **Major features:** where roots hit a major feature such as a volcano, they sprout out in several directions.
- **Building:** when things are built, roots branch out to connect to them, or deepen existing connections.
- **Shared targets:** roots from different places can reach the same feature. For example, if mountains A and B both have roots, and mountain C lies between them, roots from both can reach C.
- Wherever roots connect, cross, or travel alongside each other, more mana is released, on the same heat map as ley lines.

### Rifts
- **Permanent rifts** form where mana and intersections are strong enough and nothing is actively using the mana there (such as a city or a mountain range).
- **Short-lived rifts** form the same way, and also when corruption gets too high. They also spawn randomly anywhere else. They don't last long enough to create permanent rivers or lakes.
- **Resources:** rifts yield resources that are rare or impossible to find in the mortal plane. Different rifts give different resources, in different amounts. This makes them great sources of wealth, so settlements and trade routes shift toward them.
- **Water:** some rifts release fresh water (see 6.8).
- **Collecting:** nations and guilds gather rift resources with armies or adventuring parties, and sell them in settlements.

### Holding a rift
When a rift appears, the nation that controls the land can:
- build an **encampment** around it;
- let a **guild** build a guild encampment;
- station a **military encampment**;
- send a **party** every so often to keep its strength down;
- or ignore it.

How long the rift will last and how strong it is decide how often it must be looted or fought to stop the monsters on the other side spilling through.

### When rifts go wrong
1. **Rift break:** the rift becomes too strong.
2. **Monster tide:** if a rift breaks with no defences, or the defences fall, monsters slowly spread out into the land, besieging what they reach.
3. **Monster hordes:** then alphas and strong monster types come through, forming hordes that charge out and destroy settlements, if the tide's sieges hadn't already.

---

### Phase 11 decisions (agreed)
- **Three steps:**
  1. The mana map: ley lines, world tree roots, the heat map, and placing the anchor.
  2. Rifts: where they open, what they yield, and how realms hold them.
  3. Rift breaks, monster tides and hordes.
- **World tree:** optional. You place the anchor in the Mana tab, then grow roots from it or draw them yourself. **Every root can be edited:** added, moved, changed between a main root and a sprout, or deleted.
- **Ley line nodes at the start:** volcanoes, whirlpools, the poles (globe maps only; on a flat map they would draw a fixed line down the middle), high-pressure zones and dawn cities. Each node links to its two or three nearest. Temples (holy sites held) and mage towers add nodes as they are built.
- **What mana does for now:**
  - mana crystal deposits are richer on strong mana;
  - mana-sensitive peoples are drawn to it;
  - towns on strong mana that know ley line mapping raise mage towers;
  - magocracy becomes possible;
  - each province shows its mana.
- **Corruption** builds where mana is drawn on heavily (mage towers, mana tech) and around open rifts, and fades slowly. When high, it opens short-lived rifts (step 2).
- **Rift water** is a spring the simulation knows about (fresh water, better land nearby), not painted rivers or lakes.
- **Holding a rift:** a realm builds an encampment, stations soldiers, sends parties now and then, or ignores it. Guilds come later.
- **Monsters:** a built-in set for each kind of rift (lesser spawn, brutes, alphas), editable later in the Library. Tides spread province by province and besiege towns with the Phase 10 siege rules. Hordes are monster armies that fight with the phased battles.

**Built (step 1)** (src/core/mana.ts, src/sim/mana.ts, src/ui/mana.ts):
- *World tree tools* (Mana tab):
  - **Tree anchor**: one anchor; placing it again moves it.
  - **Root**: a line drawn through points, main root or sprout. Adjust moves or adds points, changes its kind, or deletes it; the eraser deletes a root by tapping it.
  - **Grow roots from the anchor** (2–12 main roots), and **Remove all roots**. Both can be undone.
- *Growing roots:*
  - Main roots step outward from the anchor, at each step choosing among headings near straight on the one with most to follow (mountains, deep sea, coasts), and never turning back.
  - A volcano on the way bursts into four short roots.
  - Mountain ranges near a main root but not on one get a sprout reaching to them.
  - The grown roots are ordinary Root strokes, editable like any other.
- *Ley lines:* every node joined to its two nearest, and a third when nearly as near. The web grows as peoples add dawn cities, temples and towers.
- *Roots reach new places:* a temple or mage tower within about 250 miles of a root gets a sprout from the nearest point on the root.
- *The heat map:*
  - Each line spreads mana about it: about 50 miles for ley lines, 75 for main roots, 45 for sprouts.
  - Each line counts once at each point.
  - Lines reaching the same point add the sum of every pair's product, so crossings and lines running alongside each other are strongest.
  - The anchor and each node add a bump.
  - The result is shown as thin, faint, moderate, strong or intense.
- *Map:*
  - The Mana choice under Map look: Hidden, Lines or Heat map.
  - The Mana tab shows the heat map, roots (green), ley lines (violet dashes), nodes (diamonds by kind) and the anchor (a tree).
  - Mana appears in the Under the cursor panel and on the province card.
- *Simulation:*
  - The land's mana (natural nodes, roots and anchor) is worked out with the environment. The living peoples' nodes are added and the mana worked out again whenever they change.
  - Mana crystal deposits scale with mana, from a quarter to 1.75 times.
  - Mana-sensitive races score land higher on dense mana and lower where it is thin.
  - Each year a town of 400 or more that knows **Ley line mapping**, on mana of at least 45%, may raise a **mage tower**, more likely the denser the mana. The tower becomes a node.
  - **Magocracy** fits a realm with at least one tower and two towns whose capital stands on mana of 50% or more, more so for Mystic peoples.
  - Settlement cards show their tower.

**Built (step 2: rifts)** (src/sim/rifts.ts):
- *Opening* (once a year):
  - A **permanent** rift may open on mana of 75% or more, away from any town (about 50 miles) and off mountains: dense mana that nothing draws on.
  - **Short-lived** rifts open on mana of 60% or more, where corruption reaches 50%, and now and then anywhere (about one year in fifty). They last one to five years.
  - Rifts keep about 190 miles apart.
- *Corruption:*
  - It builds where mana is drawn on: around mage towers, and around towns that work mana crystals or run mana engines (about 75 miles).
  - It also builds around open rifts (about 95 miles), the more the stronger the rift.
  - It fades by 7% a year.
  - It shows under the cursor and on the province card.
- *Kinds* (each with what it gives at full working, in units a year):
  - Ember: rift iron, obsidian, sulfur.
  - Crystal: mana crystals, gems.
  - Verdant: herbs, exotic wood, honey, some mana crystals.
  - Deep: rift iron, mana crystals, silver, gold.
  - Tide: pearls, salt, mana crystals; always a spring.

  Some kinds release **fresh water**: a spring settlers can live by.
- *Holding:* the realm holding the rift's province chooses each year:
  - an **encampment**, if a town of 300 or more is within about 95 miles and the rift is under 70% strength;
  - **soldiers**, for a settled realm within about 190 miles of a strong rift;
  - **parties**, within about 220 miles, going in every year or two;
  - or **nothing**.

  What is gathered goes to the holder's nearest town. Rift iron and mana crystals need **Rift lore** to bring out.
- *Strength:* a rift grows each year, faster on denser mana (permanent about 0.035–0.05, short-lived about 0.07–0.1). An encampment takes off 0.10, soldiers 0.16, and a party 0.08 in the year it goes. At full strength a rift is at breaking point; breaks come in step 3.
- *The rift economy:* new villages prefer spots within about 150 miles of a rift (springs most of all), but never on top of one. A rift's spring counts as fresh water for settling. Rift goods go into the towns' stores, and from there to market and trade.
- *Map and panels:*
  - Rifts are violet eyes, bigger the stronger and red-hot at breaking point. The ring shows how each is held: gold for an encampment, red for soldiers, blue for parties, dark when left alone. Short-lived rifts are dashed, and a blue drop marks a spring.
  - The Peoples tab lists every rift (kind, strength, holder, hold, last year's goods).
  - A province's card shows its rift and corruption.
  - Rifts and corruption are saved with the world.

**Built (step 3): rift breaks, monster tides and hordes**

- *Breaks:* once a year a rift at full strength is tested. A breach wave (about 320 for a permanent rift, 240 for a short-lived one) meets whatever holds it: an encampment or soldiers fight it with part of the holder's nearby warbands. If they win, the rift drops back to 75%. If they lose, or nothing holds it, the rift breaks and a **monster tide** begins.
- *Monster kinds:* each rift kind has its own spawn, brutes and alphas (Ember, Crystal, Verdant, Deep, Tide), with their own might and speed.
- *Tides:*
  - A tide feeds from its rift while the rift stays strong, and slowly wears down otherwise. It loses provinces when it gets too thin, and is capped by its size.
  - It spreads one land province at a time, mostly toward the nearest town.
  - Towns in tide provinces are besieged every month; a small town that loses is overrun and left in ruins.
  - Every three months the realms holding those provinces fight back with half the warbands of their nearby towns.
  - When a tide falls below about 40 monsters it ebbs away and the rift settles at half strength.
- *Hordes:* a year and a half after a break, and every two years after, an alpha leads part of the tide out as a horde. It marches on the nearest town within about 435 miles, fights it, and razes it if it wins. A horde is destroyed when its alpha falls or it dwindles.
- *Map and panels:* tide provinces are shaded dark red; hordes are black shields with a red cross and their alpha's name. The Peoples tab lists tides and hordes, and the hover readout and province card show monsters. Tides and hordes are saved with the world.

## 7. Climate system

Climate is built as a fixed chain of rule-based passes, run once for summer and once for winter, then the two seasons are compared to assign climate zones. The method follows Worldbuilding Pasta's climate series (Part VIa, Part VIb).

### 7.1 Scope decisions
- Two fixed seasons (summer, winter) that the sim switches between. No continuous seasonal simulation.
- The ITCZ is not simulated over time; one position is computed per season from that season's warmest latitudes.
- No third "2 months after peak summer" snapshot.
- Kept: upwelling, downwelling, coastal fog, fisheries.
- Reefs present or absent only; no reef types.
- "Very wet" vs "wet" everywhere, not just the tropics.
- Kept: land vs ocean heating differences, rain shadows.
- Key distances and thresholds are sliders.

### 7.2 Inputs and sliders
**Where climate is computed (no tiles):** an invisible set of climate points about 25–50 km apart, smoothly blended. On a globe they are spread evenly over the sphere. Nothing in the simulation lives on these points; towns, tribes and borders stay at real positions, and the points only answer "what's the climate here?". Every layer is stored per season and per point.

**Fixed inputs**
- Land/sea mask.
- Height information from the Rain Shadow Pen (height class and relief), instead of elevation.
- Latitude of each point.
- Rotation direction (eastward assumed).
- Rotation rate (day length): sets how many circulation cells there are and where their edges sit.
- Axial tilt: sets how far the ITCZ and pressure zones shift between seasons.
- Climate crystals (heat, cold, rain), waterfalls and oases as local modifiers.

**Sliders**

| Slider | Default | Controls |
|---|---|---|
| Moisture carry distance | 2,000 km | How far rain-bearing air travels inland before drying out |
| Moisture blocking relief | 1 km | Height that stops moisture and creates a rain shadow |
| Warm current strength | +15 °C max | Peak warming of coasts by poleward currents |
| Cold current strength | −10 °C max | Peak cooling of coasts by equatorward currents |
| Reef coldest water | 64 °F | Coldest-season sea temperature reefs need |
| Reef warmest water | 86 °F | Warmest-season sea temperature reefs can stand (hotter bleaches them) |
| Global average temperature | 15 °C | Overall warmth; widens the Hadley cell about 1° per 4 °C warmer |
| Altitude cooling rate | 6.5 °C per km | Temperature drop with height class |
| Minimum current travel | 30° latitude | Currents shorter than this get no temperature effect |

### 7.3 Pipeline (per season)
1. Inputs: land/sea mask, Rain Shadow Pen lines, latitude, rotation, global temperature.
2. Idealized wind belts (trades, westerlies, polar easterlies).
3. Ocean currents traced from continents, latitude and wind belts.
4. Base temperature by latitude and season.
5. Temperature corrections: currents, land vs ocean, continentality, altitude, climate crystals.
6. Thermal equator, then ITCZ position.
7. Pressure zones: subtropical highs, subpolar lows, polar highs, winter continental highs.
8. Final seasonal winds and fronts.
9. Upwelling, downwelling, fog and fisheries.
10. Moisture trace and precipitation (dry / wet / very wet), including rain shadows.
11. Climate zones from both seasons.
12. Coral reefs.

Optionally loop back to step 4 once if ice or forest cover changed a lot.

### 7.4 Pressure zones and winds
**Seasons (decided):** ocean currents, winds and high-pressure zones each belong to northern summer, northern winter or both, and each season's climate is worked out from its own set. New ones go into the season shown on the map (or both); the map shows only those of the season being viewed; a picked one can change season or be copied to the other season to adjust there.

**Now drawn by hand (decided).** Winds are drawn with the Wind brush (Climate tab), like ocean currents: a course through tapped points, adjustable afterwards (move or add points, strength, reverse, delete). Every place takes its wind from the drawn winds, the nearest counting most, weakening (but keeping the nearest winds' way) far from them; with none drawn only a light drift of the wind belts remains. A wind carries on only where its lines touch: a line drawn touching another is that wind going on, while a gap leaves two separate winds. Where winds blow head on into each other a front forms (clouds and rain). How far rain reaches is counted from where the air leaves the sea: over the sea its moisture is refilled from the water under it (lots over warm water, little over cold currents or upwelling), and from the coast inland it is spent as rain and fades with distance (the moisture-reach slider), topped up again over lakes and seas. While the Wind brush is in hand, the area each wind holds sway over is shaded grey (the picked one darker); the Air & moisture map shows the moisture the air carries, with each wind coloured by the temperature of the air it carries. Mountains turn the wind a little along a range; air climbing toward a range drops its rain over a windward strip about 200–250 km wide, and the far side is dry. Moisture comes off warm seas (little off cold currents or upwelling) and fades with distance inland (the moisture-reach slider). High-pressure zones are placed with the High pressure brush (strength, reach, season; lows are not placed): they raise the pressure, so the air under them is clear and dry, and the winds are drawn round them by hand. Nothing about winds or pressure is placed automatically, and the older automatic centres described below are no longer used.

**Adapted for this sim (decided, from the pressure-zone packet).** The rule behind all of it: heating makes air rise (low pressure: cloudy, wet, air flows in) or sink (high pressure: clear, dry, air flows out); wind blows from high to low, bent by rotation (right in the north, left in the south; no bend at the equator, most at the poles). Highs spiral outward (clockwise in the north), lows spiral inward (counterclockwise in the north); mirrored in the south.

*Fixed centres, seasonal strength and size.* Pressure centres are placed once from the land and sea, then each season changes how strong and how big they are. Latitudes are for Earth's day; on other day lengths every mark keeps its place within its cell (as for currents). With more cells, the cell edges alternate high, low, high… from the equator outward (Earth: high at 30°, low at 60°).

| Centre | Where it goes | Seasons |
|---|---|---|
| ITCZ (low) | The decided ITCZ path (see below) | Its own summer and winter paths |
| Subtropical highs | One per ocean basin per hemisphere where at least ~3,000 km of open water lies along the first cell edge (30°). Centre at 30°, in the eastern third of the basin, 1,000–2,000 km off the eastern coast, over the cold current from the current rules. With no land on the east side, the middle of the widest open stretch. An oval about 2–3 times wider than tall | Fixed centre. Summer: stronger and stretched poleward to cover about 25–40°. Winter: shrunk to about 20–32°. This gives dry-summer, wet-winter west coasts (Mediterranean) and the seasonal desert edge. A warmer world moves them poleward about 1° per 4 °C above 15 °C |
| Winter continental highs | One per large landmass at 40–60° that is at least ~2,500–3,000 km across. Landmasses joined by land, by shelf (Shallow sea) or by a strait narrower than a slider (default 300 km) count as one. Centre: the point farthest from the sea, pulled toward high ground (high mountain zones, plateaus) | Winter only, and only where the land is at least 5–10 °C colder than the sea at the same latitude (slider). Bigger and higher land, stronger high. Summer: off |
| Summer thermal lows | Hot interiors of large land in the 15–40° band, pulled toward plateaus | Summer only, always on (strength slider). Draw sea air inland: moist air makes a monsoon; over desert with only dry air around they stay dry |
| Subpolar lows | One per ocean basin at about 50–65°, over the western-middle of the ocean near the warm current | Stronger and further equatorward in winter. Where open ocean runs all the way around at that latitude (no land in the way), they merge into a continuous ring of storms |
| Polar highs | One per pole, pulled toward the middle of any land or ice covering it | Strong over land and ice, weak over open polar sea. On flat maps the pole is placed even when it lies off the map, so its winds still reach the map |

*Pressure field and winds (on the climate points, no tiles).*
1. Add a smooth bump for each centre (up for highs, down for lows, sized and weighted for the season) to make a pressure field.
2. Wind flows from high to low, turned by rotation: strongly away from the equator, nearly straight across it. How strongly depends on day length and planet size. Globes use their own size. Flat maps have an optional planet size setting in World settings: when it is off, the climate assumes an Earth-sized planet (slightly less exact, but fine).
3. Where wind crosses the equator, its east–west bend flips. This gives monsoon directions by itself: a SE trade crossing north becomes a SW wind.
4. Mountains: a range at a shallow angle to the wind steers it along the range; a range across the wind lets the wind through but takes its moisture (rain shadows).
5. Prevailing winds come out of this as trades (0–30°, from the NE in the north, the SE in the south), westerlies (30–60°, from the SW and NW; stormy, strongest in winter) and polar easterlies (60–90°).

*Monsoons.* Strongest with a large landmass at 10–30°, warm sea on its equator side, high plateaus, and large tilt. Weak or absent on small continents, land far from the tropics, coasts facing cold currents, and low-tilt worlds. Summer: thermal low plus the ITCZ over land, wind from sea to land, wet season. Winter: land cools, a high may form, wind from land to sea, dry season.

*Fronts.* Rainy boundaries handed to the rain pass:
- Polar front: where the westerlies meet polar air, about 50–65°; reaches about 30–40° in winter, pulls poleward in summer. Stronger where cold land sits next to warm sea in winter. In winter it brings most of the rain to mid-latitude west coasts.
- Between neighbouring highs: where their winds meet, placed closer to the western high, slanting equatorward at its west end and poleward at its east end.

*Order per season:* wind belts → currents → temperature → ITCZ path → pressure centres → pressure field and winds → equator flip → fronts → upwelling, then rain.

*Map view "Pressure & winds":* H and L marks for each centre (sized by strength), soft shading for high and low pressure, wind arrows, the ITCZ path, and fronts shown as a soft grey zone between the air masses (no weather-map symbols); summer or winter.

*Sliders:* subtropical high strength, continental high threshold (°C colder than sea, default 7), thermal low strength, polar front shift by season, landmass joining gap (default 300 km). Rotation strength follows day length automatically.

**General notes (from the Worldbuilding Pasta method):**
Pressure zones are placed fresh each season, not from a fixed latitude table. Air flows from high to low pressure; Coriolis deflects it right in the north and left in the south.

| Zone | Latitude | Summer vs winter | Air | Weather |
|---|---|---|---|---|
| ITCZ (low) | 0–10° over ocean; up to 20–25° over land in summer | Follows each season's warmest latitude | Rising | Very wet |
| Subtropical highs | ~25° in winter, ~35° in summer; over the eastern side of oceans, on the cold leg of each gyre | Poleward in summer | Sinking | Dry |
| Subpolar lows / polar front | ~50–65° | Stronger and further equatorward in winter | Rising | Stormy, wet |
| Polar highs | 75–90° | Little shift | Sinking | Cold, dry |
| Winter continental highs | Interiors of large landmasses ~5–10 °C colder than ocean at the same latitude | Winter only | Sinking | Cold, dry; air pushed offshore |
| Summer thermal lows (optional) | Hot continental interiors | Summer only | Rising | Draw monsoon air inland |

- **ITCZ per season (decided, replaces "warmest latitude per column"):** one path per season running the full width of the world. Summer sits in the northern hemisphere, winter mirrors it into the southern one with the same rules.
  - **Tilt sets the limit.** The path never goes further from the equator than the axial tilt (23.5° on Earth), except a few degrees past it over hot interiors and big plateaus. Zero tilt keeps it on the equator.
  - **Over open ocean** it sinks toward its lowest point: 5° from the equator on Earth (5°N in summer, 5°S in winter), scaled with tilt (about a fifth of the tilt).
  - **Over land** it climbs toward the tilt line.
  - **Width decides how far it gets.** It starts ramping up while still at sea as it nears a coast (ramp distance slider, default 500 km), peaks at the middle of the landmass, and drops back to meet the sea on the far side. A wide ocean lets it sink all the way to 5° in its middle; narrow seas and small islands move it only in proportion to their size. Sliders: land width for full reach (default 2,500 km) and ocean width for full reach (default 4,000 km).
  - **Only land in the band counts:** land between the equator and the tilt line in that season's hemisphere. A big landmass in the 10–30° band with ocean on its equator side gives the biggest swing and the strongest monsoon.
  - **Cold currents and upwelling** near the equator hold it away from the equator: over the eastern side of oceans it stays about 5–10° into the summer hemisphere and resists crossing.
  - **Hemisphere imbalance:** if one hemisphere has much more land, both paths shift a few degrees toward it (about 5°N on Earth).
  - **Plateaus** add pull. The path is smoothed so it never zigzags; it joins up across the edges on wrapping maps.
  - **Off a flat map's edges** counts as open ocean. Orbital eccentricity is left out.
- **Rotation around pressure centres:** highs spiral outward, clockwise in the north, counterclockwise in the south; lows spiral inward, the opposite way.

**Prevailing winds** (named by the direction they blow from)

| Belt | Latitude | Northern Hemisphere | Southern Hemisphere |
|---|---|---|---|
| Trades | 0–30° | From the NE | From the SE |
| Westerlies | 30–60° | From the SW | From the NW |
| Polar easterlies | 60–90° | From the NE | From the SE |

- **Monsoon flip:** trades blow toward the ITCZ, not the equator. When the ITCZ moves into the summer hemisphere, the other hemisphere's trade wind crosses the equator and curves east: a SE trade becomes a SW onshore wind. Those coasts are wet in summer and dry in winter.
- **Fronts:** where winds from two neighbouring highs meet, place a front closer to the western high. Fronts are rainy zones used by the precipitation step.
- **Mountains:** a range at a shallow angle to the wind steers it along the range; a range across the wind doesn't block the wind itself, only its moisture.

**Rotation rate changes the cell edges**

| Day length | Cell boundaries |
|---|---|
| ½ day | 25°, 40°, 55°, 70° (five cells per hemisphere) |
| 1 day (Earth) | 30°, 60° |
| 2 days | 40°, 70° |
| 4 days | 55° (no polar cell) |
| 16 days | ~70° |

### 7.5 Ocean currents
**Decided rules (these override the general notes below where they differ).** Colours on the map: black = neutral, red = warm, blue = cold. Latitudes below are for Earth's day length; they move with the cell edges for other day lengths.

*Where currents can flow.* Only over Deep sea paint (deeper than about 200 m). Shallow sea paint is the continental shelf: currents run along its edge, never across it. Passages between landmasses let part of a current through only if a deep-water gap is wide enough (slider); otherwise the gap is a wall.

*Equatorial currents (black, neutral).* One each side of the equator, about 5–20°, driven west by the trades; wide, slow, steady. They warm the whole way across, so the west side of every ocean has the warmest water and higher sea level.

*Equatorial countercurrent (black, neutral).* Runs east under the ITCZ, between the two equatorial currents: narrow and fairly fast, carrying piled-up warm water back east. Strongest when the ITCZ is far from the equator; weak or gone when the ITCZ is within about 3°. Where it reaches the far coast it turns along the shelf edge, splits north and south, pushes back the cold current and its upwelling at that latitude (a warm, rainy pocket on an otherwise cool, dry coast: warm anomaly, seeds "wet", cancels upwelling while strong), then mostly turns back west into the equatorial currents, closing the loop. Where it weakens seasonally, the cold current takes back over, so that coast swings between a warm wet season and a cool dry one.

*Hitting a shelf: splits.* A current meeting the shelf edge head-on splits both ways along it. Each branch is weighted by the coast's angle (a coast slanting toward one pole sends more water that way) and by which side the ITCZ is on that season.

*Warm boundary currents (red).* When a westward equatorial current hits a shelf it splits and turns red, carrying warm water poleward along the coast to about 30°.

*Crossing the sea (westerlies, 30–60° cell).* The warm water then crosses the ocean eastward at about 40–50°, keeping a slight poleward slant, so it arrives near 50° on the far side. If a continent blocks it from getting that far poleward, it simply follows the coast east to the other side of the sea.

*Far side at 40–50°: splits again.* Cold (blue) equatorward along that coast, back to the equatorial current, closing the subtropical gyre; warm (red) poleward to about 70–80°.

*Polar easterlies.* At 70–80° the easterlies push the water back west across the sea. Where it hits a shelf it splits again: cold (blue) equatorward, closing the subpolar gyre.

*Polar current.* Above that, a neutral (black) current circles the pole east to west.

*Mid-ocean currents and nearby land.* A major current crossing open ocean on its own (no landmass in its path), with a substantial landmass directly poleward or equatorward of it within 50° of latitude, splits off a branch that runs to that land's shelf and then back the opposite way to the current it came from, completing a gyre. The branch takes the opposite temperature from its parent: warm currents send off cold branches, cold currents send off warm ones, so every gyre has a warm side and a cold side. Neutral currents (the equatorial and polar ones) are the exception: branches meeting them become neutral. The reverse also holds: a current running along a continent within 50° of a major ocean current turns out to meet it and joins it.

*Day length moves the marks.* The latitudes above are for Earth's day (cell edges at 30° and 60°). On other worlds each mark keeps its place within its cell: warm boundary currents run up to the first cell edge; the crossing happens a third to two-thirds of the way through the next cell; the poleward branch reaches a third to two-thirds of the way from the last cell edge to the pole. Faster spin adds cells, so more, narrower gyres stack up toward the poles; slower spin removes them.

| Day length | Cell edges | What the currents do |
|---|---|---|
| ½ day | 25°, 40°, 55°, 70° | Warm currents up to 25°; crossings near 30–35°; an extra gyre between 40° and 55° that alternates warm and cold sides; poleward branch to about 75–80° |
| 1 day (Earth) | 30°, 60° | As above: up to 30°, crossing at 40–50°, poleward branch to 70–80° |
| 2 days | 40°, 70° | Bigger subtropical gyres: up to 40°, crossing at 50–60°, poleward branch to about 80–85° |
| 4 days | 55° | One huge gyre per ocean: up to 55°, crossing near 65–75°, no polar easterlies, so water circles near the pole instead of returning west |
| 16 days | ~70° | Almost one ocean-wide loop per hemisphere; up to about 70°, crossing near 75–80° |

*Seas closed off from the equator.* Where a sea is cut off from the equator (by continents or their shelves, which count the same), the polar currents send cold water down its western side, following the rules above; on meeting a shelf it turns east and warms, then heads poleward again to rejoin the polar flow: a gyre of its own.

*Shelf water.* Shelf temperature blends the nearby current with local sun heating, weighted by distance from the shelf edge. A narrow shelf brings the current's warmth (and rain) right to the coast; a wide shelf softens it and is warmed more by the sun (prime reef country where the equatorial current arrives).

*Reefs.* Best on warm, wide, shallow shelves where the equatorial current arrives; also near the countercurrent's landfall if the water stays above the reef temperature in winter.

**General notes (from the Worldbuilding Pasta method):**
A current's temperature is relative to where it is now:
- **Warm:** moving poleward, carrying water warmer than the local latitude.
- **Cold:** moving equatorward, carrying water colder than the local latitude.
- **Neutral:** moving east or west at roughly constant latitude. Keeps its anomaly for about 10° of latitude after turning, then matches local temperature.

**Segments of a basin** (Northern Hemisphere; mirror for the Southern)

| Segment | Latitude | Direction | Temperature | Coast affected |
|---|---|---|---|---|
| Equatorial current | ~5–20° | Westward | Neutral, warming as it goes | Western side of the ocean |
| Equatorial countercurrent | ~3–10° (ITCZ side) | Eastward | Warm | Eastern side of the ocean |
| Western boundary current | ~10–40° | Poleward; narrow and fast | Warm | East coasts of continents |
| Mid-latitude drift | ~40–50° | Eastward across the ocean | Mildly warm | Arrives at the far west coast |
| Poleward branch | ~50–70° | Poleward along the coast | Warm; strongest (up to +15 °C, peaking near 60°) | High-latitude west coasts |
| Eastern boundary current | ~45° down to ~15° | Equatorward; broad and slow | Cold, with upwelling | West coasts of continents |
| Polar return current | ~60–80°, then down the coast | Westward, then equatorward | Cold (up to −10 °C, peaking near 60°) | High-latitude east coasts |
| Circumpolar current | Any band with no land in the way | Eastward all the way round | Cold | Isolates the pole, making it colder |

**Gyres:** subtropical (~10–45°) clockwise in the north, counterclockwise in the south; subpolar (~45–70°) the opposite.

**Tracing**
1. One eastward countercurrent per ocean along the equator; it splits into two westward equatorial currents where it hits a coast.
2. Where an equatorial current reaches a continent's east coast, it turns poleward as a warm western boundary current, a few hundred km offshore.
3. In the westerly belt it turns east, leaves the coast at 40–50° and crosses the ocean.
4. At the far coast it splits: one branch runs equatorward (cold) back to the equatorial current; the other runs poleward (warm).
5. If no land or sea ice blocks it, the poleward branch reaches ~80°, turns west and comes back equatorward (cold).
6. Sea ice forms where the sea stays below −2 °C in summer and blocks currents like land.
7. Bays and small seas take the effect of whatever current passes their mouth.
8. Conserve mass: every current entering a basin needs one leaving it.

**Short currents:** currents travelling under ~30° of latitude (slider) have no temperature effect; they arrive about as warm as their surroundings.

**Temperature correction:** anomaly = sea temperature at the latitude the water came from minus sea temperature at its current latitude; decay with distance travelled since the current last turned; apply to coastal land, scaled by how onshore the wind is.

**Map edges:** on a flat map, follow the world's edge setting (wrap east–west, or off-map has no effect).

### 7.6 Upwelling, downwelling, fog and fisheries
**Adapted for this sim (decided).**
- Each coastal sea point gets one state per season from the decided wind along the coast: surface water is pushed to the right of the wind in the north (left in the south). Pushed out to sea: upwelling; piled against the coast: downwelling.
- Stronger with steady winds (trade coasts most), a cold current along the coast, and a narrow shelf. Cancelled where the countercurrent lands while it is strong. Monsoon winds can switch a coast between upwelling and not, season by season.
- **Equatorial upwelling:** the trades also raise a strip of cold water along the equator on the eastern side of oceans; this is what holds the ITCZ away from the equator there.
- **Fog** over upwelling coasts is shown as a soft white haze along the coast in the map looks.
- Effects as in the table below: rich fishing, fog, cooler and drier coast, reefs blocked (especially in winter).

Each coastal ocean point gets one state per season, from the wind direction along the coast.

| | Upwelling | Downwelling |
|---|---|---|
| Cause | Wind parallel to the coast with the coast on the wind's left (north) or right (south); surface water pushed offshore | Wind parallel the other way round; surface water piles against the coast |
| Water | Cold, nutrient-rich deep water rises | Warm surface water sinks; nutrient-poor |
| Fisheries | Rich, especially in summer | Poor |
| Fog | Frequent where warm air passes over the cold water | None |
| Coast climate | Cooler and drier | Unchanged |
| Reefs | Suppressed, especially in winter | No harm |

Typical upwelling coasts: west coasts at ~15–35°, under the cold eastern boundary currents.

### 7.7 Temperature
**Adapted for this sim (decided).** Worked out for summer and winter on the climate points.
1. **Base by latitude and season:** the warmest band follows the sun toward the summer pole as far as the tilt allows; the world's average temperature shifts everything (a warmer world also pushes the subtropical highs poleward about 1° per 4 °C).
2. **Land vs sea:** land swings further toward each season's extreme than sea.
3. **Distance from the sea, measured upwind** along the decided winds: the longer the trace back to the sea, the bigger the summer–winter swing. High ranges cut sea air off near the coast.
4. **Currents:** the red and blue currents warm or cool nearby coasts, scaled by how onshore the wind is and by shelf width (narrow shelf strong, wide shelf soft).
5. **Height:** cools about 6.5 °C per km (slider), using hidden climate heights for painted features:

| Painted feature | Climate height |
|---|---|
| Hills | 0.3–0.5 km |
| Foothills | 0.5 km |
| Highlands | 1.5 km |
| High mountains | 3 km |
| Peaks | 4.5 km |
| Plateau | 1–2 km, by its Strength |
| Volcano | By its zone, like mountains |
| Rain Shadow Pen line | Overrides any of these |

6. **Climate crystals:** heat and cold crystals add their local change.
7. **Ice:** land where summer stays below freezing is ice cap; peaks keep snow where their summer is below freezing; sea ice follows the decided sea ice rules.
8. **Winter snow cover:** where winter is below freezing and wet, the ground is snow-covered in winter: white on the winter map, and slower winter travel later.

**Units:** temperatures are shown in °F only.

Per season: base temperature by latitude, then corrections for currents, land vs ocean, continentality, altitude (height class) and climate crystals.

- **Land vs ocean:** each point has a heat capacity (land low, ocean high); land moves further toward each season's extreme. Without this, interiors match coasts, continental climates never form, the ITCZ can't swing over land, monsoons are weak, and winter highs never form.
- **Continentality:** for each land point, trace back along the prevailing wind to the nearest ocean; a longer trace means a bigger summer–winter swing.
  - Westerly belt (~35–60°): ocean air reaches 500–1,500 km inland from west coasts on flat land; a range over ~1 km stops it near the coast.
  - East coasts in the westerly belt are already continental (offshore wind).
  - Trade belt (~0–30°) reverses: east coasts get ocean air, west coasts are dry.
- **Altitude:** about 6.5 °C per km of height class (slider). Roughly, 1 km acts like moving 8° poleward.
- **Sky layers:** colder and windier with each layer up.

**Sea ice (decided)**
- The bulk of the sea ice lies between 70° and 80°.
- It reaches further equatorward as a thin strip along cold-current coasts, at most down to the 45° latitude line (how far it gets depends on how cold that coast's current and winters are).
- Warm currents eat it away and cold currents build it up. It never vanishes because of a warm current; there is just less on the warm side and more on the cold side.
- A warm current crossing the sea corrals the ice: in summer it stops the ice from crossing that current.
- Winter: more ice, its edge toward 70° and beyond, and the cold-coast strips reach further. Summer: the edge pulls back toward 80°, more so where warm currents run, and the strips shrink.

**Ice**
- No ice-free land below 0 °C in summer; no land ice above 0 °C in summer.
- Sea ice where the sea stays below −2 °C (permanent if in summer, seasonal if only in winter).
- Lowland ice past ~40° from the poles risks a runaway snowball planet.

### 7.8 Precipitation
**Adapted for this sim (decided).** Worked out for summer and winter.
1. Moisture starts at the sea, strongest off warm water and warm-current coasts with onshore wind, and is carried along the decided winds, fading over the moisture carry distance (slider).
2. Wet: the ITCZ band (very wet), the grey front zones and the polar front belt, and monsoon rain drawn inland by summer thermal lows where the arriving air is moist.
3. Dry: under the subtropical highs (at their seasonal size), winter continental highs, and cold upwelling coasts (fog, little rain).
4. Rain shadows from painted features and Pen lines: rain falls on the windward slope (peaking at about 1–1.5 km of height; air above about 4 km is dry); behind, dry until new moisture arrives.
5. Lakes, rivers, waterfalls (oases) and rain crystals wet the ground near them. The world's Rainfall setting shifts the carry distance and thresholds.
6. **Shown as a rainfall heat map** (a continuous scale from dry to very wet), while the climate and simulation keep the three main types per season: dry, wet, very wet.

Each land point gets one state per season: dry, wet or very wet. Moisture is stored as a number while tracing, then thresholded (keeping the option of real rainfall figures later).

1. **Warm coasts:** seed "wet" on coasts with warm currents (including equatorial currents) and onshore wind. Carry it downwind until it hits a front or the ITCZ, crosses relief above the blocking slider, or exceeds the carry distance. Ignore enclosed seas.
2. **ITCZ zone** (about ±15° around it; wider on the western side of large oceans, cut back near subtropical highs): wet → very wet. Cold-current coasts with onshore wind also seed "wet" here.
3. **Frontal zones** (wider when the two highs are far apart): wet → very wet; add "wet" from onshore cold-current coasts within the carry distance.
4. **Mountains (windward):** where wind meets relief above the blocking slider, upgrade a strip a couple of hundred km wide on the windward side. Add new "wet" if the air has come no more than ~3,000 km from the sea and hasn't crossed a major range.
5. **Polar front zone** (pole to ~40° in summer, ~30° in winter): no very wet; adds "wet" from all coasts, even with offshore wind: ~2,000 km downwind, ~1,000 km upwind.
6. Everything left is dry.

Rain crystals and waterfalls raise wetness locally. The rainfall override shifts the carry distance and thresholds.

**Rain shadows:** crossing relief above the blocking slider drops most moisture on the windward slope and carries only a little over. Rain peaks at about 1–1.5 km of relief; above ~4 km the air is dry. Moist tropical air may need more than 3 km for a full shadow; dry high-latitude air only about 1 km.

**Sanity check:** heavy rain along the ITCZ deep into continents, on mid-latitude east coasts in summer, and on high-latitude west coasts in winter.

### 7.9 Climate zones
**Adapted for this sim (decided).**
- **14 zones:** tropical rainforest, tropical monsoon, tropical savanna; hot desert, cold desert, hot steppe, cold steppe; Mediterranean, humid subtropical, oceanic; humid continental, subarctic; tundra, ice cap. (Full Köppen detail isn't needed.)
- **Rules in °F:** ice cap: summer below 32 °F; tundra: summer 32–50 °F; tropical: winter at or above 64 °F; temperate: winter at or above 32 °F and summer at or above 50 °F (hot summer at 72 °F); continental: winter below 32 °F, summer at or above 50 °F (humid continental if summer reaches about 66 °F, otherwise subarctic). Rain rules follow the order below; deserts get a steppe border about 60–190 miles wide in the tropics and twice that at higher latitudes, thinner on steep slopes.
- **Mountains** have no zone of their own: their hidden climate heights cool them, so they step through the zones on the way up.
- Zone boundaries are blended over a short distance. The Climate zones view has a legend, and the readout names the zone with both seasons' temperature and rain.
- **Oases:** a waterfall oasis or a lake in a desert stays desert, but the ground near it is more fertile and more livable (for farming and settling).
- **Painted cover vs. zone:** the zone (and its temperature and rain) always comes from the climate; painted ground cover decides what grows and how it looks there. A zone only changes if the climate changes.
- **New ground cover types,** both automatic and as brushes: savanna (grass with scattered trees), dry scrub (Mediterranean), conifer forest / taiga, steppe grass, rocky desert. Trees and shrubs are part of each cover's texture, never drawn as symbols.
- **Checked against the 14-climate list (built):** hot vs cold desert and steppe split by the coldest season (at or above 0 °C is hot); rainforest needs very wet in both seasons, monsoon very wet in the rainy season only, savanna wet in the rainy season and dry in the other; steppe borders are about 200 km round a hot desert and 400 km round a cold one (half on steep slopes, 1.3× on gentle highlands), and desert that catches some rain in its wetter season fades to steppe.
- **ITCZ drawn by hand (built):** the ITCZ brush (Climate tab) draws the belt for a season (or both). Where the line runs it replaces the automatic path; past its ends the belt eases back to the automatic one over about 1,500 km. With the ITCZ brush in Drag mode (its default) the belt for the season shown appears as a yellow line with dots: drag any dot (or tap the line to add a bend) to move it where it should be; the first drag turns the worked-out path into a line of its own. "Reset to automatic" gives it back to the climate. Draw new line draws a partial line instead.
- **World tab (built):** a tab of the tools panel with everything that changes the whole world's climate, applied as you go: tilt, day length, average temperature, rainfall, the life balance, rain travel distance, rain shadow height, cooling with height, current strengths, the coral reef comfort zone and the automatic ITCZ's tuning. World settings keeps the name, the map's place, the spin and the planet's size.
- **Life balance (built):** −100 to 100, 0 changes nothing. Above 0, highs, rain shadows and cold coasts dry the land less, moisture travels further, and the driest places gain the most rain, so deserts shrink and living climates spread; below 0 the reverse.
- **Reference image (built):** a picture (an atlas page, a sketch, Earth) laid over the map to paint from: imported in the View panel, moved and stretched by dragging or by fields, faded by opacity, saved with the world (scaled to at most 2,048 px). The simulation never reads it.
- **Automatic ground cover (built):** each climate point gets a main cover and a second cover that shows in patches by its share, from its zone, both seasons' rain and warmth, and its height. Rainforest: jungle (cloud forest on high slopes). Monsoon: jungle with dry-season woods. Savanna: savanna, woodland toward the wet side, open grass toward the dry side. Hot desert: dunes on low ground, rocky desert higher up. Cold desert: rocky desert with thin steppe. Steppes: steppe grass, with savanna or scrub (hot) or taller grass (cold). Mediterranean: scrub with woods on wetter or higher ground. Humid subtropical: forest, grass where a season runs dry. Oceanic: forest with moors on hills. Humid continental: forest, prairie where summers are drier, conifers where summers are cool. Subarctic: taiga, opening to tundra near the tree line. Tundra: tundra with lasting ice where summers barely thaw. Ice cap: ice. Painted cover still overrides it, and the readout names the automatic cover where nothing is painted.

From each point's warmest and coldest season temperatures and its summer and winter precipitation states.

| Group | Rule (season mean) |
|---|---|
| Tropical (A) | Coldest season ≥ 18 °C |
| Temperate (C) | Coldest ≥ 0 °C and warmest ≥ 10 °C; hot summer if warmest ≥ 22 °C |
| Continental (D) | Coldest < 0 °C and warmest ≥ 10 °C; humid continental if warmest ≥ ~18–20 °C, else subarctic |
| Tundra (E) | Warmest 0–10 °C |
| Ice cap (E) | Warmest < 0 °C |

**Precipitation rules, in order**
1. Tundra and ice cap: keep.
2. Arid (B): dry both seasons → desert, wrapped in a steppe border (~100–300 km in the tropics, about twice that at higher latitudes; thinner on steep slopes). Hot desert in A and C bands, cold desert in D.
3. Continental: the rest stay humid continental or subarctic.
4. Temperate: dry summer + wet winter → Mediterranean; wet summer → humid subtropical (hot summer) or oceanic (cool summer).
5. Tropical: very wet both → rainforest; wet both → monsoon; wet + dry → savanna; very wet + wet → rainforest near the equator, monsoon toward the edges; very wet + dry → monsoon near coasts or mountains, savanna inland.
6. Touch-ups: keep a continuous rainforest → monsoon → savanna → arid sequence; make sure big deserts near 20° reach the west coast.

**Earthlike sanity check**

| Zone | West coast | Interior | East coast | Notes |
|---|---|---|---|---|
| Tropical | 0–~15° | 0–~20° | 0–~25–30° | Shrinks fast with altitude |
| Arid | ~15–30°, reaching the coast | 15–35°; also 35–50° in rain shadows or far inland | Usually absent | Biggest deserts touch west coasts |
| Mediterranean | ~30–45° | — | — | West sides only |
| Humid subtropical | — | ~25–35° | ~25–40° | East-coast twin of Mediterranean |
| Oceanic | ~40–60°; to ~70° with a strong warm drift | Fades 500–1,500 km inland | Rare | Needs onshore westerlies |
| Continental | Only behind mountains | ~40–70° | ~35–60° | Needs a landmass a few thousand km wide |
| Tundra | ~65–75° | ~65–75° | ~55–70° (cold current) | Also high mountains |
| Ice cap | Above ~75° or high plateaus | | | |

West coast pattern: tropical → arid → Mediterranean → oceanic → subarctic. East coast: tropical → humid subtropical → continental → subarctic.

### 7.10 Coral reefs
**Adapted for this sim (decided).**
- A reef forms on Shallow sea where the water stays within the reefs' temperature range all year, and there is no winter upwelling (except the warmest near-equatorial water).
- **Temperature range sliders:** coldest water reefs thrive in (default 64 °F, the coldest season must stay at or above it) and warmest water they thrive in (default 86 °F; hotter water bleaches them, so the warmest season must stay at or below it).
- Best on wide warm shelves where the equatorial current arrives, and near the countercurrent's landfall; warm currents push them poleward along east coasts, upwelling keeps them off west coasts.
- **Big river mouths** dump mud that kills reefs near them, scaled by river width.
- **Look:** still one type in the data, drawn as a turquoise textured band along the outer edge of wide shelves (barrier look), hugging the coast on narrow shelves, and ringing small islands.
- **Reef brush:** add or remove reefs by hand (overrides the climate there).
- **For the simulation:** reefs are a hazard to ships (like whirlpools), give rich fishing, and yield coral, pearls and shells.

A sea point has a reef when all three hold (no reef types):
- Coldest-season sea temperature ≥ the reef slider (18 °C).
- No upwelling in winter (except the warmest near-equatorial water).
- Shallow sea (painted Shallow Sea, standing in for water under ~50 m).

Warm western boundary currents push reefs poleward along east coasts; cold upwelling keeps them off west coasts. Penalising points near large river mouths for sediment is an optional extra rule.

### 7.11 Left out and caveats
- Left out: El Niño-type reversals, lee cyclogenesis, reef types, the third snapshot, continuous seasons.
- The rules hold for Earthlike worlds; very high tilt, unusual day lengths, tidal locking or mostly-land planets break them (Part VIc).
- Most numbers are Earth-fitted rules of thumb, which is why the key ones are sliders.
- To tune: run Earth's terrain through it and compare with real climate maps or the koppenpasta tool.

---

## 8. Simulation

### 8.0 Population density, settlements, borders and roads (rework, agreed with the designer)

This reworks a large part of the simulation. Where it disagrees with the older sections below
(8.4 clans and tribes, 8.6 territory, 8.6a provinces, 8.7 settlements, 8.10 travel, and the roads in
8.4h), this section wins.

**Four forms of people**
- *Tribes and clans* are physical bands, as now: a marker on the map that moves (summer and winter grounds), hunts, gathers, raids and settles down.
- *Wilderness density:* the small family groups living out in the wild, simulated as a population density over the land, one map for each race.
  - It spreads slowly into land the race can survive on (climate, food, water, the terrain it likes) and dies out where it can't. It never turns back into tribes.
  - It starts only from something: a dawn city, a pre-placed settlement, or where a tribe settles down. Nothing is scattered over the world at the start.
  - Hunting thins the game and gathering thins the wild plants, so the density falls back or spreads outward to where there is still food. A big hunting people ends up spread wide.
  - Races share land if they can live together (attitude and culture). If they can't, the stronger-growing density pushes the other out.
- *Settlements* grow out of the density: villages, then towns, cities and dawn cities.
- *Realms* (clans that have organised a government) hold land and rule settlements, as now.

**The density map (View)**
- Total population: everyone living in an area.
- One race at a time: where that race lives.

**Settlements**
- *Founding:* where wilderness density passes a threshold, a village forms at the best spot nearby (water, coast, soil, game, resources, defence, the people's own preferences). Some of the density is used up to found it.
- *Who it belongs to:* the clan or realm whose land it is in. In land nobody holds, it stands on its own.
- *Growing:* villages grow into towns and cities, as now.
- *Joining:* when a town forms, every village within a day's walk joins it (a day's ride if the town has mounts), unless another town already claimed it.
  - Joined villages still show on the map, but their farming, gathering and goods go into the town's stores, and the town's economy runs as one.
  - The simulation then tracks one economy, not many.
- *Feedback:* a bigger settlement pools and trades more, so life is easier around it. Density rises faster there and more villages form, joining it straight away.
- Later, villages also form along busy roads.

**Provinces: information, names and clean borders**
- *What they keep:* terrain, names, a climate summary, and totals worked out from the map inside them: population by race, game, wild food, wood, resources.
- *Regrowth:* game, wild plants, fish and wood are used up and grow back, each at its own pace (a season for wild plants, a few years for fish, decades for wood). Mines and quarries never run out for now.
- *Claiming:* a tribe, clan or realm can claim a whole unclaimed province, so borders have no gaps or slivers. Province lines are not front lines: armies don't push or take land province by province.

**Land and borders**
- *What a realm holds:* the land its people actually live on and use. That is its settlements and their reach (with their joined villages), plus wherever its people are the strongest presence in the wilderness density.
- *Filling gaps:* an unclaimed province bordering a realm's land, and mostly enclosed by it, is taken whole. Edges in empty country settle on province lines.
- *Where realms meet:* the border sits where each side's presence is stronger (settlements count most, then density), drawn faded where contested. It moves without war as populations grow, shrink, mix or push each other out.
- *War* moves borders by taking settlements, which carry the land around them (with their joined villages). Defeated people then fade, flee, or stay, depending on whether they can live under the victors.
- *Peace:* treaties hand over settlements, and their land goes with them.

**Roads**
- *Village paths:* short, straight paths from a town to its villages and farmsteads, within a day's walk or ride. They count as part of the town; no trader makes them.
- *Traders find the routes:*
  - On early trips a trader takes the easiest way across the land (slope, rivers, forest, marsh, passes), so routes follow the terrain, never a straight line.
  - Each trip wears the route, which becomes a trail, then a track, then a road as it is used and built up.
- *Reusing and branching:* worn ways are cheaper to travel, so a trader going somewhere new follows existing roads as far as they help, then breaks off on a new path. Over time the branches make a network.
- *Better routes win:* when a much better way is found (a new bridge, a pass road, a shorter branch), traffic moves to it and the old road fades.
- *Building:* realms only build up and keep up roads that are already in use. No roads to every town, and none hundreds of miles long in a straight line.
- *Other users:* armies, migrants and messengers use the same roads.

**Built (step 1): wilderness density** (`sim/density.ts`)
- *Where it is kept:* `sim.density`, by race, as people per climate point. It is saved with the peoples.
- *Where it starts:*
  - Each month a fed settlement of 60 or more sends 0.15% of its people out into the land within about two and a half times its reach.
  - A tribe settling down leaves 15% of its people out round its new village.
  - The families go onto the best of those points (the most wild food), at least a couple to each, so a trickle takes hold.
- *Each month, for each race:*
  - The families eat what the land still has after the tribes and towns: wild plants first, then game (thinning the beasts, which breed back as before), then more plants if game is short.
  - Fed, they grow (births a fifth faster when well fed); hungry, they die back, and a hungry last few are gone.
  - Two per cent move on each month, up to twelve when hungry. They go to the neighbouring points the race can live on, weighted by how well it lives there and by the food left per head. Points with fewer than a couple of people send no one on, so the spreading stops at the edge.
  - Land the race can't live on (water, or too high for it) keeps no one.
- *Races sharing land:* two races can live side by side if each accepts the other.
  - "Welcoming" accepts everyone; "Indifferent" accepts its own species; "Wary" accepts only its own race.
  - Where they can't, each loses some of its families each month, the weaker share far more, so the stronger presence pushes the other out.
- *Map:* View → Map look → Population density: Hidden, Everyone, or one race. It is drawn on a log scale from 0.005 to 20 people per square mile, pale yellow through orange and red to purple.
- *Hover and province card:* the hover readout gives "Wild folk": people per square mile and the races' shares. A province's card gives its wild folk by race, the game left, and this season's wild plants.

**Built (step 2): settlements from the wild**
- *Founding:* each year, where families in the wild live close together (40 or more, and at least 0.04 per km² over the points round a spot), they settle together. Up to four villages a race a year.
  - The village goes at the best spot round them for the race: how well it lives there, fresh water or coast, and where the families are thickest. It is never on top of another settlement.
  - It needs the know-how of the nearest settlement of their race (agriculture, husbandry, or fishing by water). It takes that settlement's culture, faith and knowledge.
  - 70% of the families round the spot move in.
  - It belongs to whoever holds the land. In land nobody holds, it stands on its own (a clan of its own).
- *Overflow:*
  - A town past its first size (300, 450 for a province's seat, 900 for a dawn city) now keeps growing while its land feeds it. (At first, about one year in four, it sent a small band out; that is gone, see "Changed after step 4".)
  - Hungry or crowded towns lose more people, and more often.
  - Villages no longer jump straight from towns: they form from the wild.
  - The monthly trickle from a fed settlement into the wild is 0.05%.
- *Joining:* each year a village joins the nearest town (1,000 or more, a city or a dawn city) of its own realm within a day's walk (30 km), or a day's ride (65 km) if the town knows riding, unless another town has it already.
  - A joined village works and eats with its town as one economy: the town's people and all theirs, on all the land round them all, from the town's stores. It does not trade on its own.
  - It stands alone again if it grows into a town, its town is lost or changes hands, or it is taken.
  - On the map a faint dotted line joins it to its town. Its card and hover readout say which town it is part of.
- *Feedback:* within two days' walk (or ride) of a town, families in the wild grow half as fast again (its pooled stores and market).
- *Culture:* a town counts with its joined villages when the culture rules weigh a big neighbour against a small one.

**Built (step 3): land and borders** (`sim/holding.ts`)
- *Once a year every land province goes to the people about it.* Presence is counted for each realm:
  - each settlement (every village for itself, joined or not), its people at full weight in its own province and fading to a fifth at the edge of its reach (half across a river or high mountains);
  - each tribe, over the land it ranges over;
  - the families in the wild, at half weight, for the realm of their race already about them, or holding the land next to them. So a realm creeps out, a province a year, over the land its families spread into. Families out in land nobody holds give nobody a claim.
- *Who holds it:*
  - The province a settlement stands in is its realm's whatever lives round it. That changes only with the settlement (taken in a war, ceded in a treaty, which already carry the land round them).
  - Elsewhere the holder keeps it while its presence there is at least 60% of the strongest. Below that it goes to the strongest, without a war.
  - Land with fewer than about four people's presence is let go; then gaps ringed by one realm are filled whole and lone specks absorbed (as before).
- *Contested land:* where another realm's presence is at least 45% of the holder's, the province is contested. It is hatched faintly in the other realm's colour, and the border between them is drawn faded and dotted. The hover and province card say how many the other realm's people are against the holder's.
- *Gone:* the old rule that a province changed hands after a year of another clan using it while its holders were away. Tribes and settlements still take unheld land they work at once.

**Built (step 4): roads** (`sim/roads.ts`)
- *Finding a way:* a trader crosses the land point to point over the climate grid (eight neighbours), taking the easiest way.
  - Hills, highlands and high mountains cost more (1.4, 1.8 and 3 times); peaks can't be crossed. Jungle, marsh, dunes, glacier and forest cost more too.
  - Coming onto a river with no bridge costs a ford.
  - On a worn way the ground matters much less (a trail takes 70% of its roughness, a built way 30%), and the way's own speed counts. So traders follow the trails and roads already there as far as they help, then break off onto a new path, and the branches grow into a network.
- *Scouting a route:* on the first three trips between two settlements, each trader reads the land a little differently and tries a way of their own. The best found becomes the route's way, and from then on every caravan goes that way. A train keeps to the railway.
- *Caravans walk the way:* point by point, slower on rough ground and at fords, faster on roads. Each point they come onto is worn, so trails form along the route's way. On the map, a trade route is drawn along its way.
- *Better ways win:* once a year each settled route's way is checked against the best way now (new roads, bridges, railways). When one is at least 15% quicker the route takes it ("found a better way; the old one will fade").
- *Old ways fade:* an unused trail goes, as before. A built way nobody walks is no longer kept up and falls back a tier a year.
- *Building only where used:* busy routes are built up along the way their traders take, and royal and pact roads along the easiest way. Either way, only over stretches already worn into at least a trail; nobody paves a road nobody walks.
- *Village paths:* each year a straight path from a town to each of its joined villages is kept worn as a trail. These paths are part of the town; no trader makes them.
- *Armies and tribes on the roads (built after; `sim/march.ts`, the designer's ask):* an army marching and a tribe on the move take the easiest way over the land, as traders do: on a trail, road or railway the going is faster and rough ground matters less (a road at twice the pace, a railway six times), so they keep to the ways where those help and strike off across country where they don't; fords slow them where there is no bridge. The way is worked out when they set off, and again when where they are going moves 25 km (an army hunting another), every 60 days (new roads, a bridge gone), or when something moves them off it (a retreat, a hand on the map). Those that fly or swim go straight; where no way over the land is found (across water), an army goes province to province and a tribe straight on, as before.
- *Not yet:* messengers (a realm's orders) still travel at a set pace by distance and don't seek out the roads.

**Changed after step 4 (the designer's call): no emigrant bands; rifts can be held off**
- *Bands are warbands.* A band is the first fighting force of early peoples: it stays part of its town, village or tribe and comes home (the warbands and their sorties). Towns no longer send people off as "bands":
  - A growing town keeps its people. Past its first size, about one year in four, some may settle another layer where the way is open (as before).
  - A hungry or crowded town loses families to the wild round it (wilderness density), where villages may form of themselves.
  - Towns no longer split off new tribes. Tribes still split themselves when they grow large.
  - Families still go out into the wild: 0.05% of a fed settlement's people a month, and 0.1% from a town past its first size (spread a little wider). That is well under its births, so it still grows.
  - Fixed: a village forms from the wild where the families within about 20 km of a spot are thick enough. This used to be measured over 1.5 grid points, so on a coarse grid it needed hundreds of families.
  - Result (a 60-year world run on 40 years with the rifts held off): seats pass 1,000 within about 25 years, and by 40 years 14 towns had 55 villages joined to them. Before, only the dawn cities ever did.
- *Holding off the rifts:* a button on the time bar ("Rifts: on" / "Rifts: held off"), saved with the world.
  - While held, no new rift opens, none breaks, and monster tides neither spread nor send out hordes. Hordes already out halt where they are, neither moving nor attacking, and go on once the rifts are let go.
  - Rifts already open stay, and are still worked.
  - It is meant for letting peoples grow and arm before the rifts come into play.
  - Hordes already out halt where they are while the rifts are held off.

**Designer's notes after step 4: coasts, road looks, the heat map, spreading by race**
- *Coasts are a hard line for provinces:*
  - Province slivers are never merged across the coast: an island too small to stand alone, or a tiny inlet, keeps a province of its own. No land point is ever in a sea province, nor sea in a land one.
  - Where land and sea provinces meet, their border is laid on the painted coastline itself, never a smoothed staircase:
    - first each grid corner on the coast is moved to where the painted ground crosses into the sea between the fine points round it;
    - then points are added along the coast about every 1.5 km, and every point (and each end where a coast meets another border, moved the same in every border that has it) is moved straight across the coast to the crossing, sampled every 0.3 km. That is the finest detail the map draws, even zoomed right in.
    - Realm borders along the coast use the same line.
  - Measured on the test world (fine grid 10.7 km), sampled as finely as the map draws: coastal border points are 0.08 km from the painted coast on average, 0.3 km for 95 in 100, and 0.67 km at the worst. Before: 2.75 km on average and up to 7.6 km.
- *Road looks* (each kind its own; gold kept for trade):
  - trail: fine, sparse brown dots;
  - cart track: bigger, closer dark-brown dots;
  - paved road: stone dashes with a dark edge;
  - railway: black with white sleepers.
  - Trade routes are drawn in gold only while in use (a trip within the year), along the way their traders take. Where three or more routes run along the same way (a great trade artery, a silk road), it is drawn gold edged in blue.
- *The population heat map* is in the View panel ("Population heat map"), not Map look. It works province by province: each land province is coloured by the people per square mile living in it (families in the wild, and the people of its villages, towns and tribes; everyone, or one race), pale yellow through orange and red to deep purple. A province's card gives its people too. (A world without provinces yet still shows the wild families point by point.)
- *Spreading by what suits the race:* families spread into a point as easily as it suits them, by the species' (or race's) preferred climates, ground covers and heights; along coasts and rivers half as fast again. In country that doesn't suit them most of those setting out turn back, so the spread there is several times slower (for example, men into jungle if Humans don't list it). Peoples with no preferences set spread evenly. Setting these preferences per race is for the race options.

### Where peoples live: requirements and attraction (agreed with the designer)
- *Each province reads its own data:* its seasons (hottest and coldest temperature), rain (in its wetter and drier season), height, fresh water (a river or lake in it, or how far the nearest is), whether it is wet enough to live off the rain, coast, resources, wild food and game. Its card shows them.
- *Requirements first.* A race won't even try to live where a requirement fails, however attractive the rest:
  - **Water:** best right by fresh water (a town or village beside a river or lake). People won't live more than a short walk from fresh water, unless the country is wet enough to live off the rain (as in a rainforest). Salt water alone doesn't do: an island people lives off its rain, or not at all, until later technology (wells, carrying water) lets villages spread further from water.
  - **Climate:** the race's tolerances (1 poor to 5 excellent) for heat, cold, wet, dry and altitude, against the place. The more inhospitable a place, the harder it is to live there; far enough past a tolerance, off limits. Room is left for peoples to move in and adapt over generations (humans most of all): step 3.
- *Then pulls add up* (food, the race's preferred climates, covers and heights, resources, trade, mana) *and pushes add up* (crowding, others' land, enemies).
- *Priorities by race:* how much each pull counts is set per race; cultures add to and take away from them as they develop.
- *Technology* that changes these (wells, carrying water and the like) comes later.
- *An Attraction view* shows where a race would want to live.
- **Build steps:** (1) province data and the attraction score, with the Attraction view; (2) race options in the Library (tolerances, water needs, preferences, priorities, adaptable); (3) hardship past tolerance, and adaptation over generations.

**Built (step 1): the attraction score** (`sim/attraction.ts`)
- *Water:* 1 by a river or lake; 0.75 within a short walk (10 km) of one; 0.6 where it is wet enough to live off the rain (very wet in one season and at least wet in the other); otherwise off limits. The distance to fresh water is worked out for every point across the land.
- *Climate:* 1 within all tolerances, falling the further past each one; below 0.15, off limits ("too harsh: too hot, too dry…"). The limits for each tolerance level 1 to 5:
  - heat (hottest season): 79, 86, 93, 100, 111 °F;
  - cold (coldest season): 46, 32, 14, −4, −31 °F;
  - dry (the wetter season's rain at least): from moist to almost none;
  - wet (the drier season's rain at most): a middling tolerance bears rainforest;
  - altitude: about 2,600, 5,200, 8,200, 11,500, 16,400 ft.
  - Species with no tolerances set count as 3 for each (all of them, until step 2).
- *Pulls:* food (wild plants, game, and fish by the coast or fresh water), preferences (+0.3 for a preferred climate, −0.2 for another; covers and heights smaller), resources (up to +0.3), trade (coast and river, up to +0.25), mana for those who feel it.
- *The score* is water × climate × pulls. It replaces the old "how good a point is to live" everywhere: where tribes are placed and choose their seasonal grounds (off-limits ground is never chosen), where they settle, where villages form from the wild, and where wild families can live (they die out on off-limits land).
- *Settling* thresholds were rescaled for the new score (rich at 1.1, good at 0.8; settled peoples settle at 0.6).
- *The Attraction view* (View panel): choose a race and each province is coloured from red (poor) through yellow to green (much wanted), dark where it is off limits for most of it. Shown as soon as the land is known, before the peoples begin. Hovering gives the breakdown, for example "1.15 = water 0.60 (wet enough to live off the rain) × climate 1.00 × (food 1.62 + resources +0.30)", or "off limits: no fresh water, and too dry to live off the rain".
- *The province card* shows its seasons and rain, height, fresh water (in it, or how far, and how much of it is within a short walk), how much of it is wet enough to live off the rain, the coast, and (with the Attraction view on) how much it draws that race.

**Built (step 2): race options in the Library** (each race's "Where it lives" section)
- *Its own tolerances* for heat, cold, wet, dry and altitude (blank: as the species, and 3 where the species has none). Traits with tolerance effects count too (Cold-adapted: cold +2, heat −1; Heat-adapted the other way).
- *Its own preferred ground cover and heights* (empty: as the species'); its preferred climates as before.
- *Fresh water it needs:*
  - High: right by a river or lake, within about 3 km (rain won't do);
  - Normal: a short walk (10 km), or rain enough to live on;
  - Low: a long walk (30 km), or wet country in one season;
  - None: it doesn't drink (constructs).
- *What draws it most:* food, being by water, resources and trade, each from "not at all" through "usual" to "very much" (0 to 2). Food, resources and trade scale their pulls; "being by water" sets how much it prefers right by the water over a walk away. Cultures will push these up and down later.
- *Adaptable:* Yes, No, or from its traits. The new *Adaptable* trait (Humans have it) is used by step 3.
- *Starting values,* filled in once (also in libraries already saved, only where still unset; never put back after the author changes them):
  - Winter Elves: cold 5, heat 2.
  - Dwarves: altitude 4, cold 4.
  - Capra: altitude 5, cold 4.
  - Bird-folk: altitude 4.
  - Bear-folk: cold 4 (GoatBear also altitude 4).
  - Crocodile-folk: heat 4, wet 5, cold 2; needs water High.
  - Lizard-folk: heat 4, dry 4, cold 2.
  - Shwana: wet 5; needs water High.
  - Taluty: heat 4, wet 4, jungle.
  - Gargoyles, Toy Soldiers and Vasaleth need no water (Gargoyles bear any climate).
  - Everyone else is at 3 until set.
- The simulation keeps what it works out about each race until its options change.

**Built (step 3): hard country and adapting to it** (`sim/attraction.ts`, `sim/adapt.ts`)
- *Hardship:* where a people lives past what its race can bear (its climate factor below 1: too hot, cold, wet, dry or high), fewer are born and more die, the harsher the more:
  - births down to half;
  - deaths up to 8% a year more at the very worst.
  - It applies to tribes, settlements (a little softer: walls and stores) and families in the wild.
  - Hovering a tribe or settlement in hard country says so ("Hard country: too cold for its people…").
- *Adapting:* each year, where at least a quarter of a culture's people live past one of their tolerances, that culture gains toward bearing it:
  - about a level in fifty years, three times as fast for an adaptable race (the Adaptable trait: humans);
  - up to two levels on its race;
  - where none of its people live in such country any more, the gain fades very slowly.
  - The gain belongs to the culture (the people living there): their kin of other cultures bear no more than before.
  - The chronicle notes each half level ("Over the generations the … people have grown used to the cold"), and the culture's card shows what it has grown used to.
- *Tolerances are now continuous,* so a culture part way adapted counts part way (and past 5, up to 7, for a people adapted beyond what its kind could ever bear).
- On the 60-year test world (rainforest, where everyone is within their tolerances), 30 more years with the rifts held off grew settlements from 64 to 131 and people from about 12,300 to 27,300, and nobody needed to adapt.

### Regional versions of a culture (agreed with the designer; option 3 after looking at Crusader Kings III)
- *One culture, with regional versions.* A culture (say Roman) stays one culture: one name, colour and acceptance. Each town (with its joined villages) has its own small changes to it, earned from where it is and what it lives through: a coastal town **adds** Seafaring, a forest town Forest folk, a mountain town Highlanders, a mining town Miners, a frontier town often fought over Warrior ways, a big trade city Traders; a desert town **swaps** Tillers for Desert-wise (drops one, adds another). Earned and faded as traditions are (by living that way for generations); one to three changes a town, so it stays recognisably the culture. Its card reads "Roman (here: + Seafaring)".
- *Effects follow the town's own version:* a seafaring town fishes better and trades further and cheaper by sea, and leans toward sailing and ship-building (ports and fleets as buildings come later).
- *The core follows the majority:* when most of a culture's towns share a local way, it becomes a tradition of the culture itself, and the towns no longer need it as a change.
- *Conquest:* a town taken by another culture becomes that culture slowly (rulers pressing it, the pull of big neighbours), but keeps its old traditions as local changes ("Roman (Celtic ways: + Clan loyalty, + Storytellers)"), which fade over generations unless its situation keeps them alive.
- *Local ways feed what draws a people:* a seafaring town's families favour coasts, a mining town's hills.
- *Race focus:* a race option "Always has": traditions every culture of that race always keeps, in every town.
- *Sister cultures:* a region that drifts far enough for long enough (many local changes held for generations, far from the heartland) becomes a sister culture of the same family: shared heritage and language, high acceptance. Like Crusader Kings III's divergence, but earned by how the people live, not chosen by a ruler.
- **Build steps:** (1) each town's version: local changes earned from its situation, their effects, shown on town cards and the hover; (2) conquest leaving old ways as fading local changes, the core following the majority, local ways feeding what draws a people, the "Always has" race option; (3) sister cultures from regions that have drifted far.

**Built (step 1): each town's own version of its culture** (`sim/culture.ts`, local ways)
- *Local ways:* each town (with its joined villages, which live by their town's version) earns changes to its culture by how it lives there: Seafaring, River folk, Highlanders, Forest folk, Desert wanderers, Tillers, Herders, Hunters, Miners (new), Artisans, Traders, and Warrior culture for a town often fought over (raided, besieged).
  - **Adding:** a tradition its life calls for that its culture lacks is taken up, and deepens, as traditions are earned (about twenty years a degree).
  - **Dropping:** a tradition of the land (sea, river, hills, forest, desert, farming, herding, hunting) that its land is wrong for is let go.
  - A town has at most three changes, so it stays recognisably its culture. Changes fade the same way when its life changes.
- *Effects follow the town's own version:* fishing, farming, herding and hunting yields, mines and quarries (Miners), fighting, trade, and how fast its ships sail (Seafaring). Its technology leanings too: a seafaring town leans toward sailing, navigation and ocean ships, a mining town toward metal-working and masonry, and so on.
- *Shown:* on the town's card ("Culture: Toral (here: + Seafaring (Partial))") and in the hover; the chronicle notes each change ("Torgal has taken to Seafaring (still Toral: its own ways there)").
- On the 60-year test world, 30 more years: coastal towns of the Toral culture took to Seafaring, others to Artisans and Tillers, all still their culture.

**Built (step 2): conquest leftovers, the core following its towns, ways that draw a people, and "Always has"**
- *A town that changes culture keeps its old ways for a while:* when a town becomes another culture (conquered, won over), up to three of its old culture's traditions that the new one lacks stay with it as local ways, shown by where they came from ("Culture: Roman (here: Celtic ways: + Clan loyalty)"). The chronicle notes it ("Alesia keeps its old Celtic ways (Clan loyalty, Storytellers) as it becomes Roman").
  - Old ways its life still calls for become its own local ways (a Celtic port keeps Seafaring).
  - The rest fade over the generations (about thirty years a degree), with a note when one is gone ("Alesia's old Celtic Clan loyalty has faded: it is Roman now").
- *The core follows the majority:* where a culture has three or more towns and most of its people (60%, towns and their villages, by population) share the same local change, it becomes the culture's own: added to the culture (or let go, unless Locked), and no longer a local change ("The Toral as a whole have taken to Seafaring: most of their towns live that way").
- *Ways draw a people:* a culture's traditions add to how much a place draws its people: Seafaring the coast, River folk rivers, Highlanders and Miners hills, Forest folk forest, Herders and Horse lords open grass, Tillers rivers and open land, Desert wanderers dry country (more the deeper the tradition). This counts where families spread and settle in the wild, and where a town's people found new villages (by the town's own version).
- *Always has* (race options, Library): traditions every culture of that race keeps, locked, whatever their land or history (a warlike race always Warrior culture).

**Built (step 3): sister cultures** (`sim/sister.ts`)
- *A town living apart:* a town with two or more local changes of its own (not ways kept from an old culture) counts its years apart; they wear off twice as fast once it no longer lives that way.
- *A region:* towns of the same culture within about 250 km of one another that share at least two of those changes. Once every town in it has lived apart for 80 years, it becomes a sister culture. Three conditions apply:
  - the region is at least two towns;
  - the culture has towns outside the region;
  - the region holds no more than half of the culture's people. A region that is most of the culture changes the culture itself instead (step 2).
- *The sister culture:* a new name in its parent's sounds, its parent's ways with the region's shared changes made its own (they are no longer local changes), its joined villages with it. It is of the same family (its parent recorded), and kin cultures begin close (acceptance), which eases trade, learning and peace between them. The chronicle notes it ("The Toral of Torgal, Kesh and 2 more, long living their own way (+ Seafaring, + Traders), have become a people of their own: the Kador, a sister culture of the Toral").
- *Shown:* the culture card says what set it apart and lists its family ("Family of the Toral: Kador, Vesh").
- The older drift by clans far from the heartland (Phase 8 step 3) stays, for a people cut off; sister cultures come from regions that live differently, near or far.

### Cultures as peoples (agreed with the designer; from the designer's doc "Culture System Design — Province-Based Simulation")

The simulation follows people, not places: each province holds groups of people (pops), and its culture is what that mix adds up to. Settlements speed up and steer how pops change. Culture is a bundle of traits (language, religion, customs, material culture, law, values), each changing at its own speed: dress and pottery in decades, language over centuries. This replaces the town-level system of the regional-culture steps above (local ways become regional traits; the core following its towns becomes conformity; sister cultures become splits by core distance).

**Decided**
- Three tree levels: group (family) → culture → subculture. Families come from the parent links.
- Culture moves every 5 years; people are counted every year.
- Religion is the existing faith system, used as the religion trait for now, with its own redesign later.

**Build order**
1. *Pops:* who the people of each place are (below).
2. *Culture as a trait bundle:* trait speeds; core (identity) and regional (way of life) traits; the parent tree; similarity between cultures from tree distance and shared traits.
3. *The culture tick:* settlements send out influence by their prestige along province links (roads and rivers carry it well; mountains, deserts and language barriers cut it); pops move a slice at a time toward it (city folk more readily than villagers, elites more than commoners), with conformity as an S-curve; language mostly at births.
4. *Drift and splits:* random drift scaled by isolation, and the land's pull, against contact with the core; the drift stages (0.15, 0.30, 0.50) and subculture nodes; blends; cohesion (asabiya).
5. *Languages:* their own lineage, dialects splitting into languages, names in a language's sounds.
6. *National identity, grievance and stance* (assimilate, integrate, separate, marginalized); unrest along cultural lines. Ruler tools come later with nations.
7. *The history timeline view:* cultures, languages and races as lines over time.

**Built (step 1): pops** (`sim/pops.ts`)
- *A pop* is a group of people in one place sharing race, culture, language (its own field: a pop can keep its old tongue under a new culture), faith and class (elite, middle, commoner), with its size.
- *Town pops:* each settlement keeps its pops; its number of people stays its count, and its pops are brought in line with it whenever it changes: births shared out by size, losses (famine, war, plague) falling hardest on commoners and least on elites. Where something gives a town another culture or faith as a whole (rulers, a big neighbour, a split), its main people take it; for now all of them at once, a slice at a time from step 3.
- *Classes* move toward what a town's life calls for, a tenth of the gap a year: elites 1% of a village, 3% of a town, 5% of a city or dawn city (one point more for a province's seat); the middle class from its hands off the food jobs (crafts, mines, trade), up to 40%; commoners the rest.
- *Moves carry pops:* people moving to the seat, families going out to the wild, villages founded on other layers, tribes splitting, settling down or joining kin, ruins rebuilt: a slice of each pop goes (elites seldom), so migrants bring their culture, language and faith.
- *Country pops:* the families in the wild (the density, by race and point) are kept by province as who they are: "of the 3,000 humans here, 70% Celtic, 30% Roman". Each year they are brought in line with the families living there, and 5% of each neighbouring province's make-up mixes in as families spread. A race newly spread to a province takes its neighbours' make-up, else its nearest kin town's. Families leaving a town join its province's wild folk.
- *Drawn to the towns:* each year a fed town (past village size) draws in 1% of the wild folk within two days' walk, of its own race and any race that can live beside it, up to 3% of its own people; they bring their culture, so towns become mixed. Villages founded by families in the wild take their province's wild folk as their people, and their culture and faith from them.
- *Kept small:* a pop under 2% of its place (or 20 people) merges into the most alike pop of its own class; a class is never folded away while it has people.
- *Shown:* a town's card lists its people (people, race, culture, language, faith, class); a province's hover shows its peoples ("70% Celtic, 30% Roman"); the population heat map (View) has a *Cultures* choice colouring each province by its cultures, blended by their shares.

**Built (step 2): a culture as a bundle of traits** (`sim/traits.ts`)
- *Seven traits, each with its speed* (the years a people takes to change it under steady pressure, for step 3):

  | Trait | Core or regional | Speed | How it changes |
  |---|---|---|---|
  | Material culture (building, dress, food) | Regional | Fast (about 20 years) | Copied from whoever looks successful |
  | Ways of life (the land and work traditions: Seafaring, Miners…) | Regional | Decades (about 40) | Shaped by the land and the work |
  | Customs (the other traditions: Clan loyalty, Storytellers…) | Core | Decades (about 40) | Copied from neighbours and the powerful |
  | Law and kinship | Core | Decades (about 50) | Set by rulers and custom |
  | Values (its ethos, who fights) | Core | Generations (about 80) | Passed parent to child |
  | Religion (its people's main faith) | Core | Slow (about 120) | Needs believers nearby |
  | Language | Core | Slowest (about 90, three generations) | Mostly at births |

- *Each year a culture's traits follow its people:*
  - *Material culture:* what most of its people build with (by the land: timber halls in forest, mud brick in dry country, fieldstone or cut stone in the hills once masonry is known, reed and thatch by hot water, tents for peoples on the move, carved halls underground), wear (furs, wool, linen, light cotton, by the cold and heat) and eat (from its towns' work: bread and porridge of their crop, fish, meat and milk of their herds, game and wild plants).
  - *Religion:* the main faith among all its people (towns, tribes and the wild folk).
  - *Law:* its realms' law where they have one (lords' justice, written law, religious law…), else what it has learned (written law, a tribal council, the custom of the elders).
  - *Kinship:* clans where clan loyalty runs deep, else extended families, or households where most live in towns.
- *The tree:* a family (the root of its parent links), its cultures, and their subcultures (sister cultures are subcultures for now). Nearness in the tree: the same culture 1, parent and child (or a blend and its parents) 0.75, sisters 0.6, one family 0.4, otherwise 0.
- *Similarity* (0–1) = a third from the tree, two thirds from shared traits: language 25%, customs 15%, material culture 15%, religion 15%, values 10%, law 10%, kinship 5%, ways of life 5%.
- *Acceptance* between two cultures now starts from how alike they are (up to 0.6 for two alike in everything), or their shared race or species where that is more.
- *Shown:* the culture card lists its family and level, its core traits and its way of life, how fast each changes, and the three living cultures most like it ("Kador 72% (a sister), Vesh 41%").

**Built (step 3): the culture tick** (`sim/culturetick.ts`), every five years
- *Prestige:* each settlement's is its size (people in thousands, to the power 0.8), doubled for a realm's capital, more for a province's seat (+30%), its trade routes (+10% each, up to +50%) and holy ground (+30%); halved for a village.
- *Pressure:* each settlement sends its prestige out for its culture and its tongue, province to province, fading with distance (to about a third in 100 km of open lowland). Rough country and mountains count as further, roads (by 1.25 for a trail, 1.6 for a road) and a river shared by both provinces as nearer; a province where another tongue is spoken cuts it to 60%. A realm presses its culture on each place it rules: 0.8 × how firmly its government enforces its ways (governors 1, temples and the state 0.8, lords 0.6, clans and free cities 0.3) × the place's control × the place's prestige.
- *Pops change, a slice at a time,* toward the strongest outside pull in their province, three traits each at its speed (years under full pressure): material culture 20, culture (customs, law, values, ways) 50, tongue 90. A pop's slice that changes culture keeps its old goods and houses, and its tongue, until those change too. How readily:
  - by class: elites 1.6, the middle class 1, commoners 0.7; by place: a city 1.4, a town 1.1, a village 0.8, a tribe 0.6, the wild 0.5;
  - by the pull's strength against its own (the pull's share of the two);
  - for a culture, by how alike the two are (half, plus half the similarity): the unlike come together slowly;
  - conformity, an S-curve on the share round them already holding it (half their own place, half who lives near; for a tongue four-fifths their own place, as children learn it at home): slow while rare, quick past a fifth or so, and half again once most hold it.
- *A settlement counts itself of whatever culture most of its people are* ("Most of the people of Alesia now count themselves Roman (once Celtic)"); a tribe likewise.
- *Replaced:* the big settlement's pull on small ones beside it, and a realm pressing its culture on its towns, which switched whole towns at once, are this pressure now.
- *Kept small:* a pop under a thousandth of its class there (or half a person) merges into the most alike, so a slow trickle of change still adds up; at most 24 pops a place.
- *Shown:* a town's card says the strongest outside pull on it ("Drawn toward the ways of the Toral: somewhat (34% of the pull on it)"); its people table shows whose goods and homes each group lives by.
- On the 60-year saved world, the cultures, living apart, kept their ways; where they meet, goods and homes began to spread first (six towns), as the design calls for.

**Built (step 4): drift, splits, blends and cohesion** (`sim/drift.ts`), with the culture tick
- *Core distance:* each region of a culture (its people in a province) closes a tenth of the gap each tick (about fifty years to settle) toward a balance: push ÷ (push + 3 × contact).
  - *Push:* 0.1 always (random drift), +0.1 for each local way its towns live by (up to three: the land's pull), +0.4 × the share of the pressure there from other cultures (foreign pull), +0.2 for a city of its own there other than the heartland (a regional centre).
  - *Contact:* the heartland's reach (its capital, else its biggest town, else its biggest tribe): 1 there, fading with distance (to 1/e in 150 km of open lowland; rough ground further, roads nearer). The heartland's own province does not drift.
  - So a region near its heartland or tied to it by roads stays close (about 0.04 a day's ride away), one far off drifts toward 1.
- *Stages:* under 0.15 an accent and local dishes; 0.15–0.30 a strong dialect and its own customs; 0.30–0.50 a regional identity; past 0.50 a people of its own.
- *Splits:* connected provinces of a culture past 0.50, outside its heartland, with at least 200 of its people, become a subculture of it: a new name in its sounds, its traditions, the same tongue for now (a dialect first; languages of their own in step 5); its people there (towns, tribes, the wild) are of the new culture, keeping their goods and homes. "Long apart from their heartland, the Toral of Isish have become a people of their own: the Kador, of the Toral family."
- *Blends:* two cultures each 30–70% of a province's people (at least 200 there), with acceptance of at least 0.3, for twelve ticks (sixty years) blend there into a new culture with both as parents.
- *Cohesion* (asabiya, 0–1, per settlement): +0.08 a tick where at least 15% of the pressure on it and its neighbouring provinces is from very different cultures (under 0.3 alike) or it is at war; −0.04 in a safe town (under 2% such pressure); −0.01 otherwise. It makes its fighters stronger (up to +30%), its people slower to take up another culture or tongue (up to half as fast), and its pull on others stronger (up to +50% prestige).
- *Replaced:* sister cultures from shared local ways, clans drifting from their heartland, and the old blending are all this now (the local ways feed the push).
- *Shown:* a town's card gives its region's core distance and stage ("Its region, 0.22 from the Toral heartland: a strong dialect and its own customs") and its cohesion.
- On the saved world over 100 years: distances rose slowly (the farthest past 0.5 after about sixty years), three regions split off as subcultures (four cultures to seven), and about ten frontier towns became cohesive.

**Built (step 5): languages** (`sim/languages.ts`), with the culture tick
- *A lineage of tongues:* every tongue spoken is a language or a dialect, with its sounds (word beginnings and endings, which names are made from), its parent (both, for a creole), when it began and, once no one speaks it, when it ended (kept for the history). Tongues spoken before languages were kept are carried over by name.
- *Dialects:* a region of a culture past 0.2 core distance speaks a dialect of the culture's tongue, named for its main town there, else the nearest settlement ("Isish Toral"); neighbouring provinces drifting the same way share it. Its sounds drift a little from its parent's. "The Toral round Isish have come to speak a dialect of their own: Isish Toral."
- *Languages of their own:* when a region splits off as a people of its own (step 4), the dialect most of its people speak becomes a language, named for the new people, its sounds drifting further; with no dialect, a new language grows from the parent tongue. "Isish Toral, the speech of the Kador, has grown into a language of its own: Kador."
- *Creoles:* two peoples blended (step 4) make a creole of their two tongues, which their people there speak.
- *Names:* towns, clans and peoples are named in their culture's tongue's sounds, so a new language's places sound different from its parent's.
- *How near tongues are:* the same 1; a dialect and its language, or a language and the one it grew from, 0.7; sisters 0.6; one family 0.35; otherwise none. Influence crossing into a province of another tongue keeps 0.6 + 0.4 × nearness of it (a dialect border hardly slows it), and the language part of how alike two cultures are counts by nearness.
- *Shown:* the Peoples tab lists every tongue as family trees, with dialects and daughter languages under their parents, speakers, and ended ones dimmed; a town's card says what it speaks ("Isish Toral, a dialect of Toral"); its people table names each group's tongue; the culture card names its language and what it grew from.
- On the saved world over 100 years: four languages, seven dialects by year 100, and three new languages grown from them (one, Neaeen, already from a young language, Aeven, itself grown from Ouven).

**Built (step 6): national identity, grievance and stance** (`sim/identity.ts`), yearly
- *Accepted cultures:* a realm counts as its own its culture and those it holds close (acceptance 0.5 or more); shown on the realm's card. Their people share its privileges.
- *Grievance* (0–1, each pop under a realm), closing a fifth of the gap each year toward: hunger +0.3; forced customs, for a people not accepted, +0.3 × how firmly the realm enforces its ways × its control there; a faith it persecutes (up to +0.3); war on its doorstep +0.1; a strong realm's weight away from the capital +0.1 × centralization; for the elites of a people not accepted, kept from office, +0.2.
- *National identity* (0–1), closing a twentieth of the gap each year toward: 0.2 + 0.4 × control + time in the realm (up to +0.2 over a century) + 0.3 for the realm's own culture (0.15 for one accepted) + 0.1 at war (a shared enemy) − 0.3 × its region's core distance − 0.4 × its grievance − 0.2 where a neighbouring realm of its own culture lies within 300 km. So a region can be different and loyal, or alike and resentful.
- *Stance*, for a people not of the realm's culture: tolerance (1 if accepted, else 0.5 + acceptance − 0.5 × enforcement × control) against its own strength there (its share, half the town's cohesion, +0.3 where it is the town's main culture): tolerated and weak, it *assimilates*; tolerated and strong, it *integrates*; untolerated and strong, it *keeps apart*; untolerated and weak, it is *marginalized*.
- *Effects:*
  - how readily a people takes up another culture and tongue (the culture tick): assimilating ×1.5, integrating ×1, keeping apart ×0.4, marginalized ×0.3;
  - a town's loyalty: + 0.3 × (its people's identity − 0.5) − 0.3 × their grievance − 0.2 × its share marginalized − 0.2 × twice its share keeping apart with little identity (so unrest builds where peoples are marginalized or large minorities hold apart);
  - discontented towns rise together only with towns of their own culture: revolts follow cultural lines, and a town that breaks away takes its culture as its realm's.
- *Shown:* a town's card sums up its people ("Belonging to the realm 64%, grievance 20%; 30% Celtic marginalized"); its people table gives each group's stance; the realm's card its accepted cultures.
- On the saved world over 100 years (its cultures living apart): belonging rose to about 0.9 on average, grievance stayed near 0.06, a few hundred people of other cultures integrating or keeping apart, four restless towns of 293 and no risings.

**Built (step 7): the history of peoples** (`sim/history.ts`, `ui/timeline.ts`)
- *What is kept:* each culture tick (five years) a snapshot of the people of every culture, language and race, and each province's main culture. Past 240 snapshots the older half is thinned (every other one kept), so a long history stays small; events are kept in full. Saved with the world.
- *Lineage events,* read from the changes between snapshots: a culture or tongue appearing (there at the start, split from its parent, a blend or creole of two), a dialect grown into a language (promoted), one ending (absorbed into the culture its last town took on, or extinct), a culture living again, and major changes without a split (most of a people taking another faith, or another tongue). A culture's end is kept on it (the day).
- *The view* (the *History* button among the map's controls, top right, beside Hand, Measure and Fit): a panel docked at the bottom, the map left in view above it. Three tabs, one drawing for each: *Cultures*, *Languages*, *Races and subraces*.
  - Time left to right; each line a band, main lines thick and subcultures, dialects and subraces thin, each thickening and thinning with its people (a dialect grown into a language thickens from that day).
  - Children sit just below their parent; lanes freed by a line that ended are used again. Coloured by family.
  - Splits and blends are connectors from the parent lines, absorption a curve into the absorber, extinction an end cap, a change of faith or tongue a diamond.
  - Wheel to zoom along time, drag to move; *Fit* to see it all. Hide subcultures and dialects; filter by family or by realm (the peoples living in its towns now).
  - Hover a line to light its ancestry and descendants; click it for its panel: its span, its people now and at its most, the provinces where it is the main people, its values, law and ways, what happened to it, and links to its tongue and races in the other tabs (and a tongue's to the cultures that speak it).
  - Scrub a date (the slider) to mark it on the timeline; with *Show the map's cultures at this date* ticked, the map shows the Cultures view as it was then.
- In the browser on the saved world over 80 years: four cultures and one subculture; four language families with seven dialects and a young language; the races; a line clicked shows its story, and scrubbing recolours the map.

### Settlements and population (agreed with the designer; from the designer's doc "Settlement & Population Design — Province-Based Simulation")

Food sets how many people the land can hold, and transport how far food can travel; together they decide how big settlements get and how far apart they sit. Hard spacing rules (a footprint, and an exclusion radius against the same or a higher tier) stop absurd clumping; food competition between settlements makes realistic density. Six tiers: hamlet (20–100), village (100–500), market town (500–2,000), large town (2,000–10,000), city (10,000–100,000), great city (100,000+); a settlement drops a tier at 80% of what it needed to rise.

**Decided**
- *Villages are aggregated:* hamlets and villages live inside their province as its rural people, but each village is a lasting *village site* (its spot, name, share of the rural people, when it began), drawn on the map at the spacing the land allows. A site's spot (water, a crossing, a harbour, high ground) and what passes it (trade routes, roads, crossroads, a market near) draw people to it, so a village on a busy route grows, and one that outgrows village size becomes a real settlement on the same spot, keeping its name and story ("a village since year 70, a market town from year 140"); a town that dwindles goes back to being a village site. Only market towns and up are settlements with their own economy, pops and card.
- *Peoples who don't farm* (tribes, foragers) keep the wild-family model until they take up farming.
- *Races:* rations and land per person scale with a race's size (what it already eats).

**Build order**
1. *Province food capacity* (below).
2. *Rural people and village sites:* the rural people fill each province toward its food; village count and size from the spacing formula; sites drawn on the map; hungry provinces send migrants.
3. *Tiers and spacing:* the six tiers with hysteresis, footprints and exclusion radii, market towns founded from surplus (none within 10 km) at the best site, sites growing into towns; the one-seat-per-province rule and the 600 cap retired.
4. *Catchments and food competition:* towns draw surplus by land (about 15 km), river (75–150 km) or sea; overlapping catchments split it by how cheaply each reaches it; shortage raises prices, stalls growth, sends people away, then shrinks a town; cities grow from rural migrants; caps emerge (about 10–15 thousand by land, 50–100 thousand by river, more by sea with imported grain). Then (the designer's call) food reaches towns as it did historically: a town's own fields only close round it, the share who farm by tier, and rent and tax, the market (paid in goods) and grain from afar.
5. *Rings round a city:* the land nearest farmed harder (1.5× yield), villages packed tighter there.
6. *Tuning* and the doc's open questions.

**Built (step 1): what the land can feed** (`sim/food.ts`)
- *Arable share* of each climate point by ground cover (grassland 0.55, steppe and savanna 0.4, forest 0.35 once cleared, jungle and scrub 0.2, taiga 0.15, marsh 0.1, badlands and beach 0.05, tundra 0.03, desert 0.02, ice and salt none) times relief (hills ½, highlands ⅓, high mountains ⅐, peaks none); a river's or lake's floodplain at least 0.6.
- *Fertility* by the warm season: warmth (none under 4 °C, full from 16 °C, down to 40% past 42 °C) times water (the season's rain; by a river or lake at least 0.6, 0.95 with irrigation) times the soil (rainforest soils, leached, ½; taiga 0.65 and tundra ½, thin; marsh 0.8, waterlogged).
- *Food* = arable ha × 2.5 × fertility × (the plough: 1, without 0.8) × (1 − 0.25 seed) × (1 − fallow: ½ with two fields, ⅓ with crop rotation). At fertility 1 with the plough and rotation a hectare feeds 1.25 people (each farmer feeds themselves and a quarter of another); with two fields, 0.94. Nothing without agriculture.
- *Herds* (animal husbandry) on the land not farmed, by its grazing (grass and steppe best): up to 0.1 people a hectare by its quality. *Fish* (fishing): 150 people a year per km of sea or lake shore.
- *Surplus* = food − what the rural people eat; it is what towns can draw on, and its share of the food the urban share it allows.
- *Shown:* a province's hover gives its farmland (km² and share, fertility) and how many it can feed fully farmed (by farms, herds and fish) and with what its holders know; the population heat map has a *Food capacity* choice (people per square mile each province could feed, brown through yellow to deep green at about 155 a square mile); the cursor's panel gives the province's people, peoples, farmland and what it can feed.
- On the saved world: 18% of the land arable; fully farmed it could feed about 128 million, 22 people a km² on average (a typical province 25, the richest 56; England around 1300 about 35).

**Built (step 2): rural people and village sites** (`sim/rural.ts`)
- *Farmed provinces:* a province is farmed when its holder knows agriculture. Each year its land's food (step 1, with what the holder knows, less what the people of its towns eat) is laid over its points by farmland and fertility; each month that food is added to what the families living there can eat (after the towns have taken theirs). The families there are its rural people: they grow toward what the land feeds, and hungry ones move on to land with room, so a full province sends its migrants out. Who they are is its wild folk (pops). Peoples who don't farm live off the wild as before.
- *The rural fill:* a fed farming settlement sends 1.5% of its people a year (about its natural growth) out to farm the land round it while its province has room (at most a fifth of the room a year), settled on the best farmland within three grid points. From there the rural people grow by their own births.
- *Village sites:* a farmed province's rural people live in villages, each a lasting site (spot, name in its people's tongue, people, the year it began, its culture). It keeps as many as its rural people fill at 200 a village, up to 30 (the rest scattered hamlets and farms), spaced 1.07 × √(200 × 1 ha ÷ its arable share): about 2 km on rich river plains, 3 in hills, 5 in mountains. A new site goes to the best free spot (farmland and fertility, fresh water +0.5, a coast +0.3, a river crossing +0.4, a road +0.15 a tier, low hills +0.1), never within a town's footprint (1.5 km, or half the spacing). With fewer people the least empty out first; on land no longer farmed they empty out over a few years.
- *Villages on busy ways grow:* each year the villagers are shared out over the sites by their draw (their spot, times 1 + the traffic passing ÷ 40, up to three times), each moving a fifth of the way there a year. A village on a trade route draws more and can outgrow village size (step 3 makes it a town on the same spot).
- *Wild villages:* villages no longer form as settlements of their own from families on farmed land (they are its village sites); they still do in the wild.
- *Shown:* zoomed in, each site is a dot in its holder's colour (bigger for a bigger one), named closer in; hovering one gives its people, culture, age and whether it lies on a busy way ("outgrowing a village" past 500, "a hamlet" under 100); a province's hover and card give its village sites (how many, their people, the biggest).
- On the saved world over 60 years: the countryside of about 150 farmed provinces grew from 8,500 to 93,000 people (466 village sites holding 74,000), while the towns grew from 12,900 to 21,000: about four in five living on the land.

**Built (step 3): tiers and spacing** (`sim/tiers.ts`)
- *Six tiers*, each with the people to rise into it, a footprint (nothing founded inside) and an exclusion radius (no settlement of that tier or higher may rise within it):

  | Tier | Rises at | Footprint | Exclusion |
  |---|---|---|---|
  | Hamlet | — | 0.3 km | 1 km |
  | Village | 100 | 0.5 km | 1.5 km |
  | Market town | 500 | 1 km | 10 km |
  | Large town | 2,000 | 1.5 km | 30 km |
  | City | 10,000 | 2.5 km | 60 km (30 on a river or coast) |
  | Great city | 100,000 | 5 km | 150 km |

  A settlement drops a tier only below 80% of what it needed to rise into it. Tiers are worked out each year, the biggest settlement first, so where there is room for one large town it is the bigger that rises. A large town holds a market, so no market town rises within 10 km of one (Bracton's rule). A settlement new to tiers starts as a hamlet and rises as far as its people and the room allow. The simulation's broader kinds follow: hamlets and villages are villages, market and large towns are towns (they draw country people in), cities and great cities are cities.
- *Villages grow into market towns on their own spot:* each year the biggest village site of a farmed province that has 500 people (or 300 where its province has the surplus to feed a market), with no market town or bigger within 10 km and outside every settlement's footprint, becomes a market town there, keeping its name and culture, its people out of the province's countryside, its realm the province's holder, knowing what its holder knows. "Tedoma, a village since year 116, has grown into a market town." Its card says so.
- *Back to a village:* a settlement on farmed land that has dwindled below 240 (80% of the least a village needs to become a market town) for five years goes back to being a village site on the same spot (its people back into the countryside, its routes and caravans gone): not a dawn city, a realm's capital, a holy place, a town on another layer, one with villages joined to it or one an army is about. A market town grown from a village holds its tier down to the same 240.
- *Retired:* a village no longer stays one beside its province's seat, and the 600 cap is gone; tiers and room decide. The seat stays as the province's seat for the realm's business and prestige.
- *Farmers out only while the land is being settled:* a farming settlement sends people out to farm only while its province's countryside is under a quarter full; past that the countryside grows by itself and towns grow from country people drawn in.
- On a stand-in world (a tropical continent like the designer's, two peoples, run 40 years and then 80 more): the countryside grew from 6,000 to 56,000 and settlements from 4,100 to 32,000; seven market towns grew from village sites, two large towns rose, and fifteen old small villages on farmed land went back to being village sites. The peoples who don't farm yet kept their villages in the wild.

**Built (step 4): catchments and food competition** (`sim/catchment.ts`; the surplus in `sim/rural.ts`)
- *The surplus:* a province's land employs as many people as it takes to grow its food, each growing their own and a little more by their tools: a tenth with farming alone, 0.15 with the plough, a quarter with the plough and crop rotation (the doc's 0.10–0.25; on poorer land farmers work more of it, so fertility sets how many live there and the tools how much each spares). Its rural people can be no more than that. Its surplus each year is what the farmers working there now spare, as far as its land gives (so a half-empty province spares little).
- *Catchments:* every town (a market town or bigger, or a dawn city) draws on the surplus of the farmed provinces it can reach:
  - over land, about 15 km past a province's edge: its own province, and one it stands at the edge of;
  - by river (with rafts and canoes), from a town on a river along the provinces the river runs through, up to 150 km, at 0.15 of land haulage's cost a km (a province counts as on the river if any of its points is river or right beside one);
  - by sea (with sailing), from a coastal town to coastal provinces up to 600 km off (1,200 with navigation), at 0.03 of land's cost a km, plus loading and unloading.
- *Food competition:* each province's surplus is split among the towns reaching it in proportion to how cheaply each does (1 ÷ (1 + effective km ÷ 15)), none taking more than it needs (what its people eat and a tenth over); what one doesn't need goes to the others; provinces reached by fewest towns are shared out first. What a town draws comes into its stores month by month, so its own people turn from the fields to crafts and trade; a town short of food goes hungry as before (growth stalls, people leave for the countryside, it shrinks).
- *Country people to town:* the rural people a province's land can't employ move to the town drawing most on it, a fifth of them a year (when that town is fed).
- *Shown:* a town's card says how much food it brings in, what share of what it eats, from how many provinces and how (over land, by river, by sea); a province's hover and card say how many its land employs, its surplus, and the towns it goes to.
- On the stand-in world over 80 years: surplus grew with the farmers working the land, to about 3,800 people's food a year, of which towns drew 2,600. *Not yet:* towns still also work the land round them with their own people (out to about 33 km, 48 for a dawn city), which feeds most of them, so food doesn't yet cap their size; and the countryside, far from full, has had nobody to spare for the towns.

**Built (after step 4): how food reaches towns, as it did historically** (`sim/catchment.ts`, `sim/economy.ts`, `sim/tiers.ts`; the designer's call)
- *A town farms only near itself:* a market town or bigger works its own fields only within 5 km (a walk out and back in a day), and their harvest is no more than that land grows (step 1's yield for its farmland, with what is known; more farmers only crowd toward it). Herders, hunters, fishers and gatherers still range over all its land. Smaller settlements (and dawn cities under 500) farm like villages, all the land round them.
- *Who farms, by tier:* where the countryside feeds it, at most this share of a town's workers work for food; the rest work at crafts and trade:

  | Tier | Most who farm |
  |---|---|
  | Hamlet | 95% |
  | Village | 90% |
  | Market town | 40% |
  | Large town | 20% |
  | City | 8% |
  | Great city | 3% |

  Where its food from outside covers less of what it eats, more of its people farm, up to 90% with none (an early city with no countryside round it yet is a farming town, as the first cities were). So as the countryside fills and feeds it, a town turns from its fields to crafts.
- *Food comes in three ways:*
  - *Rent and tax in kind, first:* the realm takes a share of what each province's farmers grow, by how its land is held: clans and tribes 5%, feudal lords 15%, appointed governors 12%, the state directly 12%, temples 15%, free cities 5%. It goes to the lord's seat in the province and to the capital, if the capital can reach the province (by land, river or sea): feudal lords send a quarter to the capital, governors half, the state two thirds, temples 40%, clans a fifth, free cities 30%. A lord takes what his town eats and a tenth over, no more. Rent past what the farmers spare comes out of their own food: the country goes hungry.
  - *The market:* the rest of the surplus is offered to the towns reaching it (shared out as before), and a town buys it with goods it can spare (whatever it has over its own needs, at its own prices; a ration is worth 1). It buys only to keep about six months of food in store, and the country takes at most half of what it can spare of any one good a month (it keeps some to trade). A town with little to sell buys little: its crafts are what feed it, and the goods the country takes are made again by its workers. On the card: "offered at market over land; last year it bought … a year there, paid for in its goods".
  - *Grain from afar:* a town on a river (with rafts) or the coast (with sailing) deals in grain: it buys half as much again as it eats from the provinces it reaches by water and keeps a year's food in store; caravans and ships (trade.ts) carry what it can spare to wherever food is dear (food's price rises as a town's stores fall).
- *Good and bad harvests:* each province's harvest this year is good or bad by region (the same years as the towns' own fields: a failure 1 year in 25, a poor one 1 in 10). A short one leaves less to sell and to take as rent; below what the farmers eat, the country goes hungry. Towns live on their stores (granary customs make them keep better) while food grows dear.
- *Back to the land:* a town that went short of food during the year sends people out to farm where its province's countryside has room (up to 15% of its people a year, by how short it went).
- *Better sowing:* a settlement setting its farmers for the year now counts only as much other food work as there is room for (little game and wild food round a big town), and as many more farmers as crowding on its fields asks.
- *Shown:* a town's card gives its own fields (within about 3 miles, worked by up to N% of its workers, its tier's share where the countryside feeds it) and its food brought in (rent and tax from how many provinces; offered at market, how, and what it bought there last year). A province's card lists rent as going to a town "as rent".
- On the stand-in world over 80 years (from 40): towns 19,000 (from 4,100) and countryside 59,000 (from 6,100), about a quarter in towns; before, towns had 38,000 and the countryside 53,000. The biggest towns are 1,400–2,000, fed mostly by rent (seats and the capital); towns without a seat live on their own fields and what they buy. Towns will grow as the countryside fills and the plough and crop rotation let farmers spare more.

**Built (step 5): rings round a city** (`sim/tiers.ts` rings, `sim/economy.ts` fields, `sim/rural.ts` sites, `sim/catchment.ts` grazing; from the doc's von Thünen diagram)
- *Rings,* measured from a market town's or bigger settlement's edge (its footprint): ring 1, 0–3 km (gardens, dairy, orchards; hamlets every 1–1.5 km; about 1.5× yield); ring 2, 3–6 km (woodland for fuel and timber); ring 3, 6–15 km (the grain fields, villages at the land's own spacing: its market's reach); ring 4, 15–30 km (grazing; herds walk to market; beyond, food only by water).
- *The inner ring worked hardest:* a town's own fields now run from its edge out 5 km, and the first 3 km of them yield half as much again (the town's dung on the land, gardens, dairy).
- *Hamlets packed close:* in a farmed province, village sites may stand anywhere outside a market town's footprint; in its inner ring they keep only 1.25 km apart (instead of the land's spacing), the best spots round each town are offered, and they draw half as many people again. No more than half the villages a province's people fill go in the inner rings, so most stay out among the grain fields.
- *Herds from the grazing ring:* a town reaches provinces 15–30 km off over land for their herds only (the herds' share of what the province grows, of its surplus), shared out with the rest of the market. On the card: "herds driven in from the grazing land".
- *Not yet:* ring 2 isn't kept as woodland (the doc marks it optional, and firewood as fuel is still an open question); wood still comes from all the land in reach.
- *Shown:* a town's card says its fields run about 3 miles past its edge, the first 2 its gardens and dairy; a village site's hover says when it lies in a town's inner ring.
- On the stand-in world over 80 years (from 40): 234 village sites, 38 of them in towns' inner rings, holding 290 people each against 180 elsewhere; towns 21,000 (19,000 before), the inner ring's yield feeding more of them. Herds bring in little yet (about 70 people's food a year): this tropical land has little grazing.

**Built (step 6): tuning and the doc's open questions** (the designer's answers)
- *Technology raises what farmers spare and how far grain goes* (rural.ts `surplusPerFarmer`, catchment.ts `landKmOf`):
  - Surplus per farmer: a tenth with farming, 0.15 with the plough, a quarter with crop rotation (as before), then irrigation +0.05 (steadier harvests), selective breeding +0.03, the steam engine +0.10 (farm machines) and mana-working +0.10. With all of them, 0.53: about a third of the people can live in towns.
  - Grain over land: about 15 km on foot and pack animals, 22 km with paved roads, 30 km with the wheel and carts (the same km costing less haulage); by railway (railways or mana rail) up to 300 km along the line itself, at a tenth of the cost. Herds walk in from 15 km beyond a town's grain reach (at least 30). On the card: "by rail".
- *Firewood and fuel:* a town's need, met from the land in reach, as before; no woodland ring (ring 2 stays unmarked).
- *Food needs by race:* each race has its own food need in rations (a medium-sized person eats 1). Choosing a size sets it (Tiny 0.3, Small 0.6, Medium 1, Large 1.6, Giant 3); it can be overwritten for a race hungrier or more frugal than its size. It sets how many the land feeds and what towns need. Races without one eat by their size, as before.
- *Tick lengths:* kept: work, eating and the wild monthly; farmland, village sites, tiers, catchments, rent and market yearly.
- On the stand-in world over 80 years (from 40): towns 23,400 (21,100 after step 5), countryside 59,000: about 28% in towns, as roads, carts and irrigation came in.

**Built (the designer's ask): a population brush in the Peoples tab** (`populateProvince` in `sim/sim.ts`)
- *To start a world further on:* while placing tribes and dawn cities, the map tool *Add* has a third choice, *People in provinces*: pick a race and how many people per province (none, 100 … 25,000, or an exact number), and whose people they are (the nearest clan of that race, or the selected tribe's or town's clan). Click a province, or drag across several, and each gets that many of the race living in its countryside.
- It replaces the race's people already there (none clears them). They are laid over the province's land where the race can live: by farmland if the clan farms, else where the wild feeds most. Its wild folk become that many of the clan's culture, tongue and faith (as its nearest town or tribe), and the clan takes the province if no one holds it.
- A farming clan's people stay, up to what its farms feed; others live off the wild, which feeds far fewer, so the rest die back. A province the race can't live in at all (its climate or ground is against them, per the Library) is refused with a message. Village sites form on painted farmland at the first year's turn.
- The population heat map (View) shows them at once.
- *By density (the designer's ask, the default):* instead of a number per province, pick a density, people per square mile: None, Wilderness 0.2, Sparse 1, Thin 3, Settled 8, Farmed 20, Dense 45, Crowded 90, or an exact figure. Each step is shown as a swatch in the population heat map's colour (deepest from 20). Every province painted gets that density times its own area (a 1,000 sq mi province at 8 gets about 8,000). Food capacity (View) shows how many the land can hold: farmers fill up to it, foragers far below it.

**Built (the designer's asks): simpler race design** (`core/habitat.ts`, `ui/library.ts`, `sim/attraction.ts`, `sim/adapt.ts`, `sim/layers.ts`)
- *Trait help on a long hover:* resting the pointer on a trait (in a species' or race's trait picker, its "lacks" list, or the Traits list) for four seconds opens a card: its description, what it does in the world, and each effect with what it changes in the simulation. Effects the simulation doesn't read yet are marked "kept for later" (stat bonuses from traits, lifespan and offspring percentages, food needs, learning speed, breathing water, herding, crossing mountains by the effect; Fertile, Mountain-born, Mana-sensitive and Adaptable work by the trait itself).
- *Trait effects at work (built after; `sim/traitfx.ts`):* every effect a trait can have is now read by the simulation. Stat bonuses add to the race's stats wherever they count (fighting strength, speed and reach, flying, climbing, swimming, intelligence); Lifespan % lengthens life (fewer deaths a year, its children spread over the longer life); Offspring % more children (Fertile works this way now, the same +40%); Food needs % what each eats; Learning speed % how fast it learns technology; Crosses high mountains and Mana sensitivity as they say; Breathes water crosses water and fishes half as well again; Herds animals herds 30% better; Seafaring makes its cultures begin seafaring whatever their homeland. The hover cards say so. (Of the starting races only the Shwana, Seafarer, change: their cultures now begin seafaring and they swim 10 better.) Four stats aren't read by the simulation at all yet (wisdom, mana, stamina, leaping), so bonuses to them wait with them; the cards say so.
- *Children per family:* the Life section asks how many children an average family raises to grow up, instead of young per birth and years between births. A people's births a year are its deaths a year times that over 2: 2 just keeps its numbers, 2.5 grows slowly, 4 or more fast (Fertile still adds 40%). Blank, it goes by size exactly as before (about 2.6 for medium-sized peoples, 5 small, 8 tiny); older libraries' young per birth and years between births are still read where it isn't set.
- *Habitat sliders:* a species' Environment (and a race's "Where it lives") has three sliders, each with four dots on one scale: the inner two the comfortable range, the outer two the survivable limits.
  - *Temperature* (°F, with °C): the coldest season against the left dots, the hottest against the right. *Rainfall* (desert, arid, dry, seasonal, moist, wet, very wet, rainforest, drenched): the wetter season against the left (too dry), the drier season against the right (too wet). *Altitude* (sea level, lowland, foothills, highlands, high mountains, peaks, then sky layers 1–3).
  - Inside the comfortable range a place is easy, and being comfortable on every count draws them (in place of the old preferred climates and heights). Between it and a survivable limit life is harder the further out (up to half as easy at the limit: fewer births, more deaths). Past a limit it is much harder (as past an old tolerance), and soon too harsh to live at all.
  - A race's sky layers follow its altitude range: comfortable up to a sky layer, it is at home there; one past its comfort but within its limit it settles less gladly; one past its limit it won't settle. (How it gets there is as before: wings, airships, vines.)
  - Traits that changed a tolerance (Cold-adapted, Heat-adapted, Mountain-born) and what a culture adapts to over the generations move the dots outward (a level: 4 °C hotter, 9 °C colder, a rain or altitude step).
  - These replace the five 1–5 tolerances, the preferred climates and the mountain zones in the editor (beasts keep theirs). A species or race nobody has drawn yet shows what its old settings give (comfortable all the way to its old limits) and lives exactly as before; moving a dot gives it ranges of its own. A race's slider shows its species' until moved ("Use the species'" puts it back).
- On the example: Humans comfortable from sea level to the highlands and surviving up to sky layer 1 live easily below the highlands, less easily up to the peaks and the first sky layer, and hardly at all above it.

**Built (the designer's ask): one environment panel per race** (`ui/library.ts`, `core/library.ts`, `core/libstore.ts`, `sim/layers.ts`). A people's environment is drawn in one place, the race's "Where it lives" panel: the three habitat sliders, fresh water, preferred ground cover, layer, special needs, what draws it, adaptable and always-kept traditions. The species no longer has a separate Environment section (beasts keep theirs). A species with several races has a "Copy to the other races" button. Older libraries are brought over once (`habitat-1`): the species' ranges, tolerances, ground cover, layer and special needs go to each of its races that had none of its own, then are cleared from the species, so the peoples behave exactly as before.

**Built (the designer's ask): the red is hard, never impossible** (`sim/attraction.ts`, `sim/density.ts`, `sim/sim.ts`). Past a race's survivable limits (the sliders' red) a place is no longer off limits for being too harsh. Hardship is measured against the race's own birth and death rates: births fall to three quarters at worst, deaths rise by a fifth at worst. At the survivable limits a well-fed people grows about half as fast as at home; deep in the red a well-fed people barely holds its numbers and any hunger shrinks it. Such places draw them little (attraction × the climate factor), so few go by choice, and those who stay adapt over the generations. Only water (and impassable ground) still makes a place off limits.

**Built (the designer's asks): the map tools in a running world** (`ui/peoples.ts`, `sim/sim.ts`, `sim/economy.ts`). The Peoples tab's map tools now work once the world is running too: Select & move, and Add people (the province population brush, by density or by count). Tribes and settlements can be dragged by hand in a running world. A moved town keeps its realm's land and takes any unheld land round its new place. Its trade routes and caravans find their way to it afresh, its tunnels are let go, and villages joined to it (or the town it was joined to) stand apart if it went far. Settlements on the other layers stay put. Grabbing favours a dawn city over the villages and tribes crowding round it, and a click with a shaky hand selects without moving.

### Peoples spreading into new country (agreed with the designer)

Families in the countryside spread out from the provinces they live in, evenly, into provinces with fewer people. Where they reach country they couldn't live in before, those who survive there learn how, and spread on; where the land can't feed their growth, tribes break off, or they keep spreading until they meet something harder.

- **Even spread.** People spread from fuller provinces into emptier neighbours. How fast depends on how many people the growing province has, how many peopled provinces touch the empty one (it fills from them all), how many the empty one can feed, and how hard it is to get there (its ground, and how well the race takes to it).
- **Learning new country (the designer: "if they survive there, they get the tech").** When families reach country off limits to them only for want of water (dry country with a wet season, like steppe), a few go in as pioneers on hard terms. If they hold on there, their culture learns to live there (water skins: carrying and storing water). From then on that country is livable for that culture, and for cultures that split from it.
- **The most severe country (deep desert).** Only for a race that can live there by its own nature, or for tribes: a tribe can live there if water is within its travel, or it is rained on now and then.
- **Too many for the land.** A province with more people than it can feed, and no emptier neighbour to spread into, sends its extra people off as a tribe of its clan and culture, looking for land. Only when that fails do they go hungry and die back.
- **Others' land.** Peoples spread wherever they are able, into land other realms hold too, unless that realm has a law keeping other races out. People spreading into another lord's province within the same realm belong to that lord from then on (the people of a province are its holder's).

Steps:
1. Even spread between provinces.
2. Pioneers and learning dry country (water skins).
3. The surplus breaking off as tribes.
4. Tribes in the most severe country (water within travel, or rain now and then).
5. A realm's law keeping other races out of its land.

**Built: step 1, even spread between provinces** (`sim/density.ts`). Within a province, families still drift toward the points with food left. Between provinces they now spread evenly (`spreadProvinces`): each month a share of a province's families sets out for each land neighbour that is less full. "Full" means people over the food the race can find there: wild food, what they ate, and a little of the game. The share is 2% per unit of the gap at even going, shared among its neighbours, and divided by the neighbour's roughness (hills, forest, mountains). It is up to 1.5 times faster into country the race takes to easily (coasts, rivers, its preferred ground), and at most 6% of a province goes in a month. A province fills from all its peopled neighbours at once. Land the race can't live on at all isn't entered. Without a province map every point is its own province, and families drift point to point as before. On the stand-in world over 40 years the countryside reached 39 provinces with 10 or more people (31 before), and there were 57 villages and towns (35 before).

**Built: step 2, pioneers and water skins** (`sim/attraction.ts`, `sim/density.ts`, `sim/sim.ts`, `data/techs.ts`). Water skins is a technology (Food and land, after Hunting). It isn't found the usual way: pioneers learn it by holding on in dry country, and others learn it from those who know it.

- **With water skins** a people lives further from fresh water (`WATER_SKINS`): Normal needs up to 30 km (about 19 mi, from 10 km), or where a wet season's rain will do. High needs go to 10 km (from 3), and Low needs to 60 km (from 30).
- **Dry country** is country off limits only for want of water that water skins would open: steppe and dry grassland. Deep desert, with no wet season and far from any water, isn't dry country in this sense; it stays closed (step 4).
- **Pioneers.** Families who don't know water skins go into a dry province at a quarter of the usual pace, keeping mostly to whatever wetter ground it has. They live there on hard terms (a climate factor of 0.35: fewer births, more deaths) and are no longer wiped out.
- **Learning.** If a dry province (dry country most of it) holds 25 or more of a race's pioneers for 5 years running, the main culture of its people there learns to live in dry country. All its clans and towns get water skins, and the event is logged.
- **After that**, its families go into dry country like any other land, its tribes can camp there, and its towns can be founded there.
- **Passing it on.** Cultures splitting from it keep the knowledge. A culture whose clans learn water skins from others (by contact or knowledge exchange) knows dry country too.
- **Saving.** Pioneers' years are saved with the world.

On the stand-in world, one culture (the Torka) learned it within the first ten years. Its people in the steppe grew from 20 to about 300 over 40 years.

**Built: step 3, too many for the land** (`sim/density.ts`, `sim/sim.ts` `breakOffTribes`). Each month, a province where a race's families are more than its food feeds (over 1.1 times; game counts), and that has no emptier neighbour to spread into, is crowded. Neighbours are full, are sea, or are land the race can't live on.

- **After 6 months running crowded**, the extra people set out as a new tribe. That's the surplus over what the land feeds: at least 40, at most 600, and never more than 30% of the province's people.
- **Whose tribe it is.** It belongs to the province's holder if that clan is of the same race and culture, else the nearest clan of that race and culture, else a new clan of that culture. It takes the province's mix of culture, language and faith.
- **Where it starts and goes.** It sets out from where most of them live and looks for land as tribes do (`chooseGrounds`).
- **Resetting.** A month not crowded starts the count again (the count isn't saved with the world).
- **Logged** as "Too many for the land: … set out as a new tribe, the …, looking for land."

On the stand-in world none broke off in 80 years: its land is far from full, so crowded provinces always had emptier neighbours to spread into. It shows on hemmed-in land: islands, valleys walled by mountains, or land boxed in by full neighbours.

**Built: step 4, tribes in the most severe country** (`sim/attraction.ts`, `sim/sim.ts` `tribeInfo`). Deep desert, too dry even for water skins, stays closed to families and towns. A race that can live there by its own nature (its water need and habitat ranges in the Library) lives there as anywhere. A tribe can camp there in two cases:

- **Water within its travel.** Fresh water within about three days' walk at its pace (about 45 km for most peoples; six days, about 90 km, with water skins). It goes to the water and back.
- **The odd rain.** It is rained on now and then (a season with at least half the rain that counts as wet), and it lives off the rain pools.

Such a camp draws a tribe little (water 0.35 or 0.3 against 1 by a river) and is hard on it (a climate factor of 0.5: fewer births, more deaths). The rule is asked only for a tribe's camps (its summer and winter grounds, and its people's lives there). Placing tribes at the start, families spreading, villages forming and a tribe settling down keep to land the race can live on. So a desert camp never becomes a town, unless the land itself changes or the people learn to live there.

The stand-in world has no tribes, so this is checked by tests only.

**Built: step 5, a realm's law keeping other races out** (`sim/sim.ts` `landLawsYear`, `closeLand`; `sim/density.ts`; `ui/peoples.ts` realm card). A realm's land can be closed to a race (`Realm.closedTo`). That race's families don't spread into provinces the realm holds; those already there stay. A realm of the same race is never closed to its own people.

- **Who passes it, on its own.** Each year, a settled realm (one with a capital, and rule beyond clans and tribes) closes its land to a race once that race's families are a good share of the countryside in its land. The share depends on its race's attitude to others in the Library: 15% for a wary race, 40% for an indifferent one. A welcoming race never does. Logged as "… closes its land to the …".
- **The author's hand.** The realm card has an "Its land" section listing the races it's closed to (since when, and whether by your hand), with an Open button for each and a "Close its land to…" picker. A race you open it to stays open: the realm won't close its land to them on its own again.
- **Within one realm.** People spreading into another lord's province belong to that lord from then on (a province's people are its holder's), as the designer asked.

On the stand-in world no realm passed the law in 80 years: its realms are still chiefdoms of clans and tribes, and its peoples barely mix. The control was checked in the browser.

### Roads from the bottom up (agreed with the designer)

Rebuilding how roads come about, layer by layer: the ground, what wears it, trails, how ways are found, built ways, and who uses them.

**Built: step 1, village paths** (`sim/roads.ts` `walkingLinks`, `villagePaths`; `ui/peoples.ts`). Every place walks to its neighbours: settlements (villages, towns, cities) and farm villages alike, within a day's walk (30 km).

- **No redundant paths.** A path doesn't go on past one village to reach the one beyond: A and B get no direct path when some C is nearer to both than they are to each other and going by C is at most 25% longer. The path runs A to C, then C to B.
- **Spread-out neighbours.** A village with neighbours spread all round it gets a path to each.
- **The nearest dozen.** Each place is weighed against its nearest 12 within reach (a path past them would have one on the way), so it stays quick with thousands of farm villages.
- **Wear.** Each path wears the points of the grid it crosses every year: 5 for two places of 150 people, more between bigger places, up to twice that. Where paths run together the wear adds up. Two villages of about 200 wear a trail between them; hamlets of 20 don't, unless their paths run together with others.
- **The way over the land.** Settlement-to-settlement paths follow the easiest way over the land (round mountains, through passes, fording rivers). Short paths between farm villages run straight.
- **Replaces** the old straight town-to-joined-village paths.
- **On the map,** the paths are drawn as thin dashed lines between the places once zoomed in (where the farm villages show).

On the stand-in world over 40 years, trails grew to 168 points of the grid (114 before), with 136 paths among 126 places, and no slowdown.

**Built: step 2, traders keep to the paths** (`sim/roads.ts` `networkWay`, `traderWay`, `betterWays`; `sim/trade.ts`). A trader no longer finds a fresh way straight across the land between two towns. It goes from place to place along the walking network (the village paths of step 1).

- **Where the paths don't reach** (no village within a day's walk), it strikes out across country to the nearest places on the far side (up to 160 km, to its 8 nearest). It counts that 1.6 times dearer than going by the paths. So it keeps to the paths unless they are about twice as long as going straight (on easy ground), and across country it takes the easiest way over the land, worn ways and roads first.
- **Trails and roads count.** Paths with trails or roads on them are quicker, so busy paths draw more traders, and the traffic gathers on the same chains of paths, where trails and then roads form.
- **Settled once.** A route's way is settled at once (no scouting trips), and once a year it is checked against the network's best way. It changes when that is clearly better (15% quicker), as the network grows.
- **Rebuilt yearly.** The network is rebuilt each year with the village paths (or built when first needed after loading).
- **Unchanged:** trains keep to the railway; ships and airships go their own way.

On the stand-in world, where towns are about 39 km apart across wild land with few farm villages between them yet, most trips still go across country and the trails came out about the same (169 points of the grid at year 40, against 168), with no slowdown.

**Designer's notes: towns on the coast**
- A dawn city (or any town) stands exactly where it is dropped, right up to the painted coast; it no longer snaps to the nearest of the climate's points (10–20 km apart), which could pull it inland or refuse a drop by the sea. The page gives the simulation the painted land itself for this.
- For its food, trade, roads and province, a town on the coast whose own climate point is sea uses the nearest land point by it.

**Designer's notes: climate updates and map drawing**
- *The climate updates only when asked:* painting marks it out of date ("Climate is out of date: press Update climate", the button highlighted) instead of working it out again after every pause. An *Auto update* box beside the button turns the old behaviour back on (remembered on this device; off to begin with).
- *A bar over every tab* says when the climate is out of date with the painting (the provinces and peoples use the climate), with its own Update climate button.
- *Panning draws ahead:* besides what is on screen, the map's pictures are drawn ahead of time in a ring round the view (nearly twice its size at the zoom shown, three times its size a little coarser), and a coarse picture of the whole map is always kept as a backdrop, so moving across the map finds the pictures ready, or at worst a coarse stand-in, never blank.

**Build order (proposed)**
1. *Wilderness density:* per race, spreading and dying out, eating game and wild plants (provinces totalling their stocks and regrowth), races sharing or pushing out; the heat map (total and by race).
2. *Settlements from density:* founding at the best spot, belonging to the land's holder or standing alone, growth, villages joining towns (a day's walk or ride), and the pooled stores and feedback.
3. *Land and borders:* holding by settlements and presence, whole-province claims to fill gaps, soft contested borders, war and peace moving land with settlements, the border drawing.
4. *Roads:* village paths, traders finding terrain-following routes, wear and tiers, reuse and branching, better routes replacing old ones, building only where used.


- **No tiles.** Everything has a real position; areas are shapes.
- **Time:** an active day-by-day mode, plus faster steps (week, month, year) and time skips (a month, a year, many years). The climate switches between its summer and winter versions.
- **Groups, not individuals:** the simulation tracks groups (clans, tribes, settlements, armies, parties, caravans, guilds).
- **Notable individuals** travel with those groups: rulers, heroes, guild masters, spies and others. For example, a spy has to make their way to another nation, travelling from city to city to get where they're needed.
- **Existing systems all come back** (technology and eras, culture, religion, the market, wars and diplomacy), with changes made to each as we go.


### Races, sub-races and the god's hand (agreed with the designer)

**The purpose (the designer).** The simulation is mainly lore for writing and tabletop campaigns: a living world that does the heavy work of building a complex world, which the author directly controls and steers. Users have far more direct control than first planned. Every part of the world keeps state the author can see and edit, a simple automatic rule that moves it on, and the author's controls: set it, lock it, steer it. Systems are being reworked toward that, starting with races, population and culture.

- **Traits are flavour.** They describe a race, with no benefits or drawbacks in the simulation for now.
- **Anywhere with food and water.** Any race can live wherever there is food and water (its water need still holds). Its habitat sliders only mark its home climate; away from home life is a little harder at first.
- **Sub-races from climate and altitude.** A group of a race that holds another climate zone (any of the 14) or altitude band for about five generations, fairly cut off from its race's main body, becomes that country's sub-race: a new race in the Library, of the same species. A group in contact with a big body of its kin keeps mixing with it and stays as it is; a unified race doesn't change.
- **Blending back.** Where sub-races of one species meet and mix for generations, they blend back into their common race (Highland Humans and Lowland Humans make Humans). Different species never blend.
- **Placing peoples.** The author can pick an existing race (sub-races included) to place, or let the brush choose. In each province it uses the race's sub-race for that country if there is one, and makes a new one when there isn't.

Steps:
1. Traits as flavour.
2. Anywhere with food and water; life away from home only a little harder.
3. Sub-races forming in new country (cut off, about five generations).
4. Sub-races blending back where they mix.
5. The brush choosing or making sub-races.

**Built: steps 1 and 2** (`sim/traitfx.ts` `TRAITS_ACT`, `sim/attraction.ts`, `sim/sim.ts`, `sim/layers.ts`, `sim/culture.ts`, `ui/library.ts`). Trait effects are off (`TRAITS_ACT` false): no stat bonuses, no changes to lifespan, births, food, tolerances or habitat ranges, and no abilities from traits (crossing mountains, breathing water, herding, mana-sensitivity, layers). Being adaptable now comes from the race's own option only. The Library still shows and edits traits, and a trait's card says they are flavour for now. Away from a race's home climate, births fall by at most a tenth and deaths rise by at most a tenth (`hardBirths`, `hardDeaths`), so a well-fed people grows anywhere. Climate never closed land before this (step 1 of the red), and water still does (with pioneers and water skins). The stand-in world over 40 years came out much as before.

**Built: step 3, sub-races forming** (`sim/subraces.ts`; `core/library.ts` `Race.origin`; `sim/sim.ts`; `ui/peoples.ts`, `ui/worldview.ts`).

- **Kinds of country.** Each province is a kind of country: its most common climate zone (the 14 of the climate) and altitude band (lowland; highland, from foothills and highlands; mountain, from high mountains and peaks).
- **Home countries.** A Library race's home country is where most of its people live when the simulation first sees them (`SimState.raceHome`). A sub-race's home is the country it grew up in.
- **Counting the years.** Each year, a race's groups living in another kind of country than home (runs of neighbouring provinces of one kind, at least 10 of its people each) count the years, province by province.
- **Contact.** Contact is judged province by province. A province bordering its race's people in other country stays in daily contact and keeps its race: the meeting zone, where step 4 will blend them. Provinces further in live apart and count.
- **Growing apart.** When the provinces living apart hold at least 200 of its people, and have lived there about five generations on average (weighted by their people; a generation is 35% of the race's lifespan, at least 15 years: about 123 years for Humans), they grow apart.
- **What they become.** An ancestor whose home that country is, else a sub-race the race already has there, else a new one. A new sub-race is made in the world's Library, as a race of the same species: a copy of its parent with its own id, a name from its country ("Highland Human", "Rainforest Elf"; the author can rename it), a note of where and when it grew apart, its origin (parent, zone, band, year), and habitat sliders centred on that country.
- **Converting.** Its families in the wild, the wild folk's make-up, and the towns and tribes in those provinces become the sub-race, and the event is logged.
- **Kin.** A realm's land law never keeps out its own species' sub-races.
- **Keeping it.** A world using the shared library is given its own copy when its first sub-race forms, so the sub-race is saved with the world.

On the stand-in world (a continuous spread of Humans and Elves), groups started counting about year 45. The first sub-race, Rainforest Elf, formed between years 180 and 190, with about 6,700 people in the wild and 16 towns.

**Built: step 4, sub-races blending back** (`sim/subraces.ts` `blendYear`, `commonRace`). Each year, a province where two or more races of one species live mixed is counted. Each of them must be at least 15% of that species' people there and at least 10 people, and they must have a common ancestor (the nearest race they all grew from).

- **After about three generations** of mixing there (a generation is 35% of that ancestor's lifespan: about 74 years for Humans), they blend into that ancestor. Highland Humans and Humans make Humans; two sub-races of Humans make Humans. Their families, wild folk, towns and tribes there become it, and the event is logged.
- **A month not mixing** starts that province's count again (the counts are saved with the world).
- **Never blending.** Races of the Library with no common ancestor (Elf and Winter Elves) never blend, nor do different species.

**Fixed: families share the wild food fairly** (`sim/density.ts`). Races in the wild used to eat one after another in a fixed order, so where two lived at one point the race listed first ate its fill and the other went hungry; a newly formed sub-race, always listed last, withered where its parent race spread back in (on the stand-in world, the Rainforest Elves fell from about 6,700 to under 700 in 30 years). Now each point's wild plants are shared among the races there by what each needs.

**Built: step 5, the brush fitting races to the land** (`ui/peoples.ts`). The race picker lists every race, sub-races included, so a sub-race can be placed directly. The population brush has a "Fit to the land" box, on by default. In each province painted, the chosen race is fitted to that kind of country (`subraceFor`):

- its home keeps the race itself;
- an ancestor's home gives that ancestor;
- a country where it has a sub-race gives that sub-race;
- otherwise a new sub-race is made on the spot, with a notice to rename it in the Library (and the world keeps its own library).

A race placed for the first time calls that province's country home. No race is made for a province its people couldn't live in (no fresh water, ground they can't cross). The people added join the nearest clan of the same species. With the box off, the brush places exactly the race chosen.

**Fixed: one species shares its land** (`sim/density.ts` `canLiveTogether`). A wary race (Elves) treated its own sub-races as strangers and pushed them out where they met. Races of one species now always live side by side.

### Counties (agreed with the designer)

Each province is split into counties. Settlements stand at set spots in their county, and the county's room limits how many and how big. Resources are counted by county. Roads run within and between counties. A county's lord decides its main settlement.

- **Size.** Counties are about 350 sq mi each (about 20 mi across), so a standard 40-mile province has 4 or 5; more land, more counties.
- **Room.** A county has a point of room per 60 sq mi of land. A village takes 1 point, a town 3, a city 6, and a great city the whole county: nothing else can form there. As villages grow into towns, fewer fit.
- **Spots.** Each county has set spots where its settlements stand.
- **Resources.** Each settlement has its own set of what it produces, gathered by county. The detailed town budget goes (stockpiles, jobs, rent and tax in goods, market buying). Trade between counties is a link carrying named goods, which builds roads and wealth.
- **Roads.** Paths within a county run from each settlement to the county's main settlement; between counties, from main settlement to main settlement of neighbouring counties; busy links grow into roads.
- **Lords.** When a lord is given a county, its main settlement (its seat) is chosen then, at random (favouring the bigger), and each of its settlements gets its own rolled measures of whether it stands (how stable, how well defended).
- **Also agreed.** Population by province. Culture like races (spreading with people and from towns, growing apart when cut off, blending where mixed; traditions as flavour), and faith and language the same way.

Steps:
1. Counties: made, shown, room and spots.
2. Settlements on county spots, limited by room.
3. Population by province.
4. Resources by county, and the town budget cut back.
5. Roads within and between counties.
6. Lords, seats and rolled measures.
7. Culture, faith and language by province, like races (built).

**Built: step 1, counties made and shown** (`core/counties.ts`; `ui/provinces.ts`).

- **How they're made.** Each land province is split into round(its sq mi / 350) counties, at least one, on the provinces' own fine grid. Seeds are spread through the province (the first a repeatable point of it, each next the point furthest from those chosen), settled twice toward their counties' middles. Each county is grown from its seed over the province's points, so it is one piece.
- **Room and spots.** A county's room is its sq mi / 60 (at least 2). It has as many spots: the point nearest its middle first, then each next the point furthest from those chosen, a little off the grid.
- **Never saved.** Counties are worked out from the provinces whenever they are, never saved: the same provinces give the same counties.
- **On the map.** The Provinces map draws county borders as fine dashed lines inside the provinces, and their spots as small dots closer in. The cursor readout and a province's card give its counties, sizes and room.

**Built: step 2, settlements on county spots, limited by room** (`sim/countyroom.ts`; `sim/rural.ts`, `sim/tiers.ts`, `sim/sim.ts`; `core/counties.ts`; the province map kept on the environment as `env.pmap`).

- **Room taken.** Every settlement and farm village stands in a county and takes room by its size: a hamlet, village or farm village 1, a market or large town 3, a city 6, a great city the whole county (`roomOfTier`, `countyUse`).
- **New places.** Farm villages form only on free spots of their province's counties with room left, the best spots first (by farmland, water, traffic). The old spacing rules and inner-ring packing are gone with counties. New villages from the wild and tribes settling down stand on a free spot of the county there, and are not founded where the county is full. Ruins are rebuilt only where their county has room.
- **Placing by hand.** A dawn city the author places snaps to the nearest spot of its county, whatever the room.
- **Growing.** A settlement rising a size (market town, city, great city) needs the room that size takes beyond what it takes now (`makeRoom`). If the county is short, the smallest of its neighbours there join it, farm villages first, then smaller settlements (never a dawn city, a capital, a holy place, or a town under siege); their people move in, and it's logged ("… has grown over …"). If even that isn't enough (a bigger neighbour), it stays the size it is. A great city takes in everything else in its county.
- **Farm village to market town.** It needs room for a market town (3 for its 1): free room, else the smallest farm villages of its county joining it.
- **Spots.** Every spot now lies inside its own county (the first is the county's own point nearest its middle).
- **Without counties** (no province map, as in older tests) the old spacing rules hold.

**Built: step 3, the countryside by province** (`sim/density.ts` `provinceMonth`; `ui/peoples.ts`). With provinces, each province holds each race's families as one number; its points only show them. Each month:

- **Food.** The province's food (its wild plants and farm food, and a little of its game) is shared among its races by what each needs. Game is at most each race's meat share.
- **Growing.** Each race grows or dies back by how well fed it is and how hard its land is on it there: the climate away from home, averaged over where it lives, and dry country for pioneers. Families round a town grow faster where most of its land is round one.
- **Showing.** Its people are laid over the points they can live on, by their food, and the plants eaten and game taken come off the province's land.
- **Spreading and pressing.** Families spread between provinces as before (`spreadProvinces`). Races that can't live together press on each other province by province.
- **Without provinces** (tests), the per-point model holds.

The author's hand, in the Peoples tab's Add tool (setting up or running):

- **Lock provinces.** Click or drag. A locked province's people stay exactly as they are: no growth, no dying back, none moving in or out. A stroke begun on a locked province unlocks.
- **Province capacity.** How many people, all races together, a province's land feeds, in place of its own food (0 clears it); its people grow or dwindle toward it.
- **Saving and the readout.** Both are saved with the world (`provLock`, `provCap`) and shown in the cursor readout.

On the stand-in world over 220 years the province model came out close to the per-point one: 361,000 in the countryside against 308,000, 396 settlements against 383, 281 farm villages against 279, at much the same speed.

**Built: step 4, first part, resources by county** (`sim/countyroom.ts` `settlementMakes`, `countyProduction`; `ui/peoples.ts`). Each settlement's production in a year (a month's making, twelve times over, and its harvest) is gathered by county: each settlement keeps its own, and the county holds the sum. The Peoples tab's cursor readout gives the county under it: its settlements and farm villages, the room they use of its room, and what it produces in a year (its six biggest goods).

### The county economy (agreed with the designer)

The county holds the market's books, kept by settlement, so each settlement has its own section and its own character: the iron town's iron is in its section of the county market. A town that buys iron from it pays the iron town, and the county takes its fee too.

- **Set once, not reckoned every month.** When a settlement starts a harvest or a trade, it sets how much it makes a month, from how long the work takes on average. It then makes that each month without checking.
- **Rescanning.** A settlement looks again only when something big happens: its people change by more than a quarter, it changes size, learns a technology, is besieged or freed, loses a supplier, or goes hungry.
- **Supply and demand.** A county short of a good for a while has one of its settlements take it up.
- **Checks.** A market check each quarter (deals made, kept or ended), and a review each year (harvest, taxes, lords' orders).
- **Deals.** Trades are value for value and last until a check decides to stop or change them. Long-distance traders keep standing routes the same way.
- **Lords.** Taxes go up the chain each year: knight (town) → baron (county) → count → duke → king, a tenth at each level, which a lord's nature can push between 10% and 60%. The ruler grants land to lords, who grant it on down to counties: at the start to family and favourites, conquered land to the generals who took it, a dead holder's land to the heir by the succession law or back to the lord. A lord's nature steers their orders (rich in iron and iron sells well: work iron and trade for the rest). Titles follow the government and culture.
- **The market fee** is 10% of what changes hands.

Work order:
1. The county ledger and market (built).
2. Trade links between counties, through the settlement on the road; standing routes (built).
3. Lords and the court: the chain of land, taxes, natures and orders (built).
4. Sieges, roads and technology moved onto the ledger (built).
5. Cards and the log at lore level (built).
6. Roads within and between counties (built).
7. Culture, faith and language by province, like races (built).

**Built: stage 1, the county ledger** (`sim/ledger.ts`; `sim/economy.ts` `scanRates`, `needsRescan`, `ledgerMonth`; `sim/sim.ts`; saved as `ledger`). With counties, settlements no longer reckon their jobs every month.

- **Rates.** A settlement's scan puts its people to work: food first, up to what it needs and a little over, with less from each extra hand; then its needs (tools, cloth and the like); then a good its county has asked it to take up; then its best five offers. The result is a monthly rate for each good, which it then makes every month (the wild plants and game come off the land, and the harvest follows the year's weather).
- **Rescans** happen only on the big events above. Monthly, it eats, keeps, and spoils as before.
- **County books.** Each county keeps a book: its takings, its deals, and the goods it has been short of. The settlements' stores are their sections.
- **The quarterly check.** Hungry settlements rescan. Deals are reviewed. A settlement short of food or a need buys from one in its county with some to spare, at a price that rises with how short it is. It pays in a good the seller lacks if it has six months of it, else in coin. The county takes 10%. Deals run every month until a check ends them; a seller that is gone or can't supply ends its deal, and the buyer rescans. A good short two quarters running is taken up by the settlement best placed for it ("… has taken up iron for its county, short of it.").
- **Without counties** (tests, layers) the old monthly budget holds.

On the stand-in world over 220 years: 386 settlements (396 before), 334,000 in the countryside (361,000), and 199,000 in the settlements (124,000), with everyone fed at about 0.97 and no ruins. Some 450 to 680 deals are standing in later years, and a few hundred settlements take up a good each decade. It runs about a fifth faster.

**Built: stage 2, trade between counties through their markets on the road** (`sim/ledger.ts` `countyTowns`, `roadScore`, `gatesOf`, `TradeLink`; `sim/trade.ts` `linksYear`; `ui/peoples.ts`; saved as `links`, and each county's gate in its book).

- **The county's market on the road.** Each county has one gate: the settlement standing best on the road, judged by the way at its door (trail, road, highway), the trade routes through it, its size, and whether it is a capital. It is chosen when the county first needs one. At the yearly review another settlement takes over only if it stands half as well again on the road; that is logged ("… has become its county's market on the road, in place of …").
- **Only the gates trade between counties.** The county's other settlements send no caravans of their own. The gate's caravans carry what the whole county can spare. The goods are taken from its settlements by what each can spare, and the gate buys them at its own price. Each settlement earns from its share (second hand), and the county takes its 10%. The goods that come back land at the gate (first hand), and reach the rest of the county through the county market's deals. Settlements in the sky and the deep, and worlds without counties, trade as before.
- **Standing trades.** A gate's first good trade with another county's gate becomes a standing trade: the same partner, with the same goods out and back, trip after trip, without looking about. Each gate holds one standing trade out, and any number in. It is logged once it has stood its first year and its caravans have gone ("Ford and Saltmarsh, the markets of their counties, have a standing trade: amber for copper."); the many that come to nothing pass quietly (stage 5). A standing trade goes while it gains at all; a new one needs a clear gain.
- **The yearly review.** A trade whose gate has changed goes to the county's new gate. A trade whose sendings or barters failed more often than they went has its goods picked afresh on the next trip. A trade unused for a year is let lie; unused a second year running, or between peoples no longer willing to trade (a grudge, a war, an embargo), or with no settlement left at the far end, it ends ("The standing trade between … and … has ended.", logged only for a trade that was announced).
- **The readout.** The Peoples tab's cursor readout gives the county's market: its gate, its standing deals and its takings, and up to four of its standing trades.

On the stand-in world over 220 years: 388 settlements (386 with stage 1 alone), 350,000 in the countryside, 163,000 in the settlements, everyone fed at about 0.97, no ruins. 147 standing trades stood at the end; about 50 to 130 begin and 60 to 120 end each decade. Ending a trade after a single unused year left only 89 standing, so a trade is let lie one idle year before it ends. The county's market changed hands only a few times in the whole run.

**Built: stage 3, lords and the court** (`sim/court.ts`; `sim/sim.ts` `landBest`; `sim/ledger.ts`; `ui/peoples.ts`; saved as `lords` and `titles`; the ruler's rate and treasury on the realm).

- **The chain of land.** Each realm's land is held as titles: a duchy (a great lord over about five provinces, once the realm has six), a province (a lord), a county (a county lord), and a town (a holder, for each settlement besides its county's seat). The ruler holds the duchy round the capital directly. Each holder holds the seat of the title above them: the province's lord holds its seat county, and the great lord holds their seat province. Only counties with settlements or farm villages get a county lord; the rest are held by the lord above. Duchies are kept year to year (a new one is added, furthest from the others, as the realm grows); each province goes under the nearest seat.
- **Titles by government.** Great lord, lord, county lord and town holder are named by how the realm holds its land. Feudal: Duke, Count, Baron, Knight. Appointed governors: Governor-general, Governor, Prefect, Reeve. The state directly: Viceroy, Governor, Magistrate, Steward. Temples: Archprelate, Prelate, Abbot, Prior. Free cities: Grand syndic, Syndic, Burgomaster, Alderman. Clans and tribes: Warlord, Clan head, Elder, Headman. Female forms where they differ.
- **Grants.** In a realm's first year at court, the provinces and duchies go to the ruler's family first, then to favourites; the rest to favourites. Land a realm conquers goes to one of its generals who holds none yet (from its armies, the nearest first, else one at home) ("… has granted the lordship of … to … (for taking it)"), else a favourite. New land goes to a favourite.
- **Death and succession.** Lords age and die by their race's lifespan. Where the realm hands land down (hereditary succession, or clans and tribes), their heir, a child of their house, takes all they held (half the time with their parent's nature). Under appointed governors, the state directly and temples, the land goes back to the liege, who gives it out again.
- **Natures and rates.** Each lord has a nature: greedy, ambitious, industrious, just, generous, cautious, pious, cruel or idle. Their rate on those below is a tenth, pushed by their nature (cruel +30%, greedy +20%, ambitious +10%, generous −5%, and so on), between 10% and 60%. The ruler takes 10% unless set by hand.
- **Taxes, yearly.** People pay their own holder that holder's rate of what their settlement made in the year (its goods at their worth). Each holder pays their liege the liege's rate of what they took in, up the chain, and the rest reaches the crown (its treasury). Each lord keeps what they don't pay on. The cards show what each took in and paid.
- **Orders.** A county lord gives their county's seat a standing order by their nature. The greedy, ambitious and industrious have it work the good its land is richest in against the world at large (at least half as rich again), weighed by the square root of its worth so the land's own riches count most: "the land is rich in iron, so work iron, and trade for the rest". It gets two fifths of the hands left after food, needs and the county's role. The just, generous and cautious have it grow more food when it goes short (it aims at 1.4 times what it eats, not 1.15). An order holds while the lord holds the county, and is logged once ("Baron … has ordered … to work iron."). An order is worked besides the settlement's needs and its county's role, never in their place: when orders took a settlement out of its county's roles, most counties (one settlement each) never took up a missing need, and on the stand-in world nearly half the villages dwindled away within a decade.
- **The author's hand.** A realm's card has a Court section. It shows the ruler's rate (set by hand) and the crown's takings, how many lords of each rank there are, and up to twelve of the highest lords. Each has a nature to choose, a rate to set (10–60%), and a "keep" box: a kept lord never dies and keeps their land. A settlement's card and the county readout give the chain of holders above it, with each one's nature and rate, and its standing order.
- **Without counties** (no province map) there is no court.

On the stand-in world over 220 years: 390 settlements, 345,000 in the countryside, 168,000 in the settlements, everyone fed at about 0.98, no ruins, at much the same speed. By the end there were 435 lords holding 37 duchies, 192 provinces, 411 counties and 17 towns; the crowns took in about 74,000 a year. Some 5 to 25 lords die each decade and 5 to 25 grants are made; a few dozen orders are given in all (mostly silk and ivory in that warm world, and food). No town was taken in war in that run, so conquest is checked by the tests.

**Built: stage 4, sieges, roads and technology on the ledger** (`sim/ledger.ts`, `sim/trade.ts`, `sim/court.ts` `payWorks`, patronage; `sim/ways.ts` `payFrom`; `sim/tech.ts`; `ui/peoples.ts`).

- **Sieges.** A settlement under siege is cut off. Its county deals stand, but nothing moves either way until the siege ends (they are neither paid nor ended), and it makes no new ones. No caravans reach it (those on the road turn home), and it sends none. It pays no taxes that year. When the siege lifts, it sets its work again (a rescan) and its deals go on.
- **Roads and bridges.** A county's works are the county's. A settlement building a way (a track, road or railway, a bridge, or a year's upkeep) takes the materials from its own stores first, then up to half of what each other settlement of its county keeps. Its county's lord buys them at their worth (each settlement earns from what it gave); the crown pays for royal roads, and for works in counties the ruler holds. Lords and the crown can run into debt for them. Without counties a builder pays from its own stores as before.
- **Learning.** Lords whose nature values learning (ambitious, industrious, just, generous and pious) keep scholars at their county's seat once they have some wealth (20). They spend a tenth of their wealth a year on it, and the seat learns and discovers half as fast again for that year. The crown does the same at the capital from its treasury. Settlements of one county, meeting at its market, teach one another as kin do (half as well again as strangers).
- **The cards.** A lord's line on the realm card gives what they took in, paid, spent on works and scholars, and are worth. The crown's line gives what it spent and its treasury. A settlement's card says when scholars are kept there and by whom, and what a siege means for it.

On the stand-in world over 220 years, against the same world before this stage: 410 settlements (390), 462,000 in the countryside (345,000), 313,000 in the settlements (168,000), with 63 cities and 51 great cities (38 and 19), everyone fed at about 0.99, no ruins. About 220 seats had scholars by the end. Technologies known rose only 4%, but the ones that feed and house people came earlier at the main towns, and that compounded into much bigger towns. No town was besieged and no road was begun in that world (it never learned to build them), so sieges and the county paying for works are checked by the tests. A first try had the scholars' year end on the very day the next year's learning came round, so they never counted; they now stay a year and a month.

**Built: stage 5, cards and the chronicle at lore level** (`sim/chronicle.ts`; `sim/sim.ts` `log`; `ui/chronicle.ts`; `ui/peoples.ts`, `ui/worldview.ts`).

- **Events tagged as they happen.** Each event is given its kind (war, court, rule, trade, faith, learning, roads, peoples, or other) and whether it is major: a reign, a war declared or ended, a town taken or surrendering, a realm fallen, a city grown, a first discovery in the world, a duchy granted or land given for taking it, a realm's land first given out, a new language. Lesser grants, orders, standing trades and a county's roles are kept as minor events. It also gets the county it happened in and the realm that held the land then, so a realm's chronicle keeps what happened on its land even after borders move.
- **Far more kept.** The log keeps 4,000 events (it kept 400). Past that, the oldest minor ones go first, a couple of hundred at a time, so the major events last. Positions are kept to a tenth of a km to keep saves small.
- **The chronicle.** A Chronicle button on the map (beside History), and "Open the chronicle" under What has happened, open the annals year by year, newest first. They can be filtered by realm, by kind (chips), by words, by years, and to major events only. Major events are in bold. Clicking an event selects the settlement where it happened. "Copy as text" and "Save as a file" give the chronicle as Markdown: a title, any story heading it, then the events under each year, major ones in bold. That is for notes, writing and campaigns.
- **Stories.** A settlement's card has "Its story": a few lines of prose on what it is (size, people, culture, founding, capital), where it stands and who holds it ("held by Baron … , under Count … , under King …"), what it lives by, its lord's order and its county's role, what it buys and sells in its county, its standing trades, a siege, and scholars. Then come the last few events naming it, and its county's story: land and room, holders, settlements and farm villages, market and fees, trade partners, shortages, and what it lives by. Buttons open its own chronicle (events naming it) and its county's chronicle (events in that county), each headed by its story, or copy the story as text.
- **Lords and realms.** Clicking a lord in a realm's court opens their story: title, house, age, nature, what they hold, whom they answer to and how many answer to them, their rate, takings, payments, spending and wealth, and their order. It also shows the last events naming them, their chronicle, and a copy button. A realm's card has "Its chronicle" (events on its land).

**Built: stage 6, roads within and between counties** (`sim/countyroads.ts`; `sim/roads.ts` `villagePaths`, `walkingNetwork`; `sim/ways.ts`; `sim/sim.ts`; `ui/peoples.ts`).

- **The county network.** With counties, the walking network follows them, in place of "every place to those within a day's walk". Every settlement and farm village walks to its county's seat, the main settlement: the seat of its title, else its market on the road, else its biggest settlement. A county with no settlement walks to its biggest farm village. The seats of neighbouring counties (counties sharing a border, worked out from the county map) walk to one another. Places more than 60 km from their seat, and seats more than 100 km apart, are not linked.
- **Wear and trails.** These paths wear the land as village paths did, more between bigger places. Trails form where they are busiest. Traders go by the same network, striking out across country only where it doesn't reach. The map's walking paths show the county network.
- **County roads.** Each year, where a county path has worn into a trail along most of its way (three fifths), the county's seat makes it into the best way it knows (a cart track with the wheel, a paved road with roads, a railway), a few points of the grid a year. That means from the seat out to each settlement of its county, and its own half of the way toward each neighbouring seat, so neighbours' halves meet. The materials and their cost come from the county, as in stage 4: its settlements give them and its lord pays. The log tells of it ("Ford began a county cart track toward Woodend."). Trade routes and royal roads are built as before.
- **Without counties** the old walking links hold.

On the stand-in world over 220 years, against the same world before this stage: 3,234 points of trail (2,474), and 142 points of paved road made by counties (none before: that world never learned the wheel, but learned roads late). There were 458 settlements (410), 641,000 in the countryside (462,000) and 507,000 in the settlements (313,000), with 68 great cities and the first 4 larger still. Everyone was fed at about 0.99, with no ruins, at the same speed. The busier county paths wear more trails, which makes travel and settling easier along them, and the world grows larger for it.

**Built: stage 7, culture, faith and tongue by province, like races** (`sim/pops.ts` `countryYear`, `countryFaithYear`, `paintCountry`; `sim/density.ts` `yearFlows`; `sim/culturetick.ts`, `sim/drift.ts`, `sim/languages.ts`; `ui/peoples.ts`). Much of this was already in place: each province's wild folk are kept as pops (race, culture, tongue, faith). Towns' cultures pull the country round them (the culture tick). Regions drift, split into subcultures and blend (drift.ts), and dialects form in far country (languages.ts). What this stage adds:

- **Who they are moves with the people.** With provinces, the families who move between provinces each year are counted (by race, from and to). A province's wild folk are then those who were there, plus those who came, each bringing their own province's make-up. So a culture's front moves with its migrants, and a cut-off people keeps its ways. Without provinces, the make-up still mixes a twentieth a year with the neighbours'.
- **Faith from the towns.** Each year a province's wild folk are drawn toward the faiths of its towns, up to a twentieth a year: priests, markets and festivals reach the country round them. The pull is in proportion to how many the towns hold against the wild folk.
- **Locked provinces keep who they are.** A province locked with the Lock brush keeps its make-up as well as its numbers: no newcomers' ways, no pull of towns, culture or faith, no drift or split, no new dialect.
- **The author's brush.** The Add tool has Culture, Faith and Tongue. Choose one (from the living cultures, faiths and tongues) and how much: all, half, or a fifth. Then click or drag across provinces to make that share of their wild folk (every race) of it. A culture brings its own tongue. Settlements keep their own people. From then on it moves like any other; lock a province to keep it as set.
- **The readout.** The cursor readout gives a province's wild folk: their main cultures, faiths and tongues by share.

On the stand-in world over 220 years, on two seeds, against the same world before this stage: much the same number of cultures (63 and 48 against 58 and 39) and of mixed provinces (63 and 52 against 56 and 53), and fewer dialects on the first (119 tongues against 170). That world has only two faiths, so their spread shows little. On the second seed, 407 settlements (425) and 217,000 in them (235,000), with everyone fed. On the first seed one realm's villages, bled small, dwindled back into farm villages together, and the run ended at 362 settlements against 458, a different history rather than a lasting lean. The two seeds of the same code also differ more than any of the last stages did (507,000 in settlements against 235,000), so a single run's growth says little.

### Rivers, counties, spots, paths and traders (agreed with the designer)

The designer's asks: counties fitting their provinces exactly; settlement spots spread evenly through each county, with some of them along its water (for ports and bridges); big rivers' provinces being their water only, the land meeting along them (the river still greening the land round it); a fixed path network over the spots that every road and route uses; and traders as no moving units but as a route's traders, each with its carrying, its wealth and its round, shown on the route's card.

Work order:
1. Rivers as water only; counties fitted to their provinces.
2. Spots: spread evenly, with water spots.
3. The path network over the spots; roads and paths on it.
4. Routes and traders, in place of the moving caravans and standing trades. No trader is moved day by day: each plans its round at the quarterly check (load the home town's surplus that stops along the route want, sell where it pays best, take on what later stops or home want, turn back when its cargo is gone or its range is reached), and delivers by its round's numbers every month. Where it is shown comes from its timetable. A route's card shows its treaties, its stops with goods in and out a month and the traders there now, and its traders (home, porters, animals and wagons, carrying, wealth, cargo, round). Routes join where they share a stop.
5. Clean-up: towns' food bought from the countryside (catchment) folded into the ledger; the fallbacks for worlds without provinces (no longer reachable in the app) and unused code removed; the Peoples tab split.

**Built: step 1, rivers as water only, and counties fitted to their provinces** (`core/provinces.ts` `bigRiverCourses`, `onRivers`, `provinceIndexAt`; `core/counties.ts` `fitBorders`, `borderProvince`; `ui/provinces.ts`).

- **No river strips.** A big river (at least the set width) no longer takes the grid's points as a province of its own, a strip a grid step wide. Its points are a cut, as a cliff is: the land either side forms its own zones, growth never crosses them, and the points go to the land beside them. The old river provinces' seeds are let go.
- **The land meets on the river's line.** A border between two land provinces that runs along a big river is laid on the river's own line (its points within a grid step of it moved onto it), so the land meets cleanly in the middle of the water. Its ends move with it, except ends on the coast or a lake shore, which stay on the painted coastline.
- **River provinces are the water.** Each big river's course over land (where it is wide enough, not in a lake or the sea) is cut into stretches about a river province long (the River provinces setting). Each stretch is a province whose outline is the water itself, the river's line offset by half its width either side. It neighbours the land on both banks, the next stretch, the sea or lake at its mouth, and the river it flows into. Its ids are kept with the world (by river and stretch), so it keeps its id when the provinces are updated. Its banks are drawn as the water's edge, and its water is drawn over the land's border down its middle. Clicking the water finds the river province. The climate is unchanged: rivers still green the land round them.
- **Counties fitted to their province.** Counties are traced on the grid, but a province's outline is smoothed and laid on coasts and rivers on its own, so a county border could stop short of it or run past it. Now each county border's end at the edge goes onto the outline's nearest point (the same point for every border ending there), and any points just before it that lay past the outline are dropped. Ends where three counties meet within the province stay. Every county border now ends on its province's outline, and none runs outside it.
- **In a running world** the provinces change wherever big rivers run: the land given back to land provinces, and river provinces with new ids. Its land and people carry on by the provinces' ids.

On the stand-in world over 220 years: 479 settlements, 454,000 in the countryside and 258,000 in the settlements, everyone fed at about 0.98, at the usual speed.

**Built: step 2, spots spread evenly, with water spots** (`core/counties.ts` `spotsOf`, `County.spotWater`; `core/provinces.ts` `ProvinceMap.river`; `ui/provinces.ts`).

- **Sampled finely.** A county is only a dozen or so points of the provinces' grid, too coarse to space spots evenly on. Each point is sampled 4 × 4, keeping the samples inside the province's own outline and out of any river's water.
- **Water spots.** Samples by water can be water spots. By a river (big or small, the river as drawn): on the points it runs through. By the sea or a lake: those nearest its shore. Where a county has water, about a quarter of its spots (at least one) stand along it. The first is the one nearest the county's middle, and each next is the furthest along the water from those chosen, but only while the water runs on far enough (at least half an even spacing from the others). Each spot knows its water ('coast', 'lake', 'river' or none), for ports and bridges.
- **Even spacing.** The rest are spread through the county, each the sample furthest from those chosen, then evened out six times. Each moves to the middle of the samples nearest it (never onto another spot's), while the water spots stay where they are. So a county with ten spots and a river through it still has its spots evenly through it, a few of them along the river. The first spot is still the one nearest the county's middle.
- **On the map.** The Provinces map draws water spots in blue, the rest dark.
- **Checked.** No two spots of a county stand closer than a third of an even spacing. A county on the sea has coast spots (about a quarter, at least one), each next to the sea, and a county with no water has none. Counties the river runs through have river spots beside it, never in its water.

On the stand-in world over 220 years: 510 settlements (479 before), 520,000 in the countryside and 380,000 in the settlements, everyone fed at about 0.99.

**Built: step 3, the path network over the spots** (`core/spotnet.ts`; `sim/countyroads.ts` `edgeWay`, `spotWay`; `sim/roads.ts` `villagePaths`; `sim/ways.ts`; `sim/sim.ts`; `ui/provinces.ts`).

- **The network.** Worked out once for the provinces and kept, whether or not settlements stand on its spots. Within a county, each spot links to its nearest few (five weighed), but not to one it reaches by way of another barely out of the way (a fifth longer at most), and the county's spots are all joined up (a piece cut off joins the rest by its nearest pair). Neighbouring counties are linked by their nearest spots. Where that link would cross a big river, two river spots on its banks are linked instead, if they are not twice as far apart. A link over a big river's water is a crossing, where a bridge may stand.
- **Ways over the land.** Each link's way over the climate grid is worked out the first time it is needed and kept: straight for a short link (most are), over the easiest ground for a long one. The way between two places runs from the spot nearest the one to the spot nearest the other, link by link, by the shortest way over the network.
- **Everything goes by it.** The county paths (each place to its county's seat, seats to their neighbours) run over the network and wear its links, so trails form along it. County roads, royal roads and trade routes' roads are built along it, and bridges where its links cross rivers. Traders go by the walking network, which now runs on it.
- **On the map.** The Provinces map draws the network between the spots, its river crossings in blue.

On a new stand-in world (the old one was lost with an earlier machine; three peoples, a big river and a lake, 40 years in, rifts held shut), over 220 years against the same world before this step, on two seeds: roads now form along the network (124 to 239 points of paved road against 116 and none), with more trail (7,422 and 7,344 points against 5,540 and 6,935). There were fewer settlements, 326 and 508 against 653 and 592, with 482,000 to 508,000 in them against 602,000 to 753,000, and as many or more in the countryside. Everyone was fed at about 0.99. The likely cause: a farm village draws its villagers partly by the traffic passing it, and the ways now run spot to spot, through the villages between. So traffic is spread over most villages where it used to gather on a few, and fewer of them grow into towns. On the first seed many small settlements on newly farmed land dwindled back into farm villages together in one decade (an existing rule, not a war).

**Built: step 4, trade roads and their traders** (`sim/traders.ts`; `sim/trade.ts`; `sim/court.ts` `payToll`; `sim/chronicle.ts`; `ui/peoples.ts`; saved as `tradeRoutes` and `traders`). The surface's moving caravans and the standing trades between counties are gone (the sky's and the deep's caravans carry on for now).

- **Trade roads.** At the quarterly check, each county's market on the road with room for more traders looks, once a year in turn, for the best market within reach (about 25 days at its traders' pace): the one where what it can spare sells dearest, against the distance. The road between them runs over the spot network, with a stop at the market of each county it passes through. A road the two already share is used; roads join where they share a stop. The log tells of a new road ("A trade road opens from Ford to Saltmarsh, by way of 3 markets: amber out, copper back.").
- **Traders.** A merchant house of a market (named in its culture's sounds): its porters (8% of the town's workers, 3 to 40), its pack animals (two to a porter where beasts carry loads round it), and wagons where it knows the wheel. They carry 2 loads a porter and 6 a beast, half as much again with wagons. It has its wealth and its round. A market has one trader, two from a market town up, three from a city up.
- **The round**, planned each quarter: load half of what the home county can spare of each good that a market further on pays well over home for (a sixth more at least), as much as those markets want and the trader can carry. Go out stop by stop, selling where it pays and as much as each wants. Buy there what home wants and values well over the price there, with what it has earned, in the room it has: value for value. Turn back when the cargo is gone or at its range, and sell the goods it brought back at home. A round's days are the way there and back at its pace (faster on tracks and roads), with a day at each stop.
- **Each month** each trader delivers a month's share of its round (30 days over its round's days). Goods are bought from the settlements of the county by what each can spare, each paid at the market's price less the county's fee. They are sold to the market, which pays, and the county takes its fee. A market of another realm takes a toll of a twentieth for its county's lord (or the crown), halved under a trade treaty. A market under siege, or of a realm under embargo or at odds with the trader's, trades nothing. Its people and beasts wear the road's way there and back, so trails and roads form along trade roads. The records of the stretches it travels (sim.routes) are kept for the roads built along busy routes, learning between partners, and the cultures.
- **Growing and giving up.** A trader that earned well and is rich buys more pack animals. A rich one sets up another of its house on the road (up to its market's number). One that loses two quarters running gives up the road. A road with no traders for a year is let go.
- **On the map**, trade roads are drawn as before, and traders where their timetables put them: out along the road for the first half of the round, back for the second. Clicking a road opens its card:
  - its treaties (between the realms along it: trade treaties, pacts, embargoes);
  - its stops, each with the goods coming in and going out a month, the traders there now, and the other roads that meet there (click to go along them);
  - its traders: house and home, porters, animals and wagons, what they carry, their wealth, their round (out to where, with what, and back with what), and where they are now.

  The Trade section lists the trade roads; a settlement's card lists the roads it is a stop on; the county readout and the stories name a county's trade roads.

On the stand-in world over 220 years, against the same world before this step: 586 traders on 496 trade roads, with 735 settlements (326 before) and 610,000 in them (508,000), 1.09 million in the countryside (1.46 million), and 528 points of paved road (239). Everyone was fed at about 0.98, and it ran about a fifth slower (673 s against 564), with more than twice as many settlements. Trade now draws people into the markets on the roads, and towns grow there. Two faults were found on the way and fixed: a house could add a trader every quarter past its number (6,139 traders by the end), and a market that stands outside any county, or ruined since a round was planned, stopped the month.

**Built: step 5, clean-up** (`sim/ledger.ts` `countryMonth`; `sim/catchment.ts` `rentMonth`; `core/counties.ts` `countyNear`; `ui/peoplecards.ts`, `ui/peoplesmap.ts`).

- **The country's food goes through the county market.** A town's catchment is still worked out each year: which provinces it reaches, by what way, and its share of each one's surplus beside the other towns reaching it. Its rent and tax in kind still come in free each month. What the country offers it at market is now bought through its county's market, under the market's rules: only enough to keep half a year's food in store (a grain town a year's), paid in the goods it can spare at its own prices, then in coin if it has any (new: a town rich from trade can buy its bread), and the county takes its tenth. A town with no wares and no coin gets only its rent. The county readout and its story say how much food its towns bought from the country last year, and what they paid.
- **A place's county.** A settlement standing on a shore or river point of the grid (outside every county's points) now belongs to the county beside it, within two grid steps. Its county market, fees, tolls, works and stories all use it. This had stopped the month once in a long run.
- **Dead code removed.** Twelve exported functions, constants and types used nowhere, not even in their own files, were removed. A full test run with coverage found nothing else unreached in the simulation that is not called somewhere (the rest is used by the app or the Peoples tab).
- **The Peoples tab split.** `ui/peoples.ts` (3,400 lines) keeps the tab's state, its clock, the map and the side panel (2,500 lines). Its cards (settlements, realms and courts, wars and battles, trade roads, faiths, cultures, tongues, knowledge, markets) are in `ui/peoplecards.ts` (860 lines), which works from a small context (the state, the library, the selection and the redraw). Its map pictures and their colours (density, cultures, food) are in `ui/peoplesmap.ts`. What is selected (a settlement, a realm, a lord, a battle, a trade road) is one shared record both use. Nothing changes on screen.
- **Kept: the paths for worlds without provinces.** They are dead in the app (the peoples only run once there are provinces), but they are not dead code: twenty of the test files build their worlds without provinces and run on them, and the sky and Underdark settlements (which have no counties) share the old settlement economy, caravans and walking links. Removing them means giving those tests province maps first, a job of its own.
- **Agreed with the designer: ported as we go.** Whenever work touches an area, its tests are moved onto a world with a real province map and counties (as the app runs), and any expected numbers that shift are checked against what the test means to show. Once no test and no layer uses a no-county branch, that branch is removed.

On the stand-in world over 220 years, against the same world at step 4: 688 settlements (735), with 645,000 in them (610,000) and 1.04 million in the countryside (1.09 million), everyone fed at about 0.99 (0.98), and 911 points of paved road (528). Fewer, bigger towns: a town rich from trade now buys the country's grain with coin. Run side by side, it took 1,280 seconds against 1,339: no slower.

**Built: dawn cities on settlement spots** (`sim/sim.ts` `placeStart`, `addDawnCity`, `moveSettlement`; `sim/countyroom.ts` `spotNear`, `allSpots`; `ui/peoples.ts` setup rows).

- **Placed automatically on a spot.** A race's dawn city is no longer put on a random point among the best ground and then moved to the nearest spot. Every settlement spot of every county is rated for the race (as the land was), and the city goes on one of the best, away from other peoples' homelands. Its tribes camp round it as before. (Without counties, the best points of the land, as before.)
- **Placed by hand.** Each race that begins with a dawn city has a "Place by hand" button in its row: press it, click the map, and the city goes on the nearest free spot there. The map tool then goes back to selecting. The place is kept with the race's setup, so "Place again automatically" leaves that city where it was put and places the rest round it. The row says "Placed by hand", with a link to let it be placed automatically again. Dragging a dawn city while setting up counts as placing it by hand.
- **Its name kept.** Placing again keeps each dawn city's name (as it is then, renamed or not). The name is kept with the race's setup too, so it carries over when the peoples are started over.
- **Moved by hand onto a spot.** A surface settlement dragged or placed by hand goes onto the nearest free spot of the county where it is dropped: never onto a spot another settlement or farm village holds, unless the county has no free spot left.



### 8.2 Species, races and the creator
- **Species** set the biological base: the environments they live best in, and fixed traits.
- **Races** are the individual peoples within a species, each a variation on the species, with its own preferences and traits.
- **Race / species creator:** an expansive designer, so other users can make their own. It covers:
  - body: size, limbs, strength, speed;
  - diet;
  - offspring (how many) and lifespan;
  - environment preferences;
  - for sentient species, these numbers give the base stats for armies, heroes and the like.
- All the races of this world, and all the traits, will be designed together (a later step).
- **Examples so far:**
  - dwarves and the Rabbit race dig tunnels;
  - avian races fly, live in giant trees and hunt from them;
  - a goat-like race can cross high mountains and build settlements on mountainsides.

### 8.2a Creator structure (agreed)
- **Two kinds of species:** **sentient** and **beasts**.
- **Species** set the biological base and fixed traits; **races** are peoples within a species, varying it within limits; **cultures** belong to groups of people, not biology (one race can have several cultures; a culture can span races).
- **Sections:**
  1. **Body:** size and build; limbs (arms, legs, wings, tail; hands, claws, talons, tentacles); strength, speed, endurance, agility; senses (night vision, keen smell, tremor sense...); natural weapons and armour; movement (walk, climb, dig, swim, fly with range, mountain-adapted).
  2. **Life:** lifespan and age of adulthood; offspring per birth and how often; diet (plant, meat, both, special such as mana, minerals or sunlight) and food needs; active by day, night or dusk.
  3. **Environment:** preferred climates, ground covers and mountain zones, and tolerance of others; preferred layer (surface, underdark, trees, sky); heat, cold, wet, dry and altitude tolerance; special needs or benefits (mana density, near water).
  4. **Mind and society** (sentient only): intelligence and learning speed; social structure tendency (pack, clan, hive, solitary); lifestyle (settled, semi-nomadic, nomadic); temperament; magic affinity; building styles (ground, tunnel, tree, cliff, sky).
  5. **Relations:** general aversion/affinity trait (wary, welcoming, indifferent) plus optional per-species overrides; interbreeding and its results.
  6. **War and heroes** (sentient only): base stats for soldiers and heroes from the numbers above; racial troop types (feeding "specialized troops").
- **Beasts** use sections 1–3 and 5, plus uses (food, labour, riding, hunting help), resources, hunting difficulty, domestication difficulty and the density heat map (8.3).
- **Traits:** tags with effects (for example Tunneler, Avian, Mountain-born, Night-eyed, Long-lived, Fertile, Hardy, Mana-sensitive, Herd-keeper, Seafarer). Species have fixed traits; races add or swap a few. A trait editor lets users make new ones.
- **The species list starts fresh** (nothing carried over from the current game). The first list is coming from the world's author.
- **Built (Phase 5, step 1): the Library.** One shared library on the device (start screen → Library); each new world starts with a copy, and a world's copy can be changed on its own (world screen → Library), loaded from or saved to the shared one, and exported or imported as a file. Tabs: **Peoples** (species with their races: the author's roster of 44 species and 65 races loaded from SPECIES.md with the sheet's stats; missing values left blank and each race flagged with what it still needs), **Beasts** (about 30 real-world animals to start from), **Traits** (the examples above and more, each with effects the simulation will read) and **Resources** (about 50, with where they are found). Species hold the shared biology (body, life, environment, mind and society, relations, war); races hold the stats, size, fighting age, lifespan, affinities and specialties, and may add or lack traits and override lifestyle and climates. **Step 2 (built):** **Technology** (a tree of about 80 technologies in ten fields: food and land, materials and crafts, building, travel, knowledge, commerce, war, rift and mana lore, steam, and mana tech; each with what it needs first, the resources and places it needs, the practice and need that drive it, its difficulty and what it makes possible; levels worked out from the tree; a tree view by field), **Behaviours** (the culture tree: about 30 learned behaviours, each needing other behaviours or technologies and pushing technologies forward), **Traditions** (about 30, each with degrees of severity, how it is earned, the places and beasts it needs, and its effects) and **Cultures** (the creator: pillars of heritage, language and its sounds, ethos, martial custom and lifestyles; about six traditions at a degree, each free, heavily encouraged or locked; specialties; the learned behaviours it starts with; the preferred government and how firmly). Cultures start empty. Older libraries get the new lists when opened. **Step 3 (built):** **Governments** (the creator: head of state, ruling class (several allowed), who holds the land, succession, legitimacy, army (several allowed) and law, plus the learned behaviours needed and the conditions the AI turns to it under; the 13 built-in types preloaded; a culture's preferred government is picked from this list), **Faiths** (identity and symbols, followers (cultures and species), nature of belief, about three tenets at a degree, doctrines (who leads, clergy, other faiths, marriage, other species, mana), organization at the start, holy sites (named, with a kind; placed on the map later), the gods worshipped, free, encouraged or locked), **Tenets** (about 20 to start, each with degrees) and **Gods** (titles, symbol, domains, personality, goals, favoured species and cultures, rivals and allies, how active, and what each can do: miracles, blessings, heroes, omens, prophecies, champions, appearing in person, proxy wars). Faiths and gods start empty (the author's). The World tab sets whether the gods act at all (off: belief only) and how much, from distant to meddling. **Phase 5 is complete.**

### 8.3 Animals and beasts
- Animal species are made in the same creator. They have no armies.
- **Population:** not counted, but shown as a **density heat map** from none to abundant. Animals only live in environments that suit them.
- **Uses**, set per species: food, labour, riding, and helping to hunt.
- **Resources:** leather, feathers, horns and many more.
- **Hunting:** more hunting means fewer animals. How easy a species is to hunt matters: one massive beast is far harder to bring down than a few deer.
- **Domestication difficulty:** a barrier to ranching a species for its resources.
- Animals affect how races adapt and change with their environment, and they decide where hunting grounds are good.

### 8.4 Clans and tribes (to be reworked)
- **Clans** are a government type. A clan holds one or more tribes, and gains more as new tribes form within it.
- Clans can **split** or **merge**.
- They still claim land by walking it, migrate between summer and winter grounds, and do everything they did before, with a different tone.
- **Settling does not end the tribal era:** a few tribes settling down doesn't take the clan out of it. Leaving the tribal era needs more cultural development; once the clan has the technology for settling, all or most of its tribes settle.
- **Never settling is valid too:** some clans never need to settle and stay on the move with herding grounds, like the Mongol clans. Both paths are valid for the races of this world.
- Clans should last a long time, fighting for better territory and doing what people do. Much of this comes from the culture and technology trees, which will get a lot of work.
- **Government types** in general (how they work, change and progress) need their own design step.
- **Built (Phase 6): the first peoples.** Only complete races take part (size, all stats, fighting age and lifespan); the Library's Peoples tab has a quick table to fill in size, fighting age and lifespan. The **Peoples tab** on the world screen chooses the races and how many tribes each starts with, places them automatically where the land suits them (food over the year, fresh water, coast, game, and the race's climates), and then lets them be moved, added (into a new clan or the selected tribe's) and removed by hand. **Tribes** are the groups that move: each walks between summer and winter grounds chosen for food, water, winter warmth and room (nomads keep moving within their round), lives off plants first and then game, grows or starves by its race's births and lifespan, and splits when it grows past about 400, sometimes into a new clan. **Clans** hold tribes; a clan with one small tribe left may join a kindred clan nearby. **Land** is claimed by walking and using it and never fades; another clan takes it by using it for a year while its owners are away, or by driving them off. **Warbands** are a tribe's fighters: they stay with the tribe, go out to fight over land and food (more readily when hungry, when land is contested and when the odds look good; less against kin and their own culture), and come home after. **Beasts** live as density maps over the land that suits them, thinned by hunting and growing back. A **time bar** over the map plays at a day, week, month or year a second, or skips a month, a year or ten years; the map can follow the seasons. The map shows each clan's land and borders, the tribes (hungry ones ringed in red) and warbands on the move, and a heat map for any beast; the panel lists the clans and what has happened. The run is saved with the world.
- **Built: dawn cities.** A second way for a race to begin: at its **dawn city**, the place the race woke, holy to all of that race wherever they are. Each race chooses to begin as scattered tribes, at its dawn city, or both (tribes round the city); the city is placed on the best ground of the race's homeland and can be dragged anywhere, or set by clicking (one per race). It is a settlement like any other: it works the land round it harder than a tribe can, grows or starves, and when it fills up its people spread out, as new tribes going to live on the land (more so for nomadic peoples) or as villages founded nearby (more so for settled peoples). It can fall to ruin and stays holy as ruins; those who come to the ruins may build it again, its own race most of all. A race never raids its own holy city; another race that raids it earns the whole race's grudge (they fight that race far more readily for twenty years).

### 8.4a Preferred governments
- Each people has an **agreed-upon government** it prefers, set as part of its culture. This keeps the world's development consistent with the story.
- **Example, the Rabbit race:** inspired by Japan's shogunate period. An emperor of the true line heads a feudal system, and breakaway courts claim to be the true line instead. Through all of it, they keep leaning to the feudal system.
- **Distance from the core:** the further a group is from the heart of its culture, the more it mixes with neighbouring cultures and starts becoming like them, including in how it is governed.
- **Royal lines and claimants:** lines of succession are tracked, so rival claims to the true line can exist, be pressed, and lead to splits or wars.

### 8.4b Government creator and built-in types
- **Lock or pull**, set per culture:
  - **Locked:** the people always keeps its preferred government; only the details change (which line rules, which lords hold power).
  - **Strong pull:** it can change under pressure but tends to return. At the edges of the culture, it starts melding with neighbouring cultures.
- **Government creator:** governments are built from parts (for example who is head, who holds real power, who holds the land, how succession works), so unique combinations can be built for the peoples of this world.
- **Built-in types:** a preloaded set the AI uses under certain conditions. Created governments are for the cultures you choose to give them to.

**Government parts** (a government is one pick from each):

| Part | Options |
|---|---|
| Head of state | Chief · Council of elders · King/Queen · Emperor · Khan · High priest · Archmage · Elected leader · Assembly · None (a council rules) |
| Ruling class (who is set up in the government as its rulers, not merely who has influence) | Same as the head · Military ruler (shogun-like) · High princes · Nobility (great lords and lesser nobles) · Chancellor or vizier · Clergy · Mage council · Merchant houses |
| Who holds the land | Clans and tribes · Great lords with vassals (feudal) · Appointed governors · Free cities · Temples · The state directly |
| Succession | Elders choose · Hereditary (eldest, any child, or strongest claimant) · Challenge or combat · Chosen by the gods or temple · Merit (such as the strongest mage) · Election by lords · Election by the people |
| Legitimacy | True line / sacred blood · Divine right · Strength · Wealth · Magic power · Consent of the people |
| Army | Clan warbands · Levies · Lords' retainers (samurai-like) · Standing army · Specialized troops · Mercenaries · Militia · Religious or magic orders |
| Law | Custom · Lords' justice · Written law · Religious law · Magical oaths |

**High princes:** a nobility rank, the highest under the king. They arise where a ruling family's hold on its lands stays strong even after its own king's defeat. As a decentralized way of ruling, high princes rule their own lands (and may have been kings themselves) but swear allegiance to one king.

**Centralization** is not a fixed setting. It is the government's real ability to enforce its laws and keep control, and it changes during the simulation. Better roads, some technologies, and some cultural traits speed the flow of information and orders, letting a realm hold its land more tightly (see 8.4c).

**Example, the Rabbit race:** Emperor (head) · military ruler and nobility (ruling class) · great lords with vassals (land) · hereditary (succession) · true line (legitimacy) · levies, lords' retainers and specialized troops (army).

**Built-in types the AI uses:** Clan · Horde · Chiefdom · Petty kingdom · City-state · Theocracy · Magocracy · Feudal kingdom · Empire · Republic · Merchant republic · Elective monarchy · Gerontocracy. Chosen by conditions (for example a strong clergy faction toward theocracy, dense mana and towers toward magocracy, many conquered cultures toward empire). For cultures without a locked government, factions and these conditions drive change.

### 8.4c Cultural pull, enforcement and distance
- Cultures pull and push on each other.
- Nations can **enforce** their culture and **enforce cultural changes**.
- **Reach of enforcement:** the further a place is from a power centre (the capital, or nobility able to enforce things), the more its people change through natural influences (neighbours, trade, migration) instead of what is enforced.
- **Example:** a huge, highly centralized empire with poor connections: its far regions grow different from the core. If the nobility there start seeing themselves as set apart from the core, they may want to break away.

### 8.4d Factions, infighting and breakaways
- Nations contain **factions** that can fight among themselves while still part of the same nation, building toward a possible civil war.
- When the differences become too great, a faction **breaks away**: starting a civil war, or leaving some other way.
- Rival claims to a true line (8.4a) are one source of such factions.

### 8.4e Culture (decided so far)
- **Two separate trees:** a **technology tree** (what a people can make) and a **culture tree** (how a people lives). They influence each other: progress in one can push a nation to make or change things in the other.
- **Culture is made of traits and learned behaviours.** Some traits have **degrees of severity** (for example mild, strong, extreme).
- **Scale:** a culture can be a single city or nation-wide.
- **Survival first:** a culture is built on the best way its people find to survive, given their environment and many other circumstances.
- **Inspiration:** Crusader Kings III's culture system.
- **No paths:** there are lifestyles and preferences, not set paths. Preferences change a great deal about how people live, which is why they come from the environment.
- **No eras as gates:** eras only label time. There is no "reach the next era" to unlock culture improvements.
- **No pace setting** for now.

**Structure (agreed)**
1. **Pillars** (rarely change): **heritage** (origins: species and ancestral group; shared heritage eases acceptance) · **language** (naming style; shared language eases acceptance) · **ethos** (core outlook: warlike, communal, mystic, commercial, spiritual, stoic, egalitarian...) · **martial custom** (who fights: men, women, everyone, a warrior caste, none) · **lifestyle preferences** (settled, nomadic, seafaring, tree-dwelling, underground, sky-dwelling; from the environment, can blend).
2. **Traditions** (traits), about **6 per culture**, each with a **severity**. Earned from how a people survives where it lives; living that life long enough earns the trait, leaving it fades it, and severity rises or falls over generations. Many need conditions (for example Horse Lords: horses and open grassland). Examples of severity:
   - **Xenophobia / dealing with outside races:** the core of a people can be fiercely against other races anywhere near, while its border regions are only partly against them.
   - **Seafaring:** *full* (most of their livelihood revolves around the sea) or *partial* (large fishing fleets and a navy, but also focused on the interior).
   - Exact degrees for each trait are worked out as cultures are developed.
3. **Specialties** (flavour on top, outside the ~6 limit, so they never take a place a culture needs for its development). Shared memories and their customs, for example a **rift tide fear**: everyone remembers it, and as a culture they do things because of it. Some affect the culture directly; most are flavour.
4. **Learned behaviours** (the culture tree, like CK3 innovations): oral law, written law, granary customs, land ownership, feudal oaths, guild charters, coinage customs, ship-building, tunnel-building and so on. They spread by practice, need and contact (contact much faster); some need a technology, some push technology forward; they unlock behaviours (settling, government parts).
5. **Acceptance** between cultures (grows with contact, trade, shared rule, shared heritage or language; shrinks with war and oppression); feeds opinion and aversion (8.5).
6. **Change over time:** **divergence** (a part splits off when different enough, including single-city cultures) · **hybrid** (two cultures living together with high acceptance blend into a new one).

**Who changes a culture: both rulers and nature**
- **Rulers** can push for traditions and changes (only as far as their reach).
- **It also happens naturally.**
- **Main culture bonus:** inside a nation with a major main culture, other cultures get a push to conform to it.
- **Big settlement pull:** small settlements next to a large one adopt the large one's culture, unless the smaller ones together are stronger, in which case it goes the other way.

**Story cultures:** traditions and traits can be **locked** or **heavily encouraged** for chosen cultures, like governments.

### 8.4f Technology (decided so far)
- **Separate from culture, but linked:** technology is what a people *can* make; culture decides whether they *do*. Each can push the other.
- **Branches, not eras:** technologies are grouped by field, each a line of levels (for example stone, copper, bronze, iron, steel). Proposed fields: food and land (including canopy/bark and fungus farming, domestication per species); materials and crafts (including clockwork); building (including tunnel, cliff and tree building, sky docks, roads and bridges by grade); travel (riding per mount species, sailing, flight gear, airships); knowledge; commerce; war; rift and mana lore (not a magic system).
- **The top end:** later stages reach steam technology and steampunk-style things, with a separate **mana tech** line alongside. The end of the tree: airships, trains, and mechanized infantry and vehicles. (To be discussed in depth.)
- **Gunpowder** exists.
- **Who holds knowledge:** it depends on the culture, but usually a **settlement** holds a technology, and it spreads to the settlements that need or can use it.
  - **Losing it:** if a nation's only settlement able to build trains is lost, the nation loses that ability, unless it can rediscover it, retake the settlement, or has kept the knowledge in a **nation's tech library**, which lets it move production elsewhere.
  - **Keeping a tech library** needs writing and a library, archive or academy building. It can be destroyed (a burned archive loses what only it held).
- **Technology can be lost** (collapse, isolation, plague, losing the settlements that hold it).
- **Steam and mana tech:** a nation can pursue both lines, but usually has little reason to push both when one suffices.
- **Fuel** for steam and mana tech: to be designed when we get there.
- **Discovery:** practice, need, and contact (much faster), helped by Intelligence, curious cultures and fitting species; some technologies need resources or places (bronze needs copper and tin; sailing needs water).
- **Rift materials:** not necessarily better than ordinary materials (for example ordinary iron and rift iron), but rifts give access to better and different resources, possibly super-rare metals.
- **Tech editor**, together with a **resource maker**, so new technologies and resources can be added.

**Phase 8 decisions (agreed).** Built in three steps, each tried before the next: (1) technology held, discovered, spread and lost, with real effects; (2) living cultures: pillars, traditions earned with severity, learned behaviours spreading; (3) culture change: acceptance, big-settlement pull, divergence, hybrids, locked and encouraged story traits.
- **Basic survival is free:** gathering, hunting and simple fishing need no technology. Everything above is learned: farming needs *Agriculture*, herding needs *Animal husbandry*, good fishing needs *Fishing*, mining, metalwork and the rest need theirs. Settling needs a way to feed a village (agriculture, husbandry, or fishing by water). What each race's dawn city and first tribes know beyond survival is chosen when setting up (nothing more by default).
- **Folk cultures:** a race with no culture made for it in the Library grows one in the simulation from its homeland and way of life, named in its own sounds; a Library culture made for it takes its place.

**Built (Phase 8, step 1): technology in the world.**
- **Who knows:** settlements hold technologies; a clan's tribes carry what the clan knows. Every people knows the Library's starting technologies; what each race's first tribes and dawn city know beyond survival is chosen when setting up. New villages take what their founders knew; tribes leaving a city take its knowledge to their clan; new clans take their parent's.
- **Effects:** farming needs *Agriculture* (and grows better with *The plough*, *Crop rotation*, and *Irrigation* on dry land by rivers); herding needs *Animal husbandry* (better with *Selective breeding*); fishing is free but poor without *Fishing*; *Pottery* and *Preserving* keep stores longer; *Tanning* doubles hides; working copper, tin, lead, silver, gold, iron, coal, clay, glass sand, marble, cotton, flax, silk, sulfur, saltpeter, mana crystals and rift iron each need their technology; bronze, iron and steel tools make all other work faster; weapons (bows up to mechanized troops) make fighters stronger and *Fortification* walls a settlement; *The wheel*, *Wagons and caravans*, *Paved roads* and the railways work as in Phase 7. Settling needs a way to feed a village (agriculture, husbandry, or fishing by water).
- **Discovery** comes by **practice** (gathering leads to agriculture, hunting to husbandry and tanning, living by water to fishing and boats, farming to the plough and irrigation, crafts to materials, size to building and learning, trade to commerce and travel, fighting to weapons), **need** (hunger and famine press food technologies, war presses weapons), the race's **intelligence**, and *Writing*; only once what it builds on is known and its resources and places are to hand. What feeds and clothes a people comes within generations; learning and great works take centuries, slower the deeper they lie in the tree.
- **Contact** teaches far faster: trading partners, kin, and anyone within a few days' walk who knows it.
- **Loss:** a technology needs enough people to keep it alive (more the deeper it is); where too few are left and no one near knows it, it is forgotten. An archive (*Libraries and archives* with *Writing*) keeps it; an archive can burn in a raid (for five years). A settlement that falls to ruin loses what only it knew.
- **Views:** each settlement and tribe shows its knowledge by field, whether an archive protects it, and its likely next discoveries with the chance each year (and, to try things out, a way to give a technology by hand); the Peoples tab shows every technology known in the world, how widely, and who came to it first; setup has a starting-knowledge picker per race.

**Built (Phase 8, step 2): living cultures.**
- **Every people has a culture:** the Library culture made for its race (or species), brought to life with its pillars, traditions (at their degrees, locked or encouraged as made), specialties and behaviours; or, where none was made, a **folk culture** grown from its homeland and way of life: a name and word-sounds of its own (its people's names come from them), an ethos and martial custom born of how and where it lives (mana-sensitive peoples lean mystic, clever ones inventive, harsh lands stoic or warlike, nomads warlike or egalitarian, settled peoples communal, spiritual or commercial), its ways of life, the mild traditions its homeland already gives (river folk, highlanders, forest folk, desert wanderers, seafaring, tillers or hunters, clan loyalty) and the first behaviours (oral law, warbands, seasonal migration). Older saves grow folk cultures on their first year.
- **Traditions are earned** by how its people live, measured each year across all of them: what they work at (farming, herding, hunting, fishing, crafts), where they live (coasts, rivers, hills, forest, open grassland with horses, desert), how they live (roaming or settled, how big their cities), what they do (fights and raids, trade with other cultures, famines, years of peace) and what they know (writing, libraries, masonry). A tradition takes root over about twenty years of that life and deepens a degree every twenty more as the life deepens; it eases and fades the same way when the life ends. About six are held: a new one pushes out the one its people live least. Locked traditions never change; encouraged ones come twice as fast and fade at half speed. Traditions that need the underdark, giant trees, rifts or mana come with those layers.
- **Traditions do things:** seafaring and river folk fish better; herders herd, hunters hunt, tillers farm, artisans craft better; frugal and desert peoples waste less and suffer famine less; warrior cultures fight harder and more often, raiders raid more, peaceful peoples fight less; xenophobes are quicker to fight other races and slow to trade or learn from them, the hospitable the reverse, the isolated keep to themselves; traders trade more; lorekeepers find and keep knowledge better, storytellers and ancestor-reverers forget less; feasting peoples have more children.
- **Learned behaviours** are taken up by practice (village life when settled, markets when trading, granaries, guild charters and apprenticeship with crafts, courts and armies with size, ship-building by the sea, written law and schools with writing) once what they build on is held and the technologies they need are known, and far faster from neighbouring cultures that have them. They push their technologies forward (twice as likely to be found) and some help directly (granaries keep stores, markets and fairs trade, record-keeping keeps knowledge, schools find it).
- A folk culture's ways of life follow how its people live (settled, roaming, seafaring).
- **Views:** a Cultures section in the Peoples tab (each culture's people, heritage, ethos, who fights, ways of life, sounds, traditions with their degree and whether deepening or fading, what is taking root, specialties and behaviours); each settlement and tribe shows its culture; setup shows which culture each race will live by.

**Built (Phase 8, step 3): culture change.**
- **Acceptance** between each pair of cultures (−1 hostile … 1 close) starts from shared heritage (a parent or blended culture closest, then the same race, then the same species) and moves each year toward what their dealings make it: up with contact and trade, down with fights, raids and grudges; xenophobes warm slowly, the hospitable quickly, and trust is lost faster than it is won. It eases or sharpens how readily they fight each other, trade, and learn each other's technologies and behaviours.
- **Big settlement pull:** a small settlement within about 75 miles of one at least three times its size, of another culture, is drawn into the big one's culture over about twenty years (faster where they accept each other); unless the small ones of its culture round the big one are together the stronger, when the big one is drawn toward theirs. A clan's culture follows most of its people.
- **Divergence:** a clan living more than about 300 miles from its culture's heartland (its biggest settlement) with no trade ties back, for sixty years, grows a culture of its own (once the culture is sixty years old): its parent's traditions (locked ones now only encouraged), behaviours and sounds, a new name; it starts close to its parent. A single city can diverge.
- **Hybrids:** two cultures with close acceptance (0.6 or more) living side by side (within about 90 miles) for forty years blend where they mix into a new culture: heritage, sounds and behaviours of both, the strongest traditions of each (up to six), the bigger one's ethos and martial custom.
- **Story cultures** keep their locked and encouraged traditions as made (step 2).
- **Rulers enforcing their culture** came with realms (Phase 9 step 1).
- **Views:** the map can colour lands by culture instead of clan; each culture's card shows where it came from (grown apart from, or a blend of) and how it sees each culture it knows; a settlement shows when it is being drawn into another culture's ways.

**Phase 8 is complete.**

**Phase 9 plan.** Built in three steps, each tried before the next (defaults chosen to keep going; any can be changed): (1) realms and governments: every clan a realm, its government chosen by its culture's preference (locked or pull) and its conditions, rulers and their houses, capitals, centralization and each town's control, rulers pressing their culture, small kin clans joining a realm, royal roads; (2) inside and between realms: royal families and succession, true-line claimants, factions and breakaways where control is weak, opinion and diplomacy with pacts (including the agreed bridges and shared roads between capitals), spies; (3) faiths and gods: faiths from the Library, organization, fervour, holy sites, spread and conversion, splits, theocracies, and active gods (with the world setting to turn them off).

**Built (Phase 9, step 1): realms and governments.**
- **Every clan is a realm**, from a band of tribes under its chief upward. Each has a government (one of the Library's), a capital (its greatest town, its dawn city favoured; a new one if it falls), a ruler of a named house, and a centralization.
- **Choosing a government:** a people can only have a government whose needed behaviours its culture has learned, and lords, governors, temples and free cities need towns to hold (two or more, or one city of a thousand). A culture's **locked** government is always kept once it can be had; a **strong pull** wins unless something fits far better and draws the realm back; a free culture follows its conditions. Cultures grown from a story culture hold its preference less firmly each step away (locked becomes strong pull, then free). Built-in types by conditions: clan (always); gerontocracy (very long-lived peoples, or ancestor reverence); horde (nomads with riders, three or more tribes); chiefdom (settled with several places); petty kingdom (three towns, 1,500 people); feudal kingdom (six towns, 4,000); empire (ten towns of three or more cultures, or sixteen); city-state (one great trading city); merchant republic (much trade); republic (four towns, 3,000 people, strongest for egalitarian peoples); elective monarchy (several great lords' cities); theocracy and magocracy wait for faiths and mana unless a culture prefers them. Ethos tips the balance (warlike toward hordes and empires, commercial toward trading states, egalitarian toward republics, courtly toward kingdoms). At least ten years between changes once past clan rule.
- **Rulers** come to rule as adults and reign until they die (by their race's lifespan). Where rule is hereditary or rests on a true line the heir is of the same house; otherwise another is chosen, often of a new house. Titles follow the head of state (king or queen, emperor or empress, khan or khatun, chief, high priest…).
- **Centralization** (shown as a percentage) starts from how the land is held (clans and tribes lowest, then lords with vassals, free cities, temples, appointed governors, the state directly) and rises with writing, record keeping, taxes, written law, riding, paved roads, printing and railways.
- **Control:** each town's hold falls off with the days an order takes to reach it from the capital (on foot, or by riders; faster along ways), less steeply the more centralized the realm. Better roads hold a realm together.
- **Pressing the culture:** a realm draws its towns of other cultures into its own, hardest under governors, temples and the state, gently under lords, hardly at all under clan rule; strongest where its control is strong and the cultures accept each other, so far towns change by their neighbours instead. A pull already at work on a town (a big neighbour) has to be undone first.
- **Joining a realm:** a small clan (a quarter of the realm's size or less) near a settled realm's capital, of a culture close to it, may swear itself to it, more readily the stronger the realm's reach there. A settled realm keeps the tribes that leave its towns (no new clans break off; only clans still ruled as clans and tribes split).
- **Royal roads:** a realm ruled through lords, governors or the state builds from its capital toward its nearest towns, at the best tier it knows and can pay for, and keeps them up.
- **Views:** the Peoples tab lists **Realms** (name, race, ruler, towns and tribes, people, land); a realm's card shows its ruler and house, capital, government by parts, its culture's preference, centralization and how firmly it holds each town; a town shows its realm and the realm's hold there; capitals wear a gold crown on the map.

**Built (Phase 9, step 2): inside and between realms.**
- **Royal families:** rulers have children while of an age to; children and claimants live and die by their race's lifespan. When a ruler dies, a hereditary realm crowns by its succession: the eldest child, any child, or the strongest claimant (any grown child). Passed-over grown children may press a claim (rarely where the eldest inherits, often otherwise). With no children, a claimant of the old line takes the throne; failing that, by a royal marriage the other realm's ruler may inherit (a **personal union**: the two realms become one; for now they are simply joined), or a new house takes it. In a realm whose legitimacy is the true line, a new house taking the throne leaves the old line's eldest grown child as a **true-line claimant**. Non-hereditary realms choose a ruler of the same house about a third of the time.
- **Loyalty:** each town's loyalty (shown on its card) comes from how firmly it is held, its culture (or how its culture accepts the realm's), hunger, famine and war, a rival claimant's backing, and the ambition of great lords in a big realm (feudal realms most, the state least). Towns below 40% loyalty grow discontented year by year.
- **Factions and breakaways:** discontented towns near one another (chains within about 90 miles) are a faction. One discontented for about ten years, with 300 people or more, may rise: if its fighters (stronger where the realm's hold is weak) beat the loyal towns' (stronger where it is firm), it **breaks away** as a realm of its own under a new house, with the land and roaming tribes nearest it; the old realm and the new start bitter. Otherwise the rising is put down. Claimants gather backing where the realm is restless; one backed by nearly half the realm fights a **civil war** for the throne and wins as often as their backing.
- **Opinion** between realms in contact (within about 190 miles) moves each year toward: half how their cultures accept each other, plus remembered deeds, plus their treaties, minus treaties either has broken. Memories fade, grudges slower; a year of raids counts as one quarrel more than as many.
- **Treaties** (once either people has learned to send **envoys**): non-aggression pacts, trade agreements (where their towns already trade), defensive pacts (settled realms only), and royal marriages (both peoples with marriage alliances, both hereditary). Trade and defence pacts may include the agreed **shared roads and bridges**: each capital builds toward the other's. Pacts of peace (non-aggression, defence, marriage) keep their warbands from each other; trade agreements make trade readier. Relations souring past cold end all treaties.
- **Breaking treaties:** attacking a realm one has promised peace is a **betrayal** remembered by every realm, unless justified (the other struck first, or struck one of its defensive allies). An attack ends a trade agreement. A defender's **allies take up its quarrel** for three years (setting aside their own treaties with the attacker, a justified break).
- **Bridges:** rivers on a way are forded, slowly (three times as long to cross). A settled realm (not clans and tribes) that knows stone bridges bridges the rivers on the roads it builds: royal roads between its towns, busy trade routes (drawing trade), and pact roads between capitals. Costs stone and some wood.
- **Spies:** a realm with a royal court sends a spy at a time, to the capital of a rival in contact (the one it likes least, or that knows most of what it lacks): to steal knowledge (brought home), stir unrest (and a claimant's backing), burn stores, or watch. Caught about a third of the time, souring relations.
- **Still to come:** high princes (with conquest, Phase 10); the rest of this list was built later (see "Built (diplomacy, steps 1–4)" below).

**Built (diplomacy, step 1): vassals and tributaries** (`tributeYear` in `sim/wars.ts`; the designer's call on tribute)
- *Two ways to pay:* a **vassal** (made by conquest, as before) keeps its realm, pays tribute and follows its overlord to war; a **tributary** only pays, and is otherwise free (it doesn't follow the overlord to war, and the overlord doesn't defend it). The overlord doesn't make war on its own vassal or tributary; they fight it only to throw it off (when strong enough, or embittered).
- *Tribute follows the overlord's mood:* it starts at a tenth of what the payer's towns can spare (goods and food), paid each year to the overlord's capital, and each year moves a quarter of the way toward what the overlord wants. Wanted: a tenth with nothing remembered; less (down to 3%) from a people it thinks well of (good deeds remembered, a culture close to its own); far more from an old enemy (wars, raids, risings and betrayals remembered, a culture it can't abide), up to three fifths: enough to starve it out and take it, or keep it from ever being a threat again. A warlike people squeezes harder (×1.25), a grasping one (commercial) a little harder, communal, spiritual and egalitarian ones softer. As old grudges fade the tribute eases. (The rate follows memory and culture, not the year's opinion, so the resentment heavy tribute breeds doesn't push it ever higher.)
- *Crushing tribute:* from a quarter up, it comes out of the food the payer's people need, not only what they spare: its towns go hungry. Heavy tribute sours the payer's opinion of its overlord (more the heavier), which makes a rising likelier. A payer bled white (tribute 30% or more, its people hungry, under a third its overlord's strength) may be **swallowed**: the overlord takes its lands and sets its house aside.
- *Buying peace:* a realm facing a neighbour four times as strong that bears it ill will (within about 200 miles, no peace between them) may offer it tribute for peace (about one year in twelve).
- *Ending it:* a tributary grown nearly as strong as its overlord refuses to pay (remembered); an overlord may release a well-liked payer it has taxed lightly for long (a tributary after 15 years, a vassal after 30), who remembers it kindly; a war for independence won frees either.
- *Shown:* a realm's card says whom it pays (the rate, "crushing" when it is, and what it paid last year), its vassals and tributaries with their rates, and how tribute works; relations list the tribute's rate.

**Built (diplomacy, step 2): claims by marriage, and wards** (`sim/politics.ts`, `sim/wars.ts`)
- *A claim by marriage when a line ends:* when a ruler dies with no children and no claimant of the line, the realm bound to it by royal marriage still inherits it outright most of the time (a personal union, as before); otherwise a new house takes the throne and the married realm claims it by marriage, for a grown child of its own ruling family (else its ruler).
- *Pressing a claim when the moment is right:* a realm bound by marriage to another whose throne is held by a child, or torn by a rival claimant (backed by 30% or more), may, being half as great again (by its towns' people) and thinking no better than coolly of it, set aside the marriage alliance (no betrayal; a little remembered) and claim that throne by marriage (about one year in seventeen while the moment lasts). Either way the claim may then be pressed by war for the throne, as other claims are.
- *Winning it:* a claim won for the claiming realm's own ruler joins the two realms under one ruler; won for a prince or princess of its house, they take the throne, a branch of the claiming house rules there, and the marriage alliance is made again, warmly.
- *Wards:* a noble child (the youngest of the ruling family not yet grown) is sent to be raised at another court as a guarantee: by a conquered vassal (six times in ten), by a realm buying peace with tribute (half the time), and by the weaker of two settled realms making a non-aggression or defensive pact (three times in ten). While away the ward is out of the line of succession.
- *A guarantee:* a realm whose child is held at another's court is a quarter as likely to go to war with it (rising against an overlord included). If it strikes anyway, a host that thinks ill of it (or a warlike people) puts the ward to death, bitterly remembered; another sends the ward home in disgrace.
- *Growing up abroad:* grown, and held four years or more, a ward comes home (to its family, while its house still rules), fond of the court that raised it (the two realms remember it kindly). A ruler raised as a ward holds that realm dear (remembered warmly when they take the throne). A ward may die young, as children do.
- *Shown:* a realm's relations list each treaty's ward; its claimants say when a claim is by marriage, and with whom.

**Built (diplomacy, step 3): embargoes and gifts** (`embargoGiftsYear` in `sim/wars.ts`)
- Between settled realms whose capitals lie within about 250 miles of each other (those that deal with each other in goods).
- *Embargo:* a realm that hates a neighbour (opinion below −0.4), is at war with it, or whose faith is hostile to the neighbour's (and thinks ill of it) cuts off its trade (three years in ten; at war six in ten); never with its own overlord. No caravans go either way, a caravan already on the road is turned away at the gate, the trade agreement ends and no new one is made while it stands. Its defensive allies that think ill of the target join it. It is lifted (each realm its own part) when they are at peace, tempers have cooled (opinion above −0.15) and two years have passed.
- *Gifts:* a realm sends a twentieth of what its capital can spare (goods, not food) to another's capital: to have an embargo on it lifted (three years in ten), to buy off a neighbour twice as strong that thinks ill of it (a quarter), or to win the friendship of one it thinks coolly of and deals with, or would (a trading, communal, spiritual or egalitarian people; one year in ten). It is remembered by its worth against the receiver's size (up to as much as a royal marriage); another gift within five years counts for less than half. Remembered warmth lifts opinion, which makes war less likely and lifts embargoes sooner.
- *Shown:* a realm's relations list any embargo (who laid it, since when) and a recent gift (from whom, its worth).

**Built (diplomacy, step 4): knowledge exchange** (`sim/politics.ts` the treaty, `sim/tech.ts` the teaching)
- *The treaty:* two settled realms in contact that think well of each other (opinion 0.3 or more), where at least one capital knows writing and each capital knows something the other's doesn't, may agree to exchange knowledge (about one year in eight): "scholars now go between their courts". Like other treaties it ends when relations sour past cold, and it warms opinion a little.
- *The teaching:* every town and tribe of each realm counts the partner's capital among those it learns from, however far off (scholars sent both ways), and such a teacher teaches half as well again as a neighbour of another people. So what one realm knows spreads to the other's towns, faster where they already have the rest of what it builds on.
- *The arts of war are kept back:* technologies of war are taught by exchange only between realms that also hold a defensive pact.
- Magic is knowledge like any other: mana and rift lore spread the same way.
- *Shown:* the treaty is listed among a realm's relations; a town's card shows what it may learn next and that it would learn it.

With this the diplomacy list's "still to come" items for Phase 9 are built: vassals and tributaries, claims by marriage and wards, embargoes and gifts, and knowledge exchange.

**Changed (the designer's call): opinion from −100 to +100, and who knows whom** (`sim/politics.ts`)
- *The scale:* opinion between two realms is shown from −100 (hatred) to +100 (fast friends); 0 is no dealings at all. (Within the simulation it is kept as −1 … 1; every threshold in these notes reads as a hundredth: "opinion below −0.4" is −40, "0.3 or more" is +30.) Its words stay: hostile under −50, cold under −20, neutral to +20, cordial to +50, friends above.
- *Neighbours:* realms whose towns or tribes come within about 190 miles (300 km) of each other form an opinion, as before, from their cultures, faiths, remembered deeds, treaties and broken treaties.
- *Old dealings, however far:* realms that have dealt with each other keep forming an opinion however far apart they drift: a treaty between them, deeds remembered, an embargo, a gift in the last ten years, a war or an attack in the last ten, or trade between their towns.
- *Word of mouth:* realms that have never met hear of each other through the realms they know that know the other: what those think of it, ill report counting twice as much as good (half of it against a quarter), and every treaty either has broken known to all. So a far realm known for its wars and betrayals is thought ill of even by those it never met. Such an opinion moves a fifth of the way a year and is marked "by report" on the realm card; it gives no treaties, and fades when no one speaks of the other any more.
- *No dealings:* realms with no contact, no dealings and nothing heard have no opinion of each other: 0.
- **Views:** a realm's card adds its royal family, claimants and their backing, discontented towns, treaties broken, and its relations with each realm it knows (opinion and pacts); a town shows its loyalty and unrest; a **Treaties** section lists every realm's pacts; spies are dark dots on the map (with their mission on hover), bridges stone spans on the ways layer, and fords are named on hover.

**Built (Phase 9, step 3): faiths and gods.**
- **Faiths from the start:** every people follows, from the beginning, the Library faith made for its culture (or the culture it grew from), or for its species; else the **folk belief** of its homeland: spirit faith or (with ancestor reverence) ancestor faith, with up to three tenets from the land and its ways (sacred fire near volcanoes, sacred waters by rivers and lakes, the sanctity of nature in forests, holy war for warlike peoples, hospitality, fertility), tolerance from how the culture deals with others, and a holy site: its race's dawn city, or a sacred place of its kind nearby. Library faiths place their holy sites at the nearest place of each kind (volcano, lake or spring, mountain, grove, giant tree) or their followers' town. New towns and tribes take their realm's faith.
- **Organization** grows from loose (local shamans) to gathering (shrines, once it has towns), organized (temples and a priesthood: 1,500 town folk and writing) and a hierarchy (a head of faith, once a settled realm with record keeping holds it), never past what a Library faith is made to be. A folk belief gains priests as it organizes. The head of faith sits in its holy temple city or greatest town.
- **Fervour** drifts toward a level set by organization and holy sites held; losing a holy site (no followers within about 40 miles) hurts, regaining it helps; an old great hierarchy grows corrupt.
- **Conversion:** each town is pulled toward the faiths of towns within about 120 miles (by their size, fervour and organization), its trade partners', and its ruler's (pushed as hard as that faith is intolerant, as far as the realm's hold reaches), against its own faith's pull (stronger at a holy site, doubled for an encouraged story faith; a locked one never loses followers). A strong enough pull converts it over some years. Roaming tribes follow their realm's faith. When a realm's capital converts, the realm takes up the faith.
- **Syncretism, heresy, reformation:** two tolerant faiths meeting may blend into a new faith (a quarter of conversions between them). An organized faith 50 years old with 1,000 or more followers over 300 miles from its seat may lose them to a **heresy** (one tenet changed, its own temple city), or, where its fervour has gone cold, a **reformation**.
- **Faith in politics:** towns of another faith than their ruler's are less loyal, much less under an intolerant or hostile ruler (persecution). Realms of the same faith think better of each other; intolerant and hostile faiths sour opinion; hospitality warms it, purity cools it. Holy war makes warbands readier against unbelievers; pacifism makes them slower. A realm whose faith has a head of faith and high fervour may become a **theocracy** (more so for spiritual peoples and faiths with divine rulers).
- **The gods are real** unless World settings make religion belief only. Gods come from the Library: a god acts for the faiths that name it (folk beliefs name the gods that favour their species or culture), as often as the world's setting and its own activity allow, and sooner when a rival god has just acted (their games). By its powers: **blessings** (a great harvest, healing and births, strength in warriors, by its domain), **miracles** (food in a famine; neighbours drawn to the faith), **omens and visions**, **prophecies that come true** (it foretells a ruling house's fall, of a rival god's faith if it can, and a claimant rises to see it done), **champions and heroes** (for thirty years the realm's warbands fight a quarter harder), **appearing in person** (rare; fervour and conversions far around), and **proxy wars** (stirring its realms against those of a rival god's faith). Favoured peoples are chosen first.
- **Still to come:** priests and mage heroes drawing on mana (Phase 11), religious pacts and holy war as a cause of war (Phase 10), missionaries and royal marriages carrying faith, and god mode (found a faith, spark a heresy, convert a settlement, desecrate a holy site).
- **Views:** a **Faiths** section (each faith's origin, belief, leader, tolerance, organization and seat, fervour, tenets with their degree, holy sites held or lost, gods, people and realms); **The gods** (who worships each, when it last acted, its champions and latest deeds); towns and tribes show their faith (and any pull toward another); a realm shows its faith and how it treats others, and any champion; holy sites are stars on the map (grey when lost); lands can be coloured by faith.

**Phase 9 is complete.**

**Phase 10 decisions (agreed).** Built in three steps, each tried before the next: (1) wars and armies: reasons for war, raising armies by government and culture, named armies marching with supply, war weariness, peace terms and truces; (2) phased battles and heroes: skirmish, clash and pursuit, units grouped by kind (foot, archers, riders, specialists, heroes) from race stats plus gear and mounts, terrain and river defence, full battle reports; (3) sieges and occupation: walls and forts, starving out or storming, occupation, looting, liberation, conquest.
- **Tribal raids stay:** tribes and clans keep raiding over land and food as before; wars with armies are between settled realms, declared for a reason.
- **A conquered ruling family** can meet any fate, by circumstance: killed, exiled (claimants abroad), made a vassal (keeping its realm, answering to the victor), or kept as **high princes** of the victor's realm where its hold on its lands stays strong (ruling them, sworn to the victor's ruler, and able to rise again).
- **Battles are phased, by unit kind**, with a full report of losses per kind and per phase.

**Built (Phase 10, step 1): wars and armies.**
- **Going to war:** each year a settled realm (not ruled as clans and tribes) at peace, not resting from a war ended in the last five years, may declare war on a realm whose towns lie within about 250 miles. It needs a reason, best first: a **throne** (a claimant of its own ruling house in the other realm), **holy** war (the other holds its faith's holy site, or its faith calls for holy war against unbelievers), a **claim** (a town it once held), **freeing its own people** (300 or more of its culture under the other's rule), **vengeance** (a bitter memory), or plain **conquest** (warlike peoples only; angers every realm and its own towns). It needs the odds (its fieldable strength at least 0.8 of theirs); the yearly chance grows with its culture's taste for war, the odds and ill will, and shrinks with a treaty (breaking one is a betrayal unless justified) or a pacifist faith. A truce of fifteen years follows every war.
- **Allies:** the defender's defensive allies answer the call (most of the time); the attacker's may join it.
- **Armies:** a realm at war raises an army from its towns as far as its hold reaches: part of each town's fighters plus levies by its army custom (levies 8% of the people, a standing army 3%, retainers 2%, militia 3%, orders 1%; warbands are the town's own fighters), named by custom (Host, Army, Banner, Warband, Company, Order) and led by a general. The fighters leave their towns (and come back when it disbands, those still living). It carries two months' food from the towns' stores.
- **Marching:** at its people's pace (a little slower than a tribe), faster on roads and rails, slowed by mountains, fords and frozen ground. It eats a unit a fighter a month, foraging part where the land is green, and draws food from its own towns when low; without food it sickens and deserts.
- **What armies do:** an attacking army marches on the town the war is for, else the nearest enemy town (their capital first if near), meeting enemy armies within about a week's march. A defending army hunts invaders within reach, frees its own towns, and takes the war to the enemy once their armies are beaten. Two armies that meet fight a battle (a simple one for now: fighters, their might and arms, morale and the ground, defenders stronger on hills and behind rivers); the loser falls back, or goes home if broken. Armies that fought rest a week. At a town an army invests it (a week for a village, more for a big town, far more behind walls) and then assaults its guards and townsfolk; winning, it takes the town, leaves a garrison and eats from its stores. A defender's army can retake its towns.
- **Score and weariness:** the war score (attackers' view) moves with battles won and the share of each side's people held (their capital most of all). Weariness grows each month, faster as a realm's towns are held, with its battle losses (no one battle wears a realm out), and for an attacker in a war of conquest; holy war wears a fervent people less.
- **Peace:** a worn-out side, or one far behind after six months (or both after fifteen years), makes peace. The winners keep the towns they hold, the town the war was for first and then those nearest them, up to half the loser's people; the old realm keeps a claim on them. A throne war puts the winner's claimant on the throne. If little land changes hands the loser pays from its capital's stores. All other occupation ends, armies go home, and a fifteen-year truce follows.
- **Raids and trade at war:** warring realms' tribes raid each other more, and their towns do not trade.
- **Views:** a **Wars** section (each war's reason and goal, sides with their weariness, score, losses, armies in the field and latest battles; ended wars with their outcome); a realm's card shows its wars, or the realms it might go to war with (why, and the chance each year); a town shows who holds it and who claims it. On the map armies are banners in the realm's colour with their strength and a line to where they march, recent battles are crossed swords (red when fresh), and held towns are ringed in the occupier's colour.

**Built (Phase 10, step 2): phased battles and heroes.**
- **Armies by kind:** an army is raised as foot, archers, riders and specialists, by what its realm knows and is: archers 8% (slings and javelins) up to 22% with bows, 28% with crossbows, 30% with firearms; riders 10% with riding, 20% with cavalry, doubled for nomadic peoples and half as many again for horse lords (at most half the army); specialists from its army custom (retainers 8%, specialized troops 10%, holy orders 5%) and its race (sky scouts for flying peoples, mountain troops for the mountain-born, named by the race's specialty where it has one); foot are the rest. Missile weapons count for more as they improve (bows, crossbows, firearms). Garrisons are left mostly from the foot, few from the riders. Hunger and losses thin every kind.
- **Heroes:** each army has a **general** (the realm's best at home, or a new one, rated one to three stars), any **champion** a god has raised in the realm, and up to two more of the realm's heroes. Heroes lift their side in the clash (5% a star, up to 40%), may **duel** the enemy's best before the lines meet (the loser struck down or slain, his side shaken), can fall in the fighting (more on the losing side, most in a rout), gain deeds by winning, and come home with the army. A warrior may **rise as a hero** from a victory.
- **Ground:** where a battle is fought (mountains, hills, a river crossing, forest, marsh or open ground) shapes it: riders strongest on open ground and weak in forest, marsh and mountains; archers weaker in forest; mountain troops stronger on the heights; defenders hold better on hills, behind rivers and behind walls, and are sheltered from arrows by walls, hills and trees. The side on its own land defends.
- **Three phases:** a **skirmish** (archers and flying specialists loose; heavy losses shake a side), a **clash** (the lines meet: foot, riders charging, specialists, archers poorly hand to hand; might, arms, morale, heroes and the ground decide it; the more outmatched and the more it loses, the nearer the loser is to breaking), and a **pursuit** (a broken side routs and the winners' riders cut it down, its own riders screening the flight; one that holds falls back in good order).
- **Fighting takes time:** a battle lasts a day, two for armies over 2,000, three over 8,000; both armies hold where they are until it is done. The map shows a battle still being fought as a red glow; its full report is given when the fighting stops.
- **Assaults** on towns are fought the same way: the guards and townsfolk (mostly foot, some archers) behind their walls.
- **Reports:** every battle keeps its full report: the ground, both sides' fighters by kind before and lost, their heroes, what happened in each phase, any duels and fallen heroes, and the outcome.
- **Views:** click a battle on the map, or in a war's list, to open its **battle report**; an army's hover and its war's card show its fighters by kind, general and heroes, and whether it is fighting; a realm's card lists the heroes and generals at home with their stars and deeds.

**Built (Phase 10, step 3): sieges, occupation and conquest.**
- **Walls:** a town of 300 (and every capital) has a palisade; with fortification, stone walls; with fortification and masonry, a fortress at a capital or a city of 1,500. They make its defenders a quarter, three fifths or more than twice as strong, and shelter them from arrows.
- **Sieges:** an army reaching a walled enemy town lays siege. The besieged town works only the fields within its walls (a quarter of its workers, close in), the besiegers trample its crop, and it sends no caravans, so it eats into its stores and starves. Siege engines breach the walls slowly, cannon quickly (a little breaching even without engines); after two months sickness creeps into the besiegers' camp. The besiegers storm when the odds are three to one, the walls are mostly breached, or after half a year if still the stronger; a starving town may open its gates. Starving defenders fight the weaker. Unwalled villages are simply invested for a few days and assaulted. A realm's armies march to relieve its besieged towns, meeting the besiegers there; a siege is lifted when the besieging army is beaten, goes home or moves on.
- **Occupation:** a taken town is looted (a third of its goods carried to the taker's capital), then pays a twentieth of its goods each month; its people grow restless and may rise and throw out a thin garrison (fewer than 3 in a hundred of its people). The land round held towns is striped in the occupier's colour on the map.
- **Conquest:** when the winners hold a loser's capital and four fifths of its people at the peace, the realm falls whole, and its ruling family meets one of four fates (as decided): kept as **high princes** (where its hold on its lands was strong; more so under a victor whose rule has high princes or whose land is held by lords) ruling their old towns for the victor (who hold the more loyal) and liable to rise and restore their realm, more readily when their towns are restless, the realm loosely held or at war; made a **vassal** (most under a feudal victor), keeping its realm and throne, paying a tenth of its capital's stores each year, following its overlord to war and defended by it, warring only to throw it off (when strong enough or bitter enough); **killed** (after a holy war or vengeance, by warlike peoples or an intolerant faith); or **exiled** to the realm that thinks best of it, a claimant to the victor's throne whom its host may go to war to restore.
- **Independence:** a vassal that wins its war of independence is free.
- **Views:** a town shows its walls, a siege (by whom, how long, how breached), and a high prince ruling it; a realm shows its overlord or vassals and its high princes; exiled claimants show their host; an army besieging shows the days and the breach. On the map besieged towns are ringed by the besiegers' colour and occupied land is striped.

**Phase 10 is complete.**

### 8.4g Religion
**Faith structure** (CK3-inspired, like culture)
- **Identity:** name, symbols, followers (cultures and races).
- **Nature of belief:** animism, ancestor worship, polytheism, monotheism, nature or world-tree worship, mana or rift reverence, philosophy, or a mix.
- **Tenets:** about 3 core beliefs, with severity (for example sanctity of nature, holy war, pacifism, ancestor rule, rift abhorrence or reverence, asceticism).
- **Doctrines:** who leads, who can be clergy, views on other faiths (tolerant to hostile), marriage rules, views on other species, attitude to mana.
- **Holy sites:** places on the map (temple cities, giant trees, volcanoes, rifts, world tree root crossings); holding them strengthens the faith, losing them hurts.

**In the simulation**
- **Organization:** from loose (local shamans) to organized (temples, priesthood, a head of faith), growing with culture and technology.
- **Fervour:** rises with holy wars won and holy sites held; falls with corruption, defeat, rival faiths.
- **Spread and conversion:** temples, missionaries, trade, migration, conquest, royal marriages; gradual, faster under a pushing ruler, slower where the old faith is strong; rulers enforce, tolerate or persecute.
- **Splits:** heresies, reformations, syncretism (blended faiths).
- **Links:** temples and places of mass worship are ley line nodes (8.4 mana); faiths can revere, fear or fight rifts (rift-warden orders, cults); theocracies and divine-right legitimacy; clergy as ruling class or faction; religion in opinion, holy war as a reason for war, religious pacts; religious orders as non-state powers.

**The gods are real**
- Gods exist. Some act in the world often, others rarely. They do the good things: **miracles, heroes and blessings**.
- **The heart of this world: the gods are playing games with the people of the world.**
- Religion is also belief: faith works as belief whether or not a god acts.
- **The active-gods part can be turned off** for users who want religion as belief only.
- **Gods as actors:** each god is an actor in the simulation with its own personality, goals, favoured peoples and rivalries with other gods (for example a war god nudging its followers toward conflict, competing with a harvest god).
- **What gods can do:** miracles, blessings, heroes; omens and visions; prophecies that come true; choosing champions (raising a notable individual as their hero); appearing in person; proxy wars through their followers.
- **How often:** a world setting for how active the gods are (distant to meddling), plus an activity level per god.
- **God creator:** gods are built in the program (part of the faith creator), with all the options needed so other users can build their own religions and gods. The author's own faiths are entered the same way.

**Faiths are set from the beginning** (not formed during the simulation). The author has many faiths, some in progress, and will build them with the creator.

**Faith creator**, like the culture and government creators. Story faiths can be locked or heavily encouraged.

**Priests and mana:** some hero types, such as priests, draw on faith, but in the simulation it is kept as **mana** (no separate faith power).

**God mode:** found a faith, spark a reformation or heresy, convert a settlement, desecrate a holy site.

### 8.4h Market and economy
**Units**
- Everything is counted in **units**. One unit of an item satisfies a set number of people (for example one unit of grain feeds so many people for a month); a workshop needs a set number of units of inputs to make one unit of output.

**Resources and goods**
- **Resource maker** (with the tech editor): where a resource is found (feature, climate, layer, beast, rift), how it is gathered, its rarity, its uses.
- Raw resources (grain, game, fish, timber, stone, ores, salt, wool...), new sources (giant tree fruits and bark crops, fungus, volcanic stone and ash soil, small crystals, beast parts such as leather, feathers, horns), and rift resources (varied, not necessarily better, sometimes super-rare metals).
- Goods are made from resources by recipes that come from technology (tools, weapons, cloth, pottery, ships, clockwork, steam parts...).

**Production**
- Settlements work resources within reach; farming is simulated inside the settlement.
- Workers are split between jobs by need, opportunity and culture; technology, culture and race traits improve output.
- Settlements specialize naturally (mining towns, ports, market towns, rift camps, tree farms).

**Trade**
- Each settlement has a local market: supply, demand, prices that rise with shortage and fall with surplus.
- Caravans, trading families, guilds and state convoys carry goods along the travel network; price differences make trade pay.
- Better roads and bridges, safe routes and treaties raise trade; monster tides, wars, embargoes and dangerous whirlpools cut it. Routes shift (for example toward a new permanent rift).

**Money**
- **One currency**, to keep it simple, but what it's worth varies widely from place to place.
- **Barter first:** cultures trade in what they have (fabrics and horns in one place, jewels in another). They only push toward coin when forced to: for example a people who can't trade their jewels directly sells them to another nation for coin, to buy what they need elsewhere.
- Banking, loans and debts come later, with technology and culture.
- Taxes and tribute collected by whoever the government's parts say (state, lords, temples, clans). Wealth gathers in settlements, noble houses, guilds, temples and trading families, and feeds their political power.

**Guilds:** merchant, craft, mage, adventurer and rift guilds; non-state powers that control trades, hold rift encampments, send parties, lend money, back factions, span nations and can outlast them.

**Rift economy:** rifts pull settlements, routes and guild encampments toward them; their resources are collected by armies, guilds and parties and sold in settlements; a rift breaking or closing can end a local boom.

**Food and famine:** as in the current game: seasonal harvests, stores that spoil, famine in bad years.

**Slavery and forced labour** exist in this world (affecting the economy, politics and culture).

**Market views:** a **local view** when a nation or settlement is selected, and a **global view**.

**Scope:** agreed as a starting point; it will be tuned while playing with it.

### 8.4i War
**Forces** (set by the government's army part and the culture's martial custom): clan warbands, levies, lords' retainers, standing armies, specialized troops (racial and trained units, for example Ory tunnel-fighters, avian sky scouts, Capra mountain troops, Shwana sea fighters), mercenaries, militia, religious and mage orders, and late in the tech tree mechanized infantry and vehicles.
- Units are built from the race stat block (strength, toughness, morale from Willpower, march speed) plus equipment from technology and goods (weapons, armour, mounts, siege engines).
- Raising an army costs people (soldiers lost are people lost at home), food, gear in units, and pay (coin or goods).
- **Army size has no artificial cap:** a nation fields whatever forces it has the means to raise and keep. If it has the means to field a Roman-style army, it can.
- **Heroes:** notable individuals who lead, duel, inspire and raid, with power levels (mage and priest heroes draw on mana); gods' champions are heroes.

**On the map:** named armies move along the travel network at their race's march speed, slowed by terrain, season and supply; they eat from stores and the land, short supply brings attrition and desertion. Flying units cross blockers and reach the sky layers; tunnellers move under the surface; Underdark armies use their tunnels; fleets use sea lanes; airships later.

**Battles are phased** (for example skirmish, clash, pursuit), each phase favouring different units (archers, cavalry, heroes), decided by numbers, unit quality, heroes, terrain, morale, leadership and surprise. Defenders have a strong edge at rivers and crests; fortresses on rivers and passes matter.
- **What you see:** while two armies clash, the map shows that they are fighting. When the fighting between them stops, a full battle report is available.
- Sieges (walls and forts by technology; starving out or storming; siege engines, later gunpowder), naval battles, later sky battles, and underground warfare (tunnelling under walls, cavern battles).

**Occupation and peace:** occupied land striped as now; the occupier loots and taxes, the owner tries to liberate; peace terms from the diplomacy list; justified treaty breaks as decided; war weariness pushes toward peace.

**Monsters:** rift breaks, monster tides and hordes are wars against monsters; coalitions can form against a horde. Monsters are made in the **beast creator** (as hostile beasts), with alphas as monster heroes. Guild parties and adventurers are small hero-led forces for rifts and monster hunting.

**God mode:** spawn armies, start or end battles, trigger monster tides.

### 8.5 Politics

**Opinion.** Every pair of peoples and powers has an opinion of each other, built from visible parts:
- **Biology (species aversion):** natural dislike or comfort between species, from the race creator.
- **Culture:** similar customs draw together, very different ones push apart; fades with long contact and trade.
- **Religion:** same, related or rival faith.
- **History:** remembered wars, betrayals, gifts, marriages and help in hard times. Memories fade slowly; grudges slower.
- **Interests:** competing for the same land, rift or trade route lowers opinion; a shared enemy raises it.
- **Leaders:** notable individuals' traits, friendships and rivalries.

**Aversion and mixing**
- Mixed settlements form naturally: through migration, through a settlement being fought over and changing hands, and through trade routes bringing other races travelling through.
- Ruling over several races does **not** automatically cause tension. Tension depends on the actual factors at play (the opinion parts above, how each group is treated, the laws, the history).
- Aversions can soften (long peace, trade, shared enemies, tolerant cultural traits) or harden (wars, atrocities).

**Diplomacy**

| Group | Option | What it does |
|---|---|---|
| War and peace | Truce | Ends fighting for a set time after a war |
| | Peace treaty | Ends a war, with terms (land, payment, release of prisoners, claims given up) |
| | Non-aggression pact | Promise not to attack, for a set time |
| | Defensive pact | Join the war if the other is attacked |
| | Full alliance | Fight together in all wars |
| | Coalition | Many powers band together against one threat (a rising empire, a monster horde) |
| | Military access | Armies may pass through |
| | Lend troops / hire out mercenaries | Send forces to fight for another |
| | Guarantee of independence | Promise to defend a smaller power |
| | Demilitarized border | Neither side keeps forts or armies on a border |
| Hierarchy | Vassalage | Keeps its rule but answers to the stronger |
| | Tributary | Only pays, otherwise free |
| | Protectorate | Defended in exchange for loyalty |
| | Personal union | Two realms share one ruler, through marriage or inheritance |
| | Release a vassal / grant independence | |
| Trade and wealth | Trade agreement | Opens markets and routes, lowers tolls |
| | Trade monopoly | Exclusive right to trade a good |
| | Embargo | Cuts trade with a power |
| | Loans and debts | Lend wealth; unpaid debts sour relations |
| | Gifts and tribute | Buy goodwill |
| | Rift pact | Share an encampment or rift resources on a border |
| | Shared roads and bridges | Build and maintain together |
| Family and people | Royal marriage | Binds families; creates claims to thrones; can lead to personal unions |
| | Hostage / ward exchange | A noble child raised at the other court as a guarantee |
| | Migration treaty | Allows settlers to move between realms |
| | Refuge | Shelter exiles, pretenders or fleeing peoples |
| Faith and knowledge | Religious pact | Shared holy sites, missionaries allowed or banned |
| | Knowledge exchange | Share technology or magic |
| | Mage tower pact | Share a ley line node or tower |
| Information | Embassy | Better information, slowly better opinion |
| | Border agreement | Fix a border, often along a river or crest |
| | Arbitration | A third power or temple settles a dispute |

**Breaking treaties**
- Breaking a treaty without cause costs reputation with everyone, not just the victim.
- **Justified breaks carry no penalty.** For example: you have a peace treaty with nation A and a defensive pact with nation B. If A attacks B, you may break the peace with A to defend B, with no repercussions.
- Other justified breaks: the other side broke its terms first, attacked an ally or vassal, or made the treaty under deceit. Each treaty records its terms, so the simulation can tell a justified break from a betrayal.
- Unjustified breaks are remembered as betrayals (see History above).

**Royal marriages and family**
- Royal and noble families are tracked: marriages, children and lines of succession.
- Marriages bind families, create claims to thrones, and can produce personal unions.
- Connects to true-line claimants (8.4a) and to high princes (8.4b).

**Reasons for war:** claims to land or a throne (including true-line claims), holy war, revenge, liberating kin, seizing a rift or trade route, clan raids for hunting grounds, defending an ally. Wars without a good reason anger neighbours and their own people.

**Inside a nation:** factions (8.4d); each noble house, high prince and governor has its own loyalty (distance from the centre, opinion of the ruler, treatment, ambition); factions can plot (install a claimant, gain a seat in the ruling class, break away).

**Spies and intrigue:** spies are notable individuals who travel city to city to reach their target. Missions: gather information, steal technology, sabotage, assassinate, stir unrest, back a rival claimant. They can be caught, damaging relations.

**Non-state powers:** guilds, temples, mage orders, and clans living inside a nation have their own opinions and agendas; they bargain with states, refuse service, or back factions.

**God mode:** directly set opinions, force treaties and marriages, and start or end wars.

### 8.6 Territory
- **Borders (decided, drawn like Crusader Kings 3):** no fill. A solid black line along every border, the coast included (following the painted coastline); just inside it a strip of the realm's colour, one on each side where two realms meet; a selected realm's strip widens and its land is lightly washed so it stands out. Land taken in a war is outlined with a dashed black line with a red strip inside it. Disputed land (being taken by another realm's use) is hatched in the taker's colour. Wandering clans and settled realms both have hard borders.
- **Borders follow natural features:** peoples ranging round them claim up to a river or a high mountain range, not over it; land beyond is claimed by going there, by use over time, or by war (the AI crossing on purpose). Walking tribes claim a band of land round them; each year small unclaimed holes inside a realm join it and lone specks go to the land round them. Claims do not fade.
- Claimed by moving through land (see 8.4), now by whole provinces (8.6a).
- **Rivers** can be claimed and lie inside territories and nations like any land. Fighting commonly ends at rivers because fortresses, or an army holding the far bank, stop the advance there.
- Land regions to be designed later.

### 8.6a Provinces (decided; replacing grid claims)
Like Crusader Kings 3: the world is split into provinces, and much of the simulation's information will live on them.

**Decided with the designer**
- **The province generator** runs any time after the world is built (the Provinces tab). It splits the land and sea into hundreds to many thousands of provinces. *Province size* is a slider, 10–150 miles across (default 40); sea provinces are larger (*Sea provinces*, default 3× as wide).
- **Provinces follow the terrain:** a province never crosses a coast, a big river, the edge of a natural region (forest, desert and so on), or a change between lowland, highlands, mountains, impassable peaks and plateaus. Mountains and plateaus have provinces of their own. Lakes are provinces of their own. Every province is one piece: no part of it is cut off by another.
- **Peaks are impassable wasteland** provinces that nobody can own.
- **Repainting:** provinces stay as they are and the tab says they are out of date. *Update to the map* fits them to the new map, keeping each province and its id where it was; *Generate new provinces* makes a fresh set.
- **Editing by hand** will be done with a paint tool (painting ground from one province into another to reshape or merge them), not by drawing cut lines.
- **Holders:** realms and tribes will own whole provinces, and borders will run along province outlines (replacing the grid claims). Each province has at most one town or city, with villages inside it; a new town needs a province without one. Wandering tribes claim the province they are in and its neighbours.
- **What a province holds:** terrain, ground cover, climate, resources, population, development, buildings, culture, faith and holder, shown when a province is selected.
- **Above provinces:** provinces group into counties of a few provinces first; bigger levels come later.
- **Roads, trade and armies** will travel province to province along the links between them, with costs for crossing rivers, hills and so on; roads are drawn between province middles following the terrain. Sea provinces carry sea trade and, later, fleets.
- **Old saves** made before provinces are not carried over: their simulations need restarting.
- **Steps:**
  1. Fix the geography regions, then build the generator and the province map.
  2. The simulation runs on provinces: claims, settlements, tribes and borders.
  3. Roads, trade and armies travel on province links, and provinces can be inspected and edited with the paint tool.

**Built (step 1)**
- *Fine geography:* the natural regions and waters are worked out on the climate's points as before, then carried down to a fine grid (about four points to each climate step). Each fine point takes the region of the cover drawn there, using the same jittered lookup the map uses to draw climate cover. Painted mountains go to a nearby mountain or highland region, and lowland goes to the lowland round it. Each region and each water is kept in one piece: a stray fragment joins the region it borders most. The Geography map, the readout and Name pins all use the fine regions.
- *Zones:* the fine ground is split into zones that no province may cross. Land zones follow natural region and relief band (lowland and hills together; highlands; mountains; peaks; plateaus). Each lake is a zone, and each water body is a zone. Big rivers (about 1 km wide or more) are walls between zones; their own points join the land beside them. Slivers smaller than about a fifth of a province join the zone they border most: land with land, water with water. A lake under about 4% of a lake province becomes land, and a speck of land a few points across joins the sea round it.
- *Generation:*
  - Each zone gets seeds about a province apart, one per cell of a jittered lattice where the zone fills enough of the cell.
  - All provinces grow out together. Each step costs more uphill and a little more or less by noise, and growth never leaves its zone. Steps go straight, across corners and as knight's moves, so borders can run at any angle.
  - On a fresh set, the seeds then move to their provinces' middles and the provinces grow again, which evens out their sizes.
  - A piece left cut off at a corner joins the province it borders most in its zone.
- *Fine grid:* about six points to a province across, with at most 3 million points. On a very big map the smallest sizes come out blocky, and the tab says from what size.
- *Saved with the world:* only the settings and the seeds (km), each with its province's id. When the world opens, the provinces grow again from them. Updating after repainting keeps every seed that is still on ground of its kind, and adds new seeds only where new ground needs them.
- *Each province:* id, kind (land, sea, lake, impassable), terrain name (e.g. "Forest", "Steppe hills", "Mountains", "Ocean"), area, middle, natural region or water, coastal, on a river, and its neighbours.
- *Map:*
  - Province borders are traced and smoothed like realm borders.
  - The View panel's Map look has a Provinces choice: Hidden, Outlines or Coloured. Outlines are the default.
  - While the Provinces tab is open, provinces are coloured by terrain, and pressing the map pans instead of painting.
  - The Under the cursor panel has a Province field.
- *Speed:* the generator works in the background. On a test continent about 9,000 by 9,000 miles at 40-mile provinces (about 16,000 provinces), it takes about 8 seconds; at the smallest sizes it takes about 20 seconds. Working out the climate takes about 1.5 seconds longer, for the fine geography.

**Built (step 2)**
- *Land by province* (src/sim/land.ts):
  - The simulation keeps who holds each province, and who is using it against its holder and for how long, by province id.
  - Every climate point of a province mirrors its holder. So the economy, wars and politics, which read the land point by point, all see whole provinces.
  - Each climate point belongs to the province covering most of it.
  - Sea, lakes and impassable peaks are never held.
- *Claiming:*
  - A walking tribe claims the unheld province it is in and the provinces round it: those reaching within its range, at least the neighbours. A new settlement does the same.
  - Neither claims over a river or high mountains.
  - Land a settlement or tribe works becomes its own if unheld.
  - Using another's province for a year takes it, unless its holders are still about. This is counted once per province.
  - Each year, an unheld province ringed by one realm's land (three quarters of its neighbours, at least two) joins that realm. A lone province of one realm inside another realm goes to the land round it, unless a settlement of its holder stands in it.
- *Changing hands:*
  - Wars, raids, tribal fights, unions, break-aways and mergers move whole provinces.
  - A ceded town takes its own province, and the old realm's provinces nearer it than any town the old realm keeps (within about 50 miles).
  - In a break-away, each province goes to the realm of the town nearest it.
  - A raid takes the provinces round a town, but not the town's own.
- *Seats:*
  - Each province has one seat: a dawn city, otherwise the settlement that was the seat (unless another there has grown half as big again), otherwise the biggest.
  - Only a seat can become a town (1,000 people) or a city (5,000).
  - Other settlements in the province stay villages. Past 600 people, the extra people move to the seat, and these villages send people out sooner.
  - New villages are placed by preference in provinces with no settlement yet.
- *Starting:* the Peoples tab asks for provinces first. A save from before provinces is brought onto them, with each province going to whoever held most of its points. After provinces are updated or remade, each province keeps its holder by id.
- *Borders* are drawn along province outlines, in the Crusader Kings style decided above. Disputed provinces are hatched in the colour of the realm taking them.
- *Saving:* holders, rivals and rival use are saved by province (ids as runs of steps); saves stay small.

**Built (step 3)**
- *Travel province to province* (src/sim/routes.ts):
  - Ways are found over the links between neighbouring provinces, from one province's middle to the next.
  - A step costs its length times how rough the ground is: open lowland 1, hills 1.4, highlands 1.8, mountains 3, plateau 1.5. Forest, jungle and taiga cost 1.3 times more; desert and ice 1.2 times. Impassable peaks are closed.
  - A step that fords a river costs twice as much.
  - Routes use A* and are kept, by pair of provinces, while the provinces stay the same.
- *Who uses it:*
  - Roads and trails a settlement builds, caravans' paths and the time they take, and royal roads all run along these ways. Roads are laid through the middles of the provinces on the way.
  - Armies and caravans march toward the next province's middle on the way.
  - Without provinces (tests), ways stay straight as before.
- *Sea trade:* a coastal town that knows Sailing may send its goods by ship to another coastal town. Ships go through the sea provinces at 2.5 times a caravan's pace, when that is quicker than the land. Ships show white on the map.
- *Looking at a province:* the Provinces tab's Select tool shows a card for the province clicked:
  - its number, terrain, size, natural region or water, climate, coast and river, and neighbours (how many by sea);
  - its richest resources and its best road;
  - who holds it, and whether it is disputed;
  - its seat and villages, the tribes in it, its people, and its culture and faith.

  The selected province is outlined on the map.
- *Paint tool:*
  - Pick a province, then drag over the map: the ground under the brush goes to that province, land to land and sea to sea. Painting over a whole province merges it away.
  - Every province stays one piece; ground cut off by the paint joins the province round it.
  - Strokes are kept with the provinces and painted again whenever they are updated. There is an Undo last stroke and a Clear all hand edits.
  - Painting reuses the provinces as last grown, so only the last steps run again.
- *Stability:* generating fresh and then updating an unchanged map gives the same provinces. A long, thin zone gets enough seeds the first time, so an update adds none.

**Fixed after testing (mountains):**
- Painted ranges are mostly the Peaks zone. Every peak used to be impassable, which left a range as a strip of wasteland with a thin rim of mountain provinces.
- Now highlands, high mountains and peaks form one mountain zone. Mountain provinces run from the foot of a range to its crest, cutting across it, and a range is one zone however many natural regions it spans.
- Only peaks at least a province's width from lower ground are impassable: the heart of a wide range.
- Ways can cross mountain provinces, at peak ground's roughness of 3.5.

**Decided and built (relief cuts):**
- *Mountains start at their foot.* The lowest mountain zone (foothills, where the built-up mass of a range begins) belongs to the range's provinces. Hills painted on their own stay with the lowland, as hills.
- *Cliffs are cuts:* provinces form round them, never across.
  - Every cliff stroke's line is traced unbroken on the fine grid, as are other bare rock faces outside canyons.
  - Growth may reach onto a cliff but never off it onto other ground, nor slip past it across a corner.
  - No seed is placed on a cliff, and ground boxed in by one joins the province beside it.
- *Canyons and ravines:* their outside forms round them, and their inside has provinces of its own, a little smaller than usual. The whole width of a canyon or ravine counts as its inside, and such provinces are named "Canyon". A ravine too narrow to hold provinces is a cut, like a cliff.

**Decided and built (mountain size, hard cuts):**
- *Mountain provinces have their own size.* The *Mountain provinces* slider (10–150 miles, the land size by default) sets how big mountain provinces are, and how deep the impassable heart of a wide range lies. The fine grid is fine enough for the smaller of the two sizes.
- *Cliffs and ravines are hard barriers.* No province grows across a cliff, and the edge of every canyon and ravine is a zone edge. Ground on a cut line, big rivers included, goes to the land beside it before it ever goes into a canyon. Canyons and ravines never take in slivers of the land round them, nor go into it.
- *Ravines have provinces of their own*, however narrow ("Ravine"). The painted line is widened to a three-point strip so it can hold them. Canyons' are named "Canyon".

**Decided and built (river provinces, strip sizes):**
- *Rivers have provinces of their own*, as in Crusader Kings:
  - Rivers at least as wide as *Rivers with provinces* (default 1 km, about 0.6 miles) form chains of "River" provinces.
  - They are water: nobody holds them, and realm borders run along them.
  - Ships sail them like the sea. On foot, crossing one is a ford, costing extra.
  - Land provinces beside them are marked as on a river. Narrower rivers run through land provinces.
- *Adjusters:* *River provinces*, *Canyon provinces* and *Ravine provinces* (10–150 miles each) set how long a stretch each of these provinces covers. Their defaults are the land size for rivers and 0.8 of it for canyons and ravines.
  - Strips are sized along their length: a strip zone's province area is its length setting times the zone's own width (its area over half its edge).
  - The fine grid is fine enough for the smallest size set.
  - All sizes are saved with the provinces; changing any of them calls for new provinces.

**Fixed after testing (river provinces hug the river):**
- Big rivers are traced from their own course at their true width (never less than one point, unbroken point to point), not from the river as drawn on the map, which is widened so it shows at any zoom.
- River, canyon and ravine seeds are spaced a province's length apart along the strip.
- A strip's width is measured from its edge sides, so a one-point river is one point wide.
- Borders beside a river or ravine province are straightened less, so its two banks never cross.

### 8.7 Settlements
- Farmland is not drawn on the map; it is simulated inside settlements.
- Settlements work the features within their reach (ore from mountains, timber from forests, fish from upwelling coasts, rift resources) and trade through markets, routes, caravans and guilds.

**Phase 7 decisions (agreed).** Built in three steps, each tried before the next: (1) settling, farming and production in units; (2) markets, barter and caravan trade; (3) the travel network, roads and bridges.
- **Settling** (until technology arrives in Phase 8, which adds its own requirements on top): decided by a people's way of life and the land. Settled peoples settle soon on good ground; semi-nomadic ones when their land grows crowded or where it is rich (fresh water, good soil); nomadic ones rarely, and only at the richest places. Settling is by tribe: one tribe settling doesn't take its clan out of the tribal era.
- **Roads grow from use:** trails form where people, herds and caravans travel often. Going past trails (better roads) needs the nation or settlements to know how to build them and to have the resources to keep them up; unkept roads fall back.
- **Bridges are built by nations** when they want: a shorter way between their cities; trade to come through their lands; or as part of a pact on a border (an optional term of, for example, a trade agreement or a military defence pact) where both build a bridge between them. Such a pact can also include upgrading the roads on a route between the two capitals. (Nations come with Phase 9; until then rivers and canyons are crossed only at fords and openings.)

**Built (Phase 7, step 1): settling, farming and production in units.**
- **Resources on the land:** every Library resource is found where its climates, ground covers and kinds of terrain say (lowland, hills, mountains, coasts, rivers and lakes, volcanic ground round painted volcanoes and lava). Crops and wild things spread wherever the land suits them; ores, stone, minerals and gems lie in deposits, in patches, rarer ones in fewer places. A map layer in the Peoples tab shows where any resource is.
- **Settling** by way of life and land (above): a tribe settles at its winter grounds as a village, keeping its name and clan.
- **Units:** one unit of a food feeds one (Medium) person for a month; one unit of anything else meets one person's need of it for a month.
- **Work:** each settlement's working people (the able adults) are split between jobs each month: food first (farming its best crop, herding, fishing, gathering wild plants, hunting, whichever pays best in its land, each crowding as more join), then what people need (fuel and shelter from wood, clothing from hides, wool, cotton or flax, building stone or clay, salt), then the best else the land offers (ores, dyes, spices…; valuables a little ahead, for trade). Hides, horn and furs come from the herds and the hunt.
- **Farming:** farmers are set at sowing for the year ahead, enough (with the herders, fishers and hunters) to feed everyone until the harvest after next, with something over for spoiling and bad years, and stay in the fields all season. Crops grow through the warm, wet half of the year and come in at its end: one harvest where winters are cold or dry, two in the tropics. Dry steppe grows grain poorly; frozen or bare desert, not at all. A farmer brings in food for about four people a year on good land. Herds graze what the pasture offers (steppe is herding land, however dry).
- **Years:** good and bad years are shared by a region: mostly ordinary, a poor harvest about one year in ten, a failed one about one in twenty-five.
- **Stores** spoil (fresh fish fast, meat and fruit quickly, grain hardly; salt halves the loss of meat and fish), and are kept within about a year and a half of food. A new settlement brings food enough to reach its first full harvest.
- **Famine** comes when the stores run out (people below 60% of their food): people die and the place shrinks toward what its land can feed. Needs beyond food met or not make people a little more or less likely to have children.
- The Peoples tab shows each settlement's work, its food in store (and how many months it lasts), the crop growing and the last harvest (and what kind of year it was), its other stores, and how far its needs are met.

**Built (Phase 7, step 2): markets, barter and caravan trade.**
- **Markets:** every settlement prices every good in the one currency, by how much it keeps against how much it wants (food against about six months of eating; fuel, clothing, stone and salt against six months of need; other goods against a year of what people want): dear in shortage (up to four times its usual worth), cheap in plenty (down to about a third). Usual worth comes from a good's kind and rarity (a unit of staple food about 1; metals, gems, luxuries far more).
- **Barter first:** goods change hands only where both sides gain. A settlement sends a caravan when a partner within about 25 days' walk values its surplus more than it does and has something to give back that it values more; at the partner it barters (the partner keeps a little over), and if nothing is to be had on arrival the goods go home again. Coin waits for minting (technology) and governments.
- **Caravans:** a few of its workers (who don't work at home while away), with pack animals where beasts that haul live round it (carrying three times as much); they walk there and back round what blocks the way.
- **Who trades:** a clan freely; other peoples as their species' attitude allows (welcoming, indifferent, wary); never with a people holding a grudge, nor between clans fighting.
- **Markets steer work:** spare hands go to what fetches most at home, and to nothing that can't be kept.
- **Routes and worn ways:** each pair that trades becomes a route (trips and worth recorded; forgotten after ten years unused); every caravan and moving tribe wears the ways it walks (fading slowly), ready for trails and roads in step 3.
- **Views:** each settlement's card shows what is dear and cheap there and its trade this year and partners; the Peoples tab shows caravans on the road, the busiest routes, and the goods whose prices differ most between markets (cheapest and dearest where); the map shows routes and caravans (hover a caravan to see its goods).

**Built (Phase 7, step 3): the travel network.**
- **Trails** form on their own where people, herds and caravans walk often (every caravan and moving tribe wears the ways it uses; wear fades about 15% a year), and grow over when no one walks them. Free; travel on them is 1.25× as fast.
- **Built ways** need know-how, resources and upkeep, as agreed. A tier can be built only by a settlement that knows its technology (from the Library's tree), and costs resources per mile; each year the settlement that built it pays upkeep (5% of the building cost), or every way it keeps falls back a tier (to a trail, if still walked).
  - **Cart track:** *The wheel*; wood. 1.5× as fast.
  - **Paved road:** *Paved roads*; stone. 2× as fast.
  - **Railway:** *Railways and trains* (iron, wood and stone) or *Mana rail* (mana crystals and stone). 6× as fast. Where the whole way between two settlements is railway, caravans run as **trains**: ten times the load, burning coal each run.
  - Knowing *The wheel* or *Wagons and caravans* lets caravans carry half as much again.
- **Where they are built:** along busy trade routes (two or more trips a year), a few stretches a year from each end that can, toward the other. Builders keep back next year's materials and upkeep rather than trade them away.
- **Faster travel** on ways speeds tribes and caravans, and so lets caravans reach further (up to about 25 days on the road) and makes trade cheaper.
- **Who knows what:** every people knows the Library's starting technologies; until Phase 8 spreads technology by itself, a settlement can be given one by hand (its card in the Peoples tab).
- **Bridges** wait for nations (Phase 9), as agreed.
- **Views:** the map draws trails (dashed), cart tracks, paved roads and railways (with sleepers), and trains; each settlement's card shows what it can build, each tier's technology, cost per mile and upkeep, the ways it keeps and their yearly upkeep, and what it knows.

**Phase 7 is complete.**

### 8.8 Tree settlements
- **At the base:** a settlement can form around the foot of the tree, on the surface.
- **Inside:** some species are naturally hollow, and settlements can be built inside them.
- **The crown:** a few great limbs stretch out like a spider-shaped island. The limbs act as land: settlements can be built along them. The core, where the limbs join, is where a city forms.
- **No mining.** The bark isn't harvested: it is used to grow special plants that only grow in the environments these trees create.
- **Hunting** from the trees is only for avian races, since they have to fly down to hunt.
- Layers and views need another look to fit the tree crowns (see section 9).

### 8.9 Underdark
- You shape the tunnels and caverns as you see fit.
- Races that live there, or want to dig down, then dig their own tunnels and can travel them. These tunnels are permanent.
- A territory-claim system like the surface one, driven by digging.
- Races dig in their own ways. For example, a spider race slowly mines at random, bringing resources up.

### 8.10 Travel
- **Mountain zones** decide travel and settling (see 6.2a). Low ground is slow; high mountains can't be crossed except by roads, passes or specially able races (such as the goat-like race), who can also settle there. Other races must use roads to cross mountain lands.
- **Canyons and ravines** block travel except at openings and bridges (see 6.6).
- **Roads and bridges** come in grades; higher grades are better.
  - The lowest-grade roads form on their own from people passing along a route.
  - Nations build better roads and bridges when they need them.
  - Better roads and bridges last longer, are preferred by travellers, and bring more travel and trade.
- **Travel tunnels:** some races prefer to travel by shallow tunnels just under the surface, which they use like roads. These are separate from the Underdark.
- One travel network across all layers: roads and paths, rivers, sea lanes, travel tunnels, Underdark tunnels, vines, and flight routes. Flying races reach the sky layers; airships come later with technology.

### 8.11 Mana in the simulation
- The initial mana channels and certain structures influence each other.
- Cities with a large mana drain attract world tree roots (when that system is used) and form ley line connections.

### 8.12 Names
- Each culture has its own naming style (its own sounds and word parts).
- Places are named by cultures as they claim or conquer them, and can be renamed. Every name a place has had is recorded in its history.
- You can rename anything.
- Labels are sized and styled by importance (see 8A).
- How land and water are divided: see 8.13.

### 8.13 Continents, seas and regions
**Continents and islands** (automatic, with your override)
- A landmass above a size threshold is a continent; smaller ones are islands. Clusters of islands form archipelagos.
- You can override: draw a split line to make one landmass two continents (like Europe and Asia), or merge them.

**Seas**
- **Oceans:** the big open waters between continents.
- **Seas:** split off automatically at narrow points (straits, gaps between landmasses), or where water is mostly surrounded by land (inland and enclosed seas).
- **Bays and gulfs:** deep inlets of a coast.
- A **Sea tool** draws boundaries and splits or merges waters.
- Named by the cultures along their shores or sailing on them.

**Both kinds of region**
- **Natural regions (geography):** the land is split automatically along natural lines: mountain crests, major rivers, coastlines, and changes of climate or ground cover. Each gets a kind (Highlands, Steppe, Forest, Marshes, Desert and so on) and is named when a culture first settles or claims it. A **Region tool** redraws their borders.
- **Built (Phase 4):** worked out with the climate, on its points. *Landmasses:* connected land; at least the "Smallest continent" size (default 1 million sq mi) is a continent, smaller is an island; three or more islands within a short sail are an archipelago. *Waters:* a watershed on distance from land, split where a passage is narrow for the smaller water (under half its open width); water meeting at the map's edge carries on past it. At least 3 million sq mi (or open water reaching the map's edge) is an ocean, the rest seas; water mostly ringed by land (rays reaching land in about 60% of directions) is a gulf (over about 46,000 sq mi) or a bay. *Natural regions:* land of one kind (Mountains, Highlands, Icefield, Tundra, Taiga, Forest, Jungle, Savanna, Plains, Steppe, Scrubland, Desert, from height, zone and ground cover), parted by big rivers and Divide lines, small specks joined to their neighbours, large stretches cut into about region-sized pieces with wandering borders (Region size, default 250 miles). *Mountains first:* height decides before climate (snowcapped peaks are Mountains, Icefield is only ice on low ground); mountains and highlands are never smoothed away or folded into lowland regions, and a range stays one region however long, so it carries one name. *Lakes and rivers:* named from what is painted (touching lake strokes are one lake; each river stroke is one river), lake pins snap into the lake and river pins onto the river; named rivers are lettered along their course, unnamed rivers are left unlabelled. *Tools (Geography tab):* Divide (cut), Join (make one), Name (pins that name what lies under them, so names stay with the land; continents, islands, archipelagos, oceans, seas, gulfs, bays, ranges, regions, lakes and rivers). Named places are labelled before unnamed ones and keep readable lettering whenever they can be seen. *Map:* labels sized by importance (continents and oceans grandest), unnamed places shown by kind in plainer lettering, a Labels choice and a Geography map in the View panel; the readout and climate report name places.
- **Provinces:** see 8.6a. They are made by the province generator from the natural regions, the relief and the waters, and nest inside the natural regions.

---

## 8A. Map look

- Styles as before: satellite (realistic) and paper (drawn).
- Labels look like fantasy map labels. The more important the name, the larger and more artistic the lettering: regions and nations get the grandest designs.

## 10. Build order (decided)

**A rewrite over the current sim:** the new version replaces the current code (the old version stays in the git history).

**Order, by dependency** (each layer only builds on what's already solid; each phase ends with something to open and try, approved before the next):

| Phase | What gets built | Why here |
|---|---|---|
| 0. Foundations | World model with no tiles (real distances; flat and globe both planned into the coordinates from the start), world settings, layers, save/load, start screen (Create world / Continue sim), canvas expanding | Everything else sits on it; the globe must be possible from day one even though it's built last |
| 1. Land & painting | Land & Sea, painted feature brushes (mountains with zones, hills, plateaus, cliffs, canyons, forests...), satellite and paper looks | Where the old version failed; everything visible depends on it |
| 2. Water | River point mode, joining rivers, lakes, waterfalls on the surface | Needs painted features to route through |
| 3. Climate | Rain Shadow Pen, summer/winter climate, climate crystals, automatic ground cover | Needs land, features and water |
| 4. Geography | Continents, seas, natural regions, tools, labels (naming styles arrive with cultures) | Needs land and climate |
| 5. Data creators | Resource maker, species/race and beast creator (roster loaded), traits, then tech editor, culture, government and faith/god creators | The simulation reads all of these |
| 6. First peoples | Time controls, clans and tribes claiming land by walking, migration, hunting, beast densities | First living layer |
| 7. Settlements, economy, travel | Settling, units-based economy, markets, trade, roads and bridges | Needs peoples |
| 8. Culture & technology | Traditions, learned behaviours, tech tree, spread and loss | Needs settlements to hold and spread them |
| 9. Governments, politics, religion | Governments, factions, diplomacy, royal families, spies, faiths, gods | Needs nations |
| 10. War | Armies, phased battles, sieges, occupation, reports | Needs governments and economy |
| 11. Mana & rifts | Ley lines, world tree roots, rifts, monster tides and hordes | Needs war and politics to respond |
| 12. Other layers | Underdark, canopy and giant tree cities, sky islands, vines, waterfalls between layers | Extends a working surface world |
| 13. Globe | 3D globe, flat and globe views side by side | Coordinates already support it |

**Ocean currents are placed by hand** (the Ocean current brush in the Climate tab): major currents for the ocean-wide gyres, equatorial and polar currents, and thinner secondary currents running in and out of bays and shallow seas to set the water temperature there. Each is warm, cold or neutral; warm and cold ones warm or cool the water and coasts near them (secondary ones reach less far), and the climate follows. Nothing is placed automatically. The brush's panel shows the rules below as a guide to which way currents run at each latitude.

**Ocean current rules (agreed with the designer; the guide shown with the brush).** Mirrored for the southern hemisphere. Latitudes are Earth's (24-hour day); they move with the wind-cell edges on other worlds.

- *Around the ITCZ (all neutral, black; at sea only)*
  1. The countercurrent runs west to east exactly on the ITCZ line, following its curve in both seasons. (Where the ITCZ swings far over a continent, the currents' line stays within about 8° of the equator, so they don't cross to the far side.)
  2. Two equatorial currents run east to west, exactly 5° north and 5° south of the countercurrent.
  3. At an ocean's west end each equatorial current turns poleward as a warm current, and part turns back into the countercurrent; at the east end the countercurrent splits into the two westward currents.
- *Hitting land*
  4. A current that hits land splits: warm toward the pole, cold toward the equator, wherever each has room. A current follows a coast only while the coast runs roughly along its path (within about 26° of straight toward the pole or equator); where the land bends away more than that, it carries straight on, and currents never cross. A current just meeting land from the open sea may first follow the coast round a shoulder (by the land's east side) for up to about 6° before this applies.
- *Warm currents going poleward*
  5. At about 40° they start heading east if there's open sea, arcing slowly up to about 50° if the sea is wide enough.
  6. A warm current also branches off the westward equatorial current to reach a landmass sitting poleward of it, even one whose peak is close to it, curving out of the westward current, going round by the land's east side and running along that east coast to about 40°.
- *Cold currents going toward the equator*
  7. A cold current coming down toward a warm current that turns east at about 40° goes on past 50° to meet it there, and merges into it.
  8. With no warm current to meet, they turn east at about 50°.
  9. Cold currents heading for the equator carry on past the end of the coast, across open sea, until they join the westward equatorial current.
- *Polar currents*
  10. The polar current runs east to west (neutral) at about 70°.
  11. A warm current reaching the polar current takes the polar current's place and flows west there, still warm; the polar current moves about 5° further poleward alongside it, so the two never cross.
  12. When that warm current hits land it turns cold and runs toward the equator without splitting, meeting the warm current coming up the coast at about 40–50°, and they turn east.
  13. As the polar current passes a landmass whose poleward end lies between about 45° and 70°, a cold current curves out of the polar current and runs up to and along that land's east coast toward the equator, meeting the warm current at about 40–50°.
- *Open sea*
  14. In open sea nothing forces a sharp turn: currents turn in wide arcs (a warm current leaving a coast to join the polar current arcs round into it). Along a coast the land can turn them sharply.
  15. How steeply a current crossing open sea moves toward the pole or equator is a setting (Climate fine-tuning, "Current slope in open sea", Earth about 155 miles per degree).
- *Learned from hand-drawn teaching maps (maps 1–3)*
  16. A landmass lying between the 40–50° crossing and the equator (one the crossing passes poleward of) still gets cold water: a cold current branches off the crossing, heads for the land's west coast (or the west edge of its shallow shelf) and runs along it to the westward equatorial current. Nearby lands share one such current, and a land that only just pokes past the equatorial current, which already runs along it, gets none.
  17. A small neutral current runs west round the end of a landmass, from the warm current on its east side to the cold current on its west side: a mini gyre carrying water from the warm current to the cooler one. It only forms where both currents are there.
  18. A current following a coast that still runs on eastward stays warm while it's poleward of about 40°; where the coast takes it toward the equator past that it turns cold, then keeps following the coast the way it has settled into.
  19. A crossing that meets a coast running on roughly east (a land's equator-side coast) follows it instead of splitting; a warm branch still goes poleward up the land's west coast.
  20. Bays: the crossing dips into a bay along its east side (warm), runs along the far shore, and comes out along the west side as cold water (from rules 4 and 11–12).
  21. An equatorial current meeting a tropical landmass (a small one, or one whose coast falls away westward) runs round its poleward side along the coast instead of stopping. Where that land reaches on past the current's line and open sea lies poleward, a warm current still leaves there toward the pole. An equatorial current reaching an ocean's west end always turns poleward there (rule 3), even one that began as a cold current.
  - Arcs from 40° to 50° stay as rule 5: they only reach 50° where the sea is wide enough.
- Off the map's edges counts as open ocean, so currents can run off a "lead nowhere" edge.

**ITCZ over land (clarified after testing):** land width decides how far the belt tries to go, but in each place it stops about 1.5° beyond the land's furthest reach toward the pole, and the hemisphere-imbalance shift never pushes it past the tilt line (only high plateaus overshoot).

**Phase 3 (done).** Ocean currents, winds, high-pressure zones and (optionally) the ITCZ are placed by hand for each season; the climate, zones and automatic ground cover follow from them. Left to revisit: the Rain Shadow Pen sets a height along its line but doesn't yet make an escarpment one-sided; lakes and rivers now shape what grows by them (built): river banks and floodplains green by climate (strong in dry lands, hardly at all where it is already wet, fingers of taiga into the tundra), wider on flat ground and for bigger rivers; marsh on warm, low floodplains and in big rivers' deltas (green farmland in a desert delta); reeds round lakes, and a salt ring with milky water round a lake no river drains in dry country. Big lakes feed moisture to the air crossing them (more rain and snow downwind, none when frozen) and soften the seasons within about 150 km. Zones are unchanged by rivers; the extra fertility goes to the simulation later.

## 11. Still to design (details, when their phase comes)

- Steam and mana tech in depth: the top of the tech tree, and fuel for both.
- Missing species stats (new avian and insect races, Taluty size, fighting ages, lifespans, affinities); Nova, Zatatari and Oni later.
- The author's faiths and gods, entered with the faith creator.
- Exact severity degrees for each culture tradition.

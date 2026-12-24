type Specimen = {
  name: string; scientific: string; family: string; asset: string;
  habit: string; habitat: string; foliage: string; reproductive: string;
  season: string; occurrence: string; detail: string; source: string;
  localSource?: string;
};

export const species: readonly Specimen[] = [
  {
    name: 'Sugarbush', scientific: 'Protea repens', family: 'Proteaceae', asset: 'sugarbush',
    habit: 'Upright, much-branched shrub, typically about 2.5 m tall.',
    habitat: 'Fynbos on mountain slopes and flats.',
    foliage: 'Smooth, narrow, leathery leaves remain on the shrub through the dry season.',
    reproductive: 'An oblong head of small flowers is enclosed by cream to deep-red bracts.',
    season: 'Flowering varies between populations. Old heads persist on some branches.',
    occurrence: 'Documented in Jonkershoek by an herbarium specimen.',
    detail: 'Leathery leaves stay green through dry spells. Coloured bracts enclose a head of many small flowers.',
    source: 'https://pza.sanbi.org/protea-repens',
    localSource: 'https://biodiversityadvisor.sanbi.org/occurrence/detail?barcodeId=NBG0229550-0&botanicalrecordid=10BA7941-5C01-4252-BDF1-8C888DCCDBFD&id=3fa3f5ff-3c8a-41f3-b8db-01db98f695fb&index=bodatsa',
  },
  {
    name: 'Plukenet’s heath', scientific: 'Erica plukenetii', family: 'Ericaceae', asset: 'heath',
    habit: 'Upright shrub, commonly up to about 0.9 m. Some forms reach 2 m.',
    habitat: 'Mountain slopes across much of the Cape Floristic Region.',
    foliage: 'Long, narrow leaves curve upward along the twigs.',
    reproductive: 'Pendulous tubular flowers cluster on the shoots, with protruding stamens.',
    season: 'Flowering can be sporadic through the year. The spring flush shown here is illustrative.',
    occurrence: 'Here it represents regional mountain heaths. Local occurrence was unverified for this view.',
    detail: 'Needle-like leaves and hanging tubes give this heath its fine silhouette. A regional exemplar for mountain fynbos.',
    source: 'https://pza.sanbi.org/erica-plukenetii',
  },
  {
    name: 'Horsetail restio', scientific: 'Elegia capensis', family: 'Restionaceae', asset: 'restio',
    habit: 'Evergreen, rhizomatous restio with jointed culms that can reach 3 m.',
    habitat: 'Seeps, wet slopes and riparian fynbos.',
    foliage: 'Green branch whorls emerge at nodes. Reduced leaves form sheaths around the culms.',
    reproductive: 'Small flowers are borne near the tips, with separate male and female plants.',
    season: 'Young culms carry fresh sheaths while older, brown stems can persist in the clump.',
    occurrence: 'Documented in Jonkershoek riparian fynbos and the Swartboskloof seeps.',
    detail: 'Whorls of fine green branches rise from jointed culms. Look for clumps in damp gullies and along watercourses.',
    source: 'https://pza.sanbi.org/elegia-capensis',
    localSource: 'https://www.wrc.org.za/wp-content/uploads/mdocs/1319%20web.pdf#page=93',
  },
];

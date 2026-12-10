// Road centre coordinates in the original map, uniformly scaled to 362px wide.
const villageRoad = [[124,940],[89,880],[125,820],[200,760],[219,700],[173,640],
  [100,580],[45,520],[87,460],[232,400],[271,345],[224,300]];
const iceRoad = [
  [56.5, 733.5], [114.07, 671.41], [195.56, 631.55], [245.92, 560.9],
  [187.39, 494.93], [103.23, 456.03], [82.55, 396.39], [159.67, 348.8],
  [237.75, 303.94], [212.54, 229.48], [127.49, 195.63], [46.15, 157.25],
  [99.78, 97.37], [182.44, 60.2], [188.33, -8.67], [109, -54],
];
// Keep endpoints and level counts; intermediate centres come from equal road distances.
const villageLayout = WinterMapLayout.distribute(villageRoad, 12);
const iceLayout = WinterMapLayout.distribute(iceRoad, 16);
const village = villageLayout.points;
const ice = iceLayout.points;
const villageTop = 1086;
const villageHeight = 2172 * 362 / 724;
document.documentElement.style.setProperty('--village-map-height', villageHeight + 'px');
window.WinterMapPreview = {
  points: [
    ...village.map(([x, y]) => [x - 31, y + villageTop - 246.5]),
    ...ice,
  ],
  roadLayouts: {village: villageLayout, ice: iceLayout},
  locations: {village:{height:villageHeight,offset:villageTop},ice:{height:1086,offset:0}},
  progressKey: 'game2.locations-preview.v1.28',
  assets: {
    'map-details': 'assets/levels/ice-map.webp',
    'map-bottom': 'assets/levels/village-clean-dec10.webp',
  },
};

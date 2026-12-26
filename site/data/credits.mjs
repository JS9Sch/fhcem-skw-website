// Uiverse Galaxy components adapted for this site (MIT), and where each is used. /credits/ links to
// the two lists made from this file: assets/UIVERSE-LICENSE.txt and assets/SLIDE-PHOTOS.txt.
const UIVERSE = {
  'nathAd17/heavy-warthog-57': 'arrow of the main buttons',
  'satyamchaudharydev/slippery-parrot-22': 'search boxes',
  'WhiteNervosa/wicked-deer-90': 'roll call: present, away, absent',
  'Alaner-xs/white-parrot-57': 'tick boxes for songs',
  'Yaya12085/rude-mouse-79': 'categories on 聚會時間',
  'alexruix/slippery-snail-18': 'text boxes with a floating label',
  'AqFox/silent-quail-21': 'waiting circle',
  'Pradeepsaranbishnoi/heavy-dragonfly-92': 'sliding choice',
  'Yaya12085/silent-liger-85': 'ticked tiles',
  'Galahhad/modern-quail-75': 'switches',
  'zanina-yassine/warm-bulldog-97': 'plus and minus',
  'escannord/good-insect-28': 'file drop',
  'andrew-demchenk0/tasty-yak-79': 'download button',
  'zanina-yassine/serious-lizard-22': 'work lists',
  'kennyotsu/short-ape-5': 'message: done',
  'kennyotsu/wise-rattlesnake-92': 'message: what to correct',
  'kennyotsu/fast-emu-70': 'message: reminder',
  'Yaya12085/grumpy-fox-39': 'question before something happens',
  'dylanharriscameron/ancient-falcon-18': 'upload progress',
  'adamgiebl/smart-moth-68': 'send button of 寫信給我們',
  'Galahhad/kind-cheetah-52': 'copy buttons',
  '3bdel3ziz-T/angry-grasshopper-50': 'menu button on phones',
  'vinodjangid07/afraid-falcon-17': 'back to the top',
  'arshshaikh06/purple-sheep-4': 'grey lines while a member page is loading',
};
export const uiverseLicence = () => `MIT License

Copyright (c) 2023 Uiverse.io

Components from https://github.com/uiverse-io/galaxy adapted for this website
(colours, fonts, keyboard and screen-reader support, reduced motion):
${Object.keys(UIVERSE).map(id => `- ${id}  https://uiverse.io/${id}`).join('\n')}
Each component is copyright its author and provided under the MIT License below.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

// The photos offered as 背景 in 詩歌簡報 (public/assets/slides/<id>.jpg; names and groups: PHOTOS in public/assets/slides-core.js).
// All CC0 1.0: on Unsplash before 5 June 2017, when its licence changed, and kept on Wikimedia Commons, where each file's page states the licence.
export const SLIDE_PHOTOS = [
  { id: 'starry-morning', title: "Starry Morning", by: "Jeremy Bishop", url: "https://commons.wikimedia.org/wiki/File:Starry_Morning_(Unsplash).jpg" },
  { id: 'blue-sky', title: "Sun above clouds", by: "Anton Gudkov", url: "https://commons.wikimedia.org/wiki/File:Sun_above_clouds_(Unsplash).jpg" },
  { id: 'above-clouds', title: "Summer above the clouds", by: "Liane Metzler", url: "https://commons.wikimedia.org/wiki/File:Summer_above_the_clouds_(Unsplash).jpg" },
  { id: 'sea-of-clouds', title: "Clouds above ocean drone view", by: "Ben Duchac", url: "https://commons.wikimedia.org/wiki/File:Clouds_above_ocean_drone_view_(Unsplash).jpg" },
  { id: 'light-in-clouds', title: "A Taste of Heaven", by: "Christopher McGurn", url: "https://commons.wikimedia.org/wiki/File:A_Taste_of_Heaven_(Unsplash).jpg" },
  { id: 'milky-way', title: "Milky Way Silverthorne", by: "Nathan Anderson", url: "https://commons.wikimedia.org/wiki/File:Milky_Way_Silverthorne_(Unsplash).jpg" },
  { id: 'dusk', title: "Dudley Page Reserve, Dover Heights, Australia", by: "Ethan Ou", url: "https://commons.wikimedia.org/wiki/File:Dudley_Page_Reserve,_Dover_Heights,_Australia_(Unsplash).jpg" },
  { id: 'ridges', title: "Green mountain valley", by: "Sergei Akulich", url: "https://commons.wikimedia.org/wiki/File:Green_mountain_valley_(Unsplash).jpg" },
  { id: 'misty-valley', title: "Sunset over a misty valley", by: "Neven Krcmarek", url: "https://commons.wikimedia.org/wiki/File:Sunset_over_a_misty_valley_(Unsplash).jpg" },
  { id: 'peak', title: "Fog-shrouded mountain peak", by: "Slawek K", url: "https://commons.wikimedia.org/wiki/File:Fog-shrouded_mountain_peak_(Unsplash).jpg" },
  { id: 'snow', title: "Dramatic Alpine scenery", by: "Sam Ferrara", url: "https://commons.wikimedia.org/wiki/File:Dramatic_Alpine_scenery_(Unsplash).jpg" },
  { id: 'mountain-lake', title: "Boathouse on a mountain lake", by: "Luca Bravo", url: "https://commons.wikimedia.org/wiki/File:Boathouse_on_a_mountain_lake_(Unsplash).jpg" },
  { id: 'golden-sea', title: "Chasing the horizon", by: "Patrick Fore", url: "https://commons.wikimedia.org/wiki/File:Chasing_the_horizon.jpg" },
  { id: 'purple-water', title: "Tranquil red and pink sunset over water", by: "davide ragusa", url: "https://commons.wikimedia.org/wiki/File:Tranquil_red_and_pink_sunset_over_water._(Unsplash).jpg" },
  { id: 'waves', title: "Rolling wave crash", by: "Tim Marshall", url: "https://commons.wikimedia.org/wiki/File:Rolling_wave_crash_(Unsplash).jpg" },
  { id: 'ripples', title: "Blue water ripples", by: "Jonas Verstuyft", url: "https://commons.wikimedia.org/wiki/File:Blue_water_ripples_(Unsplash).jpg" },
  { id: 'tree', title: "Tree in green wheat field", by: "Johann Siemens", url: "https://commons.wikimedia.org/wiki/File:Tree_in_green_wheat_field_(Unsplash).jpg" },
  { id: 'field', title: "Into The Horizon", by: "Benjamin Davies", url: "https://commons.wikimedia.org/wiki/File:Into_The_Horizon_(Unsplash).jpg" },
  { id: 'wheat', title: "Grain Crop", by: "Markus Siemens", url: "https://commons.wikimedia.org/wiki/File:Grain_Crop_(Unsplash).jpg" },
  { id: 'daisies', title: "Daisy 1", by: "insung yoon", url: "https://commons.wikimedia.org/wiki/File:Daisy_1_(Unsplash).jpg" },
  { id: 'purple-flowers', title: "Lavender flower bed in the evening", by: "Daiga Ellaby", url: "https://commons.wikimedia.org/wiki/File:Lavender_flower_bed_in_the_evening_(Unsplash).jpg" },
  { id: 'sheep', title: "Sheep and lamb on hill", by: "Megan Johnston", url: "https://commons.wikimedia.org/wiki/File:Sheep_and_lamb_on_hill_(Unsplash).jpg" },
  { id: 'forest-light', title: "Sunlight Through The Trees", by: "Darren Bockman", url: "https://commons.wikimedia.org/wiki/File:Sunlight_Through_The_Trees_(Unsplash).jpg" },
  { id: 'autumn', title: "Sunrays in an autumn forest", by: "Ricardo Gomez Angel", url: "https://commons.wikimedia.org/wiki/File:Sunrays_in_an_autumn_forest_(Unsplash).jpg" },
  { id: 'pines', title: "Lush green pine forest", by: "Andrew Coelho", url: "https://commons.wikimedia.org/wiki/File:Lush_green_pine_forest_(Unsplash).jpg" },
  { id: 'cross-clouds', title: "A silhouette of a cross at sunrise by Aaron Burden", by: "Aaron Burden", url: "https://commons.wikimedia.org/wiki/File:A_silhouette_of_a_cross_at_sunrise_by_Aaron_Burden_(Unsplash).jpg" },
  { id: 'cross-mist', title: "Cross Through The Clouds", by: "Jacob Meyer", url: "https://commons.wikimedia.org/wiki/File:Cross_Through_The_Clouds_(Unsplash).jpg" },
  { id: 'cross-night', title: "Light in the night", by: "Jametlene Reskp", url: "https://commons.wikimedia.org/wiki/File:Light_in_the_night_(Unsplash).jpg" },
  { id: 'bible', title: "Bible", by: "John-Mark Kuznietsov", url: "https://commons.wikimedia.org/wiki/File:Bible_(Unsplash).jpg" },
  { id: 'lake-church', title: "The Little White Church", by: "Peter Lewis", url: "https://commons.wikimedia.org/wiki/File:The_Little_White_Church_(Unsplash).jpg" },
  { id: 'candle', title: "Candle 1", by: "David Monje", url: "https://commons.wikimedia.org/wiki/File:Candle_1_(Unsplash).jpg" },
  { id: 'worship', title: "2-42 Community Church, Brighton worship service", by: "Bill Hamway", url: "https://commons.wikimedia.org/wiki/File:2-42_Community_Church,_Brighton_worship_service_(Unsplash).jpg" },
  { id: 'nativity', title: "The Nativity", by: "Gareth Harper", url: "https://commons.wikimedia.org/wiki/File:The_Nativity_(Unsplash).jpg" },
  { id: 'lights', title: "Christmas Lights Bokeh Effect", by: "thr3 eyes", url: "https://commons.wikimedia.org/wiki/File:Christmas_Lights_Bokeh_Effect_(Unsplash).jpg" },
];
export const slidePhotos = () => `Background photos of 詩歌簡報. First published on Unsplash under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/) and kept on Wikimedia Commons.
Cropped to 16:9; "${SLIDE_PHOTOS.find(p => p.id === 'cross-clouds').title}" is also mirrored.

${SLIDE_PHOTOS.map(p => `- ${p.title}, ${p.by}\n  ${p.url}`).join('\n')}
`;

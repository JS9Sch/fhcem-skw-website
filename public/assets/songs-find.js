// 詩歌庫: finding songs by name. The page of 詩歌庫 has the whole list, so it finds names itself, at
// once and without the server (window.songsFind in /members/app.js); it asks the server only which
// songs have the words in their 歌詞. The API and the tests use the same rules (src/songs-core.js).
globalThis.songsFind = (() => {
// Leading catalogue numbers and punctuation are not part of the name: "0002 我心所慕" → "我心所慕".
const LEADING = /^[\s\p{P}\p{S}\d０-９]+/u, GAPS = /[\s\p{P}\p{S}]+/gu;
const stripLeading = s => String(s ?? '').normalize('NFKC').replace(LEADING, '').trim();
// Search form: NFKC (full-width → half-width), lower case, no spaces / punctuation / symbols.
const searchForm = s => stripLeading(s).toLowerCase().replace(GAPS, '');
// What a search looks at in a song: its titles and its tags. The song list keeps them ready-made.
const searchWords = song => [[song.title_zh, song.title_en].map(searchForm).filter(Boolean), (song.tags || []).map(searchForm)];
// Exact name first, then names that start with the query, then names containing it.
function rank([titles, tags], q) {
  let best = 9;
  for (const f of titles) {
    if (f === q) best = Math.min(best, 0);
    else if (f.startsWith(q)) best = Math.min(best, 1);
    else if (f.includes(q)) best = Math.min(best, 2);
  }
  // A tag that matches (「其他」, 「只有鼓譜」) puts the song after every title match.
  return best === 9 && tags.some(t => t.includes(q)) ? 3 : best;
}
// The search on the ready-made words of a list already in order: the places of the songs found.
function findPlaces(words, query) {
  const q = searchForm(query), found = [];
  words.forEach((w, i) => { const r = rank(w, q); if (r < 9) found.push([r, i]); });
  return found.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
}
// 歌詞 are searched for two characters or more.
const asksWords = query => !!searchForm(query) && String(query).normalize('NFKC').replace(GAPS, '').length > 1;
// What the page shows for a search: the names found and then, in the order of the list, the songs
// whose 歌詞 have the words (their ids come from the server; none yet while it is being asked).
function find(songs, words, query, ids = []) {
  if (!searchForm(query)) return songs;
  const places = findPlaces(words, query), names = new Set(places), has = new Set(ids);
  return [...places.map(i => songs[i]), ...songs.filter((s, i) => has.has(s.id) && !names.has(i)).map(s => ({ ...s, by_lyrics: true }))];
}
return { stripLeading, searchForm, searchWords, rank, findPlaces, asksWords, find };
})();

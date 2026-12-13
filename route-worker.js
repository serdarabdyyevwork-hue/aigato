// Walking routes off the main thread: decoding map tiles and the street search take ~1 s on a phone,
// which froze the screen. Same code as on the main thread (walk.js), so the result is the same.
// In: {id, a, b, easy, night, src: Blob of the saved map | URL of the online map, elev?: heights grid (sent once)}.
// Out: {id, r: route or null} or {id, err}.
importScripts('lib/pmtiles.js', 'walk.js');
var tiles = null, tilesOf = null, ELEV = null;
function getTile(z, x, y) { return tiles.getZxy(z, x, y).then(function (r) { return r ? r.data : null; }); }
function elev(lng, lat) { return RotaWalk.elevAt(ELEV, lng, lat); }
onmessage = function (e) {
  var m = e.data;
  if (m.elev) ELEV = m.elev;
  if (tilesOf !== m.src) {
    tilesOf = m.src;
    tiles = new pmtiles.PMTiles(typeof m.src === 'string' ? m.src : new pmtiles.FileSource(new File([m.src], 'istanbul.pmtiles')));
  }
  RotaWalk.route(getTile, m.a, m.b, { easy: m.easy, night: m.night, elev: ELEV ? elev : null })
    .then(function (r) { postMessage({ id: m.id, r: r }); }, function (err) { postMessage({ id: m.id, err: String(err) }); });
};

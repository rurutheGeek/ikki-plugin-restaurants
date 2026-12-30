const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const file = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const plugin = JSON.parse(file("plugin.json"));

// server.js with the part of ikki that it uses
function load(lang, answer) {
  let source;
  const asked = [];
  const ikki = {
    lang,
    source: (id, x) => { assert.equal(id, plugin.sources[0].id); source = x; },
    async json(address) {
      const url = new URL(address);
      assert.ok(plugin.hosts.includes(url.host), `${url.host} is not in hosts`);
      asked.push(url);
      const r = await answer(url);
      if (!r.ok) throw Object.assign(new Error(String(r.status)), { status: r.status });
      return r.json();
    },
  };
  new Function("ikki", file("server.js"))(ikki);
  return { ...source, asked };
}

const shop = (id, properties) => ({ type: "Feature", properties: { osm_type: "N", osm_id: id, countrycode: "JP", ...properties } });
const ichiran = shop(1, { name: "一蘭", housenumber: "7", street: "13", locality: "宇田川町", district: "渋谷区", city: "東京都" });
const saizeriya = shop(2, { name: "サイゼリヤ", street: "一番街", locality: "西新宿一丁目", district: "新宿区", city: "東京都" });
const starbucks = shop(3, { name: "スターバックス", housenumber: "1", street: "1", locality: "南1条西27丁目", district: "中央区", city: "札幌市", state: "北海道" });
const joes = shop(4, { name: "Joe's", housenumber: "7", street: "Carmine Street", city: "New York", state: "New York", postcode: "10014", countrycode: "US" });
const tags = {
  1: { amenity: "restaurant", name: "一蘭", branch: "渋谷店", cuisine: "ramen;noodles", opening_hours: "Mo-Fr 10:00-22:00; PH off", phone: "+81 3-1234-5678", website: "ichiran.com" },
  2: { amenity: "restaurant", name: "サイゼリヤ", cuisine: "italian", "addr:province": "東京都", "addr:city": "新宿区", "addr:neighbourhood": "西新宿一丁目", "addr:block_number": "12", "addr:housenumber": "8" },
  3: { amenity: "cafe", name: "スターバックス" },
  4: { amenity: "restaurant", name: "Joe's", cuisine: "pizza", phone: "+1 212 555 0100", opening_hours: "24/7" },
};
const world = (url) => {
  if (url.host === "overpass-api.de") {
    const [, id] = /node\((\d+)\)/.exec(url.searchParams.get("data")) || [];
    return Response.json({ elements: tags[id] ? [{ type: "node", id: Number(id), lat: 1, lon: Number(id), tags: tags[id] }] : [] });
  }
  const all = [ichiran, saizeriya, starbucks, joes, ichiran, shop(5, {})];
  return Response.json({ features: url.pathname === "/reverse" ? all.filter((f) => String(f.properties.osm_id) === url.searchParams.get("lon")) : all });
};

test("a search shows where each place is, once", async () => {
  const osm = load("ja", world);
  const { items } = await osm.search({ query: "一蘭 渋谷" });
  assert.deepEqual(items, [
    { identifier: "node/1", title: "一蘭", note: "渋谷区宇田川町" },
    { identifier: "node/2", title: "サイゼリヤ", note: "新宿区西新宿一丁目" },
    { identifier: "node/3", title: "スターバックス", note: "札幌市中央区南1条西27丁目" },
    { identifier: "node/4", title: "Joe's", note: "New York" },
  ]);
  const q = osm.asked[0].searchParams;
  assert.equal(q.get("q"), "一蘭 渋谷");
  assert.ok(q.getAll("osm_tag").includes("amenity:cafe"));
});

test("what is known about a place", async () => {
  const osm = load("ja", world);
  assert.deepEqual(await osm.details({ identifier: "node/1" }), {
    title: "一蘭 渋谷店", description: "", source_url: "https://www.openstreetmap.org/node/1", genres: ["Ramen", "Noodle"],
    specifics: { fields: { area: "渋谷区", address: "東京都渋谷区宇田川町13-7", hours: "月-金 10:00-22:00、祝 休み", phone: "03-1234-5678", website: "https://ichiran.com" } },
  });
  assert.equal((await osm.details({ identifier: "node/2" })).specifics.fields.address, "東京都新宿区西新宿一丁目12-8");
  const cafe = await osm.details({ identifier: "node/3" });
  assert.deepEqual(cafe.genres, ["Cafe"]);
  assert.equal(cafe.specifics.fields.address, "北海道札幌市中央区南1条西27丁目1-1");
  const { fields } = (await load("en", world).details({ identifier: "node/4" })).specifics;
  assert.deepEqual(fields, { area: "New York", address: "Carmine Street 7, 10014 New York, New York", hours: "24/7", phone: "+1 212 555 0100", website: "" });
});

test("a place that was just found needs one question", async () => {
  const osm = load("ja", world);
  await osm.search({ query: "x" });
  await osm.details({ identifier: "node/1" });
  assert.equal(osm.asked.length, 2);
});

test("without Photon the address is missing, not the place", async () => {
  const osm = load("ja", (url) => (url.host === "overpass-api.de" ? world(url) : new Response("", { status: 503 })));
  assert.equal((await osm.details({ identifier: "node/3" })).title, "スターバックス");
});

test("what is not there", async () => {
  const osm = load("ja", world);
  assert.equal(await osm.details({ identifier: "node/99" }), null);
  assert.equal(await osm.details({ identifier: "node/1);out;" }), null);
  assert.equal(osm.asked.length, 1);
});

test("every field and genre of server.js is in plugin.json", async () => {
  const [lot] = plugin.lots, names = lot.genres.map((g) => g.en);
  const { specifics } = await load("ja", world).details({ identifier: "node/1" });
  assert.deepEqual(Object.keys(specifics.fields), lot.fields.map((f) => f.name));
  const code = file("server.js");
  for (const list of ["BY_TYPE", "CUISINES"]) {
    const all = new Function(`return ${new RegExp(`const ${list} = (\\{[^}]*\\})`).exec(code)[1]}`)();
    for (const g of Object.values(all)) assert.ok(names.includes(g), `${g} has no text`);
  }
});

test("the real services", { skip: !process.env.OSM_LIVE }, async () => {
  const osm = load("ja", (url) => fetch(url, { headers: { "User-Agent": "ikki-plugin-restaurants test" } }));
  const { items } = await osm.search({ query: "一蘭 渋谷" });
  const x = await osm.details({ identifier: items.find((i) => i.title.startsWith("一蘭")).identifier });
  console.log(items.slice(0, 5), x);
  assert.match(x.specifics.fields.address, /^東京都渋谷区/);
});

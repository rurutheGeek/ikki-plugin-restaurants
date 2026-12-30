// Restaurants, cafes and bars of OpenStreetMap: Photon finds them by name and
// place, Overpass has what OpenStreetMap knows about one.

const PHOTON = "https://photon.komoot.io", OVERPASS = "https://overpass-api.de/api/interpreter";
const PLACES = {
  amenity: ["restaurant", "cafe", "fast_food", "bar", "pub", "biergarten", "food_court", "ice_cream"],
  shop: ["bakery", "pastry", "confectionery", "ice_cream", "coffee", "tea"],
};
const TYPES = { N: "node", W: "way", R: "relation" };
// what a place without a cuisine is
const BY_TYPE = { cafe: "Cafe", fast_food: "Fast food", bar: "Bar", pub: "Pub", biergarten: "Pub", food_court: "Food court", ice_cream: "Ice cream",
  bakery: "Bakery", pastry: "Sweets", confectionery: "Sweets", coffee: "Coffee shop", tea: "Tea" };
const CUISINES = { noodles: "Noodle", ramen_noodle: "Ramen", beef_bowl: "Gyudon", bbq: "Barbecue", steak: "Steak house", fried_chicken: "Chicken",
  shabu_shabu: "Shabu shabu", "shabu-shabu": "Shabu shabu", hotpot: "Hot pot", coffee: "Coffee shop", tapioca: "Bubble tea", fried_food: "Friture",
  doughnut: "Donut", family_restaurant: "Diner", tonkotsu: "Ramen", jiro: "Ramen", domburi: "Donburi", rice_bowl: "Donburi", tempra: "Tempura",
  italian_pizza: "Pizza", beef_steak: "Steak house", bar_and_grill: "Grill", black_tea: "Tea", "日本料理": "Japanese", "寿司": "Sushi", "ラーメン": "Ramen",
  "焼肉": "Yakiniku", "フランス料理": "French", "ベトナム料理": "Vietnamese" };

const found = new Map(); // what the last searches gave, for the page that is opened next

const photonLang = () => (["en", "de", "fr"].includes(ikki.lang) ? { lang: ikki.lang } : {});
const unique = (list) => list.filter((x, i) => x && list.indexOf(x) === i);
const idOf = (p) => `${TYPES[p.osm_type]}/${p.osm_id}`;

// Photon calls a ward the city at times and the prefecture the city at others.
function place(p) {
  if (p.countrycode !== "JP") {
    const street = [p.street, p.housenumber].filter(Boolean).join(" ");
    return { area: p.city || p.district || p.county || "", address: unique([street, [p.postcode, p.city].filter(Boolean).join(" "), p.state]).join(", "), pref: "" };
  }
  const local = /[都道府県]$/;
  const pref = p.state || (local.test(p.city || "") ? p.city : "");
  const area = unique([p.city, p.district]).filter((x) => x !== pref).join("");
  // the block is a number; a street with a name is no part of an address in Japan
  const block = /^[\d-]+$/.test(p.street || "") ? p.street : "";
  return { area: area || pref, address: pref + area + (p.locality || "") + [block, p.housenumber].filter(Boolean).join("-"), pref };
}

// The address as the tags have it, for the few places that have a whole one
// there. People fill them in differently: a part may repeat the one before, and
// the prefecture may be missing or written with the city.
const PREF = /^(東京都|北海道|京都府|大阪府|[^\s\d]{2,3}県)/;
function tagged(t, pref) {
  const full = t["addr:full"] || "";
  if (full && !(pref && /[A-Za-z]{3}/.test(full))) return full;
  if (!t["addr:neighbourhood"] && !t["addr:quarter"] || !t["addr:city"]) return "";
  let out = "";
  for (const key of ["province", "county", "city", "suburb", "quarter", "neighbourhood"]) {
    const part = (t[`addr:${key}`] || "").trim();
    if (!out.includes(part)) out = part.startsWith(out) ? part : out + part;
  }
  if (!PREF.test(out)) out = pref + out;
  if (!PREF.test(out) || /[A-Za-z\s]/.test(out)) return "";
  const block = t["addr:block_number"] || "", house = t["addr:housenumber"] || "";
  const number = block && house.startsWith(`${block}-`) ? house : [block, house].filter(Boolean).join("-");
  return out + (/\d$/.test(out) && /^\d/.test(number) ? "-" : "") + number;
}

const DAYS = { Mo: "月", Tu: "火", We: "水", Th: "木", Fr: "金", Sa: "土", Su: "日", PH: "祝" };
function hours(text) {
  if (!text || ikki.lang !== "ja") return text || "";
  return text.replace(/\bMo-Su\b/g, "毎日").replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAYS[d]).replace(/\b(off|closed)\b/gi, "休み").replace(/^24\/7$/, "24時間").replace(/\s*;\s*/g, "、");
}

function phone(text) {
  const one = (text || "").split(";")[0].trim();
  return ikki.lang === "ja" ? one.replace(/^(?:\+|00)81[\s-]*(?:\(0\)|0)?/, "0").replace(/\s+/g, "-") : one;
}

function genres(t) {
  const names = (t.cuisine || "").toLowerCase().split(/[;,]/).map((x) => x.trim().replace(/\s+/g, "_")).filter(Boolean)
    .map((x) => CUISINES[x] || x[0].toUpperCase() + x.slice(1).replace(/_/g, " "));
  const type = BY_TYPE[t.amenity] || BY_TYPE[t.shop];
  return unique(names.length ? names : [type]);
}

ikki.source("openstreetmap", {
  async search({ query }) {
    const q = new URLSearchParams({ q: query, limit: "40", ...photonLang() });
    for (const [key, values] of Object.entries(PLACES)) for (const v of values) q.append("osm_tag", `${key}:${v}`);
    const { features } = await ikki.json(`${PHOTON}/api/?${q}`);
    found.clear();
    const items = [];
    for (const f of features || []) {
      const p = f.properties, identifier = idOf(p);
      if (!p.name || found.has(identifier)) continue;
      found.set(identifier, p);
      const { area } = place(p);
      items.push({ identifier, title: p.name, note: area + (p.countrycode === "JP" ? p.locality || "" : "") });
    }
    return { items, total: items.length, has_next: false };
  },

  async details({ identifier }) {
    if (!/^(node|way|relation)\/\d+$/.test(identifier)) return null;
    const [type, id] = identifier.split("/");
    const data = `[out:json][timeout:15];${type}(${id});out tags center;`;
    const { elements } = await ikki.json(`${OVERPASS}?${new URLSearchParams({ data })}`);
    const x = (elements || [])[0], t = x && x.tags;
    if (!t || !t.name) return null;
    let p = found.get(identifier);
    if (!p) {
      const at = x.center || x;
      const near = await ikki.json(`${PHOTON}/reverse?${new URLSearchParams({ lat: at.lat, lon: at.lon, limit: "10", ...photonLang() })}`)
        .catch(() => ({})); // the rest is worth having without the address
      const list = (near.features || []).map((f) => f.properties);
      p = list.find((f) => idOf(f) === identifier) || (list[0] && { ...list[0], housenumber: "" }) || {};
    }
    const where = place(p);
    const site = t.website || t["contact:website"] || "";
    return {
      title: t.branch && !t.name.includes(t.branch) ? `${t.name} ${t.branch}` : t.name,
      description: t.description || "",
      source_url: `https://www.openstreetmap.org/${identifier}`,
      genres: genres(t),
      specifics: { fields: {
        area: where.area,
        address: tagged(t, where.pref) || where.address,
        hours: hours(t.opening_hours),
        phone: phone(t.phone || t["contact:phone"]),
        website: /^https?:\/\//.test(site) ? site : site && `https://${site}`,
      } },
    };
  },
});

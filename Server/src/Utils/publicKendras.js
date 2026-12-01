const { getCanonicalCentreKey } = require("./centreMatch");
const { SATHEE_KENDRAS } = require("./satheeKendras");

/**
 * Public details of each Kendra, for the summary other SATHEE websites show
 * (for example the Kendra map on the SATHEE IIT Kanpur website). Only the
 * Kendra itself: name, place and CSR partner. Nothing about any person.
 */
const KENDRA_INFO = {
  HCLRAJASTHAN: {
    id: "RJ-JU-01",
    name: "Kendriya Vidyalaya Khetri Nagar",
    district: "Jhunjhunu",
    state: "Rajasthan",
    partner: "Hindustan Copper Limited (HCL)",
  },
  HCLJHARKHAND: {
    id: "JH-EM-01",
    name: "HCL VTC SATHEE Kendra, Sohda",
    district: "East Singhbhum",
    state: "Jharkhand",
    partner: "Hindustan Copper Limited (HCL)",
  },
  HCLMADHYAPRADESH: {
    id: "MP-BT-01",
    name: "DAV School, Malanjkhand Township",
    district: "Balaghat",
    state: "Madhya Pradesh",
    partner: "Hindustan Copper Limited (HCL)",
  },
  SATHEEBARMER: {
    id: "RJ-BA-01",
    name: "Bharti Vidhya Mandir Sr. Sec. School, Shiv",
    district: "Barmer",
    state: "Rajasthan",
    partner: "Hero Future Energies",
  },
  ...Object.fromEntries(
    SATHEE_KENDRAS.map((k) => [
      getCanonicalCentreKey(k.name),
      { id: k.id, name: `SATHEE Kendra ${k.label}`, district: k.district, state: k.state, partner: "" },
    ])
  ),
};

/** "HCL UTTAR PRADESH" -> "Uttar Pradesh", for centres added later without details. */
const readableName = (centreName = "") =>
  String(centreName)
    .replace(/^\s*(HCL|SATHEE)\s+/i, "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
    .trim();

const STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

/** The state named in a centre's name, if any (for centres added later). */
const stateIn = (text = "") => {
  const key = String(text).toUpperCase().replace(/[^A-Z]/g, "");
  return STATES.find((s) => key.includes(s.toUpperCase().replace(/[^A-Z]/g, ""))) || "";
};

/**
 * One row per Kendra with its student count. `centres` are the portal's
 * centres; `studentCentres` is just the centre of each student (no other
 * student data is needed or used).
 */
const buildPublicKendras = (centres, studentCentres) => {
  const counts = new Map();
  for (const centre of studentCentres) {
    const key = getCanonicalCentreKey(centre ?? "");
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const seen = new Set();
  const kendras = [];
  for (const centre of centres) {
    const key = getCanonicalCentreKey(centre.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const info = KENDRA_INFO[key] || {
      id: "",
      name: readableName(centre.name),
      district: "",
      state: stateIn(centre.name),
      partner: "",
    };
    kendras.push({
      id: info.id,
      name: info.name,
      district: info.district,
      state: info.state,
      partner: info.partner,
      students: counts.get(key) || 0,
    });
  }
  return kendras;
};

module.exports = { KENDRA_INFO, buildPublicKendras };

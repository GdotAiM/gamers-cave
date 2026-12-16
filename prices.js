/*
 * GAMERS CAVE — single source for prices, points and contact details.
 * Edit values here only; the page rebuilds the price list, combos and membership from this file.
 * Source: owner's "Gaming Services, Pricing & Revenue Model" (Dec 2026).
 * Later: an admin page could load this data from a database instead.
 */
window.GC_DATA = {
  contact: {
    whatsapp: "27685330489",      // wa.me number (owner-confirmed)
    tel: "+27685330489",
    display: "068 533 0489"
  },

  stations: {
    playstationStations: 3,       // owner-confirmed: 3 PlayStation consoles / stations
    console: "PS4",               // confirmed from the store videos
    tvStations: 2,                // seen in the store videos
    racingSim: true
  },

  // cat: "quick" | "mission" | "racing" (used by the filter buttons)
  games: [
    { name: "Mortal Kombat",  price: 5,  points: 0.5, cat: "quick",   tag: "Fighting" },
    { name: "EA Sports FC 25", price: 7, points: 0.7, cat: "quick",   tag: "Football" },
    { name: "Tekken 7",       price: 5,  points: 0.5, cat: "quick",   tag: "Fighting", provisional: true },
    { name: "Call of Duty",   price: 20, points: 2,   cat: "quick",   tag: "Shooter", label: "Session" },
    { name: "Far Cry 6",      price: 20, points: 2,   cat: "mission", tag: "Story / adventure" },
    { name: "A Way Out",      price: 20, points: 2,   cat: "mission", tag: "Story / co-op adventure" },
    { name: "Uncharted",      price: 20, points: 2,   cat: "mission", tag: "Story / adventure" },
    { name: "Skate",          price: 5,  points: 0.5, cat: "quick",   tag: "Skateboarding", provisional: true },
    { name: "Car Simulation", price: 5,  points: 0.5, cat: "racing",  tag: "Racing sim" }
  ],

  mission: { price: 20, points: 2, games: ["A Way Out", "Far Cry 6", "Uncharted"] },

  combos: [
    { name: "FC 25 Gaming Combo",      includes: "Four FC 25 games",
      doritos: 36, switch: 38 },
    { name: "Mission Gaming Combo",   includes: "One-hour mission gaming session",
      doritos: 27, switch: 29 },
    { name: "Racing Simulator Combo", includes: "10-minute racing session",
      doritos: 13, switch: 15 }
  ],

  membership: {
    name: "Weekday Membership",
    price: 150,
    period: "month",
    rules: [
      "Up to 3 hours of gaming per day",
      "Monday to Friday only (Saturdays and Sundays excluded)",
      "One registered member per subscription",
      "Renews monthly",
      "Unused daily hours cannot be carried forward"
    ]
  }
};

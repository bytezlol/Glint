import { sources } from "./sources";
import type { Ref } from "./collections";

export const POPULAR_ARTISTS = [
  "Taylor Swift",
  "The Weeknd",
  "Drake",
  "Bad Bunny",
  "Billie Eilish",
  "Ed Sheeran",
  "Ariana Grande",
  "Eminem",
  "Rihanna",
  "Bruno Mars",
  "Dua Lipa",
  "Travis Scott",
  "Kendrick Lamar",
  "Post Malone",
  "Justin Bieber",
  "Coldplay",
  "Imagine Dragons",
  "SZA",
  "Kanye West",
  "Lady Gaga",
  "Beyoncé",
  "Harry Styles",
  "Olivia Rodrigo",
  "Sabrina Carpenter",
  "Doja Cat",
  "Future",
  "21 Savage",
  "Lana Del Rey",
  "Arctic Monkeys",
  "Linkin Park",
  "Michael Jackson",
  "Queen",
  "The Beatles",
  "Nirvana",
  "Red Hot Chili Peppers",
  "Maroon 5",
  "Shakira",
  "Karol G",
  "Peso Pluma",
  "J Balvin",
  "Rauw Alejandro",
  "Feid",
  "Daddy Yankee",
  "Ozuna",
  "Anuel AA",
  "Calvin Harris",
  "David Guetta",
  "Avicii",
  "Martin Garrix",
  "Kygo",
  "Marshmello",
  "Alan Walker",
  "Fred again..",
  "Tiësto",
  "Swedish House Mafia",
  "Juice WRLD",
  "XXXTENTACION",
  "Lil Uzi Vert",
  "Playboi Carti",
  "Metro Boomin",
  "Tyler, The Creator",
  "J. Cole",
  "Lil Baby",
  "Gunna",
  "Young Thug",
  "A$AP Rocky",
  "Mac Miller",
  "Frank Ocean",
  "Childish Gambino",
  "Chris Brown",
  "Central Cee",
  "Dave",
  "Stormzy",
  "Burna Boy",
  "Wizkid",
  "Rema",
  "Tems",
  "BTS",
  "BLACKPINK",
  "Stray Kids",
  "NewJeans",
  "Ufo361",
  "Capital Bra",
  "Apache 207",
  "Luciano",
  "RAF Camora",
  "Shirin David",
  "Cro",
  "Sido",
  "Bonez MC",
  "Gracie Abrams",
  "Chappell Roan",
  "Benson Boone",
  "Hozier",
  "Tame Impala",
  "Lewis Capaldi",
  "Sam Smith",
  "Adele",
  "Miley Cyrus",
  "Selena Gomez",
];

const DISK = "glint-artists";
const disk: Record<string, Ref> = (() => {
  try {
    return JSON.parse(localStorage.getItem(DISK) ?? "{}");
  } catch {
    return {};
  }
})();
const found = new Map<string, Promise<Ref | null>>();

const starters: Ref[] = [
  ["The Weeknd", "UClYV6hHlupm_S_ObS1W-DYw", "lh3", "U-SAmNOu4TynE818gLCfKsuHZ0U5YNEtO9mrjSI9WCCKERs98LzrCal5kajBBTQNwdcisoB2Bn-pHp4"],
  ["Billie Eilish", "UCERrDZ8oN0U_n9MphMKERcg", "lh3", "tQC4rOL6xz6FhmFr0ggQExxyGbYSOsyveXVSnPBh2WjEyIzQ9pMHablLJ-0GlMBrLBlBrbWQGmzrV6KN"],
  ["Kendrick Lamar", "UCprAFmT0C6O4X0ToEXpeFTQ", "yt3", "uB8Magh99SvDyT_mcDYeNYxlVZ_F9WN-cJtAFMHw_Q-_N_8y5-uZiay8-EZSKKloNoWxymBzVehSF4PN"],
  ["Bad Bunny", "UCiY3z8HAGD6BlSNKVn2kSvQ", "yt3", "ploU_4iWpDoJlX3FOlwwd_yQcex0I8A0_665lePXAEBbNp1zn5g42eNwg5Q7lvYc2mG2--UNIYcIhww"],
  ["Linkin Park", "UCxgN32UVVztKAQd2HkXzBtw", "lh3", "uE72emEZFH3TVtCZoIFYKmnf7vsb42RYQxb4X-lonyqPQuS_mLtKpLfBQ5JdHwUijfQo06BtSB7LoQ"],
  ["SZA", "UCeKDV9JgivrXehVluw5bKFA", "lh3", "c-ILO8kXxjY6HhqSkoClWPUtPfHYQW6iHr51EiQOaZiUZ7IZr_WwwkyqclAOFyZgLpC3R0dPXuZiRt0"],
].map(([title, id, host, image]) => ({
  title, id, source: "youtube", type: "artist", sub: "Popular artist", cover: `https://${host}.googleusercontent.com/${image}=s480`,
}));

export const knownArtist = (name: string): Ref | null => disk[name] ?? starters.find((a) => a.title === name) ?? null;

export function homeArtists(favorites: { name: string }[], hidden: string[]): Ref[] {
  const picks = favorites.map((a) => knownArtist(a.name)).filter((a): a is Ref => !!a);
  const seen = new Set<string>();
  return [...picks, ...starters].filter((a) => !hidden.includes(a.title.toLowerCase()) && !seen.has(a.id) && !!seen.add(a.id));
}

export function findArtist(name: string): Promise<Ref | null> {
  const known = knownArtist(name);
  if (known) return Promise.resolve(known);
  if (!found.has(name))
    found.set(
      name,
      sources
        .search(name, "youtube")
        .then((r) => {
          const a = r.artists[0];
          if (!a) return null;
          const ref = { id: a.id, source: a.source, type: "artist" as const, title: a.title, sub: "Artist", cover: a.cover?.replace(/=s0$/, "=s480") ?? null };
          disk[name] = ref;
          localStorage.setItem(DISK, JSON.stringify(disk));
          return ref;
        })
        .catch(() => null)
        .finally(() => found.delete(name)),
    );
  return found.get(name)!;
}

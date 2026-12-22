import catalog from "./station-genres.json";

// Audio Station 6.5.7-3384: Genre.list_default_genre order and Cover.getcover files.
export const defaultGenres = catalog.map(item => item.name);
const filters = new Map(defaultGenres.map(name => [name, name.toLowerCase().split("/")]));

// Song.list builds an OR of case-insensitive substring filters, one per
// slash-delimited part of the CATEGORY. The original tag stays intact.
export function stationGenreMatches(category: string, tag: string): boolean {
 const value = tag.toLowerCase();
 return filters.get(category)?.some(part => value.includes(part)) ?? false;
}

import { failOnValidationErrors, readContent, writeContent } from './lib/content-admin.mjs';
import { fetchGoogleReviews } from '../src/lib/google-places-reviews.ts';
import { isDeepStrictEqual } from 'node:util';

const apiKey = process.env.GOOGLE_PLACES_API_KEY;
if (!apiKey) throw new Error('GOOGLE_PLACES_API_KEY is required to refresh the saved reviews.');
const maxItems = Number(process.env.GOOGLE_REVIEWS_MAX_ITEMS || '6');
if (!Number.isSafeInteger(maxItems) || maxItems < 1) throw new Error('Set a positive number of reviews.');

const { content } = await readContent();
const { name, address, geo } = content.company;
const reviews = await fetchGoogleReviews({
  apiKey,
  placeId: process.env.GOOGLE_PLACE_ID,
  placeQuery: process.env.GOOGLE_PLACE_QUERY || `${name}, ${address.street}, ${address.zip} ${address.city}`,
  latitude: geo.lat,
  longitude: geo.lng,
  language: process.env.GOOGLE_LANGUAGE || 'de',
  maxItems
}).catch(() => {
  // Network errors and provider messages can repeat a URL containing the key.
  throw new Error('Google review refresh failed. Check access and the configured location.');
});
if (!reviews) throw new Error('Google location lookup failed. Check the configured location.');

const saved = content.reviews;
content.reviews = { ...saved, ...reviews };
failOnValidationErrors(content);
if (!isDeepStrictEqual(saved, content.reviews)) await writeContent(content);
console.log(`Saved Google backup reviews: ${reviews.items.length} items, rating ${reviews.averageRating}, total ${reviews.totalReviews}`);

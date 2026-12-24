// Explicit operator-run probe only. Does not modify Mileway configuration or load dotenv.
export async function probePlaces(key, fetcher = fetch) {
  if (!key) return { tested: false, result: 'GOOGLE_API_KEY is not available in this process.' };
  try {
    const response = await fetcher('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'suggestions.placePrediction.placeId',
      },
      body: JSON.stringify({ input: 'IGI Airport', includedRegionCodes: ['in'] }),
    });
    const data = await response.json().catch(() => null);
    return {
      tested: true,
      httpStatus: response.status,
      placesWorks: response.ok && Array.isArray(data?.suggestions),
      ...(response.ok ? { suggestionCount: data?.suggestions?.length ?? 0 } : {}),
    };
  } catch {
    return {
      tested: true,
      result: 'Network failure or timeout. No provider details were printed.',
    };
  }
}
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv.includes('--send'))
    console.log(
      'No request sent. Operator: supply GOOGLE_API_KEY in this process and pass --send to make one Places autocomplete request.',
    );
  else {
    const result = await probePlaces(process.env.GOOGLE_API_KEY);
    console.log(JSON.stringify(result));
    if (!result.placesWorks) process.exitCode = 1;
  }
}

import { DataAPIClient } from '@datastax/astra-db-ts';

let _collection = null;

export async function getAstraCollection() {
  if (_collection) return _collection;

  const endpoint = process.env.ASTRA_DB_API_ENDPOINT;
  const token    = process.env.ASTRA_DB_APPLICATION_TOKEN;
  const name     = process.env.ASTRA_DB_COLLECTION || 'candidate_vectors';

  if (!endpoint || !token) {
    throw new Error('ASTRA_DB_API_ENDPOINT and ASTRA_DB_APPLICATION_TOKEN must be set in .env');
  }

  const client = new DataAPIClient(token);
  const db     = client.db(endpoint);

  // Ensure the collection exists with server-side vectorize (NVIDIA model).
  // If it already exists this is a no-op.
  try {
    await db.createCollection(name, {
      vector: {
        service: {
          provider: 'nvidia',
          modelName: 'NV-Embed-QA'
        }
      }
    });
  } catch (err) {
    // ALREADY_EXISTS is not a real error — any other error is re-thrown
    if (!err?.message?.includes('already exists') && err?.errorCode !== 'COLLECTION_ALREADY_EXISTS') {
      throw err;
    }
  }

  _collection = db.collection(name);
  return _collection;
}

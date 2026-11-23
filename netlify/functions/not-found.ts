export const handler = async () => ({statusCode: 404, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}, body: JSON.stringify({error: 'API endpoint not found'})});

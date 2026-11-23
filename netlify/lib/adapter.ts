/** Bridge existing Node API handlers without changing provider/auth validation. */
export interface FunctionEvent {
  httpMethod: string;
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}
type NodeHandler = (req: any, res: any) => unknown;
export function adapt(handler: NodeHandler) {
  return async (event: FunctionEvent): Promise<{statusCode: number; headers: Record<string, string>; body: string; isBase64Encoded?: boolean}> => {
    let statusCode = 200;
    const headers: Record<string, string> = {};
    let body = '';
    let isBase64Encoded = false;
    const query: Record<string, string | string[] | undefined> = {...event.queryStringParameters};
    for (const [key, values] of Object.entries(event.multiValueQueryStringParameters ?? {})) {
      if (values?.length) query[key] = values.length === 1 ? values[0] : values;
    }
    const requestHeaders = Object.fromEntries(Object.entries(event.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
    let requestBody: unknown;
    if (event.body) {
      const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
      if (requestHeaders['content-type']?.split(';')[0].trim() === 'application/json') {
        try { requestBody = JSON.parse(text); }
        catch { return {statusCode: 400, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}, body: JSON.stringify({error: 'Invalid JSON'})}; }
      } else requestBody = text;
    }
    const response = {
      status(code: number) { statusCode = code; return response; },
      setHeader(name: string, value: string) { headers[name.toLowerCase()] = value; return response; },
      json(value: unknown) { headers['content-type'] = 'application/json; charset=utf-8'; body = JSON.stringify(value); return response; },
      send(value: string | Uint8Array) {
        isBase64Encoded = value instanceof Uint8Array;
        body = isBase64Encoded ? Buffer.from(value).toString('base64') : String(value);
        return response;
      },
      end() { return response; },
    };
    try {
      await handler({method: event.httpMethod, headers: requestHeaders, query, body: requestBody}, response);
    } catch {
      return {statusCode: 500, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}, body: JSON.stringify({error: 'Internal server error'})};
    }
    return {statusCode, headers, body: event.httpMethod === 'HEAD' ? '' : body, isBase64Encoded};
  };
}

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { smsSafety } from '../fixtures';

export const server = setupServer(
  http.options('http://localhost/api/*', ({ request }) => {
    return new HttpResponse(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': 'http://localhost',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods':
          'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':
          request.headers.get('Access-Control-Request-Headers') ??
          'Content-Type, Accept-Language',
      },
    });
  }),

  http.get(
    'http://localhost/api/admin/sms-safety/phone-blocklist',
    () =>
      HttpResponse.json({
        entries: [],
        total: 0,
        ready: true,
        sources: [],
      }),
  ),

  http.get(
    'http://localhost/api/admin/sms-safety',
    () => HttpResponse.json(smsSafety),
  ),

  http.get(
    'http://localhost/api/admin/user-names',
    () => HttpResponse.json({ users: [] }),
  ),
);
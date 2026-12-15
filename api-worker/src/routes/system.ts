// API-ийн эх ба амьд эсэхийг шалгах зам
import { json } from '../http/responses';
import type { Route } from '../http/router';

export const systemRoutes: Route[] = [
  {
    path: '/api',
    handlers: { GET: ({ origin }) => json({ message: 'AERIS API Worker' }, 200, origin) },
  },
  { path: '/api/health', handlers: { GET: ({ origin }) => json({ ok: true }, 200, origin) } },
];

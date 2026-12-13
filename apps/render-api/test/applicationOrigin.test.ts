import { expect, it } from 'vitest';
import { applicationOrigin } from '../src/integrations';

it.each(['http://localhost:5173', 'http://localhost', 'http://127.0.0.1:5174', 'https://crm.example.com'])(
  'accepts the exact host origin %s', value => expect(applicationOrigin.parse(value)).toBe(value)
);

it.each(['localhost:5173', 'http://crm.example.com', 'http://localhost.example.com', 'http://127.0.0.1.example.com',
  'http://localhost:5173/pdf-templates', 'http://localhost:5173/', 'http://localhost:*', 'http://name@localhost:5173'])(
  'rejects %s as a host origin', value => expect(applicationOrigin.safeParse(value).success).toBe(false)
);

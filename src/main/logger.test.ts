import { describe, expect, it } from 'vitest';
import { formatLine, redact } from './logger';

describe('redact', () => {
  it('hides credentials in MongoDB URIs', () => {
    expect(redact('failed: mongodb://admin:s3cret@db.example.com:27017/x')).toBe(
      'failed: mongodb://***@db.example.com:27017/x'
    );
    expect(redact('mongodb+srv://u:p@c.example.net/')).toBe('mongodb+srv://***@c.example.net/');
  });

  it('leaves URIs without credentials alone', () => {
    expect(redact('mongodb://localhost:27017/')).toBe('mongodb://localhost:27017/');
  });

  it('hides password values', () => {
    expect(redact('{"password":"hunter2","user":"a"}')).toBe('{"password":***,"user":"a"}');
    expect(redact('password=hunter2 next')).toBe('password=*** next');
  });
});

describe('formatLine', () => {
  it('formats a timestamped, redacted line', () => {
    const line = formatLine('warn', ['could not connect to %s', 'mongodb://u:p@h/'], new Date(0));
    expect(line).toBe('[1970-01-01T00:00:00.000Z] [warn] could not connect to mongodb://***@h/\n');
  });
});

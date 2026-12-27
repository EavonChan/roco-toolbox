// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { corsHeaders } from './util';

describe('corsHeaders', () => {
  test('Access-Control-Allow-Methods 包含 PATCH', () => {
    expect(corsHeaders(null)['Access-Control-Allow-Methods']).toBe('GET,POST,PUT,PATCH,DELETE,OPTIONS');
  });
});

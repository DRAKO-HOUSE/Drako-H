// Test: Content-Security-Policy headers in vercel.json
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIRETORIO_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lerArquivo = (relativo) => fs.readFileSync(path.join(DIRETORIO_RAIZ, relativo), 'utf8');

test('CSP Headers: vercel.json should have Content-Security-Policy header', () => {
  const vercelJson = lerArquivo('vercel.json');
  const config = JSON.parse(vercelJson);
  
  // Should have headers array
  assert.ok(Array.isArray(config.headers), 'vercel.json should have headers array');
  
  // Should have CSP header for all routes
  const cspHeader = config.headers.find(h => 
    h.headers?.some(hdr => hdr.key === 'Content-Security-Policy')
  );
  assert.ok(cspHeader, 'vercel.json should have Content-Security-Policy header');
  
  const cspValue = cspHeader.headers.find(hdr => hdr.key === 'Content-Security-Policy').value;
  
  // Should allow self and gstatic for Firebase
  assert.ok(cspValue.includes("'self'"), 'CSP should allow self');
  assert.ok(cspValue.includes('gstatic.com'), 'CSP should allow gstatic.com for Firebase');
  assert.ok(cspValue.includes('wss://drako-house-default-rtdb.firebaseio.com'),
    'CSP should allow the Firebase Realtime Database WebSocket');
  assert.ok(cspValue.includes("script-src 'self' https://www.gstatic.com https://*.firebaseio.com"),
    'CSP should allow Firebase regional long-polling scripts');
  assert.ok(cspValue.includes("frame-src 'self' https://*.firebaseio.com"),
    'CSP should allow Firebase regional frames');
  
  // Should NOT have unsafe-inline for scripts (inline scripts moved to modules)
  // Note: unsafe-inline may be present for styles, but script-src should not have it
  const scriptSrcMatch = cspValue.match(/script-src\s+([^;]+)/);
  if (scriptSrcMatch) {
    assert.ok(!scriptSrcMatch[1].includes("'unsafe-inline'"), 
      'CSP script-src should not allow unsafe-inline (inline scripts moved to modules)');
  }
});

test('CSP Headers: vercel.json should have security headers', () => {
  const vercelJson = lerArquivo('vercel.json');
  const config = JSON.parse(vercelJson);
  
  const headers = config.headers.flatMap(h => h.headers.map(hdr => hdr.key));
  
  // Should have X-Frame-Options
  assert.ok(headers.includes('X-Frame-Options'), 'Should have X-Frame-Options header');
  
  // Should have X-Content-Type-Options
  assert.ok(headers.includes('X-Content-Type-Options'), 'Should have X-Content-Type-Options header');
  
  // Should have Referrer-Policy
  assert.ok(headers.includes('Referrer-Policy'), 'Should have Referrer-Policy header');
});
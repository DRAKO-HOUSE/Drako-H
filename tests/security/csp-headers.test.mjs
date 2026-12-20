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
  assert.ok(cspValue.includes('https://firebasestorage.googleapis.com'),
    'CSP should allow Firebase Storage uploads');
  assert.ok(cspValue.includes('https://firebaseinstallations.googleapis.com'),
    'CSP should allow Firebase Installations for Web Push');
  assert.ok(cspValue.includes('https://fcmregistrations.googleapis.com'),
    'CSP should allow FCM registrations for Web Push');
  const scriptSrcMatch = cspValue.match(/script-src\s+([^;]+)/);
  assert.ok(scriptSrcMatch?.[1].includes('https://www.gstatic.com'),
    'CSP should allow Firebase SDK scripts from gstatic');
  assert.ok(scriptSrcMatch?.[1].includes('https://www.google.com/recaptcha/'),
    'CSP should allow the phone-auth reCAPTCHA script');
  assert.ok(scriptSrcMatch?.[1].includes('https://*.firebaseio.com/.lp'),
    'CSP should allow Firebase long-poll scripts only at the /.lp endpoint');
  assert.ok(!scriptSrcMatch?.[1].includes('https://*.firebaseio.com '),
    'CSP should not allow arbitrary scripts from Firebase hosts');
  assert.ok(cspValue.includes('https://recaptcha.google.com/recaptcha/'),
    'CSP should allow the phone-auth reCAPTCHA frame');
  assert.ok(cspValue.includes("frame-src 'self' https://*.firebaseio.com"),
    'CSP should allow Firebase regional frames');
  
  // Should NOT have unsafe-inline for scripts (inline scripts moved to modules)
  // Note: unsafe-inline may be present for styles, but script-src should not have it
  if (scriptSrcMatch) {
    assert.ok(!scriptSrcMatch[1].includes("'unsafe-inline'"), 
      'CSP script-src should not allow unsafe-inline (inline scripts moved to modules)');
  }
});

test('Client UI should not use inline event handlers', () => {
  for (const arquivo of ['index.html', 'script.js']) {
    const conteudo = lerArquivo(arquivo);
    assert.doesNotMatch(conteudo, /\bon(?:click|input|change|submit)\s*=/i, `${arquivo} should use delegated event listeners`);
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
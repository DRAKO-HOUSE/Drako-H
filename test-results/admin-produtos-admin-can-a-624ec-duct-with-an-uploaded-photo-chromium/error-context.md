# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-produtos.spec.ts >> admin can add and edit a product with an uploaded photo
- Location: tests/e2e/admin-produtos.spec.ts:6:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('#toast-aviso')
Expected substring: "Imagem enviada para o Storage!"
Received string:    "Firebase Storage: An unknown error occurred, please check the error payload for server response. (storage/unknown)"
Timeout: 5000ms

Call log:
  - Expect "toContainText" locator('#toast-aviso') with timeout 5000ms
  - waiting for locator('#toast-aviso')
    5 × locator resolved to <div role="status" id="toast-aviso" aria-live="polite" class="toast-aviso"></div>
      - unexpected value ""
    9 × locator resolved to <div role="status" id="toast-aviso" aria-live="polite" class="toast-aviso visivel erro">Firebase Storage: An unknown error occurred, plea…</div>
      - unexpected value "Firebase Storage: An unknown error occurred, please check the error payload for server response. (storage/unknown)"

```

```yaml
- status: "Firebase Storage: An unknown error occurred, please check the error payload for server response. (storage/unknown)"
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | const emailAdmin = process.env.ADMIN_EMAIL;
  4  | const senhaAdmin = process.env.ADMIN_PASSWORD;
  5  | 
  6  | test('admin can add and edit a product with an uploaded photo', async ({ page }) => {
  7  |   if (!emailAdmin || !senhaAdmin) {
  8  |     test.skip(true, 'Defina ADMIN_EMAIL e ADMIN_PASSWORD para executar o E2E autenticado.');
  9  |     return;
  10 |   }
  11 | 
  12 |   await page.goto('/admin.html');
  13 |   await page.locator('#login-email').fill(emailAdmin);
  14 |   await page.locator('#login-senha').fill(senhaAdmin);
  15 |   await page.locator('#form-login button[type="submit"]').click();
  16 | 
  17 |   await expect(page.locator('#tela-painel')).toBeVisible();
  18 |   await page.locator('.adm-abas [data-aba="produtos"]').click();
  19 |   await expect(page.locator('#prod-categoria option').nth(1)).toBeAttached();
  20 | 
  21 |   const categorias = await page.locator('#prod-categoria option').evaluateAll(opcoes =>
  22 |     opcoes.filter(opcao => (opcao as HTMLOptionElement).value)
  23 |       .map(opcao => (opcao as HTMLOptionElement).value)
  24 |   );
  25 |   let categoriaEscolhida = '';
  26 |   for (const categoria of categorias) {
  27 |     await page.locator('#prod-categoria').selectOption(categoria);
  28 |     if (await page.locator('#grupo-sabores-combo').isHidden()) {
  29 |       categoriaEscolhida = categoria;
  30 |       break;
  31 |     }
  32 |   }
  33 |   expect(categoriaEscolhida, 'É necessária uma categoria que não seja do tipo combo.').not.toBe('');
  34 | 
  35 |   const nomeProduto = `E2E Produto ${Date.now()}`;
  36 |   await page.locator('#prod-nome').fill(nomeProduto);
  37 |   await page.locator('#prod-preco-m').fill('12.50');
  38 |   await page.locator('#prod-foto').setInputFiles({
  39 |     name: 'produto.png',
  40 |     mimeType: 'image/png',
  41 |     buffer: Buffer.from(
  42 |       'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  43 |       'base64'
  44 |     )
  45 |   });
> 46 |   await expect(page.locator('#toast-aviso')).toContainText('Imagem enviada para o Storage!');
     |                                              ^ Error: expect(locator).toContainText(expected) failed
  47 | 
  48 |   await page.locator('#form-produto button[type="submit"]').click();
  49 |   await expect(page.locator('#toast-aviso')).toContainText('Produto salvo!');
  50 |   const produtoAdicionado = page.locator('#lista-produtos .adm-item').filter({ hasText: nomeProduto });
  51 |   await expect(produtoAdicionado).toBeVisible();
  52 | 
  53 |   await produtoAdicionado.getByRole('button', { name: 'Editar' }).click();
  54 |   const nomeEditado = `${nomeProduto} editado`;
  55 |   await page.locator('#prod-nome').fill(nomeEditado);
  56 |   await page.locator('#form-produto button[type="submit"]').click();
  57 | 
  58 |   await expect(page.locator('#toast-aviso')).toContainText('Produto salvo!');
  59 |   await expect(page.locator('#lista-produtos .adm-item').filter({ hasText: nomeEditado })).toBeVisible();
  60 | });
  61 | 
```
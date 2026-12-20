import { test, expect } from '@playwright/test';

const emailAdmin = process.env.ADMIN_EMAIL;
const senhaAdmin = process.env.ADMIN_PASSWORD;

test('admin can add and edit a product with an uploaded photo', async ({ page }) => {
  if (!emailAdmin || !senhaAdmin) {
    test.skip(true, 'Defina ADMIN_EMAIL e ADMIN_PASSWORD para executar o E2E autenticado.');
    return;
  }

  await page.goto('/admin.html');
  await page.locator('#login-email').fill(emailAdmin);
  await page.locator('#login-senha').fill(senhaAdmin);
  await page.locator('#form-login button[type="submit"]').click();

  await expect(page.locator('#tela-painel')).toBeVisible();
  await page.locator('.adm-abas [data-aba="produtos"]').click();
  await expect(page.locator('#prod-categoria option').nth(1)).toBeAttached();

  const categorias = await page.locator('#prod-categoria option').evaluateAll(opcoes =>
    opcoes.filter(opcao => (opcao as HTMLOptionElement).value)
      .map(opcao => (opcao as HTMLOptionElement).value)
  );
  let categoriaEscolhida = '';
  for (const categoria of categorias) {
    await page.locator('#prod-categoria').selectOption(categoria);
    if (await page.locator('#grupo-sabores-combo').isHidden()) {
      categoriaEscolhida = categoria;
      break;
    }
  }
  expect(categoriaEscolhida, 'É necessária uma categoria que não seja do tipo combo.').not.toBe('');

  const nomeProduto = `E2E Produto ${Date.now()}`;
  await page.locator('#prod-nome').fill(nomeProduto);
  await page.locator('#prod-preco-m').fill('12.50');
  await page.locator('#prod-foto').setInputFiles({
    name: 'produto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    )
  });
  await expect(page.locator('#toast-aviso')).toContainText('Imagem enviada para o Storage!');

  await page.locator('#form-produto button[type="submit"]').click();
  await expect(page.locator('#toast-aviso')).toContainText('Produto salvo!');
  const produtoAdicionado = page.locator('#lista-produtos .adm-item').filter({ hasText: nomeProduto });
  await expect(produtoAdicionado).toBeVisible();

  await produtoAdicionado.getByRole('button', { name: 'Editar' }).click();
  const nomeEditado = `${nomeProduto} editado`;
  await page.locator('#prod-nome').fill(nomeEditado);
  await page.locator('#form-produto button[type="submit"]').click();

  await expect(page.locator('#toast-aviso')).toContainText('Produto salvo!');
  await expect(page.locator('#lista-produtos .adm-item').filter({ hasText: nomeEditado })).toBeVisible();
});

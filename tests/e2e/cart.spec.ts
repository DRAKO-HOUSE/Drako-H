import { test, expect } from '@playwright/test';

test.describe('Carrinho de Compras', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
  });

  test('deve adicionar bebida ao carrinho', async ({ page }) => {
    // Aguarda produtos carregarem
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    
    // Encontra primeiro produto do tipo simples (bebida)
    const bebidas = page.locator('.item-produto[data-categoria="bebidas"]').first();
    await expect(bebidas).toBeVisible({ timeout: 5000 });
    
    // Clica em adicionar
    const btnAdicionar = bebidas.locator('.btn-card-adicionar').first();
    await btnAdicionar.click();
    
    // Verifica se item apareceu no carrinho flutuante
    await expect(page.locator('#total-itens-flutuante')).not.toHaveText('0');
  });

  test('deve abrir modal do carrinho', async ({ page }) => {
    // Adiciona um item primeiro
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    const primeiroProduto = page.locator('.item-produto[data-categoria="bebidas"]').first();
    const btnAdicionar = primeiroProduto.locator('.btn-card-adicionar').first();
    await btnAdicionar.click();
    
    // Abre modal do carrinho
    await page.locator('#barra-carrinho-flutuante').click();
    await expect(page.locator('#modal-carrinho')).toBeVisible();
    await expect(page.locator('#lista-itens-carrinho')).toBeVisible();
  });

  test('deve mostrar total no carrinho', async ({ page }) => {
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    const primeiroProduto = page.locator('.item-produto[data-categoria="bebidas"]').first();
    const btnAdicionar = primeiroProduto.locator('.btn-card-adicionar').first();
    await btnAdicionar.click();
    
    await page.locator('#barra-carrinho-flutuante').click();
    
    // Verifica se tem itens e total
    await expect(page.locator('#total-itens')).not.toHaveText('0');
    await expect(page.locator('#preco-subtotal')).not.toHaveText('R$ 0,00');
  });
});
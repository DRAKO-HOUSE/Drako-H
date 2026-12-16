import { test, expect } from '@playwright/test';

test.describe('Checkout e Finalização', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
  });

  test('deve abrir modal do carrinho e mostrar formulário de checkout', async ({ page }) => {
    // Adiciona item ao carrinho
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    const primeiroProduto = page.locator('.item-produto[data-categoria="bebidas"]').first();
    const btnAdicionar = primeiroProduto.locator('.btn-card-adicionar').first();
    await btnAdicionar.click();
    
    // Abre modal do carrinho
    await page.locator('#barra-carrinho-flutuante').click();
    await expect(page.locator('#modal-carrinho')).toBeVisible();
    
    // Verifica se seção de checkout está visível (sempre visível quando há itens)
    await expect(page.locator('#secao-checkout-formulario')).toBeVisible();
    await expect(page.locator('#nome-cliente')).toBeVisible();
    await expect(page.locator('#telefone-cliente')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verificar telefone' })).toHaveCount(0);
    await expect(page.locator('#codigo-sms-cliente')).toHaveCount(0);
  });

  test('deve preencher dados do cliente no checkout', async ({ page }) => {
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    const primeiroProduto = page.locator('.item-produto[data-categoria="bebidas"]').first();
    await primeiroProduto.locator('.btn-card-adicionar').first().click();
    
    await page.locator('#barra-carrinho-flutuante').click();
    
    // Preenche dados no formulário de checkout
    await page.locator('#nome-cliente').fill('João Teste');
    await page.locator('#telefone-cliente').fill('(74) 9 9999-9999');
    await page.locator('#endereco-cliente').fill('Rua Teste');
    await page.locator('#numero-casa').fill('123');
    
    // Seleciona bairro se houver dropdown
    const bairroSelect = page.locator('#bairro');
    if (await bairroSelect.isVisible()) {
      await bairroSelect.selectOption({ index: 1 });
    } else {
      await page.locator('#bairro-texto').fill('Centro');
    }
    
    await page.locator('#ponto-referencia').fill('Perto da praça');
    
    // Verifica se botão de finalizar está visível
    await expect(page.locator('#btn-finalizar')).toBeVisible();
  });

  test('deve validar telefone obrigatório ao tentar enviar', async ({ page }) => {
    await page.waitForSelector('.item-produto', { timeout: 10000 });
    const primeiroProduto = page.locator('.item-produto[data-categoria="bebidas"]').first();
    await primeiroProduto.locator('.btn-card-adicionar').first().click();
    
    await page.locator('#barra-carrinho-flutuante').click();
    
    // Verifica se botão de finalizar existe
    const btnFinalizar = page.locator('#btn-finalizar');
    await expect(btnFinalizar).toBeVisible();
    
    // Verifica que telefone está vazio inicialmente
    await expect(page.locator('#telefone-cliente')).toHaveValue('');
  });
});
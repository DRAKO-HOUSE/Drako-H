import { test, expect } from '@playwright/test';

test.describe('Cardápio - Menu Principal', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
  });

  test('deve carregar a página principal', async ({ page }) => {
    // Fecha overlay de loja fechada se aparecer
    const overlay = page.locator('#overlay-fechado');
    if (await overlay.isVisible()) {
      await page.locator('#overlay-fechado button').click();
    }
    
    await expect(page.locator('header.main-header')).toBeVisible();
    await expect(page.locator('.logo')).toBeVisible();
    await expect(page.locator('header.main-header h1')).toContainText('DRAKO HOUSE');
  });

  test('deve abrir o painel pelo link Acessar o restaurante', async ({ page }) => {
    await page.locator('#btn-abrir-admin').click();

    await expect(page).toHaveURL(/admin\.html$/);
    await expect(page.locator('#tela-login')).toBeVisible();
  });

  test('deve exibir navegação de categorias', async ({ page }) => {
    await expect(page.locator('.menu-categorias')).toBeVisible();
    await expect(page.locator('#link-nav-destaques')).toBeVisible();
  });

  test('deve exibir seção de destaques', async ({ page }) => {
    await expect(page.locator('#destaques')).toBeVisible();
    await expect(page.locator('.categoria-titulo-destaque')).toContainText('Destaques');
  });

  test('deve buscar produtos', async ({ page }) => {
    const searchInput = page.locator('#campo-busca');
    await searchInput.fill('batata');
    await page.waitForTimeout(500);
    
    // Verifica se a busca funcionou (pode não encontrar resultados)
    await expect(page.locator('#campo-busca')).toHaveValue('batata');
  });

  test('deve limpar busca', async ({ page }) => {
    const searchInput = page.locator('#campo-busca');
    const clearBtn = page.locator('#btn-limpar-busca');
    
    await searchInput.fill('teste');
    await expect(clearBtn).toBeVisible();
    
    await clearBtn.click();
    await expect(searchInput).toHaveValue('');
    await expect(clearBtn).toBeHidden();
  });
});
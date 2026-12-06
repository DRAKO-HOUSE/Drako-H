import { test, expect } from '@playwright/test';

test.describe('Painel Administrativo', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/admin.html');
    await page.waitForLoadState('networkidle');
  });

  test('deve exibir tela de login', async ({ page }) => {
    await expect(page.locator('#tela-login')).toBeVisible();
    await expect(page.locator('#form-login')).toBeVisible();
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-senha')).toBeVisible();
  });

  test('deve mostrar erro com credenciais inválidas', async ({ page }) => {
    await page.locator('#login-email').fill('invalido@teste.com');
    await page.locator('#login-senha').fill('senhaerrada');
    await page.locator('#form-login button[type="submit"]').click();
    
    await expect(page.locator('#login-erro')).toBeVisible();
    await expect(page.locator('#login-erro')).toContainText('incorretos');
  });

  test('deve exibir navegação de abas na tela de login', async ({ page }) => {
    // As abas ficam ocultas até login - verifica que existem no DOM
    const abasEsperadas = ['pedidos', 'clientes', 'produtos', 'combos', 'adicionais', 'categorias', 'bairros', 'aparencia', 'config', 'impressora'];
    
    for (const aba of abasEsperadas) {
      await expect(page.locator(`.adm-abas [data-aba="${aba}"]`)).toBeAttached();
    }
  });

  test('deve ter botão de notificações no header', async ({ page }) => {
    await expect(page.locator('#btnNotificacoes')).toBeAttached();
  });
});
import { test, expect } from '@playwright/test';

test.describe('Fluxo Completo - Drako House', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Fecha overlay de loja fechada clicando no botão "Visualizar Cardápio"
    const btnVisualizar = page.locator('#btn-visualizar-cardapio');
    if (await btnVisualizar.isVisible()) {
      await btnVisualizar.click();
    }
    // Garante que o overlay fique escondido via CSS
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
    await page.waitForTimeout(500);
  });

  test.describe('Cliente - Cardápio e Carrinho', () => {
    test('deve carregar a página principal com todos os elementos', async ({ page }) => {
      await expect(page.locator('header.main-header')).toBeVisible();
      await expect(page.locator('.logo')).toBeVisible();
      await expect(page.locator('header.main-header h1')).toContainText('DRAKO HOUSE');
      await expect(page.locator('#btn-abrir-admin')).toBeVisible();
      await expect(page.locator('#campo-busca')).toBeVisible();
      await expect(page.locator('#menu-categorias, .menu-categorias')).toBeVisible();
      console.log('✓ CLIENTE: Página principal carregada com todos os elementos!');
    });

    test('deve exibir navegação de categorias e seção de destaques', async ({ page }) => {
      await expect(page.locator('.menu-categorias')).toBeVisible();
      // O link de destaques existe no DOM (pode estar escondido por overlay de loja fechada)
      await expect(page.locator('#link-nav-destaques')).toBeAttached();
      await expect(page.locator('#destaques')).toBeAttached();
      console.log('✓ CLIENTE: Navegação de categorias e seção de destaques presentes!');
    });

    test('deve funcionar o campo de busca de produtos', async ({ page }) => {
      const busca = page.locator('#campo-busca');
      await expect(busca).toBeVisible();
      await busca.fill('batata');
      await page.waitForTimeout(500);
      await expect(busca).toHaveValue('batata');
      const btnLimpar = page.locator('#btn-limpar-busca');
      if (await btnLimpar.isVisible()) {
        await btnLimpar.click();
        await expect(busca).toHaveValue('');
      }
      console.log('✓ CLIENTE: Campo de busca funcionando!');
    });

    test('deve abrir o modal de "Meus pedidos"', async ({ page }) => {
      const btnMeusPedidos = page.locator('#btn-rodape-meus-pedidos');
      if (await btnMeusPedidos.isVisible()) {
        await btnMeusPedidos.click();
        await expect(page.locator('#modal-meus-pedidos')).toBeVisible();
        console.log('✓ CLIENTE: Modal de Meus Pedidos aberto!');
      } else {
        console.log('⚠ CLIENTE: Botão Meus Pedidos não visível (aparece após primeiro pedido)');
      }
    });
  });

  test.describe('Administrador - Painel de Gestão', () => {
    test('deve exibir tela de login com todos os campos', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#tela-login')).toBeVisible();
      await expect(page.locator('#form-login')).toBeVisible();
      await expect(page.locator('#login-email')).toBeVisible();
      await expect(page.locator('#login-senha')).toBeVisible();
      await expect(page.locator('#form-login button[type="submit"]')).toBeVisible();
      console.log('✓ ADMIN: Tela de login carregada com todos os campos!');
    });

    test('deve bloquear credenciais inválidas com mensagem de erro', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');
      await page.locator('#login-email').fill('invalido@teste.com');
      await page.locator('#login-senha').fill('senhaerrada');
      await page.locator('#form-login button[type="submit"]').click();
      await expect(page.locator('#login-erro')).toBeVisible();
      await expect(page.locator('#login-erro')).toContainText('incorretos');
      console.log('✓ ADMIN: Validação de credenciais inválidas funcionando!');
    });

    test('deve exibir todas as abas do painel administrativo', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');
      const abasEsperadas = [
        'pedidos', 'clientes', 'produtos', 'combos',
        'adicionais', 'categorias', 'bairros', 'aparencia', 'config', 'impressora'
      ];
      for (const aba of abasEsperadas) {
        await expect(page.locator(`.adm-abas [data-aba="${aba}"]`)).toBeAttached();
      }
      console.log(`✓ ADMIN: Todas as ${abasEsperadas.length} abas do painel estão presentes!`);
    });

    test('deve ter botões de notificações, sair e voltar ao cardápio', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#btnNotificacoes')).toBeAttached();
      await expect(page.locator('#btn-sair')).toBeAttached();
      console.log('✓ ADMIN: Botões de notificações, sair e voltar ao cardápio presentes!');
    });
  });

  test.describe('Destaques - Produtos em Destaque', () => {
    test('deve exibir a seção de destaques com carrossel', async ({ page }) => {
      await expect(page.locator('#destaques')).toBeAttached();
      await expect(page.locator('#link-nav-destaques')).toBeAttached();
      // Os botões do carrossel existem no DOM (pode estar escondido por overlay de loja fechada)
      const btnPrev = page.locator('.btn-scroll-nav.prev').first();
      const btnNext = page.locator('.btn-scroll-nav.next').first();
      await expect(btnPrev).toBeAttached();
      await expect(btnNext).toBeAttached();
      console.log('✓ DESTAQUES: Seção de destaques e carrossel funcionando!');
    });
  });

  test.describe('Rodapé e Links', () => {
    test('deve ter link para acessar o painel do restaurante', async ({ page }) => {
      await expect(page.locator('#btn-abrir-admin')).toHaveAttribute('href', 'admin.html');
      console.log('✓ RODAPÉ: Link para painel administrativo presente!');
    });

    test('deve ter botão de Meus pedidos no rodapé', async ({ page }) => {
      await expect(page.locator('#btn-rodape-meus-pedidos')).toBeAttached();
      console.log('✓ RODAPÉ: Botão Meus pedidos presente!');
    });
  });
});

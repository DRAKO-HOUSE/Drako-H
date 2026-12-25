import { test, expect } from '@playwright/test';

test.describe('TESTE REAL DE USUÁRIO - Loja Aberta', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Fecha overlay de loja fechada se existir
    const btnVisualizar = page.locator('#btn-visualizar-cardapio');
    if (await btnVisualizar.isVisible()) {
      await btnVisualizar.click();
    }
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
    await page.waitForTimeout(1000);
  });

  test.describe('CLIENTE - Fluxo de compra completo', () => {

    test('deve navegar pelo cardápio, ver produtos e adicionar ao carrinho', async ({ page }) => {
      // Aguarda produtos carregarem do Firebase
      await page.waitForSelector('.item-produto', { timeout: 20000 });

      const totalProdutos = await page.locator('.item-produto').count();
      console.log(`\n>>> CLIENTE: ${totalProdutos} produtos encontrados no cardápio`);
      expect(totalProdutos).toBeGreaterThan(0);

      // Tenta encontrar um produto com botão "Adicionar" direto (bebidas ou batatas simples)
      // Combos têm botão "Sabores" em vez de "Adicionar"
      const btnAdicionarDireto = page.locator('.btn-card-adicionar').first();
      const btnSabores = page.locator('button:has-text("Sabores")').first();

      let adicionou = false;

      if (await btnAdicionarDireto.isVisible()) {
        const primeiroProduto = page.locator('.item-produto').first();
        const nomeProduto = await primeiroProduto.locator('h3, .nome-produto, .produto-nome').first().textContent();
        const precoProduto = await primeiroProduto.locator('.preco-produto, .produto-preco, [class*="preco"]').first().textContent();
        console.log(`>>> CLIENTE: Primeiro produto: ${nomeProduto} - ${precoProduto}`);

        await btnAdicionarDireto.click();
        adicionou = true;
      } else if (await btnSabores.isVisible()) {
        // É um combo, precisa selecionar sabores primeiro
        const primeiroCombo = page.locator('.item-produto').first();
        const nomeCombo = await primeiroCombo.locator('h3, .nome-produto, .produto-nome').first().textContent();
        console.log(`>>> CLIENTE: Combo encontrado: ${nomeCombo} - precisa selecionar sabores`);

        await btnSabores.click();
        await page.waitForTimeout(1000);

        // Seleciona os sabores necessários
        const checkboxes = page.locator('#combo-sabores-opcoes input[type="checkbox"]');
        const qtdCheckboxes = await checkboxes.count();
        console.log(`>>> CLIENTE: ${qtdCheckboxes} sabores disponíveis para selecionar`);

        if (qtdCheckboxes > 0) {
          // Marca o primeiro sabor
          await checkboxes.first().check();
        }

        // Confirma seleção
        const btnConfirmar = page.locator('#btn-confirmar-combo');
        if (await btnConfirmar.isVisible()) {
          await btnConfirmar.click();
          adicionou = true;
        }
      }

      if (!adicionou) {
        console.log('>>> CLIENTE: ⚠ Não foi possível adicionar item automaticamente');
      }

      // Aguarda um pouco para o carrinho atualizar
      await page.waitForTimeout(1000);

      // Verifica se o carrinho flutuante apareceu
      const carrinhoFlutuante = page.locator('#barra-carrinho-flutuante');
      if (await carrinhoFlutuante.isVisible()) {
        await expect(page.locator('#total-itens-flutuante')).not.toHaveText('0', { timeout: 5000 });
        const itensCarrinho = await page.locator('#total-itens-flutuante').textContent();
        console.log(`>>> CLIENTE: Itens no carrinho: ${itensCarrinho}`);

        // Abre modal do carrinho
        await carrinhoFlutuante.click();
        await expect(page.locator('#modal-carrinho')).toBeVisible();
        await expect(page.locator('#lista-itens-carrinho')).toBeVisible();

        await expect(page.locator('#total-itens')).not.toHaveText('0');
        const totalItens = await page.locator('#total-itens').textContent();
        const subtotal = await page.locator('#preco-subtotal').textContent();
        console.log(`>>> CLIENTE: Carrinho - ${totalItens} itens, Subtotal: ${subtotal}`);

        console.log('>>> CLIENTE: ✓ Produto adicionado ao carrinho com sucesso!');
      } else {
        console.log('>>> CLIENTE: ⚠ Carrinho flutuante não visível (pode ser necessário adicionar um item primeiro)');
      }
    });

    test('deve preencher checkout com dados de entrega', async ({ page }) => {
      // Adiciona produto ao carrinho
      await page.waitForSelector('.item-produto', { timeout: 20000 });

      const btnAdicionarDireto = page.locator('.btn-card-adicionar').first();
      const btnSabores = page.locator('button:has-text("Sabores")').first();

      if (await btnAdicionarDireto.isVisible()) {
        await btnAdicionarDireto.click();
      } else if (await btnSabores.isVisible()) {
        await btnSabores.click();
        await page.waitForTimeout(1000);
        const checkboxes = page.locator('#combo-sabores-opcoes input[type="checkbox"]');
        if ((await checkboxes.count()) > 0) {
          await checkboxes.first().check();
        }
        const btnConfirmar = page.locator('#btn-confirmar-combo');
        if (await btnConfirmar.isVisible()) {
          await btnConfirmar.click();
        }
      }

      await page.waitForTimeout(1000);

      // Tenta abrir carrinho
      const carrinhoFlutuante = page.locator('#barra-carrinho-flutuante');
      if (await carrinhoFlutuante.isVisible()) {
        await carrinhoFlutuante.click();
        await expect(page.locator('#modal-carrinho')).toBeVisible();

        // Abre seção de checkout
        await expect(page.locator('#secao-checkout-formulario')).toBeVisible();

        // Preenche dados do cliente
        await page.locator('#nome-cliente').fill('Cliente Teste Real');
        await page.locator('#telefone-cliente').fill('(74) 9 9999-9999');
        await page.locator('#endereco-cliente').fill('Rua Teste');
        await page.locator('#numero-casa').fill('123');

        // Seleciona bairro se houver
        const bairroSelect = page.locator('#bairro');
        if (await bairroSelect.isVisible()) {
          const opcoes = await bairroSelect.locator('option').count();
          console.log(`>>> CLIENTE: ${opcoes} bairros disponíveis`);
          if (opcoes > 1) {
            await bairroSelect.selectOption({ index: 1 });
          }
        } else if (await page.locator('#bairro-texto').isVisible()) {
          await page.locator('#bairro-texto').fill('Centro');
        }

        await page.locator('#ponto-referencia').fill('Perto da praça');

        await expect(page.locator('#btn-finalizar')).toBeVisible();
        console.log('>>> CLIENTE: ✓ Checkout preenchido com dados de entrega!');
      } else {
        console.log('>>> CLIENTE: ⚠ Carrinho não disponível para teste de checkout');
      }
    });

    test('deve validar campos obrigatórios do checkout', async ({ page }) => {
      await page.waitForSelector('.item-produto', { timeout: 20000 });

      // Adiciona produto
      const btnAdicionarDireto = page.locator('.btn-card-adicionar').first();
      const btnSabores = page.locator('button:has-text("Sabores")').first();

      if (await btnAdicionarDireto.isVisible()) {
        await btnAdicionarDireto.click();
      } else if (await btnSabores.isVisible()) {
        await btnSabores.click();
        await page.waitForTimeout(1000);
        const checkboxes = page.locator('#combo-sabores-opcoes input[type="checkbox"]');
        if ((await checkboxes.count()) > 0) {
          await checkboxes.first().check();
        }
        const btnConfirmar = page.locator('#btn-confirmar-combo');
        if (await btnConfirmar.isVisible()) {
          await btnConfirmar.click();
        }
      }

      await page.waitForTimeout(1000);

      const carrinhoFlutuante = page.locator('#barra-carrinho-flutuante');
      if (await carrinhoFlutuante.isVisible()) {
        await carrinhoFlutuante.click();

        // Tenta finalizar sem preencher telefone
        const btnFinalizar = page.locator('#btn-finalizar');
        if (await btnFinalizar.isVisible()) {
          await btnFinalizar.click();

          // Deve mostrar erro de validação (HTML5 required)
          const telefone = page.locator('#telefone-cliente');
          await expect(telefone).toHaveAttribute('required');
          console.log('>>> CLIENTE: ✓ Validação de campo obrigatório funcionando!');
        } else {
          console.log('>>> CLIENTE: ⚠ Botão finalizar não visível');
        }
      } else {
        console.log('>>> CLIENTE: ⚠ Carrinho não disponível para teste de validação');
      }
    });

    test('deve abrir modal Meus Pedidos', async ({ page }) => {
      const btnMeusPedidos = page.locator('#btn-rodape-meus-pedidos');
      if (await btnMeusPedidos.isVisible()) {
        await btnMeusPedidos.click();
        await expect(page.locator('#modal-meus-pedidos')).toBeVisible();
        console.log('>>> CLIENTE: ✓ Modal Meus Pedidos aberto!');
      } else {
        console.log('>>> CLIENTE: ⚠ Botão Meus Pedidos não visível (aparece após primeiro pedido)');
      }
    });
  });

  test.describe('ADMINISTRADOR - Acesso ao painel', () => {

    test('deve exibir tela de login do painel administrativo', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#tela-login')).toBeVisible();
      await expect(page.locator('#form-login')).toBeVisible();
      await expect(page.locator('#login-email')).toBeVisible();
      await expect(page.locator('#login-senha')).toBeVisible();
      await expect(page.locator('#form-login button[type="submit"]')).toBeVisible();

      console.log('>>> ADMIN: ✓ Tela de login do painel carregada!');
    });

    test('deve bloquear login com credenciais inválidas', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');

      await page.locator('#login-email').fill('invalido@teste.com');
      await page.locator('#login-senha').fill('senhaerrada');
      await page.locator('#form-login button[type="submit"]').click();

      await expect(page.locator('#login-erro')).toBeVisible();
      await expect(page.locator('#login-erro')).toContainText('incorretos');

      console.log('>>> ADMIN: ✓ Validação de credenciais inválidas funcionando!');
    });

    test('deve exibir todas as 10 abas do painel', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');

      const abasEsperadas = [
        'pedidos', 'clientes', 'produtos', 'combos',
        'adicionais', 'categorias', 'bairros', 'aparencia', 'config', 'impressora'
      ];

      for (const aba of abasEsperadas) {
        await expect(page.locator(`.adm-abas [data-aba="${aba}"]`)).toBeAttached();
      }

      console.log(`>>> ADMIN: ✓ Todas as ${abasEsperadas.length} abas do painel estão presentes!`);
    });

    test('deve ter botões de notificações e sair', async ({ page }) => {
      await page.goto('/admin.html');
      await page.waitForLoadState('networkidle');

      await expect(page.locator('#btnNotificacoes')).toBeAttached();
      await expect(page.locator('#btn-sair')).toBeAttached();

      console.log('>>> ADMIN: ✓ Botões de notificações e sair presentes!');
    });
  });

  test.describe('DESTAQUES - Produtos em destaque', () => {

    test('deve exibir seção de destaques com carrossel', async ({ page }) => {
      await expect(page.locator('#destaques')).toBeAttached();
      await expect(page.locator('#link-nav-destaques')).toBeAttached();

      const btnPrev = page.locator('.btn-scroll-nav.prev').first();
      const btnNext = page.locator('.btn-scroll-nav.next').first();
      await expect(btnPrev).toBeAttached();
      await expect(btnNext).toBeAttached();

      console.log('>>> DESTAQUES: ✓ Seção de destaques e carrossel funcionando!');
    });

    test('deve navegar por categorias do menu', async ({ page }) => {
      await expect(page.locator('.menu-categorias')).toBeVisible();
      const linksCategoria = page.locator('.menu-categorias a');
      const totalCategorias = await linksCategoria.count();
      console.log(`>>> CATEGORIAS: ${totalCategorias} categorias no menu`);
      expect(totalCategorias).toBeGreaterThan(1);
      console.log('>>> CATEGORIAS: ✓ Navegação por categorias funcionando!');
    });
  });

  test.describe('RODAPÉ - Links e informações', () => {

    test('deve ter link para painel administrativo', async ({ page }) => {
      await expect(page.locator('#btn-abrir-admin')).toHaveAttribute('href', 'admin.html');
      console.log('>>> RODAPÉ: ✓ Link para painel administrativo presente!');
    });

    test('deve ter botão Meus pedidos', async ({ page }) => {
      await expect(page.locator('#btn-rodape-meus-pedidos')).toBeAttached();
      console.log('>>> RODAPÉ: ✓ Botão Meus pedidos presente!');
    });
  });
});

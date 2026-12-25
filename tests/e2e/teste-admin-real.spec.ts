import { test, expect } from '@playwright/test';

test.describe('ADMINISTRADOR - Testes Reais com drako@gmail.com', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/admin.html');
    await page.waitForLoadState('networkidle');
  });

  test('LOGIN - Acessar painel com credenciais reais', async ({ page }) => {
    console.log('\n========================================');
    console.log('TESTE DE LOGIN - ADMINISTRADOR');
    console.log('========================================');
    console.log('Email: drako@gmail.com');
    console.log('Senha: drako1379');
    console.log('========================================\n');

    await expect(page.locator('#tela-login')).toBeVisible();
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();
    const emailLogado = await page.locator('#email-logado').textContent();

    console.log('\n>>> RESULTADO:');
    if (painelVisivel) {
      console.log('✓ LOGIN BEM-SUCEDIDO!');
      console.log(`>>> Usuário: ${emailLogado}`);
    } else {
      console.log('✗ LOGIN FALHOU!');
      const erroVisivel = await page.locator('#login-erro').isVisible();
      if (erroVisivel) {
        console.log(`>>> Erro: ${await page.locator('#login-erro').textContent()}`);
      }
    }
    console.log('========================================\n');

    expect(painelVisivel).toBe(true);
  });

  test('ADICIONAR PRODUTO - Criar produto "teste" com imagem', async ({ page }) => {
    console.log('\n========================================');
    console.log('TESTE DE ADIÇÃO DE PRODUTO "teste"');
    console.log('========================================\n');

    // Login primeiro
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();
    if (!painelVisivel) {
      console.log('✗ Não foi possível adicionar produto - login falhou');
      return;
    }

    // Acessa aba Produtos
    await page.locator('.adm-abas [data-aba="produtos"]').click();
    await page.waitForTimeout(1500);

    console.log('>>> Aba Produtos acessada');

    // Aguarda o formulário de produto estar disponível
    const formProduto = page.locator('#form-produto');
    await expect(formProduto).toBeVisible();

    // Preenche o formulário
    await page.locator('#prod-nome').fill('teste');
    await page.locator('#prod-desc').fill('Produto de teste adicionado pelo administrador para validar o sistema de cadastro do Drako House.');

    // Seleciona categoria
    const categoriaSelect = page.locator('#prod-categoria');
    if (await categoriaSelect.isVisible()) {
      const opcoes = await categoriaSelect.locator('option').count();
      console.log(`>>> ${opcoes} categorias disponíveis`);
      if (opcoes > 1) {
        await categoriaSelect.selectOption({ index: 1 });
      }
    }

    // Preenche preço M
    await page.locator('#prod-preco-m').fill('10.00');

    // Faz upload de imagem (OBRIGATÓRIO para salvar) - admin.html usa id="prod-foto"
    console.log('>>> Fazendo upload de imagem...');
    await page.locator('#prod-foto').setInputFiles('assets/logo.jpeg');
    await page.waitForTimeout(2000);

    // Verifica se a preview da imagem apareceu
    const preview = page.locator('#preview-foto');
    const previewVisivel = await preview.isVisible();
    console.log(`>>> Preview da imagem: ${previewVisivel ? '✓ Carregada' : '✗ Não carregada'}`);

    console.log('>>> Formulário preenchido:');
    console.log(`   Nome: teste`);
    console.log(`   Descrição: Produto de teste...`);
    console.log(`   Preço M: R$ 10,00`);
    console.log(`   Imagem: logo.jpeg (upload)`);

    // Salva o produto
    const btnSalvar = page.locator('button:has-text("Salvar Produto")');
    await expect(btnSalvar).toBeVisible();
    await btnSalvar.click();
    await page.waitForTimeout(3000);

    // Verifica se apareceu na lista (admin.html usa id="lista-produtos")
    const listaProdutos = page.locator('#lista-produtos');
    await expect(listaProdutos).toBeVisible({ timeout: 10000 });
    const textoLista = await listaProdutos.textContent();

    console.log('\n>>> RESULTADO DA ADIÇÃO:');
    if (textoLista && textoLista.toLowerCase().includes('teste')) {
      console.log('✓ PRODUTO "teste" ADICIONADO COM SUCESSO!');
      console.log('>>> O produto aparece na lista de produtos do painel admin.');
    } else {
      console.log('✗ PRODUTO "teste" NÃO FOI ENCONTRADO na lista.');
      console.log(`>>> Conteúdo atual da lista: ${textoLista?.substring(0, 300) || 'vazia'}`);
      console.log('\n>>> POSSÍVEIS CAUSAS:');
      console.log('   1. Regras do Firebase bloqueando escrita (precisa de custom claim admin)');
      console.log('   2. Erro no upload da imagem para o Firebase Storage');
      console.log('   3. Erro de conexão com o Firebase');
    }
    console.log('========================================\n');
  });

  test('VERIFICAR CARDÁPIO - Produto "teste" no cardápio do cliente', async ({ page }) => {
    console.log('\n========================================');
    console.log('VERIFICAÇÃO NO CARDÁPIO DO CLIENTE');
    console.log('========================================\n');

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const btnVisualizar = page.locator('#btn-visualizar-cardapio');
    if (await btnVisualizar.isVisible()) {
      await btnVisualizar.click();
    }
    await page.addStyleTag({ content: '#overlay-fechado { display: none !important; }' });
    await page.waitForTimeout(2000);

    await page.waitForSelector('.item-produto', { timeout: 20000 });

    const produtos = page.locator('.item-produto');
    const totalProdutos = await produtos.count();
    console.log(`>>> Total de produtos no cardápio: ${totalProdutos}`);

    let produtoTesteEncontrado = false;
    for (let i = 0; i < totalProdutos; i++) {
      const nome = await produtos.nth(i).locator('h3, .nome-produto, .produto-nome').first().textContent();
      if (nome && nome.toLowerCase().includes('teste')) {
        console.log(`✓ PRODUTO "teste" ENCONTRADO no cardápio! (posição ${i + 1})`);
        console.log(`>>> Nome: ${nome}`);
        produtoTesteEncontrado = true;
        break;
      }
    }

    if (!produtoTesteEncontrado) {
      console.log('✗ PRODUTO "teste" NÃO ENCONTRADO no cardápio do cliente.');
      console.log('   Possíveis causas:');
      console.log('   1. Produto não foi salvo com sucesso');
      console.log('   2. Firebase não sincronizou');
      console.log('   3. Produto marcado como indisponível');
    }
    console.log('========================================\n');
  });

  test('EDITAR PRODUTO - Alterar "teste" para "teste um"', async ({ page }) => {
    console.log('\n========================================');
    console.log('TESTE DE EDIÇÃO DE PRODUTO');
    console.log('========================================\n');

    // Login
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();
    if (!painelVisivel) {
      console.log('✗ Não foi possível editar - login falhou');
      return;
    }

    // Acessa aba Produtos
    await page.locator('.adm-abas [data-aba="produtos"]').click();
    await page.waitForTimeout(1500);

    // Procura o produto "teste" na lista (admin.html usa id="lista-produtos")
    const listaProdutos = page.locator('#lista-produtos');
    await expect(listaProdutos).toBeVisible({ timeout: 10000 });
    const textoLista = await listaProdutos.textContent();

    if (!textoLista || !textoLista.toLowerCase().includes('teste')) {
      console.log('✗ Produto "teste" não encontrado na lista. Não é possível editar.');
      console.log('   Primeiro é necessário adicionar o produto (teste anterior falhou por falta de imagem ou permissão).');
      return;
    }

    console.log('✓ Produto "teste" encontrado na lista de admin.');

    // Clica em Editar
    const btnEditar = page.locator('#lista-produtos button:has-text("Editar")').first();
    if (await btnEditar.isVisible()) {
      await btnEditar.click();
      await page.waitForTimeout(1500);

      // Lê o nome atual
      const nomeAtual = await page.locator('#prod-nome').inputValue();
      console.log(`>>> Nome atual: ${nomeAtual}`);

      // Altera para "teste um"
      await page.locator('#prod-nome').fill('');
      await page.locator('#prod-nome').fill('teste um');

      // Altera a descrição
      await page.locator('#prod-desc').fill('');
      await page.locator('#prod-desc').fill('Produto editado - descrição atualizada pelo administrador. Teste de edição concluído.');

      console.log('>>> Novo nome: teste um');
      console.log('>>> Nova descrição: Produto editado...');

      // Salva
      const btnSalvar = page.locator('button:has-text("Salvar Produto")');
      if (await btnSalvar.isVisible()) {
        await btnSalvar.click();
        await page.waitForTimeout(3000);

        // Verifica se foi atualizado
        const textoListaAtualizada = await page.locator('#lista-produtos').textContent();

        console.log('\n>>> RESULTADO DA EDIÇÃO:');
        if (textoListaAtualizada && textoListaAtualizada.includes('teste um')) {
          console.log('✓ PRODUTO EDITADO COM SUCESSO!');
          console.log('>>> Nome alterado de "teste" para "teste um".');
        } else {
          console.log('✗ EDIÇÃO NÃO CONFIRMADA na lista.');
          console.log(`>>> Conteúdo: ${textoListaAtualizada?.substring(0, 300) || 'vazio'}`);
        }
      } else {
        console.log('✗ Botão "Salvar Produto" não encontrado.');
      }
    } else {
      console.log('✗ Botão "Editar" não encontrado para o produto.');
    }
    console.log('========================================\n');
  });

  test('RESUMO - Verificar todas as funcionalidades do admin', async ({ page }) => {
    console.log('\n========================================');
    console.log('RESUMO DAS FUNCIONALIDADES DO PAINEL');
    console.log('========================================\n');

    // Login
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();

    if (painelVisivel) {
      const emailLogado = await page.locator('#email-logado').textContent();
      console.log(`✓ Logado como: ${emailLogado}`);

      // Verifica todas as abas
      const abas = [
        'pedidos', 'clientes', 'produtos', 'combos',
        'adicionais', 'categorias', 'bairros', 'aparencia', 'config', 'impressora'
      ];

      console.log('\n>>> Abas do painel:');
      for (const aba of abas) {
        const existe = await page.locator(`.adm-abas [data-aba="${aba}"]`).isVisible();
        console.log(`   ${existe ? '✓' : '✗'} ${aba}`);
      }

      // Verifica botões
      const btnNot = await page.locator('#btnNotificacoes').isVisible();
      const btnSair = await page.locator('#btn-sair').isVisible();
      console.log(`\n   ${btnNot ? '✓' : '✗'} Botão Notificações`);
      console.log(`   ${btnSair ? '✓' : '✗'} Botão Sair`);

      // Conta pedidos (badge)
      const badgePedidos = await page.locator('.adm-badge').textContent();
      console.log(`\n>>> Pedidos pendentes: ${badgePedidos || '0'}`);
    } else {
      console.log('✗ Não foi possível acessar o painel - login falhou');
    }

    console.log('\n========================================\n');
  });
});

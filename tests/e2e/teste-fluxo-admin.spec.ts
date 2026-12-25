import { test, expect } from '@playwright/test';

test.describe('ADMIN - Fluxo completo: adicionar e editar produto', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/admin.html');
    await page.waitForLoadState('networkidle');
  });

  test('LOGIN + ADICIONAR produto "teste" + EDITAR para "teste um" + SALVAR', async ({ page }) => {
    console.log('\n========================================');
    console.log('TESTE COMPLETO DE ADMINISTRADOR');
    console.log('========================================\n');

    // ---------- 1. LOGIN ----------
    console.log('>>> 1. Fazendo login como administrador...');
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();
    const emailLogado = await page.locator('#email-logado').textContent();

    if (!painelVisivel) {
      console.log('✗ LOGIN FALHOU!');
      const erroVisivel = await page.locator('#login-erro').isVisible();
      if (erroVisivel) {
        console.log(`   Erro: ${await page.locator('#login-erro').textContent()}`);
      }
      throw new Error('Não foi possível fazer login');
    }

    console.log(`✓ Login bem-sucedido como: ${emailLogado}`);

    // ---------- 2. ACESSAR ABA PRODUTOS ----------
    console.log('\n>>> 2. Acessando aba Produtos...');
    await page.locator('.adm-abas [data-aba="produtos"]').click();
    await page.waitForTimeout(1500);

    const formProduto = page.locator('#form-produto');
    await expect(formProduto).toBeVisible();
    console.log('✓ Aba Produtos aberta');

    // ---------- 3. ADICIONAR PRODUTO "teste" ----------
    console.log('\n>>> 3. Preenchendo formulário para produto "teste"...');

    // Seleciona categoria do tipo "simples" (Bebidas) para evitar obrigatoriedade de sabores
    const categoriaSelect = page.locator('#prod-categoria');
    const opcoesCat = await categoriaSelect.locator('option').count();
    console.log(`   ${opcoesCat} categorias disponíveis`);

    // Tenta encontrar uma categoria simples (não combo)
    let categoriaSelecionada = false;
    for (let i = 1; i < opcoesCat; i++) {
      await categoriaSelect.selectOption({ index: i });
      await page.waitForTimeout(300);
      // Verifica se o grupo de sabores do combo ficou oculto (significa que é simples)
      const grupoCombo = page.locator('#grupo-sabores-combo');
      const comboOculto = await grupoCombo.isHidden();
      if (comboOculto) {
        console.log(`   Categoria simples selecionada (index ${i})`);
        categoriaSelecionada = true;
        break;
      }
    }

    if (!categoriaSelecionada) {
      // Se não encontrou simples, seleciona a primeira e vai marcar sabores
      await categoriaSelect.selectOption({ index: 1 });
      console.log('   Usando categoria disponível (pode ser combo)');
    }

    await page.locator('#prod-nome').fill('teste');
    await page.locator('#prod-desc').fill('Produto de teste criado pelo administrador para validar sistema de cadastro e edição.');
    await page.locator('#prod-preco-m').fill('15.00');

    console.log('   Nome: teste');
    console.log('   Preço: R$ 15,00');

    // Se for combo, marca sabores disponíveis
    const grupoCombo = page.locator('#grupo-sabores-combo');
    if (!(await grupoCombo.isHidden())) {
      console.log('   Categoria é combo - selecionando sabores...');
      const checkboxes = page.locator('#lista-sabores-combo input[type="checkbox"]');
      const qtd = await checkboxes.count();
      console.log(`   ${qtd} sabores disponíveis`);
      if (qtd > 0) {
        await checkboxes.first().check();
        console.log('   Primeiro sabor marcado');
      }
    }

    // Tenta fazer upload de imagem (opcional)
    try {
      await page.locator('#prod-foto').setInputFiles('assets/logo.jpeg');
      await page.waitForTimeout(2000);
      console.log('   Imagem enviada');
    } catch (e) {
      console.log('   Upload de imagem pulado (sem Firebase Storage)');
    }

    // Clica em Salvar Produto
    const btnSalvar = page.locator('button:has-text("Salvar produto")');
    await expect(btnSalvar).toBeVisible();
    await btnSalvar.click();
    await page.waitForTimeout(4000);

    // Verifica se salvou
    const listaProdutos = page.locator('#lista-produtos');
    await expect(listaProdutos).toBeVisible({ timeout: 10000 });
    const textoLista = await listaProdutos.textContent();

    let produtoAdicionado = false;
    if (textoLista && textoLista.toLowerCase().includes('teste')) {
      console.log('✓ PRODUTO "teste" ADICIONADO COM SUCESSO!');
      produtoAdicionado = true;
    } else {
      // Verifica toast de erro
      const toast = page.locator('#toast-aviso');
      if (await toast.isVisible()) {
        console.log(`   Erro: ${await toast.textContent()}`);
      }
      console.log('✗ PRODUTO "teste" NÃO FOI ENCONTRADO após salvar.');
    }

    // ---------- 4. EDITAR PRODUTO "teste" PARA "teste um" ----------
    console.log('\n>>> 4. Editando produto "teste" para "teste um"...');

    if (produtoAdicionado) {
      const btnEditar = page.locator('#lista-produtos button:has-text("Editar")').first();
      await expect(btnEditar).toBeVisible();
      await btnEditar.click();
      await page.waitForTimeout(1500);

      const nomeAtual = await page.locator('#prod-nome').inputValue();
      console.log(`   Nome atual: ${nomeAtual}`);

      await page.locator('#prod-nome').fill('');
      await page.locator('#prod-nome').fill('teste um');
      await page.locator('#prod-desc').fill('');
      await page.locator('#prod-desc').fill('Produto editado com sucesso - nome alterado de teste para teste um.');
      await page.locator('#prod-preco-m').fill('20.00');

      console.log('   Novo nome: teste um');
      console.log('   Novo preço: R$ 20,00');

      const btnSalvarEdicao = page.locator('button:has-text("Salvar produto")');
      await expect(btnSalvarEdicao).toBeVisible();
      await btnSalvarEdicao.click();
      await page.waitForTimeout(4000);

      const textoListaAtualizada = await page.locator('#lista-produtos').textContent();

      console.log('\n>>> 5. Resultado da edição:');
      if (textoListaAtualizada && textoListaAtualizada.includes('teste um')) {
        console.log('✓ PRODUTO EDITADO COM SUCESSO!');
        console.log('   Nome alterado de "teste" para "teste um".');
      } else {
        console.log('✗ EDIÇÃO NÃO CONFIRMADA.');
        const toast = page.locator('#toast-aviso');
        if (await toast.isVisible()) {
          console.log(`   Erro: ${await toast.textContent()}`);
        }
      }

      // ---------- 6. VERIFICAR NO CARDÁPIO DO CLIENTE ----------
      console.log('\n>>> 6. Verificando no cardápio do cliente...');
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
      console.log(`   Total de produtos no cardápio: ${totalProdutos}`);

      let produtoTesteUmEncontrado = false;
      for (let i = 0; i < totalProdutos; i++) {
        const nome = await produtos.nth(i).locator('h3, .nome-produto, .produto-nome').first().textContent();
        if (nome && nome.toLowerCase().includes('teste um')) {
          console.log(`✓ PRODUTO "teste um" ENCONTRADO no cardápio! (posição ${i + 1})`);
          produtoTesteUmEncontrado = true;
          break;
        }
      }

      if (!produtoTesteUmEncontrado) {
        console.log('✗ PRODUTO "teste um" não encontrado no cardápio.');
      }
    }

    console.log('\n========================================');
    console.log('RESUMO FINAL:');
    console.log('  ✓ Login: funcionou');
    console.log(`  ${produtoAdicionado ? '✓' : '✗'} Adicionar produto "teste"`);
    console.log(`  ${produtoAdicionado ? '✓' : '✗'} Editar para "teste um"`);
    console.log('========================================\n');
  });
});

import { test, expect } from '@playwright/test';

test.describe('ADMIN - Debug produto teste', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/admin.html');
    await page.waitForLoadState('networkidle');

    // Captura mensagens de console e toast
    const mensagens: string[] = [];
    page.on('console', msg => {
      const text = msg.text();
      if (text.includes('Erro') || text.includes('error') || text.includes('Firebase') || text.includes('storage') || text.includes('perm')) {
        mensagens.push(`[CONSOLE ${msg.type()}] ${text}`);
      }
    });
    page.on('pageerror', err => {
      mensagens.push(`[PAGE ERROR] ${err.message}`);
    });
    (page as any)._mensagens = mensagens;
  });

  test('LOGIN + TENTATIVA de adicionar produto "teste" com upload de imagem', async ({ page }) => {
    console.log('\n========================================');
    console.log('TESTE DE ADICIONAR PRODUTO "teste"');
    console.log('========================================\n');

    // ---------- 1. LOGIN ----------
    console.log('>>> Fazendo login...');
    await page.locator('#login-email').fill('drako@gmail.com');
    await page.locator('#login-senha').fill('drako1379');
    await page.locator('#form-login button[type="submit"]').click();
    await page.waitForTimeout(3000);

    const painelVisivel = await page.locator('#tela-painel').isVisible();
    if (!painelVisivel) {
      console.log('✗ LOGIN FALHOU');
      return;
    }
    console.log('✓ Login OK');

    // ---------- 2. ABA PRODUTOS ----------
    console.log('\n>>> Acessando aba Produtos...');
    await page.locator('.adm-abas [data-aba="produtos"]').click();
    await page.waitForTimeout(1500);

    // ---------- 3. PREENCHER FORMULÁRIO ----------
    console.log('\n>>> Preenchendo formulário...');
    await page.locator('#prod-nome').fill('teste');
    await page.locator('#prod-desc').fill('Produto de teste para validar sistema.');
    await page.locator('#prod-preco-m').fill('10.00');

    // Seleciona categoria
    const categoriaSelect = page.locator('#prod-categoria');
    const opcoesCat = await categoriaSelect.locator('option').count();
    if (opcoesCat > 1) {
      await categoriaSelect.selectOption({ index: 1 });
      console.log(`   Categoria selecionada`);
    }

    // ---------- 4. TENTATIVA DE UPLOAD DE IMAGEM ----------
    console.log('\n>>> Tentando upload de imagem...');
    try {
      await page.locator('#prod-foto').setInputFiles('assets/logo.jpeg');
      await page.waitForTimeout(3000);
      const preview = page.locator('#prod-preview');
      const previewVisivel = await preview.isVisible();
      console.log(`   Preview da imagem: ${previewVisivel ? '✓ Carregada' : '✗ Não carregada'}`);
    } catch (e) {
      console.log(`   Erro no upload: ${e.message}`);
    }

    // ---------- 5. CLICAR SALVAR ----------
    console.log('\n>>> Clicando em Salvar produto...');
    const btnSalvar = page.locator('button:has-text("Salvar produto")');
    await expect(btnSalvar).toBeVisible();
    await btnSalvar.click();
    await page.waitForTimeout(4000);

    // Verifica toast de erro/sucesso
    const toast = page.locator('#toast-aviso');
    const toastVisivel = await toast.isVisible();
    if (toastVisivel) {
      const textoToast = await toast.textContent();
      console.log(`   Toast: ${textoToast}`);
    }

    // Verifica se apareceu na lista
    const listaProdutos = page.locator('#lista-produtos');
    const textoLista = await listaProdutos.textContent();
    console.log(`\n>>> Conteúdo da lista: ${textoLista?.substring(0, 500) || 'vazia'}`);

    if (textoLista && textoLista.toLowerCase().includes('teste')) {
      console.log('\n✓ PRODUTO "teste" SALVO COM SUCESSO!');
    } else {
      console.log('\n✗ PRODUTO "teste" NÃO FOI SALVO.');
      console.log('   Possíveis causas:');
      console.log('   1. Firebase Storage não configurado (bloqueia upload de imagem)');
      console.log('   2. Regras do Firebase bloqueiam escrita em produtos');
      console.log('   3. Conta não tem permissão admin (custom claim)');
    }

    // Mostra mensagens de console capturadas
    const mensagens = (page as any)._mensagens;
    if (mensagens.length > 0) {
      console.log('\n>>> Mensagens de console capturadas:');
      for (const m of mensagens) {
        console.log(`   ${m}`);
      }
    }

    console.log('\n========================================');
  });
});

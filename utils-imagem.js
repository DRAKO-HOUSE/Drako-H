/**
 * Utilitários de Imagem, Compressão Canvas e Sanitização SVG
 */

/**
 * Sanitiza código SVG removendo tags <script>, atributos onload/onerror/onclick e links maliciosos.
 */
export function sanitizarSvg(codigoSvg) {
  if (typeof codigoSvg !== 'string') {return '';}
  const parser = new DOMParser();
  const doc = parser.parseFromString(codigoSvg, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Arquivo SVG inválido ou corrompido.');
  }

  // Remove tags script, foreignObject, iframe, embed, object
  const tagsPerigosas = ['script', 'foreignobject', 'iframe', 'embed', 'object'];
  tagsPerigosas.forEach(tag => {
    doc.querySelectorAll(tag).forEach(el => el.remove());
  });

  // Remove atributos inline com javascript: ou handlers on*
  const todosElementos = doc.querySelectorAll('*');
  todosElementos.forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      const nome = attr.name.toLowerCase();
      const valor = attr.value.trim().toLowerCase();
      if (nome.startsWith('on') || valor.startsWith('javascript:') || valor.startsWith('data:text/html')) {
        el.removeAttribute(attr.name);
      }
    });
  });

  return new XMLSerializer().serializeToString(doc.documentElement);
}

/**
 * Comprime e redimensiona imagem para base64 com limite de dimensão e tamanho.
 * @param {File} arquivo
 * @param {Object} opcoes { larguraMax: 400, alturaMax: 400, qualidade: 0.85, tamanhoMaxBytes: 300 * 1024 }
 */
export async function comprimirImagemParaBase64(arquivo, opcoes = {}) {
  const {
    larguraMax = 400,
    alturaMax = 400,
    qualidade = 0.82,
    tamanhoMaxBytes = 300 * 1024
  } = opcoes;

  const tipo = arquivo.type;

  // Se for SVG, sanitiza e converte para Data URL
  if (tipo === 'image/svg+xml') {
    const textoSvg = await arquivo.text();
    const svgLimpo = sanitizarSvg(textoSvg);
    const base64Svg = `data:image/svg+xml;utf8,${encodeURIComponent(svgLimpo)}`;
    if (new Blob([base64Svg]).size > tamanhoMaxBytes) {
      throw new Error(`SVG excede o limite de ${(tamanhoMaxBytes / 1024).toFixed(0)} KB.`);
    }
    return base64Svg;
  }

  // Formatos raster: JPG, PNG, WEBP
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error('Erro ao ler arquivo da imagem.'));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        let { width, height } = img;

        if (width > larguraMax || height > alturaMax) {
          const proporcao = Math.min(larguraMax / width, alturaMax / height);
          width = Math.round(width * proporcao);
          height = Math.round(height * proporcao);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Gera WebP ou JPEG para máxima compressão
        const formatoSaida = tipo === 'image/png' ? 'image/webp' : 'image/jpeg';
        let base64 = canvas.toDataURL(formatoSaida, qualidade);

        // Fallback caso navegador não suporte webp no toDataURL
        if (base64.length > tamanhoMaxBytes * 1.37) {
          base64 = canvas.toDataURL('image/jpeg', 0.7);
        }

        const tamanhoBytes = Math.round((base64.length * 3) / 4);
        if (tamanhoBytes > tamanhoMaxBytes) {
          reject(new Error(`A imagem comprimida (${(tamanhoBytes / 1024).toFixed(0)} KB) ultrapassa o limite de ${(tamanhoMaxBytes / 1024).toFixed(0)} KB.`));
          return;
        }

        resolve(base64);
      };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Comprime imagem e faz upload para Firebase Storage.
 * @param {File} arquivo
 * @param {Object} opcoes { larguraMax: 500, alturaMax: 500, qualidade: 0.75, pasta: 'produtos'|'aparencia' }
 * @param {Object} storageSDK - Firebase Storage SDK functions { getStorage, ref, uploadBytes, getDownloadURL }
 * @returns {Promise<string>} Download URL do Firebase Storage
 */
export async function uploadImagemStorage(arquivo, opcoes = {}, storageSDK = null) {
  const {
    larguraMax = 500,
    alturaMax = 500,
    qualidade = 0.75,
    pasta = 'produtos'
  } = opcoes;

  // 1. Comprime a imagem no canvas
  const dataUrl = await new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const escala = Math.min(1, larguraMax / Math.max(img.width, img.height), alturaMax / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', qualidade));
      };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  });

  // 2. Converte dataURL para Blob sem usar fetch (evita bloqueio de CSP em data: URI)
  const [cabecalho, base64] = dataUrl.split(',');
  const mime = cabecalho.match(/:(.*?);/)?.[1] || 'image/webp';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });

  // 3. Upload para Firebase Storage (usa SDK injetado ou importa dinamicamente no browser)
  let { getStorage, ref: storageRef, uploadBytes, getDownloadURL } = storageSDK || {};
  
  if (!getStorage) {
    // No browser: importa dinamicamente
    const storageMod = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js');
    ({ getStorage, ref: storageRef, uploadBytes, getDownloadURL } = storageMod);
  } else {
    ({ ref: storageRef } = storageSDK);
  }
  
  const storage = getStorage();
  const nomeArquivo = `${pasta}/${Date.now()}-${arquivo.name.replace(/\s+/g, '-')}`;
  const storageReference = storageRef(storage, nomeArquivo);
  
  await uploadBytes(storageReference, blob);
  
  // 4. Retorna download URL
  return await getDownloadURL(storageReference);
}

/**
 * Sanitiza string para uso como chave no Firebase Realtime Database.
 * Firebase RTDB proíbe: . $ # [ ] / 
 * @param {string} chave - String a ser sanitizada
 * @returns {string} String sanitizada segura para Firebase
 */
export function sanitizarChaveFirebase(chave) {
  if (typeof chave !== 'string') {return '';}
  // Substitui caracteres proibidos por underscore
  return chave.replace(/[.$#[\]/]/g, '_');
}

/**
 * Sanitiza token FCM para uso como chave no Firebase Realtime Database.
 * Combina encodeURIComponent com sanitização de caracteres Firebase.
 * @param {string} token - Token FCM
 * @returns {string} Token sanitizado seguro para Firebase
 */
export function sanitizarTokenFirebase(token) {
  if (typeof token !== 'string') {return '';}
  // Primeiro encodeURIComponent para segurança geral, depois sanitiza chars Firebase
  return encodeURIComponent(token).replace(/[.$#[\]/]/g, '_');
}

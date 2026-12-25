/**
 * Serviço de upload de imagens para o Cloudinary (unsigned upload direto do front-end).
 *
 * Substitui o Firebase Storage. As imagens são enviadas direto do navegador para o
 * Cloudinary usando um upload preset não assinado, e apenas a URL segura (secure_url)
 * é gravada no Firebase Realtime Database.
 *
 * Variáveis de ambiente do Vite (preenchidas em .env e na Vercel):
 *   VITE_CLOUDINARY_CLOUD_NAME      -> Cloud name da conta Cloudinary
 *   VITE_CLOUDINARY_UPLOAD_PRESET   -> Upload preset do tipo "Unsigned"
 */

/** Tipos MIME de imagem aceitos no upload do painel administrativo. */
export const TIPOS_IMAGEM_PERMITIDOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];

/** Tamanho máximo permitido por arquivo: 5 MB. */
export const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;

/** Endpoint REST oficial de upload de imagens do Cloudinary. */
function endpointCloudinary(cloudName) {
  return `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
}

/**
 * Erro de upload com mensagem amigável em português para exibir no painel admin.
 */
export class ErroUploadCloudinary extends Error {
  /** @param {string} mensagem */
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroUploadCloudinary';
  }
}

/**
 * Lê as variáveis de ambiente do Cloudinary. Lança erro claro se faltarem.
 * A validação é intencionalmente preguiçosa: só ocorre no momento do upload,
 * para não quebrar a importação do módulo em ambientes sem as variáveis (ex.: testes).
 * @returns {{ cloudName: string, uploadPreset: string }}
 */
function lerConfiguracaoCloudinary() {
  /** @type {{ VITE_CLOUDINARY_CLOUD_NAME?: string, VITE_CLOUDINARY_UPLOAD_PRESET?: string } | undefined} */
  const env = import.meta.env;
  const cloudName = env?.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = env?.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName) {
    throw new ErroUploadCloudinary(
      'Cloudinary não configurado: defina VITE_CLOUDINARY_CLOUD_NAME no .env e nas variáveis da Vercel.'
    );
  }
  if (!uploadPreset) {
    throw new ErroUploadCloudinary(
      'Cloudinary não configurado: defina VITE_CLOUDINARY_UPLOAD_PRESET (upload preset não assinado) no .env e nas variáveis da Vercel.'
    );
  }
  return { cloudName, uploadPreset };
}

/**
 * Valida tipo e tamanho do arquivo antes do envio.
 * @param {File} arquivo
 */
export function validarArquivoImagem(arquivo) {
  if (!(arquivo instanceof File)) {
    throw new ErroUploadCloudinary('Arquivo de imagem inválido.');
  }
  if (!TIPOS_IMAGEM_PERMITIDOS.includes(arquivo.type)) {
    const permitidos = TIPOS_IMAGEM_PERMITIDOS.join(', ');
    throw new ErroUploadCloudinary(
      `Tipo de imagem não suportado: "${arquivo.type}". Use: ${permitidos}.`
    );
  }
  if (arquivo.size === 0) {
    throw new ErroUploadCloudinary('O arquivo de imagem está vazio.');
  }
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
    throw new ErroUploadCloudinary(
      `Imagem muito grande (${(arquivo.size / 1024 / 1024).toFixed(1)} MB). Limite: 5 MB.`
    );
  }
}

/**
 * Comprime a imagem via canvas e retorna um Blob JPEG otimizado.
 * Reduz o consumo do plano gratuito do Cloudinary e acelera o upload em redes móveis.
 * @param {File} arquivo
 * @param {Object} opcoes { larguraMax?: number, alturaMax?: number, qualidade?: number }
 * @returns {Promise<Blob>}
 */
export async function comprimirImagemParaBlob(arquivo, opcoes = {}) {
  const {
    larguraMax = 500,
    alturaMax = 500,
    qualidade = 0.75,
  } = opcoes;

  const dataUrl = await new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new ErroUploadCloudinary('Não foi possível ler a imagem.'));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new ErroUploadCloudinary('Imagem inválida ou corrompida.'));
      img.onload = () => {
        const escala = Math.min(
          1,
          larguraMax / Math.max(img.width, img.height),
          alturaMax / Math.max(img.width, img.height)
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new ErroUploadCloudinary('Não foi possível processar a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', qualidade));
      };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  });

  const [cabecalho, base64] = String(dataUrl).split(',');
  const mime = cabecalho.match(/:(.*?);/)?.[1] || 'image/jpeg';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Faz upload direto (unsigned) para o Cloudinary via API REST.
 * @param {File} arquivo
 * @param {Object} opcoes { pasta?: string } ex.: { pasta: 'produtos' }
 * @returns {Promise<{ url: string, publicId: string, largura?: number, altura?: number, formato?: string, bytes?: number }>}
 */
export async function uploadImagemCloudinary(arquivo, opcoes = {}) {
  const { cloudName, uploadPreset } = lerConfiguracaoCloudinary();
  validarArquivoImagem(arquivo);

  const blob = await comprimirImagemParaBlob(arquivo, {
    larguraMax: opcoes.larguraMax ?? 500,
    alturaMax: opcoes.alturaMax ?? 500,
    qualidade: opcoes.qualidade ?? 0.75,
  });

  const formData = new FormData();
  formData.append('file', blob, `produtos-${Date.now()}.jpg`);
  formData.append('upload_preset', uploadPreset);
  if (opcoes.pasta) {
    formData.append('folder', String(opcoes.pasta));
  }

  let resposta;
  try {
    resposta = await fetch(endpointCloudinary(cloudName), {
      method: 'POST',
      body: formData,
    });
  } catch {
    throw new ErroUploadCloudinary(
      'Sem conexão com a internet ou não foi possível contatar o Cloudinary. Tente novamente.'
    );
  }

  if (!resposta.ok) {
    throw new ErroUploadCloudinary(
      `Erro do servidor ao enviar imagem (HTTP ${resposta.status}). Tente novamente.`
    );
  }

  let dados;
  try {
    dados = await resposta.json();
  } catch {
    throw new ErroUploadCloudinary(
      'Resposta inválida do serviço de imagens. Tente novamente.'
    );
  }

  if (dados.error) {
    throw new ErroUploadCloudinary(
      `Erro ao enviar imagem: ${dados.error.message || 'tente novamente.'}`
    );
  }
  if (!dados.secure_url) {
    throw new ErroUploadCloudinary(
      'O serviço de imagens não retornou uma URL válida. Tente novamente.'
    );
  }

  return {
    url: getOptimizedImageUrl(dados.secure_url),
    publicId: dados.public_id || '',
    largura: dados.width,
    altura: dados.height,
    formato: dados.format,
    bytes: dados.bytes,
  };
}

/**
 * Retorna a URL do Cloudinary otimizada com transformações automáticas
 * f_auto,q_auto (formato e qualidade ideais por dispositivo/rede).
 * Não altera URLs que não sejam do Cloudinary.
 * @param {string} url
 * @param {Object} opcoes { largura?: number, altura?: number }
 * @returns {string}
 */
export function getOptimizedImageUrl(url, opcoes = {}) {
  if (typeof url !== 'string' || !url) {
    return url;
  }
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith('res.cloudinary.com')) {
      return url;
    }
    const token = '/image/upload/';
    const idx = u.pathname.indexOf(token);
    if (idx === -1) {
      return url;
    }
    const partes = ['f_auto', 'q_auto'];
    if (opcoes.largura) {
      partes.push(`w_${Math.floor(opcoes.largura)}`);
    }
    if (opcoes.altura) {
      partes.push(`h_${Math.floor(opcoes.altura)}`);
    }
    const antes = u.pathname.slice(0, idx + token.length);
    const depois = u.pathname.slice(idx + token.length);
    u.pathname = antes + partes.join(',') + '/' + depois;
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * NOTA DE SEGURANÇA: uploads não assinados (unsigned) do Cloudinary não
 * permitem excluir arquivos diretamente do front-end, pois isso exporia a
 * chave secreta da conta. Para "remover" uma imagem do cardápio, basta gravar
 * no Realtime Database o registro sem o campo foto (ou com foto: ''), deixando
 * a URL órfã no Cloudinary. A exclusão física deve ser feita no painel do
 * Cloudinary ou por um back-end assinado.
 * @returns {Promise<void>}
 */
export async function excluirImagemCloudinary() {
  // Intencionalmente não implementado no front-end (limitação de segurança do unsigned upload).
  return undefined;
}

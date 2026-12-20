/**
 * Anti-FOUC Theme Initialization
 * Runs before DOMContentLoaded to prevent flash of incorrect theme.
 * Loaded as <script type="module" src="theme-init.js"> in <head>
 */
(function() {
  try {
    const c = localStorage.getItem('drako_aparencia_cache_v1');
    if (c) {
      const d = JSON.parse(c);
      const escuro = d.tema === 'escuro' || (d.tema === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-tema', escuro ? 'escuro' : 'claro');
      if (d.cores && d.cores.primaria) {document.documentElement.style.setProperty('--cor-primaria', d.cores.primaria);}
      if (d.cores && d.cores.secundaria) {document.documentElement.style.setProperty('--cor-secundaria', d.cores.secundaria);}
      if (d.cores && d.cores.destaque) {document.documentElement.style.setProperty('--cor-destaque', d.cores.destaque);}
      if (d.cores && d.cores.fundo) {document.documentElement.style.setProperty('--cor-fundo', escuro ? '#0f172a' : d.cores.fundo);}
    }
  } catch(e) {
    // Silently ignore theme initialization errors
  }
})();
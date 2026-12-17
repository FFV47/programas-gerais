// Tema claro, escuro ou igual ao do sistema, comum a todas as páginas.
//
// Carregado no <head> sem defer: põe a classe "dark" no <html> antes de a página aparecer, para ela
// não piscar no tema errado. O Tailwind (darkMode: 'selector') usa essa classe nas variantes dark:.
// A escolha fica no localStorage e vale para todas as calculadoras. Os botões do seletor têm o
// atributo data-tema ("claro", "escuro" ou "sistema"); o escolhido fica com aria-pressed="true".
(function () {
  const CHAVE = "calculadoras_tema";
  const TEMAS = ["claro", "escuro", "sistema"];
  const sistemaEscuro = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function lerEscolha() {
    try {
      const salvo = localStorage.getItem(CHAVE);
      return TEMAS.includes(salvo) ? salvo : "sistema";
    } catch (erro) {
      return "sistema";
    }
  }

  let escolha = lerEscolha();

  function aplicar() {
    const escuro = escolha === "escuro" || (escolha === "sistema" && sistemaEscuro !== null && sistemaEscuro.matches);
    document.documentElement.classList.toggle("dark", escuro);
    document.querySelectorAll("[data-tema]").forEach(botao => {
      botao.setAttribute("aria-pressed", String(botao.dataset.tema === escolha));
    });
  }

  function escolher(tema) {
    escolha = tema;
    try {
      localStorage.setItem(CHAVE, tema);
    } catch (erro) {
      // Sem armazenamento a escolha vale só até fechar a página
    }
    aplicar();
  }

  aplicar();

  // No modo "sistema", acompanha a troca de tema do aparelho com a página aberta
  if (sistemaEscuro !== null) {
    sistemaEscuro.addEventListener("change", aplicar);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-tema]").forEach(botao => {
      botao.addEventListener("click", () => escolher(botao.dataset.tema));
    });
    aplicar();
  });

  // Escolha feita em outra aba ou calculadora aberta ao mesmo tempo
  window.addEventListener("storage", evento => {
    if (evento.key !== CHAVE) return;
    escolha = lerEscolha();
    aplicar();
  });

  // Impressão sempre no tema claro: texto escuro no papel branco
  window.addEventListener("beforeprint", () => document.documentElement.classList.remove("dark"));
  window.addEventListener("afterprint", aplicar);
})();

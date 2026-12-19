// Service worker: guarda as páginas do site para abrirem sem internet.
//
// Com internet, cada pedido vai à rede e a resposta atualiza a cópia guardada; assim uma
// versão nova publicada aparece já na próxima visita. Sem internet, vale a última cópia guardada.
//
// Ao criar, renomear ou apagar um arquivo do site, atualize ARQUIVOS e troque VERSAO: a troca faz o
// navegador instalar este service worker de novo e baixar a lista inteira. O teste
// "Offline: o service worker guarda todos os arquivos" (testes/calculadoras.test.mjs) confere a lista.
const VERSAO = "5";
const CACHE = `calculadoras-v${VERSAO}`;

const ARQUIVOS = [
  "./",
  "index.html",
  "calculadora-a-vista-ou-a-prazo.html",
  "calculadora-investimentos.html",
  "calculadora-pgbl-2026.html",
  "calculadora-salario-bruto.html",
  "siglas-de-fundos.html",
  "css/site.css",
  "fonts/inter-latin-wght-normal.woff2",
  "registrar-sw.js",
  "tema.js",
  "manifest.webmanifest",
  "icones/icone.svg",
  "icones/icone-192.png",
  "icones/icone-512.png",
  "icones/icone-maskable-512.png",
  "icones/apple-touch-icon.png",
];

// Instalação: baixa todos os arquivos. Se um falhar, a instalação falha e o navegador tenta de novo depois.
self.addEventListener("install", evento => {
  evento.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ARQUIVOS)));
});

// Ativação: apaga as cópias de versões anteriores
self.addEventListener("activate", evento => {
  evento.waitUntil(
    caches.keys().then(nomes => Promise.all(
      nomes.filter(nome => nome.startsWith("calculadoras-") && nome !== CACHE).map(nome => caches.delete(nome))
    ))
  );
});

self.addEventListener("fetch", evento => {
  const pedido = evento.request;
  // Só arquivos deste site; o resto segue direto para a rede
  if (pedido.method !== "GET" || new URL(pedido.url).origin !== self.location.origin) return;
  evento.respondWith(redePrimeiro(evento));
});

async function redePrimeiro(evento) {
  try {
    const resposta = await fetch(evento.request);
    if (resposta.ok) {
      const copia = resposta.clone();
      evento.waitUntil(caches.open(CACHE).then(cache => cache.put(evento.request, copia)));
    }
    return resposta;
  } catch (erroDeRede) {
    // ignoreSearch: "pagina.html?x=1" usa a cópia de "pagina.html"
    const guardada = await caches.match(evento.request, { ignoreSearch: true });
    if (guardada) return guardada;
    throw erroDeRede;
  }
}

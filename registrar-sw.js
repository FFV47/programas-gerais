// Registra o service worker (sw.js), que guarda as páginas para abrirem sem internet.
// Sem suporte, ou com a página aberta como arquivo local, as calculadoras funcionam só online.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

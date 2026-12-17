// Tailwind 3.4.17 para css/site.css, o único CSS do site: todas as páginas usam só classes do
// Tailwind, sem <style> próprio, e nenhuma depende de CDN.
//
// Depois de mudar classes em qualquer página (inclusive nas strings dos <script>), gere o CSS de
// novo, da raiz do repositório:
//     npx tailwindcss@3.4.17 -c tailwind/tailwind.config.cjs -i tailwind/site.css -o css/site.css --minify
module.exports = {
  // Caminho relativo a este arquivo, não à pasta de onde o comando roda
  content: { relative: true, files: ['../*.html'] },
  // Tema escuro pela classe "dark" no <html>, que tema.js põe ou tira conforme a escolha do seletor
  darkMode: 'selector',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          DEFAULT: '#0f4c81',
          dark: '#0a365c',
          light: '#e6f0f8',
          'light-hover': '#d5e6f4',
          muted: '#bcd4ea',
        },
      },
    },
  },
};

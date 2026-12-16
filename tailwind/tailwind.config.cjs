// Tailwind 3.4.17 para css/salario-bruto.css: o mesmo tema que a página usava com o
// Tailwind do CDN (cdn.tailwindcss.com, que serve a versão 3.4.17).
//
// Depois de mudar classes em calculadora-salario-bruto.html, gere o CSS de novo, da raiz do repositório:
//     npx tailwindcss@3.4.17 -c tailwind/tailwind.config.cjs -i tailwind/salario-bruto.css -o css/salario-bruto.css --minify
module.exports = {
  // Caminho relativo a este arquivo, não à pasta de onde o comando roda
  content: { relative: true, files: ['../calculadora-salario-bruto.html'] },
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
        },
      },
    },
  },
};

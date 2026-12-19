// Testes das calculadoras HTML (PGBL, salário bruto e investimentos), sem navegador.
//
// Rodar a partir da raiz do repositório:
//     node --test testes/calculadoras.test.mjs
//
// Cada teste carrega o <script> inline do HTML num contexto vm com um DOM
// mínimo: getElementById devolve um elemento falso que guarda value,
// textContent, innerHTML, classes e ouvintes de evento. O elemento começa com as
// classes escritas no HTML (como "hidden"), como no navegador. Os testes digitam nos
// campos disparando os mesmos eventos que o navegador dispara e conferem o que
// a página escreveu nos elementos.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const RAIZ = new URL('../', import.meta.url);

function lerArquivo(nome) {
  return readFileSync(new URL(nome, RAIZ), 'utf8');
}

// Atributo value do <input id="..."> como está escrito no HTML (antes de o script rodar)
function valorNoHTML(html, id) {
  const tag = html.match(new RegExp(`<input[^>]*\\bid="${id}"[^>]*>`))[0];
  return tag.match(/\bvalue="([^"]*)"/)[1];
}

// Último <script> sem atributos: o motor de cálculo de cada página.
function scriptPrincipal(html) {
  const blocos = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  return blocos[blocos.length - 1];
}

// Classes do atributo class da tag com esse id no HTML (vazio se não houver)
function classesNoHTML(html, id) {
  const tag = html.match(new RegExp(`<[a-z][^<>]*\\bid="${id}"[^<>]*>`, 'i'));
  const atributo = tag && tag[0].match(/\bclass="([^"]*)"/);
  return atributo ? atributo[1].split(/\s+/).filter(Boolean) : [];
}

function criarElemento(id = '', classesIniciais = []) {
  const ouvintes = {};
  const classes = new Set(classesIniciais);
  const atributos = {};
  return {
    id, value: '', textContent: '', innerHTML: '', checked: false, disabled: false,
    max: '', className: '', htmlFor: '', type: '', inputMode: '', offsetWidth: 0,
    style: {},
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle(c, forcar) {
        const ligar = forcar === undefined ? !classes.has(c) : forcar;
        if (ligar) classes.add(c); else classes.delete(c);
        return ligar;
      },
      contains: c => classes.has(c),
    },
    setAttribute(k, v) { atributos[k] = String(v); },
    getAttribute(k) { return k in atributos ? atributos[k] : null; },
    addEventListener(tipo, fn) { (ouvintes[tipo] ??= []).push(fn); },
    disparar(tipo) { (ouvintes[tipo] ?? []).forEach(fn => fn({ touches: [] })); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 310 }),
    replaceChildren() {}, append() {}, appendChild() {}, removeChild() {}, click() {},
  };
}

function carregarPagina(arquivo) {
  const html = lerArquivo(arquivo);
  const elementos = new Map();
  const criados = [];
  const ouvintesJanela = {};
  const blobs = [];
  const armazenamento = new Map();
  const document = {
    getElementById(id) {
      if (!elementos.has(id)) elementos.set(id, criarElemento(id, classesNoHTML(html, id)));
      return elementos.get(id);
    },
    createElement() { const e = criarElemento(); criados.push(e); return e; },
    querySelectorAll: () => [],
    body: criarElemento('body'),
  };
  const contexto = {
    document,
    localStorage: {
      getItem: k => (armazenamento.has(k) ? armazenamento.get(k) : null),
      setItem: (k, v) => armazenamento.set(k, String(v)),
    },
    console,
    Blob: class { constructor(partes) { blobs.push(partes.join('')); } },
    URL: { createObjectURL: () => 'blob:teste', revokeObjectURL() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    addEventListener(tipo, fn) { (ouvintesJanela[tipo] ??= []).push(fn); },
    print() {},
  };
  contexto.window = contexto;
  vm.createContext(contexto);
  vm.runInContext(scriptPrincipal(html), contexto);
  return {
    html,
    el: id => document.getElementById(id),
    criados,
    blobs,
    rodar: codigo => vm.runInContext(codigo, contexto),
    dispararJanela: tipo => (ouvintesJanela[tipo] ?? []).forEach(fn => fn()),
  };
}

// "R$ 1.234,56" (com espaço comum ou não separável, e sinal − opcional) -> 1234.56
function lerReais(texto) {
  const limpo = texto.replace(/<[^>]*>/g, '').replace(/[^\d,]/g, '').replace(',', '.');
  return Number(limpo);
}

function semEspacosEspeciais(texto) {
  return texto.replace(/\s+/g, ' ').trim();
}

/* ==========================================================================
   Calculadora PGBL
   ========================================================================== */

function carregarPGBL() {
  const pagina = carregarPagina('calculadora-pgbl-2026.html');
  const digitar = (id, valor) => {
    const e = pagina.el(id);
    e.value = valor;
    e.disparar('input');
  };
  return { ...pagina, digitar };
}

// Renda de 144 mil com aporte de 12% (o teto): cenário em que o PGBL economiza
function carregarPGBL144Mil() {
  const pgbl = carregarPGBL();
  pgbl.digitar('rendaAnual', '144.000,00');
  pgbl.digitar('aporteSimuladoInput', '17.280,00');
  return pgbl;
}

// Linhas da tabela comparativa: { "IR Final Devido": [simp, compAtual, compPgbl], ... }
function linhasDaTabela(pgbl) {
  const html = pgbl.el('compTableBody').innerHTML;
  const linhas = {};
  for (const [, tr] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const celulas = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].trim());
    linhas[celulas[0]] = celulas.slice(1);
  }
  return linhas;
}

test('PGBL: banner não diz que a Simplificada vence quando a Completa já zera o IR', () => {
  const pgbl = carregarPGBL();
  pgbl.digitar('rendaAnual', '80.000,00');
  pgbl.digitar('despesasMedicas', '40.000,00');
  pgbl.digitar('aporteSimuladoInput', '9.600,00');
  assert.doesNotMatch(pgbl.el('diagnosisTitle').textContent, /Simplificada continua vencendo/);
  assert.match(pgbl.el('diagnosisTitle').textContent, /Completa/);
  assert.match(pgbl.el('diagnosisTitle').textContent, /zero/);
});

test('PGBL: banner não diz que a Simplificada vence quando a redução já zera a Simplificada', () => {
  const pgbl = carregarPGBL();
  pgbl.digitar('rendaAnual', '60.000,01');
  pgbl.digitar('aporteSimuladoInput', '7.200,00');
  assert.doesNotMatch(pgbl.el('diagnosisTitle').textContent, /Simplificada continua vencendo/);
  assert.match(pgbl.el('diagnosisTitle').textContent, /Simplificada/);
  assert.match(pgbl.el('diagnosisTitle').textContent, /zero/);
});

test('PGBL: tabela só marca "Completa (+ PGBL)" como melhor quando o aporte economiza', () => {
  const isenta = carregarPGBL();
  isenta.digitar('rendaAnual', '60.000,00');
  isenta.digitar('aporteSimuladoInput', '7.200,00');
  assert.doesNotMatch(isenta.el('thCompPgbl').innerHTML, /Melhor/);
  assert.match(isenta.el('thSimp').innerHTML, /Melhor/);

  const tetoUsado = carregarPGBL();
  tetoUsado.digitar('previdenciaJaAportada', '17.280,00');
  tetoUsado.digitar('aporteSimuladoInput', '1.000,00');
  assert.doesNotMatch(tetoUsado.el('thCompPgbl').innerHTML, /Melhor/);
  assert.match(tetoUsado.el('thCompAtual').innerHTML, /Melhor/);

  const economiza = carregarPGBL144Mil();
  assert.match(economiza.el('thCompPgbl').innerHTML, /Melhor/);
});

test('PGBL: INSS estimado inclui o 1/3 de férias no mês das férias', () => {
  const pgbl = carregarPGBL();
  pgbl.el('tabMensal').disparar('click');
  pgbl.digitar('salarioMensal', '6.000,00');
  pgbl.el('incluirFerias').checked = true;
  pgbl.el('incluirFerias').disparar('change');
  // 11 × 641,51 (salário de 6.000) + 921,51 (mês de férias: 6.000 + 2.000)
  assert.equal(pgbl.el('inssAnual').value, '7.978,12');
});

test('PGBL: ponto de equilíbrio só aparece no gráfico quando o aporte gera economia', () => {
  const isenta = carregarPGBL();
  isenta.digitar('rendaAnual', '60.000,00');
  assert.equal(isenta.el('legendBreakeven').style.display, 'none');
  assert.doesNotMatch(isenta.el('chartSvg').innerHTML, /fill="#dc2626"/);

  const alemDoTeto = carregarPGBL(); // ponto de equilíbrio de 9.000 com teto de 8.400
  alemDoTeto.el('autoInss').checked = false;
  alemDoTeto.el('autoInss').disparar('change');
  alemDoTeto.digitar('inssAnual', '5.000,00');
  alemDoTeto.digitar('rendaAnual', '70.000,00');
  assert.equal(alemDoTeto.el('legendBreakeven').style.display, 'none');
  assert.doesNotMatch(alemDoTeto.el('chartSvg').innerHTML, /fill="#dc2626"/);

  const economiza = carregarPGBL144Mil();
  assert.equal(economiza.el('legendBreakeven').style.display, 'inline-flex');
});

test('PGBL: INSS automático calcula faixa a faixa e arredonda cada mês ao centavo', () => {
  const teto = carregarPGBL();
  teto.digitar('rendaAnual', '101.706,60'); // 12 × 8.475,55
  assert.equal(teto.el('inssAnual').value, '11.857,08');

  const minimo = carregarPGBL();
  minimo.digitar('rendaAnual', '19.452,00'); // 12 × 1.621,00 -> 12 × 121,58
  assert.equal(minimo.el('inssAnual').value, '1.458,96');
});

test('PGBL: aporte ótimo zera o IR em vez de parar um pouco antes', () => {
  const pgbl = carregarPGBL();
  pgbl.el('autoInss').checked = false;
  pgbl.el('autoInss').disparar('change');
  pgbl.digitar('inssAnual', '10.000,00');
  pgbl.digitar('rendaAnual', '100.000,00');
  pgbl.digitar('despesasMedicas', '56.000,00');
  pgbl.el('btnUsarOtimo').disparar('click');
  const aporte = lerReais(pgbl.el('aporteSimuladoInput').value);
  assert.ok(aporte >= 4854.33 && aporte <= 4854.40, `aporte ótimo ${aporte}`);
  assert.equal(lerReais(linhasDaTabela(pgbl)['IR Final Devido'][2]), 0);
});

test('PGBL: na tabela, IR da tabela progressiva − redutor = IR final, ao centavo', () => {
  for (const renda of ['62.000,00', '70.000,00', '75.000,37', '88.199,99', '144.000,00']) {
    const pgbl = carregarPGBL();
    pgbl.digitar('rendaAnual', renda);
    const linhas = linhasDaTabela(pgbl);
    const bruto = linhas['IR pela Tabela Progressiva'].map(lerReais);
    const redutor = linhas['Redutor Anual 2026 (Lei 15.270/25)'].map(lerReais);
    const final = linhas['IR Final Devido'].map(lerReais);
    for (let i = 0; i < 3; i++) {
      assert.equal(Math.round((bruto[i] - redutor[i]) * 100), Math.round(final[i] * 100), `renda ${renda}, coluna ${i}`);
    }
  }
});

test('PGBL: com renda de 88.200,00 o redutor anual é zero', () => {
  const pgbl = carregarPGBL();
  pgbl.digitar('rendaAnual', '88.200,00');
  const redutor = linhasDaTabela(pgbl)['Redutor Anual 2026 (Lei 15.270/25)'].map(lerReais);
  assert.deepEqual(redutor, [0, 0, 0]);
});

test('PGBL: rótulo do slider diz "Limite restante" quando já há aporte no ano', () => {
  const semAporte = carregarPGBL144Mil();
  assert.match(semAporte.el('sliderMidLabel').textContent, /^Teto 12%/);
  // o rótulo do meio fica no meio do slider: o máximo é o dobro do limite
  assert.equal(Number(semAporte.el('aporteSlider').max), 2 * 17280);

  const comAporte = carregarPGBL144Mil();
  comAporte.digitar('previdenciaJaAportada', '5.000,00');
  assert.match(comAporte.el('sliderMidLabel').textContent, /^Limite restante/);
});

test('PGBL: valores iniciais escritos no HTML batem com o cálculo do cenário padrão', () => {
  const pgbl = carregarPGBL();
  for (const id of ['kpiLimiteRestante', 'kpiLimiteSub', 'kpiEconomiaReal', 'kpiRetornoFiscal', 'kpiModeloSub']) {
    const estatico = pgbl.html.match(new RegExp(`id="${id}">([^<]*)<`))[1];
    assert.equal(semEspacosEspeciais(estatico), semEspacosEspeciais(pgbl.el(id).textContent), id);
  }
});

test('PGBL: avisa quando o INSS informado é zero', () => {
  const pgbl = carregarPGBL144Mil();
  pgbl.el('autoInss').checked = false;
  pgbl.el('autoInss').disparar('change');
  pgbl.digitar('inssAnual', '0');
  assert.ok(!pgbl.el('warnInss').classList.contains('hidden'));
  assert.match(pgbl.el('warnInss').textContent, /INSS/);
});

test('PGBL: valor negativo digitado vale zero', () => {
  const pgbl = carregarPGBL();
  pgbl.digitar('rendaAnual', '-5000');
  assert.equal(semEspacosEspeciais(pgbl.el('kpiLimiteRestante').textContent), 'R$ 0,00');
});

test('PGBL: campo de meses volta ao valor usado no cálculo ao sair dele', () => {
  const pgbl = carregarPGBL();
  pgbl.el('tabMensal').disparar('click');
  pgbl.digitar('mesesTrabalhados', '20');
  pgbl.el('mesesTrabalhados').disparar('blur');
  assert.equal(String(pgbl.el('mesesTrabalhados').value), '12');
});

/* ==========================================================================
   Calculadora de salário (líquido -> bruto)
   ========================================================================== */

function carregarSalario() {
  const pagina = carregarPagina('calculadora-salario-bruto.html');
  // Valores iniciais dos campos, como no HTML
  pagina.el('input-dependentes').value = '0';
  pagina.el('input-outros-descontos').value = '0,00';
  pagina.el('input-deducao-extra').value = '0,00';
  pagina.el('input-verbas-isentas').value = '0,00';
  pagina.el('input-simplificado').checked = true;
  return pagina;
}

test('Salário: parseMoneyBR lê ponto de milhar sem centavos e rejeita negativos', () => {
  const s = carregarSalario();
  const casos = {
    '5.000': 5000, '12.000': 12000, '4.498,49': 4498.49, '5.000,00': 5000,
    '1.234.567': 1234567, '4500': 4500, '4500.50': 4500.5, '1,234.56': 1234.56,
    '-5000': 0, 'R$ -5.000,00': 0,
  };
  for (const [entrada, esperado] of Object.entries(casos)) {
    assert.equal(s.rodar(`parseMoneyBR(${JSON.stringify(entrada)})`), esperado, entrada);
  }
});

test('Salário: INSS arredonda meio centavo para cima', () => {
  const s = carregarSalario();
  assert.equal(s.rodar('calcularINSS2026(1621)'), 121.58);
  assert.equal(s.rodar('calcularINSS2026(3000)'), 248.6);
  assert.equal(s.rodar('calcularINSS2026(8475.55)'), 988.09);
});

test('Salário: inversão não puxa o bruto sistematicamente para baixo', () => {
  // Entre 5.000 e 7.350 a alíquota marginal chega a ~51%: dois a quatro brutos vizinhos dão o
  // mesmo líquido. Devolver sempre o menor deles dava viés médio de −R$ 0,009 nesta faixa.
  const s = carregarSalario();
  const viesMedio = s.rodar(`(() => {
    let soma = 0, n = 0;
    for (let c = 500000; c <= 735000; c += 137) {
      const liquido = calcularLiquidoDeBruto(c / 100, 0, 0, 0, 0, true, true).liquido;
      soma += encontrarBrutoPorLiquido(liquido).bruto - c / 100;
      n++;
    }
    return soma / n;
  })()`);
  assert.ok(Math.abs(viesMedio) < 0.003, `viés médio ${viesMedio}`);
});

test('Salário: inversão reproduz o líquido exato numa varredura ampla', () => {
  const s = carregarSalario();
  const falhas = s.rodar(`(() => {
    let falhas = 0;
    for (let c = 100000; c <= 2000000; c += 997) {
      for (const dep of [0, 2]) {
        const r = encontrarBrutoPorLiquido(c / 100, dep, 150, 0, 0, true);
        if (Math.abs(round2(r.liquido - c / 100)) > 0) falhas++;
      }
    }
    return falhas;
  })()`);
  assert.equal(falhas, 0);
});

test('Salário: selo de conferência reflete o resultado', () => {
  const s = carregarSalario();
  s.el('input-liquido').value = '4.498,49';
  s.rodar('atualizarCalculoMensal()');
  assert.match(s.el('badge-conferencia').textContent, /Conferido/);

  s.el('input-liquido').value = '1.000,00';
  s.el('input-verbas-isentas').value = '2.000,00';
  s.rodar('atualizarCalculoMensal()');
  assert.match(s.el('badge-conferencia').textContent, /Não confere/);
  assert.doesNotMatch(s.el('tbl-liquido-ref').textContent, /arredondamento/);
});

test('Salário: aviso de teto do INSS aparece quando o desconto chega ao máximo', () => {
  const s = carregarSalario();
  const liquido = s.rodar('calcularLiquidoDeBruto(8475.55, 2, 0, 0, 0, true).liquido');
  s.el('input-liquido').value = s.rodar(`formatNumberBR(${liquido})`);
  s.el('input-dependentes').value = '2';
  s.rodar('atualizarCalculoMensal()');
  assert.equal(s.el('tbl-inss-teto-aviso').classList.contains('hidden'), false);
});

test('Salário: pensão/previdência indica quando o desconto simplificado a substituiu', () => {
  const s = carregarSalario();
  s.el('input-liquido').value = '2.500,00';
  s.el('input-deducao-extra').value = '300,00';
  s.rodar('atualizarCalculoMensal()');
  assert.match(s.el('tbl-deducao-extra-ref').textContent, /simplificado/);
});

test('Salário: consolidado mostra as parcelas salvas e separa o 13º do ajuste anual', () => {
  const s = carregarSalario();
  s.rodar(`
    estadoAnual.linhas[0] = { liquido: 5000, outros: 200, dependentes: 2, deducaoExtra: 1000, verbasIsentas: 500, usarSimplificado: false };
    estadoAnual.linhas[12] = { liquido: 4000, outros: 0, dependentes: 0, deducaoExtra: 0, verbasIsentas: 0, usarSimplificado: true };
    renderizarTabelaAnual();
    exportarCSV();
  `);
  const jan = s.rodar('calcularResultadoLinha(estadoAnual.linhas[0])');
  const decimo = s.rodar('calcularResultadoLinha(estadoAnual.linhas[12])');

  // Tabela: subtotal Jan–Dez sem o 13º e campos editáveis das parcelas salvas
  assert.equal(s.el('tfoot-jandez-bruto').textContent, s.rodar(`formatBRL(${jan.bruto})`));
  assert.equal(s.el('anual-jandez-bruto').textContent.includes(s.rodar(`formatBRL(${jan.bruto})`)), true);
  const linhaJan = s.criados.find(e => e.innerHTML.includes('Janeiro/2026'));
  assert.match(linhaJan.innerHTML, /atualizarLinhaAnual\(0, 'deducaoExtra'/);
  assert.match(linhaJan.innerHTML, /atualizarLinhaAnual\(0, 'verbasIsentas'/);
  assert.match(linhaJan.innerHTML, /atualizarDependentesLinha\(0,/);

  // CSV: colunas novas, identidade contábil fechando e subtotal Jan–Dez
  const linhas = s.blobs[0].replace('﻿', '').split('\r\n').map(l => l.split(';'));
  const cab = linhas[0];
  const col = nome => cab.indexOf(nome);
  for (const nome of ['Dependentes', 'Pensão/Prev. Dedutível (R$)', 'Verbas Isentas (R$)', 'Desconto Simplificado']) {
    assert.ok(col(nome) >= 0, `coluna ${nome}`);
  }
  const num = t => Number(t.replace(/\./g, '').replace(',', '.'));
  const janeiro = linhas.find(l => l[0] === 'Janeiro/2026');
  const liquidoFechado = num(janeiro[col('Salário Bruto Estimado (R$)')]) + num(janeiro[col('Verbas Isentas (R$)')])
    - num(janeiro[col('INSS 2026 (R$)')]) - num(janeiro[col('IRRF 2026 (R$)')])
    - num(janeiro[col('Pensão/Prev. Dedutível (R$)')]) - num(janeiro[col('Outros Descontos (R$)')]);
  assert.equal(Math.round(liquidoFechado * 100), Math.round(num(janeiro[col('Líquido Recebido (R$)')]) * 100));

  const subtotal = linhas.find(l => l[0].startsWith('Subtotal Jan–Dez'));
  const total = linhas.find(l => l[0].startsWith('TOTAL 2026'));
  assert.equal(num(subtotal[col('Salário Bruto Estimado (R$)')]), jan.bruto);
  assert.equal(Math.round(num(total[col('Salário Bruto Estimado (R$)')]) * 100), Math.round((jan.bruto + decimo.bruto) * 100));
});

/* ==========================================================================
   Calculadora de investimentos (CDB, fundos, LCI/LCA)
   ========================================================================== */

function carregarInvestimentos() {
  const pagina = carregarPagina('calculadora-investimentos.html');
  const digitar = (id, valor) => {
    const e = pagina.el(id);
    e.value = valor;
    e.disparar('input');
  };
  // Roda o motor de cálculo dentro da página e devolve um objeto deste contexto
  const simular = (produto, cenario) =>
    JSON.parse(pagina.rodar(`JSON.stringify(simularInvestimento(${JSON.stringify(produto)}, ${JSON.stringify(cenario)}))`));
  return { ...pagina, digitar, simular };
}

const CENARIO_2027 = { valorInicial: 10000, dataInicio: '2027-01-01', dataResgate: '2028-01-01', cdi: 13.65, ipca: 5.32 };
const quase = (real, esperado, tolerancia, msg) =>
  assert.ok(Math.abs(real - esperado) <= tolerancia, `${msg ?? ''} esperado ${esperado}, veio ${real}`);

test('Investimentos: calendário conta 251 dias úteis em 2027 (feriados nacionais)', () => {
  const inv = carregarInvestimentos();
  // 261 dias de semana menos 10 feriados em dia de semana (Carnaval 8 e 9/2, Sexta-feira Santa 26/3, Corpus Christi 27/5...)
  assert.equal(inv.rodar("contarDiasUteis('2027-01-01', '2028-01-01')"), 251);
  assert.equal(inv.rodar("ehDiaUtil(paraDia('2027-02-09'))"), false); // terça de Carnaval
  assert.equal(inv.rodar("ehDiaUtil(paraDia('2027-11-20'))"), false); // sábado
  assert.equal(inv.rodar("ehDiaUtil(paraDia('2026-11-20'))"), false); // Consciência Negra numa sexta
  assert.equal(inv.rodar("ehDiaUtil(paraDia('2027-02-10'))"), true);  // quarta de Cinzas
});

test('Investimentos: IR regressivo muda de faixa em 180, 360 e 720 dias corridos', () => {
  const inv = carregarInvestimentos();
  const aliq = (tipo, dias) => inv.rodar(`aliquotaIR({ tipo: '${tipo}', tributacao: 'isento' }, ${dias})`);
  const esperadoRF = { 1: 0.225, 180: 0.225, 181: 0.2, 360: 0.2, 361: 0.175, 720: 0.175, 721: 0.15, 3000: 0.15 };
  for (const [dias, a] of Object.entries(esperadoRF)) {
    assert.equal(aliq('cdb', dias), a, `CDB ${dias} dias`);
    assert.equal(aliq('fundo_lp', dias), a, `fundo LP ${dias} dias`);
  }
  assert.equal(aliq('fundo_cp', 180), 0.225);
  assert.equal(aliq('fundo_cp', 181), 0.2);
  assert.equal(aliq('fundo_cp', 3000), 0.2);
  assert.equal(aliq('fundo_acoes', 10), 0.15);
  assert.equal(aliq('isento', 10), 0);
  assert.equal(inv.rodar("aliquotaIR({ tipo: 'isento', tributacao: '5' }, 10)"), 0.05);
});

test('Investimentos: IOF regressivo segue o anexo do Decreto 6.306/2007', () => {
  const inv = carregarInvestimentos();
  const casos = { 0: 0, 1: 0.96, 2: 0.93, 10: 0.66, 15: 0.5, 16: 0.46, 28: 0.06, 29: 0.03, 30: 0, 400: 0 };
  for (const [dias, p] of Object.entries(casos)) {
    assert.equal(inv.rodar(`percentualIOF(${dias})`), p, `${dias} dias`);
  }
  // O anexo inteiro segue a regra de 1% ao dia, truncada: floor((30 − dias) × 100 / 30)
  for (let dias = 1; dias <= 29; dias++) {
    assert.equal(inv.rodar(`percentualIOF(${dias})`), Math.floor((30 - dias) * 100 / 30) / 100, `${dias} dias`);
  }
});

test('Investimentos: data de resgate soma dias, meses (respeitando o fim do mês) e anos', () => {
  const inv = carregarInvestimentos();
  assert.equal(inv.rodar("calcularDataResgate('2026-12-16', 100, 'dias')"), '2027-03-26');
  assert.equal(inv.rodar("calcularDataResgate('2027-01-31', 1, 'meses')"), '2027-02-28');
  assert.equal(inv.rodar("calcularDataResgate('2028-02-29', 1, 'anos')"), '2029-02-28');
  assert.equal(inv.rodar("calcularDataResgate('2026-12-16', 2, 'anos')"), '2028-12-16');
});

test('Investimentos: CDB prefixado bate com a fórmula fechada (base 252, IR de 17,5%)', () => {
  const inv = carregarInvestimentos();
  const r = inv.simular({ tipo: 'cdb', indexador: 'pre', taxa: 12 }, CENARIO_2027);
  const bruto = 10000 * 1.12 ** (251 / 252);
  assert.equal(r.diasCorridos, 365);
  assert.equal(r.diasUteis, 251);
  assert.equal(r.aliquotaIR, 0.175);
  quase(r.valorBruto, bruto, 1e-6, 'bruto');
  quase(r.irTotal, 0.175 * (bruto - 10000), 1e-6, 'IR');
  quase(r.valorLiquido, bruto - 0.175 * (bruto - 10000), 1e-6, 'líquido');
  assert.equal(r.iof, 0);
});

test('Investimentos: % do CDI, CDI + taxa e IPCA + taxa usam a fórmula de mercado', () => {
  const inv = carregarInvestimentos();
  const fatorDI = 1.1365 ** (1 / 252) - 1;
  const pct = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 110 }, CENARIO_2027);
  quase(pct.valorBruto, 10000 * (1 + 1.1 * fatorDI) ** 251, 1e-6, '110% do CDI');
  const mais = inv.simular({ tipo: 'cdb', indexador: 'cdi_mais', taxa: 1 }, CENARIO_2027);
  quase(mais.valorBruto, 10000 * (1.1365 * 1.01) ** (251 / 252), 1e-6, 'CDI + 1%');
  const ipca = inv.simular({ tipo: 'cdb', indexador: 'ipca', taxa: 6 }, CENARIO_2027);
  quase(ipca.valorBruto, 10000 * (1.0532 * 1.06) ** (251 / 252), 1e-6, 'IPCA + 6%');
});

test('Investimentos: CDB resgatado em 10 dias paga IOF sobre o rendimento antes do IR', () => {
  const inv = carregarInvestimentos();
  const r = inv.simular({ tipo: 'cdb', indexador: 'pre', taxa: 12 },
    { ...CENARIO_2027, dataInicio: '2027-03-01', dataResgate: '2027-03-11' });
  const ganho = 10000 * (1.12 ** (8 / 252) - 1); // 8 dias úteis de 1 a 10/3
  quase(r.iof, 0.66 * ganho, 1e-9, 'IOF');
  quase(r.irTotal, 0.225 * (ganho - 0.66 * ganho), 1e-9, 'IR');
});

test('Investimentos: LCI/LCA isenta não paga IR; emitida a partir de 2027 paga 5%', () => {
  const inv = carregarInvestimentos();
  const cdb = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 95 }, CENARIO_2027);
  const isenta = inv.simular({ tipo: 'isento', indexador: 'cdi', taxa: 95, tributacao: 'isento' }, CENARIO_2027);
  const com5 = inv.simular({ tipo: 'isento', indexador: 'cdi', taxa: 95, tributacao: '5' }, CENARIO_2027);
  quase(isenta.valorBruto, cdb.valorBruto, 1e-9, 'mesmo bruto');
  assert.equal(isenta.irTotal, 0);
  quase(isenta.valorLiquido, isenta.valorBruto, 1e-9);
  quase(com5.irTotal, 0.05 * com5.rendimentoBruto, 1e-9, 'IR de 5%');
  // Sem IOF: a LCA tem alíquota zero (Decreto 6.306/2007, art. 32, § 2º, V) e a carência
  // mínima de 6 meses impede resgatar LCI ou LCA antes de 30 dias
  const curta = inv.simular({ tipo: 'isento', indexador: 'pre', taxa: 12, tributacao: 'isento' },
    { ...CENARIO_2027, dataResgate: '2027-01-11' });
  assert.equal(curta.iof, 0);
});

test('Investimentos: CDB equivalente de um CDB % do CDI é a própria taxa e reproduz o líquido da LCI', () => {
  const inv = carregarInvestimentos();
  const cenario = { ...CENARIO_2027, dataResgate: '2029-01-01' };
  const cdb = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 110 }, cenario);
  quase(cdb.cdbEquivalente, 110, 1e-9, 'CDB 110%');

  const lci = inv.simular({ tipo: 'isento', indexador: 'cdi', taxa: 92, tributacao: 'isento' }, cenario);
  assert.ok(lci.cdbEquivalente > 92, `equivalente ${lci.cdbEquivalente}`);
  const espelho = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: lci.cdbEquivalente }, cenario);
  quase(espelho.valorLiquido, lci.valorLiquido, 1e-6, 'CDB equivalente rende o mesmo líquido');
});

test('Investimentos: fundo sem taxa e sem come-cotas no período rende igual ao CDB', () => {
  const inv = carregarInvestimentos();
  const cenario = { ...CENARIO_2027, dataInicio: '2027-06-01', dataResgate: '2027-10-01' };
  const cdb = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 100 }, cenario);
  const fundo = inv.simular({ tipo: 'fundo_lp', indexador: 'cdi', taxa: 100, taxaAdm: 0 }, cenario);
  assert.equal(fundo.comeCotas.length, 0);
  quase(fundo.valorLiquido, cdb.valorLiquido, 1e-9);
  // taxa de administração de 1% a.a. provisionada à razão de 1/252 por dia útil
  const comTaxa = inv.simular({ tipo: 'fundo_lp', indexador: 'cdi', taxa: 100, taxaAdm: 1 }, cenario);
  assert.ok(comTaxa.valorLiquido < fundo.valorLiquido);
  assert.ok(comTaxa.taxaAdmPaga > 0);
  const n = inv.rodar("contarDiasUteis('2027-06-01', '2027-10-01')");
  const diaria = 1.1365 ** (1 / 252) - 1;
  quase(comTaxa.valorBruto, 10000 * (1 + diaria - 0.01 / 252) ** n, 1e-6, 'taxa de adm. sobre o patrimônio, por dia útil');
});

test('Investimentos: come-cotas no último dia útil de maio e novembro, 15% no longo prazo e 20% no curto', () => {
  const inv = carregarInvestimentos();
  const cenario = { ...CENARIO_2027, dataInicio: '2027-01-04', dataResgate: '2028-01-04' };
  const lp = inv.simular({ tipo: 'fundo_lp', indexador: 'pre', taxa: 12, taxaAdm: 0 }, cenario);
  assert.deepEqual(lp.comeCotas.map(c => c.data), ['2027-05-31', '2027-11-30']);
  // A cota de fechamento de 31/5 rende até o dia útil anterior: o CDI de 31/5 só entra na cota de 1º/6
  const n1 = inv.rodar("contarDiasUteis('2027-01-04', '2027-05-31')");
  const ganho1 = 10000 * (1.12 ** (n1 / 252) - 1);
  quase(lp.comeCotas[0].valor, 0.15 * ganho1, 1e-9, '1º come-cotas LP');

  const cp = inv.simular({ tipo: 'fundo_cp', indexador: 'pre', taxa: 12, taxaAdm: 0 }, cenario);
  quase(cp.comeCotas[0].valor, 0.20 * ganho1, 1e-9, '1º come-cotas CP');

  // 31/5/2029 é Corpus Christi: o come-cotas cai na quarta, 30/5
  const r2029 = inv.simular({ tipo: 'fundo_lp', indexador: 'pre', taxa: 12, taxaAdm: 0 },
    { ...CENARIO_2027, dataInicio: '2029-01-02', dataResgate: '2029-07-02' });
  assert.deepEqual(r2029.comeCotas.map(c => c.data), ['2029-05-30']);
});

test('Investimentos: come-cotas antecipa o IR e deixa o fundo atrás do CDB de mesma taxa', () => {
  const inv = carregarInvestimentos();
  const cenario = { ...CENARIO_2027, dataResgate: '2029-01-01' };
  const cdb = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 100 }, cenario);
  const fundo = inv.simular({ tipo: 'fundo_lp', indexador: 'cdi', taxa: 100, taxaAdm: 0 }, cenario);
  assert.equal(fundo.comeCotas.length, 4);
  assert.ok(fundo.valorLiquido < cdb.valorLiquido, 'come-cotas custa rendimento');
  // Com alíquota final de 15%, igual à do come-cotas, cada período entre cobranças multiplica
  // o saldo líquido por 0,85 × g + 0,15, sendo g o fator do CDI no período. Cada cobrança usa a
  // cota de fechamento do dia, que ainda não tem o rendimento desse dia.
  const diaria = 1.1365 ** (1 / 252) - 1;
  const limites = ['2027-01-01', '2027-05-31', '2027-11-30', '2028-05-31', '2028-11-30', '2029-01-01'];
  let esperado = 10000;
  for (let i = 0; i < limites.length - 1; i++) {
    const n = inv.rodar(`contarDiasUteis('${limites[i]}', '${limites[i + 1]}')`);
    esperado *= 0.85 * (1 + diaria) ** n + 0.15;
  }
  quase(fundo.valorLiquido, esperado, 1e-6, 'fórmula fechada do come-cotas');
  // Acima de 720 dias a alíquota final é 15%, a mesma do come-cotas: o IR total fica perto de 15% do ganho
  quase(fundo.irTotal / fundo.rendimentoBruto, 0.15, 0.001, 'IR efetivo');
});

test('Investimentos: fundo de ações paga 15% só no resgate, sem come-cotas e sem IOF', () => {
  const inv = carregarInvestimentos();
  const r = inv.simular({ tipo: 'fundo_acoes', indexador: 'pre', taxa: 15, taxaAdm: 0 },
    { ...CENARIO_2027, dataResgate: '2029-01-01' });
  assert.equal(r.comeCotas.length, 0);
  quase(r.irTotal, 0.15 * r.rendimentoBruto, 1e-9);
  const curto = inv.simular({ tipo: 'fundo_acoes', indexador: 'pre', taxa: 15, taxaAdm: 0 },
    { ...CENARIO_2027, dataResgate: '2027-01-11' });
  assert.equal(curto.iof, 0);
});

test('Investimentos: valor bruto = líquido + IOF + IR em todos os tipos', () => {
  const inv = carregarInvestimentos();
  const produtos = [
    { tipo: 'cdb', indexador: 'cdi', taxa: 110 },
    { tipo: 'isento', indexador: 'ipca', taxa: 6, tributacao: '5' },
    { tipo: 'fundo_lp', indexador: 'cdi_mais', taxa: 1, taxaAdm: 1.5 },
    { tipo: 'fundo_cp', indexador: 'cdi', taxa: 100, taxaAdm: 0.5 },
    { tipo: 'fundo_acoes', indexador: 'pre', taxa: 15, taxaAdm: 2 },
  ];
  for (const resgate of ['2027-01-20', '2027-08-15', '2029-03-10']) {
    for (const p of produtos) {
      const r = inv.simular(p, { ...CENARIO_2027, dataResgate: resgate });
      quase(r.valorBruto, r.valorLiquido + r.iof + r.irTotal, 1e-9, `${p.tipo} ${resgate}`);
      quase(r.irTotal, r.irComeCotas + r.irResgate, 1e-9, `${p.tipo} ${resgate}`);
    }
  }
});

test('Investimentos: série do gráfico termina no líquido e mostra o salto de faixa do IR em 181 dias', () => {
  const inv = carregarInvestimentos();
  const r = inv.simular({ tipo: 'cdb', indexador: 'cdi', taxa: 100 }, CENARIO_2027);
  const ultimo = r.serie[r.serie.length - 1];
  assert.equal(ultimo.dia, 365);
  quase(ultimo.liquido, r.valorLiquido, 1e-9);
  const dia = d => r.serie.find(p => p.dia === d).liquido;
  assert.ok(dia(181) - dia(180) > 0.2 * (dia(180) - dia(179)), 'degrau na troca de 22,5% para 20%');
});

test('Investimentos: avisa prazo mínimo da LCI/LCA e IOF antes de 30 dias', () => {
  const inv = carregarInvestimentos();
  const avisos = (produto, resgate) =>
    inv.rodar(`avisosDoProduto(${JSON.stringify(produto)}, ${JSON.stringify({ ...CENARIO_2027, dataResgate: resgate })})`).join(' ');
  assert.match(avisos({ tipo: 'isento', indexador: 'cdi', taxa: 92 }, '2027-04-01'), /6 meses/);
  assert.doesNotMatch(avisos({ tipo: 'isento', indexador: 'cdi', taxa: 92 }, '2027-07-01'), /6 meses/);
  assert.match(avisos({ tipo: 'isento', indexador: 'ipca', taxa: 6 }, '2027-07-01'), /IPCA/);
  assert.match(avisos({ tipo: 'cdb', indexador: 'cdi', taxa: 100 }, '2027-01-20'), /IOF/);
  assert.equal(avisos({ tipo: 'cdb', indexador: 'cdi', taxa: 100 }, '2027-03-01'), '');
  // Aplicação em 2027 marcada como isenta: a Lei 15.588/2026 já foi publicada (DOU de 16/12/2026)
  const isenta2027 = avisos({ tipo: 'isento', indexador: 'cdi', taxa: 92, tributacao: 'isento' }, '2027-07-01');
  assert.match(isenta2027, /Lei 15\.588\/2026/);
  assert.doesNotMatch(isenta2027, /for sancionad/);
});

test('Investimentos: tabela ordena do maior para o menor líquido e destaca o melhor', () => {
  const inv = carregarInvestimentos();
  inv.digitar('valorInicial', '10.000,00');
  inv.digitar('cdi', '13,65');
  inv.rodar(`
    estado.produtos = [
      { id: 1, cor: 0, nome: 'CDB fraco', tipo: 'cdb', indexador: 'cdi', taxa: 90, taxaAdm: 0, tributacao: 'isento' },
      { id: 2, cor: 1, nome: 'CDB forte', tipo: 'cdb', indexador: 'cdi', taxa: 120, taxaAdm: 0, tributacao: 'isento' },
      { id: 3, cor: 2, nome: 'LCA <b>x</b>', tipo: 'isento', indexador: 'cdi', taxa: 95, taxaAdm: 0, tributacao: 'isento' },
    ];
    renderizarProdutos();
    atualizar();
  `);
  const corpo = inv.el('rankingCorpo').innerHTML;
  const posicao = nome => corpo.indexOf(nome);
  assert.ok(posicao('CDB forte') < posicao('LCA &lt;b&gt;x&lt;/b&gt;'));
  assert.ok(posicao('LCA &lt;b&gt;x&lt;/b&gt;') < posicao('CDB fraco'));
  assert.doesNotMatch(corpo, /<b>x<\/b>/, 'nome escapado');
  assert.match(inv.el('kpiMelhorNome').textContent, /CDB forte/);
});

test('Investimentos: campos globais recalculam e valor negativo vale zero', () => {
  const inv = carregarInvestimentos();
  inv.digitar('dataInicio', '2027-01-01');
  inv.digitar('prazoQuantidade', '365');
  inv.el('prazoUnidade').value = 'dias';
  inv.el('prazoUnidade').disparar('change');
  assert.match(inv.el('resumoPrazo').textContent, /01\/01\/2028/);
  assert.match(inv.el('resumoPrazo').textContent, /251 dias úteis/);
  inv.digitar('valorInicial', '-5000');
  assert.equal(semEspacosEspeciais(inv.el('kpiMelhorValor').textContent), 'R$ 0,00');
});

/* --------------------------------------------------------------------------
   Investimentos: correções da revisão de dez/2026
   -------------------------------------------------------------------------- */

const FUNDO_LP_CDI = { tipo: 'fundo_lp', indexador: 'cdi', taxa: 100, taxaAdm: 0 };
const FUNDO_CP_CDI = { tipo: 'fundo_cp', indexador: 'cdi', taxa: 100, taxaAdm: 0 };
const CDB_CDI = { tipo: 'cdb', indexador: 'cdi', taxa: 100 };

test('Investimentos: come-cotas não incide no dia da aplicação nem no dia do resgate', () => {
  const inv = carregarInvestimentos();
  // Aplicação em 31/5: a cota de fechamento desse dia é a própria cota de compra, sem rendimento
  const noDia = inv.simular(FUNDO_LP_CDI, { ...CENARIO_2027, dataInicio: '2027-05-31', dataResgate: '2028-05-31' });
  assert.deepEqual(noDia.comeCotas.map(c => c.data), ['2027-11-30']);
  // Aplicação no sábado 29/5: só começa a render na segunda, 31/5
  const sabado = inv.simular(FUNDO_LP_CDI, { ...CENARIO_2027, dataInicio: '2027-05-29', dataResgate: '2027-06-01' });
  assert.equal(sabado.comeCotas.length, 0);
  // Sem come-cotas no período, o fundo sem taxa rende o mesmo que o CDB
  const cenario = { ...CENARIO_2027, dataInicio: '2027-05-31', dataResgate: '2027-06-01' };
  quase(inv.simular(FUNDO_LP_CDI, cenario).valorLiquido, inv.simular(CDB_CDI, cenario).valorLiquido, 1e-9);
});

test('Investimentos: come-cotas antes de 30 dias tira da base o IOF provisionado (IN RFB 1.585/2015, art. 9º, § 3º)', () => {
  const inv = carregarInvestimentos();
  const cenario = { ...CENARIO_2027, dataInicio: '2027-05-25', dataResgate: '2027-06-01' };
  const fundo = inv.simular(FUNDO_LP_CDI, cenario);
  const diaria = 1.1365 ** (1 / 252) - 1;
  // Até a cota de 31/5 rendem 25, 26 e 28/5 (27/5 é Corpus Christi); 31/5 rende depois da cobrança
  const g1 = (1 + diaria) ** 3 - 1;
  const baseComeCotas = 10000 * g1 * (1 - 0.80);      // 6 dias: um resgate pagaria 80% de IOF
  const irComeCotas = 0.15 * baseComeCotas;
  const cotas = 10000 - irComeCotas / (1 + g1);
  const saldo = cotas * (1 + diaria) ** 4;
  const ganho = saldo - cotas;
  const iof = 0.76 * ganho;                            // resgate em 7 dias
  // No resgate, o IR de 22,5% vale para todo o ganho sem o IOF; desconta-se o que o come-cotas já antecipou
  const irResgate = 0.225 * (ganho - iof) - 0.15 * cotas * g1 * (1 - 0.80);
  assert.equal(fundo.comeCotas.length, 1);
  quase(fundo.irComeCotas, irComeCotas, 1e-9, 'IR do come-cotas');
  quase(fundo.iof, iof, 1e-9, 'IOF');
  quase(fundo.irResgate, irResgate, 1e-9, 'IR no resgate');
  quase(fundo.valorLiquido, saldo - iof - irResgate, 1e-9, 'líquido');
});

test('Investimentos: impostos nunca passam do rendimento, mesmo com come-cotas e IOF juntos', () => {
  const inv = carregarInvestimentos();
  for (const inicio of ['2027-05-17', '2027-05-25', '2027-05-28', '2027-05-29', '2027-05-31', '2027-11-26', '2027-11-30']) {
    for (const prazo of [1, 2, 5, 7, 10, 20, 29, 30, 45]) {
      const dataResgate = inv.rodar(`calcularDataResgate('${inicio}', ${prazo}, 'dias')`);
      const cenario = { ...CENARIO_2027, dataInicio: inicio, dataResgate };
      const cdb = inv.simular(CDB_CDI, cenario);
      for (const produto of [FUNDO_LP_CDI, FUNDO_CP_CDI]) {
        const r = inv.simular(produto, cenario);
        const caso = `${produto.tipo} de ${inicio} a ${dataResgate}`;
        assert.ok(r.iof + r.irTotal <= r.rendimentoBruto + 1e-9, `${caso}: impostos acima do rendimento`);
        assert.ok(r.valorLiquido >= 10000, `${caso}: prejuízo com taxa positiva`);
        // Sem taxa de administração, o fundo só se afasta do CDB pelo rendimento das cotas que o come-cotas leva
        quase(r.valorLiquido, cdb.valorLiquido, 0.05, `${caso}: líquido longe do CDB`);
      }
    }
  }
});

test('Investimentos: ponto com 3 casas é decimal em taxas e em "0.xxx"; milhar só em reais', () => {
  const inv = carregarInvestimentos();
  const taxa = t => inv.rodar(`parseTaxa(${JSON.stringify(t)})`);
  const reais = t => inv.rodar(`parseBRL(${JSON.stringify(t)})`);
  assert.equal(taxa('0.125'), 0.125);
  assert.equal(taxa('13.650'), 13.65);
  assert.equal(taxa('13,65'), 13.65);
  assert.equal(taxa('-1'), 0);
  assert.equal(reais('0.500'), 0.5);
  assert.equal(reais('1.500'), 1500);
  assert.equal(reais('10.000,50'), 10000.5);
  assert.equal(reais('1,234.56'), 1234.56);
  assert.equal(reais('1.000.000'), 1000000);
  assert.equal(reais('1,000,000'), 1000000);
  // O campo de CDI usa a leitura de taxa
  inv.digitar('cdi', '13.650');
  assert.equal(inv.rodar('estado.cdi'), 13.65);
});

test('Investimentos: sem valor aplicado ou sem dia útil, a rentabilidade anual aparece como "—"', () => {
  const inv = carregarInvestimentos();
  const zero = inv.simular(CDB_CDI, { ...CENARIO_2027, valorInicial: 0 });
  assert.equal(zero.rentLiquidaAnual, null);
  assert.equal(zero.rentRealAnual, null);
  // Sábado a domingo: nenhum dia útil
  const fimDeSemana = inv.simular(CDB_CDI, { ...CENARIO_2027, dataInicio: '2027-01-02', dataResgate: '2027-01-03' });
  assert.equal(fimDeSemana.rentRealAnual, null);
  inv.digitar('valorInicial', '0');
  assert.equal(inv.el('kpiRentAnual').textContent, '—');
  assert.doesNotMatch(inv.el('rankingCorpo').innerHTML, /-\d+,\d+%/);
});

test('Investimentos: taxa de administração maior que o rendimento zera a cota sem deixá-la negativa', () => {
  const inv = carregarInvestimentos();
  const r = inv.simular({ tipo: 'fundo_lp', indexador: 'cdi', taxa: 0, taxaAdm: 30000 },
    { ...CENARIO_2027, dataInicio: '2027-03-01', dataResgate: '2027-03-08' });
  assert.equal(r.valorLiquido, 0);
  assert.equal(r.rentLiquidaAnual, -1);
  assert.ok(r.taxaAdmPaga <= 10000 + 1e-9, `taxa paga ${r.taxaAdmPaga}`);
});

test('Investimentos: eixo Y do gráfico não repete rótulos em prazos curtos nem em valores altos', () => {
  const inv = carregarInvestimentos();
  const casos = [[10000, 10025.5], [10000, 10005.1], [100, 100.05], [1e6, 1.01e6], [10000, 35000], [10000, 10000], [5e7, 5.0002e7]];
  for (const [minimo, maximo] of casos) {
    for (const alvo of [4, 5]) {
      const rotulos = JSON.parse(inv.rodar(`JSON.stringify(rotulosEixoY(escalaBonita(${minimo}, ${maximo}, ${alvo})).map(t => t.rotulo))`));
      assert.equal(new Set(rotulos).size, rotulos.length, `${minimo}–${maximo}: ${rotulos.join(' | ')}`);
    }
  }
});

test('Investimentos: valor que arredonda para zero não aparece como "-R$ 0,00"', () => {
  const inv = carregarInvestimentos();
  assert.equal(semEspacosEspeciais(inv.rodar('formatBRL(-0.001)')), 'R$ 0,00');
  assert.equal(semEspacosEspeciais(inv.rodar('formatDesconto(0.001)')), 'R$ 0,00');
  assert.equal(semEspacosEspeciais(inv.rodar('formatDesconto(1.5)')), '-R$ 1,50');
});

test('Investimentos: taxa com 3 casas aparece inteira ao sair do campo', () => {
  const inv = carregarInvestimentos();
  assert.equal(inv.rodar('fmtTaxa.format(0.375)'), '0,375');
  assert.equal(inv.rodar('fmtTaxa.format(110)'), '110');
});

test('Investimentos: trocar a unidade do prazo ajusta o campo ao prazo usado no cálculo', () => {
  const inv = carregarInvestimentos();
  inv.el('prazoUnidade').value = 'dias';
  inv.el('prazoUnidade').disparar('change');
  inv.digitar('prazoQuantidade', '100');
  inv.el('prazoUnidade').value = 'anos';
  inv.el('prazoUnidade').disparar('change');
  assert.equal(inv.el('prazoQuantidade').value, '50');
  assert.equal(inv.rodar('estado.prazoQuantidade'), 50);
});

test('Investimentos: estado salvo com valores inválidos volta ao padrão', () => {
  const inv = carregarInvestimentos();
  const estado = JSON.parse(inv.rodar(`
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      valorInicial: null, prazoQuantidade: -5, prazoUnidade: 'anos', cdi: null, ipca: '7',
      produtos: [{ id: 1, cor: 0, tipo: 'cdb', indexador: 'cdi', taxa: -10, taxaAdm: null, tributacao: 'x' }],
    }));
    carregarEstado();
    JSON.stringify(estado);
  `));
  assert.equal(estado.valorInicial, 0);
  assert.equal(estado.cdi, 0);
  assert.equal(estado.ipca, 0, 'IPCA salvo como texto é descartado');
  assert.equal(estado.prazoQuantidade, 2);
  assert.deepEqual(estado.produtos.map(p => p.taxa), [0], 'produto inválido descartado, lista padrão mantida');

  const duplicados = JSON.parse(inv.rodar(`
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      produtos: [
        { id: 7, cor: 0, nome: '', tipo: 'cdb', indexador: 'cdi', taxa: 100, taxaAdm: 0, tributacao: 'isento' },
        { id: 7, cor: 1, nome: '', tipo: 'cdb', indexador: 'cdi', taxa: 105, taxaAdm: 0, tributacao: 'isento' },
      ],
    }));
    carregarEstado();
    JSON.stringify(estado.produtos.map(p => p.id));
  `));
  assert.deepEqual(duplicados, [1], 'ids repetidos descartam a lista salva');
});

test('Investimentos: trocar fundo de renda fixa por fundo de ações leva a taxa de administração ao padrão', () => {
  const inv = carregarInvestimentos();
  const trocar = (taxaAdm) => inv.rodar(`(() => {
    const p = novoProduto(9, 0, { tipo: 'fundo_lp', taxaAdm: ${taxaAdm} });
    mudarTipo(p, 'fundo_acoes');
    return p.taxaAdm;
  })()`);
  assert.equal(trocar(0.5), 2, 'taxa ainda no padrão do fundo de renda fixa');
  assert.equal(trocar(0.8), 0.8, 'taxa digitada pelo usuário é mantida');
});

test('Investimentos: data da aplicação apagada volta à data usada ao sair do campo', () => {
  const inv = carregarInvestimentos();
  inv.digitar('dataInicio', '2027-01-01');
  inv.digitar('dataInicio', '');
  inv.el('dataInicio').disparar('blur');
  assert.equal(inv.el('dataInicio').value, '2027-01-01');
});

test('Investimentos: avisa quando a aplicação ou o resgate cai em dia sem expediente', () => {
  const inv = carregarInvestimentos();
  inv.el('prazoUnidade').value = 'anos';
  inv.el('prazoUnidade').disparar('change');
  inv.digitar('prazoQuantidade', '2');
  inv.digitar('dataInicio', '2026-12-16');          // resgate em 16/12/2028, um sábado
  const aviso = inv.el('avisoDatas');
  assert.match(aviso.textContent, /sábado/);
  assert.match(aviso.textContent, /18\/12\/2028/);
  assert.ok(!aviso.classList.contains('hidden'));
  inv.digitar('dataInicio', '2027-03-01');          // 01/03/2027 e 01/03/2029 são dias úteis
  assert.equal(aviso.textContent, '');
  assert.ok(aviso.classList.contains('hidden'));
});

/* ==========================================================================
   À vista ou a prazo
   ========================================================================== */

function carregarAVistaOuAPrazo() {
  const pagina = carregarPagina('calculadora-a-vista-ou-a-prazo.html');
  const digitar = (id, valor) => {
    const e = pagina.el(id);
    e.value = valor;
    e.disparar('input');
  };
  const escolher = (id, valor) => {
    const e = pagina.el(id);
    e.value = valor;
    e.disparar('change');
  };
  // Resultado do último cálculo, como a página o guarda
  const resultado = () => pagina.rodar('ultimoResultado');
  return { ...pagina, digitar, escolher, resultado };
}

// Alíquota da tabela regressiva por meses inteiros, escrita de novo aqui para conferir a página
function aliquotaEsperada(meses) {
  if (meses <= 5) return 0.225;
  if (meses <= 11) return 0.2;
  if (meses <= 23) return 0.175;
  return 0.15;
}

test('À vista ou a prazo: parcela da tabela Price bate com a fórmula, com a 1ª parcela em 0, 1 ou 2 meses', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('precoCheio', '1.000,00');
  p.digitar('juros', '2');
  // 1.000 × 0,02 ÷ (1 − 1,02^−12) = 94,5596
  assert.equal(p.el('valorParcela').value, '94,56');
  p.escolher('carencia', '0'); // uma parcela a menos de juros: 94,5596 ÷ 1,02
  assert.equal(p.el('valorParcela').value, '92,71');
  p.escolher('carencia', '2'); // um mês a mais de juros: 94,5596 × 1,02
  assert.equal(p.el('valorParcela').value, '96,45');
  assert.match(semEspacosEspeciais(p.el('resumoParcelamento').textContent), /^12 × R\$ 96,45 · total a prazo de R\$ 1\.157,41$/);
});

test('À vista ou a prazo: sem juros, a parcela é o preço cheio menos a entrada dividido pelas parcelas', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('precoCheio', '1.200,00');
  p.digitar('entrada', '200,00');
  p.digitar('parcelas', '10');
  assert.equal(p.el('valorParcela').value, '100,00');
  assert.equal(p.resultado().totalPrazo, 1200);
});

test('À vista ou a prazo: valor da parcela digitado dá os juros da loja, e trocar o nº de parcelas mantém a parcela', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('precoCheio', '1.000,00');
  p.digitar('valorParcela', '94,5596');
  assert.ok(Math.abs(lerReais(p.el('juros').value) - 2) < 1e-3, p.el('juros').value);
  // 13 parcelas do mesmo valor pelos mesmos 1.000: a parcela fica e os juros sobem
  p.digitar('parcelas', '13');
  assert.equal(p.resultado().parcela, 94.5596);
  assert.ok(p.resultado().juros > 0.0201, String(p.resultado().juros));

  const negativa = carregarAVistaOuAPrazo();
  negativa.digitar('precoCheio', '1.000,00');
  negativa.digitar('valorParcela', '80,00'); // 12 × 80 = 960, menos que o preço cheio
  assert.ok(negativa.resultado().juros < 0);
  assert.ok(!negativa.el('avisoParcelamento').classList.contains('hidden'));
  assert.match(negativa.el('avisoParcelamento').textContent, /negativos/);
});

test('À vista ou a prazo: desconto e preço à vista se calculam um a partir do outro', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('precoCheio', '1.000,00');
  p.digitar('descontoPct', '10');
  assert.equal(p.el('precoAVista').value, '900,00');
  p.digitar('precoAVista', '850,00');
  assert.equal(p.el('descontoPct').value, '15');
  // O preço à vista digitado fica; o desconto acompanha o preço cheio
  p.digitar('precoCheio', '2.000,00');
  assert.equal(p.el('descontoPct').value, '57,5');
  assert.equal(p.resultado().precoAVista, 850);
  // Desconto acima de 100% vale 100% e o campo mostra 100 ao sair
  p.digitar('descontoPct', '150');
  assert.equal(p.resultado().precoAVista, 0);
  p.el('descontoPct').disparar('blur');
  assert.equal(p.el('descontoPct').value, '100');
});

test('À vista ou a prazo: com o dinheiro parado, vence o menor total pago', () => {
  const empate = carregarAVistaOuAPrazo();
  empate.escolher('aplicacao', 'nenhuma');
  empate.digitar('precoCheio', '1.000,00');
  assert.equal(empate.el('kpiMelhorNome').textContent, 'Tanto faz');

  const vista = carregarAVistaOuAPrazo();
  vista.escolher('aplicacao', 'nenhuma');
  vista.digitar('precoCheio', '1.000,00');
  vista.digitar('descontoPct', '5');
  assert.equal(vista.el('kpiMelhorNome').textContent, 'Pagar à vista');
  assert.equal(semEspacosEspeciais(vista.el('kpiMelhorValor').textContent), 'R$ 50,00');
});

test('À vista ou a prazo: juros embutidos igualam as parcelas ao preço à vista (900 à vista ou 10 × 100)', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('precoCheio', '1.000,00');
  p.digitar('descontoPct', '10');
  p.digitar('parcelas', '10');
  const r = p.resultado().jurosEmbutidos;
  let soma = 0;
  for (let k = 1; k <= 10; k++) soma += 100 / Math.pow(1 + r, k);
  assert.ok(Math.abs(soma - 900) < 1e-6, `soma ${soma}`);
  assert.ok(Math.abs(r - 0.0196299797) < 1e-8, `taxa ${r}`);
  assert.equal(p.el('kpiJuros').textContent, '1,96% a.m.');
  assert.match(p.el('kpiJurosSub').textContent, /^26,27% a\.a\./);
});

test('À vista ou a prazo: juros embutidos são zero sem desconto e sem juros, e vazios se tudo é pago na compra', () => {
  const zero = carregarAVistaOuAPrazo();
  zero.digitar('precoCheio', '1.000,00');
  assert.ok(Math.abs(zero.resultado().jurosEmbutidos) < 1e-12);
  assert.equal(zero.el('kpiJuros').textContent, '0,00% a.m.');

  const tudoNaCompra = carregarAVistaOuAPrazo();
  tudoNaCompra.digitar('precoCheio', '1.000,00');
  tudoNaCompra.digitar('parcelas', '1');
  tudoNaCompra.escolher('carencia', '0');
  assert.equal(tudoNaCompra.resultado().jurosEmbutidos, null);
  assert.equal(tudoNaCompra.el('kpiJurosSub').textContent, 'Nada fica para pagar depois da compra');
});

test('À vista ou a prazo: % do CDI rende 21 dias úteis por mês e cada parcela paga o IR da sua faixa', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('cdi', '12');
  p.digitar('precoCheio', '2.400,00');
  p.digitar('parcelas', '24');
  const r = p.resultado();
  // 100% do CDI por 21 dias úteis = 1/12 do ano
  assert.ok(Math.abs(r.taxaMes - (Math.pow(1.12, 1 / 12) - 1)) < 1e-12);
  let custo = 0;
  for (let m = 1; m <= 24; m++) {
    const F = Math.pow(1.12, m / 12);
    custo += 100 / (1 + (F - 1) * (1 - aliquotaEsperada(m)));
  }
  assert.ok(Math.abs(r.custoPrazoHoje - custo) < 1e-6, `${r.custoPrazoHoje} × ${custo}`);
  assert.ok(Math.abs(custo - 2179.1617) < 1e-4);
  assert.equal(p.el('kpiMelhorNome').textContent, 'Parcelar');
  assert.deepEqual([1, 5, 6, 11, 12, 23, 24, 60].map(m => p.rodar(`aliquotaIR(${m})`)), [0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15, 0.15]);
});

test('À vista ou a prazo: LCI/LCA isenta custa menos em valor de hoje que o CDB à mesma taxa', () => {
  const cdb = carregarAVistaOuAPrazo();
  const lci = carregarAVistaOuAPrazo();
  lci.escolher('aplicacao', 'cdi_isento');
  for (const p of [cdb, lci]) {
    p.digitar('cdi', '14');
    p.digitar('precoCheio', '3.000,00');
  }
  assert.ok(lci.resultado().custoPrazoHoje < cdb.resultado().custoPrazoHoje);
  assert.ok(lci.resultado().meses.every(l => l.ir === 0));
  let custo = 0;
  for (let m = 1; m <= 12; m++) custo += 250 / Math.pow(1.14, m / 12);
  assert.ok(Math.abs(lci.resultado().custoPrazoHoje - custo) < 1e-6);
});

test('À vista ou a prazo: poupança rende 0,5% + TR com Selic acima de 8,5% e 70% da Selic até 8,5%', () => {
  const p = carregarAVistaOuAPrazo();
  p.escolher('aplicacao', 'poupanca');
  assert.ok(p.el('grupoCdi').classList.contains('hidden'));
  assert.ok(!p.el('grupoPoupanca').classList.contains('hidden'));
  p.digitar('selic', '15');
  p.digitar('tr', '0,1');
  assert.ok(Math.abs(p.resultado().taxaMes - (1.005 * 1.001 - 1)) < 1e-12);
  p.digitar('selic', '8,5');
  p.digitar('tr', '0');
  assert.ok(Math.abs(p.resultado().taxaMes - (Math.pow(1 + 0.7 * 0.085, 1 / 12) - 1)) < 1e-12);
});

test('À vista ou a prazo: quem parcela ganha se e só se a aplicação rende mais que os juros embutidos', () => {
  for (const [desconto, esperado] of [['2', 'prazo'], ['10', 'vista']]) {
    const p = carregarAVistaOuAPrazo();
    p.digitar('cdi', '14');
    p.digitar('precoCheio', '5.000,00');
    p.digitar('descontoPct', desconto);
    const r = p.resultado();
    assert.equal(r.vencedor, esperado, `desconto ${desconto}%`);
    assert.equal(r.rendimentoLiquido > r.jurosEmbutidos, esperado === 'prazo', `desconto ${desconto}%`);
    assert.match(p.el('thAPrazo').innerHTML, esperado === 'prazo' ? /Melhor/ : /^A prazo$/);
    assert.match(p.el('thAVista').innerHTML, esperado === 'vista' ? /Melhor/ : /^À vista$/);
  }
});

test('À vista ou a prazo: extrato fecha mês a mês e a opção pior termina com saldo zero', () => {
  for (const desconto of ['2', '10']) {
    const p = carregarAVistaOuAPrazo();
    p.digitar('cdi', '14');
    p.digitar('precoCheio', '5.000,00');
    p.digitar('entrada', '500,00');
    p.digitar('juros', '1');
    p.digitar('descontoPct', desconto);
    const r = p.resultado();
    for (let m = 1; m <= r.mesFinal; m++) {
      const l = r.meses[m];
      const anterior = r.meses[m - 1];
      assert.ok(Math.abs(l.rendimento - anterior.saldoPrazo * r.taxaMes) < 1e-9, `rendimento do mês ${m}`);
      assert.ok(Math.abs(anterior.saldoPrazo + l.rendimento - l.pagamento - l.ir - l.saldoPrazo) < 1e-6, `saldo do mês ${m}`);
      assert.ok(Math.abs(l.ir - (l.pagamento + l.ir) * (1 - 1 / l.fator) * aliquotaEsperada(m)) < 1e-9, `IR do mês ${m}`);
    }
    assert.ok(Math.abs(r.meses.reduce((s, l) => s + l.valorHoje, 0) - r.custoPrazoHoje) < 1e-9);
    // A opção pior gasta todo o dinheiro inicial; a melhor termina com a economia aplicada
    const ultima = r.meses[r.mesFinal];
    const [pior, melhor] = r.vencedor === 'prazo' ? [r.finalVista, r.finalPrazo] : [r.finalPrazo, r.finalVista];
    assert.equal(pior.bruto, 0, `desconto ${desconto}%`);
    const fatorLiquido = 1 + (ultima.fator - 1) * (1 - aliquotaEsperada(r.mesFinal));
    assert.ok(Math.abs(melhor.liquido - Math.abs(r.vantagemPrazo) * fatorLiquido) < 1e-6);
  }
});

test('À vista ou a prazo: 1ª parcela no dia da compra soma à entrada e não rende nada', () => {
  const p = carregarAVistaOuAPrazo();
  p.digitar('cdi', '14');
  p.digitar('precoCheio', '1.000,00');
  p.digitar('entrada', '100,00');
  p.digitar('parcelas', '9');
  p.escolher('carencia', '0');
  const r = p.resultado();
  assert.equal(r.mesFinal, 8);
  assert.equal(r.pagamentos[0], 200);
  assert.equal(r.meses[0].valorHoje, 200);
  assert.match(semEspacosEspeciais(p.el('comparativoCorpo').innerHTML), /Pago no dia da compra[\s\S]*R\$ 200,00/);
});

test('À vista ou a prazo: estado salvo inválido volta ao padrão campo a campo', () => {
  const p = carregarAVistaOuAPrazo();
  p.rodar(`localStorage.setItem(STORAGE_KEY, JSON.stringify({
    precoCheio: 1500, descontoPct: '7', parcelas: 500, carencia: 9, aplicacao: 'bitcoin',
    modoParcela: 'parcela', valorParcela: 200, cdi: -3, selic: null,
  }))`);
  p.rodar('carregarEstado()');
  const estado = JSON.parse(p.rodar('JSON.stringify(estado)'));
  assert.equal(estado.precoCheio, 1500);
  assert.equal(estado.descontoPct, 0);
  assert.equal(estado.parcelas, 12);
  assert.equal(estado.carencia, 1);
  assert.equal(estado.aplicacao, 'cdi_ir');
  assert.equal(estado.modoParcela, 'parcela');
  assert.equal(estado.valorParcela, 200);
  assert.equal(estado.cdi, 0);
  assert.equal(estado.selic, 0);
});

/* ==========================================================================
   Páginas abrem sem valores de exemplo
   ========================================================================== */

test('PGBL: abre com renda, INSS e aporte zerados, e o HTML já traz o resultado vazio', () => {
  const pgbl = carregarPGBL();
  for (const id of ['rendaAnual', 'salarioMensal', 'inssAnual', 'aporteSimuladoInput']) {
    assert.equal(pgbl.el(id).value, '0,00', id);
    assert.equal(valorNoHTML(pgbl.html, id), '0,00', `${id} no HTML`);
  }
  assert.match(pgbl.el('diagnosisTitle').textContent, /^Informe/);
  for (const id of ['diagnosisTitle', 'kpiMelhorModelo', 'rendaAnualCalculadaDisplay', 'percentualRendaBadge', 'sliderMidLabel', 'sliderMaxLabel']) {
    const estatico = pgbl.html.match(new RegExp(`id="${id}">([^<]*)<`))[1];
    assert.equal(semEspacosEspeciais(estatico), semEspacosEspeciais(pgbl.el(id).textContent), id);
  }
});

test('Salário: abre sem líquido de exemplo, e o HTML já traz o resultado vazio', () => {
  const s = carregarSalario();
  const liquidoNoHTML = valorNoHTML(s.html, 'input-liquido');
  assert.equal(s.rodar(`parseMoneyBR(${JSON.stringify(liquidoNoHTML)})`), 0);
  s.el('input-liquido').value = liquidoNoHTML;
  s.dispararJanela('DOMContentLoaded');
  for (const id of ['res-bruto', 'res-total-descontos', 'res-aliquota-efetiva', 'barra-legenda-pct', 'tbl-bruto',
    'tbl-inss-ref', 'tbl-inss', 'tbl-liquido-ref', 'tbl-liquido', 'badge-conferencia']) {
    const estatico = s.html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))[1];
    assert.equal(semEspacosEspeciais(estatico), semEspacosEspeciais(s.el(id).textContent), id);
  }
});

test('Investimentos: abre com valor, CDI, IPCA e taxa zerados e um só investimento', () => {
  const inv = carregarInvestimentos();
  const estado = JSON.parse(inv.rodar('JSON.stringify(estado)'));
  assert.equal(estado.valorInicial, 0);
  assert.equal(estado.cdi, 0);
  assert.equal(estado.ipca, 0);
  assert.deepEqual(estado.produtos.map(p => p.taxa), [0]);
  assert.equal(inv.el('valorInicial').value, '0,00');
  for (const id of ['valorInicial', 'cdi', 'ipca']) {
    assert.equal(inv.el(id).value, valorNoHTML(inv.html, id), `${id} no HTML`);
  }
});

/* ==========================================================================
   Tema claro, escuro ou do sistema (tema.js)
   ========================================================================== */

// Roda tema.js com um <html>, localStorage e prefers-color-scheme falsos. Os botões do seletor
// só aparecem no DOMContentLoaded, como no navegador, em que o script roda no <head>.
function carregarTema({ salvo = null, sistemaEscuro = false } = {}) {
  const classesHtml = new Set();
  const armazenamento = new Map(salvo === null ? [] : [['calculadoras_tema', salvo]]);
  const ouvintesDocumento = {};
  const ouvintesJanela = {};
  const ouvintesSistema = [];
  const sistema = { matches: sistemaEscuro, addEventListener(tipo, fn) { if (tipo === 'change') ouvintesSistema.push(fn); } };
  const botoes = ['claro', 'escuro', 'sistema'].map(tema => Object.assign(criarElemento(), { dataset: { tema } }));
  let paginaCarregada = false;
  const contexto = {
    document: {
      documentElement: {
        classList: {
          toggle(c, ligar) { if (ligar) classesHtml.add(c); else classesHtml.delete(c); return ligar; },
          remove(c) { classesHtml.delete(c); },
        },
      },
      querySelectorAll: seletor => (seletor === '[data-tema]' && paginaCarregada ? botoes : []),
      addEventListener(tipo, fn) { (ouvintesDocumento[tipo] ??= []).push(fn); },
    },
    localStorage: {
      getItem: k => (armazenamento.has(k) ? armazenamento.get(k) : null),
      setItem: (k, v) => armazenamento.set(k, String(v)),
    },
    matchMedia: () => sistema,
    addEventListener(tipo, fn) { (ouvintesJanela[tipo] ??= []).push(fn); },
  };
  contexto.window = contexto;
  vm.createContext(contexto);
  vm.runInContext(lerArquivo('tema.js'), contexto);
  return {
    escuro: () => classesHtml.has('dark'),
    salvo: () => armazenamento.get('calculadoras_tema') ?? null,
    pressionados: () => botoes.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.tema),
    clicar: tema => botoes.find(b => b.dataset.tema === tema).disparar('click'),
    carregarPagina() {
      paginaCarregada = true;
      (ouvintesDocumento.DOMContentLoaded ?? []).forEach(fn => fn());
    },
    mudarSistema(escuro) {
      sistema.matches = escuro;
      ouvintesSistema.forEach(fn => fn());
    },
    dispararJanela: (tipo, evento = {}) => (ouvintesJanela[tipo] ?? []).forEach(fn => fn(evento)),
    // Outra aba gravou uma escolha (o navegador então dispara "storage" nesta)
    gravarEmOutraAba: valor => armazenamento.set('calculadoras_tema', valor),
  };
}

test('Tema: sem escolha salva segue o sistema, inclusive quando ele muda com a página aberta', () => {
  const tema = carregarTema({ sistemaEscuro: true });
  assert.equal(tema.escuro(), true, 'aplicado antes da página carregar');
  tema.carregarPagina();
  assert.deepEqual(tema.pressionados(), ['sistema']);
  tema.mudarSistema(false);
  assert.equal(tema.escuro(), false);
  tema.mudarSistema(true);
  assert.equal(tema.escuro(), true);
});

test('Tema: a escolha salva vale mesmo com o sistema no outro tema', () => {
  const claro = carregarTema({ salvo: 'claro', sistemaEscuro: true });
  assert.equal(claro.escuro(), false);
  claro.mudarSistema(false);
  claro.mudarSistema(true);
  assert.equal(claro.escuro(), false, 'troca do sistema não muda a escolha "claro"');

  const escuro = carregarTema({ salvo: 'escuro', sistemaEscuro: false });
  assert.equal(escuro.escuro(), true);

  const invalido = carregarTema({ salvo: 'roxo', sistemaEscuro: true });
  assert.equal(invalido.escuro(), true, 'valor desconhecido vale como "sistema"');
});

test('Tema: os botões do seletor trocam o tema, salvam a escolha e marcam o botão escolhido', () => {
  const tema = carregarTema({ sistemaEscuro: false });
  tema.carregarPagina();
  tema.clicar('escuro');
  assert.equal(tema.escuro(), true);
  assert.equal(tema.salvo(), 'escuro');
  assert.deepEqual(tema.pressionados(), ['escuro']);
  tema.clicar('claro');
  assert.equal(tema.escuro(), false);
  assert.deepEqual(tema.pressionados(), ['claro']);
  tema.clicar('sistema');
  assert.equal(tema.salvo(), 'sistema');
  tema.mudarSistema(true);
  assert.equal(tema.escuro(), true);
});

test('Tema: a escolha feita em outra aba é aplicada nesta', () => {
  const tema = carregarTema({ salvo: 'claro', sistemaEscuro: false });
  tema.carregarPagina();
  tema.gravarEmOutraAba('escuro');
  tema.dispararJanela('storage', { key: 'calc_salario_2026_consolidado_v1' });
  assert.equal(tema.escuro(), false, 'outras chaves não mexem no tema');
  tema.dispararJanela('storage', { key: 'calculadoras_tema' });
  assert.equal(tema.escuro(), true);
  assert.deepEqual(tema.pressionados(), ['escuro']);
});

test('Tema: a impressão sai no tema claro e depois volta ao tema escolhido', () => {
  const tema = carregarTema({ salvo: 'escuro' });
  tema.dispararJanela('beforeprint');
  assert.equal(tema.escuro(), false);
  tema.dispararJanela('afterprint');
  assert.equal(tema.escuro(), true);
});

test('Tema: toda página carrega tema.js no <head>, antes do CSS, e tem o seletor com as três opções', () => {
  for (const arquivo of ['index.html', 'calculadora-investimentos.html', 'calculadora-pgbl-2026.html', 'calculadora-salario-bruto.html', 'siglas-de-fundos.html']) {
    const html = lerArquivo(arquivo);
    const cabeca = html.slice(0, html.indexOf('</head>'));
    const posTema = cabeca.indexOf('<script src="tema.js"></script>');
    assert.ok(posTema > 0, `${arquivo}: tema.js no <head>, sem defer nem async`);
    assert.ok(posTema < cabeca.indexOf('href="css/site.css"'), `${arquivo}: tema.js antes do CSS`);
    const opcoes = [...html.matchAll(/<button\b[^>]*\bdata-tema="([^"]+)"[^>]*\baria-pressed="false"/g)].map(m => m[1]);
    assert.deepEqual(opcoes, ['claro', 'escuro', 'sistema'], arquivo);
  }
});

test('À vista ou a prazo: abre com preço, desconto, juros e CDI zerados, e o HTML já traz o resultado vazio', () => {
  const p = carregarAVistaOuAPrazo();
  const estado = JSON.parse(p.rodar('JSON.stringify(estado)'));
  for (const chave of ['precoCheio', 'descontoPct', 'precoAVista', 'entrada', 'juros', 'valorParcela', 'cdi', 'selic', 'tr', 'taxaLiquida']) {
    assert.equal(estado[chave], 0, chave);
  }
  for (const id of ['precoCheio', 'descontoPct', 'precoAVista', 'entrada', 'juros', 'valorParcela', 'cdi', 'pctCdi', 'selic', 'tr', 'taxaLiquida', 'parcelas']) {
    assert.equal(p.el(id).value, valorNoHTML(p.html, id), `${id} no HTML`);
  }
  for (const id of ['kpiMelhorNome', 'kpiMelhorValor', 'kpiMelhorSub', 'kpiJuros', 'kpiRendimento', 'conclusao', 'resumoParcelamento', 'notaAplicacao']) {
    const estatico = p.html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))[1];
    assert.equal(semEspacosEspeciais(estatico), semEspacosEspeciais(p.el(id).textContent), id);
  }
});

/* ==========================================================================
   Siglas de fundos
   ========================================================================== */

function carregarSiglas() {
  const pagina = carregarPagina('siglas-de-fundos.html');
  const digitar = (id, valor) => {
    const e = pagina.el(id);
    e.value = valor;
    e.disparar('input');
  };
  // Leitor de nomes: ids dos termos encontrados, o trecho de cada um, os ids com nota e o resumo como { rótulo: texto }
  const ler = nomeDoFundo => JSON.parse(pagina.rodar(
    `(() => { const r = parse(${JSON.stringify(nomeDoFundo)}); return JSON.stringify({ ids: r.hits.map(h => h.id), trechos: Object.fromEntries(r.hits.map(h => [h.id, h.txt.join(' / ')])), notas: r.hits.filter(h => h.note).map(h => h.id), resto: r.rest, resumo: Object.fromEntries(resumo(r.hits)) }); })()`,
  ));
  const escondido = id => pagina.el(id).classList.contains('hidden');
  return { ...pagina, digitar, ler, escondido };
}

test('Siglas: nome por extenso de FIC de FIF reconhece as cotas e o padrão novo', () => {
  const s = carregarSiglas();
  for (const nome of [
    'XP INVESTOR FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO MULTIMERCADO CRÉDITO PRIVADO RESPONSABILIDADE LIMITADA',
    'XP INVESTOR CLASSE DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO FINANCEIRO MULTIMERCADO RESPONSABILIDADE LIMITADA',
    'XP INVESTOR FUNDO DE INVESTIMENTO FINANCEIRO EM COTAS DE FUNDOS DE INVESTIMENTO MULTIMERCADO RESPONSABILIDADE LIMITADA',
  ]) {
    const r = s.ler(nome);
    assert.ok(r.ids.includes('fic'), `${nome}: FIC`);
    assert.ok(r.ids.includes('fif'), `${nome}: FIF`);
    assert.match(r.resumo.Estrutura, /padrão novo/, nome);
    assert.deepEqual(r.resto, ['XP INVESTOR'], nome);
  }
});

test('Siglas: FIA ou FIM com "Responsabilidade Limitada" não é chamado de nome anterior à CVM 175', () => {
  const s = carregarSiglas();
  const adaptado = s.ler('ALASKA BLACK FIC DE FIA BDR NÍVEL I RESPONSABILIDADE LIMITADA');
  assert.doesNotMatch(adaptado.resumo.Estrutura, /antes da CVM 175/);
  assert.match(adaptado.resumo.Estrutura, /CVM 175/);
  const antigo = s.ler('SPX NIMITZ FIC FIM');
  assert.match(antigo.resumo.Estrutura, /antes da CVM 175/);
});

test('Siglas: fundo de previdência não mostra a tabela de IR dos fundos comuns', () => {
  const s = carregarSiglas();
  const prev = s.ler('BB PREVIDENCIÁRIO RENDA FIXA IMA-B 5 LP');
  assert.ok(prev.ids.includes('prev') && prev.ids.includes('lp'));
  assert.ok(!Object.values(prev.resumo).some(texto => /22,5%/.test(texto)), JSON.stringify(prev.resumo));
  assert.match(prev.resumo.Imposto, /PGBL ou VGBL/);
  const comum = s.ler('JGP CORPORATE FIC FIRF CP LP');
  assert.match(comum.resumo['Prazo e imposto'], /22,5%/);
});

test('Siglas: "Referenciada" (CVM 175) e "Ref. CDI" contam como referenciado DI; "Referenciado" com outro índice não vira CDI', () => {
  const s = carregarSiglas();
  const feminino = s.ler('XP FIF RENDA FIXA REFERENCIADA DI RL');
  assert.ok(feminino.ids.includes('referenciado-di'), JSON.stringify(feminino.ids));
  assert.deepEqual(feminino.resto, ['XP']);
  assert.ok(s.ler('XP FIF RF REF. CDI RL').ids.includes('referenciado-di'));
  const ipca = s.ler('BB RF REFERENCIADO IPCA LP');
  assert.doesNotMatch(ipca.resumo['Referência'], /CDI/);
  assert.match(ipca.resumo['Referência'], /IPCA/);
  assert.match(s.ler('ITAU RF REFERENCIADO DI LP').resumo['Referência'], /^Busca acompanhar o CDI$/);
});

test('Siglas: nomes por extenso de FIC de FII, FIC antigo, classe única e Fiagro', () => {
  const s = carregarSiglas();
  const ficFii = s.ler('FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO IMOBILIARIO');
  assert.ok(ficFii.ids.includes('fic') && ficFii.ids.includes('fii'), JSON.stringify(ficFii.ids));
  assert.match(ficFii.resumo.Tipo, /Imobiliário/);
  assert.match(s.ler('FUNDO DE INVESTIMENTO EM COTAS DE FUNDOS DE INVESTIMENTO MULTIMERCADO').resumo.Estrutura, /antes da CVM 175/);
  const unica = s.ler('KINEA CHRONOS CLASSE ÚNICA DE INVESTIMENTO EM COTAS DE FIF MULTIMERCADO RL');
  for (const id of ['fic', 'fif', 'fim', 'rl']) assert.ok(unica.ids.includes(id), id);
  assert.deepEqual(unica.resto, ['KINEA CHRONOS']);
  assert.ok(s.ler('FUNDO DE INVESTIMENTO NAS CADEIAS PRODUTIVAS AGROINDUSTRIAIS').ids.includes('fiagro'));
  assert.match(s.ler('FUNDO DE INVESTIMENTO RENDA FIXA LONGO PRAZO').resumo.Estrutura, /antes da CVM 175/);
});

test('Siglas: resumo de Fiagro-FII, FIA, FI-Infra, classe CIC e "Resp. Lim."', () => {
  const s = carregarSiglas();
  assert.match(s.ler('FIAGRO-FII').resumo.Tipo, /Agronegócio/);
  const semTabela = r => !Object.values(r.resumo).some(texto => /22,5%/.test(texto));
  assert.ok(semTabela(s.ler('LP ASSET FIC FIA')), 'fundo de ações paga 15% no resgate');
  const infra = s.ler('SPARTA INFRA FIC FI-INFRA RF CP LP');
  assert.ok(semTabela(infra), JSON.stringify(infra.resumo));
  assert.match(infra.resumo.Imposto, /isento/i);
  assert.match(s.ler('XP CIC MULTIMERCADO CP').resumo.Estrutura, /padrão novo/);
  const respLim = s.ler('SANTANDER FIF RF RESP. LIM.');
  assert.ok(respLim.ids.includes('rl'));
  assert.deepEqual(respLim.resto, ['SANTANDER']);
});

test('Siglas: leitor aceita acentos decompostos, emoji, siglas com pontos e siglas grudadas', () => {
  const s = carregarSiglas();
  assert.ok(s.ler('ITAU FIC FI AÇÕES'.normalize('NFD')).ids.includes('fia'));
  const emoji = s.ler('🚀 XP FIC FIRF CP RL');
  assert.deepEqual(emoji.trechos, { fic: 'FIC', fi: 'FIRF', rf: 'FIRF', cp: 'CP', rl: 'RL' });
  assert.deepEqual(emoji.resto, ['XP']);
  const pontos = s.ler('f.i.c. f.i.r.f. c.p. l.p. r.l.');
  for (const id of ['fic', 'fi', 'rf', 'cp', 'lp', 'rl']) assert.ok(pontos.ids.includes(id), id);
  const cicFif = s.ler('CICFIF RENDA FIXA CP LP RL');
  assert.ok(cicFif.ids.includes('fic') && cicFif.ids.includes('fif'));
  const ficMm = s.ler('FICMM CP');
  assert.ok(ficMm.ids.includes('fic') && ficMm.ids.includes('fim'));
});

test('Siglas: nome comercial mantém "do" no meio, nota de CP só para a sigla CP e IMA-B 5+ fica com o "+"', () => {
  const s = carregarSiglas();
  assert.deepEqual(s.ler('BANCO DO BRASIL RF LP').resto, ['BANCO DO BRASIL']);
  assert.deepEqual(s.ler('CLASSE ÚNICA DE COTAS DO DOM DIVIDENDOS FIA RL').resto, ['DOM DIVIDENDOS']);
  assert.ok(!s.ler('BTG PACTUAL CREDITO PRIVADO FI RF LP').notas.includes('cp'));
  assert.ok(s.ler('XP FIC FIRF CP LP').notas.includes('cp'));
  assert.equal(s.ler('IT NOW IMA-B 5+ FUNDO DE INDICE').trechos['ima-b'], 'IMA-B 5+');
});

test('Siglas: o script não usa lookbehind em regex (o leitor quebraria no Safari antes do 16.4)', () => {
  const s = carregarSiglas();
  const script = s.html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(script, /\(\?<[=!]/);
  const fontes = JSON.parse(s.rodar('JSON.stringify(R.map(r => r.re.source))'));
  for (const fonte of fontes) assert.doesNotMatch(fonte, /\(\?<[=!]/, fonte);
});

test('Siglas: busca ignora hífen e acento e aceita várias palavras fora de ordem', () => {
  const s = carregarSiglas();
  s.digitar('q', 'come cotas');
  assert.equal(s.escondido('come-cotas'), false);
  s.digitar('q', 'ima b');
  assert.equal(s.escondido('ima-b'), false);
  s.digitar('q', 'distribuição taxa');
  assert.equal(s.escondido('taxa-dist'), false);
  assert.equal(s.escondido('fgc'), true);
});

test('Siglas: sem resultado num tema, o aviso fala do tema escolhido', () => {
  const s = carregarSiglas();
  s.rodar('escolherGrupo("tipo")');
  s.digitar('q', 'fgc');
  assert.equal(s.escondido('vazio'), false);
  assert.match(s.el('vazio').textContent, /tema/);
  s.rodar('escolherGrupo("todos")');
  assert.equal(s.escondido('vazio'), true);
});

test('Siglas: cada botão "Ver no glossário" diz qual termo abre', () => {
  const s = carregarSiglas();
  s.digitar('nome', 'XP FIC FIRF CP');
  const html = s.el('out').innerHTML;
  assert.match(html, /aria-label="Ver FIC \/ CIC no glossário"/);
  assert.match(html, /aria-label="Ver CP no glossário"/);
});

test('Siglas: a busca esconde cada termo que não combina, não só o grupo inteiro', () => {
  const s = carregarSiglas();
  s.digitar('q', 'duplicatas');
  assert.equal(s.escondido('fidc'), false);
  assert.equal(s.escondido('fii'), true, 'termo do mesmo grupo sem a palavra');
  assert.equal(s.escondido('g-tipo'), false);
  assert.equal(s.escondido('g-ficha'), true, 'grupo sem nenhum termo visível');
  assert.equal(s.el('count').textContent, '1 termo');
  assert.equal(s.escondido('vazio'), true);
  s.digitar('q', 'xyzw');
  assert.equal(s.el('count').textContent, '0 termos');
  assert.equal(s.escondido('vazio'), false);
});

test('Siglas: o filtro por tema mostra só o grupo escolhido e marca o botão', () => {
  const s = carregarSiglas();
  s.rodar('escolherGrupo("risco")');
  assert.equal(s.escondido('cp'), false);
  assert.equal(s.escondido('come-cotas'), true);
  assert.equal(s.escondido('g-ficha'), true);
  assert.equal(s.el('chip-risco').getAttribute('aria-pressed'), 'true');
  assert.equal(s.el('chip-todos').getAttribute('aria-pressed'), 'false');
  s.rodar('escolherGrupo("todos")');
  assert.equal(s.escondido('come-cotas'), false);
});

test('Siglas: o nome digitado aparece escapado no resultado', () => {
  const s = carregarSiglas();
  s.digitar('nome', '<img src=x onerror=alert(1)> FIA');
  const html = s.el('out').innerHTML;
  assert.ok(html.includes('&lt;img'), html);
  assert.ok(!html.includes('<img'), html);
  assert.equal(s.escondido('out'), false);
  s.digitar('nome', '');
  assert.equal(s.escondido('out'), true);
});

test('Siglas: toda regra do leitor aponta para um termo do glossário, e os ids não se repetem', () => {
  const s = carregarSiglas();
  const ids = JSON.parse(s.rodar('JSON.stringify(T.map(t => t[1]))'));
  assert.equal(new Set(ids).size, ids.length, 'id de termo repetido');
  const idsDasRegras = JSON.parse(s.rodar('JSON.stringify(R.flatMap(r => r.ids))'));
  for (const id of idsDasRegras) assert.ok(ids.includes(id), `regra aponta para "${id}", que não existe`);
  const idsFixos = [...marcacaoSemScripts(s.html).matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  for (const id of ids) assert.ok(!idsFixos.includes(id), `termo "${id}" repete o id de um elemento da página`);
});

/* ==========================================================================
   Uso offline (PWA)
   ========================================================================== */

const PAGINAS_DO_SITE = ['index.html', 'calculadora-a-vista-ou-a-prazo.html', 'calculadora-investimentos.html', 'calculadora-pgbl-2026.html', 'calculadora-salario-bruto.html', 'siglas-de-fundos.html'];
const CSS_DO_SITE = ['css/site.css'];

// Lista ARQUIVOS do sw.js, lida rodando o script com um "self" falso
function arquivosDoServiceWorker() {
  const contexto = { self: { addEventListener() {}, location: { origin: 'https://exemplo.test' } } };
  vm.createContext(contexto);
  vm.runInContext(`${lerArquivo('sw.js')}\n;globalThis.listaDeArquivos = ARQUIVOS;`, contexto);
  return [...contexto.listaDeArquivos];
}

// Arquivos do próprio site que o HTML pede: scripts, estilos, ícones, manifesto e links entre páginas
function recursosLocaisDoHTML(html) {
  return [...html.matchAll(/<(?:script|link|a|img)\b[^>]*\b(?:src|href)="([^"#?]*)/g)]
    .map(m => m[1])
    .filter(u => u && !/^[a-z]+:|^\/\//i.test(u));
}

// url(...) de um CSS, resolvido a partir da pasta do arquivo (ex.: ../fonts/x.woff2 -> fonts/x.woff2)
function recursosLocaisDoCSS(arquivo) {
  const base = new URL(arquivo, 'https://exemplo.test/');
  return [...lerArquivo(arquivo).matchAll(/url\(\s*["']?([^"')]+)/g)]
    .map(m => m[1])
    .filter(u => !/^[a-z]+:|^\/\//i.test(u))
    .map(u => new URL(u, base).pathname.slice(1));
}

test('Offline: nenhuma página carrega script, estilo ou fonte de outro site', () => {
  for (const arquivo of PAGINAS_DO_SITE) {
    const externos = [...lerArquivo(arquivo).matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(?:[a-z]+:)?\/\/[^"]*"/gi)].map(m => m[0]);
    assert.deepEqual(externos, [], arquivo);
  }
  for (const arquivo of CSS_DO_SITE) {
    assert.doesNotMatch(lerArquivo(arquivo), /url\(\s*["']?(?:[a-z]+:)?\/\//i, arquivo);
    assert.doesNotMatch(lerArquivo(arquivo), /@import/, arquivo);
  }
});

// HTML fora dos <script>: o que o navegador lê como marcação
function marcacaoSemScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
}

test('Estilo: toda página usa só o Tailwind compilado em css/site.css, sem CSS próprio', () => {
  for (const arquivo of PAGINAS_DO_SITE) {
    const html = lerArquivo(arquivo);
    const marcacao = marcacaoSemScripts(html);
    const folhas = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)].map(m => m[0].match(/\bhref="([^"]*)"/)[1]);
    assert.deepEqual(folhas, ['css/site.css'], arquivo);
    assert.doesNotMatch(html, /<style\b/, `${arquivo}: bloco <style>`);
    assert.doesNotMatch(marcacao, /\sstyle="/, `${arquivo}: atributo style na marcação`);
    assert.doesNotMatch(html, /cdn\.tailwindcss\.com/, arquivo);
  }
});

test('Offline: toda página aponta o manifesto e registra o service worker', () => {
  for (const arquivo of PAGINAS_DO_SITE) {
    const html = lerArquivo(arquivo);
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"\s*\/?>/, arquivo);
    assert.match(html, /<script src="registrar-sw\.js" defer><\/script>/, arquivo);
  }
});

test('Offline: o service worker guarda todos os arquivos que o site usa, e só arquivos que existem', () => {
  const guardados = arquivosDoServiceWorker();
  assert.equal(new Set(guardados).size, guardados.length, 'arquivo repetido na lista');
  const usados = new Set(['./', 'sw.js']);
  for (const arquivo of PAGINAS_DO_SITE) {
    usados.add(arquivo);
    recursosLocaisDoHTML(lerArquivo(arquivo)).forEach(u => usados.add(u));
  }
  CSS_DO_SITE.forEach(arquivo => recursosLocaisDoCSS(arquivo).forEach(u => usados.add(u)));
  JSON.parse(lerArquivo('manifest.webmanifest')).icons.forEach(icone => usados.add(icone.src));
  usados.delete('sw.js'); // o navegador guarda o próprio service worker
  for (const u of usados) assert.ok(guardados.includes(u), `${u} fora da lista ARQUIVOS do sw.js`);
  for (const g of guardados) assert.ok(g === './' || existsSync(new URL(g, RAIZ)), `${g} está na lista mas não existe`);
});

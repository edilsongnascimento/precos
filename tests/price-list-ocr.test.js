const assert = require('node:assert/strict');
const {
  parsePriceListText,
  parseReportText,
  resolvePriceListRows,
} = require('../price-list-ocr.js');

const [singlePrice] = parsePriceListText(
  '000564 7891835590667 NUTRIFUL 500ML R$ 1.299,90'
);
assert.deepEqual(singlePrice.identifiers, ['000564', '7891835590667']);
assert.equal(singlePrice.newPrice, 1299.9);
assert.equal(singlePrice.issue, null);

const [multiplePrices] = parsePriceListText('000564 NUTRIFUL R$ 12,00 R$ 14,00');
assert.equal(multiplePrices.newPrice, null);
assert.equal(multiplePrices.issue, 'multiple_prices');

const [missingIdentifier] = parsePriceListText('ARROZ 5KG R$ 25,90');
assert.equal(missingIdentifier.newPrice, 25.9);
assert.equal(missingIdentifier.issue, 'missing_identifier');

const [missingPrice] = parsePriceListText('000564 NUTRIFUL 500ML');
assert.equal(missingPrice.newPrice, null);
assert.equal(missingPrice.issue, 'missing_price');

assert.deepEqual(parsePriceListText('Código Produto Preço\nSem números'), []);

const matchedProduct = {
  Nome: 'Produto teste',
  codigo: '000564',
  codigo_barras: '7891835590667',
  preco: 10,
};
const duplicateBarcodeProduct = {
  Nome: 'Outro produto',
  codigo: '000565',
  codigo_barras: '7891835590667',
  preco: 15,
};

const [internalCodeMatch] = resolvePriceListRows(
  parsePriceListText('000564 7891835590667 Produto teste R$ 12,00'),
  [matchedProduct, duplicateBarcodeProduct]
);
assert.equal(internalCodeMatch.product, matchedProduct);
assert.equal(internalCodeMatch.eligible, true);

const [ambiguousBarcodeMatch] = resolvePriceListRows(
  parsePriceListText('7891835590667 R$ 12,00'),
  [matchedProduct, duplicateBarcodeProduct]
);
assert.equal(ambiguousBarcodeMatch.product, null);
assert.equal(ambiguousBarcodeMatch.eligible, false);

const identicalDuplicateRows = resolvePriceListRows(
  parsePriceListText('000564 R$ 12,00\n000564 R$ 12,00'),
  [matchedProduct]
);
assert.equal(identicalDuplicateRows.filter((row) => row.eligible).length, 1);

const conflictingDuplicateRows = resolvePriceListRows(
  parsePriceListText('000564 R$ 12,00\n000564 R$ 14,00'),
  [matchedProduct]
);
assert.equal(conflictingDuplicateRows.some((row) => row.eligible), false);

const reportRows = parseReportText(`
PREÇOS ALTERADOS
Emitido em 17/12/2026 as 16:41:55
001 - TARSO SANTOS PHILIPPI LTDA
PRODUTO TAB. DE PREÇO UN ALTERAÇÃO VLR. ANT. VLR. ATUAL VLR. MÍNIMO
PREÇOS DE VENDA - ALTERADOS
000374 - 7896803071582 - FUNNY BUNNY 0.5KG
001 - GERAL UN 16/12/2026 09:56 15,00 15,50 0,00
016977 - SUPRA ACQUA FISH 32% 5MM 25KG001 - GERAL UN 16/12/2026 09:56 149,00 165,00 0,00
005306 - 7898053580234 - HEMOLITAN PET001 30ML
001 - GERAL UN 17/12/2026 14:22 38,00 41,00 0,00
011479 - 7897348203704 - GOLDEN GATOS001 AD -CAST GERAL SALMAO 10,1UNKG 16/12/2026 09:03 179,00 179,50 0,00
018540 - 7898349703118 - MONELLO CAES001 TRADICIONAL - GERAL 10,1KG-FRANGO UN 17/12/2026 COZIDO A14:24 87,00 110,00 0,00
Total regs. "PREÇOS DE VENDA": 2
PRODUTOS NOVOS
018571 - 7898053596914 - MELOXINEW 2MG 10 - COMP
001 - GERAL UN 17/12/2026 14:16 43,83 71,00 0,00
018572 - 7898053596891 - MELOXINEW 1MG 10 - COMP
001 - GERAL UN 17/12/2026 14:17 35,04 57,00 0,00
Total regs."NOVOS": 2
PARÂMETROS
CHERP v. 3.10.34.89
Página 1/1 CH Sistemas
`);

assert.equal(reportRows.length, 7);
assert.deepEqual(reportRows.map((row) => row.code), [
  '000374',
  '016977',
  '005306',
  '011479',
  '018540',
  '018571',
  '018572',
]);
assert.deepEqual(reportRows.map((row) => row.section), [
  'alterados',
  'alterados',
  'alterados',
  'alterados',
  'alterados',
  'novos',
  'novos',
]);
assert.deepEqual(reportRows.map((row) => row.newPrice), [15.5, 165, 41, 179.5, 110, 71, 57]);
assert.equal(reportRows[0].barcode, '7896803071582');
assert.equal(reportRows[0].name, 'FUNNY BUNNY 0.5KG');
assert.equal(reportRows[1].barcode, '');
assert.equal(reportRows[1].name, 'SUPRA ACQUA FISH 32% 5MM 25KG');
assert.equal(reportRows[2].name, 'HEMOLITAN PET');
assert.equal(reportRows[3].name, 'GOLDEN GATOS');
assert.equal(reportRows[4].name, 'MONELLO CAES');
assert.equal(reportRows[5].name, 'MELOXINEW 2MG 10 - COMP');
assert.equal(reportRows[5].tableCode, '001');
assert.equal(reportRows[5].unit, 'UN');
assert.equal(reportRows[5].changeDate, '17/12/2026');
assert.equal(reportRows[5].changeTime, '14:16');
assert.equal(reportRows[5].oldOrCost, 43.83);
assert.equal(reportRows[5].minimum, 0);

const [reportedRow] = parsePriceListText(`
PREÇOS DE VENDA - ALTERADOS
000374 - 7896803071582 - FUNNY BUNNY 0.5KG
001 - GERAL UN 16/12/2026 09:56 15,00 15,50 0,00
`);
assert.equal(reportedRow.newPrice, 15.5);

const [concatenatedRow] = parsePriceListText(`
PREÇOS DE VENDA - ALTERADOS
9,908,9017/12/2026 09:15UN016039 - 7899408116702 - PANETONE CASSPET 80G 0,00001 - GERAL
`);
assert.equal(concatenatedRow.newPrice, 9.9);
assert.equal(concatenatedRow.oldOrCost, 8.9);
assert.equal(concatenatedRow.minimum, 0);

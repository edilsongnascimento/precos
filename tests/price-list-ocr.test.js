const assert = require('node:assert/strict');
const { parsePriceListText, resolvePriceListRows } = require('../price-list-ocr.js');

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

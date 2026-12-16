const createPricePattern = () => /(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2}|\.\d{2}))/gi;

const parsePriceAmount = (value) => {
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  return Number(normalized);
};

const parsePriceListText = (text) => {
  if (typeof text !== 'string') {
    throw new TypeError('O texto reconhecido deve ser uma string.');
  }

  return text.split(/\r\n?|\n/).flatMap((sourceLine, index) => {
    const sourceText = sourceLine.trim();
    if (!sourceText) {
      return [];
    }

    const prices = [...sourceText.matchAll(createPricePattern())];
    const identifierText = sourceText.replace(createPricePattern(), ' ');
    const identifiers = [...identifierText.matchAll(/\b\d{3,32}\b/g)]
      .map((match) => match[0]);
    if (!prices.length && !identifiers.length) {
      return [];
    }

    let issue = null;
    if (prices.length > 1) {
      issue = 'multiple_prices';
    } else if (!prices.length) {
      issue = 'missing_price';
    } else if (!identifiers.length) {
      issue = 'missing_identifier';
    }

    return [{
      lineNumber: index + 1,
      sourceText,
      identifiers: [...new Set(identifiers)],
      newPrice: prices.length === 1 ? parsePriceAmount(prices[0][1]) : null,
      issue,
    }];
  });
};

const resolvePriceListRows = (parsedRows, products) => {
  const rows = parsedRows.map((item) => ({
    ...item,
    product: null,
    eligible: false,
    result: '',
  }));

  rows.forEach((row) => {
    if (row.issue === 'multiple_prices') {
      row.result = 'Mais de um preço na linha; corrija o texto.';
      return;
    }
    if (row.issue === 'missing_price') {
      row.result = 'Preço não reconhecido.';
      return;
    }
    if (row.issue === 'missing_identifier') {
      row.result = 'Código ou código de barras não reconhecido.';
      return;
    }

    const codeMatches = products.filter((product) => row.identifiers.includes(String(product.codigo)));
    if (codeMatches.length > 1) {
      row.result = 'Código interno duplicado no banco; não será atualizado.';
      return;
    }
    if (codeMatches.length === 1) {
      row.product = codeMatches[0];
    } else {
      const barcodeMatches = products.filter(
        (product) => product.codigo_barras && row.identifiers.includes(String(product.codigo_barras))
      );
      if (barcodeMatches.length > 1) {
        row.result = 'Código de barras associado a mais de um produto; não será atualizado.';
        return;
      }
      if (barcodeMatches.length === 1) {
        row.product = barcodeMatches[0];
      }
    }

    if (!row.product) {
      row.result = 'Produto não encontrado pelo código ou código de barras.';
      return;
    }
    row.result = 'Conferindo duplicidades da lista...';
  });

  const rowsByCode = new Map();
  rows.filter((row) => row.product).forEach((row) => {
    const matchingRows = rowsByCode.get(row.product.codigo) || [];
    matchingRows.push(row);
    rowsByCode.set(row.product.codigo, matchingRows);
  });

  rowsByCode.forEach((matchingRows) => {
    if (matchingRows.length > 1) {
      const prices = new Set(matchingRows.map((row) => row.newPrice));
      if (prices.size > 1) {
        matchingRows.forEach((row) => {
          row.result = 'Conflito: o produto aparece com preços diferentes.';
        });
        return;
      }

      const [first, ...duplicates] = matchingRows;
      first.eligible = first.newPrice !== Number(first.product.preco);
      first.result = first.eligible
        ? 'Pronto para atualizar; linhas repetidas com o mesmo preço foram unificadas.'
        : 'O produto já está nesse preço; linhas repetidas foram unificadas.';
      duplicates.forEach((row) => {
        row.result = 'Linha repetida com o mesmo preço; será aplicada uma única vez.';
      });
      return;
    }

    const [row] = matchingRows;
    row.eligible = row.newPrice !== Number(row.product.preco);
    row.result = row.eligible ? 'Pronto para atualizar.' : 'O produto já está nesse preço.';
  });

  return rows;
};

const priceListOcr = Object.freeze({ parsePriceListText, resolvePriceListRows });

if (typeof window !== 'undefined') {
  window.PriceListOcr = priceListOcr;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = priceListOcr;
}

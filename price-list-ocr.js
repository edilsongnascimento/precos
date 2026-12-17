const createPricePattern = () => /(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2}|\.\d{2}))/gi;

const createReportPricePattern = () => /\d{1,3}(?:[.,]\d{3})*[.,]\d{2}/g;

const parsePriceAmount = (value) => {
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  return Number(normalized);
};

const extractReportPrices = (text) => {
  const prices = [];
  let offset = 0;
  const pricePattern = /\d{1,3}(?:[.,]\d{3})+[.,]\d{2}|\d+[.,]\d{2}/;

  while (offset < text.length) {
    const match = text.slice(offset).match(pricePattern);
    if (!match) {
      break;
    }

    const matchIndex = offset + match.index;
    const rawValue = match[0];
    const separators = rawValue.match(/[.,]/g) || [];
    const hasRepeatedSeparator = separators.length > 1
      && separators.every((separator) => separator === separators[0]);
    const simpleValue = hasRepeatedSeparator
      ? rawValue.match(/^\d+[.,]\d{2}/)?.[0]
      : rawValue;
    const selectedValue = simpleValue || rawValue;

    prices.push(parsePriceAmount(selectedValue));
    offset = matchIndex + selectedValue.length;
  }

  return prices;
};

const normalizeReportLine = (line) =>
  line
    .replace(/\u00a0/g, ' ')
    .replace(/[|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const parseColumnFirstReportBlock = (block, section) => {
  const sourceText = block.map(normalizeReportLine).filter(Boolean).join(' ').trim();
  const codeMatch = sourceText.match(/(?<!\d)(\d{6})\s*-\s*/);
  if (!codeMatch) {
    return null;
  }

  const codeIndex = codeMatch.index + codeMatch[0].length;
  const remainder = sourceText.slice(codeIndex).trim();
  const barcodeMatch = remainder.match(/^(\d{8,14})\s*-\s*/);
  const barcode = barcodeMatch?.[1] || '';
  const productStart = barcodeMatch
    ? codeIndex + barcodeMatch[0].length
    : codeIndex;
  const productText = sourceText.slice(productStart).trim();
  const priceMatches = [...productText.matchAll(createReportPricePattern())];
  const minimumMatch = priceMatches.at(-1);
  if (!minimumMatch) {
    return {
      sourceText,
      section,
      identifiers: [codeMatch[1], ...(barcode ? [barcode] : [])],
      code: codeMatch[1],
      barcode,
      name: '',
      tableCode: '',
      tableText: '',
      unit: '',
      changeDate: '',
      changeTime: '',
      oldOrCost: null,
      newPrice: null,
      minimum: null,
      issue: 'missing_report_fields',
    };
  }

  const name = productText.slice(0, minimumMatch.index).replace(/[-\s]+$/, '').trim();
  const tableCodeMatch = sourceText.match(/(?<!\d)(\d{3})\s*-\s*GERAL\b/i);
  const unitMatch = sourceText.match(/\bUN\b|\bSC\b/i);
  const dateMatch = sourceText.match(/(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2})/);
  const sourcePrices = extractReportPrices(sourceText);
  const hasColumnNinePrice = sourcePrices.length >= 3;

  return {
    sourceText,
    section,
    identifiers: [codeMatch[1], ...(barcode ? [barcode] : [])],
    code: codeMatch[1],
    barcode,
    name,
    tableCode: tableCodeMatch?.[1] || '',
    tableText: tableCodeMatch ? `${tableCodeMatch[1]} - GERAL` : '',
    unit: unitMatch?.[0] || '',
    changeDate: dateMatch?.[1] || '',
    changeTime: dateMatch?.[2] || '',
    oldOrCost: hasColumnNinePrice ? sourcePrices[1] : null,
    newPrice: hasColumnNinePrice ? sourcePrices[0] : null,
    minimum: hasColumnNinePrice ? sourcePrices.at(-1) : null,
    issue: hasColumnNinePrice ? null : 'missing_report_fields',
  };
};

const parseReportBlock = (block, section) => {
  const sourceText = block.map(normalizeReportLine).filter(Boolean).join(' ').trim();
  const codeMatch = sourceText.match(/^(\d{6})\s*(?:-\s*)?/);
  if (!codeMatch) {
    return parseColumnFirstReportBlock(block, section);
  }

  let remainder = sourceText.slice(codeMatch[0].length).trim();
  let barcode = '';
  const barcodeMatch = remainder.match(/^(\d{8,14})\s*(?:-\s*)?/);
  if (barcodeMatch) {
    barcode = barcodeMatch[1];
    remainder = remainder.slice(barcodeMatch[0].length).trim();
  }

  const generalMatch = remainder.match(/\bGERAL\b/i);
  const unitMatch = remainder.match(/\bUN\b|(?<=\d)UN(?=[A-Z\s])/i);
  const tableCodeCandidates = [];
  if (generalMatch) {
    const beforeGeneral = remainder.slice(0, generalMatch.index);
    const dashBeforeGeneral = beforeGeneral.lastIndexOf('-');
    const tableCodePrefix = dashBeforeGeneral >= 0
      ? beforeGeneral.slice(0, dashBeforeGeneral)
      : beforeGeneral;
    tableCodeCandidates.push(
      ...tableCodePrefix.matchAll(/(?<!\d)(\d{3})(?:\d*)?(?!\d)/g)
    );
  }

  const tableCodeMatch = tableCodeCandidates.at(-1);
  if (!tableCodeMatch) {
    return {
      sourceText,
      section,
      identifiers: [codeMatch[1], ...(barcode ? [barcode] : [])],
      code: codeMatch[1],
      barcode,
      name: remainder.replace(/[-\s]+$/, ''),
      tableCode: '',
      tableText: '',
      unit: '',
      changeDate: '',
      changeTime: '',
      oldOrCost: null,
      newPrice: null,
      minimum: null,
      issue: 'missing_report_fields',
    };
  }

  const tableMarkerIndex = tableCodeMatch.index;
  const nameWithoutTableCode = remainder
    .slice(0, tableMarkerIndex)
    .replace(/[-\s]+$/, '')
    .trim();
  const name = nameWithoutTableCode
    .replace(/(?<!\d)\d{3}(?:\s+[A-Z0-9,.-]+)*$/i, '')
    .replace(/[-\s]+$/, '')
    .trim();
  const tableText = unitMatch
    ? remainder.slice(tableMarkerIndex, unitMatch.index).replace(/[-\s]+$/, '').trim()
    : remainder.slice(tableMarkerIndex).trim();
  const dateMatch = remainder.match(/(\d{2}\/\d{2}\/\d{4})[\s\S]*?(\d{2}:\d{2})/);
  const dateIndex = dateMatch ? remainder.indexOf(dateMatch[0]) + dateMatch[0].length : -1;
  const priceColumns = dateIndex >= 0
    ? [...remainder.slice(dateIndex).matchAll(createReportPricePattern())]
      .map((match) => parsePriceAmount(match[0]))
    : [];
  const reportPrices = priceColumns.length >= 3 ? priceColumns.slice(-3) : priceColumns;
  const hasColumnNinePrice = reportPrices.length === 3;

  return {
    sourceText,
    section,
    identifiers: [codeMatch[1], ...(barcode ? [barcode] : [])],
    code: codeMatch[1],
    barcode,
    name,
    tableCode: tableCodeMatch[1],
    tableText,
    unit: unitMatch ? 'UN' : '',
    changeDate: dateMatch?.[1] || '',
    changeTime: dateMatch?.[2] || '',
    oldOrCost: hasColumnNinePrice ? reportPrices[0] : null,
    newPrice: hasColumnNinePrice ? reportPrices[1] : null,
    minimum: hasColumnNinePrice ? reportPrices[2] : null,
    issue: hasColumnNinePrice ? null : 'missing_report_fields',
  };
};

const parseReportText = (text) => {
  const lines = text.split(/\r\n?|\n/);
  const rows = [];
  let section = null;
  let block = [];

  const flushBlock = () => {
    if (!block.length || !section) {
      block = [];
      return;
    }
    const row = parseReportBlock(block, section);
    if (row) {
      rows.push(row);
    }
    block = [];
  };

  lines.forEach((rawLine) => {
    const line = normalizeReportLine(rawLine);
    const upperLine = line.toUpperCase();

    if (/PRE.{0,2}OS DE VENDA\s*-\s*ALTERADOS/.test(upperLine)) {
      flushBlock();
      section = 'alterados';
      return;
    }
    if (upperLine.includes('PRODUTOS NOVOS')) {
      flushBlock();
      section = 'novos';
      return;
    }
    if (
      section &&
      (
        upperLine.startsWith('TOTAL REGS') ||
        upperLine.startsWith('TOTAL') ||
        upperLine.startsWith('PARÂMETROS') ||
        upperLine.startsWith('PÁGINA') ||
        upperLine.startsWith('CH SISTEMAS') ||
        upperLine.startsWith('CHERP')
      )
    ) {
      flushBlock();
      section = null;
      return;
    }

    if (!section) {
      return;
    }

    if (/(?<!\d)\d{6}\s*-\s*/.test(line)) {
      flushBlock();
      block.push(line);
      return;
    }

    if (block.length) {
      block.push(line);
    }
  });

  flushBlock();
  return rows;
};

const parsePriceListText = (text) => {
  if (typeof text !== 'string') {
    throw new TypeError('O texto reconhecido deve ser uma string.');
  }

  if (
    /PRE.{0,2}OS DE VENDA\s*-\s*ALTERADOS/i.test(text) ||
    text.toUpperCase().includes('PRODUTOS NOVOS')
  ) {
    return parseReportText(text);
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
    if (row.issue === 'missing_report_fields') {
      row.result = 'Campos do relatório incompletos; revise a linha.';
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

const priceListOcr = Object.freeze({
  parsePriceListText,
  parseReportText,
  resolvePriceListRows,
});

if (typeof window !== 'undefined') {
  window.PriceListOcr = priceListOcr;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = priceListOcr;
}

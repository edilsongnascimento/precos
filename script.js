const buscaInput = document.querySelector('#busca');
const produtosContainer = document.querySelector('#produtos');
const statusElement = document.querySelector('#status');
const openCameraButton = document.querySelector('#abrir-camera');
const closeCameraButton = document.querySelector('#fechar-camera');
const scannerDialog = document.querySelector('#leitor-camera');
const scannerVideo = document.querySelector('#video-camera');
const scannerStatus = document.querySelector('#status-camera');
const barcodePreview = document.querySelector('#codigo-detectado');
const detectedBarcodeValue = document.querySelector('#valor-codigo-detectado');
const scannerActions = document.querySelector('#acoes-camera');
const retryScanButton = document.querySelector('#ler-novamente');
const useBarcodeButton = document.querySelector('#usar-codigo');

let produtos = [];
let cameraStream = null;
let cameraControls = null;
let barcodeDetector = null;
let cameraActive = false;
let scanFrame = null;
let candidateBarcode = null;
let candidateStartedAt = 0;
let candidateReadCount = 0;
let readyBarcode = null;
const pageSize = 1000;
const requiredStableReads = 3;
const requiredStableDuration = 500;

const formatCurrency = (value) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

const normalize = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();

const renderProducts = (items) => {
  produtosContainer.replaceChildren();

  if (!items.length) {
    statusElement.textContent = 'Nenhum produto encontrado.';
    return;
  }

  statusElement.textContent = `${items.length} produto${items.length === 1 ? '' : 's'} encontrado${items.length === 1 ? '' : 's'}.`;

  items.forEach((produto) => {
    const card = document.createElement('article');
    card.className = 'product';

    const name = document.createElement('h2');
    name.textContent = produto.nome;

    const price = document.createElement('p');
    price.className = 'price';
    price.textContent = formatCurrency(produto.preco);

    const identifiers = document.createElement('p');
    identifiers.className = 'identifiers';
    identifiers.textContent = produto.barcode
      ? `Código: ${produto.codigo} · Barras: ${produto.barcode}`
      : `Código: ${produto.codigo}`;

    card.append(name, price, identifiers);
    produtosContainer.appendChild(card);
  });
};

const searchProducts = () => {
  const terms = normalize(buscaInput.value).split(/\s+/).filter(Boolean);

  if (!terms.length) {
    produtosContainer.replaceChildren();
    statusElement.textContent = `${produtos.length} produtos cadastrados. Digite para consultar um preço.`;
    return;
  }

  const encontrados = produtos.filter((produto) => {
    const searchableText = normalize([produto.nome, produto.codigo, produto.barcode].join(' '));
    return terms.every((term) => searchableText.includes(term));
  });

  renderProducts(encontrados);
};

const clearBarcodeCandidate = () => {
  candidateBarcode = null;
  candidateStartedAt = 0;
  candidateReadCount = 0;
  readyBarcode = null;
  barcodePreview.hidden = true;
  detectedBarcodeValue.textContent = '';
  scannerActions.hidden = true;
  useBarcodeButton.disabled = true;
};

const recordBarcodeDetection = (value) => {
  if (!cameraActive || readyBarcode) {
    return;
  }

  const barcode = typeof value === 'string' ? value.trim() : '';
  if (!barcode) {
    if (candidateBarcode) {
      candidateBarcode = null;
      candidateStartedAt = 0;
      candidateReadCount = 0;
      scannerStatus.textContent = 'Mantenha o código dentro da moldura para confirmar a leitura.';
    }
    return;
  }

  const now = performance.now();
  if (barcode !== candidateBarcode) {
    candidateBarcode = barcode;
    candidateStartedAt = now;
    candidateReadCount = 1;
    scannerStatus.textContent = 'Código detectado. Mantenha-o dentro da moldura para confirmar.';
    return;
  }

  candidateReadCount += 1;
  if (
    candidateReadCount >= requiredStableReads &&
    now - candidateStartedAt >= requiredStableDuration
  ) {
    readyBarcode = barcode;
    detectedBarcodeValue.textContent = barcode;
    barcodePreview.hidden = false;
    scannerActions.hidden = false;
    useBarcodeButton.disabled = false;
    scannerStatus.textContent = 'Confira o código reconhecido e confirme para pesquisar.';
    return;
  }

  scannerStatus.textContent = 'Confirmando a leitura... mantenha o código dentro da moldura.';
};

const stopCamera = () => {
  cameraActive = false;

  if (scanFrame !== null) {
    cancelAnimationFrame(scanFrame);
    scanFrame = null;
  }

  cameraControls?.stop();
  cameraControls = null;
  (cameraStream ?? scannerVideo.srcObject)?.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  barcodeDetector = null;
  scannerVideo.srcObject = null;
  clearBarcodeCandidate();
};

const closeScanner = () => {
  stopCamera();
  if (scannerDialog.open) {
    scannerDialog.close();
  }
};

const scanBarcode = async (detector) => {
  scanFrame = null;
  if (!cameraActive || readyBarcode) {
    return;
  }

  if (scannerVideo.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
    try {
      const barcodes = await detector.detect(scannerVideo);
      if (cameraActive) {
        recordBarcodeDetection(barcodes[0]?.rawValue);
      }
    } catch (error) {
      console.error('Erro ao ler o código de barras:', error);
      scannerStatus.textContent = 'Não foi possível ler o código. Feche e tente novamente.';
      closeScanner();
      return;
    }
  }

  if (cameraActive && !readyBarcode) {
    scanFrame = requestAnimationFrame(() => scanBarcode(detector));
  }
};

const startZXingCamera = async () => {
  const reader = new window.ZXingBrowser.BrowserMultiFormatReader();
  cameraActive = true;

  try {
    const controls = await reader.decodeFromConstraints(
      {
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      },
      scannerVideo,
      (result) => {
        if (!cameraActive || readyBarcode) {
          return;
        }

        recordBarcodeDetection(result?.getText());
      }
    );

    if (!scannerDialog.open) {
      controls.stop();
      return;
    }

    cameraControls = controls;
    scannerStatus.textContent = 'Posicione o código de barras dentro da moldura.';
  } catch (error) {
    console.error('Não foi possível iniciar a leitura pela câmera:', error);
    scannerStatus.textContent = error.name === 'NotAllowedError'
      ? 'Permita o acesso à câmera no navegador e tente novamente.'
      : 'Não foi possível iniciar a câmera. Verifique a permissão e tente novamente.';
    stopCamera();
  }
};

const startCamera = async () => {
  if (!scannerDialog.open) {
    scannerDialog.showModal();
  }
  clearBarcodeCandidate();
  barcodeDetector = null;
  scannerStatus.textContent = 'Iniciando câmera...';

  if (!navigator.mediaDevices?.getUserMedia) {
    scannerStatus.textContent = 'A câmera precisa de uma conexão segura (HTTPS) e suporte do navegador.';
    return;
  }

  if (!window.BarcodeDetector) {
    if (window.ZXingBrowser?.BrowserMultiFormatReader) {
      await startZXingCamera();
    } else {
      scannerStatus.textContent = 'Não foi possível carregar o leitor de códigos. Verifique sua conexão e tente novamente.';
    }
    return;
  }

  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    const supportedFormats = [
      'ean_13',
      'ean_8',
      'upc_a',
      'upc_e',
      'code_128',
      'code_39',
      'itf',
    ].filter((format) => formats.includes(format));

    if (!supportedFormats.length) {
      if (window.ZXingBrowser?.BrowserMultiFormatReader) {
        await startZXingCamera();
      } else {
        scannerStatus.textContent = 'Este navegador não oferece suporte aos formatos de código de barras do produto.';
      }
      return;
    }

    barcodeDetector = new window.BarcodeDetector({ formats: supportedFormats });
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' } },
    });
    if (!scannerDialog.open) {
      stopCamera();
      return;
    }

    scannerVideo.srcObject = cameraStream;
    await scannerVideo.play();
    if (!scannerDialog.open) {
      stopCamera();
      return;
    }

    scannerStatus.textContent = 'Posicione o código de barras dentro da moldura.';
    cameraActive = true;
    scanFrame = requestAnimationFrame(() => scanBarcode(barcodeDetector));
  } catch (error) {
    console.error('Não foi possível iniciar a leitura pela câmera:', error);
    scannerStatus.textContent = error.name === 'NotAllowedError'
      ? 'Permita o acesso à câmera no navegador e tente novamente.'
      : 'Não foi possível iniciar a câmera. Verifique a permissão e tente novamente.';
    stopCamera();
  }
};

const retryBarcodeScan = () => {
  clearBarcodeCandidate();
  scannerStatus.textContent = 'Posicione o código de barras dentro da moldura.';
  if (cameraActive && barcodeDetector && scanFrame === null) {
    scanFrame = requestAnimationFrame(() => scanBarcode(barcodeDetector));
  }
};

const useDetectedBarcode = () => {
  if (!readyBarcode) {
    return;
  }

  const barcode = readyBarcode;
  closeScanner();
  buscaInput.value = barcode;
  buscaInput.dispatchEvent(new Event('input', { bubbles: true }));
  buscaInput.focus({ preventScroll: true });
};

buscaInput.addEventListener('input', searchProducts);
openCameraButton.addEventListener('click', startCamera);
closeCameraButton.addEventListener('click', closeScanner);
retryScanButton.addEventListener('click', retryBarcodeScan);
useBarcodeButton.addEventListener('click', useDetectedBarcode);
scannerDialog.addEventListener('close', stopCamera);
scannerDialog.addEventListener('click', (event) => {
  if (event.target === scannerDialog) {
    closeScanner();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && scannerDialog.open) {
    closeScanner();
  }
});

const loadProducts = async () => {
  try {
    const config = window.SUPABASE_CONFIG;
    if (!config?.url || !config?.publishableKey) {
      throw new Error('A configuração do Supabase está incompleta.');
    }

    const endpoint = new URL(`${config.url.replace(/\/+$/, '')}/rest/v1/produtos`);
    endpoint.searchParams.set('select', 'id,"Nome",codigo,codigo_barras,preco');
    endpoint.searchParams.set('order', 'codigo.asc,id.asc');
    endpoint.searchParams.set('limit', String(pageSize));

    for (let offset = 0; ; offset += pageSize) {
      endpoint.searchParams.set('offset', String(offset));
      const response = await fetch(endpoint, {
        headers: { apikey: config.publishableKey },
      });

      if (!response.ok) {
        throw new Error(`Falha ao carregar produtos do Supabase (HTTP ${response.status}).`);
      }

      const data = await response.json();
      if (!Array.isArray(data)) {
        throw new Error('A resposta do Supabase não contém uma lista de produtos.');
      }

      produtos.push(
        ...data.map((produto) => ({
          nome: produto.Nome,
          codigo: produto.codigo,
          barcode: produto.codigo_barras,
          preco: produto.preco,
        }))
      );
      if (data.length < pageSize) {
        break;
      }
    }

    statusElement.textContent = `${produtos.length} produtos cadastrados. Digite para consultar um preço.`;
  } catch (error) {
    statusElement.textContent = `Não foi possível carregar os produtos: ${error.message}`;
    console.error('Erro ao carregar produtos:', error);
  }
};

loadProducts();

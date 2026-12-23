const { contextBridge, ipcRenderer } = require('electron');

// Arayüz file:// yerine Vercel'den açılınca eski localStorage ayarları bir kez taşınır
// (sayfa betiklerinden önce çalışır; main yalnızca Vercel kaynağına veri döner).
if (location.protocol === 'https:') {
  try {
    if (!localStorage.getItem('__makaraFileStorageMigrated')) {
      const seed = ipcRenderer.sendSync('ui-storage-seed');
      if (seed && typeof seed === 'object') {
        for (const [key, value] of Object.entries(seed)) {
          if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
        }
        localStorage.setItem('__makaraFileStorageMigrated', '1');
      }
    }
  } catch (_) {}
}

contextBridge.exposeInMainWorld('electronAPI', {
  checkInternetConnectivity: () => ipcRenderer.invoke('check-internet-connectivity'),
  /** Launcher kapandıktan sonra POS için tam ekran/kiosk */
  finishLauncherUi: () => ipcRenderer.invoke('finish-launcher-ui'),
  getBranchOptions: () => ipcRenderer.invoke('get-branch-options'),
  getActiveBranch: () => ipcRenderer.invoke('get-active-branch'),
  activateBranch: (branchKey) => ipcRenderer.invoke('activate-branch', branchKey),
  sultanReinstallMenuBundle: () => ipcRenderer.invoke('sultan-reinstall-menu-bundle'),
  getCategories: () => ipcRenderer.invoke('get-categories'),
  createCategory: (categoryData) => ipcRenderer.invoke('create-category', categoryData),
  updateCategory: (categoryId, categoryData) => ipcRenderer.invoke('update-category', categoryId, categoryData),
  deleteCategory: (categoryId) => ipcRenderer.invoke('delete-category', categoryId),
  reorderCategories: (orderedCategoryIds) => ipcRenderer.invoke('reorder-categories', orderedCategoryIds),
  getProducts: (categoryId) => ipcRenderer.invoke('get-products', categoryId),
  createSale: (saleData) => ipcRenderer.invoke('create-sale', saleData),
  getSales: () => ipcRenderer.invoke('get-sales'),
  getRecentSales: (hours) => ipcRenderer.invoke('get-recent-sales', hours),
  getAdisyonHistory: (cursor, limit) => ipcRenderer.invoke('get-adisyon-history', cursor, limit),
  getSaleDetails: (saleId) => ipcRenderer.invoke('get-sale-details', saleId),
  deleteSale: (saleId) => ipcRenderer.invoke('delete-sale', saleId),
  deleteAllSales: () => ipcRenderer.invoke('delete-all-sales'),
  // Table Order API
  createTableOrder: (orderData) => ipcRenderer.invoke('create-table-order', orderData),
  getTableOrders: (tableId) => ipcRenderer.invoke('get-table-orders', tableId),
  getTableOrderItems: (orderId) => ipcRenderer.invoke('get-table-order-items', orderId),
  setTableOrderItemsAsGift: (orderId, payload) =>
    ipcRenderer.invoke('set-table-order-items-as-gift', orderId, payload),
  cancelTableOrderItem: (itemId, cancelQuantity, cancelReason) => ipcRenderer.invoke('cancel-table-order-item', itemId, cancelQuantity, cancelReason),
  cancelTableOrderItemsBulk: (itemsToCancel, cancelReason) => ipcRenderer.invoke('cancel-table-order-items-bulk', itemsToCancel, cancelReason),
  previewCancelReceipt: (itemId, cancelQuantity) => ipcRenderer.invoke('preview-cancel-receipt', itemId, cancelQuantity),
  cancelEntireTableOrder: (orderId, cancelReason) => ipcRenderer.invoke('cancel-entire-table-order', orderId, cancelReason),
  completeTableOrder: (orderId, paymentMethod, campaignPercentage) => ipcRenderer.invoke('complete-table-order', orderId, paymentMethod, campaignPercentage),
  completeTableOrderWithDiscount: (orderId, paymentMethod, discountAmountTL) => ipcRenderer.invoke('complete-table-order', orderId, paymentMethod, null, discountAmountTL),
  transferTableOrder: (sourceTableId, targetTableId) => ipcRenderer.invoke('transfer-table-order', sourceTableId, targetTableId),
  transferOrderItems: (sourceOrderId, targetTableId, itemsToTransfer) => ipcRenderer.invoke('transfer-order-items', sourceOrderId, targetTableId, itemsToTransfer),
  mergeTableOrder: (sourceTableId, targetTableId) => ipcRenderer.invoke('merge-table-order', sourceTableId, targetTableId),
  // Settings API
  changePassword: (currentPin, newPin) => ipcRenderer.invoke('change-password', currentPin, newPin),
  getAdminPin: () => ipcRenderer.invoke('get-admin-pin'),
  // Product Management API
  createProduct: (productData) => ipcRenderer.invoke('create-product', productData),
  updateProduct: (productData) => ipcRenderer.invoke('update-product', productData),
  deleteProduct: (productId) => ipcRenderer.invoke('delete-product', productId),
  selectImageFile: (productId) => ipcRenderer.invoke('select-image-file', productId),
  createImageRecordsForAllProducts: () => ipcRenderer.invoke('create-image-records-for-all-products'),
  getFirebaseImages: () => ipcRenderer.invoke('get-firebase-images'),
  // Stock Management API
  adjustProductStock: (productId, adjustment) => ipcRenderer.invoke('adjust-product-stock', productId, adjustment),
  getProductStock: (productId) => ipcRenderer.invoke('get-product-stock', productId),
  toggleProductStockTracking: (productId, trackStock) => ipcRenderer.invoke('toggle-product-stock-tracking', productId, trackStock),
  markCategoryOutOfStock: (categoryId) => ipcRenderer.invoke('mark-category-out-of-stock', categoryId),
  // Update API
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  getDownloadedUpdate: () => ipcRenderer.invoke('get-downloaded-update'),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (event, info) => callback(info)),
  onUpdateDownloaded: (callback) => ipcRenderer.on('update-downloaded', (event, info) => callback(info)),
  onUpdateError: (callback) => ipcRenderer.on('update-error', (event, error) => callback(error)),
  onUpdateProgress: (callback) => ipcRenderer.on('update-download-progress', (event, progress) => callback(progress)),
  /** Katalog (kategori/ürün) Firebase senkronu ilerlemesi — activateBranch sırasında */
  registerRemoteUiUpdates: () => ipcRenderer.invoke('remote-ui-register'),
  applyRemoteUiUpdate: () => ipcRenderer.invoke('remote-ui-apply'),
  onRemoteUiUpdate: (callback) => {
    const channel = 'remote-ui-update-available';
    const listener = (_event, data) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },
  onCatalogSyncProgress: (callback) => {
    const channel = 'catalog-sync-progress';
    const listener = (_event, data) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },
  // Integration API
  getIntegrationSettings: () => ipcRenderer.invoke('get-integration-settings'),
  saveIntegrationSettings: (settings) => ipcRenderer.invoke('save-integration-settings', settings),
  testIntegrationConnection: (platform, settings) => ipcRenderer.invoke('test-integration-connection', platform, settings),
  // Print API
  printReceipt: (receiptData) => ipcRenderer.invoke('print-receipt', receiptData),
  printAdisyon: (adisyonData) => ipcRenderer.invoke('print-adisyon', adisyonData),
  reprintTableOrders: (orderId) => ipcRenderer.invoke('reprint-table-orders', orderId),
  /** Spotify (Premium) bağlantısı: telefondan şarkı arama / çalma için */
  spotifyStatus: () => ipcRenderer.invoke('spotify-status'),
  spotifyConnect: () => ipcRenderer.invoke('spotify-connect'),
  spotifyDisconnect: () => ipcRenderer.invoke('spotify-disconnect'),
  /** Müdür telefondan "Gün sonu adisyonları"nı isteyince kasa arayüzü yazıcı penceresini açar */
  onRemoteBulkAdisyon: (callback) => {
    const handler = (_event, payload) => callback(payload || {});
    ipcRenderer.on('remote-bulk-adisyon', handler);
    return () => ipcRenderer.removeListener('remote-bulk-adisyon', handler);
  },
  /** Yazdırma ilerlemesi (spooled → printing → kuyruk boşaldı). Döndürdüğü fonksiyon dinlemeyi bırakır. */
  onPrintTrack: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('print-track', handler);
    return () => ipcRenderer.removeListener('print-track', handler);
  },
  prepareAdisyonReceipts: (adisyonData) => ipcRenderer.invoke('prepare-adisyon-receipts', adisyonData),
  prepareAdisyonDesktop: (adisyonData) => ipcRenderer.invoke('prepare-adisyon-desktop', adisyonData),
  prepareAdisyonOnline: (adisyonData) => ipcRenderer.invoke('prepare-adisyon-online', adisyonData),
  printAdisyonByJobId: (printJobId) => ipcRenderer.invoke('print-adisyon-by-job-id', printJobId),
  printAdisyonPrepared: (receipts) => ipcRenderer.invoke('print-adisyon-prepared', receipts),
  // Printer Management API
  getPrinters: () => ipcRenderer.invoke('get-printers'),
  assignCategoryToPrinter: (assignmentData) => ipcRenderer.invoke('assign-category-to-printer', assignmentData),
  getPrinterAssignments: () => ipcRenderer.invoke('get-printer-assignments'),
  removePrinterAssignment: (printerName, printerType, categoryId) => ipcRenderer.invoke('remove-printer-assignment', printerName, printerType, categoryId),
  resetAllPrinterAssignments: () => ipcRenderer.invoke('reset-all-printer-assignments'),
  setCashierPrinter: (printerData) => ipcRenderer.invoke('set-cashier-printer', printerData),
  getCashierPrinter: () => ipcRenderer.invoke('get-cashier-printer'),
  // Table Order Partial Payment API
  updateTableOrderAmount: (orderId, paidAmount) => ipcRenderer.invoke('update-table-order-amount', orderId, paidAmount),
  createPartialPaymentSale: (saleData) => ipcRenderer.invoke('create-partial-payment-sale', saleData),
  payTableOrderItem: (itemId, paymentMethod, paidQuantity) => ipcRenderer.invoke('pay-table-order-item', itemId, paymentMethod, paidQuantity),
  payTableOrderItemsBulk: (payload) => ipcRenderer.invoke('pay-table-order-items-bulk', payload),
  // Exit API
  quitApp: () => ipcRenderer.invoke('quit-app'),
  // Mobile API
  getServerURL: () => ipcRenderer.invoke('get-server-url'),
  generateQRCode: () => ipcRenderer.invoke('generate-qr-code'),
  scanNetwork: () => ipcRenderer.invoke('scan-network'),
  getComputerHostname: () => ipcRenderer.invoke('get-computer-hostname'),
  getMobilePreferredHost: () => ipcRenderer.invoke('get-mobile-preferred-host'),
  setMobilePreferredHost: (host) => ipcRenderer.invoke('set-mobile-preferred-host', host),
  // Admin Dashboard API
  // Staff Management API
  createStaff: (staffData) => ipcRenderer.invoke('create-staff', staffData),
  updateStaffPassword: (staffId, newPassword) => ipcRenderer.invoke('update-staff-password', staffId, newPassword),
  deleteStaff: (staffId) => ipcRenderer.invoke('delete-staff', staffId),
  getStaff: () => ipcRenderer.invoke('get-staff'),
  syncStaffToFirestore: () => ipcRenderer.invoke('sync-staff-to-firestore'),
  verifyStaffPin: (password) => ipcRenderer.invoke('verify-staff-pin', password),
  setStaffManager: (staffId, isManager, managerAuthPassword) =>
    ipcRenderer.invoke('set-staff-manager', staffId, isManager, managerAuthPassword),
  setStaffChef: (staffId, isChef, managerAuthPassword) =>
    ipcRenderer.invoke('set-staff-chef', staffId, isChef, managerAuthPassword),
  getManagerOpsPasswordConfigured: () => ipcRenderer.invoke('get-manager-ops-password-configured'),
  // Image optimization API
  optimizeAllProductImages: () => ipcRenderer.invoke('optimize-all-product-images'),
  // Real-time updates
  onNewOrderCreated: (callback) => {
    ipcRenderer.on('new-order-created', (event, data) => callback(data));
    // Cleanup function döndür
    return () => {
      ipcRenderer.removeAllListeners('new-order-created');
    };
  },
  // Masa siparişi güncellendi (sonlandırma, aktar, birleştir, kısmi ödeme vb.)
  onTableOrderUpdated: (callback) => {
    ipcRenderer.on('table-order-updated', (event, data) => callback(data));
    return () => ipcRenderer.removeAllListeners('table-order-updated');
  },
  // Table Sync API
  startTableSync: () => ipcRenderer.invoke('start-table-sync'),
  stopTableSync: () => ipcRenderer.invoke('stop-table-sync'),
  getTableSyncStatus: () => ipcRenderer.invoke('get-table-sync-status'),
  // Broadcast Message API
  sendBroadcastMessage: (message) => ipcRenderer.invoke('send-broadcast-message', message),
  onBroadcastMessage: (callback) => {
    ipcRenderer.on('broadcast-message', (event, data) => callback(data));
    return () => {
      ipcRenderer.removeAllListeners('broadcast-message');
    };
  },
  // Window Management API
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  // Yan Ürünler API (Local kayıtlı, Firebase'e gitmez)
  getYanUrunler: () => ipcRenderer.invoke('get-yan-urunler'),
  createYanUrun: (urunData) => ipcRenderer.invoke('create-yan-urun', urunData),
  updateYanUrun: (urunData) => ipcRenderer.invoke('update-yan-urun', urunData),
  deleteYanUrun: (urunId) => ipcRenderer.invoke('delete-yan-urun', urunId)
});


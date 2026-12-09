import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Coffee,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Wifi,
  WifiOff,
  RefreshCw,
  Settings,
  BarChart3,
  Receipt,
  QrCode,
  Banknote,
  Search,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  Tag,
  Gift,
  X,
  Printer,
  ChevronRight,
  Database,
  Monitor,
  LayoutDashboard,
  Bell,
  Clock,
  ArrowRight,
  UtensilsCrossed,
  Eye,
  Upload,
  Menu,
  Ticket,
  LogOut,
  Sparkles,
  UserCheck,
  Key
} from 'lucide-react';
import {
  DEFAULT_LITE_MENU,
  TOPPINGS_LITE,
  getToppingsLite,
  saveToppingsLite,
  getGasUrl,
  setGasUrl,
  getStoreKey,
  setStoreKey,
  getStoreName,
  setStoreName,
  getOrCreateDeviceId,
  testGasConnection,
  fetchMenuItems,
  fetchMonthlySummary,
  fetchCustomerStamps,
  saveOrder,
  getOfflineOrders,
  syncOfflineQueue,
  setupNetworkListeners,
  getLocalHistory,
  broadcastLiveCartToCustomer,
  subscribeToCustomerOrders,
  updateCustomerOrderStatus,
  deleteCustomerOrder,
  clearAllCustomerOrders,
  getPaymentConfigLite,
  getNextDailyQueueLite,
  getDailyShiftLite,
  saveDailyShiftLite,
  closeDailyShiftLite,
  getCustomerOrders,
  saveCustomerOrdersList
} from './services/googleScriptService';
import { lookupStoreMember, saveStoreCustomerLoyalty } from './services/customerAuthService';
import {
  printThermalReceipt,
  printQueueTicket,
  printShiftSummaryTicket,
  kickCashDrawer
} from './utils/escposPrinter';
import {
  verifyAndActivateStoreKey,
  verifyAndActivateStoreLogin,
  getStoreActivation,
  checkAndResetDemoStoreIfNeeded,
  resetDemoStoreNow,
  deactivateCurrentStore,
  findStoreBySlugOrId,
  getStoreBySlugOrKeyAsync,
  generateCustomerStoreUrl,
  generateStorePosUrl,
  DEMO_LITE_STORE_KEY,
  DEMO_LITE_STORE_ID,
  getDeviceId
} from './data/resale';
import { supabaseMaster, submitDeviceIdForApproval, fetchStoresFromMaster } from './services/supabaseMaster';
import LiteStaffAuthModal from './components/LiteStaffAuthModal';
import LiteCustomerDisplay from './components/LiteCustomerDisplay';
import LiteOwnerPortal from './components/LiteOwnerPortal';

export default function AppLite() {
  // App Mode State: 'pos' (Cashier) | 'customer' (Customer Display) | 'owner' (Owner Portal)
  const [appMode, setAppModeState] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      let m = p.get('mode') || p.get('screen');
      const storeParam = p.get('store') || p.get('shop') || '';

      // Check if store param contains suffix mode (e.g. ?store=chalite-demo_mode=customer or ?store=demo_mode=customer)
      if (storeParam.includes('_mode=customer') || storeParam.includes('_mode=order')) {
        m = 'customer';
      }

      if (m === 'customer' || m === 'order' || m === 'queue' || p.get('table')) {
        try { sessionStorage.setItem('impos_lite_last_mode', 'customer'); } catch {}
        return 'customer';
      }
      if (m === 'owner' || m === 'backoffice' || m === 'admin') {
        try { sessionStorage.setItem('impos_lite_last_mode', 'owner'); } catch {}
        return 'owner';
      }

      // Check if returning from Social Login OAuth callback with returnUrl
      const returnUrl = sessionStorage.getItem('impos_auth_return_url') || sessionStorage.getItem('iampos_auth_return_url');
      if (returnUrl && (returnUrl.includes('customer') || returnUrl.includes('order'))) {
        return 'customer';
      }

      // If previously in customer screen or owner screen restored from sessionStorage
      const lastMode = sessionStorage.getItem('impos_lite_last_mode') || sessionStorage.getItem('iampos_lite_last_mode');
      if (lastMode === 'customer' && !p.has('pos')) {
        return 'customer';
      }
      if (lastMode === 'owner' && !p.has('pos')) {
        return 'owner';
      }
    }
    return 'pos';
  });

  // Custom setter for appMode to keep URL and sessionStorage in sync
  const setAppMode = (mode) => {
    setAppModeState(mode);
    try {
      sessionStorage.setItem('impos_lite_last_mode', mode);
      sessionStorage.setItem('iampos_lite_last_mode', mode);
      if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
        const p = new URLSearchParams(window.location.search);
        if (mode === 'pos') {
          p.delete('mode');
          p.delete('screen');
        } else {
          p.set('mode', mode);
        }
        const newUrl = `${window.location.pathname}${p.toString() ? `?${p.toString()}` : ''}`;
        window.history.replaceState({}, '', newUrl);
      }
    } catch (e) {
      console.warn('Sync appMode to URL/sessionStorage error:', e);
    }
  };

  // Store & License State (Multi-tenant URL detection: ?store=chalite-demo, ?store=demo)
  
  // Asynchronously resolve tenant from LicensApp Master DB if newly created and not in local cache
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = new URLSearchParams(window.location.search);
    const sParam = p.get('store') || p.get('shop');
    if (sParam && (!currentStoreTenant || currentStoreTenant.isDemoStore || currentStoreTenant.storeSlug !== sParam)) {
      getStoreBySlugOrKeyAsync(sParam).then((store) => {
        if (store) {
          setCurrentStoreTenant(store);
          setStoreNameState(store.storeName);
          setStoreKeyState(store.ownerKey);
          if (store.phone) setPromptPayPhone(store.phone);
          // Keep staffAuth aligned if store is loaded
          setStaffAuth((prev) => ({
            ...prev,
            storeId: store.storeId,
            storeSlug: store.storeSlug,
            storeKey: store.ownerKey,
            storeName: store.storeName,
            fullStore: store
          }));
        }
      });
    }
  }, []);
  
  const [currentStoreTenant, setCurrentStoreTenant] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const sParam = p.get('store') || p.get('shop');
      if (sParam) {
        const found = findStoreBySlugOrId(sParam);
        if (found) return found;
      }
    }
    const act = getStoreActivation();
    return (act?.storeId ? findStoreBySlugOrId(act.storeId) : null) || findStoreBySlugOrId('chalite-demo');
  });

  const [activeBranchId, setActiveBranchId] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const bParam = p.get('branch');
      if (bParam) return bParam;
      const sParam = p.get('store') || p.get('shop') || '';
      if (sParam.includes('-2')) return 'br-02';
      if (sParam.includes('-1')) return 'br-01';
    }
    return 'br-01';
  });

  const [storeName, setStoreNameState] = useState(() => currentStoreTenant?.storeName || getStoreName());
  const [storeKey, setStoreKeyState] = useState(() => currentStoreTenant?.ownerKey || getStoreKey());
  const [promptPayPhone, setPromptPayPhone] = useState(() => currentStoreTenant?.phone || localStorage.getItem('impos_lite_promptpay') || localStorage.getItem('iampos_lite_promptpay') || '0812345678');
  const [activationInfo, setActivationInfo] = useState(() => getStoreActivation());

  // Staff Authentication & Role Session State (Restored from sessionStorage)
  // If in Demo mode (?store=demo or default demo), auto-authenticate as Demo Cashier to immediately simulate the store!
  const [staffAuth, setStaffAuth] = useState(() => {
    try {
      const raw = sessionStorage.getItem('impos_lite_staff_session') || sessionStorage.getItem('iampos_lite_staff_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.isAuthenticated) return parsed;
      }
    } catch {}

    const isDemoRequested = typeof window !== 'undefined' && (
      new URLSearchParams(window.location.search).get('store') === 'demo' ||
      !new URLSearchParams(window.location.search).has('store')
    );

    if (isDemoRequested || currentStoreTenant?.isDemoStore) {
      const demoStore = currentStoreTenant || findStoreBySlugOrId('chalite-demo');
      return {
        isAuthenticated: true,
        username: 'มานี ชงดี (Demo แคชเชียร์)',
        role: 'cashier',
        storeId: demoStore?.storeId || 'STORE-LITE-DEMO',
        storeSlug: demoStore?.storeSlug || 'chalite-demo',
        storeKey: demoStore?.ownerKey || 'DEMOX-LITE-STORE-2026-TRIAL',
        storeName: demoStore?.storeName || 'ร้านชาชงดี ชาไทย (Lite Edition Demo)',
        branchId: 'br-01',
        isDemoStore: true,
        branches: demoStore?.branches || []
      };
    }

    return {
      isAuthenticated: false,
      username: '',
      role: 'cashier',
      storeId: currentStoreTenant?.storeId || '',
      storeSlug: currentStoreTenant?.storeSlug || '',
      storeKey: currentStoreTenant?.ownerKey || '',
      storeName: currentStoreTenant?.storeName || '',
      branchId: 'br-01',
      isDemoStore: false,
      branches: currentStoreTenant?.branches || []
    };
  });

  // Connection & Offline State
  const [isOnline, setIsOnline] = useState(() => typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [offlineCount, setOfflineCount] = useState(() => getOfflineOrders().length);
  const [isSyncing, setIsSyncing] = useState(false);
  const [gasUrl, setGasUrlState] = useState(() => getGasUrl());
  const [syncMessage, setSyncMessage] = useState('');

  // Menu & Catalog State
  const [menuItems, setMenuItems] = useState(DEFAULT_LITE_MENU);
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingMenu, setIsLoadingMenu] = useState(false);

  // Cart & Customization State
  const [cart, setCart] = useState([]);
  const [selectedDrink, setSelectedDrink] = useState(null);
  const [customServing, setCustomServing] = useState('เย็น'); // 'ร้อน' | 'เย็น' | 'ปั่น' | 'อื่นๆ'
  const [customSize, setCustomSize] = useState('M'); // 'S' | 'M' | 'L'
  const [customSweetness, setCustomSweetness] = useState('100%');
  const [customIce, setCustomIce] = useState('ปกติ');
  const [customToppings, setCustomToppings] = useState([]);
  const [customNote, setCustomNote] = useState('');
  const [customQty, setCustomQty] = useState(1);

  // Customer Loyalty & Discounts
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerStamps, setCustomerStamps] = useState(null);
  const [isLookingUpPhone, setIsLookingUpPhone] = useState(false);
  const [useFreeDrinkDiscount, setUseFreeDrinkDiscount] = useState(false);
  const [selectedDiscountPercent, setSelectedDiscountPercent] = useState(0);

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState('promptpay'); // 'promptpay' | 'cash'
  const [cashReceived, setCashReceived] = useState('');
  const [isPaying, setIsPaying] = useState(false);
  const [lastCompletedOrder, setLastCompletedOrder] = useState(null);

  // Modals
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showDailyCloseModal, setShowDailyCloseModal] = useState(false);
  const [dailyCloseTab, setDailyCloseTab] = useState('reconcile'); // 'reconcile' | 'history'
  const [openingFloat, setOpeningFloat] = useState(1000);
  const [actualCountedCash, setActualCountedCash] = useState('');
  const [shiftHistoryList, setShiftHistoryList] = useState([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Customer Incoming Orders State (Real-Time from Self-Order)
  const [customerOrders, setCustomerOrders] = useState([]);
  const [showCustomerOrdersModal, setShowCustomerOrdersModal] = useState(false);
  const [showQrOrderModal, setShowQrOrderModal] = useState(false);
  const [selectedTableQr, setSelectedTableQr] = useState('');
  const [customerOrdersTab, setCustomerOrdersTab] = useState('pending'); // 'pending' | 'brewing' | 'ready' | 'all'
  const [customerOrderSearch, setCustomerOrderSearch] = useState('');
  const [viewingSlipUrl, setViewingSlipUrl] = useState(null);

  // Settings Modal State
  const [settingsGasUrl, setSettingsGasUrl] = useState(gasUrl);
  const [settingsStoreKey, setSettingsStoreKey] = useState(storeKey);
  const [settingsStoreName, setSettingsStoreName] = useState(storeName);
  const [settingsPromptPay, setSettingsPromptPay] = useState(promptPayPhone);
  const [testResult, setTestResult] = useState(null);
  const [isTestingGas, setIsTestingGas] = useState(false);

  // Monthly Summary Data
  const [monthlySummaries, setMonthlySummaries] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Today's Orders & Performance Summary for Daily Shift Close
  const todayOrders = useMemo(() => {
    const localList = getLocalHistory();
    const todayDateStr = new Date().toISOString().slice(0, 10);
    return localList.filter((ord) => {
      if (!ord.timestamp) return false;
      return ord.timestamp.slice(0, 10) === todayDateStr;
    });
  }, [showDailyCloseModal, lastCompletedOrder]);

  const todaySummary = useMemo(() => {
    const totalRev = todayOrders.reduce((sum, o) => sum + (Number(o.netTotal) || 0), 0);
    const totalCups = todayOrders.reduce((sum, o) => sum + (Number(o.totalCups) || 0), 0);
    const cashSales = todayOrders
      .filter((o) => o.paymentMethod === 'Cash')
      .reduce((sum, o) => sum + (Number(o.netTotal) || 0), 0);
    const promptPaySales = todayOrders
      .filter((o) => o.paymentMethod === 'PromptPay')
      .reduce((sum, o) => sum + (Number(o.netTotal) || 0), 0);

    return {
      totalRevenue: totalRev,
      totalCups,
      ordersCount: todayOrders.length,
      cashSales,
      promptPaySales
    };
  }, [todayOrders]);

  const openDailyCloseModal = () => {
    const shift = getDailyShiftLite();
    setOpeningFloat(shift.openingFloat !== undefined ? shift.openingFloat : 1000);
    try {
      const rawHist = localStorage.getItem('impos_lite_shift_history') || localStorage.getItem('iampos_lite_shift_history');
      setShiftHistoryList(rawHist ? JSON.parse(rawHist) : []);
    } catch {}
    setActualCountedCash('');
    setShowDailyCloseModal(true);
  };

  // Network listener & auto sync
  useEffect(() => {
    // URL Security Sanitizer: Strip leaked sensitive keys (?key=...) from address bar
    if (typeof window !== 'undefined' && window.location.search) {
      const p = new URLSearchParams(window.location.search);
      let changed = false;
      ['key', 'ownerKey', 'storeKey', 'licenseKey', 'branchKey'].forEach((sensitive) => {
        if (p.has(sensitive)) {
          p.delete(sensitive);
          changed = true;
        }
      });
      if (changed && window.history && window.history.replaceState) {
        const cleanUrl = `${window.location.pathname}${p.toString() ? `?${p.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      }
    }

    const cleanup = setupNetworkListeners((status) => {
      setIsOnline(status.online);
      setOfflineCount(getOfflineOrders().length);
      if (status.synced) {
        showToastNotification(`ซิงค์ข้อมูลอัตโนมัติสำเร็จ ${status.synced} บิล`);
      }
    });

    // Initial load
    loadMenu();

    return cleanup;
  }, []);

  // Silent background device registration and Realtime sync with LicensApp
  useEffect(() => {
    const activeKey = staffAuth?.storeKey || staffAuth?.fullStore?.ownerKey;
    const activeStoreId = staffAuth?.storeId || staffAuth?.fullStore?.storeId;
    if (activeKey || activeStoreId) {
      const devId = getDeviceId();
      submitDeviceIdForApproval(
        activeKey || activeStoreId,
        devId,
        staffAuth?.username ? `เครื่อง ${staffAuth.username} (Lite POS)` : 'เครื่อง POS หน้าร้าน'
      ).catch(() => {});
    }

    // Refresh store details from Master DB
    const syncWithMaster = async () => {
      try {
        const remote = await fetchStoresFromMaster(
          staffAuth?.storeKey || staffAuth?.fullStore?.ownerKey || staffAuth?.storeId
        );
        if (remote && (staffAuth?.storeId || staffAuth?.storeKey)) {
          const updatedStore = remote.find(
            s => s.storeId === staffAuth.storeId || s.ownerKey === staffAuth.storeKey
          );
          if (updatedStore && updatedStore.branches) {
            setStaffAuth(prev => {
              const next = { ...prev, branches: updatedStore.branches, fullStore: updatedStore };
              sessionStorage.setItem('impos_lite_staff_session', JSON.stringify(next));
              return next;
            });
          }
        }
      } catch {}
    };

    // Immediate initial sync
    if (staffAuth?.storeId || staffAuth?.storeKey) {
      syncWithMaster();
    }

    // Realtime Supabase listener to sync store branches, quotas and approvals silently
    let realtimeChannel = null;
    let pollTimer = null;

    if (supabaseMaster) {
      realtimeChannel = supabaseMaster
        .channel(`imposlite_silent_${staffAuth?.storeId || 'common'}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'store_licenses' },
          () => {
            syncWithMaster();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'authorized_devices' },
          () => {
            syncWithMaster();
          }
        )
        .subscribe();

      // Fallback Polling every 4 seconds to guarantee instantaneous updates
      pollTimer = setInterval(syncWithMaster, 4000);
    }

    return () => {
      if (realtimeChannel && supabaseMaster) {
        supabaseMaster.removeChannel(realtimeChannel);
      }
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [staffAuth?.storeId, staffAuth?.storeKey]);

  // Audio chime for new incoming customer order
  const playNewOrderDing = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.setValueAtTime(659.25, audioCtx.currentTime); // E5
      osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.45);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.45);
    } catch {}
  };

  // Subscribe to real-time customer self-orders
  useEffect(() => {
    const unsub = subscribeToCustomerOrders((orders) => {
      if (orders) {
        setCustomerOrders((prev) => {
          const prevPending = prev.filter((o) => o.status === 'pending').length;
          const newPending = orders.filter((o) => o.status === 'pending').length;
          if (newPending > prevPending) {
            playNewOrderDing();
            showToastNotification(`🛎️ มีออเดอร์ใหม่จากลูกค้า! (${newPending} รายการรอรับ)`);
          }
          return orders;
        });
      }
    });
    return unsub;
  }, []);

  const pendingCustomerOrdersCount = useMemo(() => {
    return customerOrders.filter((o) => o.status === 'pending').length;
  }, [customerOrders]);

  // Push customer self-order into Cashier POS cart
  const handlePushOrderToCart = (customerOrder) => {
    const itemsToAdd = (customerOrder.items || []).map((it) => ({
      cartItemId: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      id: it.id,
      name: it.name,
      nameEn: it.nameEn || '',
      category: it.category || 'milktea',
      size: it.size || 'M',
      sweetness: it.sweetness || '100%',
      ice: it.ice || 'ปกติ',
      toppings: it.toppings || [],
      note: `${customerOrder.tableNo ? `[${customerOrder.tableNo}] ` : ''}${customerOrder.customerName ? `${customerOrder.customerName}: ` : ''}${it.note || ''}`.trim(),
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      totalPrice: it.totalPrice
    }));

    setCart((prev) => [...prev, ...itemsToAdd]);
    if (customerOrder.customerPhone && customerOrder.customerPhone !== '-') {
      setCustomerPhone(customerOrder.customerPhone);
    }
    updateCustomerOrderStatus(customerOrder.orderId, 'brewing');
    setShowCustomerOrdersModal(false);
    setAppMode('pos');
    showToastNotification(`ดึงออเดอร์ "${customerOrder.orderId}" เข้าตะกร้าคิดเงินเรียบร้อย`);
  };

  // Verify slip & accept order
  const handleVerifySlip = (orderId, newStatus = 'brewing') => {
    updateCustomerOrderStatus(orderId, newStatus, { slipVerified: true });
    showToastNotification('✅ ยืนยันสลิปถูกต้อง และรับออเดอร์แล้ว');
  };

  const loadMenu = async (targetStoreId = null) => {
    setIsLoadingMenu(true);
    try {
      const res = await fetchMenuItems(targetStoreId || staffAuth?.storeId);
      if (res.items && res.items.length > 0) {
        setMenuItems(res.items);
      }
    } finally {
      setIsLoadingMenu(false);
    }
  };

  const handleStaffAuthenticated = (authData) => {
    const updated = {
      isAuthenticated: true,
      username: authData.username,
      role: authData.role || 'cashier',
      storeId: authData.storeId,
      storeSlug: authData.storeSlug,
      storeKey: authData.storeKey,
      storeName: authData.storeName,
      branchId: authData.branchId || 'br-01',
      isDemoStore: !!authData.isDemoStore,
      branches: authData.branches || []
    };
    setStaffAuth(updated);
    try {
      sessionStorage.setItem('impos_lite_staff_session', JSON.stringify(updated));
    } catch {}

    setStoreNameState(authData.storeName || getStoreName());
    setStoreKeyState(authData.storeKey || getStoreKey());
    setActivationInfo(getStoreActivation());

    if (authData.isDemoStore) {
      checkAndResetDemoStoreIfNeeded();
    }
    loadMenu(authData.storeId);
    showToastNotification(`เข้าสู่ระบบสำเร็จ: ${authData.username} (${authData.role === 'admin' ? 'แอดมิน' : 'แคชเชียร์'})`);
  };

  const handleStaffLogout = () => {
    setStaffAuth({
      isAuthenticated: false,
      username: '',
      role: 'cashier',
      storeId: '',
      storeSlug: '',
      storeKey: '',
      storeName: '',
      branchId: 'br-01',
      isDemoStore: false,
      branches: []
    });
    try {
      sessionStorage.removeItem('impos_lite_staff_session');
      sessionStorage.removeItem('iampos_lite_staff_session');
    } catch {}
    showToastNotification('ออกจากระบบเรียบร้อยแล้ว');
  };

  const handleSwitchStore = () => {
    handleStaffLogout();
    deactivateCurrentStore();
    setActivationInfo(null);
    showToastNotification('ออกจากร้านค้าเรียบร้อย กรุณากรอก Store Key หรือเลือก Demo');
  };

  const handleSwitchBranch = (newBranchId) => {
    const updated = { ...staffAuth, branchId: newBranchId };
    setStaffAuth(updated);
    try {
      sessionStorage.setItem('impos_lite_staff_session', JSON.stringify(updated));
    } catch {}
    const bName = staffAuth.branches?.find((b) => b.id === newBranchId)?.name || newBranchId;
    showToastNotification(`สลับสาขาเป็น: ${bName}`);
  };

  const handleManualDemoReset = () => {
    if (window.confirm('คุณต้องการรีเซ็ตข้อมูลร้านค้า Demo ทั้งหมด (เมนู, ท็อปปิ้ง, ออเดอร์, ยอดขาย) กลับเป็นค่าเริ่มต้นใช่หรือไม่?')) {
      resetDemoStoreNow();
      loadMenu(staffAuth?.storeId);
      showToastNotification('คืนค่าเริ่มต้นร้านค้า Demo เรียบร้อยแล้ว');
    }
  };

  // Midnight auto-reset interval (หลัง 00:00 ทุกวัน)
  useEffect(() => {
    checkAndResetDemoStoreIfNeeded();
    const interval = setInterval(() => {
      if (checkAndResetDemoStoreIfNeeded()) {
        if (staffAuth?.isDemoStore) {
          loadMenu(staffAuth?.storeId);
          showToastNotification('00:00 น. ระบบรีเซ็ตข้อมูลร้านค้า Demo กลับสู่ค่าเริ่มต้นประจำวันเรียบร้อย');
        }
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [staffAuth?.isDemoStore, staffAuth?.storeId]);

  const showToastNotification = (msg) => {
    setSyncMessage(msg);
    setTimeout(() => setSyncMessage(''), 4500);
  };

  // Trigger manual sync
  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncMessage('กำลังซิงค์รายการขายขึ้น Google Sheets...');
    try {
      const res = await syncOfflineQueue();
      if (res.success) {
        setOfflineCount(res.remaining || 0);
        showToastNotification(res.message);
      } else {
        showToastNotification(res.message);
      }
    } catch (e) {
      showToastNotification('เกิดข้อผิดพลาดในการซิงค์: ' + e.message);
    } finally {
      setIsSyncing(false);
    }
  };

  // Filter menu
  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      const matchCat = activeCategory === 'all' || item.category === activeCategory;
      const matchQuery =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.nameEn && item.nameEn.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchCat && matchQuery;
    });
  }, [menuItems, activeCategory, searchQuery]);

  // Filtered Customer Orders for Orders View & Modal
  const filteredCustomerOrders = useMemo(() => {
    return customerOrders.filter((ord) => {
      const matchTab = customerOrdersTab === 'all' || ord.status === customerOrdersTab;
      const matchSearch =
        !customerOrderSearch.trim() ||
        ord.orderId?.toLowerCase().includes(customerOrderSearch.toLowerCase()) ||
        ord.customerName?.toLowerCase().includes(customerOrderSearch.toLowerCase()) ||
        ord.customerPhone?.includes(customerOrderSearch) ||
        ord.tableNo?.toLowerCase().includes(customerOrderSearch.toLowerCase());
      return matchTab && matchSearch;
    });
  }, [customerOrders, customerOrdersTab, customerOrderSearch]);

  // Render a single Customer Order Card (shared by Orders View & Modal)
  const renderOrderCard = (ord) => (
    <div
      key={ord.orderId}
      className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-3 hover:border-slate-700 transition shadow-lg"
    >
      {/* Order Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-black text-amber-400 text-sm sm:text-base">
              {ord.queueNumber ? `Q-${String(ord.queueNumber).padStart(3, '0')}` : ord.orderId}
            </span>
            <span className="text-xs font-bold text-white bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-800">
              {ord.tableNo || 'รับกลับบ้าน'}
            </span>
            <span className="text-xs text-slate-300 font-semibold">
              คุณ {ord.customerName}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
            <span>สั่งเมื่อ: {new Date(ord.createdAt).toLocaleTimeString('th-TH')}</span>
            {ord.customerPhone && (
              <span>• เบอร์: <strong className="text-purple-300 font-mono">{ord.customerPhone}</strong></span>
            )}
          </div>
        </div>

        {/* Status Badge */}
        <div>
          {ord.status === 'pending' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span>
              รอรับออเดอร์
            </span>
          )}
          {ord.status === 'brewing' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center gap-1">
              <Coffee className="w-3.5 h-3.5" />
              กำลังชง
            </span>
          )}
          {ord.status === 'ready' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 animate-pulse">
              <Bell className="w-3.5 h-3.5" />
              พร้อมรับ
            </span>
          )}
          {ord.status === 'completed' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-800 text-slate-400 border border-slate-700">
              เสร็จสิ้น
            </span>
          )}
          {ord.status === 'cancelled' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
              ยกเลิกแล้ว
            </span>
          )}
        </div>
      </div>

      {/* Items List */}
      <div className="space-y-1.5">
        {ord.items?.map((it, idx) => (
          <div key={idx} className="flex justify-between items-start text-xs bg-slate-900/80 p-2 rounded-xl">
            <div>
              <div className="font-semibold text-white">
                {it.name} [{it.size}] <span className="text-amber-400 font-bold">x{it.quantity}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                หวาน {it.sweetness} • {it.ice}
                {it.toppings?.length > 0 && ` • ${it.toppings.map((t) => t.name).join(', ')}`}
              </div>
              {it.note && <div className="text-[10px] text-slate-500 italic mt-0.5">{it.note}</div>}
            </div>
            <span className="font-bold text-amber-400">฿{it.totalPrice}</span>
          </div>
        ))}
      </div>

      {/* Payment & Slip Section */}
      <div className="bg-slate-900/90 rounded-xl p-2.5 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          {ord.slipImage ? (
            <div
              className="relative group cursor-pointer shrink-0"
              onClick={() => setViewingSlipUrl(ord.slipImage)}
              title="คลิกเพื่อดูสลิปขนาดเต็ม"
            >
              <img
                src={ord.slipImage}
                alt="Slip"
                className="w-12 h-12 object-cover rounded-lg border border-slate-700 hover:border-amber-400 transition"
              />
              <div className="absolute inset-0 bg-black/40 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <Eye className="w-4 h-4 text-white" />
              </div>
            </div>
          ) : (
            <div className="w-10 h-10 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-600 shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          )}

          <div className="text-xs">
            <div className="font-bold text-white flex items-center gap-1.5">
              <span>สถานะสลิป:</span>
              {ord.slipVerified ? (
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> ตรวจสอบสลิปแล้ว
                </span>
              ) : ord.slipImage ? (
                <span className="text-amber-400 font-bold flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> รอตรวจสอบสลิป
                </span>
              ) : (
                <span className="text-slate-500 font-normal">ไม่มีแนบสลิป (เงินสด/หน้าร้าน)</span>
              )}
            </div>
            {ord.slipImage && (
              <button
                type="button"
                onClick={() => setViewingSlipUrl(ord.slipImage)}
                className="text-[11px] text-amber-400 hover:underline flex items-center gap-1 mt-0.5"
              >
                <Eye className="w-3 h-3" />
                <span>คลิกเพื่อดูสลิปขนาดเต็ม</span>
              </button>
            )}
          </div>
        </div>

        {/* Slip Verification Button */}
        {ord.slipImage && !ord.slipVerified && (
          <button
            type="button"
            onClick={() => handleVerifySlip(ord.orderId, ord.status === 'pending' ? 'brewing' : ord.status)}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 active:scale-95 transition"
            title="ยืนยันว่าสลิปโอนเงินถูกต้อง และเริ่มรับออเดอร์"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>ยืนยันสลิปถูกต้อง & รับออเดอร์</span>
          </button>
        )}
      </div>

      {/* Total & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
        <div className="text-xs">
          <span className="text-slate-400">รวม {ord.totalCups} แก้ว: </span>
          <span className="font-extrabold text-amber-400 text-sm sm:text-base">฿{ord.totalPrice} บาท</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Push to Cashier Cart */}
          <button
            onClick={() => handlePushOrderToCart(ord)}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow flex items-center gap-1 active:scale-95 transition"
            title="นำเครื่องดื่มในออเดอร์นี้ใส่ตะกร้าคิดเงินหน้าร้านทันที"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>ดึงเข้าตะกร้าคิดเงิน</span>
          </button>

          {/* Status Stepper Actions */}
          {ord.status === 'pending' && (
            <button
              onClick={() => updateCustomerOrderStatus(ord.orderId, 'brewing')}
              className="px-3 py-1.5 rounded-xl bg-sky-950/80 hover:bg-sky-900/80 border border-sky-700 text-sky-300 font-bold text-xs flex items-center gap-1 transition"
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>เริ่มชง</span>
            </button>
          )}

          {ord.status === 'brewing' && (
            <button
              onClick={() => updateCustomerOrderStatus(ord.orderId, 'ready')}
              className="px-3 py-1.5 rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-700 text-emerald-300 font-bold text-xs flex items-center gap-1 transition animate-pulse"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>พร้อมรับ</span>
            </button>
          )}

          {ord.status === 'ready' && (
            <>
              <button
                onClick={() => {
                  updateCustomerOrderStatus(ord.orderId, 'ready', { lastCalledAt: Date.now() });
                  showToastNotification(`📢 ประกาศเรียกคิว ${ord.queueNumber || ord.orderId}`);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1 transition"
                title="เรียกคิวซ้ำด้วยเสียงพูดภาษาไทย"
              >
                <Bell className="w-3.5 h-3.5 fill-current" />
                <span>เรียกซ้ำ</span>
              </button>
              <button
                onClick={() => updateCustomerOrderStatus(ord.orderId, 'completed')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition"
              >
                <span>เสร็จสิ้น</span>
              </button>
            </>
          )}

          {ord.status !== 'completed' && ord.status !== 'cancelled' && (
            <button
              onClick={() => {
                if (confirm(`คุณแน่ใจว่าต้องการยกเลิกออเดอร์ "${ord.orderId}"?`)) {
                  updateCustomerOrderStatus(ord.orderId, 'cancelled');
                }
              }}
              className="p-1.5 text-slate-500 hover:text-rose-400 transition"
              title="ยกเลิกออเดอร์"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  // Pricing Resolver Helper: Calculates price based on serving type and cup size
  const resolveDrinkPrice = (drink, serving, sizeId) => {
    if (!drink) return 0;
    const defaultM = Number(drink.price || 0);

    // 1. Serving: HOT (ร้อน)
    if (serving === 'ร้อน') {
      const hotM = drink.priceHot !== undefined && drink.priceHot !== '' ? Number(drink.priceHot) : defaultM;
      if (sizeId === 'S') {
        return drink.priceHotS !== undefined && drink.priceHotS !== ''
          ? Number(drink.priceHotS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS)
              : (hotM > 10 ? hotM - 10 : hotM));
      }
      if (sizeId === 'L') {
        return drink.priceHotL !== undefined && drink.priceHotL !== ''
          ? Number(drink.priceHotL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL)
              : hotM + 10);
      }
      return hotM;
    }

    // 2. Serving: ICED (เย็น)
    if (serving === 'เย็น') {
      const icedM = drink.priceIced !== undefined && drink.priceIced !== '' ? Number(drink.priceIced) : defaultM;
      if (sizeId === 'S') {
        return drink.priceIcedS !== undefined && drink.priceIcedS !== ''
          ? Number(drink.priceIcedS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS)
              : (icedM > 10 ? icedM - 10 : icedM));
      }
      if (sizeId === 'L') {
        return drink.priceIcedL !== undefined && drink.priceIcedL !== ''
          ? Number(drink.priceIcedL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL)
              : icedM + 10);
      }
      return icedM;
    }

    // 3. Serving: FRAPPE (ปั่น)
    if (serving === 'ปั่น') {
      const addon = Number(drink.frappeAddon !== undefined ? drink.frappeAddon : 10);
      const frappeM = drink.priceFrappe !== undefined && drink.priceFrappe !== ''
        ? Number(drink.priceFrappe)
        : defaultM + addon;
      if (sizeId === 'S') {
        return drink.priceFrappeS !== undefined && drink.priceFrappeS !== ''
          ? Number(drink.priceFrappeS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS) + addon
              : (defaultM > 10 ? defaultM - 10 + addon : defaultM + addon));
      }
      if (sizeId === 'L') {
        return drink.priceFrappeL !== undefined && drink.priceFrappeL !== ''
          ? Number(drink.priceFrappeL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL) + addon
              : defaultM + 10 + addon);
      }
      return frappeM;
    }

    // 4. Serving: OTHER / DEFAULT
    if (sizeId === 'S') {
      return drink.priceS !== undefined && drink.priceS !== ''
        ? Number(drink.priceS)
        : (defaultM > 10 ? defaultM - 10 : defaultM);
    }
    if (sizeId === 'L') {
      return drink.priceL !== undefined && drink.priceL !== ''
        ? Number(drink.priceL)
        : defaultM + 10;
    }
    return defaultM;
  };

  // Open customizer modal
  const openCustomizer = (drink) => {
    setSelectedDrink(drink);

    // Resolve allowed serving types
    let allowedST = ['ร้อน', 'เย็น', 'ปั่น'];
    if (Array.isArray(drink.servingTypes) && drink.servingTypes.length > 0) {
      allowedST = drink.servingTypes.map((t) => (t === 'hot' ? 'ร้อน' : t === 'iced' ? 'เย็น' : t === 'frappe' ? 'ปั่น' : t === 'other' ? 'อื่นๆ' : t));
    } else if (drink.category === 'bakery' || drink.category === 'dessert' || drink.category === 'snack') {
      allowedST = ['อื่นๆ'];
    }

    let defaultST = 'เย็น';
    if (drink.defaultServingType) {
      const mapped = drink.defaultServingType === 'hot' ? 'ร้อน' : drink.defaultServingType === 'iced' ? 'เย็น' : drink.defaultServingType === 'frappe' ? 'ปั่น' : 'อื่นๆ';
      if (allowedST.includes(mapped)) defaultST = mapped;
    } else if (!allowedST.includes('เย็น') && allowedST.length > 0) {
      defaultST = allowedST[0];
    }
    setCustomServing(defaultST);

    const hasSizes = drink.allowSizes !== false && drink.sizeOption !== 'single' && drink.sizeOption !== 'none';
    setCustomSize(hasSizes ? 'M' : '-');
    setCustomSweetness(drink.allowSweetness !== false && drink.sweetnessOption !== 'none' ? '100%' : '-');
    setCustomIce(drink.allowIce !== false && defaultST === 'เย็น' ? 'ปกติ' : '-');
    setCustomToppings([]);
    setCustomNote('');
    setCustomQty(1);
  };

  // Toggle topping
  const toggleTopping = (topping) => {
    setCustomToppings((prev) => {
      const exists = prev.find((t) => t.id === topping.id);
      if (exists) {
        return prev.filter((t) => t.id !== topping.id);
      } else {
        return [...prev, topping];
      }
    });
  };

  // Add to cart from customizer
  const handleAddToCart = () => {
    if (!selectedDrink) return;

    const hasSizes = selectedDrink.allowSizes !== false && selectedDrink.sizeOption !== 'single' && selectedDrink.sizeOption !== 'none';
    const basePrice = hasSizes
      ? resolveDrinkPrice(selectedDrink, customServing, customSize)
      : resolveDrinkPrice(selectedDrink, customServing, 'M');

    const toppingsTotal = selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none'
      ? customToppings.reduce((sum, t) => sum + (t.price || 0), 0)
      : 0;

    const unitPrice = Math.max(0, basePrice + toppingsTotal);

    const cartItem = {
      cartItemId: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      id: selectedDrink.id,
      name: selectedDrink.name,
      nameEn: selectedDrink.nameEn,
      category: selectedDrink.category,
      serving: customServing,
      size: hasSizes ? customSize : '-',
      sweetness: selectedDrink.allowSweetness !== false && selectedDrink.sweetnessOption !== 'none' ? customSweetness : '-',
      ice: (selectedDrink.allowIce !== false && customServing === 'เย็น') ? customIce : '-',
      toppings: selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none' ? [...customToppings] : [],
      note: customNote.trim(),
      unitPrice,
      quantity: customQty,
      totalPrice: unitPrice * customQty
    };

    setCart((prev) => [...prev, cartItem]);
    setSelectedDrink(null);
    showToastNotification(`เพิ่ม "${cartItem.name} (${customServing})" ลงตะกร้าแล้ว`);
  };

  // Cart operations
  const updateQuantity = (cartItemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartItemId === cartItemId) {
            const newQty = item.quantity + delta;
            return newQty > 0
              ? { ...item, quantity: newQty, totalPrice: item.unitPrice * newQty }
              : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeCartItem = (cartItemId) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const clearCart = () => {
    setCart([]);
    setCustomerPhone('');
    setCustomerStamps(null);
    setUseFreeDrinkDiscount(false);
    setSelectedDiscountPercent(0);
    setCashReceived('');
  };

  // Member & Stamp lookup (supports phone, memberId, or customer name)
  const handlePhoneLookup = async () => {
    if (!customerPhone.trim()) return;
    setIsLookingUpPhone(true);
    try {
      const q = customerPhone.trim();
      // 1. Check registered store member database (Phone / Member ID / Name)
      const storeMem = lookupStoreMember(q);
      if (storeMem) {
        setCustomerStamps(storeMem);
        showToastNotification(`พบสมาชิก: ${storeMem.name || 'ลูกค้า'} (${storeMem.memberId || storeMem.id}) สะสม ${storeMem.stamps || 1}/10 แก้ว`);
        return;
      }

      // 2. Fallback to GAS / Cloud fetchCustomerStamps
      const data = await fetchCustomerStamps(q);
      if (data) {
        setCustomerStamps(data);
        showToastNotification(`พบข้อมูลสมาชิก: ${data.name || 'ลูกค้า'} มี ${data.stamps || 0} แต้ม`);
      } else {
        setCustomerStamps({ phone: q, stamps: 1, totalOrders: 0, isNew: true });
        showToastNotification('สมาชิกลูกค้าใหม่ (ได้รับ 1 แต้มต้อนรับทันที)');
      }
    } catch {
      setCustomerStamps({ phone: customerPhone.trim(), stamps: 1 });
    } finally {
      setIsLookingUpPhone(false);
    }
  };

  // Cart totals calculation
  const totalCups = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.totalPrice, 0);
  }, [cart]);

  const discountAmount = useMemo(() => {
    let disc = 0;
    // Free drink discount (free 1 cup, lowest price)
    if (useFreeDrinkDiscount && cart.length > 0) {
      const minPrice = Math.min(...cart.map((c) => c.unitPrice));
      disc += minPrice;
    }
    // Percentage discount
    if (selectedDiscountPercent > 0) {
      const remaining = Math.max(0, subtotal - disc);
      disc += Math.round((remaining * selectedDiscountPercent) / 100);
    }
    return disc;
  }, [cart, subtotal, useFreeDrinkDiscount, selectedDiscountPercent]);

  const netTotal = useMemo(() => {
    return Math.max(0, subtotal - discountAmount);
  }, [subtotal, discountAmount]);

  const cashChange = useMemo(() => {
    const received = Number(cashReceived) || 0;
    return Math.max(0, received - netTotal);
  }, [cashReceived, netTotal]);

  // PromptPay QR URL
  const qrCodeUrl = useMemo(() => {
    const pConf = getPaymentConfigLite();
    if (pConf.qrImageUrl) return pConf.qrImageUrl;
    const phone = pConf.promptPayPhone || promptPayPhone;
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (netTotal > 0) {
      return `https://promptpay.io/${cleanPhone}/${netTotal}.png`;
    }
    return `https://promptpay.io/${cleanPhone}.png`;
  }, [promptPayPhone, netTotal]);

  // Live broadcast to Customer Display
  useEffect(() => {
    const pConf = getPaymentConfigLite();
    broadcastLiveCartToCustomer({
      cart,
      totalCups,
      subtotal,
      discountAmount,
      netTotal,
      promptPayPhone: pConf.promptPayPhone || promptPayPhone,
      status: cart.length > 0 ? 'ordering' : 'idle'
    });
  }, [cart, totalCups, subtotal, discountAmount, netTotal, promptPayPhone]);

  // Complete Order
  const handleCompleteOrder = async () => {
    if (cart.length === 0) return;
    if (paymentMethod === 'cash') {
      const received = Number(cashReceived) || 0;
      if (received < netTotal) {
        alert('กรุณาระบุยอดเงินสดที่รับมาให้ครบถ้วน');
        return;
      }
    }

    setIsPaying(true);

    const queueNo = getNextDailyQueueLite();

    const orderData = {
      orderNo: `LITE-${Date.now().toString().slice(-6)}`,
      queueNo: queueNo,
      items: cart.map((item) => ({
        id: item.id,
        name: `${item.name}${item.serving && item.serving !== '-' ? ` (${item.serving})` : ''}`,
        nameEn: item.nameEn,
        serving: item.serving || '-',
        size: item.size,
        sweetness: item.sweetness,
        ice: item.ice,
        toppings: item.toppings.map((t) => t.name).join(', '),
        note: item.note,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        totalPrice: item.totalPrice
      })),
      totalCups,
      subtotal,
      discount: discountAmount,
      netTotal,
      paymentMethod: paymentMethod === 'cash' ? 'Cash' : 'PromptPay',
      cashReceived: paymentMethod === 'cash' ? Number(cashReceived) : netTotal,
      cashChange: paymentMethod === 'cash' ? cashChange : 0,
      customerPhone: customerPhone.trim() || '-',
      note: useFreeDrinkDiscount ? 'ใช้สิทธิ์แต้มฟรี 1 แก้ว' : ''
    };

    try {
      const result = await saveOrder(orderData);
      setLastCompletedOrder({
        ...orderData,
        timestamp: new Date().toISOString(),
        syncStatus: result.status === 'success' ? 'synced' : 'offline_pending',
        targetSheet: result.sheet || `Sales_${new Date().getFullYear()}_${String(new Date().getMonth() + 1).padStart(2, '0')}`
      });

      // Auto-accumulate loyalty stamps for the member
      if (customerStamps || (customerPhone && customerPhone.trim() !== '-')) {
        try {
          const targetId = customerStamps?.memberId || customerStamps?.id || customerPhone.trim();
          const prevStamps = Number(customerStamps?.stamps) || 1;
          const cupsEarned = totalCups || 1;
          const newTotalStamps = prevStamps + (useFreeDrinkDiscount ? -10 + cupsEarned : cupsEarned);
          const safeStamps = Math.max(0, newTotalStamps % 10);
          const newFreeCups = Math.floor(Math.max(0, newTotalStamps) / 10);

          saveStoreCustomerLoyalty(targetId, {
            name: customerStamps?.name,
            phone: customerPhone !== '-' ? customerPhone : customerStamps?.phone,
            stamps: safeStamps,
            points: (Number(customerStamps?.points) || 10) + (netTotal || 0),
            freeCupsEarned: (Number(customerStamps?.freeCupsEarned) || 0) + newFreeCups,
            totalSpent: (Number(customerStamps?.totalSpent) || 0) + (netTotal || 0),
            totalOrders: (Number(customerStamps?.totalOrders) || 0) + 1
          });
        } catch (stampErr) {
          console.warn('Auto award stamp error:', stampErr);
        }
      }

      // Also push to Barista / Kitchen Real-Time Queue
      try {
        const currentOrdersList = getCustomerOrders();
        const walkInKitchenOrder = {
          orderId: `${queueNo}-${orderData.orderNo.slice(-4)}`,
          queueNumber: queueNo,
          customerName: 'ลูกค้าหน้าร้าน (Walk-in)',
          customerPhone: orderData.customerPhone !== '-' ? orderData.customerPhone : '',
          tableNo: 'หน้าร้าน',
          orderType: 'takeaway',
          slipImage: '',
          slipVerified: true,
          items: orderData.items,
          totalCups: orderData.totalCups,
          totalPrice: orderData.netTotal,
          status: 'brewing',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        saveCustomerOrdersList([walkInKitchenOrder, ...currentOrdersList]);
      } catch (qErr) {
        console.warn('Queue sync error', qErr);
      }

      // Pop open cash drawer for cash payment
      if (paymentMethod === 'cash') {
        try {
          kickCashDrawer();
        } catch {}
      }

      // Update offline queue count
      setOfflineCount(getOfflineOrders().length);

      // Play soft beep if supported
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      } catch (e) {
        // audio fallback
      }

      setShowReceiptModal(true);
      clearCart();
      setMobileCartOpen(false);

      // Broadcast completed status to customer display
      broadcastLiveCartToCustomer({
        cart: [],
        totalCups: 0,
        subtotal: 0,
        discountAmount: 0,
        netTotal: 0,
        promptPayPhone,
        status: 'completed',
        lastOrderNo: orderData.orderNo,
        lastQueueNo: queueNo
      });

      if (result.status === 'success') {
        showToastNotification(`บันทึกการขายสำเร็จ -> ตาราง ${result.sheet}`);
      } else {
        showToastNotification('ออฟไลน์: บันทึกเข้าเครื่องเรียบร้อย รอซิงค์เมื่อต่อเน็ต');
      }
    } catch (err) {
      alert('เกิดข้อผิดพลาดในการบันทึก: ' + err.message);
    } finally {
      setIsPaying(false);
    }
  };

  // Test GAS connection in Settings
  const handleTestGas = async () => {
    setIsTestingGas(true);
    setTestResult(null);
    try {
      const res = await testGasConnection(settingsGasUrl);
      setTestResult(res);
    } catch (e) {
      setTestResult({ success: false, message: e.message });
    } finally {
      setIsTestingGas(false);
    }
  };

  // Save Settings
  const handleSaveSettings = () => {
    setGasUrl(settingsGasUrl);
    setGasUrlState(settingsGasUrl);

    setStoreKey(settingsStoreKey);
    setStoreKeyState(settingsStoreKey);

    setStoreName(settingsStoreName);
    setStoreNameState(settingsStoreName);

    localStorage.setItem('impos_lite_promptpay', settingsPromptPay);
    localStorage.setItem('iampos_lite_promptpay', settingsPromptPay);
    setPromptPayPhone(settingsPromptPay);

    // Try license activation if key changed
    if (settingsStoreKey) {
      const res = verifyAndActivateStoreKey(settingsStoreKey, 'IAM POS Lite Device');
      if (res.valid) {
        setActivationInfo(getStoreActivation());
      }
    }

    setShowSettingsModal(false);
    showToastNotification('บันทึกการตั้งค่าเรียบร้อยแล้ว');
  };

  // Fetch monthly summary
  const openSummaryModal = async () => {
    setShowSummaryModal(true);
    setSummaryLoading(true);
    try {
      const res = await fetchMonthlySummary();
      if (res.success) {
        setMonthlySummaries(res.summaries);
      }
    } finally {
      setSummaryLoading(false);
    }
  };

  // Current active month
  const now = new Date();
  const currentMonthSheet = `Sales_${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}`;

  // 1. Render Customer Display if in customer mode
  if (appMode === 'customer') {
    return (
      <LiteCustomerDisplay
        onSwitchToPos={() => {
          // Update URL to remove mode=customer when switching back to POS
          if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
            const p = new URLSearchParams(window.location.search);
            p.delete('mode');
            p.delete('screen');
            const storeParam = p.get('store');
            if (storeParam && storeParam.includes('_mode=')) {
              p.set('store', storeParam.split('_mode=')[0]);
            }
            const newUrl = `${window.location.pathname}${p.toString() ? `?${p.toString()}` : ''}`;
            window.history.replaceState({}, '', newUrl);
          }
          setAppMode('pos');
        }}
        store={currentStoreTenant}
        storeId={currentStoreTenant?.storeId || staffAuth?.storeId || activationInfo?.storeId}
        branchId={activeBranchId || staffAuth?.branchId || 'br-01'}
      />
    );
  }

  // 2. Render Store Security Gate if not authenticated as staff / owner
  if (!staffAuth.isAuthenticated) {
    return (
      <LiteStaffAuthModal
        isOpen={true}
        targetStore={currentStoreTenant}
        onAuthenticated={handleStaffAuthenticated}
        onSwitchToCustomer={() => {
          // Update URL to include store and mode=customer (?store=chalite-demo_mode=customer)
          if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
            const p = new URLSearchParams(window.location.search);
            let currentStoreParam = p.get('store') || currentStoreTenant?.storeSlug || (currentStoreTenant?.isDemoStore ? 'demo' : 'chalite-demo');
            if (currentStoreParam.includes('_mode=')) {
              currentStoreParam = currentStoreParam.split('_mode=')[0];
            }
            p.set('store', `${currentStoreParam}_mode=customer`);
            p.delete('mode');
            p.delete('key');
            const newUrl = `${window.location.pathname}?${p.toString()}`;
            window.history.replaceState({}, '', newUrl);
          }
          try {
            sessionStorage.setItem('impos_lite_last_mode', 'customer');
            sessionStorage.setItem('iampos_lite_last_mode', 'customer');
          } catch {}
          setAppMode('customer');
        }}
      />
    );
  }

  // 3. Render Owner Portal if in owner mode
  if (appMode === 'owner') {
    return (
      <LiteOwnerPortal
        onSwitchToPos={() => setAppMode('pos')}
        onLogout={handleStaffLogout}
        onSwitchStore={handleSwitchStore}
        staffAuth={staffAuth}
        isDemoStore={staffAuth.isDemoStore}
        onResetDemo={handleManualDemoReset}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-auto antialiased">
      {/* DEMO / LICENSED STORE STATUS BANNER */}
      {staffAuth.isDemoStore ? (
        <div className="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 border-b border-purple-800/50 px-3 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2 text-purple-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              DEMO TRIAL
            </span>
            <span>
              <strong>โหมดร้านค้าทดสอบ Demo:</strong> ข้อมูลที่เปลี่ยนแปลงจะคืนค่าเดิมอัตโนมัติทุกวันหลัง 00:00 น. (เที่ยงคืน)
            </span>
          </div>
          <button
            type="button"
            onClick={handleManualDemoReset}
            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center gap-1 active:scale-95 transition cursor-pointer"
            title="รีเซ็ตเมนู ท็อปปิ้ง และยอดขายกลับเป็นค่าเริ่มต้นทันที"
          >
            <RefreshCw className="w-3 h-3" />
            <span>คืนค่าเริ่มต้น Demo ตอนนี้</span>
          </button>
        </div>
      ) : (
        <div className="bg-emerald-950/80 border-b border-emerald-800/40 px-3 sm:px-6 py-1.5 text-[11px] flex items-center justify-between gap-2 text-emerald-300 shrink-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>✓ ร้านค้าลิขสิทธิ์ทางการ ({storeName}) - เพิ่ม/แก้ไข/ลบ ข้อมูลได้ถาวร</span>
          </div>
        </div>
      )}

      {/* 1. TOP HEADER NAVIGATION */}
      <header className="bg-slate-900 border-b border-slate-800 px-3 py-2.5 sm:px-4 lg:px-6 sticky top-0 z-40 shadow-lg">
        <div className="flex items-center justify-between gap-2 max-w-7xl mx-auto">
          {/* Logo & Brand */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center shadow-md shadow-orange-500/20 text-white shrink-0">
              <Coffee className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-white flex items-center gap-1 sm:gap-1.5 truncate">
                  IAM POS <span className="text-[10px] sm:text-xs bg-amber-500/20 text-amber-300 px-1.5 sm:px-2 py-0.5 rounded-full border border-amber-500/30">Lite</span>
                </h1>
                <span className="hidden xl:inline-flex text-[11px] items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                  <Database className="w-3 h-3" /> Google Sheets
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate max-w-[130px] sm:max-w-[200px] md:max-w-xs">
                <span className="truncate">{storeName}</span>
                {staffAuth.branches?.length > 1 && (
                  <span className="text-[10px] text-amber-400 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/20 shrink-0">
                    {staffAuth.branches.find((b) => b.id === staffAuth.branchId)?.code || staffAuth.branchId}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Status Indicators & Actions */}
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 shrink-0">
            {/* Branch Switcher Dropdown (If multi-branch) */}
            {staffAuth.branches && staffAuth.branches.length > 1 && (
              <div className="flex items-center bg-slate-950 px-2 py-1 rounded-xl border border-slate-800">
                <select
                  value={staffAuth.branchId}
                  onChange={(e) => handleSwitchBranch(e.target.value)}
                  className="bg-transparent text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer max-w-[120px] truncate"
                  title="สลับสาขาที่กำลังบันทึกการขาย"
                >
                  {staffAuth.branches.map((b) => (
                    <option key={b.id} value={b.id} className="bg-slate-900 text-white">
                      📍 {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Staff Username Badge */}
            <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span className="font-bold text-white truncate max-w-[110px]">{staffAuth.username}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">
                {staffAuth.role === 'admin' ? 'Admin' : 'Cashier'}
              </span>
            </div>

            {/* Logout & Switch Store */}
            <button
              type="button"
              onClick={handleStaffLogout}
              className="p-1.5 px-2 py-1 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
              title="ออกจากระบบเพื่อสลับผู้ใช้"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden 2xl:inline">ออก</span>
            </button>

            {/* Mode Switcher: หน้าร้าน POS | ออเดอร์ | หลังร้าน */}
            <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex items-center gap-1">
              <button
                onClick={() => setAppMode('pos')}
                className={`px-2 xl:px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  appMode === 'pos'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                หน้าร้าน POS
              </button>
              <button
                onClick={() => setAppMode('orders')}
                className={`px-2 xl:px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                  appMode === 'orders'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="จัดการออเดอร์ลูกค้า & ตรวจสอบสลิปโอนเงิน"
              >
                <Bell className={`w-3.5 h-3.5 ${appMode === 'orders' ? 'text-slate-950' : 'text-amber-400'}`} />
                <span>ออเดอร์</span>
                {pendingCustomerOrdersCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[9px] font-black shrink-0 animate-pulse">
                    {pendingCustomerOrdersCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setAppMode('owner')}
                className={`px-2 xl:px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${
                  appMode === 'owner'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="เข้าระบบจัดการหลังร้าน (เมนู, ยอดขาย, Drive)"
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-emerald-400" />
                <span>หลังร้าน</span>
              </button>
            </div>

            {/* License Link to licensapp.web.app */}
            <a
              href="https://licensapp.web.app/"
              target="_blank"
              rel="noreferrer"
              title="ตรวจสอบลิขสิทธิ์บน licensapp.web.app"
              className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-purple-950/60 border border-purple-800/60 text-purple-300 text-xs hover:bg-purple-900/60 transition"
            >
              <ShieldCheck className="w-4 h-4 text-purple-400" />
              <span>{storeKey || 'License Portal'}</span>
              <ExternalLink className="w-3 h-3 text-purple-400/80" />
            </a>

            {/* Online / Offline Sync Badge */}
            <div className="flex items-center">
              {isOnline ? (
                <div className="flex items-center gap-1.5 px-2 xl:px-2.5 py-1 rounded-full bg-emerald-950/70 border border-emerald-700/60 text-emerald-400 text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="hidden 2xl:inline">ออนไลน์</span>
                  <Wifi className="w-3.5 h-3.5 2xl:hidden" />
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-2 xl:px-2.5 py-1 rounded-full bg-amber-950/70 border border-amber-700/60 text-amber-400 text-xs">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span className="hidden 2xl:inline">ออฟไลน์</span>
                  <WifiOff className="w-3.5 h-3.5 2xl:hidden" />
                </div>
              )}

              {/* Pending Offline Counter & Sync Button */}
              {offlineCount > 0 && (
                <button
                  onClick={handleManualSync}
                  disabled={isSyncing}
                  className="ml-1.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition active:scale-95 shadow-md"
                  title="คลิกเพื่อซิงค์ข้อมูลขึ้น Google Sheets"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>ค้าง {offlineCount}</span>
                </button>
              )}
            </div>

            {/* QR Self-Order Standee Button */}
            <button
              onClick={() => setShowQrOrderModal(true)}
              className="p-1.5 xl:px-2.5 xl:py-1.5 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-800 text-purple-300 text-xs font-semibold hidden 2xl:flex items-center gap-1.5 transition"
              title="สร้าง QR Code ให้ลูกค้าสแกนสั่งเองจากโต๊ะหรือหน้าร้าน"
            >
              <QrCode className="w-4 h-4 text-purple-400" />
              <span>QR สั่งเอง</span>
            </button>

            {/* History Modal Trigger */}
            <button
              onClick={() => setShowHistoryModal(true)}
              className="p-2 xl:px-2.5 xl:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs hidden 2xl:flex items-center gap-1.5 transition"
              title="ประวัติการขายล่าสุด"
            >
              <Receipt className="w-4 h-4 text-slate-400" />
              <span>ประวัติ</span>
            </button>

            {/* Summary Modal Trigger */}
            <button
              onClick={openSummaryModal}
              className="p-2 xl:px-2.5 xl:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs hidden 2xl:flex items-center gap-1.5 transition"
              title="สรุปยอดขายประจำเดือน"
            >
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <span>ยอดขาย</span>
            </button>

            {/* Daily Shift Close Trigger */}
            <button
              onClick={openDailyCloseModal}
              className="p-2 xl:px-2.5 xl:py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800 text-emerald-300 text-xs font-semibold hidden 2xl:flex items-center gap-1.5 transition"
              title="ปิดยอดประจำวัน & กระทบยอดเงินสดในเก๊ะ"
            >
              <Clock className="w-4 h-4 text-emerald-400" />
              <span>ปิดยอดวัน</span>
            </button>

            {/* Settings Trigger */}
            <button
              onClick={() => {
                setSettingsGasUrl(gasUrl);
                setSettingsStoreKey(storeKey);
                setSettingsStoreName(storeName);
                setSettingsPromptPay(promptPayPhone);
                setTestResult(null);
                setShowSettingsModal(true);
              }}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition hidden 2xl:flex"
              title="ตั้งค่า Google Script และ ลิขสิทธิ์"
            >
              <Settings className="w-4 h-4 text-slate-400" />
            </button>

            {/* Hamburger Button for screens under 2xl (lg/xl) to access overflow tools */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 flex items-center justify-center active:scale-95 transition"
              title="เมนูเครื่องมือเพิ่มเติม"
              aria-label="เปิดเมนูเพิ่มเติม"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          {/* Compact / Mobile Bar (< lg screens: Mobile, Tablet, Small laptops) */}
          <div className="flex lg:hidden items-center gap-1.5 sm:gap-2">
            {/* Quick POS / Orders Switcher for small screens */}
            <div className="bg-slate-950 p-0.5 sm:p-1 rounded-xl border border-slate-800 flex items-center gap-0.5 sm:gap-1">
              <button
                onClick={() => setAppMode('pos')}
                className={`px-2 py-1 rounded-lg text-xs font-semibold transition ${
                  appMode === 'pos'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                POS
              </button>
              <button
                onClick={() => setAppMode('orders')}
                className={`px-2 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 relative ${
                  appMode === 'orders'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="จัดการออเดอร์ลูกค้า"
              >
                <Bell className={`w-3.5 h-3.5 ${appMode === 'orders' ? 'text-slate-950' : 'text-amber-400'}`} />
                <span className="hidden sm:inline">ออเดอร์</span>
                {pendingCustomerOrdersCount > 0 && (
                  <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-rose-600 text-white flex items-center justify-center text-[9px] font-black shrink-0 animate-pulse">
                    {pendingCustomerOrdersCount}
                  </span>
                )}
              </button>
            </div>

            {/* Online Indicator Dot */}
            <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} title={isOnline ? 'ออนไลน์' : 'ออฟไลน์'} />

            {/* Offline sync if pending */}
            {offlineCount > 0 && (
              <button
                onClick={handleManualSync}
                disabled={isSyncing}
                className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition active:scale-95 shadow"
                title="ซิงค์ข้อมูลออฟไลน์"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{offlineCount}</span>
              </button>
            )}

            {/* Hamburger Button for Mobile & Tablet */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 flex items-center justify-center active:scale-95 transition"
              title="เปิดเมนูการจัดการ"
              aria-label="เปิดเมนูการจัดการ"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Global Toast / Sync Status Message */}
        {syncMessage && (
          <div className="mt-2 text-center text-xs py-1 px-3 bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-lg max-w-md mx-auto animate-fade-in flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{syncMessage}</span>
          </div>
        )}
      </header>

      {/* 2. MAIN WORKSPACE: POS CATALOG + CART vs DEDICATED ORDERS VIEW */}
      {appMode === 'orders' ? (
        <div className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 flex flex-col gap-3 overflow-hidden">
          {/* Top Bar for Orders: Filter Tabs, Search & QR Button */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 scrollbar-none">
              {[
                { id: 'pending', label: 'รอรับ / ตรวจสลิป', count: customerOrders.filter((o) => o.status === 'pending').length },
                { id: 'brewing', label: 'กำลังชง', count: customerOrders.filter((o) => o.status === 'brewing').length },
                { id: 'ready', label: 'พร้อมรับแล้ว', count: customerOrders.filter((o) => o.status === 'ready').length },
                { id: 'completed', label: 'เสร็จสิ้น', count: customerOrders.filter((o) => o.status === 'completed').length },
                { id: 'all', label: 'ทั้งหมด', count: customerOrders.length }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setCustomerOrdersTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
                    customerOrdersTab === tab.id
                      ? 'bg-amber-500 text-slate-950 font-bold shadow'
                      : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    customerOrdersTab === tab.id ? 'bg-slate-950 text-amber-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาชื่อ, เบอร์โทร, โต๊ะ..."
                  value={customerOrderSearch}
                  onChange={(e) => setCustomerOrderSearch(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                onClick={() => setShowQrOrderModal(true)}
                className="px-3 py-1.5 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-800 text-purple-300 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shadow transition"
              >
                <QrCode className="w-3.5 h-3.5 text-purple-400" />
                <span className="hidden sm:inline">QR สั่งเอง</span>
              </button>
            </div>
          </div>

          {/* Orders Cards Grid */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-3">
            {filteredCustomerOrders.length === 0 ? (
              <div className="py-20 text-center text-slate-500 space-y-2 bg-slate-900/40 border border-slate-800/60 rounded-3xl">
                <Coffee className="w-12 h-12 mx-auto stroke-1 text-slate-600" />
                <p className="text-sm font-semibold text-slate-400">ไม่มีรายการออเดอร์ในหมวดหมู่นี้</p>
                <p className="text-xs text-slate-600">เมื่อลูกค้าสแกนสั่งจากโต๊ะหรือหน้าร้าน รายการจะปรากฏขึ้นที่นี่แบบ Real-Time</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                {filteredCustomerOrders.map((ord) => renderOrderCard(ord))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 overflow-hidden">
        {/* 2.1 LEFT PANEL: CATEGORIES + SEARCH + MENU GRID (Col 7 / 8) */}
        <section className="lg:col-span-7 xl:col-span-8 flex flex-col gap-3 min-h-[500px]">
          {/* Category Tabs & Search Bar */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row gap-2.5 items-center justify-between backdrop-blur">
            {/* Categories */}
            <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none">
              {[
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'milktea', label: 'ชานม' },
                { id: 'coffee', label: 'กาแฟ' },
                { id: 'fruittea', label: 'ชาผลไม้' },
                { id: 'cocoa', label: 'โกโก้' },
                { id: 'soda', label: 'โซดา' }
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition whitespace-nowrap active:scale-95 ${
                    activeCategory === cat.id
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700/80'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="ค้นหาเครื่องดื่ม..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Drink Catalog Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            {filteredMenu.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-500 gap-2">
                <Coffee className="w-10 h-10 stroke-1" />
                <p className="text-sm">ไม่พบรายการเครื่องดื่มที่ค้นหา</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
                {filteredMenu.map((drink) => (
                  <div
                    key={drink.id}
                    onClick={() => openCustomizer(drink)}
                    className="group bg-slate-900 border border-slate-800/90 hover:border-amber-500/50 rounded-2xl overflow-hidden p-2.5 sm:p-3 flex flex-col justify-between cursor-pointer transition-all hover:shadow-lg hover:shadow-amber-500/5 active:scale-98"
                  >
                    <div>
                      {/* Drink Image / Placeholder */}
                      <div className="relative w-full h-28 sm:h-32 rounded-xl overflow-hidden bg-slate-950 mb-2">
                        {drink.imageUrl ? (
                          <img
                            src={drink.imageUrl}
                            alt={drink.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-700">
                            <Coffee className="w-8 h-8" />
                          </div>
                        )}
                        {drink.badge && (
                          <span className="absolute top-1.5 left-1.5 text-[10px] bg-amber-500 text-slate-950 font-bold px-2 py-0.5 rounded-full shadow">
                            {drink.badge}
                          </span>
                        )}
                      </div>

                      {/* Drink Info */}
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 group-hover:text-amber-400 transition">
                        {drink.name}
                      </h3>
                      {drink.nameEn && (
                        <p className="text-[11px] text-slate-400 line-clamp-1">{drink.nameEn}</p>
                      )}
                    </div>

                    {/* Price and Add Button */}
                    <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between">
                      <div className="text-xs">
                        <span className="text-amber-400 font-bold text-sm sm:text-base">฿{drink.price}</span>
                        {drink.priceL && (
                          <span className="text-[10px] text-slate-400 ml-1">/ L ฿{drink.priceL}</span>
                        )}
                      </div>
                      <div className="w-7 h-7 rounded-lg bg-amber-500/10 group-hover:bg-amber-500 text-amber-400 group-hover:text-slate-950 flex items-center justify-center transition">
                        <Plus className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 2.2 RIGHT PANEL: CART & CHECKOUT DRAWER (Col 5 / 4) */}
        <section
          className={`fixed inset-y-0 right-0 z-50 w-full sm:w-96 bg-slate-900 border-l border-slate-800 p-3 sm:p-4 flex flex-col justify-between shadow-2xl transition-transform duration-300 lg:static lg:w-auto lg:h-full lg:col-span-5 xl:col-span-4 lg:rounded-2xl lg:border lg:shadow-none ${
            mobileCartOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Cart Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-amber-400" />
              <h2 className="text-sm sm:text-base font-bold text-white">รายการสั่งซื้อ</h2>
              {totalCups > 0 && (
                <span className="text-xs bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full font-bold">
                  {totalCups} แก้ว
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cart.length > 0 && (
                <button
                  onClick={clearCart}
                  className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ล้าง</span>
                </button>
              )}
              <button
                onClick={() => setMobileCartOpen(false)}
                className="lg:hidden p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Cart Items List (Protected against scrollbar overlap) */}
          <div className="flex-1 min-h-0 overflow-y-auto py-2 space-y-2.5 pr-3 sm:pr-4 [scrollbar-gutter:stable] scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2 py-10">
                <ShoppingCart className="w-10 h-10 stroke-1" />
                <p className="text-xs">ยังไม่มีสินค้าในตะกร้า</p>
                <p className="text-[11px] text-slate-600">กดเลือกเครื่องดื่มเพื่อเริ่มต้นสั่งซื้อ</p>
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.cartItemId}
                  className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 flex flex-col gap-1.5 mr-0.5 hover:border-slate-700 transition shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 flex-wrap">
                        <span>{item.name}</span>
                        {item.serving && item.serving !== '-' && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                            item.serving === 'ร้อน'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : item.serving === 'ปั่น'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                          }`}>
                            {item.serving}
                          </span>
                        )}
                        {item.size && item.size !== '-' && <span className="text-amber-400 font-bold">[{item.size}]</span>}
                      </div>
                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-1 mt-0.5">
                        {item.sweetness && item.sweetness !== '-' && <span>หวาน {item.sweetness}</span>}
                        {item.ice && item.ice !== '-' && (
                          <>
                            <span>•</span>
                            <span>{item.ice}</span>
                          </>
                        )}
                        {item.toppings.length > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-amber-300/80">{item.toppings.map((t) => t.name).join(', ')}</span>
                          </>
                        )}
                      </div>
                      {item.note && (
                        <div className="text-[10px] text-slate-500 italic mt-0.5">หมายเหตุ: {item.note}</div>
                      )}
                    </div>
                    <div className="text-xs font-bold text-amber-400">฿{item.totalPrice}</div>
                  </div>

                  {/* Quantity Stepper & Remove */}
                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/50">
                    <button
                      onClick={() => removeCartItem(item.cartItemId)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateQuantity(item.cartItemId, -1)}
                        className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center active:scale-95"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.cartItemId, 1)}
                        className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center active:scale-95"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Customer Stamp Loyalty Section */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 my-2 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300 font-medium">
              <div className="flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-amber-400" />
                <span>สะสมแต้มสมาชิก (เบอร์โทร / รหัสสมาชิก)</span>
              </div>
              {customerStamps?.isNew && (
                <span className="text-[10px] text-amber-400 font-bold bg-amber-500/20 px-1.5 py-0.2 rounded-full">
                  สมาชิกใหม่
                </span>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="เบอร์โทร / รหัสสมาชิก / ชื่อ"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handlePhoneLookup}
                disabled={isLookingUpPhone || !customerPhone.trim()}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-medium transition disabled:opacity-50"
              >
                {isLookingUpPhone ? '...' : 'ค้นหา'}
              </button>
            </div>

            {/* Stamp Card Progress Display */}
            {customerStamps && (
              <div className="pt-1 text-[11px] text-slate-300 border-t border-slate-800/60 space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {customerStamps.avatar ? (
                      <img src={customerStamps.avatar} alt="" className="w-4 h-4 rounded-full object-cover" />
                    ) : null}
                    <strong className="text-white truncate max-w-[130px]">{customerStamps.name || 'ลูกค้า'}</strong>
                    {customerStamps.memberId ? (
                      <span className="text-[9px] font-mono text-slate-500">({customerStamps.memberId})</span>
                    ) : null}
                  </div>
                  <div>
                    แต้ม: <strong className="text-amber-400 font-bold">{customerStamps.stamps || 1}</strong>/10 แก้ว
                  </div>
                </div>
                {(customerStamps.stamps || 0) >= 10 && (
                  <div className="pt-0.5">
                    <label className="flex items-center gap-1 text-emerald-400 cursor-pointer font-bold">
                      <input
                        type="checkbox"
                        checked={useFreeDrinkDiscount}
                        onChange={(e) => setUseFreeDrinkDiscount(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>แลกฟรี 1 แก้วทันที</span>
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Payment & Summary Block */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
            {/* Subtotal & Discounts */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>ยอดรวม ({totalCups} แก้ว)</span>
                <span>฿{subtotal}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400 font-medium">
                  <span>ส่วนลด</span>
                  <span>-฿{discountAmount}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-white pt-1 border-t border-slate-800">
                <span>ยอดสุทธิ</span>
                <span className="text-amber-400 text-lg">฿{netTotal}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                onClick={() => setPaymentMethod('promptpay')}
                className={`py-1.5 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
                  paymentMethod === 'promptpay'
                    ? 'bg-purple-950/80 border-purple-600 text-purple-300 shadow'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>พร้อมเพย์ QR</span>
              </button>

              <button
                onClick={() => setPaymentMethod('cash')}
                className={`py-1.5 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition ${
                  paymentMethod === 'cash'
                    ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300 shadow'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>เงินสด (Cash)</span>
              </button>
            </div>

            {/* PromptPay QR View */}
            {paymentMethod === 'promptpay' && netTotal > 0 && (
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 flex items-center gap-3">
                <div className="w-20 h-20 bg-white p-1 rounded-lg shrink-0 flex items-center justify-center">
                  <img
                    src={qrCodeUrl}
                    alt="PromptPay QR"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.target.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent('PromptPay:' + promptPayPhone + ':' + netTotal)}`;
                    }}
                  />
                </div>
                <div className="text-xs space-y-1">
                  <p className="text-slate-400 text-[11px]">สแกนจ่ายผ่านแอปธนาคาร</p>
                  <p className="font-mono text-purple-300 font-bold">{promptPayPhone}</p>
                  <p className="text-emerald-400 font-bold">฿{netTotal} บาท</p>
                </div>
              </div>
            )}

            {/* Cash Calculator View */}
            {paymentMethod === 'cash' && (
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">รับเงินสด:</span>
                  <input
                    type="number"
                    placeholder="0"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="w-24 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-right text-xs font-bold text-emerald-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {/* Quick Cash Buttons */}
                <div className="grid grid-cols-4 gap-1">
                  {[netTotal, 50, 100, 500].map((amt, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCashReceived(String(amt))}
                      className="py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium"
                    >
                      {amt === netTotal ? 'พอดี' : `฿${amt}`}
                    </button>
                  ))}
                </div>
                {/* Cash Change */}
                <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-800">
                  <span className="text-slate-400">เงินทอน:</span>
                  <span className={`font-bold ${cashChange >= 0 ? 'text-amber-400' : 'text-rose-400'}`}>
                    ฿{cashChange}
                  </span>
                </div>
              </div>
            )}

            {/* Complete Order Button */}
            <button
              onClick={handleCompleteOrder}
              disabled={cart.length === 0 || isPaying}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 active:scale-98 transition disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
            >
              {isPaying ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>กำลังบันทึก...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>บันทึกการขาย (฿{netTotal})</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* 2.3 MOBILE BOTTOM BAR TRIGGER */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-slate-900/95 border-t border-slate-800 p-2.5 flex items-center justify-between z-30 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs">
            {totalCups}
          </div>
          <div>
            <div className="text-[11px] text-slate-400">ยอดรวมทั้งหมด</div>
            <div className="text-sm font-bold text-amber-400">฿{netTotal}</div>
          </div>
        </div>

        <button
          onClick={() => setMobileCartOpen(true)}
          className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>ดูตะกร้า ({cart.length})</span>
        </button>
      </div>
        </>
      )}

      {/* 3. MODAL: DRINK CUSTOMIZATION */}
      {selectedDrink && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl animate-fade-in flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="relative p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-950 shrink-0">
                  {selectedDrink.imageUrl ? (
                    <img src={selectedDrink.imageUrl} alt={selectedDrink.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-700">
                      <Coffee className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">{selectedDrink.name}</h3>
                  <p className="text-xs text-amber-400 font-semibold">
                    เริ่มต้น ฿{customSize === 'L' ? (selectedDrink.priceL || selectedDrink.price + 10) : selectedDrink.price}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDrink(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Options */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* 1. Serving Types: ร้อน / เย็น / ปั่น / อื่นๆ */}
              {(() => {
                let allowedST = ['ร้อน', 'เย็น', 'ปั่น'];
                if (Array.isArray(selectedDrink.servingTypes) && selectedDrink.servingTypes.length > 0) {
                  allowedST = selectedDrink.servingTypes.map((t) => (t === 'hot' ? 'ร้อน' : t === 'iced' ? 'เย็น' : t === 'frappe' ? 'ปั่น' : t === 'other' ? 'อื่นๆ' : t));
                } else if (selectedDrink.category === 'bakery' || selectedDrink.category === 'dessert' || selectedDrink.category === 'snack') {
                  allowedST = ['อื่นๆ'];
                }

                if (allowedST.length <= 1 && allowedST[0] === 'อื่นๆ') return null;

                return (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-300">1. รูปแบบการเสิร์ฟ</label>
                      <span className="text-[11px] text-amber-400 font-bold">
                        {customServing === 'ร้อน' && '🔥 เสิร์ฟร้อน'}
                        {customServing === 'เย็น' && '❄️ เสิร์ฟเย็น (เลือกน้ำแข็งได้)'}
                        {customServing === 'ปั่น' && '✨ ปั่นละเอียด (+10฿)'}
                        {customServing === 'อื่นๆ' && '☕ แบบปกติ'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {allowedST.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setCustomServing(st);
                            if (st !== 'เย็น') setCustomIce('-');
                            else setCustomIce('ปกติ');
                          }}
                          className={`py-2 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                            customServing === st
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {st === 'ร้อน' && '🔥'}
                          {st === 'เย็น' && '❄️'}
                          {st === 'ปั่น' && '✨'}
                          {st === 'อื่นๆ' && '☕'}
                          <span>{st}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 2. Size Option (S / M / L) */}
              {selectedDrink.allowSizes !== false && selectedDrink.sizeOption !== 'single' && selectedDrink.sizeOption !== 'none' && (
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1.5">2. ขนาดแก้ว (Size)</label>
                  <div className={`grid gap-1.5 sm:gap-2 ${selectedDrink.sizeOption === 'ml' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {[
                      ...(selectedDrink.sizeOption === 'ml'
                        ? []
                        : [{ id: 'S', label: 'แก้วเล็ก (S)', price: resolveDrinkPrice(selectedDrink, customServing, 'S') }]),
                      { id: 'M', label: 'แก้วกลาง (M)', price: resolveDrinkPrice(selectedDrink, customServing, 'M') },
                      { id: 'L', label: 'แก้วใหญ่ (L)', price: resolveDrinkPrice(selectedDrink, customServing, 'L') }
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setCustomSize(s.id)}
                        className={`p-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition ${
                          customSize === s.id
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <span className="truncate">{s.label}</span>
                        <span className="font-bold text-amber-400">฿{s.price}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Sweetness Option */}
              {selectedDrink.allowSweetness !== false && selectedDrink.sweetnessOption !== 'none' && (
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1.5">3. ระดับความหวาน (Sweetness)</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {['0%', '25%', '50%', '100%', '125%'].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setCustomSweetness(lvl)}
                        className={`py-1.5 rounded-xl border text-xs font-medium text-center transition ${
                          customSweetness === lvl
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Ice Option - แสดงเฉพาะเมื่อเลือก "เย็น" */}
              {selectedDrink.allowIce !== false && customServing === 'เย็น' && (
                <div className="animate-in fade-in duration-150">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-300">4. ระดับน้ำแข็ง (เฉพาะเมนูเย็น)</label>
                    <span className="text-[10px] text-cyan-400">❄️ เลือกตามชอบ</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { id: 'ปกติ', label: 'ปกติ' },
                      { id: 'น้อย', label: 'น้อย' },
                      { id: 'ไม่ใส่น้ำแข็ง', label: 'ไม่ใส่' },
                      { id: 'เต็มแก้ว', label: 'เต็มแก้ว' }
                    ].map((ice) => (
                      <button
                        key={ice.id}
                        type="button"
                        onClick={() => setCustomIce(ice.id)}
                        className={`py-1.5 px-1 rounded-xl border text-xs font-medium text-center transition ${
                          customIce === ice.id
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {ice.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Toppings Option (ยืดหยุ่น: กรองเฉพาะท็อปปิ้งที่เมนูนี้อนุญาต) */}
              {selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none' && (() => {
                const allTops = getToppingsLite().filter((t) => t.isActive !== false);
                const allowedTops = (selectedDrink.toppingsOption === 'custom' && Array.isArray(selectedDrink.allowedToppingIds))
                  ? allTops.filter((t) => selectedDrink.allowedToppingIds.includes(t.id))
                  : allTops;

                if (allowedTops.length === 0) return null;

                return (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-300">
                        5. ท็อปปิ้ง {selectedDrink.toppingsOption === 'custom' && '(เฉพาะเมนูนี้)'}
                      </label>
                      <span className="text-[10px] text-slate-400">เลือกได้หลายอย่าง</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {allowedTops.map((topping) => {
                        const isSelected = customToppings.some((t) => t.id === topping.id);
                        return (
                          <button
                            key={topping.id}
                            type="button"
                            onClick={() => toggleTopping(topping)}
                            className={`p-2 rounded-xl border text-xs font-medium flex items-center justify-between transition ${
                              isSelected
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-bold'
                                : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <span className="truncate">{topping.name}</span>
                            <span className="font-bold shrink-0 ml-1">+฿{topping.price}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Note / Special instructions */}
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">ข้อความเพิ่มเติม (Note)</label>
                <input
                  type="text"
                  placeholder="เช่น แยกน้ำแข็ง, แก้วกระดาษ"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Quantity */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-xs font-bold text-slate-300">จำนวน</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                    className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base"
                  >
                    -
                  </button>
                  <span className="text-sm font-bold text-white w-6 text-center">{customQty}</span>
                  <button
                    type="button"
                    onClick={() => setCustomQty((q) => q + 1)}
                    className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer: Add to Cart */}
            <div className="p-4 border-t border-slate-800 bg-slate-900">
              <button
                type="button"
                onClick={handleAddToCart}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 active:scale-98 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>
                  ใส่ตะกร้า (฿
                  {(
                    (selectedDrink.allowSizes !== false && selectedDrink.sizeOption !== 'single' && selectedDrink.sizeOption !== 'none'
                      ? resolveDrinkPrice(selectedDrink, customServing, customSize)
                      : resolveDrinkPrice(selectedDrink, customServing, 'M')) +
                    (selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none' ? customToppings.reduce((sum, t) => sum + (t.price || 0), 0) : 0)
                  ) * customQty}
                  )
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODAL: SETTINGS & GOOGLE APPS SCRIPT DATABASE */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">ตั้งค่าระบบ & Google Database</h3>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Google Apps Script Web App URL */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-300 flex items-center justify-between">
                  <span>Google Apps Script Web App URL</span>
                  <span className="text-[10px] text-amber-400 font-normal">ตารางขายแยกรายเดือน</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="https://script.google.com/macros/s/.../exec"
                    value={settingsGasUrl}
                    onChange={(e) => setSettingsGasUrl(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                  />
                  <button
                    onClick={handleTestGas}
                    disabled={isTestingGas || !settingsGasUrl.trim()}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold whitespace-nowrap disabled:opacity-50 flex items-center gap-1"
                  >
                    {isTestingGas ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>ทดสอบ</span>
                  </button>
                </div>

                {/* Test Result Message */}
                {testResult && (
                  <div
                    className={`p-2.5 rounded-xl border flex items-start gap-2 ${
                      testResult.success
                        ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                        : 'bg-rose-950/60 border-rose-700 text-rose-300'
                    }`}
                  >
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold">{testResult.message}</div>
                      {testResult.spreadsheetName && (
                        <div className="text-[11px] text-slate-300 mt-0.5">
                          ชีต: <strong>{testResult.spreadsheetName}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Store License Key (licensapp.web.app) */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <label className="font-bold text-slate-300 flex items-center justify-between">
                  <span>Store License Key (เชื่อม licensapp.web.app)</span>
                  <a
                    href="https://licensapp.web.app/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-purple-400 hover:underline flex items-center gap-0.5"
                  >
                    <span>เปิดหน้าระบบขายต่อ</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="เช่น POS-NEONBOBA-7890 หรือ STORE-DEMO-01 หรือ Username"
                    value={settingsStoreKey}
                    onChange={(e) => setSettingsStoreKey(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-purple-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!settingsStoreKey.trim()) return;
                      const res = verifyAndActivateStoreLogin(settingsStoreKey);
                      if (res.valid) {
                        setSettingsStoreName(res.store.storeName);
                        if (res.store.ownerKey) setSettingsStoreKey(res.store.ownerKey);
                        alert(`ยืนยันร้านค้า "${res.store.storeName}" สำเร็จ!`);
                      } else {
                        alert(res.error || 'ไม่พบร้านค้านี้ในระบบ');
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-purple-900/60 hover:bg-purple-800/60 border border-purple-700 text-purple-300 font-bold text-xs whitespace-nowrap active:scale-95 transition"
                  >
                    ยืนยันร้าน
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  รหัสลิขสิทธิ์จาก <code className="text-purple-300">https://licensapp.web.app/</code> ช่วยยืนยันสิทธิ์และบันทึกรหัสร้านลงในชีต
                </p>
              </div>

              {/* Store Name & PromptPay Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">ชื่อร้าน (Store Name)</label>
                  <input
                    type="text"
                    value={settingsStoreName}
                    onChange={(e) => setSettingsStoreName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">เบอร์พร้อมเพย์รับเงิน</label>
                  <input
                    type="tel"
                    value={settingsPromptPay}
                    onChange={(e) => setSettingsPromptPay(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
                  />
                </div>
              </div>

              {/* Centralized Social Login API Notice (read-only) */}
              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-200 flex items-center gap-1.5">
                    <span className="text-sky-400">🔑</span>
                    <span>Social Login API (LINE, Google, Facebook)</span>
                  </div>
                  <span className="text-[10px] text-sky-400 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-full font-bold">
                    รวมศูนย์ที่ LicenseApp Hub
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/20 text-[11px] text-slate-400 leading-relaxed flex items-center justify-between gap-3">
                  <p>
                    การตั้งค่า Social Login API ถูกควบคุมจากศูนย์กลาง{' '}
                    <strong className="text-sky-300">licensapp.web.app</strong>{' '}
                    เพื่อความปลอดภัย จอ POS ไม่สามารถแก้ไขค่าที่นี่ได้
                  </p>
                  <a
                    href="https://licensapp.web.app"
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 hover:text-white font-bold text-[11px] whitespace-nowrap transition cursor-pointer"
                  >
                    เปิด LicenseApp
                  </a>
                </div>
              </div>

              {/* Instructions Guide Alert */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-1.5 text-slate-400">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-amber-400" />
                  <span>ไฟล์ Google Apps Script ติดตั้งอยู่ที่:</span>
                </div>
                <p className="font-mono text-[11px] text-amber-300/90 break-all bg-slate-900 p-2 rounded-lg border border-slate-800">
                  backend/GoogleAppsScript_Database.gs
                </p>
                <p className="text-[11px] leading-relaxed">
                  นำโค้ดในไฟล์ด้านบนไปวางใน Google Apps Script ของคุณ แล้ว Deploy เป็น Web App (สิทธิ์เข้าถึง: Anyone)
                  ระบบจะแยกตารางขาย <code className="text-slate-300">Sales_YYYY_MM</code> ให้โดยอัตโนมัติทุกๆ เดือน
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 border-t border-slate-800 bg-slate-900 flex justify-end gap-2">
              <button
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs transition"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleSaveSettings}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition"
              >
                บันทึกการตั้งค่า
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. MODAL: MONTHLY SALES SUMMARY */}
      {showSummaryModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">สรุปยอดขาย (Monthly & Annual Summary)</h3>
              </div>
              <button
                onClick={() => setShowSummaryModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Active Monthly Table Badge */}
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-amber-300/80">ตารางยอดขายประจำเดือนปัจจุบัน:</div>
                  <div className="text-sm font-bold text-amber-400 font-mono">{currentMonthSheet}</div>
                </div>
                <div className="text-xs text-slate-400">
                  {now.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}
                </div>
              </div>

              {/* Summary Table */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 mb-2">ตารางสรุปรายเดือน (จากชีต Monthly_Summary)</h4>
                {summaryLoading ? (
                  <div className="p-8 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                    <span>กำลังโหลดข้อมูลจาก Google Sheets...</span>
                  </div>
                ) : monthlySummaries.length === 0 ? (
                  <div className="p-6 bg-slate-950 border border-slate-800 rounded-2xl text-center text-slate-500 text-xs">
                    ยังไม่มีข้อมูลสรุปรายเดือน หรือยังไม่ได้บันทึกออเดอร์ในระบบ
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-800 rounded-2xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 font-medium">
                        <tr>
                          <th className="p-2.5">เดือน/ปี</th>
                          <th className="p-2.5 text-right">จำนวนบิล</th>
                          <th className="p-2.5 text-right">จำนวนแก้ว</th>
                          <th className="p-2.5 text-right">ยอดขายรวม</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {monthlySummaries.map((s, idx) => (
                          <tr key={idx} className="hover:bg-slate-800/40">
                            <td className="p-2.5 font-mono text-amber-300">{s.monthKey}</td>
                            <td className="p-2.5 text-right text-slate-300">{s.totalOrders} บิล</td>
                            <td className="p-2.5 text-right text-slate-300">{s.totalCups} แก้ว</td>
                            <td className="p-2.5 text-right font-bold text-emerald-400">
                              ฿{s.totalSales?.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL: RECENT ORDERS HISTORY */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">ประวัติการขายล่าสุดบนเครื่องนี้</h3>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {getLocalHistory().length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs">ยังไม่มีประวัติการขายในเครื่องนี้</div>
              ) : (
                getLocalHistory().map((ord, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-950 border border-slate-800 rounded-2xl flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-white">{ord.orderNo}</span>
                        {ord.syncStatus === 'synced' ? (
                          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                            ซิงค์แล้ว
                          </span>
                        ) : (
                          <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30">
                            ค้างซิงค์
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {ord.timestamp ? new Date(ord.timestamp).toLocaleTimeString('th-TH') : '-'} • {ord.totalCups} แก้ว • {ord.paymentMethod}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-amber-400">฿{ord.netTotal || ord.totalAmount}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL: RECEIPT SLIP POPUP */}
      {showReceiptModal && lastCompletedOrder && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-fade-in">
            {/* Modal Header */}
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">บันทึกการขายสำเร็จ!</h3>
              </div>
              <button
                onClick={() => setShowReceiptModal(false)}
                className="w-7 h-7 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Receipt Preview (Thermal 58mm style) */}
            <div className="flex-1 overflow-y-auto p-4 bg-slate-950 flex flex-col items-center">
              <div className="w-full bg-white text-slate-900 p-4 rounded-xl shadow font-mono text-xs space-y-2">
                {/* Store Header */}
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <div className="font-bold text-sm">{storeName}</div>
                  <div className="text-[10px] text-slate-600">IAM POS Lite (Google Sheets Edition)</div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    บิล: {lastCompletedOrder.orderNo} | {new Date().toLocaleTimeString('th-TH')}
                  </div>
                </div>

                {/* Queue Number Badge */}
                <div className="my-2 py-2 px-3 bg-amber-50 rounded-xl border border-amber-300 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-amber-800 font-semibold">หมายเลขคิว (Queue No.)</div>
                  <div className="text-3xl font-black text-amber-900 tracking-wider font-mono">{lastCompletedOrder.queueNo || 'Q-001'}</div>
                </div>

                {/* Items List */}
                <div className="space-y-1.5 py-1 text-[11px]">
                  {lastCompletedOrder.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-start">
                      <div className="flex-1 pr-2">
                        <div className="font-bold">
                          {item.name} {item.size && item.size !== '-' ? `[${item.size}]` : ''} x{item.quantity}
                        </div>
                        <div className="text-[9px] text-slate-500">
                          {item.sweetness && item.sweetness !== '-' ? `หวาน ${item.sweetness}` : ''} {item.ice && item.ice !== '-' ? item.ice : ''} {item.toppings ? `(${item.toppings})` : ''}
                        </div>
                      </div>
                      <div className="font-bold">฿{item.totalPrice}</div>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="border-t border-dashed border-slate-400 pt-1.5 space-y-1">
                  <div className="flex justify-between">
                    <span>ยอดรวม ({lastCompletedOrder.totalCups} แก้ว)</span>
                    <span>฿{lastCompletedOrder.subtotal}</span>
                  </div>
                  {lastCompletedOrder.discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>ส่วนลด</span>
                      <span>-฿{lastCompletedOrder.discount}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-300">
                    <span>ยอดสุทธิ</span>
                    <span>฿{lastCompletedOrder.netTotal}</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-600">
                    <span>การชำระ:</span>
                    <span>{lastCompletedOrder.paymentMethod}</span>
                  </div>
                  {lastCompletedOrder.paymentMethod === 'Cash' && (
                    <>
                      <div className="flex justify-between text-[10px] text-slate-600">
                        <span>รับเงินสด:</span>
                        <span>฿{lastCompletedOrder.cashReceived}</span>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-600">
                        <span>เงินทอน:</span>
                        <span>฿{lastCompletedOrder.cashChange}</span>
                      </div>
                    </>
                  )}
                  {lastCompletedOrder.customerPhone && lastCompletedOrder.customerPhone !== '-' && (
                    <div className="flex justify-between text-[10px] text-slate-600 pt-1 border-t border-slate-200">
                      <span>เบอร์สะสมแต้ม:</span>
                      <span>{lastCompletedOrder.customerPhone}</span>
                    </div>
                  )}
                </div>

                {/* Footer Note */}
                <div className="text-center pt-2 border-t border-dashed border-slate-400 text-[10px] text-slate-500">
                  ขอบคุณที่ใช้บริการ / Thank You!
                </div>
              </div>

              {/* Target Sheet Indicator */}
              <div className="mt-3 text-[11px] text-slate-400 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  บันทึกลงชีต: <strong className="text-amber-300 font-mono">{lastCompletedOrder.targetSheet}</strong>
                </span>
              </div>
            </div>

            {/* Receipt Modal Actions */}
            <div className="p-3 border-t border-slate-800 bg-slate-900 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  printQueueTicket({
                    storeName,
                    queueNo: lastCompletedOrder.queueNo || 'Q-001',
                    orderNo: lastCompletedOrder.orderNo,
                    createdAt: new Date(lastCompletedOrder.timestamp || Date.now()).toLocaleString('th-TH'),
                    totalCups: lastCompletedOrder.totalCups,
                    items: lastCompletedOrder.items,
                    tableNo: 'หน้าร้าน',
                    paperWidth: '58mm'
                  });
                }}
                className="py-2.5 px-2 rounded-xl bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-600 hover:to-indigo-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-purple-900/30 active:scale-98 transition border border-purple-500/40"
              >
                <Ticket className="w-4 h-4 text-purple-200" />
                <span>พิมพ์บัตรคิว (Queue)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  printThermalReceipt({
                    storeName,
                    orderNo: lastCompletedOrder.orderNo,
                    queueNo: lastCompletedOrder.queueNo || 'Q-001',
                    createdAt: new Date(lastCompletedOrder.timestamp || Date.now()).toLocaleString('th-TH'),
                    items: lastCompletedOrder.items,
                    subtotal: lastCompletedOrder.subtotal,
                    discount: lastCompletedOrder.discount,
                    netTotal: lastCompletedOrder.netTotal,
                    paymentMethod: lastCompletedOrder.paymentMethod === 'Cash' ? 'เงินสด' : 'พร้อมเพย์',
                    cashReceived: lastCompletedOrder.cashReceived,
                    changeGiven: lastCompletedOrder.cashChange,
                    paperWidth: '58mm'
                  });
                }}
                className="py-2.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-700 active:scale-98 transition"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>พิมพ์สลิป 58mm</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="col-span-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition"
              >
                ทำรายการต่อไป (เสร็จสิ้น)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. MODAL: INCOMING CUSTOMER SELF-ORDERS (REAL-TIME QUEUE) */}
      {showCustomerOrdersModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh] animate-scale-up">
            {/* Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <span>ออเดอร์สั่งเองจากลูกค้า</span>
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-mono px-2 py-0.5 rounded-full border border-emerald-500/30">
                      Real-Time
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">อัปเดตสถานะแบบสด หรือดึงเข้าคิดเงินได้ทันที</p>
                </div>
              </div>
              <button
                onClick={() => setShowCustomerOrdersModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Status Filter Tabs */}
            <div className="px-4 pt-3 pb-1 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {[
                { id: 'pending', label: 'รอรับออเดอร์', count: customerOrders.filter((o) => o.status === 'pending').length },
                { id: 'brewing', label: 'กำลังชง', count: customerOrders.filter((o) => o.status === 'brewing').length },
                { id: 'ready', label: 'พร้อมรับแล้ว', count: customerOrders.filter((o) => o.status === 'ready').length },
                { id: 'completed', label: 'เสร็จสิ้น', count: customerOrders.filter((o) => o.status === 'completed').length },
                { id: 'all', label: 'ทั้งหมด', count: customerOrders.length }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setCustomerOrdersTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
                    customerOrdersTab === tab.id
                      ? 'bg-amber-500 text-slate-950 font-bold shadow'
                      : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    customerOrdersTab === tab.id ? 'bg-slate-950 text-amber-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Orders List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {filteredCustomerOrders.length === 0 ? (
                <div className="py-16 text-center text-slate-500 space-y-2">
                  <Coffee className="w-12 h-12 mx-auto stroke-1 text-slate-600" />
                  <p className="text-sm">ไม่มีรายการออเดอร์ในหมวดหมู่นี้</p>
                  <p className="text-xs text-slate-600">เมื่อลูกค้าสแกนสั่งจากโต๊ะ รายการจะปรากฏขึ้นทันที</p>
                </div>
              ) : (
                filteredCustomerOrders.map((ord) => renderOrderCard(ord))
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-slate-800 bg-slate-950 flex justify-between items-center text-xs text-slate-400">
              <span>เมื่อกดเปลี่ยนสถานะ หน้าจอลูกค้าจะเปลี่ยนแบบ Real-Time ทันที</span>
              <button
                onClick={() => {
                  if (confirm('คุณแน่ใจว่าต้องการล้างประวัติออเดอร์ลูกค้าทั้งหมด?')) {
                    clearAllCustomerOrders();
                  }
                }}
                className="text-[11px] text-rose-400 hover:underline"
              >
                ล้างประวัติทั้งหมด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. MODAL: QR CODE CUSTOMER SELF-ORDER STANDEE */}
      {showQrOrderModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm sm:max-w-md w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh] animate-scale-up">
            {/* Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">QR Code ให้ลูกค้าสั่งเอง</h3>
                  <p className="text-[11px] text-slate-400">ตั้งโต๊ะหรือแปะหน้าร้าน สแกนสั่งผ่านมือถือ</p>
                </div>
              </div>
              <button
                onClick={() => setShowQrOrderModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-center">
              {/* Table Picker */}
              <div className="space-y-1.5 text-left">
                <label className="text-xs font-bold text-slate-300">เลือกหมายเลขโต๊ะ (Table Number)</label>
                <select
                  value={selectedTableQr}
                  onChange={(e) => setSelectedTableQr(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                >
                  <option value="">ไม่ระบุโต๊ะ (สั่งกลับบ้าน / เมนูรวมหน้าร้าน)</option>
                  {Array.from({ length: 20 }).map((_, idx) => (
                    <option key={idx + 1} value={`โต๊ะ ${idx + 1}`}>
                      โต๊ะ {idx + 1}
                    </option>
                  ))}
                  <option value="บาร์หน้าร้าน">บาร์หน้าร้าน</option>
                  <option value="โซนระเบียง">โซนระเบียง</option>
                </select>
                <p className="text-[10px] text-slate-500">
                  เมื่อลูกค้าสแกน QR นี้ ระบบจะใส่เบอร์โต๊ะให้โดยอัตโนมัติ ไม่ต้องกรอกเอง
                </p>
              </div>

              {/* Standee QR Card Preview */}
              {(() => {
                const storeSlug = currentStoreTenant?.storeSlug || (currentStoreTenant?.isDemoStore ? 'demo' : 'chalite-demo');
                const branchSlug = staffAuth.branchId === 'br-02' ? `${storeSlug}-2` : `${storeSlug}-1`;
                const domain = typeof window !== 'undefined' ? window.location.origin : 'https://imposlite.web.app';
                const targetOrderUrl = `${domain}/?store=${encodeURIComponent(branchSlug)}&mode=order${selectedTableQr ? `&table=${encodeURIComponent(selectedTableQr)}` : ''}`;
                const qrImageSrc = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(targetOrderUrl)}`;

                return (
                  <div className="bg-white text-slate-950 p-5 rounded-3xl shadow-xl space-y-3 mx-auto max-w-xs border-4 border-purple-500/40">
                    <div className="text-center">
                      <div className="text-xs font-black tracking-wider text-purple-700 uppercase">
                        {storeName}
                      </div>
                      <div className="text-base font-extrabold text-slate-900 mt-0.5">
                        {selectedTableQr ? `สั่งเครื่องดื่ม ${selectedTableQr}` : 'สแกนสั่งเครื่องดื่มเอง'}
                      </div>
                      <div className="text-[10px] text-slate-500">ไม่ต้องรอคิว • สั่งจากมือถือคุณได้ทันที</div>
                    </div>

                    <div className="w-48 h-48 mx-auto bg-white p-2 rounded-2xl flex items-center justify-center border border-slate-200">
                      <img src={qrImageSrc} alt="Table QR" className="w-full h-full object-contain" />
                    </div>

                    <div className="text-[10px] font-mono text-slate-500 break-all select-all pt-1 border-t border-slate-200">
                      {targetOrderUrl}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Actions */}
            <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex gap-2">
              <button
                onClick={() => {
                  const storeSlug = currentStoreTenant?.storeSlug || (currentStoreTenant?.isDemoStore ? 'demo' : 'chalite-demo');
                  const branchSlug = staffAuth.branchId === 'br-02' ? `${storeSlug}-2` : `${storeSlug}-1`;
                  const domain = typeof window !== 'undefined' ? window.location.origin : 'https://imposlite.web.app';
                  const targetOrderUrl = `${domain}/?store=${encodeURIComponent(branchSlug)}&mode=order${selectedTableQr ? `&table=${encodeURIComponent(selectedTableQr)}` : ''}`;
                  navigator.clipboard.writeText(targetOrderUrl);
                  alert('คัดลอกลิงก์สำหรับสั่งเองเรียบร้อยแล้ว');
                }}
                className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition"
              >
                คัดลอกลิงก์
              </button>
              <button
                onClick={() => window.print()}
                className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition"
              >
                <Printer className="w-4 h-4" />
                <span>พิมพ์ป้ายตั้งโต๊ะ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. MODAL: SLIP FULLSCREEN ZOOM VIEWER */}
      {viewingSlipUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setViewingSlipUrl(null)}
        >
          <div
            className="relative max-w-md w-full max-h-[90vh] bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>หลักฐานสลิปโอนเงินลูกค้า</span>
              </h4>
              <button
                onClick={() => setViewingSlipUrl(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-slate-950">
              <img
                src={viewingSlipUrl}
                alt="Payment Slip Full"
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg border border-slate-800"
              />
            </div>
            <div className="p-3 border-t border-slate-800 flex justify-end bg-slate-900">
              <button
                onClick={() => setViewingSlipUrl(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 11. MODAL: DAILY SHIFT CLOSE & CASH RECONCILIATION */}
      {showDailyCloseModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-scale-up">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <span>ปิดยอดประจำวัน & กระทบยอดเงินสด</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ประจำวันที่ {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDailyCloseModal(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub Tabs: Reconcile vs History */}
            <div className="px-4 pt-3 pb-2 border-b border-slate-800 flex items-center gap-2 bg-slate-950">
              <button
                onClick={() => setDailyCloseTab('reconcile')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  dailyCloseTab === 'reconcile'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>สรุปยอดขาย & กระทบเงินสด</span>
              </button>
              <button
                onClick={() => setDailyCloseTab('history')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  dailyCloseTab === 'history'
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>ประวัติปิดยอดที่ผ่านมา ({shiftHistoryList.length})</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {dailyCloseTab === 'reconcile' ? (
                <>
                  {/* Today Sales Summary Card */}
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2">
                      <span className="font-semibold text-slate-300">ผลงานการขายวันนี้</span>
                      <span className="font-mono text-amber-400">{todaySummary.ordersCount} บิล • {todaySummary.totalCups} แก้ว</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-slate-900/90 border border-slate-800 p-2.5 rounded-xl">
                        <div className="flex items-center gap-1.5 text-slate-400 text-[11px] mb-1">
                          <Banknote className="w-3.5 h-3.5 text-emerald-400" />
                          <span>ยอดขายเงินสด</span>
                        </div>
                        <div className="text-base font-black text-emerald-400 font-mono">฿{todaySummary.cashSales.toLocaleString()}</div>
                      </div>

                      <div className="bg-slate-900/90 border border-slate-800 p-2.5 rounded-xl">
                        <div className="flex items-center gap-1.5 text-slate-400 text-[11px] mb-1">
                          <QrCode className="w-3.5 h-3.5 text-sky-400" />
                          <span>ยอดพร้อมเพย์</span>
                        </div>
                        <div className="text-base font-black text-sky-400 font-mono">฿{todaySummary.promptPaySales.toLocaleString()}</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-sm font-bold">
                      <span className="text-slate-300">ยอดขายรวมทั้งสิ้น:</span>
                      <span className="text-amber-400 text-lg font-mono">฿{todaySummary.totalRevenue.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Cash Drawer Reconciliation Card */}
                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Banknote className="w-4 h-4 text-emerald-400" />
                      <span>กระทบยอดเงินสดในลิ้นชัก (Cash Drawer)</span>
                    </div>

                    {/* Opening float input */}
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400 flex items-center justify-between">
                        <span>เงินทอนเริ่มต้นกะ (Opening Float):</span>
                        <span className="text-slate-500 font-mono">บาท</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={openingFloat}
                        onChange={(e) => setOpeningFloat(Number(e.target.value) || 0)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:border-emerald-500 outline-none"
                      />
                    </div>

                    {/* Calculation breakdown */}
                    <div className="space-y-1.5 text-xs text-slate-300 bg-slate-900/60 p-3 rounded-xl border border-slate-800/80 font-mono">
                      <div className="flex justify-between">
                        <span className="text-slate-400">1. เงินทอนเริ่มต้น:</span>
                        <span>฿{Number(openingFloat || 0).toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-emerald-400">
                        <span>2. เงินสดรับจากหน้าร้าน (+):</span>
                        <span>+฿{todaySummary.cashSales.toLocaleString()}</span>
                      </div>
                      <div className="border-t border-slate-700/60 pt-1.5 flex justify-between font-bold text-white">
                        <span>เงินสดที่ควรมีในเก๊ะ (=):</span>
                        <span className="text-amber-300 text-sm">
                          ฿{(Number(openingFloat || 0) + todaySummary.cashSales).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Counted Cash Input */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-white flex items-center justify-between">
                        <span>เงินสดที่แคชเชียร์นับได้จริง (Counted Cash):</span>
                        <span className="text-emerald-400 text-xs">ระบุเพื่อตรวจยอด</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="ระบุยอดเงินสดที่นับได้ในเก๊ะ"
                        value={actualCountedCash}
                        onChange={(e) => setActualCountedCash(e.target.value)}
                        className="w-full bg-slate-900 border-2 border-emerald-500/50 focus:border-emerald-400 rounded-xl px-3.5 py-2.5 text-base font-bold text-white font-mono outline-none"
                      />

                      {/* Quick denomination helper buttons */}
                      <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                        <span className="text-[10px] text-slate-500 shrink-0">ลัด:</span>
                        {[100, 500, 1000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              const curr = Number(actualCountedCash) || 0;
                              setActualCountedCash(String(curr + amt));
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono transition"
                          >
                            +{amt}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setActualCountedCash(String(Number(openingFloat || 0) + todaySummary.cashSales))}
                          className="px-2 py-1 rounded-lg bg-emerald-950/60 text-emerald-300 text-[10px] font-bold border border-emerald-800/80 transition"
                        >
                          ใส่ยอดพอดี
                        </button>
                        <button
                          type="button"
                          onClick={() => setActualCountedCash('')}
                          className="px-2 py-1 rounded-lg bg-slate-800 text-rose-300 text-[10px] transition"
                        >
                          ล้าง
                        </button>
                      </div>
                    </div>

                    {/* Discrepancy Status Banner */}
                    {actualCountedCash !== '' && (() => {
                      const expected = Number(openingFloat || 0) + todaySummary.cashSales;
                      const actual = Number(actualCountedCash) || 0;
                      const diff = actual - expected;
                      if (diff === 0) {
                        return (
                          <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-700 text-emerald-300 flex items-center justify-between text-xs font-bold animate-fade-in">
                            <span className="flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>✓ เงินสดตรงพอดี ไม่ขาดไม่เกิน</span>
                            </span>
                            <span className="font-mono">฿0</span>
                          </div>
                        );
                      }
                      if (diff > 0) {
                        return (
                          <div className="p-3 rounded-xl bg-amber-950/70 border border-amber-700 text-amber-300 flex items-center justify-between text-xs font-bold animate-fade-in">
                            <span className="flex items-center gap-1.5">
                              <AlertCircle className="w-4 h-4 text-amber-400" />
                              <span>⚠️ เงินสดในเก๊ะเกิน (Over)</span>
                            </span>
                            <span className="font-mono font-black text-sm">+{diff.toLocaleString()} ฿</span>
                          </div>
                        );
                      }
                      return (
                        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-300 flex items-center justify-between text-xs font-bold animate-fade-in">
                          <span className="flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 text-rose-400" />
                            <span>❌ เงินสดในเก๊ะขาด (Short)</span>
                          </span>
                          <span className="font-mono font-black text-sm">{diff.toLocaleString()} ฿</span>
                        </div>
                      );
                    })()}
                  </div>
                </>
              ) : (
                /* History Tab */
                <div className="space-y-2.5">
                  {shiftHistoryList.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 text-xs">
                      ยังไม่มีประวัติการปิดยอดบนเครื่องนี้
                    </div>
                  ) : (
                    shiftHistoryList.map((rec, idx) => (
                      <div key={idx} className="p-3 bg-slate-950 border border-slate-800 rounded-2xl text-xs space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className="font-mono font-bold text-white">{rec.date || rec.closedAt?.slice(0, 10)}</span>
                          <span className="text-[10px] text-slate-400">{rec.closedAt ? new Date(rec.closedAt).toLocaleTimeString('th-TH') : ''}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-400 font-mono">
                          <div>ยอดขาย: <strong className="text-amber-300">฿{rec.totalRevenue}</strong></div>
                          <div>เงินสด: <strong className="text-emerald-300">฿{rec.cashSales}</strong></div>
                          <div>พร้อมเพย์: <strong className="text-sky-300">฿{rec.promptPaySales}</strong></div>
                        </div>
                        <div className="pt-1 border-t border-slate-900 flex justify-between items-center text-[11px]">
                          <span className="text-slate-400">ผลกระทบยอด:</span>
                          <span className={`font-mono font-bold ${rec.discrepancy === 0 ? 'text-emerald-400' : rec.discrepancy > 0 ? 'text-amber-400' : 'text-rose-400'}`}>
                            {rec.discrepancy === 0 ? 'ตรงพอดี' : `${rec.discrepancy > 0 ? '+' : ''}${rec.discrepancy} ฿`}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="p-3.5 border-t border-slate-800 bg-slate-950 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const expected = Number(openingFloat || 0) + todaySummary.cashSales;
                  const actual = actualCountedCash !== '' ? Number(actualCountedCash) : expected;
                  const diff = actual - expected;
                  printShiftSummaryTicket({
                    storeName,
                    branchName: 'หน้าร้าน (Lite)',
                    shiftRecord: {
                      id: `SHIFT-${Date.now().toString().slice(-6)}`,
                      openedAt: new Date().setHours(6, 0, 0, 0),
                      closedAt: new Date().toISOString(),
                      closedBy: 'แคชเชียร์',
                      openingFloat: Number(openingFloat || 0),
                      cashSales: todaySummary.cashSales,
                      totalCashIn: 0,
                      totalCashOut: 0,
                      expectedCash: expected,
                      actualCash: actual,
                      discrepancy: diff,
                      promptPaySales: todaySummary.promptPaySales,
                      deliverySales: 0,
                      totalOrdersCount: todaySummary.ordersCount,
                      totalRevenue: todaySummary.totalRevenue
                    },
                    paperWidth: '58mm'
                  });
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-98"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>พิมพ์สลิปปิดยอด (58mm)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const expected = Number(openingFloat || 0) + todaySummary.cashSales;
                  const actual = actualCountedCash !== '' ? Number(actualCountedCash) : expected;
                  const diff = actual - expected;

                  if (!confirm(`ยืนยันการปิดยอดประจำวัน?\n\nยอดขายรวม: ฿${todaySummary.totalRevenue.toLocaleString()}\nเงินสดที่ควรมี: ฿${expected.toLocaleString()}\nเงินสดนับได้: ฿${actual.toLocaleString()}\nผลต่าง: ${diff >= 0 ? '+' : ''}${diff} บาท`)) {
                    return;
                  }

                  const record = {
                    id: `SHIFT-${Date.now().toString().slice(-6)}`,
                    date: new Date().toISOString().slice(0, 10),
                    closedAt: new Date().toISOString(),
                    openingFloat: Number(openingFloat || 0),
                    closingFloat: actual,
                    cashSales: todaySummary.cashSales,
                    promptPaySales: todaySummary.promptPaySales,
                    totalRevenue: todaySummary.totalRevenue,
                    totalCups: todaySummary.totalCups,
                    totalOrdersCount: todaySummary.ordersCount,
                    expectedCash: expected,
                    actualCash: actual,
                    discrepancy: diff
                  };
                  closeDailyShiftLite(record);
                  setShiftHistoryList((prev) => [record, ...prev]);
                  showToastNotification('ปิดยอดประจำวันและบันทึกประวัติกะเรียบร้อยแล้ว');
                  setShowDailyCloseModal(false);
                }}
                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-900/30 transition active:scale-98"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>ยืนยันปิดยอดประจำวัน</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 12. RESPONSIVE HAMBURGER MENU DRAWER (Mobile, Tablet & Compact PC) */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex justify-end animate-fade-in font-sans"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-[85vw] max-w-sm bg-slate-900 border-l border-slate-800 h-full p-4 flex flex-col justify-between shadow-2xl overflow-y-auto"
          >
            <div className="space-y-4">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-white shrink-0 shadow-md shadow-orange-500/20">
                    <Coffee className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                      IAM POS <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded-full border border-amber-500/30">Lite</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 truncate max-w-[170px]">{storeName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Mode Switcher */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">เลือกหน้าจอการทำงาน</span>
                <button
                  type="button"
                  onClick={() => {
                    setAppMode('pos');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full p-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                    appMode === 'pos'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Coffee className="w-4 h-4" />
                    <span>หน้าร้าน POS</span>
                  </span>
                  <ChevronRight className="w-4 h-4 opacity-70" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAppMode('orders');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full p-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition relative ${
                    appMode === 'orders'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-amber-400" />
                    <span>ออเดอร์ลูกค้า & ตรวจสลิป</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {pendingCustomerOrdersCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black animate-pulse">
                        {pendingCustomerOrdersCount}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 opacity-70" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAppMode('owner');
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full p-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                    appMode === 'owner'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <LayoutDashboard className="w-4 h-4 text-emerald-400" />
                    <span>ระบบหลังร้าน (เมนู, ยอดขาย, Drive)</span>
                  </span>
                  <ChevronRight className="w-4 h-4 opacity-70" />
                </button>
              </div>

              {/* Quick Actions */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">เมนูจัดการด่วน</span>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setShowQrOrderModal(true);
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-purple-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <QrCode className="w-4 h-4 text-purple-400" />
                  <span>QR Code จอลูกค้าสั่งเอง</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    openSummaryModal();
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <BarChart3 className="w-4 h-4 text-amber-400" />
                  <span>สรุปยอดขายประจำเดือน</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    openDailyCloseModal();
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-emerald-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <Clock className="w-4 h-4 text-emerald-400" />
                  <span>ปิดยอดประจำวัน & สรุปเงินสดในเก๊ะ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setShowHistoryModal(true);
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <Receipt className="w-4 h-4 text-slate-400" />
                  <span>ประวัติการขายล่าสุด</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setSettingsGasUrl(gasUrl);
                    setSettingsStoreKey(storeKey);
                    setSettingsStoreName(storeName);
                    setSettingsPromptPay(promptPayPhone);
                    setTestResult(null);
                    setShowSettingsModal(true);
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <Settings className="w-4 h-4 text-slate-400" />
                  <span>ตั้งค่าระบบ & ลิขสิทธิ์</span>
                </button>

                {offlineCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      handleManualSync();
                    }}
                    className="w-full p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs text-amber-300 font-bold flex items-center justify-between transition"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span>ซิงค์ข้อมูลออฟไลน์</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                      ค้าง {offlineCount} บิล
                    </span>
                  </button>
                )}

                <a
                  href="https://licensapp.web.app/"
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-full p-2.5 rounded-xl bg-purple-950/40 hover:bg-purple-900/40 border border-purple-800/40 text-xs text-purple-300 font-semibold flex items-center justify-between transition"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-purple-400" />
                    <span>พอร์ทัลลิขสิทธิ์ (LicensApp)</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-purple-400" />
                </a>
                {/* Staff Session & Branch Switcher on Mobile Drawer */}
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                        <span className="font-bold text-white">{staffAuth.username}</span>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold">
                        {staffAuth.role === 'admin' ? 'Admin' : 'Cashier'}
                      </span>
                    </div>

                    {/* Branch Switcher on Mobile */}
                    {staffAuth.branches && staffAuth.branches.length > 1 && (
                      <div className="pt-1">
                        <label className="text-[10px] text-slate-400 block mb-1">สาขาที่ทำงาน:</label>
                        <select
                          value={staffAuth.branchId}
                          onChange={(e) => {
                            handleSwitchBranch(e.target.value);
                            setIsMobileMenuOpen(false);
                          }}
                          className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg p-2 font-semibold focus:outline-none"
                        >
                          {staffAuth.branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              📍 {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Manual Demo Reset on Mobile Drawer */}
                  {staffAuth.isDemoStore && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleManualDemoReset();
                      }}
                      className="w-full p-2.5 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-800/80 text-xs text-purple-200 font-bold flex items-center justify-center gap-2 transition"
                    >
                      <RefreshCw className="w-4 h-4 text-purple-400" />
                      <span>คืนค่าเริ่มต้น Demo ทันที</span>
                    </button>
                  )}

                  {/* Logout & Switch Store on Mobile */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleStaffLogout();
                      }}
                      className="p-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/60 text-xs font-bold text-rose-300 flex items-center justify-center gap-1.5 transition"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>ออกจากระบบ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleSwitchStore();
                      }}
                      className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>สลับร้านค้า</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-500 flex justify-between items-center">
              <span>{isOnline ? '🟢 ออนไลน์ปกติ' : '🟠 โหมดออฟไลน์'}</span>
              <span className="font-mono">v2.6 Lite</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


import React, { createContext, useContext, useState, useEffect } from 'react';
import { getTranslation } from '../utils/i18n';
import { getInitialTheme, applyTheme } from '../utils/theme';
import { getStoredLicense, saveLicense, validateLicenseKey, validateBranchKey } from '../data/license';
import { INITIAL_BRANCHES } from '../data/branches';
import { INITIAL_INVENTORY_ITEMS, calculateDrinkRecipe, checkDrinkAvailability, DEFAULT_RECIPES } from '../data/inventory';
import {
  MENU_ITEMS as DEFAULT_MENU,
  CATEGORIES as DEFAULT_CATEGORIES,
  DEFAULT_BADGES,
  DEFAULT_MEMBERSHIP_TIERS,
  DEFAULT_PROMOTIONS,
  SIZES,
  SWEETNESS_LEVELS,
  ICE_LEVELS,
  TOPPINGS
} from '../data/menu';
import { INITIAL_MEMBERS } from '../data/members';
import {
  getStoreActivation,
  silentCheckStoreLicense,
  findStoreBySlugOrId,
  generateCustomerStoreUrl,
  getResaleDatabase,
  CUSTOMER_STORE_SELECTION_KEY
} from '../data/resale';
import { sound } from '../utils/audio';
import {
  DELIVERY_CHANNELS,
  evaluateCartPromotions,
  calculateDeliveryFinancials
} from '../utils/promoEngine';
import {
  printThermalReceipt,
  printCupStickers,
  printShiftSummaryTicket,
  kickCashDrawer
} from '../utils/escposPrinter';
import { triggerFullQueueAlert } from '../utils/queueNotifier';
import { logoutCustomer } from '../services/customerAuthService';

// Cross-tab real-time sync channel
const SYNC_CHANNEL_NAME = 'iampos_realtime_sync_v2';
const SESSION_TAB_ID = typeof window !== 'undefined'
  ? (window.__iampos_tab_id || (window.__iampos_tab_id = 'tab_' + Math.random().toString(36).slice(2, 9)))
  : 'server_tab';

let broadcastSyncChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    broadcastSyncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
} catch (e) {
  console.warn('[Sync] BroadcastChannel init warning:', e);
}

function broadcastSyncEvent(action, payload) {
  const evt = {
    action,
    payload,
    tabId: SESSION_TAB_ID,
    timestamp: Date.now()
  };
  if (broadcastSyncChannel) {
    try {
      broadcastSyncChannel.postMessage(evt);
    } catch (e) {}
  }
  try {
    localStorage.setItem('iampos_sync_ping', JSON.stringify(evt));
  } catch (e) {}
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('iampos_sync_event', { detail: evt }));
    } catch (e) {}
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // 1. Theme State
  const [theme, setThemeState] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
    const timer = setInterval(() => {
      if (theme === 'auto') {
        applyTheme('auto');
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [theme]);

  const setTheme = (newTheme) => {
    setThemeState(newTheme);
    applyTheme(newTheme);
  };

  // 2. Online / Offline Status
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      triggerNotification('เชื่อมต่ออินเทอร์เน็ตแล้ว', 'ระบบออนไลน์พร้อมซิงค์ข้อมูล', 'success');
    };
    const handleOffline = () => {
      setIsOnline(false);
      triggerNotification('เข้าสู่โหมดออฟไลน์', 'เน็ตตัดชั่วคราว ระบบยังทำงานและบันทึกออเดอร์ในเครื่องได้ตามปกติ', 'alert');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 2.5 Multi-Language State (th, en, zh)
  const [language, setLanguageState] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('iampos_language');
        if (saved && ['th', 'en', 'zh'].includes(saved)) return saved;
      } catch {}
    }
    return 'th';
  });

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'iampos_language' && e.newValue && ['th', 'en', 'zh'].includes(e.newValue)) {
        setLanguageState(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setLanguage = (langCode) => {
    if (!['th', 'en', 'zh'].includes(langCode)) return;
    setLanguageState(langCode);
    try {
      localStorage.setItem('iampos_language', langCode);
    } catch {}
    broadcastSyncEvent('language_change', { language: langCode });
  };

  const t = (key) => getTranslation(key, language);

  // 3. Store & Routing / Portal Mode Detection (imposlite standalone)
  const [currentStore, setCurrentStoreState] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const storeSlugOrId = params.get('store') || params.get('shop');
      if (storeSlugOrId) {
        const found = findStoreBySlugOrId(storeSlugOrId);
        if (found) {
          try {
            localStorage.setItem(CUSTOMER_STORE_SELECTION_KEY, found.storeId);
          } catch {}
          return found;
        }
      }
      try {
        const savedStoreId = localStorage.getItem(CUSTOMER_STORE_SELECTION_KEY);
        if (savedStoreId) {
          const found = findStoreBySlugOrId(savedStoreId);
          if (found) return found;
        }
      } catch {}
    }
    const act = getStoreActivation();
    return findStoreBySlugOrId(act?.storeId) || findStoreBySlugOrId('STORE-LITE-01');
  });

  const setCurrentStore = (store) => {
    setCurrentStoreState(store);
    try {
      if (store?.storeId) {
        localStorage.setItem(CUSTOMER_STORE_SELECTION_KEY, store.storeId);
      }
    } catch {}
  };

  const currentStoreId = currentStore?.storeId || 'STORE-LITE-01';

  const USER_ROLE_KEY = 'iampos_user_role';

  const [portalMode, setPortalModeState] = useState(() => {
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname.toLowerCase();
      if (hostname.includes('licensapp') || hostname.includes('resale')) {
        return 'resale';
      }

      const params = new URLSearchParams(window.location.search);
      if (
        params.has('store') ||
        params.has('shop') ||
        params.get('portal') === 'customer' ||
        params.get('mode') === 'customer' ||
        params.get('view') === 'customer' ||
        params.has('table') ||
        window.location.pathname.includes('/order')
      ) {
        try {
          localStorage.setItem(USER_ROLE_KEY, 'customer');
          localStorage.setItem('neon_boba_portal_mode', 'customer');
        } catch {}
        return 'customer';
      }

      const authReturnUrl = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('iampos_auth_return_url') : null;
      if (authReturnUrl && (authReturnUrl.includes('portal=customer') || authReturnUrl.includes('/order'))) {
        try {
          localStorage.setItem(USER_ROLE_KEY, 'customer');
          localStorage.setItem('neon_boba_portal_mode', 'customer');
        } catch {}
        return 'customer';
      }

      if (params.get('portal') === 'resale' || params.get('portal') === 'owner' || window.location.pathname.includes('/resale')) {
        return 'resale';
      }

      if (params.get('portal') === 'shop' || params.get('staff') === '1') {
        try {
          localStorage.setItem(USER_ROLE_KEY, 'shop');
          localStorage.setItem('neon_boba_portal_mode', 'shop');
        } catch {}
        return 'shop';
      }

      try {
        localStorage.setItem(USER_ROLE_KEY, 'shop');
        localStorage.setItem('neon_boba_portal_mode', 'shop');
      } catch {}
      return 'shop';
    }
    return 'shop';
  });

  const selectUserRole = (role) => {
    setPortalModeState(role);
    try {
      localStorage.setItem(USER_ROLE_KEY, role);
      localStorage.setItem('neon_boba_portal_mode', role);
    } catch {}
  };

  const resetUserRole = () => {
    setPortalModeState('shop');
    try {
      localStorage.setItem(USER_ROLE_KEY, 'shop');
      localStorage.setItem('neon_boba_portal_mode', 'shop');
      sessionStorage.removeItem('neon_boba_staff_auth_v2');
    } catch {}
    setStaffAuth({ isAuthenticated: false, user: null, role: null });
    sound.tap();
  };

  const setPortalMode = (mode) => {
    setPortalModeState(mode);
    try {
      localStorage.setItem(USER_ROLE_KEY, mode);
      localStorage.setItem('neon_boba_portal_mode', mode);
    } catch {}
  };

  // Dynamic Browser Title & Apple PWA App Name based on Admin's Store
  useEffect(() => {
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

    if (typeof document !== 'undefined') {
      const storeTitle = currentStore?.storeName || 'IAM POS Lite';
      if (portalMode === 'customer') {
        document.title = `${storeTitle} | สั่งเครื่องดื่มออนไลน์`;
      } else if (portalMode === 'resale') {
        document.title = 'LICENSAPP | พอร์ทัลจัดการลิขสิทธิ์';
      } else {
        document.title = `${storeTitle} | ระบบขายหน้าร้าน ชา กาแฟ & POS`;
      }

      const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (appleMeta) {
        appleMeta.setAttribute('content', storeTitle);
      }
    }
  }, [currentStore, portalMode]);

  // 4. Staff Authentication
  const [staffAuth, setStaffAuth] = useState(() => {
    try {
      const raw = sessionStorage.getItem('neon_boba_staff_auth_v2');
      return raw ? JSON.parse(raw) : { isAuthenticated: false, user: null, role: null };
    } catch {
      return { isAuthenticated: false, user: null, role: null };
    }
  });

  const loginStaff = (userData) => {
    const authObj = { isAuthenticated: true, user: userData.username, role: userData.role };
    setStaffAuth(authObj);
    try {
      sessionStorage.setItem('neon_boba_staff_auth_v2', JSON.stringify(authObj));
    } catch {}
  };

  const logoutStaff = (shouldResetRole = true) => {
    const authObj = { isAuthenticated: false, user: null, role: null };
    setStaffAuth(authObj);
    try {
      sessionStorage.removeItem('neon_boba_staff_auth_v2');
      if (shouldResetRole) {
        localStorage.setItem(USER_ROLE_KEY, 'shop');
        localStorage.setItem('neon_boba_portal_mode', 'shop');
        setPortalModeState('shop');
      }
    } catch {}
    sound.tap();
  };

  // 4.5 Role Permission Guard
  const enforceAdminPermission = (actionDesc = 'แก้ไขข้อมูล') => {
    if (staffAuth.isAuthenticated && staffAuth.role === 'cashier') {
      sound.alert();
      triggerNotification(
        'ไม่มีสิทธิ์ดำเนินการ',
        `บัญชีแคชเชียร์ (${staffAuth.user || 'พนักงาน'}) มีสิทธิ์ทำรายการขายหน้าร้านเท่านั้น ไม่สามารถ${actionDesc}ได้`,
        'alert'
      );
      return false;
    }
    return true;
  };

  // 5. Silent Background License Check
  const [silentLicenseWarning, setSilentLicenseWarning] = useState(null);

  useEffect(() => {
    const runSilentCheck = () => {
      const res = silentCheckStoreLicense();
      if (res.status === 'expired') {
        setSilentLicenseWarning('ลิขสิทธิ์ร้านนี้หมดอายุแล้ว กรุณาติดต่อผู้จำหน่ายระบบ');
      } else if (res.status === 'device_unauthorized') {
        setSilentLicenseWarning('เครื่องนี้ยังไม่ได้รับอนุมัติในโควต้า กรุณาส่ง Device ID ให้เจ้าของ');
      } else {
        setSilentLicenseWarning(null);
      }
    };

    runSilentCheck();
    const interval = setInterval(runSilentCheck, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // 6. License State
  const [license, setLicense] = useState(getStoredLicense);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState(false);
  const isLicenseExpired = new Date(license.expiry).getTime() < Date.now();

  const activateKey = (inputKey) => {
    const result = validateLicenseKey(inputKey);
    if (!result.valid) return result;
    const updated = {
      ...license,
      key: result.key,
      type: result.type,
      expiry: result.expiry,
      maxBranches: result.maxBranches,
      status: 'active',
      activatedAt: new Date().toISOString()
    };
    setLicense(updated);
    saveLicense(updated);
    sound.cashRegister();
    return { valid: true };
  };

  // 7. Multi-Branch State
  const [branches, setBranches] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_branches_v3');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.map((b) => {
          const init = INITIAL_BRANCHES.find((ib) => ib.id === b.id);
          return init ? { ...init, ...b } : b;
        });
      }
      return INITIAL_BRANCHES;
    } catch {
      return INITIAL_BRANCHES;
    }
  });

  const [activeBranchId, setActiveBranchId] = useState('br-01');

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_branches_v3', JSON.stringify(branches));
    } catch {}
  }, [branches]);

  // 7.1 Store-Level Payment Settings
  const [storePaymentSettings, setStorePaymentSettings] = useState(() => {
    try {
      const raw = localStorage.getItem('iampos_store_payment_settings');
      if (raw) return JSON.parse(raw);
    } catch {}
    return {
      paymentType: 'both',
      promptPayType: 'phone',
      promptPayId: '0812345678',
      promptPayName: currentStore?.storeName || 'ร้านชาชงดี ชาไทย',
      bankName: 'กสิกรไทย (KBANK)',
      bankAccountNo: '012-3-45678-9',
      bankAccountName: currentStore?.storeName || 'ร้านชาชงดี ชาไทย'
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem('iampos_store_payment_settings', JSON.stringify(storePaymentSettings));
    } catch {}
  }, [storePaymentSettings]);

  const updateStorePaymentSettings = (updates) => {
    if (!enforceAdminPermission('แก้ไขการตั้งค่าชำระเงิน')) return { error: 'Permission denied' };
    setStorePaymentSettings((prev) => ({ ...prev, ...updates }));
    sound.cashRegister();
    triggerNotification('บันทึกการตั้งค่าชำระเงินสำเร็จ', 'อัปเดตข้อมูลพร้อมเพย์และบัญชีธนาคารร้านค้าแล้ว', 'success');
    return { success: true };
  };

  const getBranchPaymentConfig = (branchIdOrObj) => {
    const branch = typeof branchIdOrObj === 'object'
      ? branchIdOrObj
      : branches.find((b) => b.id === (branchIdOrObj || activeBranchId)) || branches[0];

    const fallback = storePaymentSettings || {};
    const rawPromptPay = branch?.promptPayId || fallback.promptPayId || branch?.phone || currentStore?.phone || '0812345678';
    const cleanPromptPay = String(rawPromptPay).replace(/[^0-9]/g, '');
    const pType = branch?.promptPayType || fallback.promptPayType || (cleanPromptPay.length === 13 ? 'citizenId' : 'phone');

    return {
      paymentType: branch?.paymentType || fallback.paymentType || 'both',
      promptPayType: pType,
      promptPayId: cleanPromptPay,
      promptPayFormatted: pType === 'citizenId'
        ? cleanPromptPay.replace(/(\d{1})(\d{4})(\d{5})(\d{2})(\d{1})/, '$1-$2-$3-$4-$5')
        : cleanPromptPay.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3'),
      promptPayName: branch?.promptPayName || fallback.promptPayName || branch?.name || currentStore?.storeName || 'ร้านค้า',
      bankName: branch?.bankName || fallback.bankName || 'กสิกรไทย (KBANK)',
      bankAccountNo: branch?.bankAccountNo || fallback.bankAccountNo || '012-3-45678-9',
      bankAccountName: branch?.bankAccountName || fallback.bankAccountName || branch?.name || currentStore?.storeName || 'ร้านค้า',
      getQrUrl: (amount) => {
        if (!cleanPromptPay) return '';
        return amount && Number(amount) > 0
          ? `https://promptpay.io/${cleanPromptPay}/${amount}.png`
          : `https://promptpay.io/${cleanPromptPay}.png`;
      }
    };
  };

  const unlockBranchWithKey = (branchId, branchKey) => {
    if (!enforceAdminPermission('ปลดล็อคสาขา')) return { error: 'Permission denied' };
    const res = validateBranchKey(branchKey);
    if (!res.valid) return res;
    setBranches((prev) =>
      prev.map((b) => (b.id === branchId ? { ...b, isUnlocked: true, licenseKeyUsed: branchKey.toUpperCase() } : b))
    );
    sound.cashRegister();
    triggerNotification('ปลดล็อคสาขาสำเร็จ', 'เปิดใช้งานสาขานี้เรียบร้อยแล้ว', 'success');
    return { valid: true };
  };

  const addBranch = (branchData) => {
    if (!enforceAdminPermission('เพิ่มสาขาใหม่')) return null;
    const newBranch = {
      id: `br-${Date.now()}`,
      code: branchData.code || `BKK-${Math.floor(100 + Math.random() * 900)}`,
      name: branchData.name.trim(),
      address: branchData.address?.trim() || '',
      phone: branchData.phone?.trim() || '',
      lineId: branchData.lineId?.trim() || '',
      manager: branchData.manager?.trim() || '',
      managerPhone: branchData.managerPhone?.trim() || '',
      openingHours: branchData.openingHours?.trim() || '09:00 - 20:00 น.',
      isUnlocked: !!branchData.isUnlocked,
      licenseKeyUsed: branchData.licenseKeyUsed || null,
      dailyTarget: Number(branchData.dailyTarget) || 10000,
      paymentType: branchData.paymentType || 'both',
      promptPayType: branchData.promptPayType || 'phone',
      promptPayId: branchData.promptPayId || '',
      promptPayName: branchData.promptPayName || '',
      bankName: branchData.bankName || '',
      bankAccountNo: branchData.bankAccountNo || '',
      bankAccountName: branchData.bankAccountName || ''
    };
    setBranches((prev) => [...prev, newBranch]);
    sound.cashRegister();
    triggerNotification('เพิ่มสาขาใหม่สำเร็จ', `สร้างสาขา ${newBranch.name} เรียบร้อยแล้ว`, 'success');
    return newBranch;
  };

  const addBranchWithKey = (branchName, address, manager, branchKey) => {
    if (!enforceAdminPermission('เพิ่มสาขาใหม่')) return { error: 'Permission denied' };
    let isUnlocked = false;
    let licenseKeyUsed = null;
    if (branchKey && branchKey.trim()) {
      const res = validateBranchKey(branchKey);
      if (!res.valid) return res;
      isUnlocked = true;
      licenseKeyUsed = branchKey.toUpperCase();
    }
    const created = addBranch({
      name: branchName,
      address,
      manager,
      isUnlocked,
      licenseKeyUsed
    });
    return { valid: true, branch: created };
  };

  const updateBranch = (branchId, updates) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลสาขา')) return;
    setBranches((prev) =>
      prev.map((b) => (b.id === branchId ? { ...b, ...updates } : b))
    );
    sound.tap();
    triggerNotification('บันทึกข้อมูลสาขาแล้ว', 'อัปเดตข้อมูลสาขาและบัญชีรับเงินเรียบร้อย', 'success');
  };

  const deleteBranch = (branchId) => {
    if (!enforceAdminPermission('ลบสาขา')) return false;
    if (branches.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีสาขาอย่างน้อย 1 สาขาในระบบ', 'alert');
      return false;
    }
    setBranches((prev) => prev.filter((b) => b.id !== branchId));
    if (activeBranchId === branchId) {
      const remaining = branches.filter((b) => b.id !== branchId);
      setActiveBranchId(remaining[0]?.id || 'br-01');
    }
    sound.tap();
    triggerNotification('ลบสาขาสำเร็จ', 'นำสาขาออกจากระบบแล้ว', 'success');
    return true;
  };

  // 8. Inventory & Negative Stock Setting
  const [allowNegativeStock, setAllowNegativeStock] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_allow_neg_stock');
      return raw !== null ? JSON.parse(raw) : false;
    } catch {
      return false;
    }
  });

  const handleSetAllowNegativeStock = (val) => {
    if (!enforceAdminPermission('เปลี่ยนการตั้งค่าสต็อกติดลบ')) return;
    setAllowNegativeStock(val);
  };

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_allow_neg_stock', JSON.stringify(allowNegativeStock));
    } catch {}
  }, [allowNegativeStock]);

  const [inventory, setInventory] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_inventory_v3');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.map((item) => {
          const init = INITIAL_INVENTORY_ITEMS.find((i) => i.id === item.id);
          return init
            ? {
                ...init,
                ...item,
                primaryUnit: item.primaryUnit || init.primaryUnit,
                subUnit: item.subUnit || item.unit || init.subUnit,
                conversionRatio: item.conversionRatio || init.conversionRatio,
                costPerPrimary: item.costPerPrimary || init.costPerPrimary
              }
            : item;
        });
      }
      return INITIAL_INVENTORY_ITEMS;
    } catch {
      return INITIAL_INVENTORY_ITEMS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_inventory_v3', JSON.stringify(inventory));
    } catch {}
  }, [inventory]);

  const [customRecipes, setCustomRecipes] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_custom_recipes_v2');
      return raw ? JSON.parse(raw) : DEFAULT_RECIPES;
    } catch {
      return DEFAULT_RECIPES;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_custom_recipes_v2', JSON.stringify(customRecipes));
    } catch {}
  }, [customRecipes]);

  const updateDrinkRecipe = (drinkId, ingredientList) => {
    if (!enforceAdminPermission('แก้ไขสูตรเครื่องดื่ม')) return;
    setCustomRecipes((prev) => ({
      ...prev,
      [drinkId]: ingredientList
    }));
  };

  const addInventoryItem = (newItem) => {
    if (!enforceAdminPermission('เพิ่มวัตถุดิบ')) return null;
    const ratio = Number(newItem.conversionRatio) || 1;
    const item = {
      id: newItem.id || `inv_${Date.now()}`,
      name: newItem.name.trim(),
      category: newItem.category || 'other',
      primaryUnit: newItem.primaryUnit?.trim() || 'ถุง (1 กก.)',
      subUnit: newItem.subUnit?.trim() || 'ช้อน',
      conversionRatio: ratio,
      quantity: Number(newItem.quantity) || 0,
      minAlert: Number(newItem.minAlert) || 20,
      costPerUnit: Number(newItem.costPerUnit) || 1.0,
      costPerPrimary: Number(newItem.costPerPrimary) || (Number(newItem.costPerUnit) || 1.0) * ratio
    };
    setInventory((prev) => [...prev, item]);
    sound.cashRegister();
    triggerNotification('เพิ่มวัตถุดิบสำเร็จ', `บันทึก ${item.name} เข้าสู่ระบบสต็อก`, 'success');
    return item;
  };

  const updateInventoryItem = (itemId, updates) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลวัตถุดิบ')) return;
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const ratio = Number(updates.conversionRatio) || item.conversionRatio || 1;
          const costPerUnit = updates.costPerUnit !== undefined ? Number(updates.costPerUnit) : item.costPerUnit;
          const costPerPrimary = updates.costPerPrimary !== undefined ? Number(updates.costPerPrimary) : costPerUnit * ratio;
          return {
            ...item,
            ...updates,
            conversionRatio: ratio,
            costPerUnit,
            costPerPrimary
          };
        }
        return item;
      })
    );
    sound.tap();
    triggerNotification('แก้ไขวัตถุดิบแล้ว', 'อัปเดตข้อมูลวัตถุดิบเรียบร้อย', 'success');
  };

  const deleteInventoryItem = (itemId) => {
    if (!enforceAdminPermission('ลบวัตถุดิบ')) return;
    setInventory((prev) => prev.filter((item) => item.id !== itemId));
    sound.tap();
    triggerNotification('ลบวัตถุดิบแล้ว', 'นำวัตถุดิบออกจากสต็อกเรียบร้อย', 'alert');
  };

  const restockInventoryItem = (itemId, addQty, isPrimaryUnit = false) => {
    if (!enforceAdminPermission('เติมสต็อกวัตถุดิบ')) return;
    setInventory((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const multiplier = isPrimaryUnit ? (item.conversionRatio || 1) : 1;
          const added = addQty * multiplier;
          return { ...item, quantity: Math.round((item.quantity + added) * 100) / 100 };
        }
        return item;
      })
    );
    sound.cashRegister();
    triggerNotification('เติมสต็อกสำเร็จ', 'เพิ่มจำนวนวัตถุดิบเรียบร้อยแล้ว', 'success');
  };

  const isDrinkAvailable = (drink, size = 'M', toppings = []) => {
    return checkDrinkAvailability(drink, size, toppings, inventory, allowNegativeStock, customRecipes);
  };

  const deductInventoryForOrder = (orderItems) => {
    const totalDeductions = {};

    orderItems.forEach((orderItem) => {
      const required = calculateDrinkRecipe(orderItem, customRecipes);
      required.forEach((req) => {
        totalDeductions[req.id] = (totalDeductions[req.id] || 0) + req.amount;
      });
    });

    setInventory((prev) =>
      prev.map((invItem) => {
        const deduct = totalDeductions[invItem.id] || 0;
        const newQty = allowNegativeStock
          ? invItem.quantity - deduct
          : Math.max(0, invItem.quantity - deduct);
        return {
          ...invItem,
          quantity: Math.round(newQty * 10) / 10
        };
      })
    );
  };

  const lowStockItems = inventory.filter((item) => Number(item.quantity) <= (Number(item.minAlert) || 200));

  // 9. Menu Items & Categories
  const [menuItems, setMenuItems] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_menu_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.map((item) => {
          const def = DEFAULT_MENU.find((d) => d.id === item.id);
          return {
            ...item,
            badge: item.badge || def?.badge || null,
            originalPrice: item.originalPrice !== undefined ? item.originalPrice : (def?.originalPrice || null)
          };
        });
      }
      return DEFAULT_MENU;
    } catch {
      return DEFAULT_MENU;
    }
  });

  const [categories, setCategories] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_categories_v2');
      return raw ? JSON.parse(raw) : DEFAULT_CATEGORIES;
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_menu_v2', JSON.stringify(menuItems));
    } catch {}
  }, [menuItems]);

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_categories_v2', JSON.stringify(categories));
    } catch {}
  }, [categories]);

  const addMenuItem = (item) => {
    if (!enforceAdminPermission('เพิ่มเมนูใหม่')) return;
    const newItem = {
      ...item,
      id: item.id || `menu-${Date.now()}`,
      price: Number(item.price) || 0,
      originalPrice: item.originalPrice ? Number(item.originalPrice) : null,
      points: Number(item.points) || 5,
      image: item.image || null,
      badge: item.badge || null,
      allowSizes: item.allowSizes !== false,
      allowSweetness: item.allowSweetness !== false,
      allowIce: item.allowIce !== false,
      allowToppings: item.allowToppings !== false
    };
    setMenuItems((prev) => [...prev, newItem]);
    sound.cashRegister();
    triggerNotification('เพิ่มเมนูสำเร็จ', `สร้างเมนู ${newItem.name} เรียบร้อยแล้ว`, 'success');
  };

  const updateMenuItem = (id, updates) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลเมนู')) return;
    setMenuItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            ...updates,
            price: updates.price !== undefined ? Number(updates.price) : item.price,
            originalPrice: updates.originalPrice !== undefined ? (updates.originalPrice ? Number(updates.originalPrice) : null) : item.originalPrice,
            points: updates.points !== undefined ? Number(updates.points) : item.points,
            badge: updates.badge !== undefined ? updates.badge : item.badge,
            allowSizes: updates.allowSizes !== undefined ? updates.allowSizes : item.allowSizes !== false,
            allowSweetness: updates.allowSweetness !== undefined ? updates.allowSweetness : item.allowSweetness !== false,
            allowIce: updates.allowIce !== undefined ? updates.allowIce : item.allowIce !== false,
            allowToppings: updates.allowToppings !== undefined ? updates.allowToppings : item.allowToppings !== false
          };
        }
        return item;
      })
    );
    sound.tap();
    triggerNotification('บันทึกเมนูแล้ว', 'อัปเดตข้อมูลเครื่องดื่มเรียบร้อย', 'success');
  };

  const deleteMenuItem = (id) => {
    if (!enforceAdminPermission('ลบเมนู')) return;
    setMenuItems((prev) => prev.filter((item) => item.id !== id));
    sound.tap();
    triggerNotification('ลบเมนูแล้ว', 'นำเมนูออกจากระบบแล้ว', 'alert');
  };

  const addCategory = (cat) => {
    if (!enforceAdminPermission('เพิ่มหมวดหมู่ใหม่')) return null;
    const newCat = {
      id: cat.id || `cat-${Date.now()}`,
      name: cat.name.trim(),
      icon: cat.icon || 'Sparkles',
      color: cat.color || '#F59E0B',
      image: cat.image || null
    };
    setCategories((prev) => [...prev, newCat]);
    sound.cashRegister();
    triggerNotification('เพิ่มหมวดหมู่สำเร็จ', `สร้างหมวดหมู่ ${newCat.name} เรียบร้อยแล้ว`, 'success');
    return newCat;
  };

  const updateCategory = (id, updates) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลหมวดหมู่')) return;
    setCategories((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updates } : c))
    );
    sound.tap();
    triggerNotification('บันทึกหมวดหมู่แล้ว', 'อัปเดตข้อมูลหมวดหมู่เรียบร้อย', 'success');
  };

  const deleteCategory = (id) => {
    if (!enforceAdminPermission('ลบหมวดหมู่')) return false;
    if (categories.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีหมวดหมู่อย่างน้อย 1 หมวดหมู่ในระบบ', 'alert');
      return false;
    }
    setCategories((prev) => prev.filter((c) => c.id !== id));
    sound.tap();
    triggerNotification('ลบหมวดหมู่แล้ว', 'นำหมวดหมู่ออกจากระบบเรียบร้อย', 'alert');
    return true;
  };

  // 9.1 Custom Drink Badges
  const [customBadges, setCustomBadges] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_badges_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return DEFAULT_BADGES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(`neon_boba_badges_${currentStoreId}`, JSON.stringify(customBadges));
    } catch {}
  }, [customBadges, currentStoreId]);

  const addBadge = (badgeText) => {
    if (!enforceAdminPermission('เพิ่มป้ายกำกับ')) return;
    const trimmed = badgeText.trim();
    if (!trimmed || customBadges.includes(trimmed)) return;
    setCustomBadges((prev) => [...prev, trimmed]);
    sound.tap();
    triggerNotification('เพิ่มป้ายกำกับแล้ว', `สร้างป้าย "${trimmed}" เรียบร้อย`, 'success');
  };

  const deleteBadge = (badgeText) => {
    if (!enforceAdminPermission('ลบป้ายกำกับ')) return;
    setCustomBadges((prev) => prev.filter((b) => b !== badgeText));
    sound.tap();
  };

  // 9.2 Custom Cup Sizes, Sweetness, Ice Levels, Toppings
  const [customSizes, setCustomSizes] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_sizes_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return SIZES;
  });

  const [customSweetness, setCustomSweetness] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_sweetness_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return SWEETNESS_LEVELS;
  });

  const [customIceLevels, setCustomIceLevels] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_ice_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return ICE_LEVELS;
  });

  const [customToppings, setCustomToppings] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_toppings_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return TOPPINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(`neon_boba_sizes_${currentStoreId}`, JSON.stringify(customSizes));
      localStorage.setItem(`neon_boba_sweetness_${currentStoreId}`, JSON.stringify(customSweetness));
      localStorage.setItem(`neon_boba_ice_${currentStoreId}`, JSON.stringify(customIceLevels));
      localStorage.setItem(`neon_boba_toppings_${currentStoreId}`, JSON.stringify(customToppings));
    } catch {}
  }, [customSizes, customSweetness, customIceLevels, customToppings, currentStoreId]);

  const addCustomSize = (sizeData) => {
    if (!enforceAdminPermission('เพิ่มขนาดแก้ว')) return;
    const newSize = {
      id: sizeData.id || `size-${Date.now()}`,
      name: sizeData.name.trim(),
      shortName: sizeData.shortName || sizeData.name.trim(),
      price: Number(sizeData.price) || 0,
      tag: sizeData.tag || ''
    };
    setCustomSizes((prev) => [...prev, newSize]);
    sound.cashRegister();
    triggerNotification('เพิ่มขนาดแก้วแล้ว', `ขนาด ${newSize.name} (+${newSize.price}฿)`, 'success');
  };

  const updateCustomSize = (sizeId, updates) => {
    if (!enforceAdminPermission('แก้ไขขนาดแก้ว')) return;
    setCustomSizes((prev) =>
      prev.map((s) => (s.id === sizeId ? { ...s, ...updates, price: updates.price !== undefined ? Number(updates.price) : s.price } : s))
    );
    sound.tap();
  };

  const deleteCustomSize = (sizeId) => {
    if (!enforceAdminPermission('ลบขนาดแก้ว')) return;
    if (customSizes.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีขนาดแก้วอย่างน้อย 1 ขนาดในระบบ', 'alert');
      return;
    }
    setCustomSizes((prev) => prev.filter((s) => s.id !== sizeId));
    sound.tap();
  };

  const addCustomSweetness = (sweetData) => {
    if (!enforceAdminPermission('เพิ่มระดับความหวาน')) return;
    const newSweet = {
      id: Number(sweetData.percentage) || 0,
      label: `${Number(sweetData.percentage) || 0}%`,
      desc: sweetData.desc?.trim() || 'กำหนดเอง',
      color: sweetData.color || '#F59E0B'
    };
    setCustomSweetness((prev) => [...prev, newSweet].sort((a, b) => a.id - b.id));
    sound.tap();
  };

  const updateCustomSweetness = (sweetId, updates) => {
    if (!enforceAdminPermission('แก้ไขระดับความหวาน')) return;
    setCustomSweetness((prev) =>
      prev.map((sw) => (sw.id === sweetId ? { ...sw, ...updates } : sw))
    );
    sound.tap();
  };

  const deleteCustomSweetness = (sweetId) => {
    if (!enforceAdminPermission('ลบระดับความหวาน')) return;
    if (customSweetness.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีระดับความหวานอย่างน้อย 1 ระดับ', 'alert');
      return;
    }
    setCustomSweetness((prev) => prev.filter((sw) => sw.id !== sweetId));
    sound.tap();
  };

  const addCustomIceLevel = (iceData) => {
    if (!enforceAdminPermission('เพิ่มระดับน้ำแข็ง')) return;
    const newIce = {
      id: iceData.id || `ice-${Date.now()}`,
      name: iceData.name.trim(),
      tag: iceData.tag || '',
      price: Number(iceData.price) || 0
    };
    setCustomIceLevels((prev) => [...prev, newIce]);
    sound.tap();
  };

  const updateCustomIceLevel = (iceId, updates) => {
    if (!enforceAdminPermission('แก้ไขระดับน้ำแข็ง')) return;
    setCustomIceLevels((prev) =>
      prev.map((ic) => (ic.id === iceId ? { ...ic, ...updates, price: updates.price !== undefined ? Number(updates.price) : (ic.price || 0) } : ic))
    );
    sound.tap();
  };

  const deleteCustomIceLevel = (iceId) => {
    if (!enforceAdminPermission('ลบระดับน้ำแข็ง')) return;
    if (customIceLevels.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีระดับน้ำแข็งอย่างน้อย 1 แบบ', 'alert');
      return;
    }
    setCustomIceLevels((prev) => prev.filter((ic) => ic.id !== iceId));
    sound.tap();
  };

  const addCustomTopping = (topData) => {
    if (!enforceAdminPermission('เพิ่มท็อปปิ้ง')) return;
    const newTop = {
      id: topData.id || `top-${Date.now()}`,
      name: topData.name.trim(),
      price: Number(topData.price) || 10,
      color: topData.color || '#F59E0B',
      popular: !!topData.popular
    };
    setCustomToppings((prev) => [...prev, newTop]);
    sound.cashRegister();
    triggerNotification('เพิ่มท็อปปิ้งแล้ว', `${newTop.name} (+${newTop.price}฿)`, 'success');
  };

  const updateCustomTopping = (topId, updates) => {
    if (!enforceAdminPermission('แก้ไขท็อปปิ้ง')) return;
    setCustomToppings((prev) =>
      prev.map((t) => (t.id === topId ? { ...t, ...updates, price: updates.price !== undefined ? Number(updates.price) : t.price } : t))
    );
    sound.tap();
  };

  const deleteCustomTopping = (topId) => {
    if (!enforceAdminPermission('ลบท็อปปิ้ง')) return;
    setCustomToppings((prev) => prev.filter((t) => t.id !== topId));
    sound.tap();
  };

  // 9.3 Membership Tier Ladder
  const [membershipTiers, setMembershipTiers] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_tiers_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return DEFAULT_MEMBERSHIP_TIERS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(`neon_boba_tiers_${currentStoreId}`, JSON.stringify(membershipTiers));
    } catch {}
  }, [membershipTiers, currentStoreId]);

  const addMembershipTier = (tierData) => {
    if (!enforceAdminPermission('เพิ่มระดับสมาชิก')) return;
    const newTier = {
      id: tierData.id || `tier-${Date.now()}`,
      level: Number(tierData.level) || (membershipTiers.length + 1),
      name: tierData.name.trim(),
      minPoints: Number(tierData.minPoints) || 0,
      minSpent: Number(tierData.minSpent) || 0,
      discountPercent: Number(tierData.discountPercent) || 0,
      color: tierData.color || '#F59E0B',
      badgeText: tierData.badgeText?.trim() || tierData.name.trim(),
      benefits: tierData.benefits?.trim() || ''
    };
    setMembershipTiers((prev) => [...prev, newTier].sort((a, b) => a.level - b.level));
    sound.cashRegister();
    triggerNotification('เพิ่มระดับสมาชิกแล้ว', `สร้างระดับ "${newTier.name}"`, 'success');
  };

  const updateMembershipTier = (tierId, updates) => {
    if (!enforceAdminPermission('แก้ไขระดับสมาชิก')) return;
    setMembershipTiers((prev) =>
      prev.map((tr) => (tr.id === tierId ? { ...tr, ...updates } : tr)).sort((a, b) => (a.level || 0) - (b.level || 0))
    );
    sound.tap();
    triggerNotification('บันทึกระดับสมาชิกแล้ว', 'อัปเดตสิทธิประโยชน์เรียบร้อย', 'success');
  };

  const deleteMembershipTier = (tierId) => {
    if (!enforceAdminPermission('ลบระดับสมาชิก')) return;
    if (membershipTiers.length <= 1) {
      triggerNotification('ไม่สามารถลบได้', 'ต้องมีระดับสมาชิกอย่างน้อย 1 ระดับ', 'alert');
      return;
    }
    setMembershipTiers((prev) => prev.filter((tr) => tr.id !== tierId));
    sound.tap();
  };

  // 9.4 Promotions & Announcements
  const [promotions, setPromotions] = useState(() => {
    try {
      const raw = localStorage.getItem(`neon_boba_promos_${currentStoreId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return DEFAULT_PROMOTIONS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(`neon_boba_promos_${currentStoreId}`, JSON.stringify(promotions));
    } catch {}
  }, [promotions, currentStoreId]);

  const addPromotion = (promoData) => {
    if (!enforceAdminPermission('สร้างโปรโมชั่น')) return null;
    const newPromo = {
      id: `promo-${Date.now()}`,
      title: promoData.title.trim(),
      description: promoData.description?.trim() || '',
      discountCode: promoData.discountCode?.trim() || null,
      discountPercent: Number(promoData.discountPercent) || 0,
      imageUrl: promoData.imageUrl?.trim() || null,
      startDate: promoData.startDate || new Date().toISOString().split('T')[0],
      endDate: promoData.endDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      isActive: promoData.isActive !== false,
      popupOnEntry: promoData.popupOnEntry !== false
    };
    setPromotions((prev) => [newPromo, ...prev]);
    sound.cashRegister();
    triggerNotification('สร้างโปรโมชั่นสำเร็จ 🎉', newPromo.title, 'success');
    return newPromo;
  };

  const updatePromotion = (id, updates) => {
    if (!enforceAdminPermission('แก้ไขโปรโมชั่น')) return;
    setPromotions((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updates } : p))
    );
    sound.tap();
    triggerNotification('อัปเดตโปรโมชั่นแล้ว', 'บันทึกข้อมูลโปรโมชั่นเรียบร้อย', 'success');
  };

  const deletePromotion = (id) => {
    if (!enforceAdminPermission('ลบโปรโมชั่น')) return;
    setPromotions((prev) => prev.filter((p) => p.id !== id));
    sound.tap();
    triggerNotification('ลบโปรโมชั่นแล้ว', 'นำโปรโมชั่นออกจากระบบแล้ว', 'alert');
  };

  // 9.5 Incoming Order Notification State
  const [incomingOrderAlert, setIncomingOrderAlert] = useState(null);
  const [unreadOrderCount, setUnreadOrderCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const clearIncomingOrderAlert = () => setIncomingOrderAlert(null);
  const resetUnreadOrderCount = () => setUnreadOrderCount(0);
  const resetUnreadChatCount = () => setUnreadChatCount(0);

  const [isDemoBarDismissed, setIsDemoBarDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('iampos_demo_bar_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const dismissDemoBar = () => {
    setIsDemoBarDismissed(true);
    try {
      sessionStorage.setItem('iampos_demo_bar_dismissed', 'true');
    } catch {}
  };

  const resetDemoData = () => {
    if (!enforceAdminPermission('รีเซ็ตข้อมูลระบบ')) return;
    sound.cashRegister();
    dismissDemoBar();
    setMenuItems(DEFAULT_MENU);
    setCategories(DEFAULT_CATEGORIES);
    setInventory(INITIAL_INVENTORY_ITEMS);
    setCustomBadges(DEFAULT_BADGES);
    setCustomSizes(SIZES);
    setCustomSweetness(SWEETNESS_LEVELS);
    setCustomIceLevels(ICE_LEVELS);
    setCustomToppings(TOPPINGS);
    setMembershipTiers(DEFAULT_MEMBERSHIP_TIERS);
    setPromotions(DEFAULT_PROMOTIONS);
    setOrders([]);
    setUnreadOrderCount(0);
    setIncomingOrderAlert(null);
    try {
      localStorage.removeItem(`neon_boba_badges_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_sizes_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_sweetness_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_ice_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_toppings_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_tiers_${currentStoreId}`);
      localStorage.removeItem(`neon_boba_promos_${currentStoreId}`);
      localStorage.removeItem('neon_boba_all_orders_v2');
      localStorage.removeItem('neon_boba_menu_v2');
      localStorage.removeItem('neon_boba_categories_v2');
      localStorage.removeItem('neon_boba_inventory_v3');
    } catch {}
    triggerNotification('รีเซ็ตข้อมูลทดสอบสำเร็จ 🔄', 'คืนค่าข้อมูลตัวอย่างของระบบทั้งหมดสู่ค่าเริ่มต้นเรียบร้อยแล้ว', 'success');
  };

  // 9.6 Store Staff & Admin Credentials Management
  const [adminCredentials, setAdminCredentialsState] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_admin_creds_v2');
      if (raw) return JSON.parse(raw);
    } catch {}
    return {
      adminUser: currentStore?.adminUser || 'admin',
      adminPass: currentStore?.adminPass || 'admin1234'
    };
  });

  const updateAdminCredentials = (newUsername, newPassword) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลแอดมิน')) return;
    const updated = { adminUser: newUsername.trim(), adminPass: newPassword.trim() };
    setAdminCredentialsState(updated);
    try {
      localStorage.setItem('neon_boba_admin_creds_v2', JSON.stringify(updated));
    } catch {}
    sound.cashRegister();
    triggerNotification('บันทึกข้อมูลความปลอดภัยแล้ว', 'อัปเดตรหัสผ่านแอดมินเรียบร้อย', 'success');
  };

  const [storeStaff, setStoreStaff] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_store_staff_v2');
      if (raw) return JSON.parse(raw);
    } catch {}
    return currentStore?.staffMembers || [
      { id: 'st-01', name: 'สมชาย แคชเชียร์', username: 'cashier', password: '1234', role: 'cashier', branchId: 'br-01' },
      { id: 'st-02', name: 'สมหญิง บาริสต้า', username: 'barista', password: '1234', role: 'barista', branchId: 'br-01' }
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_store_staff_v2', JSON.stringify(storeStaff));
    } catch {}
  }, [storeStaff]);

  const addStaffUser = (staffData) => {
    if (!enforceAdminPermission('เพิ่มพนักงาน')) return null;
    const newStaff = {
      id: `st-${Date.now()}`,
      name: staffData.name.trim(),
      username: staffData.username.trim(),
      password: staffData.password.trim(),
      role: staffData.role || 'cashier',
      branchId: staffData.branchId || branches[0]?.id || 'br-01'
    };
    setStoreStaff((prev) => [...prev, newStaff]);
    sound.cashRegister();
    triggerNotification('เพิ่มพนักงานสำเร็จ', `สร้างบัญชี ${newStaff.name} (${newStaff.role}) เรียบร้อยแล้ว`, 'success');
    return newStaff;
  };

  const updateStaffUser = (staffId, updates) => {
    if (!enforceAdminPermission('แก้ไขข้อมูลพนักงาน')) return;
    setStoreStaff((prev) =>
      prev.map((s) => (s.id === staffId ? { ...s, ...updates } : s))
    );
    sound.tap();
    triggerNotification('อัปเดตพนักงานแล้ว', 'บันทึกข้อมูลพนักงานเรียบร้อย', 'success');
  };

  const deleteStaffUser = (staffId) => {
    if (!enforceAdminPermission('ลบพนักงาน')) return;
    setStoreStaff((prev) => prev.filter((s) => s.id !== staffId));
    sound.tap();
    triggerNotification('ลบพนักงานแล้ว', 'นำบัญชีพนักงานออกจากระบบแล้ว', 'alert');
  };

  const maskEmail = (email) => {
    if (!email || !email.includes('@')) return email || '';
    const [user, domain] = email.split('@');
    if (user.length <= 2) return `${user[0]}***@${domain}`;
    return `${user[0]}***${user[user.length - 1]}@${domain}`;
  };

  // 10. Membership State
  const [members, setMembers] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_members_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed.map((m) => ({
          ...m,
          pin: m.pin || '1234',
          email: m.email || `${m.phone || 'member'}@neonboba.com`
        }));
      }
      return INITIAL_MEMBERS;
    } catch {
      return INITIAL_MEMBERS;
    }
  });

  const [currentCustomerMember, setCurrentCustomerMemberState] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_current_customer_member');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const setCurrentCustomerMember = (mem) => {
    setCurrentCustomerMemberState(mem);
    try {
      if (mem) {
        localStorage.setItem('neon_boba_current_customer_member', JSON.stringify(mem));
      } else {
        localStorage.removeItem('neon_boba_current_customer_member');
      }
    } catch {}
  };

  const logoutCustomerMember = () => {
    setCurrentCustomerMember(null);
    try {
      logoutCustomer();
    } catch {}
    sound.tap();
  };

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_members_v2', JSON.stringify(members));
    } catch {}
  }, [members]);

  const [activeOtps, setActiveOtps] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_active_otps');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [customerResetRequests, setCustomerResetRequests] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_customer_reset_requests');
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        id: 'REQ-101',
        name: 'น้องฟ้าใส (สายชานม)',
        phone: '0812345678',
        email: 'fah@neonboba.com',
        type: 'customer',
        reason: 'เข้าถึงอีเมลไม่ได้ ต้องการรีเซ็ตรหัส PIN',
        status: 'pending',
        createdAt: new Date(Date.now() - 3600000).toISOString()
      }
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_customer_reset_requests', JSON.stringify(customerResetRequests));
    } catch {}
  }, [customerResetRequests]);

  const [storeAdminResetRequests, setStoreAdminResetRequests] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_store_admin_reset_requests');
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        id: 'SAR-201',
        storeId: 'STORE-LITE-01',
        storeName: 'ร้านชาชงดี ชาไทย (Official)',
        ownerKey: 'LIT01-CHATH-AI99X-82KLP-9V3MT',
        adminUser: 'chalite_admin',
        adminEmail: 'chalite@iampos.com',
        contactPhone: '082-345-6789',
        reason: 'เปลี่ยนโทรศัพท์ใหม่ ลืมรหัสผ่าน Admin และเข้าถึงอีเมลเดิมไม่ได้',
        status: 'pending',
        createdAt: new Date(Date.now() - 7200000).toISOString()
      }
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_store_admin_reset_requests', JSON.stringify(storeAdminResetRequests));
    } catch {}
  }, [storeAdminResetRequests]);

  const registerMember = (name, phone, pin = '1234', email = '') => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const cleanPin = String(pin).trim().replace(/[^0-9]/g, '');
    const cleanEmail = email.trim().toLowerCase();

    if (cleanPhone.length < 9) {
      return { success: false, error: 'กรุณากรอกเบอร์โทรศัพท์ 9-10 หลัก' };
    }
    if (cleanPin.length !== 4) {
      return { success: false, error: 'กรุณากำหนดรหัส PIN ตัวเลข 4 หลัก' };
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'กรุณากรอกอีเมลที่ถูกต้อง เพื่อใช้กู้คืนรหัส PIN' };
    }

    const existing = members.find((m) => m.phone === cleanPhone);
    if (existing) {
      return {
        success: false,
        error: `เบอร์โทร ${cleanPhone} นี้เป็นสมาชิกในระบบแล้ว กรุณาเข้าสู่ระบบด้วยรหัส PIN`
      };
    }

    const newMem = {
      id: `MEM-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name.trim(),
      phone: cleanPhone,
      pin: cleanPin,
      email: cleanEmail,
      tier: 'Gold Member',
      points: 20,
      stamps: 0,
      freeCupVouchers: 0,
      totalSpent: 0,
      joinDate: new Date().toISOString().split('T')[0]
    };

    setMembers((prev) => [newMem, ...prev]);
    setCurrentCustomerMember(newMem);
    sound.addDrink();
    triggerNotification('สมัครสมาชิกสำเร็จ!', `ยินดีต้อนรับคุณ ${newMem.name} รับฟรี 20 แต้ม`, 'success');
    return { success: true, member: newMem, isExisting: false };
  };

  const loginMemberWithPin = (phone, pin) => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const cleanPin = String(pin).trim().replace(/[^0-9]/g, '');

    const found = members.find((m) => m.phone === cleanPhone);
    if (!found) {
      return { success: false, error: 'ไม่พบเบอร์โทรศัพท์นี้ในระบบสมาชิก กรุณาสมัครสมาชิกใหม่' };
    }

    const expectedPin = found.pin || '1234';
    if (cleanPin !== expectedPin) {
      return { success: false, error: 'รหัส PIN 4 หลักไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง หรือกดลืมรหัส PIN' };
    }

    setCurrentCustomerMember(found);
    sound.cashRegister();
    triggerNotification('เข้าสู่ระบบสำเร็จ', `สวัสดีคุณ ${found.name} (${found.tier})`, 'success');
    return { success: true, member: found };
  };

  const loginMemberByPhone = (phone) => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const found = members.find((m) => m.phone === cleanPhone);
    if (found) {
      setCurrentCustomerMember(found);
      return { success: true, member: found };
    }
    return { success: false, error: 'ไม่พบเบอร์โทรศัพท์ในระบบสมาชิก' };
  };

  const sendMemberPinResetOtp = (phone) => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const found = members.find((m) => m.phone === cleanPhone);
    if (!found) {
      return { success: false, error: 'ไม่พบเบอร์โทรศัพท์นี้ในระบบสมาชิก' };
    }
    if (!found.email) {
      return {
        success: false,
        noEmail: true,
        error: 'สมาชิกท่านนี้ยังไม่ได้ผูกอีเมลไว้ กรุณาส่งคำขอให้ทางร้านรีเซ็ตรหัส PIN ให้'
      };
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpData = {
      phone: cleanPhone,
      otp,
      expiresAt: Date.now() + 15 * 60 * 1000
    };

    setActiveOtps((prev) => {
      const updated = { ...prev, [`member_${cleanPhone}`]: otpData };
      try {
        localStorage.setItem('neon_boba_active_otps', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    sound.chatPing();
    triggerNotification(
      'ส่งรหัสกู้คืนแล้ว ✉️',
      `รหัส OTP 6 หลัก: [ ${otp} ] ถูกส่งไปยังอีเมล ${maskEmail(found.email)}`,
      'info'
    );

    return {
      success: true,
      email: found.email,
      maskedEmail: maskEmail(found.email),
      otp
    };
  };

  const verifyMemberPinResetOtpAndSetPin = (phone, otp, newPin) => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const cleanOtp = String(otp).trim();
    const cleanPin = String(newPin).trim().replace(/[^0-9]/g, '');

    if (cleanPin.length !== 4) {
      return { success: false, error: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลัก' };
    }

    const storedOtpObj = activeOtps[`member_${cleanPhone}`];
    if (!storedOtpObj || storedOtpObj.otp !== cleanOtp) {
      return { success: false, error: 'รหัส OTP ไม่ถูกต้อง กรุณาตรวจสอบอีเมลอีกครั้ง' };
    }
    if (Date.now() > storedOtpObj.expiresAt) {
      return { success: false, error: 'รหัส OTP หมดอายุแล้ว กรุณากดส่งรหัสใหม่อีกครั้ง' };
    }

    setMembers((prev) =>
      prev.map((m) => (m.phone === cleanPhone ? { ...m, pin: cleanPin } : m))
    );

    if (currentCustomerMember && currentCustomerMember.phone === cleanPhone) {
      setCurrentCustomerMember({ ...currentCustomerMember, pin: cleanPin });
    }

    setActiveOtps((prev) => {
      const copy = { ...prev };
      delete copy[`member_${cleanPhone}`];
      try {
        localStorage.setItem('neon_boba_active_otps', JSON.stringify(copy));
      } catch {}
      return copy;
    });

    sound.cashRegister();
    triggerNotification('เปลี่ยนรหัส PIN สำเร็จ!', 'คุณสามารถเข้าสู่ระบบด้วยรหัส PIN ใหม่ได้ทันที', 'success');
    return { success: true };
  };

  const requestCustomerPinReset = ({ name, phone, email = '', reason = '', type = 'customer' }) => {
    const cleanPhone = phone.trim().replace(/[^0-9]/g, '');
    const newReq = {
      id: `REQ-${Math.floor(100 + Math.random() * 900)}`,
      name: name.trim() || `ลูกค้า ${cleanPhone}`,
      phone: cleanPhone,
      email: email.trim(),
      reason: reason.trim() || 'ลืมรหัส PIN และเข้าถึงอีเมลไม่ได้',
      type,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    setCustomerResetRequests((prev) => [newReq, ...prev]);
    sound.tap();
    triggerNotification('ส่งคำขอรีเซ็ตแล้ว', 'ระบบส่งคำขอไปยังผู้จัดการร้านแล้ว กรุณาแจ้งพนักงานเพื่อรับ PIN ใหม่', 'info');
    return { success: true, request: newReq };
  };

  const resolveCustomerPinReset = (requestId, newPin = '1234') => {
    const cleanPin = String(newPin).trim().replace(/[^0-9]/g, '');
    if (cleanPin.length !== 4) {
      return { success: false, error: 'PIN ต้องเป็นตัวเลข 4 หลัก' };
    }

    let targetPhone = null;
    let targetType = 'customer';

    setCustomerResetRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          targetPhone = req.phone;
          targetType = req.type;
          return {
            ...req,
            status: 'resolved',
            assignedPin: cleanPin,
            resolvedAt: new Date().toISOString()
          };
        }
        return req;
      })
    );

    if (targetType === 'customer' && targetPhone) {
      setMembers((prev) =>
        prev.map((m) => (m.phone === targetPhone ? { ...m, pin: cleanPin } : m))
      );
    } else if (targetType === 'staff' && targetPhone) {
      setStoreStaff((prev) =>
        prev.map((s) => (s.phone === targetPhone || s.username === targetPhone ? { ...s, password: cleanPin } : s))
      );
    }

    sound.cashRegister();
    triggerNotification('รีเซ็ตรหัส PIN สำเร็จ', `ตั้ง PIN ใหม่เป็น ${cleanPin} ให้สมาชิกเรียบร้อยแล้ว`, 'success');
    return { success: true, assignedPin: cleanPin };
  };

  const requestStoreAdminPasswordReset = ({
    storeId,
    storeName,
    ownerKey,
    adminUser,
    adminEmail,
    contactPhone,
    reason
  }) => {
    const newReq = {
      id: `SAR-${Math.floor(100 + Math.random() * 900)}`,
      storeId: storeId || currentStore?.storeId || 'STORE-LITE-01',
      storeName: storeName || currentStore?.storeName || 'ร้านค้า',
      ownerKey: ownerKey || currentStore?.ownerKey || '',
      adminUser: adminUser || currentStore?.adminUser || 'admin',
      adminEmail: adminEmail || currentStore?.adminEmail || '',
      contactPhone: contactPhone || currentStore?.phone || '',
      reason: reason.trim() || 'ลืมรหัสผ่าน Admin และเข้าถึงอีเมลเดิมไม่ได้',
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    setStoreAdminResetRequests((prev) => [newReq, ...prev]);
    sound.tap();
    triggerNotification(
      'ส่งคำขอรีเซ็ตรหัสแอดมินแล้ว',
      'คำขอถูกส่งไปยังผู้ดูแลระบบใหญ่ที่ licensapp.web.app เรียบร้อยแล้ว',
      'info'
    );
    return { success: true, request: newReq };
  };

  const resolveStoreAdminPasswordReset = (requestId, newAdminPass = 'admin1234') => {
    const cleanPass = newAdminPass.trim();
    let targetStoreId = null;

    setStoreAdminResetRequests((prev) =>
      prev.map((req) => {
        if (req.id === requestId) {
          targetStoreId = req.storeId;
          return {
            ...req,
            status: 'resolved',
            assignedPass: cleanPass,
            resolvedAt: new Date().toISOString()
          };
        }
        return req;
      })
    );

    try {
      const db = getResaleDatabase();
      const updatedDb = db.map((s) => {
        if (s.storeId === targetStoreId) {
          return { ...s, adminPass: cleanPass };
        }
        return s;
      });
      localStorage.setItem('neon_boba_resale_database_v2', JSON.stringify(updatedDb));
    } catch {}

    if (currentStore?.storeId === targetStoreId) {
      updateAdminCredentials(currentStore.adminUser || 'admin', cleanPass);
    }

    sound.cashRegister();
    triggerNotification('รีเซ็ตรหัสผ่านแอดมินร้านสำเร็จ!', `รหัสผ่านใหม่คือ ${cleanPass}`, 'success');
    return { success: true, assignedPass: cleanPass };
  };

  const addRewardToMember = (phone, spentAmount, cupsCount) => {
    if (!phone) return;
    setMembers((prev) =>
      prev.map((mem) => {
        if (mem.phone === phone.trim()) {
          const addedPoints = Math.floor(spentAmount / 10);
          const newTotalStamps = mem.stamps + cupsCount;
          const newVouchers = mem.freeCupVouchers + Math.floor(newTotalStamps / 10);
          const remainingStamps = newTotalStamps % 10;
          const updated = {
            ...mem,
            points: mem.points + addedPoints,
            stamps: remainingStamps,
            freeCupVouchers: newVouchers,
            totalSpent: mem.totalSpent + spentAmount
          };
          if (currentCustomerMember && currentCustomerMember.phone === mem.phone) {
            setCurrentCustomerMember(updated);
          }
          return updated;
        }
        return mem;
      })
    );
  };

  const addMemberPoints = (phone, pointsEarned, spentAmount = 0) => {
    if (!phone) return;
    const cleanPhone = phone.trim();
    setMembers((prev) => {
      const idx = prev.findIndex((m) => m.phone === cleanPhone);
      if (idx > -1) {
        const copy = [...prev];
        const mem = copy[idx];
        copy[idx] = {
          ...mem,
          points: (mem.points || 0) + pointsEarned,
          totalSpent: (mem.totalSpent || 0) + spentAmount
        };
        if (currentCustomerMember && currentCustomerMember.phone === cleanPhone) {
          setCurrentCustomerMember(copy[idx]);
        }
        return copy;
      } else {
        const newMem = {
          id: `MEM-${Math.floor(1000 + Math.random() * 9000)}`,
          name: `ลูกค้า ${cleanPhone.slice(-4)}`,
          phone: cleanPhone,
          tier: 'Member',
          points: pointsEarned,
          stamps: 0,
          freeCupVouchers: 0,
          totalSpent: spentAmount,
          joinDate: new Date().toISOString().split('T')[0]
        };
        return [newMem, ...prev];
      }
    });
  };

  // 11. Orders & Two-Way Messaging State
  const [orders, setOrders] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_all_orders_v2');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(orders));
    } catch {}
  }, [orders]);

  const [chatMessages, setChatMessages] = useState(() => {
    try {
      const raw = localStorage.getItem('neon_boba_chat_v2');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('neon_boba_chat_v2', JSON.stringify(chatMessages));
    } catch {}
  }, [chatMessages]);

  useEffect(() => {
    const handleSyncPayload = (evt) => {
      if (!evt || !evt.action) return;
      if (evt.tabId === SESSION_TAB_ID) return;

      const { action, payload } = evt;

      if (action === 'ORDER_CREATED') {
        const incomingOrder = payload;
        setOrders((prev) => {
          const existing = prev.find((o) => o.orderNo === incomingOrder.orderNo);
          if (existing && existing.items && existing.items.length > 0 && existing.slipImage) {
            return prev;
          }
          const updated = [incomingOrder, ...prev.filter((o) => o.orderNo !== incomingOrder.orderNo)];
          try {
            localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
          } catch {}
          return updated;
        });

        if (portalMode !== 'customer') {
          sound.orderArrived();
          setIncomingOrderAlert(incomingOrder);
          setUnreadOrderCount((prev) => prev + 1);
          triggerNotification(
            `🔔 ออเดอร์ใหม่เข้า! (${incomingOrder.queueNo || incomingOrder.orderNo})`,
            `${incomingOrder.customerName || 'ลูกค้า'} สั่งซื้อ ${incomingOrder.items?.length || 1} รายการ - ยอดชำระ ${incomingOrder.totalAmount}฿`,
            'order'
          );
        }
      } else if (action === 'ORDER_STATUS_CHANGED') {
        const { orderNo, status, queueNo, slipVerified } = payload;
        setOrders((prev) => {
          const updated = prev.map((ord) => {
            if (ord.orderNo === orderNo) {
              return {
                ...ord,
                status,
                ...(queueNo ? { queueNo } : {}),
                ...(slipVerified !== undefined ? { slipVerified } : {})
              };
            }
            return ord;
          });
          try {
            localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
          } catch {}
          return updated;
        });

        if (portalMode === 'customer') {
          if (status === 'ready') {
            sound.readyAlert();
            triggerNotification(
              '🎉 เครื่องดื่มพร้อมรับแล้ว!',
              `ออเดอร์ ${orderNo} (${queueNo || ''}) เครื่องดื่มชงเสร็จแล้ว กรุณามารับที่เคาน์เตอร์`,
              'success'
            );
          } else if (status === 'brewing') {
            sound.tap();
            triggerNotification(
              '🍃 บาริสต้ากำลังชงเครื่องดื่ม',
              `ออเดอร์ ${orderNo} กำลังเริ่มจัดทำตามคิว`,
              'info'
            );
          } else if (status === 'completed') {
            sound.cashRegister();
            triggerNotification(
              '✅ ออเดอร์เสร็จสมบูรณ์',
              `ออเดอร์ ${orderNo} ส่งมอบเรียบร้อย ขอบคุณที่ใช้บริการค่ะ`,
              'success'
            );
          }
        }
      } else if (action === 'ORDER_CANCELLED') {
        const { orderNo, reason } = payload;
        setOrders((prev) => {
          const updated = prev.map((ord) => (ord.orderNo === orderNo ? { ...ord, status: 'cancelled', cancelReason: reason } : ord));
          try {
            localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
          } catch {}
          return updated;
        });
        triggerNotification(`ยกเลิกออเดอร์ ${orderNo}`, reason || 'ลูกค้ายกเลิกคำสั่งซื้อ', 'alert');
      } else if (action === 'SLIP_VERIFIED' || action === 'QUEUE_ISSUED') {
        const { orderNo, verified, queueNo, status } = payload;
        setOrders((prev) => {
          const updated = prev.map((ord) => {
            if (ord.orderNo === orderNo) {
              return {
                ...ord,
                slipVerified: verified !== undefined ? verified : true,
                queueNo: queueNo || ord.queueNo,
                status: status || (ord.status === 'pending_payment' ? 'received' : ord.status)
              };
            }
            return ord;
          });
          try {
            localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
          } catch {}
          return updated;
        });
        if (portalMode === 'customer' && (verified || queueNo)) {
          sound.success();
          triggerNotification('ตรวจสอบสลิปสำเร็จ ✅', `ทางร้านยืนยันยอดโอนและออกคิว ${queueNo || ''} เรียบร้อยแล้ว`, 'success');
        }
      } else if (action === 'CALL_QUEUE') {
        const orderInfo = payload;
        if (orderInfo && orderInfo.orderNo) {
          setOrders((prev) => {
            const updated = prev.map((ord) =>
              ord.orderNo === orderInfo.orderNo
                ? { ...ord, status: 'ready', queueNo: orderInfo.queueNo || ord.queueNo }
                : ord
            );
            try {
              localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      } else if (action === 'CHAT_MESSAGE') {
        const msg = payload;
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        sound.chatPing();
        setUnreadChatCount((c) => c + 1);
        triggerNotification(
          msg.sender === 'customer' ? `ข้อความจากลูกค้า (${msg.orderNo})` : 'ข้อความจากทางร้าน',
          msg.text,
          'chat'
        );
      }
    };

    if (broadcastSyncChannel) {
      broadcastSyncChannel.onmessage = (event) => {
        handleSyncPayload(event.data);
        if (typeof window !== 'undefined') {
          try {
            window.dispatchEvent(new CustomEvent('iampos_sync_event', { detail: event.data }));
          } catch (e) {}
        }
      };
    }

    const handleStorageEvent = (e) => {
      if (e.key === 'iampos_sync_ping' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          handleSyncPayload(parsed);
          if (typeof window !== 'undefined') {
            try {
              window.dispatchEvent(new CustomEvent('iampos_sync_event', { detail: parsed }));
            } catch (err) {}
          }
        } catch (err) {}
      } else if (e.key === 'neon_boba_all_orders_v2' && e.newValue) {
        try {
          const newOrders = JSON.parse(e.newValue);
          setOrders(newOrders);
        } catch (err) {}
      } else if (e.key === 'neon_boba_chat_v2' && e.newValue) {
        try {
          const newChats = JSON.parse(e.newValue);
          setChatMessages(newChats);
        } catch (err) {}
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    const pollInterval = setInterval(() => {
      try {
        const raw = localStorage.getItem('neon_boba_all_orders_v2');
        if (raw) {
          const parsed = JSON.parse(raw);
          setOrders((prev) => {
            if (parsed.length !== prev.length) {
              return parsed;
            }
            const hasStatusDiff = parsed.some((p) => {
              const match = prev.find((o) => o.orderNo === p.orderNo);
              return match && match.status !== p.status;
            });
            return hasStatusDiff ? parsed : prev;
          });
        }
      } catch (err) {}
    }, 3500);

    return () => {
      window.removeEventListener('storage', handleStorageEvent);
      clearInterval(pollInterval);
    };
  }, [portalMode]);

  const sendChatMessage = (orderNo, sender, text) => {
    const msg = {
      id: `msg-${Date.now()}`,
      orderNo,
      sender,
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    };
    setChatMessages((prev) => [...prev, msg]);
    broadcastSyncEvent('CHAT_MESSAGE', msg);
    sound.chatPing();
    triggerNotification(
      sender === 'customer' ? `ข้อความจากลูกค้า (ออเดอร์ ${orderNo})` : 'ข้อความจากทางร้าน',
      text.trim(),
      'chat'
    );
  };

  const [notification, setNotification] = useState(null);

  const triggerNotification = (title, message, type = 'info') => {
    setNotification({
      id: Date.now(),
      title,
      message,
      type
    });
    setTimeout(() => {
      setNotification((curr) => (curr && curr.id === curr.id ? null : curr));
    }, 5000);
  };

  // 11.1 Held Orders
  const [heldOrders, setHeldOrders] = useState(() => {
    try {
      const raw = localStorage.getItem('iampos_held_orders_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('iampos_held_orders_v1', JSON.stringify(heldOrders));
    } catch {}
  }, [heldOrders]);

  const holdOrder = ({ cart, customerName = '', note = '', branchId = activeBranchId, staffName = staffAuth.user || 'แคชเชียร์' }) => {
    if (!cart || cart.length === 0) {
      triggerNotification('ไม่สามารถพักบิลได้', 'ยังไม่มีรายการเครื่องดื่มในตะกร้า', 'alert');
      return null;
    }
    const newHold = {
      id: `hold_${Date.now()}`,
      cart,
      customerName: customerName.trim() || `บิลพัก #${heldOrders.length + 1}`,
      note: note.trim(),
      branchId,
      staffName,
      heldAt: new Date().toISOString(),
      displayTime: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
      totalCups: cart.reduce((sum, item) => sum + (item.quantity || 1), 0),
      totalAmount: cart.reduce((sum, item) => sum + (item.totalPrice || 0), 0)
    };
    setHeldOrders((prev) => [newHold, ...prev]);
    sound.tap();
    triggerNotification('พักบิลเรียบร้อย ⏸️', `บันทึก "${newHold.customerName}" (${newHold.totalCups} แก้ว) เรียบร้อย`, 'info');
    return newHold;
  };

  const recallOrder = (holdId) => {
    const target = heldOrders.find((h) => h.id === holdId);
    if (!target) return null;
    setHeldOrders((prev) => prev.filter((h) => h.id !== holdId));
    sound.tap();
    triggerNotification('ดึงบิลกลับมาแล้ว ▶️', `เรียกคืนรายการ "${target.customerName}" เข้าตะกร้า`, 'success');
    return target;
  };

  const deleteHeldOrder = (holdId) => {
    setHeldOrders((prev) => prev.filter((h) => h.id !== holdId));
    sound.tap();
    triggerNotification('ลบบิลที่พักแล้ว', 'นำบิลที่พักออกจากรายการเรียบร้อย', 'alert');
  };

  // 11.2 Cash Float & Drawer Reconciliation
  const [currentShift, setCurrentShift] = useState(() => {
    try {
      const raw = localStorage.getItem('iampos_current_shift_v1');
      if (raw) return JSON.parse(raw);
    } catch {}
    return {
      id: `shift_${Date.now()}`,
      branchId: activeBranchId || 'br-01',
      openedAt: new Date().toISOString(),
      openedBy: 'สมชาย แคชเชียร์',
      openingFloat: 2000,
      cashTransactions: [],
      status: 'open'
    };
  });

  const [shiftHistory, setShiftHistory] = useState(() => {
    try {
      const raw = localStorage.getItem('iampos_shift_history_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('iampos_current_shift_v1', JSON.stringify(currentShift));
    } catch {}
  }, [currentShift]);

  useEffect(() => {
    try {
      localStorage.setItem('iampos_shift_history_v1', JSON.stringify(shiftHistory));
    } catch {}
  }, [shiftHistory]);

  const openNewShift = ({ openingFloat = 2000, branchId = activeBranchId, staffName = staffAuth.user || 'แคชเชียร์' }) => {
    const shift = {
      id: `shift_${Date.now()}`,
      branchId,
      openedAt: new Date().toISOString(),
      openedBy: staffName,
      openingFloat: Number(openingFloat) || 0,
      cashTransactions: [],
      status: 'open'
    };
    setCurrentShift(shift);
    sound.cashRegister();
    triggerNotification('เปิดกะสำเร็จ ☀️', `บันทึกเงินทอนเริ่มต้น ${shift.openingFloat}฿ โดย ${staffName}`, 'success');
    return shift;
  };

  const addCashTransaction = ({ type = 'in', amount = 0, reason = '', staffName = staffAuth.user || 'แคชเชียร์' }) => {
    const num = Number(amount) || 0;
    if (num <= 0) {
      triggerNotification('กรุณาระบุจำนวนเงิน', 'ยอดเงินต้องมากกว่า 0 บาท', 'alert');
      return;
    }
    const tx = {
      id: `tx_${Date.now()}`,
      type,
      amount: num,
      reason: reason.trim() || (type === 'in' ? 'นำเงินสดเข้าเก๊ะ' : 'เบิกเงินสดฉุกเฉิน'),
      timestamp: new Date().toISOString(),
      timeFormatted: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
      staff: staffName
    };
    setCurrentShift((prev) => ({
      ...prev,
      cashTransactions: [...(prev.cashTransactions || []), tx]
    }));
    sound.cashRegister();
    triggerNotification(
      type === 'in' ? 'นำเงินเข้าเก๊ะแล้ว 💵' : 'เบิกเงินออกจากเก๊ะ 💸',
      `${type === 'in' ? '+' : '-'}${num}฿ (${tx.reason})`,
      'info'
    );
  };

  const closeCurrentShift = ({ actualCashCount = 0, note = '', closedBy = staffAuth.user || 'แคชเชียร์' }) => {
    const shiftOrders = orders.filter((o) => {
      if (!currentShift?.openedAt) return true;
      return new Date(o.createdAt).getTime() >= new Date(currentShift.openedAt).getTime();
    });

    const cashSales = shiftOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const promptPaySales = shiftOrders
      .filter((o) => o.paymentMethod === 'promptpay')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const deliverySales = shiftOrders
      .filter((o) => o.orderChannel && o.orderChannel !== 'pos')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    const totalCashIn = (currentShift?.cashTransactions || [])
      .filter((t) => t.type === 'in')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalCashOut = (currentShift?.cashTransactions || [])
      .filter((t) => t.type === 'out')
      .reduce((sum, t) => sum + t.amount, 0);

    const expectedCash = (currentShift?.openingFloat || 0) + cashSales + totalCashIn - totalCashOut;
    const actualCash = Number(actualCashCount) || 0;
    const discrepancy = actualCash - expectedCash;

    const closedRecord = {
      ...currentShift,
      closedAt: new Date().toISOString(),
      closedBy,
      totalOrdersCount: shiftOrders.length,
      totalRevenue: shiftOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0),
      cashSales,
      promptPaySales,
      deliverySales,
      totalCashIn,
      totalCashOut,
      expectedCash,
      actualCash,
      discrepancy,
      status: 'closed',
      note: note.trim()
    };

    setShiftHistory((prev) => [closedRecord, ...prev]);
    setCurrentShift({
      id: `shift_${Date.now()}`,
      branchId: activeBranchId,
      openedAt: new Date().toISOString(),
      openedBy: closedBy,
      openingFloat: actualCash > 0 ? actualCash : 2000,
      cashTransactions: [],
      status: 'open'
    });

    sound.cashRegister();
    triggerNotification(
      'ปิดกะและกระทบยอดเงินสดสำเร็จ 🔒',
      `เงินในเก๊ะที่นับได้ ${actualCash}฿ (${discrepancy === 0 ? 'เงินตรงพอดี ✓' : discrepancy > 0 ? `เงินเกิน +${discrepancy}฿` : `เงินขาด ${discrepancy}฿`})`,
      discrepancy < 0 ? 'alert' : 'success'
    );
    return closedRecord;
  };

  // 11.3 Wastage / Spoilage Tracking
  const [spoilageLogs, setSpoilageLogs] = useState(() => {
    try {
      const raw = localStorage.getItem('iampos_spoilage_logs_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('iampos_spoilage_logs_v1', JSON.stringify(spoilageLogs));
    } catch {}
  }, [spoilageLogs]);

  const addSpoilageLog = ({ items = [], reason = 'หมดอายุ', note = '', recordedBy = staffAuth.user || 'ผู้จัดการ' }) => {
    if (!enforceAdminPermission('บันทึกของเสียสต็อก')) return null;
    if (!items || items.length === 0) {
      triggerNotification('กรุณาเลือกรายการวัตถุดิบ', 'ต้องมีรายการของเสียอย่างน้อย 1 รายการ', 'alert');
      return null;
    }

    const deductions = {};
    let totalCost = 0;

    const loggedItems = items.map((it) => {
      const invItem = inventory.find((i) => i.id === it.inventoryId);
      const qty = Number(it.quantity) || 0;
      const costPerUnit = Number(it.costPerUnit !== undefined ? it.costPerUnit : (invItem?.costPerUnit || 1.0));
      const itemTotalCost = Math.round(qty * costPerUnit * 100) / 100;
      totalCost += itemTotalCost;
      deductions[it.inventoryId] = (deductions[it.inventoryId] || 0) + qty;
      return {
        inventoryId: it.inventoryId,
        name: it.name || invItem?.name || 'วัตถุดิบ',
        quantity: qty,
        unit: it.unit || invItem?.subUnit || 'หน่วย',
        costPerUnit,
        totalCost: itemTotalCost,
        reason: it.reason || reason
      };
    });

    setInventory((prev) =>
      prev.map((inv) => {
        const d = deductions[inv.id] || 0;
        if (d > 0) {
          return {
            ...inv,
            quantity: Math.max(0, Math.round((inv.quantity - d) * 100) / 100)
          };
        }
        return inv;
      })
    );

    const newLog = {
      id: `spoil_${Date.now()}`,
      branchId: activeBranchId,
      branchName: branches.find((b) => b.id === activeBranchId)?.name || 'สาขาหลัก',
      date: new Date().toISOString(),
      displayDate: new Date().toLocaleString('th-TH'),
      items: loggedItems,
      totalCost,
      reason,
      note: note.trim(),
      recordedBy
    };

    setSpoilageLogs((prev) => [newLog, ...prev]);
    sound.alert();
    triggerNotification(
      'บันทึกของเสียเรียบร้อย 🗑️',
      `ตัดสต็อก ${loggedItems.length} รายการ (มูลค่าความเสียหาย ${totalCost}฿)`,
      'alert'
    );
    return newLog;
  };

  const createOrder = (orderData) => {
    if (!allowNegativeStock) {
      for (const item of orderData.items) {
        const check = checkDrinkAvailability(
          { id: item.drinkId, category: item.category },
          item.size,
          item.toppings,
          inventory,
          false,
          customRecipes
        );
        if (!check.available) {
          triggerNotification('ไม่สามารถสั่งซื้อได้', check.missingItem, 'alert');
          return { error: check.missingItem };
        }
      }
    }

    const channelId = orderData.orderChannel || 'pos';
    const deliveryFin = calculateDeliveryFinancials(channelId, orderData.totalAmount, orderData.gpRate);

    const isSelfOrCustomer = portalMode === 'customer' || orderData.isCustomerOrder || orderData.pickupType === 'dine_in' || Boolean(orderData.tableNo);
    const isSlipPending = isSelfOrCustomer && (!orderData.slipVerified || orderData.paymentMethod === 'promptpay');

    const nextQueue = isSlipPending ? null : (orderData.queueNo || `Q-${String(orders.filter(o => o.queueNo).length + 1).padStart(2, '0')}`);

    const newOrder = {
      ...orderData,
      orderNo: orderData.orderNo || `NB-${Math.floor(1000 + Math.random() * 9000)}`,
      queueNo: nextQueue,
      status: isSlipPending ? 'pending_payment' : (orderData.status || 'received'),
      createdAt: new Date().toISOString(),
      displayDate: new Date().toLocaleString('th-TH'),
      branchId: activeBranchId,
      branchName: branches.find((b) => b.id === activeBranchId)?.name || 'สาขาหลัก',
      orderChannel: channelId,
      channelName: deliveryFin.channelName,
      deliveryRef: orderData.deliveryRef || '',
      gpRate: deliveryFin.gpRate,
      gpAmount: deliveryFin.gpAmount,
      netIncome: deliveryFin.netIncome,
      autoPromotions: orderData.autoPromotions || [],
      items: Array.isArray(orderData.items) ? orderData.items.map((it) => ({ ...it })) : [],
      slipImage: orderData.slipImage || null,
      slipVerified: Boolean(orderData.slipVerified),
      tableNo: orderData.tableNo || null,
      pickupType: orderData.pickupType || 'now',
      pickupTimeDisplay: orderData.pickupTimeDisplay || (orderData.pickupType === 'dine_in' ? 'ทานที่ร้าน' : 'รับทันที')
    };

    setOrders((prev) => {
      const updated = [newOrder, ...prev.filter((o) => o.orderNo !== newOrder.orderNo)];
      try {
        localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
      } catch (err) {}
      return updated;
    });

    broadcastSyncEvent('ORDER_CREATED', newOrder);
    sound.orderArrived();
    if (portalMode !== 'customer') {
      setIncomingOrderAlert(newOrder);
      setUnreadOrderCount((prev) => prev + 1);
    }
    if (portalMode === 'customer') {
      if (isSlipPending) {
        triggerNotification(
          'ส่งคำสั่งซื้อเรียบร้อย!',
          'แนบสลิปชำระเงินแล้ว กรุณารอทางร้านตรวจสอบและออกหมายเลขคิว',
          'info'
        );
      } else {
        triggerNotification(
          `สั่งซื้อสำเร็จ! (${newOrder.queueNo})`,
          'ระบบส่งออเดอร์ให้บาริสต้าแล้ว ติดตามสถานะได้ที่แท็บคิว',
          'success'
        );
      }
    } else {
      triggerNotification(
        isSlipPending ? 'ออเดอร์ใหม่รอยืนยันสลิป!' : `ออเดอร์ใหม่เข้า! (${newOrder.queueNo})`,
        `${newOrder.items.length} รายการ - ยอดชำระ ${newOrder.totalAmount}฿`,
        'order'
      );
    }

    deductInventoryForOrder(newOrder.items);

    if (newOrder.customerPhone) {
      addRewardToMember(
        newOrder.customerPhone,
        newOrder.totalAmount,
        newOrder.items.reduce((s, i) => s + i.quantity, 0)
      );
      if (newOrder.pointsEarned) {
        addMemberPoints(newOrder.customerPhone, newOrder.pointsEarned, newOrder.totalAmount);
      }
    }

    return newOrder;
  };

  const getNextQueueNumber = () => {
    const today = new Date().toDateString();
    const todayQueued = orders.filter((o) => o.queueNo && new Date(o.createdAt).toDateString() === today);
    const nextNum = todayQueued.length + 1;
    return `Q-${String(nextNum).padStart(2, '0')}`;
  };

  const verifyOrderSlipAndIssueQueue = (orderNo) => {
    let assignedQueue = null;
    let targetOrder = null;
    setOrders((prev) => {
      const updated = prev.map((ord) => {
        if (ord.orderNo === orderNo) {
          assignedQueue = ord.queueNo || getNextQueueNumber();
          targetOrder = {
            ...ord,
            slipVerified: true,
            queueNo: assignedQueue,
            status: ord.status === 'pending_payment' ? 'received' : ord.status,
            verifiedAt: new Date().toISOString()
          };
          return targetOrder;
        }
        return ord;
      });
      try {
        localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    broadcastSyncEvent('ORDER_STATUS_CHANGED', {
      orderNo,
      status: targetOrder?.status || 'received',
      queueNo: assignedQueue,
      slipVerified: true
    });
    broadcastSyncEvent('SLIP_VERIFIED', {
      orderNo,
      verified: true,
      queueNo: assignedQueue,
      status: targetOrder?.status || 'received'
    });
    broadcastSyncEvent('QUEUE_ISSUED', {
      orderNo,
      queueNo: assignedQueue,
      status: targetOrder?.status || 'received'
    });
    sound.success();
    triggerNotification(
      'ยืนยันสลิปสำเร็จ!',
      `ออเดอร์ ${orderNo} ยืนยันยอดเงินแล้ว ออกหมายเลขคิว ${assignedQueue} เข้าคิวชงเรียบร้อย`,
      'success'
    );
    return assignedQueue;
  };

  const callCustomerQueue = (orderNo, directOrder = null) => {
    let ord = directOrder || orders.find((o) => o.orderNo === orderNo);
    if (!ord) {
      try {
        const raw = localStorage.getItem('neon_boba_all_orders_v2');
        if (raw) {
          ord = JSON.parse(raw).find((o) => o.orderNo === orderNo);
        }
      } catch {}
    }
    if (!ord) return;

    setOrders((prev) => {
      const updated = prev.map((o) =>
        o.orderNo === orderNo
          ? { ...o, calledCount: (o.calledCount || 0) + 1, lastCalledAt: new Date().toISOString() }
          : o
      );
      try {
        localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    const callPayload = {
      orderNo: ord.orderNo,
      queueNo: ord.queueNo || ord.orderNo,
      items: ord.items || [],
      customerName: ord.customerName || '',
      tableNo: ord.tableNo || '',
      customerPhone: ord.customerPhone || '',
      totalAmount: ord.totalAmount || 0,
      timestamp: Date.now()
    };

    broadcastSyncEvent('CALL_QUEUE', callPayload);
    try {
      localStorage.setItem('iampos_latest_called_queue', JSON.stringify(callPayload));
    } catch (e) {}

    triggerFullQueueAlert(callPayload);

    triggerNotification(
      `📢 เรียกคิว ${ord.queueNo || ord.orderNo}!`,
      `ส่งสัญญาณแจ้งเตือนสั่นและเสียงพูดไปยังมือถือลูกค้า (${ord.customerName || 'ทั่วไป'}) เรียบร้อย`,
      'order'
    );
  };

  const updateOrderStatus = (orderNo, nextStatus) => {
    let updatedOrder = null;
    setOrders((prev) => {
      const updated = prev.map((ord) => {
        if (ord.orderNo === orderNo) {
          updatedOrder = { ...ord, status: nextStatus };
          return updatedOrder;
        }
        return ord;
      });
      try {
        localStorage.setItem('neon_boba_all_orders_v2', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    broadcastSyncEvent('ORDER_STATUS_CHANGED', {
      orderNo,
      status: nextStatus,
      queueNo: updatedOrder?.queueNo
    });

    if (nextStatus === 'ready') {
      sound.readyAlert();
      callCustomerQueue(orderNo);
    } else if (nextStatus === 'brewing') {
      sound.tap();
      triggerNotification('บาริสต้ากำลังชงเครื่องดื่ม 🍃', `ออเดอร์ ${orderNo} กำลังเริ่มจัดทำตามคิว`, 'info');
    } else if (nextStatus === 'completed') {
      sound.cashRegister();
    }
  };

  const cancelOrder = (orderNo, reason = 'ลูกค้ายกเลิก') => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.orderNo === orderNo) {
          return { ...ord, status: 'cancelled', cancelReason: reason };
        }
        return ord;
      })
    );
    broadcastSyncEvent('ORDER_CANCELLED', { orderNo, reason });
    sound.tap();
    triggerNotification(`ยกเลิกออเดอร์ ${orderNo}`, reason, 'alert');
  };

  const verifyOrderSlip = (orderNo, verified = true) => {
    setOrders((prev) =>
      prev.map((ord) => (ord.orderNo === orderNo ? { ...ord, slipVerified: verified } : ord))
    );
    broadcastSyncEvent('SLIP_VERIFIED', { orderNo, verified });
    sound.success();
    triggerNotification(
      'ยืนยันสลิปสำเร็จ',
      `ออเดอร์ ${orderNo} ได้รับการตรวจสอบสลิปโอนเงินเรียบร้อยแล้ว`,
      'success'
    );
  };

  // 12. Active View in Shop
  const [activeView, setActiveView] = useState('cashier');

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        t,
        theme,
        setTheme,
        isOnline,
        portalMode,
        setPortalMode,
        selectUserRole,
        resetUserRole,
        currentStore,
        setCurrentStore,
        customerStoreUrl: generateCustomerStoreUrl(currentStore, typeof window !== 'undefined' ? window.location.origin : ''),
        staffAuth,
        loginStaff,
        logoutStaff,
        silentLicenseWarning,
        license,
        isLicenseExpired,
        activateKey,
        isLicenseModalOpen,
        setIsLicenseModalOpen,
        branches,
        activeBranchId,
        setActiveBranchId,
        unlockBranchWithKey,
        addBranchWithKey,
        addBranch,
        updateBranch,
        deleteBranch,
        storePaymentSettings,
        updateStorePaymentSettings,
        getBranchPaymentConfig,
        enforceAdminPermission,
        allowNegativeStock,
        setAllowNegativeStock: handleSetAllowNegativeStock,
        inventory,
        lowStockItems,
        customRecipes,
        updateDrinkRecipe,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        restockInventoryItem,
        isDrinkAvailable,
        menuItems,
        addMenuItem,
        updateMenuItem,
        deleteMenuItem,
        categories,
        addCategory,
        updateCategory,
        deleteCategory,
        adminCredentials,
        updateAdminCredentials,
        storeStaff,
        addStaffUser,
        updateStaffUser,
        deleteStaffUser,
        members,
        currentCustomerMember,
        setCurrentCustomerMember,
        logoutCustomerMember,
        registerMember,
        loginMemberByPhone,
        loginMemberWithPin,
        sendMemberPinResetOtp,
        verifyMemberPinResetOtpAndSetPin,
        customerResetRequests,
        requestCustomerPinReset,
        resolveCustomerPinReset,
        storeAdminResetRequests,
        requestStoreAdminPasswordReset,
        resolveStoreAdminPasswordReset,
        maskEmail,
        addRewardToMember,
        addMemberPoints,
        orders,
        createOrder,
        updateOrderStatus,
        cancelOrder,
        verifyOrderSlip,
        verifyOrderSlipAndIssueQueue,
        callCustomerQueue,
        getNextQueueNumber,
        chatMessages,
        sendChatMessage,
        notification,
        triggerNotification,
        activeView,
        setActiveView,
        customBadges,
        addBadge,
        deleteBadge,
        customSizes,
        addCustomSize,
        updateCustomSize,
        deleteCustomSize,
        customSweetness,
        addCustomSweetness,
        updateCustomSweetness,
        deleteCustomSweetness,
        customIceLevels,
        addCustomIceLevel,
        updateCustomIceLevel,
        deleteCustomIceLevel,
        customToppings,
        addCustomTopping,
        updateCustomTopping,
        deleteCustomTopping,
        membershipTiers,
        addMembershipTier,
        updateMembershipTier,
        deleteMembershipTier,
        promotions,
        addPromotion,
        updatePromotion,
        deletePromotion,
        incomingOrderAlert,
        clearIncomingOrderAlert,
        unreadOrderCount,
        resetUnreadOrderCount,
        unreadChatCount,
        resetUnreadChatCount,
        isDemoBarDismissed,
        dismissDemoBar,
        resetDemoData,
        heldOrders,
        holdOrder,
        recallOrder,
        deleteHeldOrder,
        currentShift,
        shiftHistory,
        openNewShift,
        addCashTransaction,
        closeCurrentShift,
        spoilageLogs,
        addSpoilageLog,
        DELIVERY_CHANNELS,
        calculateDeliveryFinancials,
        evaluateCartPromotions,
        printThermalReceipt,
        printCupStickers,
        printShiftSummaryTicket,
        kickCashDrawer
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

import { syncStoreToMaster, syncStaffAndBranchesToMaster, supabaseMaster, fetchStoresFromMaster } from '../services/supabaseMaster.js';
import React, { useState, useEffect } from 'react';
import {
  Coffee,
  Laptop,
  GitBranch,
  Smartphone,
  Key,
  Plus,
  Edit2,
  Trash2,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
  BarChart3,
  Receipt,
  Users,
  Settings,
  ExternalLink,
  ShieldCheck,
  Search,
  RefreshCw,
  X,
  Database,
  ArrowLeft,
  DollarSign,
  TrendingUp,
  Tag,
  CreditCard,
  QrCode,
  Copy,
  Check,
  Download,
  Store,
  LogOut,
  Sparkles,
  Menu
} from 'lucide-react';
import {
  DEFAULT_LITE_MENU,
  getGasUrl,
  setGasUrl,
  getStoreKey,
  setStoreKey,
  getStoreName,
  setStoreName,
  getSpreadsheetId,
  setSpreadsheetId,
  getDriveImageFolderId,
  setDriveImageFolderId,
  getDriveReceiptFolderId,
  setDriveReceiptFolderId,
  fetchMenuItems,
  saveMenuItem,
  deleteMenuItem,
  uploadImageToDrive,
  verifyDriveFolder,
  fetchMonthlySummary,
  fetchOrdersByMonth,
  fetchAllCustomers,
  testGasConnection,
  isOnline,
  getToppingsLite,
  saveToppingsLite,
  getPaymentConfigLite,
  savePaymentConfigLite,
  THAI_BANKS
} from '../services/googleScriptService';
import { getDeviceId, verifyAndActivateStoreKey, verifyAndActivateStoreLogin, getStoreActivation } from '../data/resale';

export default function LiteOwnerPortal({
  onSwitchToPos,
  onLogout,
  onSwitchStore,
  staffAuth,
  isDemoStore,
  onResetDemo
}) {
  const [activeTab, setActiveTabState] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const urlTab = p.get('tab');
      if (urlTab) return urlTab;
      try {
        const savedTab = sessionStorage.getItem('impos_lite_owner_tab');
        if (savedTab) return savedTab;
      } catch {}
    }
    return 'menu';
  });

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem('impos_lite_owner_tab', tab);
      if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
        const p = new URLSearchParams(window.location.search);
        p.set('tab', tab);
        const newUrl = `${window.location.pathname}?${p.toString()}`;
        window.history.replaceState({}, '', newUrl);
      }
    } catch {}
  };

  // Multi-Device & Sub-Key Quota State
  const [deviceList, setDeviceList] = useState(() => {
    try {
      const db = JSON.parse(localStorage.getItem('neon_boba_resale_database_v2') || '[]');
      const current = db.find(s => s.storeId === staffAuth?.storeId || s.ownerKey === staffAuth?.storeKey);
      return current?.authorizedDevices || [];
    } catch { return []; }
  });
  const [branchList, setBranchList] = useState(() => staffAuth?.branches || [{ id: 'br-01', name: 'สาขาหลัก', maxDevices: 3 }]);
  const [newSubKeyModal, setNewSubKeyModal] = useState(false);
  const [newSubKeyForm, setNewSubKeyForm] = useState({ name: '', role: 'cashier', branchId: 'br-01' });
  const [quotaMax, setQuotaMax] = useState(5);

  // Staff & Branch Assignment State (Sync to LicensApp)
  const [staffList, setStaffList] = useState(() => {
    if (Array.isArray(staffAuth?.fullStore?.staffMembers) && staffAuth.fullStore.staffMembers.length > 0) {
      return staffAuth.fullStore.staffMembers;
    }
    try {
      const raw = localStorage.getItem('iampos_lite_staff_list');
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        id: 'st-01',
        name: 'ผู้จัดการสาขาหลัก',
        username: staffAuth?.fullStore?.adminUser || 'admin',
        password: staffAuth?.fullStore?.adminPass || 'admin1234',
        role: 'manager',
        branchId: 'br-01',
        isActive: true
      },
      {
        id: 'st-02',
        name: 'แคชเชียร์หน้าร้าน',
        username: 'cashier',
        password: '1234',
        role: 'cashier',
        branchId: 'br-01',
        isActive: true
      }
    ];
  });
  const [editingStaff, setEditingStaff] = useState(null);
  const [isSavingStaff, setIsSavingStaff] = useState(false);

  const [isMenuDrawerOpen, setIsMenuDrawerOpen] = useState(false);

  // Payment Config State
  const [paymentConfig, setPaymentConfig] = useState(() => getPaymentConfigLite());
  const [isCopiedAcc, setIsCopiedAcc] = useState(false);

  // Store & Settings State
  const effectiveStoreName = staffAuth?.storeName || staffAuth?.fullStore?.storeName || storeName;
  const [storeName, setStoreNameState] = useState(() => staffAuth?.storeName || staffAuth?.fullStore?.storeName || getStoreName());

  useEffect(() => {
    if (staffAuth?.storeName && staffAuth.storeName !== storeName) {
      setStoreNameState(staffAuth.storeName);
      setStoreName(staffAuth.storeName);
    }
  }, [staffAuth?.storeName]);
  const [storeKey, setStoreKeyState] = useState(() => getStoreKey());
  const [gasUrl, setGasUrlState] = useState(() => getGasUrl());
  const [spreadsheetId, setSpreadsheetIdState] = useState(() => getSpreadsheetId());
  const [driveImageFolderId, setDriveImageFolderIdState] = useState(() => getDriveImageFolderId());
  const [driveReceiptFolderId, setDriveReceiptFolderIdState] = useState(() => getDriveReceiptFolderId());
  const [promptPayPhone, setPromptPayPhone] = useState(() => localStorage.getItem('iampos_lite_promptpay') || '0812345678');

  // Menu State
  const [menuItems, setMenuItems] = useState([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuFilterCat, setMenuFilterCat] = useState('all');
  const [editingItem, setEditingItem] = useState(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [isSavingMenu, setIsSavingMenu] = useState(false);

  // Toppings & Customization Management State
  const [toppingsList, setToppingsList] = useState(getToppingsLite);
  const [editingTopping, setEditingTopping] = useState(null);

  // Sales & Analytics State
  const [monthlySummaries, setMonthlySummaries] = useState([]);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);

  // Orders State
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [ordersList, setOrdersList] = useState([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);

  // Customers State
  const [customersList, setCustomersList] = useState([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');

  // Drive Folder Testing State
  const [folderCheckResult, setFolderCheckResult] = useState(null);
  const [isCheckingFolder, setIsCheckingFolder] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState(null);
  const [isTestingConn, setIsTestingConn] = useState(false);

  const [notification, setNotification] = useState('');

  const notify = (msg) => {
    setNotification(msg);
    setTimeout(() => setNotification(''), 4500);
  };

  const resolveActiveLicenseKey = () => {
    return (
      storeKey ||
      staffAuth?.storeKey ||
      staffAuth?.fullStore?.ownerKey ||
      getStoreKey() ||
      ''
    ).trim();
  };

  const persistAndSyncStaffAndBranches = async (nextStaff, nextBranches = branchList) => {
    setIsSavingStaff(true);
    try {
      try {
        localStorage.setItem('iampos_lite_staff_list', JSON.stringify(nextStaff));
      } catch {}

      const activeKey = resolveActiveLicenseKey();
      if (activeKey) {
        const res = await syncStaffAndBranchesToMaster(activeKey, nextStaff, nextBranches);
        if (!res.success) {
          notify(`บันทึกในเครื่องแล้ว แต่ซิงค์ไป LicensApp ไม่สำเร็จ: ${res.error}`);
          return;
        }
      }
      notify('บันทึกข้อมูลและซิงค์ไป LicensApp เรียบร้อยแล้ว');
    } finally {
      setIsSavingStaff(false);
    }
  };

  const handleSaveStaffMember = async (e) => {
    if (e) e.preventDefault();
    if (!editingStaff?.name?.trim() || !editingStaff?.username?.trim() || !editingStaff?.password?.trim()) {
      alert('กรุณากรอกชื่อพนักงาน Username และ Password ให้ครบถ้วน');
      return;
    }

    const cleanName = editingStaff.name.trim();
    const cleanUser = editingStaff.username.trim();
    const cleanPass = editingStaff.password.trim();
    const targetBranch = editingStaff.branchId || branchList[0]?.id || 'br-01';
    const targetRole = editingStaff.role || 'cashier';

    let updated;
    if (editingStaff.id) {
      updated = staffList.map((st) =>
        st.id === editingStaff.id
          ? {
              ...st,
              name: cleanName,
              username: cleanUser,
              password: cleanPass,
              role: targetRole,
              branchId: targetBranch,
              isActive: editingStaff.isActive !== false
            }
          : st
      );
    } else {
      updated = [
        ...staffList,
        {
          id: `st_${Date.now()}`,
          name: cleanName,
          username: cleanUser,
          password: cleanPass,
          role: targetRole,
          branchId: targetBranch,
          isActive: editingStaff.isActive !== false
        }
      ];
    }

    setStaffList(updated);
    setEditingStaff(null);
    await persistAndSyncStaffAndBranches(updated, branchList);
  };

  const handleDeleteStaffMember = async (staffId, staffName) => {
    if (!window.confirm(`ต้องการลบพนักงาน "${staffName}" ใช่หรือไม่?`)) return;
    const updated = staffList.filter((st) => st.id !== staffId);
    setStaffList(updated);
    await persistAndSyncStaffAndBranches(updated, branchList);
  };

  // Initial Load & Realtime Sync with LicensApp
  useEffect(() => {
    loadMenu();
    loadSummaries();

    const refreshStoreData = async () => {
      try {
        const remote = await fetchStoresFromMaster(
          staffAuth?.storeKey || staffAuth?.fullStore?.ownerKey || staffAuth?.storeId
        );
        if (remote && (staffAuth?.storeId || staffAuth?.storeKey)) {
          const current = remote.find(
            s => s.storeId === staffAuth?.storeId || s.ownerKey === staffAuth?.storeKey
          );
          if (current) {
            if (current.branches && current.branches.length > 0) {
              setBranchList(current.branches);
            }
            if (current.authorizedDevices) {
              setDeviceList(current.authorizedDevices);
            }
            if (current.maxDevices) {
              setQuotaMax(current.maxDevices);
            }
            if (Array.isArray(current.staffMembers) && current.staffMembers.length > 0) {
              setStaffList(current.staffMembers);
            }
          }
        }
      } catch {}
    };

    refreshStoreData();

    let channel = null;
    let pollInterval = null;

    if (supabaseMaster) {
      channel = supabaseMaster
        .channel(`lite_owner_realtime_${staffAuth?.storeId || 'store'}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'store_licenses' }, () => {
          refreshStoreData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'authorized_devices' }, () => {
          refreshStoreData();
        })
        .subscribe();

      pollInterval = setInterval(refreshStoreData, 3000);
    }

    return () => {
      if (channel && supabaseMaster) {
        supabaseMaster.removeChannel(channel);
      }
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [staffAuth?.storeId, staffAuth?.storeKey]);

  const loadMenu = async () => {
    try {
      const res = await fetchMenuItems();
      setMenuItems(res.items || DEFAULT_LITE_MENU);
    } catch {
      setMenuItems(DEFAULT_LITE_MENU);
    }
  };

  const loadSummaries = async () => {
    setIsLoadingSummary(true);
    try {
      const res = await fetchMonthlySummary();
      if (res.success) setMonthlySummaries(res.summaries || []);
    } finally {
      setIsLoadingSummary(false);
    }
  };

  const loadOrders = async (monthKey) => {
    setIsLoadingOrders(true);
    try {
      const res = await fetchOrdersByMonth(monthKey || selectedMonth);
      if (res.success) setOrdersList(res.orders || []);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  const loadCustomers = async () => {
    setIsLoadingCustomers(true);
    try {
      const list = await fetchAllCustomers();
      setCustomersList(list || []);
    } finally {
      setIsLoadingCustomers(false);
    }
  };

  const handleSaveDrink = async (e) => {
    if (e) e.preventDefault();
    if (!editingItem || !editingItem.name.trim()) {
      alert('กรุณาระบุชื่อเมนู');
      return;
    }

    setIsSavingMenu(true);
    try {
      const numPrice = Number(editingItem.price || 0);

      let finalServingTypes = editingItem.servingTypes || ['hot', 'iced', 'frappe'];
      const preset = editingItem.servingPreset || 'all';
      if (preset === 'all') finalServingTypes = ['hot', 'iced', 'frappe'];
      else if (preset === 'iced_frappe') finalServingTypes = ['iced', 'frappe'];
      else if (preset === 'iced_only') finalServingTypes = ['iced'];
      else if (preset === 'hot_only') finalServingTypes = ['hot'];
      else if (preset === 'frappe_only') finalServingTypes = ['frappe'];
      else if (preset === 'other') finalServingTypes = ['other'];

      const sizeOpt = editingItem.sizeOption || (editingItem.allowSizes === false ? 'single' : (editingItem.priceS !== undefined ? 'sml' : 'ml'));
      const isSizesAllowed = sizeOpt !== 'single' && sizeOpt !== 'none';

      const itemToSave = {
        ...editingItem,
        id: editingItem.id || `m_${Date.now()}`,
        name: editingItem.name.trim(),
        price: numPrice,
        priceS: (sizeOpt === 'sml' && editingItem.priceS !== '') ? Number(editingItem.priceS !== undefined ? editingItem.priceS : (numPrice > 10 ? numPrice - 10 : numPrice)) : undefined,
        priceL: ((sizeOpt === 'sml' || sizeOpt === 'ml') && editingItem.priceL !== '') ? Number(editingItem.priceL !== undefined ? editingItem.priceL : numPrice + 10) : undefined,

        priceHot: editingItem.priceHot !== undefined && editingItem.priceHot !== '' ? Number(editingItem.priceHot) : undefined,
        priceHotS: editingItem.priceHotS !== undefined && editingItem.priceHotS !== '' ? Number(editingItem.priceHotS) : undefined,
        priceHotL: editingItem.priceHotL !== undefined && editingItem.priceHotL !== '' ? Number(editingItem.priceHotL) : undefined,

        priceIced: editingItem.priceIced !== undefined && editingItem.priceIced !== '' ? Number(editingItem.priceIced) : undefined,
        priceIcedS: editingItem.priceIcedS !== undefined && editingItem.priceIcedS !== '' ? Number(editingItem.priceIcedS) : undefined,
        priceIcedL: editingItem.priceIcedL !== undefined && editingItem.priceIcedL !== '' ? Number(editingItem.priceIcedL) : undefined,

        priceFrappe: editingItem.priceFrappe !== undefined && editingItem.priceFrappe !== '' ? Number(editingItem.priceFrappe) : undefined,
        priceFrappeS: editingItem.priceFrappeS !== undefined && editingItem.priceFrappeS !== '' ? Number(editingItem.priceFrappeS) : undefined,
        priceFrappeL: editingItem.priceFrappeL !== undefined && editingItem.priceFrappeL !== '' ? Number(editingItem.priceFrappeL) : undefined,

        servingPreset: preset,
        servingTypes: finalServingTypes,
        defaultServingType: finalServingTypes.includes(editingItem.defaultServingType) ? editingItem.defaultServingType : (finalServingTypes[0] || 'iced'),
        frappeAddon: Number(editingItem.frappeAddon !== undefined ? editingItem.frappeAddon : 10),

        sizeOption: sizeOpt,
        allowSizes: isSizesAllowed,

        sweetnessOption: editingItem.sweetnessOption || (editingItem.allowSweetness === false ? 'none' : 'custom'),
        allowSweetness: editingItem.sweetnessOption !== 'none',

        allowIce: finalServingTypes.includes('iced') && editingItem.allowIce !== false,

        toppingsOption: editingItem.toppingsOption || (editingItem.allowToppings === false ? 'none' : (Array.isArray(editingItem.allowedToppingIds) && editingItem.allowedToppingIds.length > 0 ? 'custom' : 'all')),
        allowedToppingIds: editingItem.toppingsOption === 'custom' ? (editingItem.allowedToppingIds || []) : [],
        allowToppings: editingItem.toppingsOption !== 'none'
      };

      const res = await saveMenuItem(itemToSave);
      if (res.success) {
        notify(`บันทึกเมนู "${itemToSave.name}" เรียบร้อยแล้ว`);
        setEditingItem(null);
        loadMenu();
      } else {
        alert('เกิดข้อผิดพลาด: ' + res.message);
      }
    } finally {
      setIsSavingMenu(false);
    }
  };

  const handleDeleteDrink = async (itemId, itemName) => {
    if (!confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบเมนู "${itemName}"?`)) return;
    try {
      const res = await deleteMenuItem(itemId);
      if (res.success) {
        notify(`ลบเมนู "${itemName}" สำเร็จ`);
        loadMenu();
      } else {
        alert('ลบไม่สำเร็จ: ' + res.message);
      }
    } catch (err) {
      alert('เกิดข้อผิดพลาด: ' + err.message);
    }
  };

  const handleSaveTopping = (e) => {
    if (e) e.preventDefault();
    if (!editingTopping || !editingTopping.name?.trim()) {
      alert('กรุณาระบุชื่อท็อปปิ้ง');
      return;
    }
    const cleanPrice = Math.max(0, Number(editingTopping.price || 0));
    let updated;
    if (editingTopping.id) {
      updated = toppingsList.map((t) =>
        t.id === editingTopping.id
          ? { ...editingTopping, name: editingTopping.name.trim(), price: cleanPrice }
          : t
      );
    } else {
      const newTop = {
        id: `t_${Date.now()}`,
        name: editingTopping.name.trim(),
        price: cleanPrice,
        isActive: editingTopping.isActive !== false
      };
      updated = [...toppingsList, newTop];
    }
    setToppingsList(updated);
    saveToppingsLite(updated);
    setEditingTopping(null);
    notify(`บันทึกท็อปปิ้ง "${editingTopping.name}" (${cleanPrice}฿) เรียบร้อยแล้ว`);
  };

  const handleDeleteTopping = (toppingId, toppingName) => {
    if (!confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบท็อปปิ้ง "${toppingName}"?`)) return;
    const updated = toppingsList.filter((t) => t.id !== toppingId);
    setToppingsList(updated);
    saveToppingsLite(updated);
    notify(`ลบท็อปปิ้ง "${toppingName}" เรียบร้อยแล้ว`);
  };

  const handleToggleToppingActive = (toppingId) => {
    const updated = toppingsList.map((t) =>
      t.id === toppingId ? { ...t, isActive: t.isActive === false ? true : false } : t
    );
    setToppingsList(updated);
    saveToppingsLite(updated);
  };

  const handleSavePaymentConfig = (e) => {
    if (e) e.preventDefault();
    savePaymentConfigLite(paymentConfig);
    notify('บันทึกข้อมูลบัญชีธนาคารและพร้อมเพย์เรียบร้อยแล้ว');
  };

  const handleDriveImageUpload = async (file) => {
    if (!file) return;
    if (!driveImageFolderId) {
      alert('กรุณาระบุ Google Drive Image Folder ID ในแท็บ "ตั้งค่าระบบ" ก่อนอัปโหลด');
      return;
    }

    setIsUploadingImage(true);
    setUploadError('');
    try {
      const res = await uploadImageToDrive(file, `${editingItem?.name || 'drink'}_${Date.now()}.jpg`);
      if (res.success && res.imageUrl) {
        setEditingItem((prev) => ({
          ...prev,
          imageUrl: res.imageUrl,
          driveFileUrl: res.fileUrl
        }));
        notify('อัปโหลดรูปภาพเข้า Google Drive สำเร็จ!');
      } else {
        let msg = res.message || 'อัปโหลดไม่สำเร็จ';
        if (msg.toLowerCase().includes('unknown post action')) {
          msg = 'Google Apps Script ของคุณยังเป็นเวอร์ชันเก่า (ยังไม่มีฟังก์ชัน Drive Upload) -> กรุณานำโค้ดล่าสุดจากไฟล์ backend/GoogleAppsScript_Database.gs ไปวางใน Apps Script แล้วกด Deploy -> New version (สร้างการทำให้ใช้งานได้ใหม่)';
        }
        setUploadError(msg);
      }
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleVerifyFolder = async (folderId, type) => {
    if (!folderId) {
      alert('กรุณาระบุ Folder ID');
      return;
    }
    setIsCheckingFolder(true);
    setFolderCheckResult(null);
    try {
      const res = await verifyDriveFolder(folderId);
      setFolderCheckResult({ ...res, type });
    } catch (err) {
      setFolderCheckResult({ success: false, message: err.message, type });
    } finally {
      setIsCheckingFolder(false);
    }
  };

  const handleSaveSettings = () => {
    setGasUrl(gasUrl);
    setGasUrlState(gasUrl);

    setStoreKey(storeKey);
    setStoreKeyState(storeKey);

    setStoreName(storeName);
    setStoreNameState(storeName);

    setSpreadsheetId(spreadsheetId);
    setSpreadsheetIdState(spreadsheetId);

    setDriveImageFolderId(driveImageFolderId);
    setDriveImageFolderIdState(driveImageFolderId);

    setDriveReceiptFolderId(driveReceiptFolderId);
    setDriveReceiptFolderIdState(driveReceiptFolderId);

    localStorage.setItem('iampos_lite_promptpay', promptPayPhone);

    if (storeKey) {
      verifyAndActivateStoreKey(storeKey, 'IAM POS Lite Backoffice');
    }

    notify('บันทึกการตั้งค่าระบบและ Google Drive เรียบร้อยแล้ว');
  };

  const openEditDrinkModal = (item) => {
    let sp = item.servingPreset || 'all';
    if (!item.servingPreset && Array.isArray(item.servingTypes)) {
      const types = item.servingTypes;
      if (types.includes('hot') && types.includes('iced') && types.includes('frappe')) sp = 'all';
      else if (types.includes('iced') && types.includes('frappe')) sp = 'iced_frappe';
      else if (types.length === 1 && types[0] === 'iced') sp = 'iced_only';
      else if (types.length === 1 && types[0] === 'hot') sp = 'hot_only';
      else if (types.length === 1 && types[0] === 'frappe') sp = 'frappe_only';
      else if (types.length === 1 && types[0] === 'other') sp = 'other';
      else sp = 'custom';
    } else if (item.category === 'bakery' || item.category === 'snack' || item.category === 'dessert') {
      sp = 'other';
    }

    setEditingItem({
      ...item,
      servingPreset: sp,
      servingTypes: Array.isArray(item.servingTypes) ? item.servingTypes : (sp === 'other' ? ['other'] : ['hot', 'iced', 'frappe']),
      defaultServingType: item.defaultServingType || 'iced',
      frappeAddon: item.frappeAddon !== undefined ? item.frappeAddon : 10,
      sizeOption: item.sizeOption || (item.allowSizes === false ? 'single' : (item.priceS !== undefined ? 'sml' : 'ml')),
      sweetnessOption: item.sweetnessOption || (item.allowSweetness === false ? 'none' : 'custom'),
      toppingsOption: item.toppingsOption || (item.allowToppings === false ? 'none' : (Array.isArray(item.allowedToppingIds) && item.allowedToppingIds.length > 0 ? 'custom' : 'all')),
      allowedToppingIds: Array.isArray(item.allowedToppingIds) ? item.allowedToppingIds : []
    });
  };

  const filteredMenu = menuItems.filter((item) => {
    const matchCat = menuFilterCat === 'all' || item.category === menuFilterCat;
    const matchSearch =
      !menuSearch.trim() ||
      item.name.toLowerCase().includes(menuSearch.toLowerCase()) ||
      (item.nameEn && item.nameEn.toLowerCase().includes(menuSearch.toLowerCase()));
    return matchCat && matchSearch;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-auto antialiased">
      {isDemoStore ? (
        <div className="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 border-b border-purple-800/50 px-3 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2 text-purple-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              DEMO TRIAL
            </span>
            <span>
              <strong>โหมดร้านค้าทดสอบ Demo:</strong> การเปลี่ยนแปลงในหน้านี้จะถูกคืนค่าเดิมอัตโนมัติทุกวันหลัง 00:00 น. (เที่ยงคืน)
            </span>
          </div>
          {onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center gap-1 active:scale-95 transition cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>คืนค่าเริ่มต้น Demo ตอนนี้</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-emerald-950/80 border-b border-emerald-800/40 px-3 sm:px-6 py-1.5 text-[11px] flex items-center justify-between gap-2 text-emerald-300 shrink-0">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>✓ ร้านค้าลิขสิทธิ์ทางการ ({staffAuth?.storeName || staffAuth?.fullStore?.storeName || storeName}) - เพิ่ม ลบ แก้ไข เมนูและข้อมูลได้อย่างอิสระและถาวร</span>
          </div>
        </div>
      )}

      <header className="bg-slate-900 border-b border-slate-800 px-3 py-2.5 sm:px-6 sm:py-3.5 sticky top-0 z-40 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMenuDrawerOpen(!isMenuDrawerOpen)}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700/60 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer active:scale-95 shadow-xs"
              title="เปิดเมนูการจัดการ"
              aria-label="Toggle menu"
            >
              {isMenuDrawerOpen ? <X className="w-5 h-5 text-rose-400" /> : <Menu className="w-5 h-5" />}
              <span className="hidden sm:inline text-slate-200">เมนูหลัก</span>
            </button>

            <button
              type="button"
              onClick={onSwitchToPos}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition flex items-center gap-1 text-xs font-semibold shrink-0 cursor-pointer"
              title="กลับไปหน้าขาย POS"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">หน้าร้าน POS</span>
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="p-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/50 text-rose-300 transition flex items-center gap-1 text-xs font-semibold shrink-0 cursor-pointer"
                title="ออกจากระบบ"
              >
                <LogOut className="w-4 h-4 text-rose-400" />
                <span className="hidden sm:inline">ออก</span>
              </button>
            )}
            <div className="h-5 w-px bg-slate-800 hidden sm:block"></div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5">
                <span>หลังร้าน (Owner Portal)</span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-full border border-amber-500/30">
                  Lite
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 truncate max-w-[150px] sm:max-w-xs">{staffAuth?.storeName || staffAuth?.fullStore?.storeName || storeName} • Google Sheets</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {[
              { id: 'menu', label: 'จัดการเมนู', icon: Coffee },
              { id: 'toppings', label: 'ท็อปปิ้ง & ปรับแต่ง', icon: Tag },
              { id: 'payments', label: 'บัญชี & พร้อมเพย์', icon: CreditCard },
              { id: 'sales', label: 'สรุปยอดขาย', icon: BarChart3 },
              { id: 'orders', label: 'ประวัติบิล', icon: Receipt },
              { id: 'customers', label: 'สมาชิก & แต้ม', icon: Users },
              { id: 'devices', label: 'จัดการอุปกรณ์ & พนักงาน', icon: Laptop },
              { id: 'settings', label: 'ตั้งค่า & Drive', icon: Settings }
            ]
              .filter((t) => t.id === activeTab)
              .map((cur) => {
                const CurIcon = cur.icon;
                return (
                  <button
                    key={cur.id}
                    type="button"
                    onClick={() => setIsMenuDrawerOpen(true)}
                    className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-500/25 transition cursor-pointer"
                    title="คลิกเพื่อสลับเมนู"
                  >
                    <CurIcon className="w-3.5 h-3.5" />
                    <span>{cur.label}</span>
                  </button>
                );
              })}
          </div>
        </div>

        {notification && (
          <div className="mt-2 text-center text-xs py-1.5 px-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-xl max-w-md mx-auto animate-fade-in flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{notification}</span>
          </div>
        )}
      </header>

      {isMenuDrawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMenuDrawerOpen(false)}
          />

          <div className="relative w-full max-w-xs sm:max-w-sm bg-slate-900 border-r border-slate-800 shadow-2xl flex flex-col h-full z-10 animate-fade-in">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Coffee className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white leading-tight">เมนูจัดการระบบ</h2>
                  <p className="text-[11px] text-slate-400">{storeName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMenuDrawerOpen(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
                title="ปิดเมนู"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                หมวดหมู่การจัดการ
              </div>
              {[
                { id: 'menu', label: 'จัดการเมนูเครื่องดื่ม', desc: 'เพิ่ม ลบ แก้ไข ราคาและรูปภาพ', icon: Coffee },
                { id: 'toppings', label: 'ท็อปปิ้ง & ตัวเลือกปรับแต่ง', desc: 'ระดับความหวาน และท็อปปิ้งเสริม', icon: Tag },
                { id: 'payments', label: 'บัญชีธนาคาร & พร้อมเพย์', desc: 'ตั้งค่า QR รับเงินและเลขบัญชี', icon: CreditCard },
                { id: 'sales', label: 'สรุปยอดขาย & สถิติ', desc: 'กราฟวิเคราะห์ รายได้ และสินค้าขายดี', icon: BarChart3 },
                { id: 'orders', label: 'ประวัติบิลการขาย', desc: 'ตรวจสอบและพิมพ์ใบเสร็จย้อนหลัง', icon: Receipt },
                { id: 'customers', label: 'สมาชิกร้าน & แต้มสะสม', desc: 'ฐานข้อมูลลูกค้าและประวัติการแลกแต้ม', icon: Users },
                { id: 'devices', label: 'จัดการเครื่อง, พนักงาน & คีย์ย่อย', desc: 'User/Pass พนักงาน, สิทธิ์สาขา, Sub-Key & ย้ายเครื่อง', icon: Laptop },
                { id: 'settings', label: 'ตั้งค่าระบบ & Google Drive', desc: 'เชื่อมต่อ Sheets และโฟลเดอร์รูปภาพ', icon: Settings }
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsMenuDrawerOpen(false);
                      if (tab.id === 'orders') loadOrders();
                      if (tab.id === 'customers') loadCustomers();
                    }}
                    className={`w-full p-3 rounded-2xl text-left transition flex items-center gap-3 cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                        : 'bg-slate-800/40 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800/60'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-amber-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold truncate">{tab.label}</div>
                      <div
                        className={`text-[11px] truncate ${
                          isActive ? 'text-slate-900/80 font-medium' : 'text-slate-500'
                        }`}
                      >
                        {tab.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-800 bg-slate-950/60 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  onSwitchToPos();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-2 border border-slate-700 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-amber-400" />
                <span>กลับไปหน้าขาย POS</span>
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuDrawerOpen(false);
                    onLogout();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 border border-rose-900/40 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span>ออกจากระบบ</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 overflow-y-auto">
        {activeTab === 'menu' && (
          <div className="space-y-4">
            <div className="p-3 sm:p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Tag className="w-4 h-4 text-amber-400" />
                  <span>คำแนะนำการปรับแต่งสินค้า (เมนูร้อน / เบเกอรี่ / ท็อปปิ้ง)</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  • <strong>เมนูร้อน</strong>: กดแก้ไขเมนู แล้วติ๊กปิด <em>"เลือกระดับน้ำแข็ง"</em><br />
                  • <strong>เบเกอรี่ / ของทานเล่น</strong>: กดแก้ไขเมนู แล้วติ๊กปิด <em>"ขนาดแก้ว, ความหวาน, น้ำแข็ง, ท็อปปิ้ง"</em> (จะขายราคาปกติชิ้นเดียว)<br />
                  • <strong>เพิ่ม/ลบ/ปรับราคาท็อปปิ้ง</strong>: กดปุ่มด้านขวาเพื่อจัดการราคาบวกเพิ่มของท็อปปิ้ง
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('toppings')}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition shrink-0 active:scale-95 shadow-md shadow-amber-500/20 cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>จัดการท็อปปิ้ง & ราคา</span>
              </button>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="ค้นหาชื่อเมนู..."
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <select
                  value={menuFilterCat}
                  onChange={(e) => setMenuFilterCat(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="all">ทุกหมวดหมู่</option>
                  <option value="milktea">ชานม</option>
                  <option value="coffee">กาแฟ</option>
                  <option value="fruittea">ชาผลไม้</option>
                  <option value="cocoa">โกโก้</option>
                  <option value="soda">โซดา</option>
                  <option value="bakery">เบเกอรี่ & ของทานเล่น</option>
                </select>
              </div>

              <button
                onClick={() =>
                  setEditingItem({
                    id: '',
                    name: '',
                    nameEn: '',
                    category: 'milktea',
                    priceS: 25,
                    price: 35,
                    priceL: 45,
                    badge: '',
                    imageUrl: '',
                    isActive: true,
                    servingPreset: 'all',
                    servingTypes: ['hot', 'iced', 'frappe'],
                    defaultServingType: 'iced',
                    frappeAddon: 10,
                    sizeOption: 'sml',
                    allowSizes: true,
                    sweetnessOption: 'custom',
                    allowSweetness: true,
                    allowIce: true,
                    toppingsOption: 'all',
                    allowedToppingIds: [],
                    allowToppings: true
                  })
                }
                className="w-full sm:w-auto px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มเมนูใหม่</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-sm">รายการเมนูทั้งหมด</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono font-bold text-xs">
                    {filteredMenu.length} เมนู
                  </span>
                </div>
                <span className="text-[11px] text-amber-400 hidden sm:inline flex items-center gap-1">
                  <span>✓ ซิงค์กับ Google Sheets อัตโนมัติ</span>
                </span>
              </div>

              {filteredMenu.length === 0 ? (
                <div className="p-12 text-center text-slate-500 bg-slate-900 border border-slate-800 rounded-3xl space-y-2">
                  <Coffee className="w-10 h-10 mx-auto stroke-1 text-slate-600" />
                  <p className="text-sm font-medium">ไม่พบเมนูที่ตรงกับคำค้นหาหรือหมวดหมู่นี้</p>
                  <p className="text-xs text-slate-600">ลองเปลี่ยนคำค้นหา หรือกดปุ่ม "เพิ่มเมนูใหม่"</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {filteredMenu.map((item) => {
                    const hasServingPrices = item.priceHot !== undefined || item.priceIced !== undefined || item.priceFrappe !== undefined;
                    const servingTypes = Array.isArray(item.servingTypes) ? item.servingTypes : ['hot', 'iced', 'frappe'];
                    return (
                      <div
                        key={item.id}
                        className={`bg-slate-900 border rounded-2xl p-4 transition-all duration-200 flex flex-col justify-between shadow-lg ${
                          item.isActive === false
                            ? 'border-rose-900/40 bg-slate-950/60 opacity-80'
                            : 'border-slate-800 hover:border-amber-500/40 hover:bg-slate-900/90'
                        }`}
                      >
                        <div>
                          <div className="flex items-start gap-3">
                            <div className="w-16 h-16 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden shrink-0 shadow-inner flex items-center justify-center">
                              {item.imageUrl ? (
                                <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                              ) : (
                                <Coffee className="w-7 h-7 text-slate-700" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="font-bold text-white text-sm sm:text-base truncate leading-tight">
                                  {item.name}
                                </h4>
                                {item.badge && (
                                  <span className="text-[10px] bg-amber-500 text-slate-950 font-bold px-2 py-0.5 rounded-full shadow-sm">
                                    {item.badge}
                                  </span>
                                )}
                                {item.isActive === false && (
                                  <span className="text-[10px] bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded-full border border-rose-500/30">
                                    ปิดขาย
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {item.nameEn || item.category} • <span className="text-slate-500">หมวด {item.category}</span>
                              </p>

                              <div className="flex items-center gap-1 mt-2 flex-wrap">
                                {servingTypes.includes('hot') && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-lg bg-orange-500/15 text-orange-300 border border-orange-500/20">
                                    🔥 ร้อน
                                  </span>
                                )}
                                {servingTypes.includes('iced') && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/20">
                                    ❄️ เย็น
                                  </span>
                                )}
                                {servingTypes.includes('frappe') && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/20">
                                    ✨ ปั่น {item.frappeAddon ? `(+${item.frappeAddon}฿)` : ''}
                                  </span>
                                )}
                                {servingTypes.includes('other') && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700">
                                    ☕ ทั่วไป
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3.5 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1">
                            {hasServingPrices ? (
                              <div className="space-y-1 text-xs">
                                <span className="text-[10px] text-slate-400 block font-semibold">ราคาแยกเฉพาะ (ร้อน / เย็น / ปั่น):</span>
                                <div className="grid grid-cols-3 gap-1.5 text-center">
                                  {servingTypes.includes('hot') && (
                                    <div className="p-1 rounded-lg bg-slate-900 border border-slate-800">
                                      <div className="text-[9px] text-orange-400 font-bold">🔥 ร้อน</div>
                                      <div className="text-white font-mono font-bold">
                                        ฿{item.priceHot !== undefined ? item.priceHot : item.price}
                                      </div>
                                    </div>
                                  )}
                                  {servingTypes.includes('iced') && (
                                    <div className="p-1 rounded-lg bg-slate-900 border border-slate-800">
                                      <div className="text-[9px] text-cyan-400 font-bold">❄️ เย็น</div>
                                      <div className="text-white font-mono font-bold">
                                        ฿{item.priceIced !== undefined ? item.priceIced : item.price}
                                      </div>
                                    </div>
                                  )}
                                  {servingTypes.includes('frappe') && (
                                    <div className="p-1 rounded-lg bg-slate-900 border border-slate-800">
                                      <div className="text-[9px] text-purple-400 font-bold">✨ ปั่น</div>
                                      <div className="text-white font-mono font-bold">
                                        ฿{item.priceFrappe !== undefined ? item.priceFrappe : Number(item.price || 0) + Number(item.frappeAddon || 10)}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : item.allowSizes !== false && item.sizeOption !== 'single' && item.sizeOption !== 'none' ? (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400">ราคาตามแก้ว:</span>
                                <div className="flex items-center gap-2 font-mono">
                                  {item.sizeOption !== 'ml' && (
                                    <span className="text-slate-300">
                                      S: <strong className="text-amber-400">฿{item.priceS !== undefined ? item.priceS : (item.price > 10 ? item.price - 10 : item.price)}</strong>
                                    </span>
                                  )}
                                  <span className="text-slate-300">
                                    M: <strong className="text-amber-400">฿{item.price}</strong>
                                  </span>
                                  <span className="text-slate-300">
                                    L: <strong className="text-amber-400">฿{item.priceL || item.price + 10}</strong>
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400">ราคาขายปกติ:</span>
                                <span className="font-mono font-bold text-amber-400 text-sm">฿{item.price}</span>
                              </div>
                            )}

                            <div className="flex items-center gap-1.5 pt-1 text-[10px] text-slate-400 flex-wrap">
                              {item.allowSizes === false && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">ขนาดเดียว</span>
                              )}
                              {item.allowSweetness === false ? (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-500 border border-slate-800">ไม่ปรับหวาน</span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-emerald-400/80 border border-slate-800">หวาน 0-125%</span>
                              )}
                              {item.allowIce === false ? (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-500 border border-slate-800">ไม่ปรับน้ำแข็ง</span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-cyan-400/80 border border-slate-800">ปรับน้ำแข็ง</span>
                              )}
                              {item.toppingsOption === 'none' || item.allowToppings === false ? (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-500 border border-slate-800">ไม่ใส่ท็อปปิ้ง</span>
                              ) : item.toppingsOption === 'custom' ? (
                                <span className="px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                                  ท็อปปิ้งเฉพาะ ({(item.allowedToppingIds || []).length})
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-slate-900 text-amber-300/80 border border-slate-800">ทุกท็อปปิ้ง</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-800/80 text-xs">
                          <button
                            type="button"
                            onClick={() => openEditDrinkModal(item)}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-medium flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                            <span>แก้ไขเมนู & ราคา</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteDrink(item.id, item.name)}
                              className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                              title="ลบเมนูนี้"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'toppings' && (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Tag className="w-5 h-5 text-amber-400" />
                  <span>จัดการท็อปปิ้ง & ปรับราคา (Toppings & Addons)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  เพิ่ม ลบ แก้ไขชื่อ และปรับราคาบวกเพิ่มของท็อปปิ้งสำหรับให้ลูกค้าเลือกใส่ในเครื่องดื่ม
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditingTopping({ id: '', name: '', price: 10, isActive: true })}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition active:scale-95 shadow-md shadow-amber-500/20 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ เพิ่มท็อปปิ้งใหม่</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {toppingsList.map((top) => (
                <div
                  key={top.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    top.isActive !== false
                      ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-900/50 border-slate-800/50 opacity-60'
                  }`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
                      <Tag className="w-5 h-5" />
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        top.isActive !== false
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {top.isActive !== false ? 'เปิดขาย' : 'ปิดชั่วคราว'}
                    </span>
                  </div>

                  <h4 className="font-bold text-sm text-white truncate">{top.name}</h4>
                  <div className="text-amber-400 font-mono font-bold text-base mt-1">
                    +{top.price} ฿
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => handleToggleToppingActive(top.id)}
                      className={`text-[11px] font-medium hover:underline cursor-pointer ${
                        top.isActive !== false ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {top.isActive !== false ? 'ปิดขายชั่วคราว' : 'เปิดขาย'}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingTopping({ ...top })}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        title="แก้ไขชื่อและราคา"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTopping(top.id, top.name)}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                        title="ลบท็อปปิ้งนี้"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {toppingsList.length === 0 && (
              <div className="p-8 text-center text-slate-500 text-xs bg-slate-900 border border-slate-800 rounded-2xl">
                ยังไม่มีท็อปปิ้งในระบบ กดปุ่ม "+ เพิ่มท็อปปิ้งใหม่" เพื่อเริ่มสร้าง
              </div>
            )}
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                    <CreditCard className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white">
                      ตั้งค่าบัญชีธนาคาร & พร้อมเพย์ (Bank Account & PromptPay)
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      ข้อมูลการเงินนี้จะแสดงบนหน้าจอลูกค้าสั่งเอง (Self-Order) และหน้าชำระเงิน POS ของแคชเชียร์
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>บันทึกและซิงค์ทันที</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <form onSubmit={handleSavePaymentConfig} className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
                  <h4 className="text-sm font-bold text-white pb-3 border-b border-slate-800 flex items-center gap-2">
                    <span className="text-amber-400">1.</span>
                    <span>ข้อมูลบัญชีรับโอนเงินของร้าน</span>
                  </h4>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300 block">
                      ธนาคารผู้รับเงิน (Bank) *
                    </label>
                    <select
                      value={paymentConfig.bankName || 'KBANK'}
                      onChange={(e) => setPaymentConfig({ ...paymentConfig, bankName: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                    >
                      {THAI_BANKS.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name} ({b.fullName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        เลขที่บัญชีธนาคาร *
                      </label>
                      <input
                        type="text"
                        required
                        value={paymentConfig.bankAccountNo || ''}
                        onChange={(e) => setPaymentConfig({ ...paymentConfig, bankAccountNo: e.target.value })}
                        placeholder="เช่น 012-3-45678-9"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-300 block">
                        ชื่อบัญชี (Account Name) *
                      </label>
                      <input
                        type="text"
                        required
                        value={paymentConfig.accountName || ''}
                        onChange={(e) => setPaymentConfig({ ...paymentConfig, accountName: e.target.value })}
                        placeholder="เช่น บจก. ไอแอม คาเฟ่ หรือ นายสมชาย"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <h4 className="text-sm font-bold text-white pt-2 pb-3 border-b border-slate-800 flex items-center gap-2">
                    <span className="text-amber-400">2.</span>
                    <span>ข้อมูลพร้อมเพย์ & รูป QR Code</span>
                  </h4>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300 block">
                      เบอร์โทรศัพท์ / เลขประจำตัวผู้เสียภาษี พร้อมเพย์
                    </label>
                    <input
                      type="text"
                      value={paymentConfig.promptPayPhone || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPaymentConfig({ ...paymentConfig, promptPayPhone: val });
                        setPromptPayPhone(val);
                      }}
                      placeholder="เช่น 0812345678 หรือ 0105551234567"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-amber-500"
                    />
                    <p className="text-[11px] text-slate-500">
                      ระบบสามารถสร้าง QR Code PromptPay ยอดเงินแบบเรียลไทม์จากเบอร์นี้ได้อัตโนมัติ
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300 block">
                        รูปภาพ QR Code ทางการของร้าน (พร้อมเพย์ / บัญชีธนาคาร)
                      </label>
                      {paymentConfig.qrImageUrl && (
                        <button
                          type="button"
                          onClick={() => setPaymentConfig({ ...paymentConfig, qrImageUrl: '' })}
                          className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>ลบรูป QR ออก</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                      <input
                        type="url"
                        value={paymentConfig.qrImageUrl || ''}
                        onChange={(e) => setPaymentConfig({ ...paymentConfig, qrImageUrl: e.target.value })}
                        placeholder="https://... ลิงก์รูปภาพ QR หรือกดปุ่มอัปโหลดรูปภาพ"
                        className="flex-1 min-w-[200px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                      />

                      {/* File Upload Button (Supports both Direct Image / Drive or Local Data URL) */}
                      <label className="cursor-pointer px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shrink-0 shadow-md shadow-purple-600/20 active:scale-95">
                        <Upload className="w-3.5 h-3.5 text-amber-300" />
                        <span>{isUploadingImage ? 'กำลังประมวลผล...' : 'อัปโหลดรูป QR'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={isUploadingImage}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;

                            setIsUploadingImage(true);
                            try {
                              // If Google Drive folder is configured, upload to Drive
                              if (driveImageFolderId) {
                                const res = await uploadImageToDrive(file, `qr_payment_${Date.now()}.jpg`);
                                if (res.success && res.imageUrl) {
                                  setPaymentConfig((prev) => ({ ...prev, qrImageUrl: res.imageUrl }));
                                  notify('อัปโหลดรูป QR Code ขึ้น Google Drive สำเร็จ');
                                  setIsUploadingImage(false);
                                  return;
                                }
                              }

                              // Direct Client-side Image compression & DataURL fallback
                              const reader = new FileReader();
                              reader.onload = (readerEvent) => {
                                const img = new Image();
                                img.onload = () => {
                                  const canvas = document.createElement('canvas');
                                  const maxDim = 800;
                                  let width = img.width;
                                  let height = img.height;
                                  if (width > maxDim || height > maxDim) {
                                    if (width > height) {
                                      height = Math.round((height * maxDim) / width);
                                      width = maxDim;
                                    } else {
                                      width = Math.round((width * maxDim) / height);
                                      height = maxDim;
                                    }
                                  }
                                  canvas.width = width;
                                  canvas.height = height;
                                  const ctx = canvas.getContext('2d');
                                  ctx.drawImage(img, 0, 0, width, height);
                                  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
                                  setPaymentConfig((prev) => ({ ...prev, qrImageUrl: compressedDataUrl }));
                                  notify('อัปโหลดรูปภาพ QR Code ของร้านค้าสำเร็จ');
                                  setIsUploadingImage(false);
                                };
                                img.onerror = () => {
                                  alert('ไม่สามารถอ่านไฟล์รูปภาพได้');
                                  setIsUploadingImage(false);
                                };
                                img.src = readerEvent.target.result;
                              };
                              reader.readAsDataURL(file);
                            } catch (err) {
                              alert('เกิดข้อผิดพลาดในการอัปโหลด: ' + err.message);
                              setIsUploadingImage(false);
                            }
                          }}
                        />
                      </label>
                    </div>

                    <p className="text-[11px] text-slate-400">
                      💡 ทางร้านสามารถเลือกอัปโหลดรูปภาพ QR Code จากในมือถือ/คอมพิวเตอร์ หรือวางลิงก์รูปภาพก็ได้เช่นกัน
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-300 block">
                      คำแนะนำการโอน / ข้อความสำหรับลูกค้า (Customer Note)
                    </label>
                    <textarea
                      rows="2"
                      value={paymentConfig.paymentNote || ''}
                      onChange={(e) => setPaymentConfig({ ...paymentConfig, paymentNote: e.target.value })}
                      placeholder="เช่น โอนเงินแล้วกรุณาแนบรูปสลิปเพื่อยืนยันออเดอร์ ขอบคุณค่ะ"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-500/20 active:scale-98 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>บันทึกข้อมูลบัญชี & พร้อมเพย์</span>
                    </button>
                  </div>
                </form>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-purple-400" />
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        ตัวอย่างมุมมองลูกค้า (Customer View)
                      </h4>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">LIVE PREVIEW</span>
                  </div>

                  <div className="bg-slate-950 border border-purple-500/30 rounded-2xl p-4 space-y-3.5 shadow-2xl relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-2xl pointer-events-none"></div>

                    {/* Store Name Header */}
                    <div className="pb-2.5 border-b border-slate-800/80 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Store className="w-4 h-4 text-amber-400" />
                        <div>
                          <div className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">ร้านค้า</div>
                          <div className="text-sm font-extrabold text-white">
                            {staffAuth?.storeName || staffAuth?.fullStore?.storeName || storeName || 'ร้านค้าของฉัน'}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                        พร้อมเพย์ QR
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] uppercase font-bold tracking-wider text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20 inline-block mb-1">
                          {paymentConfig.bankName || 'ธนาคารกสิกรไทย'}
                        </span>
                        <div className="text-xs text-slate-400">ชื่อบัญชี:</div>
                        <div className="text-sm font-bold text-white">
                          {paymentConfig.accountName || staffAuth?.storeName || storeName || 'ชื่อบัญชีร้านค้า'}
                        </div>
                      </div>
                      <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                        <CreditCard className="w-5 h-5" />
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] text-slate-400">เลขที่บัญชี:</div>
                        <div className="text-sm font-mono font-bold text-amber-400 tracking-wider">
                          {paymentConfig.bankAccountNo || '000-0-00000-0'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (paymentConfig.bankAccountNo) {
                            navigator.clipboard?.writeText(paymentConfig.bankAccountNo.replace(/[^0-9]/g, ''));
                            setIsCopiedAcc(true);
                            setTimeout(() => setIsCopiedAcc(false), 2000);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${
                          isCopiedAcc
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                        }`}
                      >
                        {isCopiedAcc ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{isCopiedAcc ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-center space-y-2.5">
                      <div className="text-[11px] font-bold text-slate-300 flex items-center justify-center gap-1">
                        <QrCode className="w-3.5 h-3.5 text-amber-400" />
                        <span>สแกนชำระผ่าน PromptPay QR</span>
                      </div>

                      <div className="w-44 h-44 mx-auto bg-white p-2.5 rounded-2xl shadow-md flex items-center justify-center relative group">
                        {paymentConfig.qrImageUrl ? (
                          <img
                            src={paymentConfig.qrImageUrl}
                            alt="PromptPay QR"
                            className="w-full h-full object-contain"
                          />
                        ) : paymentConfig.promptPayPhone ? (
                          <img
                            src={`https://promptpay.io/${String(paymentConfig.promptPayPhone).replace(/[^0-9]/g, '')}.png`}
                            alt="PromptPay QR"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="text-slate-400 text-xs text-center p-2">
                            กรอกเบอร์พร้อมเพย์ หรือลิงก์ QR Code เพื่อดูตัวอย่าง
                          </div>
                        )}
                      </div>

                      {/* Download QR Button */}
                      {(paymentConfig.qrImageUrl || paymentConfig.promptPayPhone) && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              const activeQrUrl = paymentConfig.qrImageUrl || `https://promptpay.io/${String(paymentConfig.promptPayPhone).replace(/[^0-9]/g, '')}.png`;
                              try {
                                const response = await fetch(activeQrUrl, { mode: 'cors' });
                                const blob = await response.blob();
                                const blobUrl = window.URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = blobUrl;
                                a.download = `PromptPay-QR-${(staffAuth?.storeName || storeName || 'store').replace(/\s+/g, '_')}.png`;
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                window.URL.revokeObjectURL(blobUrl);
                              } catch (err) {
                                // Fallback for cross-origin image download: open in new tab
                                const win = window.open(activeQrUrl, '_blank');
                                if (win) win.focus();
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 text-xs font-semibold shadow-sm transition active:scale-95 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-purple-300" />
                            <span>บันทึก / ดาวน์โหลด QR Code</span>
                          </button>
                        </div>
                      )}

                      {paymentConfig.promptPayPhone && (
                        <div className="text-[11px] text-slate-400 font-mono">
                          พร้อมเพย์: <strong className="text-purple-300">{paymentConfig.promptPayPhone}</strong>
                        </div>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 bg-slate-900/40 p-2.5 rounded-xl border border-slate-800/60 text-center">
                      💡 {paymentConfig.paymentNote || 'โอนเงินแล้วกรุณาแนบสลิปเพื่อยืนยันออเดอร์'}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 text-center">
                    เมื่อลูกค้าสั่งผ่าน QR เมนูบนโต๊ะ หน้าจอตะกร้าจะมีปุ่มคัดลอกเลขบัญชี และแสดง QR Code นี้ให้ลูกค้าสแกนทันที
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sales' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>ยอดขายเดือนนี้ (Active Month)</span>
                  <TrendingUp className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-amber-400">
                  ฿{monthlySummaries[0]?.totalSales?.toLocaleString() || 0}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  จากตารางชีต Monthly_Summary
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>จำนวนบิลทั้งหมด</span>
                  <Receipt className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-emerald-400">
                  {monthlySummaries.reduce((sum, s) => sum + (s.totalOrders || 0), 0)} <span className="text-sm font-normal text-slate-400">บิล</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  รวมทุกเดือนในระบบ
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-lg">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>จำนวนแก้วที่ขายได้</span>
                  <Coffee className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold text-purple-400">
                  {monthlySummaries.reduce((sum, s) => sum + (s.totalCups || 0), 0)} <span className="text-sm font-normal text-slate-400">แก้ว</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  เครื่องดื่มทุกประเภท
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-amber-400" />
                  <span>รายงานยอดขายแยกรายเดือน (Monthly Summary)</span>
                </h3>
                <button
                  onClick={loadSummaries}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSummary ? 'animate-spin' : ''}`} />
                  <span>รีเฟรช</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-3">รหัสเดือน/ปี</th>
                      <th className="p-3 text-right">จำนวนบิล</th>
                      <th className="p-3 text-right">จำนวนแก้วรวม</th>
                      <th className="p-3 text-right">ยอดขายสุทธิ</th>
                      <th className="p-3 text-right">ซิงค์ล่าสุด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {monthlySummaries.map((s, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40">
                        <td className="p-3 font-mono font-bold text-amber-300">Sales_{s.monthKey}</td>
                        <td className="p-3 text-right text-slate-300">{s.totalOrders} บิล</td>
                        <td className="p-3 text-right text-slate-300">{s.totalCups} แก้ว</td>
                        <td className="p-3 text-right font-bold text-emerald-400 text-sm">
                          ฿{s.totalSales?.toLocaleString()}
                        </td>
                        <td className="p-3 text-right text-slate-500 font-mono text-[11px]">{s.lastUpdated || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-300">เลือกเดือนที่ต้องการดู:</span>
                <input
                  type="text"
                  placeholder="เช่น 2026_11"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-500"
                />
                <button
                  onClick={() => loadOrders(selectedMonth)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs"
                >
                  โหลดข้อมูล
                </button>
              </div>

              <div className="text-xs text-slate-400">
                ตารางชีต: <strong className="font-mono text-white">Sales_{selectedMonth}</strong>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              {isLoadingOrders ? (
                <div className="py-16 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                  <span>กำลังดึงรายการขายจาก Google Sheets...</span>
                </div>
              ) : ordersList.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-xs">
                  ไม่พบรายการออเดอร์ในเดือน {selectedMonth}
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[60vh]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 sticky top-0">
                      <tr>
                        <th className="p-3">วัน-เวลา</th>
                        <th className="p-3">เลขที่บิล</th>
                        <th className="p-3">รายการสินค้า</th>
                        <th className="p-3 text-right">แก้ว</th>
                        <th className="p-3 text-right">ยอดสุทธิ</th>
                        <th className="p-3">ชำระผ่าน</th>
                        <th className="p-3">เบอร์ลูกค้า</th>
                        <th className="p-3">ใบเสร็จ Drive</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {ordersList.map((ord, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/40">
                          <td className="p-3 text-slate-400 text-[11px] whitespace-nowrap">{ord.timestamp}</td>
                          <td className="p-3 font-mono font-bold text-white whitespace-nowrap">{ord.orderNo}</td>
                          <td className="p-3 max-w-xs truncate text-slate-300" title={ord.itemsSummary}>
                            {ord.itemsSummary}
                          </td>
                          <td className="p-3 text-right text-slate-300">{ord.totalCups}</td>
                          <td className="p-3 text-right font-bold text-amber-400">฿{ord.netTotal}</td>
                          <td className="p-3 text-slate-300">{ord.paymentMethod}</td>
                          <td className="p-3 font-mono text-purple-300">{ord.customerPhone}</td>
                          <td className="p-3">
                            {ord.receiptDriveUrl ? (
                              <a
                                href={ord.receiptDriveUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-400 hover:underline flex items-center gap-1 text-[11px]"
                              >
                                <span>เปิด Drive</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-slate-600">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'customers' && (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาเบอร์โทรลูกค้า..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                />
              </div>

              <button
                onClick={loadCustomers}
                className="text-xs px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 flex items-center gap-1.5 font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCustomers ? 'animate-spin' : ''}`} />
                <span>โหลดข้อมูลสมาชิก</span>
              </button>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto max-h-[60vh]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-3">เบอร์โทรลูกค้า</th>
                      <th className="p-3 text-right">สะสมแก้วรวม</th>
                      <th className="p-3 text-right">แต้มปัจจุบัน (0-9)</th>
                      <th className="p-3 text-right">สิทธิ์แก้วฟรีคงเหลือ</th>
                      <th className="p-3 text-right">มาใช้บริการล่าสุด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {customersList
                      .filter((c) => !customerSearch.trim() || c.phone.includes(customerSearch.trim()))
                      .map((c, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/40">
                          <td className="p-3 font-mono font-bold text-white">{c.phone}</td>
                          <td className="p-3 text-right text-slate-300">{c.totalCups} แก้ว</td>
                          <td className="p-3 text-right font-bold text-amber-400">{c.stamps}/10</td>
                          <td className="p-3 text-right font-bold text-emerald-400">
                            {c.freeCupsEarned > 0 ? `${c.freeCupsEarned} แก้วฟรี` : '-'}
                          </td>
                          <td className="p-3 text-right text-slate-500 text-[11px]">{c.lastVisit}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'devices' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Laptop className="w-5 h-5 text-amber-400" />
                    <span>จัดการอุปกรณ์, คีย์ย่อยพนักงาน & ย้ายเครื่อง</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    1 Store Key สามารถออกคีย์ย่อย (Sub-Key) สร้าง User/Pass พนักงาน และกำหนดสิทธิ์รายสาขาให้ซิงค์ตรงกับ LicensApp ได้ทันที
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setNewSubKeyModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20"
                >
                  <Plus className="w-4 h-4" />
                  <span>ออกคีย์ย่อยเครื่องใหม่ (Sub-Key)</span>
                </button>
              </div>

              <div className="mt-5 p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-400 flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-400" />
                    <span>เครื่องปัจจุบันที่คุณกำลังใช้งานอยู่ (Current Device):</span>
                  </div>
                  <div className="font-mono text-xs font-bold text-amber-400 select-all">
                    {getDeviceId()}
                  </div>
                  <div className="text-[10px] text-emerald-400">
                    ✓ ซิงค์สถานะตรงกับ LicensApp Master DB
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    const confirmMove = window.confirm('คุณต้องการใช้คำสั่ง "ย้ายเครื่องหลัก" มายังเครื่องนี้ทันทีใช่หรือไม่? (รหัสเครื่องเก่าจะถูกปลดและแทนที่ด้วยเครื่องนี้)');
                    if (confirmMove) {
                      const activeKey = resolveActiveLicenseKey();
                      const movedDev = {
                        id: getDeviceId(),
                        name: 'เครื่องหลักของร้าน (Primary POS)',
                        deviceKey: activeKey,
                        role: 'admin',
                        isApproved: true,
                        isPrimary: true,
                        boundAt: new Date().toISOString()
                      };
                      const nextDevices = [movedDev, ...deviceList.filter((d) => d.id !== movedDev.id)];
                      setDeviceList(nextDevices);
                      if (staffAuth?.fullStore) {
                        await syncStoreToMaster({ ...staffAuth.fullStore, authorizedDevices: nextDevices });
                      }
                      notify('ส่งคำสั่งย้ายเครื่องหลักไปยัง LicensApp สำเร็จ!');
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                  <span>ย้ายมาเป็นเครื่องหลักที่นี่</span>
                </button>
              </div>

              <div className="mt-6 space-y-3">
                <h3 className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span>รายการเครื่องและคีย์ย่อยที่เปิดใช้งาน ({deviceList.length} / {quotaMax} เครื่อง)</span>
                  <span className="text-[10px] text-slate-500">โควต้าควบคุมผ่าน LicensApp</span>
                </h3>

                {deviceList.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 text-xs text-slate-500">
                    ยังไม่มีคีย์ย่อยเพิ่มเติม กดปุ่ม "ออกคีย์ย่อยเครื่องใหม่" ด้านบนเพื่อสร้างคีย์ให้แคชเชียร์
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {deviceList.map((dev, idx) => (
                      <div
                        key={dev.id || idx}
                        className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 flex flex-col justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-slate-100 flex items-center gap-2">
                                <span>{dev.name || 'เครื่อง POS'}</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-indigo-300 font-mono">
                                  {dev.role === 'admin' ? 'แอดมิน' : 'แคชเชียร์'}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                Hardware ID: {dev.id}
                              </div>
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                              อนุมัติแล้ว
                            </span>
                          </div>

                          <div className="mt-2.5 p-2.5 rounded-xl bg-slate-900 border border-slate-800/80 flex items-center justify-between font-mono text-xs">
                            <div className="min-w-0">
                              <span className="text-[9px] text-slate-400 block font-sans">คีย์เครื่อง (Sub-Key):</span>
                              <span className="text-amber-400 font-bold truncate block">
                                {dev.deviceKey || staffAuth?.storeKey || 'DVK-LITE-KEY'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(dev.deviceKey || staffAuth?.storeKey || '');
                                notify('คัดลอกคีย์ย่อยแล้ว');
                              }}
                              className="text-slate-400 hover:text-white p-1"
                              title="คัดลอกคีย์"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmDel = window.confirm('ต้องการลบเครื่องและสิทธิ์คีย์ย่อยนี้หรือไม่?');
                              if (confirmDel) {
                                const nextDevices = deviceList.filter(d => d.id !== dev.id);
                                setDeviceList(nextDevices);
                                if (staffAuth?.fullStore) {
                                  await syncStoreToMaster({ ...staffAuth.fullStore, authorizedDevices: nextDevices });
                                }
                                notify('ลบเครื่องและซิงค์ไป LicensApp สำเร็จ');
                              }
                            }}
                            className="text-rose-400 hover:underline flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>ลบเครื่อง / ปลดคีย์</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              const newName = prompt('แก้ไขชื่ออุปกรณ์/จุดประจำการ:', dev.name);
                              if (newName) {
                                const nextDevices = deviceList.map(d => d.id === dev.id ? { ...d, name: newName } : d);
                                setDeviceList(nextDevices);
                                if (staffAuth?.fullStore) {
                                  await syncStoreToMaster({ ...staffAuth.fullStore, authorizedDevices: nextDevices });
                                }
                                notify('แก้ไขชื่อเครื่องและซิงค์เรียบร้อย');
                              }
                            }}
                            className="text-slate-400 hover:text-white flex items-center gap-1"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>แก้ไข</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-slate-800 space-y-4">
                <h3 className="text-xs font-bold text-slate-300 flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-indigo-400" />
                  <span>โควต้าอุปกรณ์แยกตามสาขา (Branch Device Allocation)</span>
                </h3>

                <div className="space-y-2">
                  {branchList.map((br) => (
                    <div
                      key={br.id}
                      className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-4 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-200">{br.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Branch Key: {br.branchKey || 'BRK-AUTO-SYNC'}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block">โควต้าเครื่องสาขานี้:</span>
                          <span className="font-bold text-amber-400">{br.maxDevices || 3} เครื่อง</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const newQ = prompt('กำหนดโควต้าเครื่องสูงสุดสำหรับสาขานี้:', br.maxDevices || 3);
                            if (newQ && !isNaN(newQ)) {
                              const updated = branchList.map(b => b.id === br.id ? { ...b, maxDevices: parseInt(newQ) } : b);
                              setBranchList(updated);
                              await persistAndSyncStaffAndBranches(staffList, updated);
                              if (staffAuth?.fullStore) {
                                await syncStoreToMaster({ ...staffAuth.fullStore, branches: updated });
                              }
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                        >
                          ปรับโควต้า
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-amber-400" />
                      <span>สร้าง User / Pass พนักงาน & กำหนดสิทธิ์แต่ละสาขา</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      ข้อมูลพนักงานและสิทธิ์สาขาที่สร้าง/แก้ไขที่นี่ จะซิงค์ไปที่หน้า licensapp.web.app อัตโนมัติ
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setEditingStaff({
                        id: '',
                        name: '',
                        username: '',
                        password: '',
                        role: 'cashier',
                        branchId: branchList[0]?.id || 'br-01',
                        isActive: true
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>เพิ่มพนักงานใหม่</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {staffList.map((st) => {
                    const assignedBranch = branchList.find((b) => b.id === st.branchId);
                    return (
                      <div
                        key={st.id}
                        className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white text-sm">{st.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px]">
                              {st.role === 'manager' ? 'ผู้จัดการ (Manager)' : st.role === 'barista' ? 'บาริสต้า' : 'แคชเชียร์ (Cashier)'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px]">
                              สาขา: {assignedBranch?.name || st.branchId || 'สาขาหลัก'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            User: <strong className="text-slate-200">{st.username}</strong> • Pass: <strong className="text-slate-200">{st.password}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => setEditingStaff({ ...st })}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                            <span>แก้ไข / สิทธิ์สาขา</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStaffMember(st.id, st.name)}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบ</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {editingStaff && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 text-xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <h4 className="font-bold text-sm text-white">
                  {editingStaff.id ? 'แก้ไขข้อมูล & สิทธิ์สาขาพนักงาน' : 'สร้างบัญชี User / Pass พนักงานใหม่'}
                </h4>
                <button type="button" onClick={() => setEditingStaff(null)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveStaffMember} className="space-y-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">ชื่อพนักงาน *</label>
                  <input
                    type="text"
                    required
                    value={editingStaff.name || ''}
                    onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                    placeholder="เช่น มานี สาขา 1"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Username *</label>
                    <input
                      type="text"
                      required
                      value={editingStaff.username || ''}
                      onChange={(e) => setEditingStaff({ ...editingStaff, username: e.target.value })}
                      placeholder="cashier01"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Password *</label>
                    <input
                      type="text"
                      required
                      value={editingStaff.password || ''}
                      onChange={(e) => setEditingStaff({ ...editingStaff, password: e.target.value })}
                      placeholder="1234"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">บทบาท (Role)</label>
                    <select
                      value={editingStaff.role || 'cashier'}
                      onChange={(e) => setEditingStaff({ ...editingStaff, role: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="cashier">แคชเชียร์ (Cashier)</option>
                      <option value="barista">บาริสต้า (Barista)</option>
                      <option value="manager">ผู้จัดการ (Manager)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">สิทธิ์ประจำสาขา</label>
                    <select
                      value={editingStaff.branchId || branchList[0]?.id || 'br-01'}
                      onChange={(e) => setEditingStaff({ ...editingStaff, branchId: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                    >
                      {branchList.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingStaff(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingStaff}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                  >
                    {isSavingStaff ? 'กำลังซิงค์...' : 'บันทึก & ซิงค์ไป LicensApp'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {newSubKeyModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>ออกคีย์ย่อยพนักงาน / เครื่องใหม่ (Sub-Key)</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setNewSubKeyModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3.5 text-xs">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">ชื่อเครื่อง / จุดประจำการ</label>
                  <input
                    type="text"
                    value={newSubKeyForm.name}
                    onChange={(e) => setNewSubKeyForm({ ...newSubKeyForm, name: e.target.value })}
                    placeholder="เช่น เครื่องแคชเชียร์ 2, แท็บเล็ตบาริสต้า"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">สิทธิ์การใช้งาน (Role)</label>
                  <select
                    value={newSubKeyForm.role}
                    onChange={(e) => setNewSubKeyForm({ ...newSubKeyForm, role: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
                  >
                    <option value="cashier">แคชเชียร์ (เปิดบิล, รับเงิน, สั่งออเดอร์)</option>
                    <option value="admin">แอดมิน / ผู้จัดการ (เข้าหลังร้าน, ปรับเมนู, ดูยอด)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">สาขาที่สังกัด</label>
                  <select
                    value={newSubKeyForm.branchId}
                    onChange={(e) => setNewSubKeyForm({ ...newSubKeyForm, branchId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
                  >
                    {branchList.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => setNewSubKeyModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newSubKeyForm.name.trim()) {
                      alert('กรุณาระบุชื่อเครื่อง');
                      return;
                    }
                    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
                    let randKey = 'SUB-';
                    for (let i = 0; i < 16; i++) {
                      if (i > 0 && i % 4 === 0) randKey += '-';
                      randKey += chars.charAt(Math.floor(Math.random() * chars.length));
                    }
                    const newDev = {
                      id: 'DEV-SUB-' + Math.floor(1000 + Math.random() * 9000),
                      name: newSubKeyForm.name.trim(),
                      deviceKey: randKey,
                      role: newSubKeyForm.role,
                      branchId: newSubKeyForm.branchId,
                      boundAt: new Date().toISOString()
                    };
                    const nextDevices = [...deviceList, newDev];
                    setDeviceList(nextDevices);
                    setNewSubKeyModal(false);
                    setNewSubKeyForm({ name: '', role: 'cashier', branchId: 'br-01' });
                    if (staffAuth?.fullStore) {
                      await syncStoreToMaster({ ...staffAuth.fullStore, authorizedDevices: nextDevices });
                    }
                    notify('ออกคีย์ย่อย ' + newDev.name + ' สำเร็จ! (คีย์: ' + randKey + ')');
                  }}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-slate-950 font-bold text-xs"
                >
                  ออกคีย์ย่อยทันที
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
              <h2 className="text-base font-bold text-white flex items-center gap-2 pb-3 border-b border-slate-800">
                <Settings className="w-5 h-5 text-amber-400" />
                <span>ตั้งค่า Google Apps Script, Google Drive และระบบหลายร้าน</span>
              </h2>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span>Google Apps Script Web App URL</span>
                  <span className="text-[10px] text-amber-400">ฐานข้อมูล Google Sheets</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={gasUrl}
                    onChange={(e) => setGasUrlState(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={async () => {
                      setIsTestingConn(true);
                      setConnectionTestResult(null);
                      const res = await testGasConnection(gasUrl, spreadsheetId);
                      setConnectionTestResult(res);
                      setIsTestingConn(false);
                    }}
                    disabled={isTestingConn || !gasUrl.trim()}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs whitespace-nowrap disabled:opacity-50"
                  >
                    {isTestingConn ? 'กำลังทดสอบ...' : 'ทดสอบ'}
                  </button>
                </div>

                {connectionTestResult && (
                  <div
                    className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                      connectionTestResult.success
                        ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                        : 'bg-rose-950/60 border-rose-700 text-rose-300'
                    }`}
                  >
                    {connectionTestResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>{connectionTestResult.message} ({connectionTestResult.spreadsheetName || ''})</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 pt-3 border-t border-slate-800">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Google Drive Image Folder ID (สำหรับเก็บรูปสินค้า)</span>
                  </span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={driveImageFolderId}
                    onChange={(e) => setDriveImageFolderIdState(e.target.value)}
                    placeholder="เช่น 1A2b3C4d5E6F... (คัดลอกจาก URL ของโฟลเดอร์ใน Drive)"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={() => handleVerifyFolder(driveImageFolderId, 'image')}
                    disabled={isCheckingFolder || !driveImageFolderId.trim()}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                  >
                    เช็คโฟลเดอร์
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  เมื่อเพิ่มหรือแก้ไขเมนู รูปภาพจะถูกส่งไปเก็บไว้ในโฟลเดอร์นี้ และสร้าง Direct Link ให้ทันที
                </p>
              </div>

              <div className="space-y-1.5 pt-3 border-t border-slate-800">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-purple-400" />
                    <span>Google Drive Receipt Folder ID (สำหรับเก็บสำเนาใบเสร็จ)</span>
                  </span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={driveReceiptFolderId}
                    onChange={(e) => setDriveReceiptFolderIdState(e.target.value)}
                    placeholder="เช่น 1X2y3Z4a5B... (โฟลเดอร์เก็บใบเสร็จ)"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                  />
                  <button
                    onClick={() => handleVerifyFolder(driveReceiptFolderId, 'receipt')}
                    disabled={isCheckingFolder || !driveReceiptFolderId.trim()}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
                  >
                    เช็คโฟลเดอร์
                  </button>
                </div>
              </div>

              {folderCheckResult && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                    folderCheckResult.success
                      ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                      : 'bg-rose-950/60 border-rose-700 text-rose-300'
                  }`}
                >
                  {folderCheckResult.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-bold">{folderCheckResult.message}</div>
                    {folderCheckResult.folderName && (
                      <div className="text-[11px] text-slate-300">ชื่อโฟลเดอร์: {folderCheckResult.folderName}</div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-purple-400" />
                    <span>เข้าสู่ระบบร้านค้า / ยืนยันลิขสิทธิ์ (เชื่อม https://licensapp.web.app/)</span>
                  </label>
                  <a
                    href="https://licensapp.web.app/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-purple-400 hover:underline flex items-center gap-1"
                  >
                    <span>เปิดระบบขายต่อ</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={storeKey}
                    onChange={(e) => setStoreKeyState(e.target.value)}
                    placeholder="กรอก Store License Key หรือ Username ร้านค้า (เช่น STORE-DEMO-01 หรือ admin)"
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                  />
                  <button
                    onClick={() => {
                      if (!storeKey.trim()) {
                        alert('กรุณากรอก Store Key หรือ Username');
                        return;
                      }
                      const res = verifyAndActivateStoreLogin(storeKey);
                      if (res.valid) {
                        setStoreName(res.store.storeName);
                        setStoreNameState(res.store.storeName);
                        if (res.store.ownerKey) setStoreKeyState(res.store.ownerKey);
                        notify(`ยืนยันร้านค้า "${res.store.storeName}" สำเร็จ!`);
                      } else {
                        alert(res.error || 'ไม่พบข้อมูลร้านค้านี้ในระบบ');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-purple-900/60 hover:bg-purple-800/60 border border-purple-700 text-purple-300 font-bold text-xs whitespace-nowrap active:scale-95 transition"
                  >
                    ยืนยันร้าน
                  </button>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                      <Database className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-200">ฐานข้อมูล Google Sheets ของร้านนี้</div>
                      <div className="text-[11px] text-slate-400">
                        {spreadsheetId ? (
                          <span className="text-amber-400 font-mono">เชื่อมต่อชีตเฉพาะร้านแล้ว ({spreadsheetId.slice(0, 8)}...{spreadsheetId.slice(-6)})</span>
                        ) : (
                          <span className="text-emerald-400">เชื่อมต่อชีตประจำร้านตามสัญญาลิขสิทธิ์</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-medium self-start sm:self-center">
                    ควบคุมส่วนกลางผ่าน LicensApp
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">ชื่อร้าน (Store Name)</label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreNameState(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">เบอร์พร้อมเพย์รับเงิน</label>
                  <input
                    type="tel"
                    value={promptPayPhone}
                    onChange={(e) => setPromptPayPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-200 flex items-center gap-2">
                    <span className="text-sky-400 text-sm">🔑</span>
                    <span className="text-sm">Social Login API (LINE, Google, Facebook)</span>
                  </div>
                  <span className="text-[10px] text-sky-400 bg-sky-500/10 border border-sky-500/30 px-2.5 py-0.5 rounded-full font-bold">
                    รวมศูนย์ที่ LicenseApp Hub
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-sky-950/30 border border-sky-500/20 text-xs text-slate-300 leading-relaxed flex items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-400">
                    ระบบ Social Login API สำหรับโดเมน <strong className="text-white">imposlite.web.app</strong> ถูกควบคุมและอัปเดตอัตโนมัติจากศูนย์กลาง <strong className="text-sky-300">licensapp.web.app</strong> เพื่อความปลอดภัยและความเสถียรของทุกสาขา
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

              <div className="pt-4 border-t border-slate-800 flex justify-end">
                <button
                  onClick={handleSaveSettings}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition"
                >
                  บันทึกการตั้งค่าทั้งหมด
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-fade-in">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Coffee className="w-5 h-5 text-amber-400" />
                <span>{editingItem.id ? 'แก้ไขเมนูสินค้า' : 'เพิ่มเมนูสินค้าใหม่'}</span>
              </h3>
              <button
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDrink} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-slate-300 block">รูปภาพสินค้า (จัดเก็บใน Google Drive)</label>
                <div className="flex items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                    {editingItem.imageUrl ? (
                      <img src={editingItem.imageUrl} alt="preview" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-slate-700" />
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold transition text-xs">
                      <Upload className="w-4 h-4" />
                      <span>{isUploadingImage ? 'กำลังอัปโหลดเข้า Drive...' : 'อัปโหลดรูปภาพเข้า Google Drive'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingImage}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleDriveImageUpload(file);
                        }}
                      />
                    </label>

                    <div className="text-[11px] text-slate-500">
                      หรือระบุ URL รูปภาพโดยตรง:
                    </div>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={editingItem.imageUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, imageUrl: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>
                </div>

                {uploadError && (
                  <div className="text-[11px] text-rose-400 flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">ชื่อภาษาไทย *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.name || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    placeholder="เช่น ชานมไต้หวันพ่นไฟ"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">ชื่อภาษาอังกฤษ</label>
                  <input
                    type="text"
                    value={editingItem.nameEn || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, nameEn: e.target.value })}
                    placeholder="เช่น Taiwan Milk Tea"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">หมวดหมู่</label>
                  <select
                    value={editingItem.category || 'milktea'}
                    onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="milktea">ชานม (Milk Tea)</option>
                    <option value="coffee">กาแฟ (Coffee)</option>
                    <option value="fruittea">ชาผลไม้ (Fruit Tea)</option>
                    <option value="cocoa">โกโก้ (Cocoa)</option>
                    <option value="soda">โซดา (Soda)</option>
                    <option value="bakery">เบเกอรี่ & ของทานเล่น (Bakery)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-300">ป้ายโปรโมชั่น (Badge)</label>
                  <input
                    type="text"
                    value={editingItem.badge || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, badge: e.target.value })}
                    placeholder="เช่น ขายดี, ซิกเนเจอร์, แนะนำ"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                  <label className="text-amber-400 font-bold block text-xs">
                    ⚙️ การตั้งค่าตัวเลือกปรับแต่ง (Dropdown Lists ยืดหยุ่นตามเมนู)
                  </label>
                  <span className="text-[10px] text-slate-400">กำหนดได้อิสระ</span>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block text-xs">
                    1. รูปแบบการเสิร์ฟ (Serving Types)
                  </label>
                  <select
                    value={editingItem.servingPreset || 'all'}
                    onChange={(e) => {
                      const val = e.target.value;
                      let types = ['hot', 'iced', 'frappe'];
                      if (val === 'iced_frappe') types = ['iced', 'frappe'];
                      else if (val === 'iced_only') types = ['iced'];
                      else if (val === 'hot_only') types = ['hot'];
                      else if (val === 'frappe_only') types = ['frappe'];
                      else if (val === 'other') types = ['other'];
                      setEditingItem({
                        ...editingItem,
                        servingPreset: val,
                        servingTypes: types,
                        defaultServingType: types[0] || 'iced'
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="all">🔥 มีทุกแบบ (ร้อน, เย็น, ปั่น)</option>
                    <option value="iced_frappe">❄️ เฉพาะ เย็น และ ปั่น</option>
                    <option value="iced_only">🧊 เฉพาะ เย็น อย่างเดียว</option>
                    <option value="hot_only">♨️ เฉพาะ ร้อน อย่างเดียว</option>
                    <option value="frappe_only">✨ เฉพาะ ปั่น อย่างเดียว</option>
                    <option value="other">☕ อื่นๆ (เบเกอรี่ / ขนม / อาหาร)</option>
                    <option value="custom">🛠️ กำหนดเอง (เลือกแยกตามใจชอบ)</option>
                  </select>

                  {editingItem.servingPreset === 'custom' && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1.5">
                      {[
                        { id: 'hot', label: 'ร้อน' },
                        { id: 'iced', label: 'เย็น' },
                        { id: 'frappe', label: 'ปั่น' },
                        { id: 'other', label: 'อื่นๆ' }
                      ].map((st) => {
                        const checked = (editingItem.servingTypes || []).includes(st.id);
                        return (
                          <label
                            key={st.id}
                            className={`p-1.5 rounded-lg border text-center text-[10px] font-bold cursor-pointer select-none transition ${
                              checked
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const current = editingItem.servingTypes || [];
                                const updated = e.target.checked
                                  ? [...current, st.id]
                                  : current.filter((x) => x !== st.id);
                                setEditingItem({ ...editingItem, servingTypes: updated });
                              }}
                              className="hidden"
                            />
                            <span>{st.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {(editingItem.servingTypes || []).includes('frappe') && (
                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                      <span>ราคาบวกเพิ่มสำหรับเมนูปั่น:</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={editingItem.frappeAddon !== undefined ? editingItem.frappeAddon : 10}
                          onChange={(e) => setEditingItem({ ...editingItem, frappeAddon: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-16 bg-slate-900 border border-slate-800 rounded-lg px-2 py-0.5 text-xs text-amber-400 font-bold text-center"
                        />
                        <span>บาท</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block text-xs">
                    2. ตัวเลือกขนาดแก้ว (Cup Sizes)
                  </label>
                  <select
                    value={editingItem.sizeOption || (editingItem.allowSizes === false ? 'single' : 'sml')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingItem({
                        ...editingItem,
                        sizeOption: val,
                        allowSizes: val !== 'none' && val !== 'single'
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="sml">🥤 มี 3 ขนาด (เล็ก S / กลาง M / ใหญ่ L)</option>
                    <option value="ml">🥤 มี 2 ขนาด (กลาง M / ใหญ่ L)</option>
                    <option value="single">☕ ขนาดเดียว (Standard / Free-size)</option>
                    <option value="none">🧁 ไม่ระบุขนาด (สินค้าชิ้นเดียว / เบเกอรี่)</option>
                  </select>

                  {(editingItem.sizeOption === 'sml' || (!editingItem.sizeOption && editingItem.allowSizes !== false)) && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">แก้วเล็ก (S) ฿</label>
                        <input
                          type="number"
                          min="0"
                          value={editingItem.priceS !== undefined ? editingItem.priceS : (Number(editingItem.price || 0) > 10 ? Number(editingItem.price || 0) - 10 : editingItem.price || '')}
                          onChange={(e) => setEditingItem({ ...editingItem, priceS: e.target.value })}
                          placeholder="เช่น 25"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">แก้วกลาง (M) ฿ *</label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={editingItem.price || ''}
                          onChange={(e) => setEditingItem({ ...editingItem, price: e.target.value })}
                          placeholder="เช่น 35"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">แก้วใหญ่ (L) ฿</label>
                        <input
                          type="number"
                          min="0"
                          value={editingItem.priceL !== undefined ? editingItem.priceL : (Number(editingItem.price || 0) ? Number(editingItem.price || 0) + 10 : '')}
                          onChange={(e) => setEditingItem({ ...editingItem, priceL: e.target.value })}
                          placeholder="เช่น 45"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  )}

                  {editingItem.sizeOption === 'ml' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">แก้วกลาง (M) ฿ *</label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={editingItem.price || ''}
                          onChange={(e) => setEditingItem({ ...editingItem, price: e.target.value })}
                          placeholder="เช่น 35"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">แก้วใหญ่ (L) ฿</label>
                        <input
                          type="number"
                          min="0"
                          value={editingItem.priceL !== undefined ? editingItem.priceL : (Number(editingItem.price || 0) ? Number(editingItem.price || 0) + 10 : '')}
                          onChange={(e) => setEditingItem({ ...editingItem, priceL: e.target.value })}
                          placeholder="เช่น 45"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  )}

                  {(editingItem.sizeOption === 'single' || editingItem.sizeOption === 'none' || editingItem.allowSizes === false) && (
                    <div className="pt-1">
                      <label className="text-[10px] text-slate-400 block mb-0.5">ราคาขายปกติ ฿ *</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={editingItem.price || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, price: e.target.value })}
                        placeholder="เช่น 65"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  )}

                  {(editingItem.servingTypes || []).length > 1 && (
                    <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-amber-400 flex items-center gap-1">
                          <span>🔥 ❄️ ✨ ตั้งราคาเฉพาะตามรูปแบบ (ร้อน / เย็น / ปั่น)</span>
                        </label>
                        <span className="text-[10px] text-slate-400">ถ้าเว้นว่างจะใช้ราคามาตรฐานด้านบน</span>
                      </div>

                      {(editingItem.servingTypes || []).includes('hot') && (
                        <div className="p-2.5 rounded-xl bg-orange-950/20 border border-orange-500/20 space-y-1.5">
                          <div className="text-[11px] font-bold text-orange-400 flex items-center gap-1">
                            <span>🔥 เมนูร้อน (Hot)</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9px] text-slate-400 block">ร้อน แก้วเล็ก S ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceHotS !== undefined ? editingItem.priceHotS : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceHotS: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ S"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-orange-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">ร้อน แก้วกลาง M ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceHot !== undefined ? editingItem.priceHot : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceHot: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ M"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-orange-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">ร้อน แก้วใหญ่ L ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceHotL !== undefined ? editingItem.priceHotL : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceHotL: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ L"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-orange-300 font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {(editingItem.servingTypes || []).includes('iced') && (
                        <div className="p-2.5 rounded-xl bg-cyan-950/20 border border-cyan-500/20 space-y-1.5">
                          <div className="text-[11px] font-bold text-cyan-400 flex items-center gap-1">
                            <span>❄️ เมนูเย็น (Iced)</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9px] text-slate-400 block">เย็น แก้วเล็ก S ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceIcedS !== undefined ? editingItem.priceIcedS : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceIcedS: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ S"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-cyan-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">เย็น แก้วกลาง M ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceIced !== undefined ? editingItem.priceIced : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceIced: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ M"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-cyan-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">เย็น แก้วใหญ่ L ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceIcedL !== undefined ? editingItem.priceIcedL : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceIcedL: e.target.value })}
                                placeholder="เว้นว่าง = ใช้ L"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-cyan-300 font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {(editingItem.servingTypes || []).includes('frappe') && (
                        <div className="p-2.5 rounded-xl bg-purple-950/20 border border-purple-500/20 space-y-1.5">
                          <div className="text-[11px] font-bold text-purple-400 flex items-center gap-1">
                            <span>✨ เมนูปั่น (Frappe)</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9px] text-slate-400 block">ปั่น แก้วเล็ก S ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceFrappeS !== undefined ? editingItem.priceFrappeS : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceFrappeS: e.target.value })}
                                placeholder="เว้นว่าง = S+ปั่น"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-purple-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">ปั่น แก้วกลาง M ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceFrappe !== undefined ? editingItem.priceFrappe : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceFrappe: e.target.value })}
                                placeholder="เว้นว่าง = M+ปั่น"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-purple-300 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] text-slate-400 block">ปั่น แก้วใหญ่ L ฿</label>
                              <input
                                type="number"
                                min="0"
                                value={editingItem.priceFrappeL !== undefined ? editingItem.priceFrappeL : ''}
                                onChange={(e) => setEditingItem({ ...editingItem, priceFrappeL: e.target.value })}
                                placeholder="เว้นว่าง = L+ปั่น"
                                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-purple-300 font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block text-xs">
                    3. ระดับความหวาน (Sweetness Levels)
                  </label>
                  <select
                    value={editingItem.sweetnessOption || (editingItem.allowSweetness === false ? 'none' : 'custom')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingItem({
                        ...editingItem,
                        sweetnessOption: val,
                        allowSweetness: val !== 'none'
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="custom">🍬 ปรับระดับความหวานได้ (0% - 125%)</option>
                    <option value="fixed">🔒 หวานปกติคงที่ (ห้ามปรับหวาน)</option>
                    <option value="none">🚫 ปิดตัวเลือกความหวาน (ไม่หวานเลย / เบเกอรี่)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-300 block text-xs">
                      4. ท็อปปิ้งที่อนุญาตให้ใส่ (Toppings Allowed)
                    </label>
                    {editingItem.toppingsOption === 'custom' && (
                      <span className="text-[10px] text-purple-400 font-bold">
                        เลือกแล้ว {(editingItem.allowedToppingIds || []).length} อย่าง
                      </span>
                    )}
                  </div>
                  <select
                    value={editingItem.toppingsOption || (editingItem.allowToppings === false ? 'none' : 'all')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingItem({
                        ...editingItem,
                        toppingsOption: val,
                        allowToppings: val !== 'none',
                        allowedToppingIds: val === 'custom' && (!editingItem.allowedToppingIds || editingItem.allowedToppingIds.length === 0)
                          ? toppingsList.slice(0, 2).map((t) => t.id)
                          : (editingItem.allowedToppingIds || [])
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="all">🧋 อนุญาตทุกท็อปปิ้งที่มีในร้าน (All Toppings)</option>
                    <option value="custom">🎯 เลือกเฉพาะบางท็อปปิ้ง (เช่น 2-3 อย่างตามความเหมาะสม)</option>
                    <option value="none">❌ ไม่อนุญาตให้ใส่ท็อปปิ้ง (ปิดท็อปปิ้ง)</option>
                  </select>

                  {editingItem.toppingsOption === 'custom' && (
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 mt-1.5">
                      <p className="text-[10px] text-slate-400">
                        ติ๊กเลือกท็อปปิ้งที่เข้ากับเมนูนี้ (ลูกค้าจะเห็นเฉพาะท็อปปิ้งที่เลือก):
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto no-scrollbar">
                        {toppingsList.map((top) => {
                          const isChecked = (editingItem.allowedToppingIds || []).includes(top.id);
                          return (
                            <button
                              key={top.id}
                              type="button"
                              onClick={() => {
                                const current = editingItem.allowedToppingIds || [];
                                const updated = isChecked
                                  ? current.filter((id) => id !== top.id)
                                  : [...current, top.id];
                                setEditingItem({ ...editingItem, allowedToppingIds: updated });
                              }}
                              className={`p-1.5 rounded-lg border text-left text-[11px] font-semibold flex items-center justify-between transition ${
                                isChecked
                                  ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{top.name}</span>
                              <span className="text-[10px] font-mono shrink-0 ml-1">+{top.price}฿</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-300">เปิดขายเมนูนี้</span>
                <input
                  type="checkbox"
                  checked={editingItem.isActive !== false}
                  onChange={(e) => setEditingItem({ ...editingItem, isActive: e.target.checked })}
                  className="w-5 h-5 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              <div className="p-4 border-t border-slate-800 bg-slate-900 flex justify-end gap-2 -mx-4 -mb-4">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingMenu}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSavingMenu ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>บันทึกลง Google Sheets</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingTopping && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-400" />
                <span>{editingTopping.id ? 'แก้ไขท็อปปิ้ง' : 'เพิ่มท็อปปิ้งใหม่'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingTopping(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTopping} className="p-4 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-300">ชื่อท็อปปิ้ง *</label>
                <input
                  type="text"
                  required
                  value={editingTopping.name || ''}
                  onChange={(e) => setEditingTopping({ ...editingTopping, name: e.target.value })}
                  placeholder="เช่น ไข่มุกทอง, บุกบราวน์ชูการ์, วิปครีม"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-300">ราคาเพิ่ม (บาท) *</label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={editingTopping.price !== undefined ? editingTopping.price : 5}
                    onChange={(e) => setEditingTopping({ ...editingTopping, price: e.target.value })}
                    placeholder="เช่น 5, 10, 15"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-amber-400 font-bold focus:outline-none focus:border-amber-500 font-mono text-sm"
                  />
                  <span className="absolute right-3 top-2 text-slate-500">฿</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-300">เปิดใช้งาน (ขายได้)</span>
                <input
                  type="checkbox"
                  checked={editingTopping.isActive !== false}
                  onChange={(e) => setEditingTopping({ ...editingTopping, isActive: e.target.checked })}
                  className="w-5 h-5 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex justify-end gap-2 -mx-4 -mb-4">
                <button
                  type="button"
                  onClick={() => setEditingTopping(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition cursor-pointer"
                >
                  บันทึกท็อปปิ้ง
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

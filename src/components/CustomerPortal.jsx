import React, { useState, useMemo, useEffect } from 'react';
import {
  CupSoda,
  Search,
  Plus,
  Minus,
  Trash2,
  Clock,
  Calendar,
  CreditCard,
  QrCode,
  Sparkles,
  Award,
  Phone,
  User,
  CheckCircle,
  AlertTriangle,
  MessageSquare,
  Send,
  X,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Clock3,
  Wifi,
  WifiOff,
  Store,
  ChevronDown,
  Camera,
  FileText,
  Check,
  Copy,
  Printer,
  Palette,
  UtensilsCrossed,
  Home,
  ShoppingBag,
  Download,
  Smartphone,
  Flame,
  ArrowRight,
  LogOut,
  Lock,
  Mail,
  KeyRound,
  ShieldCheck,
  HelpCircle,
  Maximize2,
  Minimize2,
  Menu,
  Bell,
  Volume2,
  Edit2,
  Eye
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import DrinkCupIcon from './DrinkCupIcon';
import DrinkCustomizerModal from './DrinkCustomizerModal';
import ThemeSelectorModal from './ThemeSelectorModal';
import InstallAppModal from './InstallAppModal';
import LanguageSelector from './LanguageSelector';
import { getCategoryName, getMenuItemName, getBadgeName } from '../utils/i18n';
import ModernModalDialog from './ModernModalDialog';
import { usePwaInstall } from '../utils/usePwaInstall';
import { getResaleDatabase } from '../data/resale';
import { sound } from '../utils/audio';
import { toggleFullscreen, isFullscreenActive } from '../utils/fullscreen';
import { updateStorePwaMetadata } from '../utils/dynamicManifest';
import { getBadgeEffect } from '../utils/badgeEffects';
import { triggerFullQueueAlert, speakQueueCallThai, vibrateMobile } from '../utils/queueNotifier';
import {
  loginWithGoogle,
  loginWithFacebook,
  loginWithLine,
  loginWithPhone,
  logoutCustomer,
  getLoggedInCustomer,
  subscribeToCustomerAuth
} from '../services/customerAuthService';
import CustomerAuthModal from './CustomerAuthModal';

export { getBadgeEffect };

export default function CustomerPortal({ onExitToStaff, onResetRole }) {
  const {
    currentStore,
    setCurrentStore,
    language,
    setLanguage,
    t,
    menuItems,
    categories,
    activeBranchId,
    branches,
    theme,
    setTheme,
    isOnline,
    currentCustomerMember,
    setCurrentCustomerMember,
    logoutCustomerMember,
    registerMember,
    loginMemberByPhone,
    loginMemberWithPin,
    sendMemberPinResetOtp,
    verifyMemberPinResetOtpAndSetPin,
    requestCustomerPinReset,
    maskEmail,
    orders,
    createOrder,
    cancelOrder,
    chatMessages,
    sendChatMessage,
    isDrinkAvailable,
    promotions,
    membershipTiers,
    isDemoBarDismissed,
    dismissDemoBar,
    resetDemoData,
    triggerNotification,
    getBranchPaymentConfig
  } = useApp();

  const [copiedBankNo, setCopiedBankNo] = useState(false);

  const { isInstallable, isInstalled, platform, triggerInstall, deferredPrompt } = usePwaInstall();
  const [isFullscreen, setIsFullscreen] = useState(isFullscreenActive);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  // Navigation: 'home' | 'menu' | 'queue' | 'member' | 'cart'
  const [activeTab, setActiveTab] = useState('home');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState([]);
  const [customizingDrink, setCustomizingDrink] = useState(null);
  const [isStorePickerOpen, setIsStorePickerOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const storesList = getResaleDatabase();

  // Table Number detection from URL (e.g. ?table=01 or ?table=A2)
  const [tableNo, setTableNo] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('table') || '';
    }
    return '';
  });

  // Customer Pickup & Payment Mode
  const [pickupType, setPickupType] = useState(() => (tableNo ? 'dine_in' : 'now'));
  const [scheduledTime, setScheduledTime] = useState('13:00');
  const [paymentOption, setPaymentOption] = useState('full'); // 'full' | 'deposit'
  const [showCheckoutDrawer, setShowCheckoutDrawer] = useState(false);
  const [customerName, setCustomerName] = useState(currentCustomerMember?.name || '');
  const [customerPhone, setCustomerPhone] = useState(currentCustomerMember?.phone || '');
  const [slipImage, setSlipImage] = useState('');

  // Guest Browsing state (When user chooses to browse without member loyalty)
  const [isGuestBrowsing, setIsGuestBrowsing] = useState(false);

  // Promotions Modal Popup State (Requirement 7)
  const [selectedPromo, setSelectedPromo] = useState(null);
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);

  useEffect(() => {
    if (promotions && promotions.length > 0) {
      const activePopupPromo = promotions.find((p) => p.isActive && p.popupOnEntry);
      if (activePopupPromo) {
        try {
          const dismissed = sessionStorage.getItem(`iampos_promo_dismissed_${activePopupPromo.id}`);
          if (!dismissed) {
            setSelectedPromo(activePopupPromo);
            setIsPromoModalOpen(true);
          }
        } catch {}
      }
    }
  }, [promotions]);

  // Real-time Queue Calling Alerts (Popup Modal + Vibration + Thai Speech Voice)
  const [calledQueueAlert, setCalledQueueAlert] = useState(null);

  // Mobile Category Scroll Left & Right Controls (< >)
  const homeCatScrollRef = React.useRef(null);
  const menuCatScrollRef = React.useRef(null);

  const scrollCategoryHome = (offset) => {
    sound.tap();
    const el = homeCatScrollRef.current;
    if (el) {
      try {
        el.scrollBy({ left: offset, behavior: 'smooth' });
      } catch (e) {
        el.scrollLeft += offset;
      }
    }
  };

  const scrollCategoryMenu = (offset) => {
    sound.tap();
    const el = menuCatScrollRef.current;
    if (el) {
      try {
        el.scrollBy({ left: offset, behavior: 'smooth' });
      } catch (e) {
        el.scrollLeft += offset;
      }
    }
  };

  // Zoom preview transfer slip (Requirement 10)
  const [previewSlipImage, setPreviewSlipImage] = useState(null);
  const [queueSubTab, setQueueSubTab] = useState('active'); // 'active' | 'history'

  // Social Login API Modal State (LINE, Google, Facebook, Phone OTP)
  const [isSocialAuthModalOpen, setIsSocialAuthModalOpen] = useState(false);

  // Sync Social Login Auth with Pro Member state
  useEffect(() => {
    const unsub = subscribeToCustomerAuth((cust) => {
      if (cust) {
        if (!currentCustomerMember || currentCustomerMember.id !== (cust.memberId || cust.id)) {
          const proMember = {
            id: cust.memberId || cust.id,
            name: cust.name,
            phone: cust.phone || '-',
            email: cust.email || `${cust.id}@customer.com`,
            avatar: cust.avatar || '',
            provider: cust.provider || 'line',
            tier: cust.tier || 'Member',
            points: cust.points || 10,
            stamps: cust.stamps || 1,
            freeCupVouchers: cust.freeCupsEarned || 0,
            totalSpent: cust.totalSpent || 0,
            joinDate: cust.memberSince ? cust.memberSince.split('T')[0] : new Date().toISOString().split('T')[0]
          };
          if (typeof setCurrentCustomerMember === 'function') {
            setCurrentCustomerMember(proMember);
          }
        }
      } else {
        if (currentCustomerMember && typeof setCurrentCustomerMember === 'function') {
          setCurrentCustomerMember(null);
        }
      }
    });
    return unsub;
  }, [currentCustomerMember, setCurrentCustomerMember]);

  // Member Modal State & Guard (PIN + Email)
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [memberPhoneInput, setMemberPhoneInput] = useState('');
  const [memberNameInput, setMemberNameInput] = useState('');
  const [memberPinInput, setMemberPinInput] = useState('');
  const [memberEmailInput, setMemberEmailInput] = useState('');
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [memberNotice, setMemberNotice] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState(false);
  const [orderPlacedSuccess, setOrderPlacedSuccess] = useState(null);

  // Forgot PIN Multi-Tier Recovery Modal
  const [isForgotPinModalOpen, setIsForgotPinModalOpen] = useState(false);
  const [forgotTab, setForgotTab] = useState('email'); // 'email' | 'shop'
  const [forgotPhoneInput, setForgotPhoneInput] = useState('');
  const [forgotOtpStep, setForgotOtpStep] = useState(1); // 1 = enter phone, 2 = enter otp + new pin
  const [forgotOtpInput, setForgotOtpInput] = useState('');
  const [forgotNewPinInput, setForgotNewPinInput] = useState('');
  const [forgotConfirmPinInput, setForgotConfirmPinInput] = useState('');
  const [forgotMaskedEmail, setForgotMaskedEmail] = useState('');
  const [forgotOtpPreview, setForgotOtpPreview] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccessMsg, setForgotSuccessMsg] = useState('');
  const [shopResetName, setShopResetName] = useState('');
  const [shopResetReason, setShopResetReason] = useState('ลืมรหัส PIN และไม่สามารถเข้าถึงอีเมลที่ลงทะเบียนไว้ได้');

  // Active Chat Order
  const [activeChatOrderNo, setActiveChatOrderNo] = useState(null);
  const [chatInputText, setChatInputText] = useState('');

  // Mobile Hamburger, Modern Alerts & Native Back Interception
  const [isHamburgerOpen, setIsHamburgerOpen] = useState(false);
  const [isAuthRequiredOpen, setIsAuthRequiredOpen] = useState(false);
  const [isExitAppConfirmOpen, setIsExitAppConfirmOpen] = useState(false);
  const [modernDialog, setModernDialog] = useState(null);

  // Dynamic PWA Store Metadata (Store Name in Title, Apple meta and Manifest)
  useEffect(() => {
    if (currentStore?.storeName) {
      updateStorePwaMetadata(currentStore.storeName, currentStore.storeSlug);
    }
  }, [currentStore]);

  // Mobile Hardware / Gesture Back Button Handling (Prevents abrupt app closing)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.history.pushState({ iamposCustomer: 'active' }, '');

    const handlePopState = () => {
      // 1. Close open modals / drawers
      if (isCartModalOpen) {
        setIsCartModalOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (showCheckoutDrawer) {
        setShowCheckoutDrawer(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (customizingDrink) {
        setCustomizingDrink(null);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isHamburgerOpen) {
        setIsHamburgerOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isAuthRequiredOpen) {
        setIsAuthRequiredOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isMemberModalOpen) {
        setIsMemberModalOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isInstallModalOpen) {
        setIsInstallModalOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isThemeModalOpen) {
        setIsThemeModalOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isStorePickerOpen) {
        setIsStorePickerOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (receiptOrder) {
        setReceiptOrder(null);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (isForgotPinModalOpen) {
        setIsForgotPinModalOpen(false);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }
      if (modernDialog) {
        setModernDialog(null);
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }

      // 2. Subtab navigation back to Home
      if (activeTab !== 'home') {
        setActiveTab('home');
        window.history.pushState({ iamposCustomer: 'active' }, '');
        return;
      }

      // 3. Root reached -> Confirm before exit
      window.history.pushState({ iamposCustomer: 'active' }, '');
      setIsExitAppConfirmOpen(true);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [
    isCartModalOpen,
    showCheckoutDrawer,
    customizingDrink,
    isHamburgerOpen,
    isAuthRequiredOpen,
    isMemberModalOpen,
    isInstallModalOpen,
    isThemeModalOpen,
    isStorePickerOpen,
    receiptOrder,
    isForgotPinModalOpen,
    modernDialog,
    activeTab
  ]);

  useEffect(() => {
    if (currentCustomerMember) {
      setCustomerName(currentCustomerMember.name);
      setCustomerPhone(currentCustomerMember.phone);
    } else {
      setCustomerName('');
      setCustomerPhone('');
    }
  }, [currentCustomerMember]);

  const activeBranch = branches.find((b) => b.id === activeBranchId) || branches[0];

  // Filtered menu
  const filteredDrinks = useMemo(() => {
    return menuItems.filter((item) => {
      const matchCat = selectedCategory === 'all' || item.category === selectedCategory;
      const matchSearch =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.nameEn.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [menuItems, selectedCategory, searchQuery]);

  // Featured drinks for Home Screen (Prioritize special dazzling menus with badges first)
  const featuredDrinks = useMemo(() => {
    const withBadges = menuItems.filter((m) => m.badge);
    const withoutBadges = menuItems.filter((m) => !m.badge);
    return [...withBadges, ...withoutBadges].slice(0, 6);
  }, [menuItems]);

  // Cart calculations
  const subtotal = useMemo(() => cart.reduce((s, i) => s + i.totalPrice, 0), [cart]);
  const totalCups = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);

  // Deposit calculation (50% of subtotal)
  const requiredPayAmount = paymentOption === 'deposit' ? Math.round(subtotal * 0.5) : subtotal;

  // Calculate Loyalty Points for this order
  const totalPointsEarned = useMemo(() => {
    return cart.reduce((sum, item) => {
      const drinkObj = menuItems.find((m) => m.name === item.name) || {};
      const pts = drinkObj.points !== undefined ? drinkObj.points : 5;
      return sum + pts * (item.quantity || 1);
    }, 0);
  }, [cart, menuItems]);

  const handleSlipUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Use FileReader + Canvas compression to keep slip size ~50-80KB (never exceeds localStorage 5MB quota)
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawBase64 = event.target.result;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 800;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/jpeg', 0.75);
          setSlipImage(compressed);
        } catch (err) {
          setSlipImage(rawBase64);
        }
        sound.tap();
      };
      img.onerror = () => {
        setSlipImage(rawBase64);
        sound.tap();
      };
      img.src = rawBase64;
    };
    reader.readAsDataURL(file);
  };

  // Customer's orders (combining member phone, entered phone, and local storage IDs)
  const myOrders = useMemo(() => {
    let savedIds = [];
    try {
      savedIds = JSON.parse(localStorage.getItem('iampos_customer_order_ids') || '[]');
    } catch (e) {}

    const cleanUserPhone = (currentCustomerMember?.phone || customerPhone || '').replace(/[^0-9]/g, '');

    const matched = orders.filter((o) => {
      // 1. Matches this customer's phone
      if (cleanUserPhone && o.customerPhone) {
        const orderPhone = String(o.customerPhone).replace(/[^0-9]/g, '');
        if (orderPhone === cleanUserPhone) return true;
      }
      // 2. Matches orders placed from this browser
      if (o.orderNo && savedIds.includes(o.orderNo)) return true;
      // 3. Matches this table number
      if (tableNo && o.tableNo && String(o.tableNo).trim() === String(tableNo).trim()) return true;
      return false;
    });

    if (matched.length > 0) return matched;
    // Fallback if no specific orders placed yet: show up to 5 recent orders for demo inspection
    return orders.slice(0, 5);
  }, [orders, currentCustomerMember, customerPhone, tableNo]);

  const activeQueues = useMemo(() => {
    return myOrders.filter((o) => ['pending_payment', 'received', 'brewing', 'ready'].includes(o.status));
  }, [myOrders]);

  const pastOrders = useMemo(() => {
    return myOrders.filter((o) => ['completed', 'cancelled'].includes(o.status));
  }, [myOrders]);

  const activeOrderCount = useMemo(() => {
    return activeQueues.length;
  }, [activeQueues]);

  // Real-time Queue Calling Alerts (Popup Modal + Vibration + Thai Speech Voice)
  useEffect(() => {
    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('iampos_realtime_sync_v2');
      }
    } catch (e) {}

    const handleSync = (evt) => {
      const data = evt?.detail || evt?.data || evt;
      if (!data) return;

      if (data.action === 'CALL_QUEUE' || (data.action === 'ORDER_STATUS_CHANGED' && data.payload?.status === 'ready')) {
        const orderInfo = data.payload;
        if (!orderInfo) return;

        let savedIds = [];
        try {
          savedIds = JSON.parse(localStorage.getItem('iampos_customer_order_ids') || '[]');
        } catch {}

        const cleanUserPhone = (currentCustomerMember?.phone || customerPhone || '').replace(/[^0-9]/g, '');
        const targetPhone = String(orderInfo.customerPhone || '').replace(/[^0-9]/g, '');

        const isMine =
          (orderInfo.orderNo && savedIds.includes(orderInfo.orderNo)) ||
          (cleanUserPhone && targetPhone && cleanUserPhone === targetPhone) ||
          (tableNo && orderInfo.tableNo && String(orderInfo.tableNo).trim() === String(tableNo).trim()) ||
          (myOrders && myOrders.some((o) => o.orderNo === orderInfo.orderNo)) ||
          (orderPlacedSuccess && orderPlacedSuccess.orderNo === orderInfo.orderNo);

        if (isMine) {
          // ดึงข้อมูลรายการเครื่องดื่มให้ครบถ้วน เพื่อให้เสียงพูดอ่านชื่อเมนูได้ถูกต้อง
          const existingOrder = (myOrders || []).find((o) => o.orderNo === orderInfo.orderNo) ||
                                (orders || []).find((o) => o.orderNo === orderInfo.orderNo) ||
                                orderPlacedSuccess;

          const richOrderInfo = {
            ...existingOrder,
            ...orderInfo,
            items: (orderInfo.items && orderInfo.items.length > 0)
              ? orderInfo.items
              : (existingOrder?.items || []),
            queueNo: orderInfo.queueNo || existingOrder?.queueNo || orderInfo.orderNo,
            tableNo: orderInfo.tableNo || existingOrder?.tableNo || tableNo || '',
            customerName: orderInfo.customerName || existingOrder?.customerName || currentCustomerMember?.name || ''
          };

          triggerFullQueueAlert(richOrderInfo);
          setCalledQueueAlert(richOrderInfo);
        }
      }
    };

    if (bc) {
      bc.onmessage = (event) => handleSync(event.data);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('iampos_sync_event', handleSync);
      const handleStorage = (e) => {
        if (e.key === 'iampos_sync_ping' && e.newValue) {
          try {
            handleSync(JSON.parse(e.newValue));
          } catch {}
        }
        if (e.key === 'iampos_latest_called_queue' && e.newValue) {
          try {
            const parsed = JSON.parse(e.newValue);
            handleSync({ action: 'CALL_QUEUE', payload: parsed });
          } catch {}
        }
      };
      window.addEventListener('storage', handleStorage);
      return () => {
        if (bc) {
          try {
            bc.close();
          } catch (e) {}
        }
        window.removeEventListener('iampos_sync_event', handleSync);
        window.removeEventListener('storage', handleStorage);
      };
    }
  }, [currentCustomerMember, customerPhone, tableNo, myOrders]);

  const handleAddToCart = (customizedItem) => {
    setCart((prev) => [...prev, customizedItem]);
  };

  const handleCreateCustomerOrder = () => {
    // 0. Cart Empty Guard: ป้องกันการส่งออเดอร์เปล่าที่ไม่มีสินค้า
    if (!cart || cart.length === 0) {
      sound.alert();
      setModernDialog({
        type: 'warning',
        title: 'ตะกร้าสินค้าว่างเปล่า',
        message: 'กรุณาเลือกเครื่องดื่มลงในตะกร้าอย่างน้อย 1 รายการก่อนดำเนินการสั่งซื้อค่ะ',
        confirmText: 'รับทราบ',
        onConfirm: () => setModernDialog(null)
      });
      return;
    }

    // 1. Mandatory Membership Guard: ลูกค้าจะสั่งของไม่ได้ถ้าไม่สมัครสมาชิก หรือ login เบอร์เข้าระบบ
    if (!currentCustomerMember) {
      sound.alert();
      setIsAuthRequiredOpen(true);
      return;
    }

    // 2. Pre-payment & Slip Upload Guard: ต้องแนบสลิปโอนเงินก่อน เพื่อให้ทางร้านตรวจและออกคิว
    if (!slipImage) {
      sound.alert();
      setModernDialog({
        type: 'warning',
        title: 'กรุณาแนบสลิปการโอนเงิน',
        message: 'กรุณาสแกน QR Code เพื่อชำระเงิน และแนบรูปสลิปการโอนเงินก่อนกดยืนยันสั่งซื้อ เพื่อให้ทางร้านตรวจสอบยอดเงินและออกหมายเลขคิวให้ค่ะ',
        confirmText: 'รับทราบ',
        onConfirm: () => setModernDialog(null)
      });
      return;
    }

    sound.tap();

    const pickupDisplay =
      pickupType === 'dine_in'
        ? `ทานที่ร้าน (โต๊ะ #${tableNo || 'ทั่วไป'})`
        : pickupType === 'now'
        ? 'รับกลับบ้าน / รับทันที (10-15 นาที)'
        : `สั่งจองรับเวลา ${scheduledTime} น.`;

    const orderPayload = {
      orderNo: `NB-${Math.floor(1000 + Math.random() * 9000)}`,
      tableNo: tableNo ? tableNo.trim() : null,
      items: [...cart],
      subtotal,
      discountAmount: 0,
      totalAmount: subtotal,
      paymentOption,
      paidAmount: requiredPayAmount,
      remainingAmount: subtotal - requiredPayAmount,
      pickupType,
      pickupTimeDisplay: pickupDisplay,
      customerName: currentCustomerMember.name || customerName.trim() || 'ลูกค้าสมาชิก',
      customerPhone: currentCustomerMember.phone || customerPhone.trim(),
      paymentMethod: 'promptpay',
      slipImage: slipImage || null,
      slipVerified: false,
      pointsEarned: totalPointsEarned,
      branchId: activeBranch?.id,
      status: 'pending_payment',
      queueNo: null
    };

    const res = createOrder(orderPayload);
    if (res && res.error) {
      sound.alert();
      setModernDialog({
        type: 'warning',
        title: 'ไม่สามารถสั่งซื้อได้',
        message: res.error,
        confirmText: 'รับทราบ',
        onConfirm: () => setModernDialog(null)
      });
      return;
    }

    // บันทึกรหัสออเดอร์ลงเครื่อง เพื่อให้ดูประวัติและสลิปย้อนหลังได้ตลอดเวลา
    try {
      const placedOrderNo = res?.orderNo || orderPayload.orderNo;
      const saved = JSON.parse(localStorage.getItem('iampos_customer_order_ids') || '[]');
      if (!saved.includes(placedOrderNo)) {
        saved.unshift(placedOrderNo);
        localStorage.setItem('iampos_customer_order_ids', JSON.stringify(saved.slice(0, 50)));
      }
    } catch (e) {}

    // อยู่หน้าจอลูกค้า 100% สลับไปแท็บ queue เพื่อดูสถานะคิวและใบเสร็จ ห้ามวิ่งไปหน้า cashier/staff เด็ดขาด
    setOrderPlacedSuccess(res || orderPayload);
    setCart([]);
    setSlipImage('');
    setShowCheckoutDrawer(false);
    setIsCartModalOpen(false);
    setActiveTab('queue');
    sound.cashRegister();
  };

  const handleStartCheckout = () => {
    sound.tap();
    if (!currentCustomerMember) {
      sound.alert();
      setIsAuthRequiredOpen(true);
      return;
    }
    setShowCheckoutDrawer(true);
  };

  const handleMemberSubmit = () => {
    setMemberError('');
    const cleanPhone = memberPhoneInput.trim().replace(/[^0-9]/g, '');
    const cleanPin = memberPinInput.trim().replace(/[^0-9]/g, '');

    if (!cleanPhone || cleanPhone.length < 9) {
      setMemberError('กรุณากรอกเบอร์โทรศัพท์มือถือ 9-10 หลัก (เช่น 0812345678)');
      return;
    }

    if (cleanPin.length !== 4) {
      setMemberError('กรุณากรอกรหัส PIN ตัวเลข 4 หลัก');
      return;
    }

    if (isRegisterMode) {
      if (!memberNameInput.trim()) {
        setMemberError('กรุณากรอกชื่อของคุณ');
        return;
      }
      const cleanEmail = memberEmailInput.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
        setMemberError('กรุณากรอกอีเมลที่ถูกต้อง สำหรับรับรหัส OTP เมื่อลืม PIN');
        return;
      }

      const res = registerMember(memberNameInput, cleanPhone, cleanPin, cleanEmail);
      if (!res.success) {
        setMemberError(res.error || 'ไม่สามารถลงทะเบียนได้');
        sound.alert();
        return;
      }

      if (res && res.member) {
        setIsMemberModalOpen(false);
        setMemberPhoneInput('');
        setMemberNameInput('');
        setMemberPinInput('');
        setMemberEmailInput('');
        setMemberNotice('');
        sound.cashRegister();
        // หากลูกค้าเคยกดจะสั่งซื้อ ให้เปิดหน้ายืนยันการสั่งต่อทันทีอย่างราบรื่น
        if (pendingCheckout) {
          setShowCheckoutDrawer(true);
          setPendingCheckout(false);
        }
      }
    } else {
      const res = loginMemberWithPin(cleanPhone, cleanPin);
      if (!res.success) {
        setMemberError(res.error || `รหัส PIN 4 หลักไม่ถูกต้อง`);
        sound.alert();
      } else {
        setIsMemberModalOpen(false);
        setMemberPhoneInput('');
        setMemberPinInput('');
        setMemberNotice('');
        sound.cashRegister();
        // หากลูกค้าเคยกดจะสั่งซื้อ ให้เปิดหน้ายืนยันการสั่งต่อทันทีอย่างราบรื่น
        if (pendingCheckout) {
          setShowCheckoutDrawer(true);
          setPendingCheckout(false);
        }
      }
    }
  };

  // Social Sign-in Handler for Customer (LINE, Google, Facebook)
  const handleSocialCustomerLogin = async (provider) => {
    sound.tap();
    try {
      let customer = null;
      if (provider === 'google') customer = await loginWithGoogle();
      else if (provider === 'facebook') customer = await loginWithFacebook();
      else if (provider === 'line') customer = await loginWithLine();

      if (customer) {
        const memberData = {
          id: customer.id,
          phone: customer.phone,
          name: customer.name,
          email: customer.email,
          avatar: customer.avatar,
          provider: customer.provider,
          tier: customer.tier || 'Member',
          points: customer.points || 20,
          stamps: customer.stamps || 0,
          pin: '1234'
        };

        try {
          registerMember(customer.name, customer.phone, '1234', customer.email);
        } catch {}

        setCurrentCustomerMember(memberData);
        setIsMemberModalOpen(false);
        sound.cashRegister();
        triggerNotification(`ยินดีต้อนรับ ${customer.name} 🎉`, `เข้าสู่ระบบสำเร็จผ่าน ${provider.toUpperCase()}`, 'success');

        if (pendingCheckout) {
          setShowCheckoutDrawer(true);
          setPendingCheckout(false);
        }
      }
    } catch (e) {
      setMemberError(e.message || `เข้าสู่ระบบด้วย ${provider} ไม่สำเร็จ`);
    }
  };

  // Forgot PIN Step 1: Send OTP to Email
  const handleSendForgotPinOtp = () => {
    setForgotError('');
    setForgotSuccessMsg('');
    const cleanPhone = forgotPhoneInput.trim().replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 9) {
      setForgotError('กรุณากรอกเบอร์โทรศัพท์มือถือ 9-10 หลัก');
      return;
    }

    const res = sendMemberPinResetOtp(cleanPhone);
    if (!res.success) {
      setForgotError(res.error || 'ไม่พบเบอร์ในระบบสมาชิก');
      sound.alert();
      if (res.noEmail) {
        setForgotTab('shop'); // Switch to shop reset request
      }
      return;
    }

    setForgotMaskedEmail(res.maskedEmail || res.email);
    setForgotOtpPreview(res.otp || '');
    setForgotOtpStep(2);
    sound.tap();
  };

  // Forgot PIN Step 2: Verify OTP and Set New PIN
  const handleVerifyForgotPinAndSave = () => {
    setForgotError('');
    setForgotSuccessMsg('');
    const cleanPhone = forgotPhoneInput.trim().replace(/[^0-9]/g, '');
    const cleanOtp = forgotOtpInput.trim();
    const cleanNewPin = forgotNewPinInput.trim().replace(/[^0-9]/g, '');
    const cleanConfirmPin = forgotConfirmPinInput.trim().replace(/[^0-9]/g, '');

    if (cleanOtp.length !== 6) {
      setForgotError('กรุณากรอกรหัส OTP 6 หลักให้ครบถ้วน');
      return;
    }
    if (cleanNewPin.length !== 4) {
      setForgotError('รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลัก');
      return;
    }
    if (cleanNewPin !== cleanConfirmPin) {
      setForgotError('รหัส PIN ใหม่ทั้งสองช่องไม่ตรงกัน');
      return;
    }

    const res = verifyMemberPinResetOtpAndSetPin(cleanPhone, cleanOtp, cleanNewPin);
    if (!res.success) {
      setForgotError(res.error || 'ยืนยันรหัส OTP ไม่สำเร็จ');
      sound.alert();
      return;
    }

    // Auto login with new PIN
    loginMemberWithPin(cleanPhone, cleanNewPin);
    setForgotSuccessMsg('ตั้งรหัส PIN ใหม่สำเร็จ และเข้าสู่ระบบเรียบร้อยแล้ว!');
    sound.cashRegister();
    setTimeout(() => {
      setIsForgotPinModalOpen(false);
      setIsMemberModalOpen(false);
      setForgotOtpStep(1);
      setForgotOtpInput('');
      setForgotNewPinInput('');
      setForgotConfirmPinInput('');
      setForgotSuccessMsg('');
      if (pendingCheckout) {
        setShowCheckoutDrawer(true);
        setPendingCheckout(false);
      }
    }, 1500);
  };

  // Submit Shop Reset Request (When email is unreachable)
  const handleSubmitShopResetRequest = () => {
    setForgotError('');
    setForgotSuccessMsg('');
    const cleanPhone = forgotPhoneInput.trim().replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 9) {
      setForgotError('กรุณากรอกเบอร์โทรศัพท์มือถือ 9-10 หลัก');
      return;
    }

    const res = requestCustomerPinReset({
      name: shopResetName || `ลูกค้า ${cleanPhone}`,
      phone: cleanPhone,
      reason: shopResetReason,
      type: 'customer'
    });

    if (res.success) {
      sound.cashRegister();
      setForgotSuccessMsg('ส่งคำขอไปยังทางร้านเรียบร้อยแล้ว! เจ้าของร้านหรือแคชเชียร์จะช่วยรีเซ็ต PIN ใหม่ให้คุณ');
      setTimeout(() => {
        setIsForgotPinModalOpen(false);
        setForgotSuccessMsg('');
      }, 3000);
    }
  };

  const branchPayment = getBranchPaymentConfig ? getBranchPaymentConfig(activeBranch) : {
    paymentType: 'both',
    promptPayId: activeBranch?.phone || currentStore?.phone || '0812345678',
    promptPayFormatted: activeBranch?.phone || '081-234-5678',
    promptPayName: activeBranch?.name || currentStore?.storeName || 'ร้านค้า',
    bankName: 'กสิกรไทย (KBANK)',
    bankAccountNo: '012-3-45678-9',
    bankAccountName: currentStore?.storeName || 'ร้านค้า',
    getQrUrl: (amt) => (amt ? `https://promptpay.io/${String(activeBranch?.phone || '0812345678').replace(/[^0-9]/g, '')}/${amt}.png` : `https://promptpay.io/${String(activeBranch?.phone || '0812345678').replace(/[^0-9]/g, '')}.png`)
  };
  const promptPayPhone = branchPayment.promptPayFormatted || activeBranch?.phone || '081-234-5678';
  const promptPayClean = branchPayment.promptPayId || '0812345678';
  const promptPayQrUrl = branchPayment.getQrUrl(requiredPayAmount) || `https://promptpay.io/${promptPayClean}/${requiredPayAmount}.png`;

  // 0. CUSTOMER AUTH GATE: When not logged in as a member, stay on the Customer Login Screen
  if (!currentCustomerMember && !isGuestBrowsing) {
    return (
      <div
        className="flex flex-col h-full max-h-full w-full max-w-full overflow-y-auto no-scrollbar font-['Prompt',sans-serif] transition-colors relative selection:bg-amber-500 selection:text-slate-950 p-4 sm:p-6"
        style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
      >
        {/* Background Decorative Atmosphere */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-amber-500/15 blur-3xl" />
          <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-purple-500/15 blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-md mx-auto my-auto space-y-4 sm:space-y-5 animate-in fade-in zoom-in-95 duration-200 py-6">
          {/* Header Brand */}
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-500 border border-amber-500/40 mx-auto flex items-center justify-center shadow-md">
              <CupSoda className="w-9 h-9" />
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="vip-txt-store font-black text-base sm:text-lg tracking-wide">
                {currentStore?.storeName || 'IAM POS'}
              </span>
              <span className="vip-branch-pill">
                <Store className="w-2.5 h-2.5 text-sky-400 shrink-0 vip-ico-twinkle vip-ico-twink" />
                <span className="vip-txt-branch">{activeBranch?.name || 'สาขาหลัก'}</span>
              </span>
            </div>
            <h1 className="text-2xl font-black font-['Space_Grotesk'] tracking-tight">
              {isRegisterMode ? 'สมัครสมาชิกใหม่' : 'เข้าสู่ระบบลูกค้า'}
            </h1>
            <p className="text-xs opacity-75 max-w-xs mx-auto leading-relaxed">
              {isRegisterMode
                ? 'สมัครสมาชิกสะสมแต้ม 10 แก้ว ฟรี 1 แก้ว พร้อมรับฟรี 20 แต้มต้อนรับทันที'
                : 'กรุณากรอกเบอร์โทรศัพท์และรหัส PIN 4 หลัก เพื่อเข้าสู่ระบบและเริ่มสั่งเครื่องดื่ม'}
            </p>
          </div>

          {/* Form Card */}
          <div
            className="border rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {/* Quick 1-Click Social Logins (LINE, Google, Facebook) */}
            <div className="space-y-2 pb-1">
              <div className="text-center text-[11px] font-bold text-amber-500 uppercase tracking-wider flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>เข้าสู่ระบบสะดวกรวดเร็ว (1-Click Login)</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {/* LINE */}
                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('line')}
                  className="py-2.5 px-2 rounded-2xl bg-[#06C755] hover:bg-[#05b34c] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  title="เข้าสู่ระบบด้วย LINE"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M24 10.304c0-5.369-5.383-9.738-12-9.738-6.616 0-12 4.369-12 9.738 0 4.814 4.269 8.846 10.019 9.572.391.084.922.258 1.057.592.121.303.079.778.039 1.085l-.171 1.027c-.053.303-.242 1.186 1.039.647 1.281-.54 6.911-4.069 9.428-6.967 1.739-1.907 2.589-3.843 2.589-5.956zm-15.656 3.018h-2.146a.715.715 0 0 1-.715-.714v-4.608a.715.715 0 0 1 .715-.714h2.146a.714.714 0 1 1 0 1.429h-1.431v.875h1.431a.714.714 0 1 1 0 1.429h-1.431v.875h1.431a.715.715 0 0 1 0 1.428zm3.572 0a.715.715 0 0 1-.715-.714v-4.608a.715.715 0 0 1 1.429 0v4.608a.715.715 0 0 1-.714.714zm4.286 0a.714.714 0 0 1-.505-.209l-2.352-3.136v2.631a.714.714 0 1 1-1.429 0v-4.608a.715.715 0 0 1 1.219-.505l2.352 3.136v-2.631a.715.715 0 0 1 1.429 0v4.608a.714.714 0 0 1-.714.714zm3.571 0h-2.143a.715.715 0 0 1-.714-.714v-4.608a.715.715 0 0 1 .714-.714h2.143a.715.715 0 1 1 0 1.429h-1.429v.875h1.429a.714.714 0 1 1 0 1.429h-1.429v.875h1.429a.715.715 0 0 1 0 1.428z"/>
                  </svg>
                  <span>LINE</span>
                </button>

                {/* Google */}
                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('google')}
                  className="py-2.5 px-2 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition border border-slate-200 cursor-pointer"
                  title="เข้าสู่ระบบด้วย Google"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Google</span>
                </button>

                {/* Facebook */}
                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('facebook')}
                  className="py-2.5 px-2 rounded-2xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  title="เข้าสู่ระบบด้วย Facebook"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                  <span>Facebook</span>
                </button>
              </div>

              {/* Divider */}
              <div className="relative flex items-center justify-center my-2">
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
                <span className="px-3 text-[10px] opacity-60 uppercase tracking-wider shrink-0 font-medium">
                  หรือ เข้าสู่ระบบด้วยเบอร์โทรศัพท์
                </span>
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
              </div>
            </div>

            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/10 dark:bg-black/25 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsRegisterMode(false);
                  setMemberError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  !isRegisterMode
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                เข้าสู่ระบบ (เบอร์เดิม)
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsRegisterMode(true);
                  setMemberError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  isRegisterMode
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                สมัครใหม่ (+20 แต้ม)
              </button>
            </div>

            {/* Inputs */}
            <div className="space-y-3">
              {isRegisterMode && (
                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium">
                    ชื่อของคุณ (ชื่อเล่น หรือ ชื่อจริง) *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                    <input
                      type="text"
                      value={memberNameInput}
                      onChange={(e) => setMemberNameInput(e.target.value)}
                      placeholder="เช่น คุณกานต์, แอนดรูว์"
                      className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs opacity-75 block mb-1 font-medium">
                  เบอร์โทรศัพท์มือถือ (10 หลัก) *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                  <input
                    type="tel"
                    value={memberPhoneInput}
                    onChange={(e) => setMemberPhoneInput(e.target.value)}
                    placeholder="08X-XXX-XXXX"
                    maxLength={10}
                    className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleMemberSubmit();
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs opacity-75 font-medium flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    <span>รหัส PIN ตัวเลข 4 หลัก *</span>
                  </label>
                  {!isRegisterMode && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.tap();
                        setForgotPhoneInput(memberPhoneInput);
                        setForgotOtpStep(1);
                        setForgotError('');
                        setForgotSuccessMsg('');
                        setIsForgotPinModalOpen(true);
                      }}
                      className="text-[11px] text-amber-500 hover:underline font-semibold"
                    >
                      ลืมรหัส PIN?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    value={memberPinInput}
                    onChange={(e) => setMemberPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="•••• (ตัวเลข 4 หลัก เช่น 1234)"
                    className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono tracking-widest"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleMemberSubmit();
                    }}
                  />
                </div>
              </div>

              {isRegisterMode && (
                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-purple-400" />
                    <span>อีเมล (สำหรับส่งรหัสกู้คืนเมื่อลืม PIN) *</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                    <input
                      type="email"
                      value={memberEmailInput}
                      onChange={(e) => setMemberEmailInput(e.target.value)}
                      placeholder="your.email@example.com"
                      className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleMemberSubmit();
                      }}
                    />
                  </div>
                  <p className="text-[10px] opacity-60 mt-1">
                    * ระบบจะใช้อีเมลนี้ส่งรหัส OTP 6 หลัก เพื่อยืนยันตัวตนเมื่อต้องการตั้ง PIN ใหม่
                  </p>
                </div>
              )}
            </div>

            {/* Error Message */}
            {memberError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-500 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{memberError}</span>
                </div>
                {!isRegisterMode && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setIsRegisterMode(true);
                      setMemberError('');
                    }}
                    className="text-[11px] font-bold text-purple-600 dark:text-purple-300 underline block"
                  >
                    👉 คลิกที่นี่เพื่อสมัครสมาชิกใหม่ด้วยเบอร์นี้ (+รับฟรี 20 แต้ม)
                  </button>
                )}
              </div>
            )}

            {/* Submit Button */}
            <button
              type="button"
              onClick={handleMemberSubmit}
              className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm rounded-2xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
            >
              {isRegisterMode ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>สมัครสมาชิก & เข้าสู่ร้าน</span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4" />
                  <span>เข้าสู่ระบบ & เริ่มสั่งซื้อ</span>
                </>
              )}
            </button>

            {/* Alternative options: Browse as Guest & Switch to Staff */}
            <div className="pt-2 border-t space-y-2 text-center" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsGuestBrowsing(true);
                }}
                className="text-xs opacity-75 hover:opacity-100 hover:text-amber-500 transition-colors block w-full py-1"
              >
                สั่งซื้อในฐานะลูกค้าทั่วไป (ไม่สะสมแต้ม) →
              </button>

              {onExitToStaff && (
                <button
                  type="button"
                  onClick={() => {
                    sound.tap();
                    onExitToStaff();
                  }}
                  className="text-[11px] opacity-60 hover:opacity-100 text-purple-400 hover:underline block w-full"
                >
                  สำหรับพนักงานร้าน: สลับไปหน้าจอ POS หน้าร้าน
                </button>
              )}
            </div>
          </div>
        </div>

        {/* FORGOT PIN MULTI-TIER RECOVERY MODAL */}
        {isForgotPinModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
            <div
              className="border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base font-['Space_Grotesk']">
                      กู้คืนรหัส PIN สมาชิก
                    </h3>
                    <p className="text-[11px] opacity-70">
                      ยืนยันตัวตนเจ้าของเบอร์ผ่านอีเมล หรือส่งคำขอให้ร้านค้า
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setIsForgotPinModalOpen(false);
                    setForgotError('');
                    setForgotSuccessMsg('');
                  }}
                  className="opacity-70 hover:opacity-100 p-1 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/10 dark:bg-black/25 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    sound.tap();
                    setForgotTab('email');
                    setForgotError('');
                  }}
                  className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    forgotTab === 'email'
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>รับรหัสผ่านอีเมล</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.tap();
                    setForgotTab('shop');
                    setForgotError('');
                  }}
                  className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    forgotTab === 'shop'
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>ส่งคำขอให้ร้านรีเซ็ต</span>
                </button>
              </div>

              {forgotTab === 'email' && (
                <div className="space-y-3.5">
                  {forgotOtpStep === 1 ? (
                    <>
                      <div className="text-xs opacity-75">
                        กรอกเบอร์โทรศัพท์ที่ลงทะเบียนไว้ ระบบจะส่งรหัส OTP 6 หลักไปยังอีเมลของคุณทันที
                      </div>
                      <div>
                        <label className="text-xs opacity-75 block mb-1 font-medium">
                          เบอร์โทรศัพท์สมาชิก (10 หลัก) *
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                          <input
                            type="tel"
                            value={forgotPhoneInput}
                            onChange={(e) => setForgotPhoneInput(e.target.value)}
                            placeholder="08X-XXX-XXXX"
                            maxLength={10}
                            className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleSendForgotPinOtp}
                        className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        <span>ส่งรหัส OTP กู้คืนไปยังอีเมล</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle className="w-4 h-4" />
                          <span>ระบบได้ส่งรหัส OTP ไปยังอีเมลแล้ว</span>
                        </div>
                        <div className="text-[11px] opacity-80">
                          ส่งไปที่: <strong className="font-mono">{forgotMaskedEmail}</strong>
                        </div>
                        {forgotOtpPreview && (
                          <div className="mt-1 pt-1 border-t border-emerald-500/20 text-[11px] text-amber-500 font-bold flex items-center justify-between">
                            <span>(รหัส OTP สาธิต: {forgotOtpPreview})</span>
                            <span className="text-[10px] font-normal opacity-70">หมดอายุใน 15 นาที</span>
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="text-xs opacity-75 block mb-1 font-medium">
                          รหัส OTP 6 หลัก จากอีเมล *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={forgotOtpInput}
                          onChange={(e) => setForgotOtpInput(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="123456"
                          className="w-full border rounded-xl px-3 py-2 text-center text-base tracking-[0.5em] font-mono font-bold focus:border-amber-500 focus:outline-none"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs opacity-75 block mb-1 font-medium">
                            PIN ใหม่ (4 หลัก) *
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={forgotNewPinInput}
                            onChange={(e) => setForgotNewPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                            placeholder="••••"
                            className="w-full border rounded-xl px-3 py-2 text-center font-mono tracking-widest focus:border-amber-500 focus:outline-none"
                            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                          />
                        </div>
                        <div>
                          <label className="text-xs opacity-75 block mb-1 font-medium">
                            ยืนยัน PIN ใหม่ *
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={forgotConfirmPinInput}
                            onChange={(e) => setForgotConfirmPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                            placeholder="••••"
                            className="w-full border rounded-xl px-3 py-2 text-center font-mono tracking-widest focus:border-amber-500 focus:outline-none"
                            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleVerifyForgotPinAndSave}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                      >
                        <Check className="w-4 h-4" />
                        <span>ยืนยัน OTP และบันทึก PIN ใหม่</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {forgotTab === 'shop' && (
                <div className="space-y-3">
                  <div className="text-xs opacity-75">
                    หากไม่สามารถเข้าถึงอีเมลได้ คุณสามารถส่งคำขอให้เจ้าของร้านหรือแคชเชียร์ช่วยรีเซ็ตรหัส PIN ให้คุณได้
                  </div>
                  <div>
                    <label className="text-xs opacity-75 block mb-1 font-medium">เบอร์โทรศัพท์ของคุณ *</label>
                    <input
                      type="tel"
                      value={forgotPhoneInput}
                      onChange={(e) => setForgotPhoneInput(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      maxLength={10}
                      className="w-full border rounded-xl pl-3 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                  <div>
                    <label className="text-xs opacity-75 block mb-1 font-medium">ชื่อของคุณ</label>
                    <input
                      type="text"
                      value={shopResetName}
                      onChange={(e) => setShopResetName(e.target.value)}
                      placeholder="ชื่อที่ลงทะเบียนไว้"
                      className="w-full border rounded-xl pl-3 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                  <div>
                    <label className="text-xs opacity-75 block mb-1 font-medium">เหตุผลที่ต้องการรีเซ็ต</label>
                    <textarea
                      value={shopResetReason}
                      onChange={(e) => setShopResetReason(e.target.value)}
                      rows={2}
                      className="w-full border rounded-xl p-2.5 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmitShopResetRequest}
                    className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    <span>ส่งคำขอรีเซ็ตให้ทางร้าน</span>
                  </button>
                </div>
              )}

              {forgotError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{forgotError}</span>
                </div>
              )}

              {forgotSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-500 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>{forgotSuccessMsg}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* GENERIC MODERN DIALOG */}
        {modernDialog && (
          <ModernModalDialog
            isOpen={true}
            type={modernDialog.type || 'confirm'}
            title={modernDialog.title}
            message={modernDialog.message}
            confirmText={modernDialog.confirmText || 'ตกลง'}
            cancelText={modernDialog.cancelText || 'ยกเลิก'}
            onConfirm={modernDialog.onConfirm}
            onCancel={modernDialog.onCancel || (() => setModernDialog(null))}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col h-full max-h-full w-full max-w-full overflow-x-hidden font-['Prompt',sans-serif] transition-colors relative selection:bg-amber-500 selection:text-slate-950"
      style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      {/* 1. TOP MOBILE APP HEADER (Fully Fluid & Wrap-Safe Responsive) */}
      <header
        className="relative overflow-visible border-b px-2.5 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-2 shrink-0 shadow-xs transition-colors z-40"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)' }}
      >
        {/* Atmospheric Café Background Decoration (Small Screens & Mobile) */}
        <div
          className="absolute inset-0 pointer-events-none overflow-hidden rounded-none opacity-[0.14] dark:opacity-[0.18] lg:opacity-[0.06] bg-cover bg-center mix-blend-luminosity transition-opacity z-0"
          style={{
            backgroundImage: `url('https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=900&q=80')`
          }}
        />
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-r from-amber-500/10 via-transparent to-purple-500/10 z-0" />

        {/* Left: User Avatar Greeting & Store Details */}
        <div className="relative z-10 flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 shrink-0 shadow-xs">
            <CupSoda className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            {/* Row 1: Store Name & Table Badge */}
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="vip-txt-store font-black text-sm sm:text-base tracking-wide leading-tight truncate max-w-[130px] xs:max-w-[180px] sm:max-w-xs">
                {currentStore?.storeName || 'IAM POS'}
              </span>
              {tableNo && (
                <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-0.5 shrink-0">
                  <UtensilsCrossed className="w-2.5 h-2.5" />
                  <span>#{tableNo}</span>
                </span>
              )}
            </div>

            {/* Row 2: Branch Info & Switch Store Pill */}
            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-none">
              <span className="truncate max-w-[90px] xs:max-w-[120px] font-medium">
                {activeBranch?.name || 'สาขาหลัก'}
              </span>
              <span className="opacity-40">•</span>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsStorePickerOpen(true);
                }}
                className="text-purple-600 dark:text-purple-400 hover:underline font-bold shrink-0 flex items-center gap-0.5 cursor-pointer"
                title="คลิกเพื่อสลับร้าน"
              >
                <span>{currentStore?.storeSlug ? `@${currentStore.storeSlug}` : 'สลับร้าน'}</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Action Controls (Responsive: Compact on mobile, Row on md+) */}
        <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Order History & Queue button */}
          <button
            type="button"
            onClick={() => {
              sound.tap();
              setActiveTab('queue');
            }}
            className="relative p-2 sm:px-2.5 sm:py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 text-xs font-bold transition-all shrink-0 active:scale-95 cursor-pointer flex items-center gap-1.5"
            title="ดูสถานะคิว ประวัติคำสั่งซื้อ และสลิปที่แนบไว้"
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline text-[11px]">{t('queueFullTab')}</span>
            {activeOrderCount > 0 ? (
              <span className="md:static absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center animate-pulse shadow-xs">
                {activeOrderCount}
              </span>
            ) : myOrders.length > 0 ? (
              <span className="md:static absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500" />
            ) : null}
          </button>

          {/* Member Card / Login Button with PIN indicator */}
          {currentCustomerMember ? (
            <button
              onClick={() => {
                sound.tap();
                setActiveTab('member');
              }}
              className="flex items-center gap-1 px-2 py-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-xs text-purple-600 dark:text-purple-300 transition-colors shrink-0 active:scale-95 cursor-pointer"
              title="ดูข้อมูลสมาชิก & รหัส PIN 4 หลัก"
            >
              <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="font-bold text-[10px] sm:text-[11px] truncate max-w-[65px] xs:max-w-[85px]">
                {currentCustomerMember.name}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  sound.tap();
                  setIsSocialAuthModalOpen(true);
                }}
                className="px-2 sm:px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1 transition-colors shrink-0 shadow-xs active:scale-95 cursor-pointer"
                title="เข้าสู่ระบบสมาชิก & สะสมแต้ม (LINE / Google / เบอร์โทร)"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-950 shrink-0" />
                <span className="text-[11px] font-bold">เข้าสู่ระบบ</span>
              </button>
            </div>
          )}

          {/* Desktop-only Quick Buttons (Hidden on mobile) */}
          <div className="hidden md:flex items-center gap-1.5">
            {/* Language Selector */}
            <LanguageSelector language={language} onLanguageChange={setLanguage} compact={true} />

            {/* ⛶ Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => {
                sound.tap();
                toggleFullscreen();
                setIsFullscreen(isFullscreenActive());
              }}
              className="p-2 rounded-xl border flex items-center justify-center hover:border-amber-500/50 transition-colors active:scale-95 shadow-xs text-amber-500 cursor-pointer"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              title={isFullscreen ? 'ออกจากโหมดเต็มจอ' : 'เปิดโหมดแอปเต็มจอ (ซ่อนแถบเบราว์เซอร์)'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4 text-amber-500" />
              ) : (
                <Maximize2 className="w-4 h-4 text-amber-500" />
              )}
            </button>

            {/* 📱 Install App Button */}
            <button
              type="button"
              onClick={() => {
                sound.tap();
                if (deferredPrompt) {
                  triggerInstall();
                } else {
                  setIsInstallModalOpen(true);
                }
              }}
              className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-xs active:scale-95 transition-all flex items-center gap-1 cursor-pointer"
              title="สร้างไอคอนที่หน้าจอมือถือ / ติดตั้งแอป"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">{t('installApp')}</span>
            </button>

            {/* Theme Selector */}
            <button
              type="button"
              onClick={() => {
                sound.tap();
                setIsThemeModalOpen(true);
              }}
              className="p-2 rounded-xl border flex items-center justify-center hover:border-amber-500/50 transition-colors active:scale-95 shadow-xs text-amber-500 cursor-pointer"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              title="เปลี่ยนธีมร้านค้า"
            >
              <Palette className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Mobile Language Selector */}
          <div className="md:hidden">
            <LanguageSelector language={language} onLanguageChange={setLanguage} compact={true} />
          </div>

          {/* Mobile Hamburger Menu Toggle Button (Visible on mobile) */}
          <button
            type="button"
            onClick={() => {
              sound.tap();
              setIsHamburgerOpen(!isHamburgerOpen);
            }}
            className="p-1.5 sm:p-2 rounded-xl border flex items-center justify-center hover:border-amber-500/50 transition-colors active:scale-95 shadow-xs text-amber-500 md:hidden cursor-pointer"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            title="เมนูตัวเลือกเพิ่มเติม"
          >
            {isHamburgerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Ready-to-Login Customer VIP Banner (Visible when not logged in as member) */}
      {!currentCustomerMember && (
        <div
          className="border-b px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs shrink-0 z-10 transition-colors bg-amber-500/10 border-amber-500/20"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0 text-xs">
              👑
            </span>
            <div className="min-w-0">
              <span className="font-bold text-[11px] sm:text-xs text-amber-600 dark:text-amber-400 block leading-tight truncate">
                สมาชิก VIP สะสมแต้ม 10 แก้ว ฟรี 1 แก้ว
              </span>
              <span className="text-[10px] opacity-70 leading-none block truncate">
                เข้าสู่ระบบด้วยเบอร์โทร & PIN 4 หลัก เพื่อรับสิทธิพิเศษ
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.tap();
              setMemberNotice('กรอกเบอร์โทรและรหัส PIN 4 หลักเพื่อเข้าสู่ระบบสมาชิก');
              setIsMemberModalOpen(true);
            }}
            className="px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1 shrink-0 active:scale-95 transition-all shadow-xs"
          >
            <Lock className="w-3 h-3 text-slate-950" />
            <span>เข้าสู่ระบบ</span>
          </button>
        </div>
      )}

      {/* 2. MAIN MOBILE APP VIEWS (Scrollable Content Area) */}
      <main className="flex-1 overflow-y-auto no-scrollbar pb-36 sm:pb-28 w-full max-w-full">
        <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
          {/* TAB 1: HOME DASHBOARD (Directly inspired by reference mobile app UI) */}
          {activeTab === 'home' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {/* Hero Banner Card with Illustration & Quick Metric Overlays */}
              <div className="relative rounded-3xl overflow-hidden border shadow-lg" style={{ borderColor: 'var(--border-subtle)' }}>
                <div
                  className="h-44 sm:h-56 w-full bg-cover bg-center relative"
                  style={{
                    backgroundImage: `url('https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1200&q=80')`
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />
                  <div className="absolute inset-0 p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/90 text-slate-950 shadow-sm flex items-center gap-1 font-mono uppercase">
                        <Sparkles className="w-3 h-3" />
                        <span>ARTISAN CAFE & BOBA</span>
                      </span>
                      <div className="flex items-center gap-1 text-[11px] text-white/90 bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10 font-semibold">
                        <Clock className="w-3 h-3 text-emerald-400" />
                        <span>09:00 - 20:00 น.</span>
                      </div>
                    </div>

                    <div>
                      <h2 className="vip-txt-store text-xl sm:text-2xl font-black leading-tight">
                        {currentStore?.storeName || 'IAM POS'}
                      </h2>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="vip-branch-pill">
                          <Store className="w-2.5 h-2.5 text-sky-400 shrink-0 vip-ico-twinkle vip-ico-twink" />
                          <span className="vip-txt-branch">{activeBranch?.name || 'สาขาหลัก'}</span>
                        </span>
                        <span className="text-xs text-slate-200/90 line-clamp-1">
                          • เครื่องดื่มคราฟต์สดใหม่ ชงแก้วต่อแก้ว
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Overlaid Quick Info Cards (Status & Queue) */}
                <div
                  className="grid grid-cols-2 gap-2.5 p-3 border-t"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="p-3 rounded-2xl border flex items-center gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
                      <Wifi className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] opacity-70">{t('baristaStatus')}</div>
                      <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400 truncate">
                        {t('openReady')}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl border flex items-center gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
                      <Clock3 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] opacity-70">{t('estWait')}</div>
                      <div className="font-bold text-xs text-amber-500 truncate">
                        {t('waitMinutes')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Member VIP Rewards Card (Inspired by right screen of reference) */}
              <div
                className="border rounded-3xl p-5 shadow-md relative overflow-hidden space-y-3"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center">
                      <Award className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-xs text-amber-600 dark:text-amber-400">
                      {currentCustomerMember ? currentCustomerMember.tier : t('memberRewardsCard')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      if (currentCustomerMember) {
                        setActiveTab('member');
                      } else {
                        setIsMemberModalOpen(true);
                      }
                    }}
                    className="text-xs font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1 hover:underline"
                  >
                    <span>{currentCustomerMember ? t('viewPrivileges') : t('freeRegister')}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-baseline justify-between pt-1">
                  <div>
                    <div className="text-2xl sm:text-3xl font-black font-['Space_Grotesk'] leading-none">
                      {currentCustomerMember ? `${currentCustomerMember.stamps * 100 + 490} pts` : '0 pts'}
                    </div>
                    <div className="text-[11px] opacity-70 mt-1">
                      {currentCustomerMember
                        ? `${t('earnMoreStamps')} ${10 - currentCustomerMember.stamps} ${t('cupsToFree')}`
                        : `10 ${t('cupsToFree')}`}
                    </div>
                  </div>

                  {/* Stamp progress badge */}
                  <div className="text-right">
                    <span className="text-xs font-black text-amber-500 tabular-nums">
                      {currentCustomerMember ? currentCustomerMember.stamps : 0} / 10
                    </span>
                    <span className="text-[10px] opacity-70 ml-1">{t('stampCount')}</span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-slate-500/20 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-amber-600 h-2.5 rounded-full transition-all duration-500 shadow-xs"
                    style={{
                      width: `${currentCustomerMember ? Math.min(100, currentCustomerMember.stamps * 10) : 5}%`
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setActiveTab('menu');
                    }}
                    className="py-2.5 rounded-xl border font-bold text-center hover:border-amber-500/50 transition-colors"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  >
                    {t('howToCollectStamps')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      if (currentCustomerMember) {
                        setActiveTab('member');
                      } else {
                        setIsMemberModalOpen(true);
                      }
                    }}
                    className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-center shadow-xs active-press transition-colors"
                  >
                    {t('redeemRewards')}
                  </button>
                </div>
              </div>

              {/* Quick Actions Grid (Like middle screen of reference) */}
              <div className="space-y-2.5">
                <h3 className="font-bold text-sm">{t('quickActions')}</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setActiveTab('menu');
                    }}
                    className="p-3.5 rounded-2xl border text-left flex flex-col justify-between space-y-2 hover:border-amber-500/50 active-press transition-all shadow-xs"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                      <Flame className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold">เมนูแนะนำ Signature</div>
                      <div className="text-[10px] text-amber-500 font-semibold mt-0.5">+15 แต้ม</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      if (deferredPrompt) {
                        triggerInstall();
                      } else {
                        setIsInstallModalOpen(true);
                      }
                    }}
                    className="p-3.5 rounded-2xl border text-left flex flex-col justify-between space-y-2 hover:border-amber-500/50 active-press transition-all shadow-xs"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 flex items-center justify-center">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold">ติดตั้งแอปหน้าจอ</div>
                      <div className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold mt-0.5">
                        สร้างไอคอนมือถือ
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setActiveTab('queue');
                    }}
                    className="p-3.5 rounded-2xl border text-left flex flex-col justify-between space-y-2 hover:border-amber-500/50 active-press transition-all shadow-xs"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold">ติดตามคิว & สลิป</div>
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                        เช็คสถานะสด
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      toggleFullscreen();
                      setIsFullscreen(isFullscreenActive());
                    }}
                    className="p-3.5 rounded-2xl border text-left flex flex-col justify-between space-y-2 hover:border-amber-500/50 active-press transition-all shadow-xs"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                      {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
                    </div>
                    <div>
                      <div className="font-bold">{isFullscreen ? 'ย่อหน้าต่าง' : 'เปิดแอปเต็มจอ'}</div>
                      <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                        {isFullscreen ? 'แสดงแถบปกติ' : 'ซ่อนแถบมือถือ'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Category Pills Slider with Left/Right (< >) Controls on Home Screen */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm">{t('categoriesTitle')}</h3>
                </div>

                <div className="flex items-center gap-1.5 w-full">
                  {/* Left Scroll Button (<) */}
                  <button
                    type="button"
                    onClick={() => scrollCategoryHome(-180)}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 hover:scale-105 cursor-pointer vip-arrow-btn"
                    title="เลื่อนหมวดหมู่ไปทางซ้าย"
                    aria-label="เลื่อนซ้าย"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-current" />
                  </button>

                  <div
                    ref={homeCatScrollRef}
                    className="flex gap-2 overflow-x-auto no-scrollbar pb-1 px-0.5 flex-1 scroll-smooth"
                  >
                    {categories.map((cat) => {
                      const active = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          onClick={() => {
                            sound.tap();
                            setSelectedCategory(cat.id);
                            setActiveTab('menu');
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all active-press flex items-center gap-2 border shrink-0 ${
                            active
                              ? 'text-slate-950 font-bold shadow-md ring-2 ring-white/20'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={
                            active
                              ? { backgroundColor: 'var(--accent-color, #F59E0B)', borderColor: 'var(--accent-color, #F59E0B)' }
                              : { backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }
                          }
                        >
                          {cat.image ? (
                            <img
                              src={cat.image}
                              alt={cat.name}
                              className="w-4 h-4 rounded-md object-cover shrink-0"
                            />
                          ) : null}
                          <span>{getCategoryName(cat, language)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Scroll Button (>) */}
                  <button
                    type="button"
                    onClick={() => scrollCategoryHome(180)}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 hover:scale-105 cursor-pointer vip-arrow-btn animate-pulse"
                    title="เลื่อนหมวดหมู่ไปทางขวา"
                    aria-label="เลื่อนขวา"
                  >
                    <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-current" />
                  </button>
                </div>
              </div>

              {/* Featured Drinks Carousel / Grid (Like reference bottom section) */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm">{t('recommendedMenu')}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setActiveTab('menu');
                    }}
                    className="text-xs font-semibold text-amber-500 hover:underline flex items-center gap-1"
                  >
                    <span>{t('viewAllMenu')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {featuredDrinks.map((drink) => {
                    const availability = isDrinkAvailable(drink);
                    return (
                      <div
                        key={drink.id}
                        onClick={() => {
                          if (!availability.available) {
                            sound.alert();
                            setModernDialog({
                              type: 'warning',
                              title: 'วัตถุดิบหมดชั่วคราว',
                              message: `ขออภัย: วัตถุดิบหมด (${availability.missingItem})`,
                              confirmText: 'รับทราบ',
                              onConfirm: () => setModernDialog(null)
                            });
                            return;
                          }
                          sound.tap();
                          setCustomizingDrink(drink);
                        }}
                        className={`border rounded-2xl p-3 flex flex-col justify-between hover:border-amber-500/60 cursor-pointer active-press transition-all shadow-xs group relative overflow-hidden ${
                          (drink.badge || drink.originalPrice) ? 'card-highlight-premium' : ''
                        }`}
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          borderColor: (drink.badge || drink.originalPrice) ? undefined : 'var(--border-subtle)'
                        }}
                      >
                        {/* Sweeping light beam for special drinks (แบบดั้งเดิม) */}
                        {(drink.badge || drink.originalPrice) && (
                          <div className="card-light-beam" />
                        )}
                        {drink.badge && (() => {
                          const eff = getBadgeEffect(drink.badge);
                          return (
                            <span className={`absolute top-2 right-2 z-10 text-[10px] font-black px-2.5 py-0.5 rounded-full ${eff ? eff.badgeClass : 'badge-glow-premium'} flex items-center gap-1`}>
                              <Sparkles className="w-2.5 h-2.5 text-yellow-200 animate-spin" style={{ animationDuration: '3s' }} />
                              <span>{drink.badge}</span>
                            </span>
                          );
                        })()}
                        {drink.image ? (
                          <div className="w-full h-28 sm:h-32 rounded-xl overflow-hidden mb-2 bg-black/10 relative">
                            <img
                              src={drink.image}
                              alt={drink.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <span className="absolute bottom-1.5 left-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 shadow-xs">
                              +{drink.points || 5} แต้ม
                            </span>
                          </div>
                        ) : (
                          <div className="py-2 flex flex-col items-center justify-center">
                            <DrinkCupIcon
                              color={drink.color}
                              hasBoba={drink.category === 'milktea'}
                              className="w-14 h-14"
                              category={drink.category}
                            />
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-500 mt-1">
                              +{drink.points || 5} แต้ม
                            </span>
                          </div>
                        )}

                        <div>
                          {(() => {
                            const eff = getBadgeEffect(drink.badge);
                            const displayName = getMenuItemName(drink, language);
                            const subName = language === 'th' ? drink.nameEn : (language === 'zh' ? drink.nameEn || drink.name : drink.name);
                            return (
                              <h4 className="font-bold text-xs sm:text-sm line-clamp-1 flex items-center gap-1.5">
                                {eff && <span className={`${eff.iconClass || ''} shrink-0`}>{eff.icon}</span>}
                                <span className={eff ? eff.textClass : ''}>{displayName}</span>
                              </h4>
                            );
                          })()}
                          <p className="text-[11px] opacity-60 line-clamp-1">{language === 'th' ? drink.nameEn : (language === 'zh' ? drink.nameEn || drink.name : drink.name)}</p>
                        </div>

                        <div
                          className="mt-2.5 pt-2 border-t flex items-center justify-between"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <div className="flex flex-col">
                            {drink.originalPrice && Number(drink.originalPrice) > Number(drink.price) ? (
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-[11px] line-through opacity-50 text-slate-400 tabular-nums">
                                  {drink.originalPrice}฿
                                </span>
                                <span className="font-black text-sm tabular-nums text-rose-500 dark:text-rose-400">
                                  {drink.price} <span className="text-xs font-normal opacity-70">฿</span>
                                </span>
                              </div>
                            ) : (
                              <span className="font-black text-sm tabular-nums">
                                {drink.price} <span className="text-xs font-normal opacity-60">฿</span>
                              </span>
                            )}
                            {drink.originalPrice && Number(drink.originalPrice) > Number(drink.price) && (
                              <span className="text-[9px] font-bold text-rose-500 -mt-0.5">
                                ลด {Number(drink.originalPrice) - Number(drink.price)}฿
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="w-7 h-7 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center font-bold"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MENU CATALOG (Full Responsive Width - Squeezing Issue Fixed!) */}
          {activeTab === 'menu' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Active Promotion Banner Chip (Requirement 7) */}
              {promotions && promotions.filter((p) => p.isActive).length > 0 && (
                <div
                  onClick={() => {
                    sound.tap();
                    const firstPromo = promotions.find((p) => p.isActive);
                    setSelectedPromo(firstPromo);
                    setIsPromoModalOpen(true);
                  }}
                  className="cursor-pointer bg-gradient-to-r from-amber-500/20 via-rose-500/15 to-purple-500/20 border border-amber-500/40 rounded-2xl p-3 flex items-center justify-between text-xs font-medium hover:border-amber-500 transition-all shadow-xs hover:shadow-md"
                >
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-black text-[10px] animate-pulse shrink-0">
                      PROMO 🔥
                    </span>
                    <span className="truncate font-bold text-slate-900 dark:text-white">
                      {promotions.find((p) => p.isActive)?.title}
                    </span>
                  </div>
                  <span className="text-[11px] text-amber-500 font-bold shrink-0 flex items-center gap-1 ml-2">
                    ดูโปรโมชั่น <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              )}

              {/* Search Bar */}
              <div
                className="flex items-center gap-2 border rounded-2xl px-3.5 py-2.5 shadow-xs"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <Search className="w-4 h-4 opacity-50 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="w-full bg-transparent text-xs focus:outline-none placeholder:opacity-50"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="opacity-50 hover:opacity-100">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Category Pills Slider with Left/Right (< >) Controls */}
              <div className="flex items-center gap-1.5 w-full">
                {/* Scroll Left Button (<) */}
                <button
                  type="button"
                  onClick={() => scrollCategoryMenu(-180)}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 hover:scale-105 cursor-pointer vip-arrow-btn"
                  title="เลื่อนหมวดหมู่ไปทางซ้าย"
                  aria-label="เลื่อนซ้าย"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-current" />
                </button>

                <div
                  ref={menuCatScrollRef}
                  className="flex gap-2 overflow-x-auto no-scrollbar pb-1 px-0.5 flex-1 scroll-smooth"
                >
                  {categories.map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => {
                          sound.tap();
                          setSelectedCategory(cat.id);
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all active-press flex items-center gap-2 border shrink-0 ${
                          active
                            ? 'text-slate-950 font-bold shadow-md ring-2 ring-white/20'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                        style={
                          active
                            ? { backgroundColor: 'var(--accent-color, #F59E0B)', borderColor: 'var(--accent-color, #F59E0B)' }
                            : { backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }
                        }
                      >
                        {cat.image ? (
                          <img
                            src={cat.image}
                            alt={cat.name}
                            className="w-4 h-4 rounded-md object-cover shrink-0"
                          />
                        ) : null}
                        <span>{getCategoryName(cat, language)}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Scroll Right Button (>) */}
                <button
                  type="button"
                  onClick={() => scrollCategoryMenu(180)}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 hover:scale-105 cursor-pointer vip-arrow-btn animate-pulse"
                  title="เลื่อนหมวดหมู่ไปทางขวา"
                  aria-label="เลื่อนขวา"
                >
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-current" />
                </button>
              </div>

              {/* Drinks Grid - Responsive 2 to 4 columns */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {filteredDrinks.map((drink) => {
                  const availability = isDrinkAvailable(drink);
                  const isAvailable = availability.available;
                  const eff = getBadgeEffect(drink.badge);

                  return (
                    <div
                      key={drink.id}
                      onClick={() => {
                        if (!isAvailable) {
                          sound.alert();
                          setModernDialog({
                            type: 'warning',
                            title: 'สินค้าไม่พร้อมจำหน่าย',
                            message: `ขออภัย: ${availability.missingItem}`,
                            confirmText: 'รับทราบ',
                            onConfirm: () => setModernDialog(null)
                          });
                          return;
                        }
                        sound.tap();
                        setCustomizingDrink(drink);
                      }}
                      className={`border rounded-2xl p-3 flex flex-col justify-between transition-all active-press relative group shadow-xs hover:shadow-lg overflow-hidden ${
                        !isAvailable
                          ? 'border-rose-500/40 opacity-60 cursor-not-allowed'
                          : 'cursor-pointer hover:border-amber-500/60'
                      } ${(drink.badge || drink.originalPrice) ? 'card-highlight-premium' : ''}`}
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: (drink.badge || drink.originalPrice) ? undefined : 'var(--border-subtle)'
                      }}
                    >
                      {/* Sweeping light beam for special drinks (แบบดั้งเดิม) */}
                      {(drink.badge || drink.originalPrice) && (
                        <div className="card-light-beam" />
                      )}
                      {!isAvailable ? (
                        <span className="absolute top-2.5 right-2.5 z-10 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white shadow-xs">
                          วัตถุดิบหมด
                        </span>
                      ) : drink.badge ? (
                        <span className={`absolute top-2.5 right-2.5 z-10 text-[10px] font-black px-2.5 py-0.5 rounded-full ${eff ? eff.badgeClass : 'badge-glow-premium'} flex items-center gap-1`}>
                          <Sparkles className="w-2.5 h-2.5 text-yellow-200 animate-spin" style={{ animationDuration: '3s' }} />
                          <span>{drink.badge}</span>
                        </span>
                      ) : null}

                      {drink.image ? (
                        <div className="w-full h-32 sm:h-36 rounded-xl overflow-hidden mb-2.5 bg-black/5 dark:bg-black/20 relative">
                          <img
                            src={drink.image}
                            alt={drink.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {drink.points !== undefined && (
                            <span className="absolute bottom-1.5 left-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 shadow-xs">
                              +{drink.points || 5} แต้ม
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="py-2 flex flex-col items-center justify-center relative">
                          <DrinkCupIcon
                            color={drink.color}
                            hasBoba={drink.category === 'milktea'}
                            className="w-16 h-16"
                            category={drink.category}
                          />
                          {drink.points !== undefined && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-500 mt-1">
                              +{drink.points || 5} แต้ม
                            </span>
                          )}
                        </div>
                      )}

                      <div>
                        {(() => {
                          const displayName = getMenuItemName(drink, language);
                          const subName = language === 'th' ? drink.nameEn : (language === 'zh' ? drink.nameEn || drink.name : drink.name);
                          return (
                            <>
                              <h4 className="font-bold text-xs sm:text-sm line-clamp-1 flex items-center gap-1.5">
                                {eff && <span className={`${eff.iconClass || ''} shrink-0`}>{eff.icon}</span>}
                                <span className={eff ? eff.textClass : ''}>{displayName}</span>
                              </h4>
                              <p className="text-[11px] opacity-65 line-clamp-1">{subName}</p>
                            </>
                          );
                        })()}
                        {!isAvailable && (
                          <p className="text-[10px] text-rose-500 font-medium mt-0.5 line-clamp-1">
                            {availability.missingItem}
                          </p>
                        )}
                      </div>

                      <div
                        className="mt-3 pt-2.5 border-t flex items-center justify-between"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex flex-col">
                          {drink.originalPrice && Number(drink.originalPrice) > Number(drink.price) ? (
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-xs sm:text-sm line-through opacity-50 text-slate-400 tabular-nums">
                                {drink.originalPrice}฿
                              </span>
                              <span className="text-sm sm:text-base font-black tabular-nums text-rose-500 dark:text-rose-400">
                                {drink.price} <span className="text-xs font-normal opacity-70">฿</span>
                              </span>
                            </div>
                          ) : (
                            <span className="text-sm sm:text-base font-black tabular-nums">
                              {drink.price} <span className="text-xs font-normal opacity-60">฿</span>
                            </span>
                          )}
                          {drink.originalPrice && Number(drink.originalPrice) > Number(drink.price) && (
                            <span className="text-[10px] font-bold text-rose-500 -mt-0.5">
                              ลด {Number(drink.originalPrice) - Number(drink.price)}฿
                            </span>
                          )}
                        </div>
                        <button
                          disabled={!isAvailable}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center font-bold transition-transform active:scale-95 ${
                            !isAvailable
                              ? 'bg-slate-400/20 text-slate-400'
                              : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-slate-950'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: QUEUE & LIVE ORDERS TRACKER & HISTORY */}
          {activeTab === 'queue' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-white/10">
                <div>
                  <h2 className="text-base sm:text-lg font-bold">{t('myOrderHistory')}</h2>
                  <p className="text-xs opacity-70">ติดตามสถานะคิวสดๆ และเปิดดูประวัติคำสั่งซื้อพร้อมสลิปโอนเงินย้อนหลัง</p>
                </div>
                {/* Sub-tab pills */}
                <div className="flex items-center p-1 rounded-xl bg-slate-200/60 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700/80 text-xs font-bold shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setQueueSubTab('active');
                    }}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                      queueSubTab === 'active'
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'opacity-70 hover:opacity-100 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{t('activeQueues')} ({activeQueues.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setQueueSubTab('history');
                    }}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                      queueSubTab === 'history'
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'opacity-70 hover:opacity-100 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{t('myOrderHistory')} ({myOrders.length})</span>
                  </button>
                </div>
              </div>

              {/* Order List rendering based on sub-tab */}
              {queueSubTab === 'active' && activeQueues.length === 0 ? (
                <div
                  className="border rounded-2xl p-8 sm:p-10 text-center opacity-85 space-y-3"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <Clock className="w-12 h-12 mx-auto opacity-50 text-amber-500" />
                  <h3 className="font-bold text-sm">ไม่มีคิวเครื่องดื่มที่กำลังรอชงขณะนี้</h3>
                  <p className="text-xs opacity-70">
                    ออเดอร์ก่อนหน้านี้ของคุณถูกจัดทำเรียบร้อยแล้ว หรือสามารถดูรายการย้อนหลังได้ที่แท็บประวัติ
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {myOrders.length > 0 && (
                      <button
                        onClick={() => {
                          sound.tap();
                          setQueueSubTab('history');
                        }}
                        className="px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer shadow-sm hover:bg-amber-400 transition-colors"
                      >
                        📋 ดูประวัติคำสั่งซื้อทั้งหมด ({myOrders.length} รายการ)
                      </button>
                    )}
                    <button
                      onClick={() => {
                        sound.tap();
                        setActiveTab('menu');
                      }}
                      className="px-4 py-2.5 rounded-xl border border-amber-500/40 text-amber-500 font-bold text-xs cursor-pointer hover:bg-amber-500/10 transition-colors"
                    >
                      สั่งเครื่องดื่มเพิ่ม
                    </button>
                  </div>
                </div>
              ) : queueSubTab === 'history' && myOrders.length === 0 ? (
                <div
                  className="border rounded-2xl p-8 sm:p-10 text-center opacity-85 space-y-3"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <Clock className="w-12 h-12 mx-auto opacity-40 text-amber-500" />
                  <h3 className="font-bold text-sm">ยังไม่มีประวัติการสั่งซื้อ</h3>
                  <p className="text-xs opacity-70">เลือกเมนูเครื่องดื่มและสั่งซื้อเพื่อติดตามคิวและเก็บประวัติสลิปได้ที่นี่</p>
                  <button
                    onClick={() => {
                      sound.tap();
                      setActiveTab('menu');
                    }}
                    className="mt-2 px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    เริ่มสั่งเครื่องดื่ม
                  </button>
                </div>
              ) : (
                (queueSubTab === 'active' ? activeQueues : myOrders).map((ord) => {
                  const isPendingSlip = ord.status === 'pending_payment' || (!ord.slipVerified && !ord.queueNo);
                  const isReady = ord.status === 'ready';
                  const isBrewing = ord.status === 'brewing';
                  const isCancelled = ord.status === 'cancelled';
                  const isCompleted = ord.status === 'completed';

                  return (
                    <div
                      key={ord.orderNo}
                      className={`border rounded-2xl p-4 sm:p-5 shadow-md transition-all space-y-3.5 ${
                        isReady
                          ? 'border-emerald-500 ring-2 ring-emerald-500/40'
                          : isBrewing
                          ? 'border-amber-500 ring-1 ring-amber-500/30'
                          : isPendingSlip
                          ? 'border-purple-500/50 ring-1 ring-purple-500/20'
                          : ''
                      }`}
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: !isReady && !isBrewing && !isPendingSlip ? 'var(--border-subtle)' : undefined
                      }}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-12 h-12 rounded-xl border flex items-center justify-center font-black font-mono shrink-0 ${
                              isPendingSlip
                                ? 'bg-purple-500/20 border-purple-500/40 text-purple-600 dark:text-purple-300 text-xs text-center leading-tight'
                                : isReady
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-500 text-lg'
                                : isBrewing
                                ? 'bg-amber-500/20 border-amber-500 text-amber-500 text-lg'
                                : 'bg-slate-500/20 border-slate-500/40 text-slate-400 text-base'
                            }`}
                          >
                            {isPendingSlip ? 'รอคิว' : (ord.queueNo || 'Q-01')}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm">{ord.orderNo}</span>
                              {ord.tableNo && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30">
                                  🍽️ โต๊ะ #{ord.tableNo}
                                </span>
                              )}
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-500/20 opacity-75">
                                {ord.displayDate || ord.createdAt?.split('T')[0] || 'วันนี้'}
                              </span>
                            </div>
                            <div className="text-[11px] opacity-70 mt-0.5">{ord.pickupTimeDisplay}</div>
                          </div>
                        </div>

                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full ${
                            isPendingSlip
                              ? 'bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/40'
                              : isReady
                              ? 'bg-emerald-600 text-white animate-pulse'
                              : isBrewing
                              ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                              : isCancelled
                              ? 'bg-rose-500/20 text-rose-500'
                              : isCompleted
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                              : 'bg-slate-500/20 opacity-80'
                          }`}
                        >
                          {isPendingSlip
                            ? '⏳ รอร้านตรวจสอบสลิป & ออกคิว'
                            : isReady
                            ? '🎉 พร้อมรับเครื่องดื่มแล้ว!'
                            : isBrewing
                            ? '🍃 กำลังชงเครื่องดื่ม...'
                            : isCancelled
                            ? 'ยกเลิกแล้ว'
                            : isCompleted
                            ? '✅ รับเครื่องดื่มแล้ว'
                            : 'รับออเดอร์แล้ว'}
                        </span>
                      </div>

                      {/* Info Banner when pending slip verification */}
                      {isPendingSlip && (
                        <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs flex items-center gap-2.5 text-purple-700 dark:text-purple-300">
                          <Clock3 className="w-4 h-4 shrink-0 animate-pulse text-purple-500" />
                          <div>
                            <strong className="block font-bold">สลิปส่งถึงร้านค้าแล้ว รอตรวจสอบเพื่อออกคิว</strong>
                            <span className="text-[11px] opacity-80">
                              เมื่อพนักงานกดยืนยันสลิป ระบบจะสร้างหมายเลขคิวชง และแจ้งเตือนให้คุณทราบทันทีค่ะ
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Stepper (for active or completed orders) */}
                      {!isCancelled && (
                        <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                          <div
                            className={`p-2 rounded-lg border ${
                              isPendingSlip
                                ? 'bg-purple-500/20 border-purple-500 text-purple-600 dark:text-purple-400 font-bold'
                                : ['received', 'brewing', 'ready', 'completed'].includes(ord.status)
                                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold'
                                : 'opacity-40 border-slate-500/20'
                            }`}
                          >
                            {isPendingSlip ? '1. รอตรวจสลิป' : '1. รับออเดอร์'}
                          </div>
                          <div
                            className={`p-2 rounded-lg border ${
                              !isPendingSlip && ['brewing', 'ready', 'completed'].includes(ord.status)
                                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400 font-bold'
                                : 'opacity-40 border-slate-500/20'
                            }`}
                          >
                            2. กำลังชง
                          </div>
                          <div
                            className={`p-2 rounded-lg border ${
                              !isPendingSlip && ['ready', 'completed'].includes(ord.status)
                                ? 'bg-emerald-600 text-white font-bold'
                                : 'opacity-40 border-slate-500/20'
                            }`}
                          >
                            3. พร้อมรับ
                          </div>
                          <div
                            className={`p-2 rounded-lg border ${
                              !isPendingSlip && ord.status === 'completed'
                                ? 'bg-sky-500/20 border-sky-500 text-sky-600 dark:text-sky-400 font-bold'
                                : 'opacity-40 border-slate-500/20'
                            }`}
                          >
                            4. สำเร็จ
                          </div>
                        </div>
                      )}

                      {/* Prominent Attached Transfer Slip Card */}
                      {ord.slipImage && (
                        <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={ord.slipImage}
                              alt="สลิปโอนเงิน"
                              className="w-12 h-12 object-cover rounded-xl border border-purple-500/40 shadow-sm shrink-0 cursor-pointer hover:scale-105 transition-transform"
                              onClick={() => setPreviewSlipImage(ord.slipImage)}
                            />
                            <div>
                              <div className="text-xs font-bold text-purple-600 dark:text-purple-300 flex items-center gap-1">
                                <Camera className="w-3.5 h-3.5" />
                                <span>หลักฐานสลิปโอนเงินที่แนบไว้</span>
                              </div>
                              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                {ord.slipVerified ? '✅ ทางร้านตรวจสอบยอดถูกต้องแล้ว' : '⏳ รอทางร้านตรวจสอบยอดเงิน'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              sound.tap();
                              setPreviewSlipImage(ord.slipImage);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>ดูสลิปเต็มจอ</span>
                          </button>
                        </div>
                      )}

                      {/* Drink items breakdown */}
                      <div className="rounded-xl p-3 space-y-1.5 text-xs" style={{ backgroundColor: 'var(--bg-main)' }}>
                        {(ord.items || []).map((item, i) => (
                          <div key={i} className="flex justify-between items-start">
                            <div>
                              <span className="font-semibold">{item.name}</span>
                              <span className="text-[11px] opacity-75 ml-1">
                                ({item.size} • หวาน {item.sweetness}% • น้ำแข็ง {item.ice})
                              </span>
                              {item.toppings && item.toppings.length > 0 && (
                                <div className="text-[10px] text-amber-500">
                                  + ท็อปปิ้ง: {item.toppings.join(', ')}
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0 ml-2">
                              <span className="opacity-70 mr-2">x{item.quantity}</span>
                              <span className="font-bold tabular-nums">{item.totalPrice} ฿</span>
                            </div>
                          </div>
                        ))}
                        <div
                          className="pt-2 border-t flex justify-between font-bold"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <span>ยอดรวม ({ord.paymentOption === 'deposit' ? 'มัดจำ 50%' : 'ชำระเต็ม'}):</span>
                          <span className="text-amber-500 tabular-nums font-black text-sm">{ord.totalAmount} ฿</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              sound.tap();
                              setReceiptOrder(ord);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold hover:border-amber-500/50 transition-colors shadow-2xs cursor-pointer"
                            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                          >
                            <Printer className="w-3.5 h-3.5 text-amber-500" />
                            <span>ดูใบเสร็จรับเงิน (80mm)</span>
                          </button>

                          <button
                            onClick={() => {
                              sound.tap();
                              setActiveChatOrderNo(ord.orderNo);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-600 dark:text-purple-300 text-xs font-semibold border border-purple-500/30 transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>แชทถามร้าน</span>
                          </button>
                        </div>

                        {ord.status === 'received' && (
                          <button
                            onClick={() => {
                              sound.tap();
                              setModernDialog({
                                type: 'confirm',
                                title: 'ยืนยันการยกเลิกออเดอร์',
                                message: `ต้องการยกเลิกออเดอร์ #${ord.queueNo || ord.orderNo} หรือไม่?`,
                                confirmText: 'ยืนยันยกเลิก',
                                cancelText: 'เก็บออเดอร์ไว้',
                                onConfirm: () => {
                                  cancelOrder(ord.orderNo, 'ลูกค้ายกเลิกผ่านหน้าจอออนไลน์');
                                  setModernDialog(null);
                                },
                                onCancel: () => setModernDialog(null)
                              });
                            }}
                            className="text-xs text-rose-500 hover:underline cursor-pointer"
                          >
                            ยกเลิกออเดอร์
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 4: MEMBER & REWARDS */}
          {activeTab === 'member' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {currentCustomerMember ? (
                <div className="space-y-5 max-w-xl mx-auto">
                  {/* VIP Pass Card */}
                  <div className="bg-gradient-to-br from-amber-600/30 via-purple-600/20 to-black/60 border border-purple-500/40 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
                    <div className="flex justify-between items-start gap-3">
                      <div className="flex items-center gap-3">
                        {currentCustomerMember.avatar ? (
                          <img
                            src={currentCustomerMember.avatar}
                            alt=""
                            className="w-14 h-14 rounded-2xl object-cover border-2 border-amber-400 shadow-md"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-400/50 flex items-center justify-center font-bold text-xl shadow-inner">
                            {currentCustomerMember.name?.charAt(0) || 'U'}
                          </div>
                        )}
                        <div>
                          <span className="text-[10px] font-bold tracking-widest text-amber-500 uppercase flex items-center gap-1">
                            <span>NEON BOBA VIP PASS</span>
                            {currentCustomerMember.provider && (
                              <span
                                className="text-[9px] px-1.5 py-0.2 rounded-full font-bold text-white uppercase ml-1"
                                style={{
                                  backgroundColor:
                                    currentCustomerMember.provider === 'line'
                                      ? '#06C755'
                                      : currentCustomerMember.provider === 'facebook'
                                      ? '#1877F2'
                                      : currentCustomerMember.provider === 'google'
                                      ? '#EA4335'
                                      : '#F59E0B'
                                }}
                              >
                                {currentCustomerMember.provider}
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-2 mt-1">
                            <h3 className="text-2xl font-black">{currentCustomerMember.name}</h3>
                            <button
                              type="button"
                              onClick={() => {
                                sound.tap();
                                setIsSocialAuthModalOpen(true);
                              }}
                              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-amber-400 transition cursor-pointer"
                              title="แก้ไขชื่อของคุณ"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          </div>
                          {currentCustomerMember.name && (currentCustomerMember.name.includes('สมาชิก LINE (') || currentCustomerMember.name.startsWith('สมาชิก LINE')) && (
                            <button
                              type="button"
                              onClick={() => {
                                sound.tap();
                                setIsSocialAuthModalOpen(true);
                              }}
                              className="mt-1 text-xs text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1.5 underline underline-offset-2 animate-pulse cursor-pointer"
                            >
                              <span>✏️ คลิกที่นี่เพื่อพิมพ์ชื่อเล่น/ชื่อ LINE ของคุณ</span>
                            </button>
                          )}
                          <div className="flex items-center gap-2 text-xs font-mono opacity-80 mt-1">
                            <span>{currentCustomerMember.phone && currentCustomerMember.phone !== '-' ? currentCustomerMember.phone : (currentCustomerMember.email || currentCustomerMember.id)}</span>
                            <span className="text-emerald-400 font-sans text-[10px] font-bold">✓ สมัครสมาชิกแล้ว</span>
                          </div>
                        </div>
                      </div>
                      <div className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-500 font-bold text-xs shrink-0">
                        {currentCustomerMember.tier || 'Member'}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-white/10">
                      <div className="flex justify-between text-xs mb-2">
                        <span className="opacity-70">บัตรสะสมแสตมป์แก้ว (10 แก้วฟรี 1)</span>
                        <span className="font-bold text-amber-500">{currentCustomerMember.stamps} / 10 ดวง</span>
                      </div>
                      <div className="grid grid-cols-5 gap-2.5">
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const isStamped = idx < currentCustomerMember.stamps;
                          return (
                            <div
                              key={idx}
                              className={`h-12 rounded-xl flex items-center justify-center border transition-all ${
                                isStamped
                                  ? 'bg-amber-500 border-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                                  : 'bg-black/20 border-white/10 opacity-40'
                              }`}
                            >
                              {isStamped ? (
                                <CupSoda className="w-6 h-6" />
                              ) : (
                                <span className="text-xs font-bold font-mono">{idx + 1}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Member Stats & Action buttons */}
                    <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-black/30 border border-white/10">
                        <div className="opacity-70 text-[11px]">คะแนนสะสมคงเหลือ</div>
                        <div className="text-xl font-black text-amber-400 mt-0.5 tabular-nums">
                          {currentCustomerMember.points || 0} <span className="text-xs font-normal opacity-70">pts</span>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/30 border border-white/10">
                        <div className="opacity-70 text-[11px]">สิทธิ์ฟรีที่ได้รับ</div>
                        <div className="text-xl font-black text-emerald-400 mt-0.5 tabular-nums">
                          {currentCustomerMember.freeCupVouchers || 0} <span className="text-xs font-normal opacity-70">แก้ว</span>
                        </div>
                      </div>
                    </div>

                    {/* Requirement 5: Membership Tier Ladder */}
                    <div className="mt-4 p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5 text-amber-400">
                          <Award className="w-4 h-4 text-amber-500" />
                          <span>ระดับสมาชิก & บันไดสิทธิพิเศษ (Tier Ladder)</span>
                        </span>
                        <span className="text-[11px] text-amber-300 font-bold">
                          ปัจจุบัน: {currentCustomerMember.tier || 'สมาชิกทั่วไป'}
                        </span>
                      </div>

                      <div className="space-y-2 pt-1">
                        {(membershipTiers || []).map((t, idx) => {
                          const isCurrent = (currentCustomerMember.tier || 'สมาชิกทั่วไป') === t.name;
                          const userPts = currentCustomerMember.points || 0;
                          const isReached = userPts >= (t.minPoints || 0);

                          return (
                            <div
                              key={t.id || idx}
                              className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                                isCurrent
                                  ? 'bg-amber-500/20 border-amber-500 text-white font-bold shadow-sm'
                                  : isReached
                                  ? 'bg-white/5 border-white/10 text-slate-300'
                                  : 'bg-black/20 border-white/5 text-slate-500 opacity-60'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-lg bg-black/40 flex items-center justify-center text-xs font-mono font-bold text-amber-400">
                                  {idx + 1}
                                </span>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-xs">{t.name}</span>
                                    {isCurrent && (
                                      <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 font-black">
                                        ระดับคุณ
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] opacity-75">{t.benefits || `ส่วนลด ${t.discountPercent || 0}%`}</div>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-xs font-mono font-bold text-amber-400">
                                  {t.minPoints > 0 ? `${t.minPoints} แต้ม` : 'เริ่มต้น'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Security & 4-Digit PIN Settings Card */}
                    <div className="mt-4 p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5 text-amber-400">
                          <Lock className="w-4 h-4 text-amber-500" />
                          <span>ความปลอดภัย & รหัส PIN 4 หลัก</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                          ผูกรหัส PIN แล้ว
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 space-y-1 pt-1">
                        <div className="flex justify-between items-center">
                          <span className="opacity-70">รหัส PIN ปัจจุบัน:</span>
                          <span className="font-mono tracking-widest text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                            •••• ({currentCustomerMember.pin || '1234'})
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="opacity-70">อีเมลสำหรับกู้คืน OTP:</span>
                          <span className="font-mono text-purple-300">
                            {maskEmail(currentCustomerMember.email) || currentCustomerMember.email}
                          </span>
                        </div>
                      </div>
                      <div className="pt-2 flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            sound.tap();
                            setForgotPhoneInput(currentCustomerMember.phone);
                            setForgotOtpStep(1);
                            setForgotError('');
                            setForgotSuccessMsg('');
                            setIsForgotPinModalOpen(true);
                          }}
                          className="flex-1 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors active-press"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-purple-300" />
                          <span>เปลี่ยนรหัส PIN 4 หลัก</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.tap();
                            setModernDialog({
                              type: 'confirm',
                              title: 'ยืนยันออกจากระบบสมาชิก',
                              message: 'คุณต้องการออกจากระบบสมาชิกนี้ใช่หรือไม่? (คุณยังสามารถสั่งเครื่องดื่มต่อในฐานะลูกค้าทั่วไปได้)',
                              confirmText: 'ออกจากระบบสมาชิก',
                              cancelText: 'ยกเลิก',
                              onConfirm: () => {
                                logoutCustomerMember();
                                setIsGuestBrowsing(false);
                                setModernDialog(null);
                                triggerNotification('ออกจากระบบสมาชิกแล้ว', 'กรุณาเข้าสู่ระบบด้วยเบอร์โทรและรหัส PIN', 'info');
                              },
                              onCancel: () => setModernDialog(null)
                            });
                          }}
                          className="py-2 px-3 rounded-xl border border-rose-500/30 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1 transition-colors active-press"
                          title="ออกจากระบบเพื่อกรอก PIN หรือสลับบัญชี"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>ออกจากระบบสมาชิก</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          sound.tap();
                          setActiveTab('menu');
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs active-press transition-colors shadow-xs text-center"
                      >
                        สั่งเครื่องดื่มสะสมแต้ม
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.tap();
                          logoutCustomerMember();
                          setIsGuestBrowsing(false);
                        }}
                        className="px-3 py-2.5 rounded-xl border border-white/20 hover:border-amber-400 text-slate-200 hover:text-amber-400 text-xs font-medium transition-colors"
                      >
                        สลับเบอร์สมาชิก
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="border rounded-3xl p-8 text-center max-w-md mx-auto space-y-4"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-500 border border-amber-500/40 mx-auto flex items-center justify-center">
                    <Award className="w-9 h-9" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold">เข้าสู่ระบบสมาชิกเพื่อสะสมแต้ม</h3>
                    <p className="text-xs opacity-70 mt-1">
                      สะสมแสตมป์ครบ 10 แก้ว แลกรับเครื่องดื่มฟรี 1 แก้วทันที พร้อมรับสิทธิพิเศษและแต้มสะสมทุกแก้ว
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setMemberNotice('เข้าสู่ระบบหรือสมัครสมาชิกใหม่เพื่อเริ่มสะสมแต้ม');
                      setIsMemberModalOpen(true);
                    }}
                    className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm shadow-md active-press transition-colors"
                  >
                    เข้าสู่ระบบ / สมัครสมาชิกใหม่ฟรี
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* 3. FLOATING BOTTOM CART BAR (On mobile/tablet when items are in cart) */}
      {cart.length > 0 && (
        <div className="fixed bottom-16 sm:bottom-20 left-3 right-3 sm:left-auto sm:right-6 sm:w-96 z-30 animate-in slide-in-from-bottom duration-200">
          <div className="bg-slate-950/95 text-white border border-amber-500/50 rounded-2xl p-3 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                {totalCups}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate">{t('yourCart')} ({totalCups} {t('cups')})</div>
                <div className="text-sm font-black text-amber-400 tabular-nums">{subtotal} ฿</div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsCartModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1 shadow-md active-press"
              >
                <span>{t('btnViewCart')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. NATIVE MOBILE APP FLOATING GLASS PILL DOCK */}
      <nav
        className="fixed bottom-3 sm:bottom-5 left-2.5 right-2.5 sm:left-1/2 sm:-translate-x-1/2 max-w-[460px] sm:w-[460px] mx-auto z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-slate-200/90 dark:border-white/10 rounded-full p-1 sm:p-1.5 flex items-center justify-between shadow-[0_12px_36px_rgba(0,0,0,0.28)] transition-all mb-[env(safe-area-inset-bottom,0px)]"
      >
        <button
          type="button"
          onClick={() => {
            sound.tap();
            setActiveTab('home');
          }}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 sm:py-1.5 px-1 sm:px-2 rounded-2xl sm:rounded-full min-w-0 transition-all duration-200 active:scale-95 text-center ${
            activeTab === 'home'
              ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-500 font-medium'
          }`}
        >
          <Home className="w-4 h-4 shrink-0" />
          <span className="text-[10px] sm:text-xs leading-tight">{t('homeTab')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.tap();
            setActiveTab('menu');
          }}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 sm:py-1.5 px-1 sm:px-2 rounded-2xl sm:rounded-full min-w-0 transition-all duration-200 active:scale-95 text-center ${
            activeTab === 'menu'
              ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-500 font-medium'
          }`}
        >
          <CupSoda className="w-4 h-4 shrink-0" />
          <span className="text-[10px] sm:text-xs leading-tight">{t('menuTab')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.tap();
            setActiveTab('queue');
          }}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 sm:py-1.5 px-1 sm:px-2 rounded-2xl sm:rounded-full min-w-0 transition-all duration-200 active:scale-95 text-center ${
            activeTab === 'queue'
              ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-500 font-medium'
          }`}
        >
          <div className="relative">
            <Clock className="w-4 h-4 shrink-0" />
            {activeOrderCount > 0 ? (
              <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[15px] h-[15px] rounded-full bg-emerald-500 text-white font-black text-[9px] flex items-center justify-center animate-pulse ring-1 ring-white/20 shadow-xs">
                {activeOrderCount}
              </span>
            ) : myOrders.length > 0 ? (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-1 ring-white/20 shadow-xs" />
            ) : null}
          </div>
          <span className="text-[10px] sm:text-xs leading-tight">
            {t('queueTab')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.tap();
            setActiveTab('member');
          }}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 sm:py-1.5 px-1 sm:px-2 rounded-2xl sm:rounded-full min-w-0 transition-all duration-200 active:scale-95 text-center ${
            activeTab === 'member'
              ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-500 font-medium'
          }`}
        >
          <Award className="w-4 h-4 shrink-0" />
          <span className="text-[10px] sm:text-xs leading-tight">{t('memberTab')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.tap();
            setIsCartModalOpen(true);
          }}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1 sm:py-1.5 px-1 sm:px-2 rounded-2xl sm:rounded-full min-w-0 transition-all duration-200 active:scale-95 text-center ${
            cart.length > 0
              ? 'bg-amber-500/20 text-amber-500 font-bold border border-amber-500/40'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-500 font-medium'
          }`}
        >
          <div className="relative">
            <ShoppingBag className="w-4 h-4 shrink-0" />
            {cart.length > 0 && (
              <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[15px] h-[15px] rounded-full bg-amber-500 text-slate-950 font-black text-[9px] flex items-center justify-center shadow-xs ring-1 ring-slate-950/20">
                {totalCups > 99 ? '99+' : totalCups}
              </span>
            )}
          </div>
          <span className="text-[10px] sm:text-xs leading-tight">{t('cartTab')}</span>
        </button>
      </nav>

      {/* 5. CART DRAWER / BOTTOM SHEET MODAL (Responsive for mobile & desktop) */}
      {isCartModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="border-t sm:border rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl transition-all"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="flex justify-between items-center border-b pb-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-base">{t('yourCart')} ({totalCups} {t('cups')})</h3>
                {tableNo && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30">
                    {t('table')} #{tableNo}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button onClick={() => setCart([])} className="text-xs text-rose-500 hover:underline mr-2">
                    {t('btnClearCart')}
                  </button>
                )}
                <button
                  onClick={() => setIsCartModalOpen(false)}
                  className="opacity-70 hover:opacity-100 p-1 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {cart.length === 0 ? (
                <div className="py-12 text-center opacity-60 space-y-2">
                  <CupSoda className="w-12 h-12 mx-auto opacity-40 text-amber-500" />
                  <p className="text-sm font-semibold">{t('cartEmpty')}</p>
                  <p className="text-xs opacity-70">{t('cartEmptyDesc')}</p>
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div
                    key={idx}
                    className="border rounded-2xl p-3 text-xs space-y-1.5 shadow-2xs"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex justify-between font-bold">
                      <span>
                        {item.name} ({item.size})
                      </span>
                      <span className="tabular-nums font-black text-amber-500">{item.totalPrice} ฿</span>
                    </div>
                    <div className="text-[11px] opacity-75">
                      หวาน {item.sweetness}%, {item.iceName}
                      {item.toppings?.length > 0 && `, ${item.toppings.map((t) => t.name).join('+')}`}
                    </div>
                    <div
                      className="flex justify-between items-center mt-2 pt-2 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="opacity-70">{t('totalCups')}: {item.quantity} {t('cups')}</span>
                      <button
                        onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-500 hover:underline text-[11px]"
                      >
                        ลบออก
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div
                className="pt-3 border-t space-y-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex justify-between items-center text-sm font-bold">
                  <span>{t('subtotal')}:</span>
                  <span className="text-xl text-amber-500 tabular-nums">{subtotal} ฿</span>
                </div>
                {totalPointsEarned > 0 && (
                  <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>จะได้รับแต้มสะสม +{totalPointsEarned} แต้ม</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleStartCheckout}
                  className="w-full py-3.5 rounded-2xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg active-press transition-all flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{t('btnCheckout')} ({subtotal} ฿)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. CHECKOUT MODAL (PromptPay QR + Slip Upload + Table Support) */}
      {showCheckoutDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="border rounded-3xl w-full max-w-lg p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto no-scrollbar shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="flex justify-between items-center border-b pb-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
                  <CreditCard className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base sm:text-lg">ยืนยันการสั่งจองเครื่องดื่ม</h3>
              </div>
              <button
                onClick={() => setShowCheckoutDrawer(false)}
                className="opacity-70 hover:opacity-100 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Verified Member Status Card (Mandatory Membership) */}
            {currentCustomerMember ? (
              <div
                className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 shadow-xs"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-500 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs truncate">{currentCustomerMember.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30 shrink-0">
                        {currentCustomerMember.tier || 'Gold Member'}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-70 font-mono mt-0.5">
                      เบอร์: {currentCustomerMember.phone}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right hidden xs:block">
                    <div className="text-xs font-black text-amber-500 tabular-nums">
                      {currentCustomerMember.points || 0} pts
                    </div>
                    <div className="text-[10px] opacity-60">{currentCustomerMember.stamps || 0}/10 ดวง</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setMemberNotice('สลับบัญชีสมาชิกหรือเปลี่ยนเบอร์โทรศัพท์');
                      setIsMemberModalOpen(true);
                    }}
                    className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline px-2 py-1 rounded-lg border border-purple-500/30"
                  >
                    สลับเบอร์
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/40 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-500 text-xs font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>ยังไม่ได้เข้าสู่ระบบสมาชิก (ไม่สามารถสั่งได้)</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sound.tap();
                    setMemberNotice('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบด้วยเบอร์โทรศัพท์ก่อนสั่งซื้อ เพื่อสะสมแต้มและติดตามคิว');
                    setPendingCheckout(true);
                    setIsMemberModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs shrink-0 shadow-xs"
                >
                  เข้าสู่ระบบ / สมัคร
                </button>
              </div>
            )}

            {/* Table Number & Order Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="opacity-70 block mb-1">หมายเลขโต๊ะ (กรณีทานที่ร้าน)</label>
                <input
                  type="text"
                  value={tableNo}
                  onChange={(e) => setTableNo(e.target.value)}
                  placeholder="เช่น โต๊ะ 01, โต๊ะ A2, หน้าบาร์"
                  className="w-full border rounded-xl px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="opacity-70 block mb-1">บันทึกเพิ่มเติมถึงบาริสต้า (ถ้ามี)</label>
                <input
                  type="text"
                  value={scheduledTime === '13:00' ? '' : scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  placeholder="เช่น แยกน้ำแข็ง, ขอหวานน้อยเป็นพิเศษ"
                  className="w-full border rounded-xl px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
            </div>

            {/* Pickup Mode */}
            <div>
              <label className="text-xs font-semibold opacity-70 block mb-2">รูปแบบการรับเครื่องดื่ม</label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPickupType('dine_in')}
                  className={`p-2.5 rounded-xl border text-left active-press transition-all ${
                    pickupType === 'dine_in'
                      ? 'bg-amber-500/20 border-amber-500 ring-1 ring-amber-500 font-bold'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: pickupType !== 'dine_in' ? 'var(--bg-card)' : undefined,
                    borderColor: pickupType !== 'dine_in' ? 'var(--border-subtle)' : undefined
                  }}
                >
                  <div className="font-bold flex items-center gap-1">
                    <UtensilsCrossed className="w-3.5 h-3.5 text-amber-500" />
                    <span>ทานที่ร้าน</span>
                  </div>
                  <div className="text-[10px] opacity-70 mt-0.5">
                    {tableNo ? `เสิร์ฟโต๊ะ #${tableNo}` : 'ระบุเบอร์โต๊ะ'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPickupType('now')}
                  className={`p-2.5 rounded-xl border text-left active-press transition-all ${
                    pickupType === 'now'
                      ? 'bg-amber-500/20 border-amber-500 ring-1 ring-amber-500 font-bold'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: pickupType !== 'now' ? 'var(--bg-card)' : undefined,
                    borderColor: pickupType !== 'now' ? 'var(--border-subtle)' : undefined
                  }}
                >
                  <div className="font-bold">รับกลับบ้าน</div>
                  <div className="text-[10px] opacity-70 mt-0.5">ชงตามคิว (10-15 น.)</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPickupType('scheduled')}
                  className={`p-2.5 rounded-xl border text-left active-press transition-all ${
                    pickupType === 'scheduled'
                      ? 'bg-amber-500/20 border-amber-500 ring-1 ring-amber-500 font-bold'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: pickupType !== 'scheduled' ? 'var(--bg-card)' : undefined,
                    borderColor: pickupType !== 'scheduled' ? 'var(--border-subtle)' : undefined
                  }}
                >
                  <div className="font-bold">จองล่วงหน้า</div>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="mt-0.5 bg-transparent font-mono text-[11px] focus:outline-none w-full"
                  />
                </button>
              </div>
            </div>

            {/* Payment Mode (Full vs Deposit) */}
            <div>
              <label className="text-xs font-semibold opacity-70 block mb-2">รูปแบบการชำระเงิน</label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPaymentOption('full')}
                  className={`p-3 rounded-xl border text-left active-press transition-all ${
                    paymentOption === 'full'
                      ? 'bg-emerald-500/20 border-emerald-500 ring-1 ring-emerald-500 font-bold'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: paymentOption !== 'full' ? 'var(--bg-card)' : undefined,
                    borderColor: paymentOption !== 'full' ? 'var(--border-subtle)' : undefined
                  }}
                >
                  <div className="font-bold">ชำระเต็มจำนวน (100%)</div>
                  <div className="text-sm font-black text-emerald-500 mt-1 tabular-nums">{subtotal} ฿</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentOption('deposit')}
                  className={`p-3 rounded-xl border text-left active-press transition-all ${
                    paymentOption === 'deposit'
                      ? 'bg-sky-500/20 border-sky-500 ring-1 ring-sky-500 font-bold'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: paymentOption !== 'deposit' ? 'var(--bg-card)' : undefined,
                    borderColor: paymentOption !== 'deposit' ? 'var(--border-subtle)' : undefined
                  }}
                >
                  <div className="font-bold">มัดจำล่วงหน้า (50%)</div>
                  <div className="text-sm font-black text-sky-500 mt-1 tabular-nums">
                    {Math.round(subtotal * 0.5)} ฿
                  </div>
                </button>
              </div>
            </div>

            {/* Payment Section (PromptPay QR & Bank Account) with Slip Upload */}
            <div
              className="border rounded-2xl p-4 text-center space-y-3"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              {/* PromptPay QR Display */}
              {branchPayment.paymentType !== 'bank' && (
                <div className="space-y-2">
                  <div className="text-xs opacity-75">
                    สแกนชำระผ่าน PromptPay QR ของร้าน ({promptPayPhone})
                  </div>

                  <div className="w-36 h-36 bg-white p-2 rounded-2xl mx-auto shadow-md flex items-center justify-center border border-slate-200">
                    <img
                      src={promptPayQrUrl}
                      alt="PromptPay QR"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        e.target.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent('https://promptpay.io/' + promptPayClean)}`;
                      }}
                    />
                  </div>

                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    พร้อมเพย์: <span className="font-mono font-bold text-purple-600 dark:text-purple-400">{promptPayPhone}</span>
                    {branchPayment.promptPayName && (
                      <span className="block text-[11px] opacity-75">({branchPayment.promptPayName})</span>
                    )}
                  </div>
                </div>
              )}

              {/* Bank Account Transfer Card */}
              {branchPayment.paymentType !== 'promptpay' && (
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white text-left shadow-md space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-100">
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-emerald-200" />
                      <span>{branchPayment.bankName || 'กสิกรไทย (KBANK)'}</span>
                    </span>
                    <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-semibold">โอนเข้าบัญชี</span>
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <div>
                      <div className="text-[10px] text-emerald-200">เลขที่บัญชี:</div>
                      <div className="font-mono text-base font-black tracking-wider text-white">
                        {branchPayment.bankAccountNo || '012-3-45678-9'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sound.tap();
                        navigator.clipboard?.writeText(branchPayment.bankAccountNo || '');
                        setCopiedBankNo(true);
                        setTimeout(() => setCopiedBankNo(false), 2000);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold flex items-center gap-1 transition-colors active-press"
                    >
                      {copiedBankNo ? <Check className="w-3 h-3 text-amber-300" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedBankNo ? 'คัดลอกแล้ว' : 'คัดลอกเลขบัญชี'}</span>
                    </button>
                  </div>

                  <div className="text-xs text-emerald-100 pt-1 border-t border-white/20 flex items-center justify-between">
                    <span className="truncate">ชื่อบัญชี: <strong>{branchPayment.bankAccountName || 'ร้านค้า'}</strong></span>
                  </div>
                </div>
              )}

              <div className="text-sm font-bold pt-1">
                ยอดที่ต้องชำระตอนนี้: <span className="text-amber-500 text-base tabular-nums font-black">{requiredPayAmount} ฿</span>
              </div>

              {/* Slip Attachment Input */}
              <div className="pt-3 border-t text-left" style={{ borderColor: 'var(--border-subtle)' }}>
                <label className="text-xs font-semibold opacity-80 block mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-purple-500" />
                    <span>แนบสลิปการโอนเงิน (หลักฐานสลิป)</span>
                  </span>
                  {slipImage && (
                    <span className="text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      <span>แนบสลิปแล้ว</span>
                    </span>
                  )}
                </label>

                <input
                  type="file"
                  id="customer-portal-slip-input"
                  accept="image/*"
                  onChange={handleSlipUpload}
                  className="hidden"
                />

                {slipImage ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl bg-purple-500/10 border border-purple-500/30">
                    <img
                      src={slipImage}
                      alt="สลิปที่แนบ"
                      className="w-14 h-14 object-cover rounded-lg border border-purple-500/40 shadow-xs"
                    />
                    <div className="flex-1 min-w-0 text-xs">
                      <div className="font-bold text-purple-600 dark:text-purple-300 truncate">
                        แนบรูปสลิปเรียบร้อยแล้ว
                      </div>
                      <div className="text-[10px] opacity-70">ร้านค้าจะตรวจสอบสลิปนี้เมื่อส่งออเดอร์</div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="customer-portal-slip-input"
                        className="px-2 py-1 rounded-lg bg-purple-500/20 text-purple-600 dark:text-purple-300 text-[10px] font-bold cursor-pointer hover:bg-purple-500/30 text-center"
                      >
                        เปลี่ยนรูป
                      </label>
                      <button
                        type="button"
                        onClick={() => setSlipImage('')}
                        className="text-[10px] text-rose-500 hover:underline"
                      >
                        ลบออก
                      </button>
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor="customer-portal-slip-input"
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-purple-500/50 hover:bg-purple-500/10 transition-colors flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold text-purple-600 dark:text-purple-300"
                  >
                    <Camera className="w-4 h-4" />
                    <span>กดเพื่อเลือกรูปภาพสลิปโอนเงิน</span>
                  </label>
                )}
              </div>
            </div>

            {totalPointsEarned > 0 && (
              <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1.5 px-1">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <span>หลังชำระเงิน คุณจะได้รับแต้มสะสม +{totalPointsEarned} แต้ม</span>
              </div>
            )}

            {currentCustomerMember ? (
              <button
                type="button"
                onClick={handleCreateCustomerOrder}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-2xl shadow-lg active-press transition-all flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                <span>ยืนยันการสั่งและส่งออเดอร์ ({requiredPayAmount} ฿)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sound.alert();
                  setMemberNotice('กรุณาสมัครสมาชิกหรือเข้าสู่ระบบด้วยเบอร์โทรศัพท์ก่อนสั่งซื้อ เพื่อสะสมแต้มและติดตามคิว');
                  setPendingCheckout(true);
                  setIsMemberModalOpen(true);
                }}
                className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm rounded-2xl shadow-lg active-press transition-all flex items-center justify-center gap-2"
              >
                <User className="w-4 h-4" />
                <span>เข้าสู่ระบบสมาชิกก่อนยืนยันการสั่ง</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 7. 80MM THERMAL RECEIPT SLIP MODAL */}
      {receiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 border border-slate-300 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl font-mono text-xs max-h-[90vh] overflow-y-auto no-scrollbar">
            <div className="flex justify-between items-center border-b border-dashed border-slate-300 pb-2">
              <span className="font-bold text-slate-500 text-[11px]">80mm CAFE RECEIPT SLIP</span>
              <button onClick={() => setReceiptOrder(null)} className="text-slate-400 hover:text-slate-900 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center space-y-1">
              <div className="text-base font-black tracking-wider uppercase font-['Space_Grotesk']">
                {currentStore?.storeName || 'NEON BOBA'}
              </div>
              <div className="text-[11px] text-slate-600">
                {receiptOrder.branchName || activeBranch?.name}
              </div>
              {activeBranch?.address && (
                <div className="text-[10px] text-slate-500">{activeBranch.address}</div>
              )}
              {activeBranch?.phone && (
                <div className="text-[10px] text-slate-500">โทร: {activeBranch.phone}</div>
              )}
            </div>

            <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>คิวที่ / QUEUE:</span>
                <span className="font-black text-sm">{receiptOrder.queueNo || 'Q-01'}</span>
              </div>
              <div className="flex justify-between">
                <span>เลขที่ออเดอร์:</span>
                <span>{receiptOrder.orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span>วันที่-เวลา:</span>
                <span>{receiptOrder.displayDate || new Date().toLocaleString('th-TH')}</span>
              </div>
              {receiptOrder.tableNo && (
                <div className="flex justify-between font-bold text-amber-700">
                  <span>เสิร์ฟที่โต๊ะ:</span>
                  <span>โต๊ะ #{receiptOrder.tableNo}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>ลูกค้า:</span>
                <span>{receiptOrder.customerName || 'ลูกค้าออนไลน์'}</span>
              </div>
            </div>

            <div className="space-y-1.5 py-1 text-[11px]">
              {(receiptOrder.items || []).map((item, idx) => (
                <div key={idx} className="space-y-0.5">
                  <div className="flex justify-between font-semibold">
                    <span>
                      {item.name} ({item.size}) x{item.quantity}
                    </span>
                    <span className="tabular-nums">{item.totalPrice} ฿</span>
                  </div>
                  <div className="text-[10px] text-slate-500 pl-2">
                    หวาน {item.sweetness}%, {item.iceName}
                    {item.toppings?.length > 0 && ` +${item.toppings.map((t) => t.name).join('+')}`}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>ยอดรวมย่อย:</span>
                <span className="tabular-nums">{receiptOrder.subtotal || receiptOrder.totalAmount} ฿</span>
              </div>
              <div className="flex justify-between font-black text-sm pt-1 border-t border-slate-200">
                <span>ยอดชำระทั้งสิ้น:</span>
                <span className="tabular-nums">{receiptOrder.totalAmount} ฿</span>
              </div>
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>วิธีชำระ:</span>
                <span>PromptPay QR ({receiptOrder.paymentOption === 'deposit' ? 'มัดจำ 50%' : 'ชำระเต็ม'})</span>
              </div>
              {receiptOrder.slipImage && (
                <div className="flex justify-between text-[10px] text-emerald-600 font-semibold">
                  <span>หลักฐานสลิป:</span>
                  <span>แนบรูปสลิปแล้ว</span>
                </div>
              )}
              {receiptOrder.pointsEarned && (
                <div className="flex justify-between text-[10px] text-amber-700 font-semibold pt-1 border-t border-slate-200">
                  <span>คะแนนสะสมที่ได้รับ:</span>
                  <span>+{receiptOrder.pointsEarned} แต้ม</span>
                </div>
              )}
            </div>

            <div className="text-center pt-2 border-t border-dashed border-slate-300 space-y-1 text-[10px] text-slate-500">
              <div>*** ขอบคุณที่ใช้บริการ / THANK YOU ***</div>
              <div className="tracking-widest font-mono text-[9px] text-slate-400">
                ||||| ||||||| |||| |||||| |||||
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active-press hover:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์ใบเสร็จ (Print)</span>
              </button>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. MEMBER LOGIN / REGISTER MODAL (Mandatory for ordering & loyalty points) */}
      {isMemberModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {/* Header */}
            <div
              className="flex justify-between items-center border-b pb-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-500 flex items-center justify-center font-bold">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base leading-tight">
                    {isRegisterMode ? 'สมัครสมาชิกใหม่' : 'เข้าสู่ระบบสมาชิก'}
                  </h3>
                  <p className="text-[11px] opacity-70">
                    {currentStore?.storeName || 'NEON BOBA'} • สั่งเครื่องดื่ม & สะสมแต้ม
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsMemberModalOpen(false);
                  setMemberNotice('');
                  setMemberError('');
                }}
                className="opacity-70 hover:opacity-100 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Notice / Reason for Modal */}
            {memberNotice && (
              <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{memberNotice}</span>
              </div>
            )}

            {/* Quick 1-Click Social Sign-in (LINE, Google, Facebook) */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('line')}
                  className="py-2.5 px-2 rounded-2xl bg-[#06C755] hover:bg-[#05b34c] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  title="เข้าสู่ระบบด้วย LINE"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M24 10.304c0-5.369-5.383-9.738-12-9.738-6.616 0-12 4.369-12 9.738 0 4.814 4.269 8.846 10.019 9.572.391.084.922.258 1.057.592.121.303.079.778.039 1.085l-.171 1.027c-.053.303-.242 1.186 1.039.647 1.281-.54 6.911-4.069 9.428-6.967 1.739-1.907 2.589-3.843 2.589-5.956zm-15.656 3.018h-2.146a.715.715 0 0 1-.715-.714v-4.608a.715.715 0 0 1 .715-.714h2.146a.714.714 0 1 1 0 1.429h-1.431v.875h1.431a.714.714 0 1 1 0 1.429h-1.431v.875h1.431a.715.715 0 0 1 0 1.428zm3.572 0a.715.715 0 0 1-.715-.714v-4.608a.715.715 0 0 1 1.429 0v4.608a.715.715 0 0 1-.714.714zm4.286 0a.714.714 0 0 1-.505-.209l-2.352-3.136v2.631a.714.714 0 1 1-1.429 0v-4.608a.715.715 0 0 1 1.219-.505l2.352 3.136v-2.631a.715.715 0 0 1 1.429 0v4.608a.714.714 0 0 1-.714.714zm3.571 0h-2.143a.715.715 0 0 1-.714-.714v-4.608a.715.715 0 0 1 .714-.714h2.143a.715.715 0 1 1 0 1.429h-1.429v.875h1.429a.714.714 0 1 1 0 1.429h-1.429v.875h1.429a.715.715 0 0 1 0 1.428z"/>
                  </svg>
                  <span>LINE</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('google')}
                  className="py-2.5 px-2 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition border border-slate-200 cursor-pointer"
                  title="เข้าสู่ระบบด้วย Google"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Google</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSocialCustomerLogin('facebook')}
                  className="py-2.5 px-2 rounded-2xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                  title="เข้าสู่ระบบด้วย Facebook"
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                  </svg>
                  <span>Facebook</span>
                </button>
              </div>

              <div className="relative flex items-center justify-center my-2">
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
                <span className="px-3 text-[10px] opacity-60 uppercase tracking-wider shrink-0 font-medium">
                  หรือ ใช้เบอร์โทรศัพท์
                </span>
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
              </div>
            </div>

            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/10 dark:bg-black/25 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsRegisterMode(false);
                  setMemberError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  !isRegisterMode
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                เข้าสู่ระบบ (เบอร์เดิม)
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsRegisterMode(true);
                  setMemberError('');
                }}
                className={`py-2 rounded-xl transition-all ${
                  isRegisterMode
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                สมัครใหม่ (+20 แต้ม)
              </button>
            </div>

            {/* Form Fields */}
            <div className="space-y-3">
              {isRegisterMode && (
                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium">
                    ชื่อของคุณ (ชื่อเล่น หรือ ชื่อจริง) *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                    <input
                      type="text"
                      value={memberNameInput}
                      onChange={(e) => setMemberNameInput(e.target.value)}
                      placeholder="เช่น คุณกานต์, แอนดรูว์"
                      className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs opacity-75 block mb-1 font-medium">
                  เบอร์โทรศัพท์มือถือ (10 หลัก) *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                  <input
                    type="tel"
                    value={memberPhoneInput}
                    onChange={(e) => setMemberPhoneInput(e.target.value)}
                    placeholder="08X-XXX-XXXX"
                    maxLength={10}
                    className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleMemberSubmit();
                    }}
                  />
                </div>
              </div>

              {/* 4-Digit Security PIN */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs opacity-75 font-medium flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    <span>รหัส PIN ตัวเลข 4 หลัก *</span>
                  </label>
                  {!isRegisterMode && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.tap();
                        setForgotPhoneInput(memberPhoneInput);
                        setForgotOtpStep(1);
                        setForgotError('');
                        setForgotSuccessMsg('');
                        setIsForgotPinModalOpen(true);
                      }}
                      className="text-[11px] text-amber-500 hover:underline font-semibold"
                    >
                      ลืมรหัส PIN?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    value={memberPinInput}
                    onChange={(e) => setMemberPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="•••• (ตัวเลข 4 หลัก เช่น 1234)"
                    className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono tracking-widest"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleMemberSubmit();
                    }}
                  />
                </div>
              </div>

              {/* Email (Required for Registration for OTP PIN recovery) */}
              {isRegisterMode && (
                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-purple-400" />
                    <span>อีเมล (สำหรับส่งรหัสกู้คืนเมื่อลืม PIN) *</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                    <input
                      type="email"
                      value={memberEmailInput}
                      onChange={(e) => setMemberEmailInput(e.target.value)}
                      placeholder="your.email@example.com"
                      className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleMemberSubmit();
                      }}
                    />
                  </div>
                  <p className="text-[10px] opacity-60 mt-1">
                    * ระบบจะใช้อีเมลนี้ส่งรหัส OTP 6 หลัก เพื่อยืนยันตัวตนเมื่อต้องการตั้ง PIN ใหม่
                  </p>
                </div>
              )}
            </div>

            {/* Welcome Bonus Notice when Registering */}
            {isRegisterMode && (
              <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-xs space-y-1">
                <div className="font-bold text-purple-600 dark:text-purple-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>สิทธิพิเศษสำหรับสมาชิกใหม่</span>
                </div>
                <div className="text-[11px] opacity-75">
                  • รับทันที 20 แต้มต้อนรับฟรี<br />
                  • ซื้อครบ 10 แก้ว แลกรับเครื่องดื่มฟรี 1 แก้วทันที
                </div>
              </div>
            )}

            {/* Error Message & Auto-Switch to Register */}
            {memberError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-500 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{memberError}</span>
                </div>
                {!isRegisterMode && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.tap();
                      setIsRegisterMode(true);
                      setMemberError('');
                    }}
                    className="text-[11px] font-bold text-purple-600 dark:text-purple-300 underline block"
                  >
                    👉 คลิกที่นี่เพื่อสมัครสมาชิกใหม่ด้วยเบอร์นี้ (+รับฟรี 20 แต้ม)
                  </button>
                )}
              </div>
            )}

            {/* Submit Button */}
            <button
              type="button"
              onClick={handleMemberSubmit}
              className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm rounded-2xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
            >
              {isRegisterMode ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>สมัครสมาชิก & สั่งเครื่องดื่ม</span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4" />
                  <span>เข้าสู่ระบบ & สั่งเครื่องดื่ม</span>
                </>
              )}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setMemberError('');
                  setIsRegisterMode(!isRegisterMode);
                }}
                className="text-xs text-purple-600 dark:text-purple-400 hover:underline"
              >
                {isRegisterMode ? 'มีบัญชีสมาชิกอยู่แล้ว? เข้าสู่ระบบ' : 'ยังไม่มีสมาชิก? สมัครใหม่ฟรีรับ 20 แต้ม'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FORGOT PIN MULTI-TIER RECOVERY MODAL */}
      {isForgotPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className="border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {/* Modal Header */}
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base font-['Space_Grotesk']">
                    กู้คืนรหัส PIN สมาชิก
                  </h3>
                  <p className="text-[11px] opacity-70">
                    ยืนยันตัวตนเจ้าของเบอร์ผ่านอีเมล หรือส่งคำขอให้ร้านค้า
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsForgotPinModalOpen(false);
                  setForgotError('');
                  setForgotSuccessMsg('');
                }}
                className="opacity-70 hover:opacity-100 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tier Tabs: Email OTP vs Request Shop */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-black/10 dark:bg-black/25 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setForgotTab('email');
                  setForgotError('');
                }}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  forgotTab === 'email'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>รับรหัสผ่านอีเมล</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setForgotTab('shop');
                  setForgotError('');
                }}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  forgotTab === 'shop'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>ส่งคำขอให้ร้านรีเซ็ต</span>
              </button>
            </div>

            {/* TAB 1: EMAIL OTP RECOVERY FLOW */}
            {forgotTab === 'email' && (
              <div className="space-y-3.5">
                {forgotOtpStep === 1 ? (
                  <>
                    <div className="text-xs opacity-75">
                      กรอกเบอร์โทรศัพท์ที่ลงทะเบียนไว้ ระบบจะส่งรหัส OTP 6 หลักไปยังอีเมลของคุณทันที
                    </div>

                    <div>
                      <label className="text-xs opacity-75 block mb-1 font-medium">
                        เบอร์โทรศัพท์สมาชิก (10 หลัก) *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3 top-2.5 opacity-50" />
                        <input
                          type="tel"
                          value={forgotPhoneInput}
                          onChange={(e) => setForgotPhoneInput(e.target.value)}
                          placeholder="08X-XXX-XXXX"
                          maxLength={10}
                          className="w-full border rounded-xl pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSendForgotPinOtp}
                      className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>ส่งรหัส OTP กู้คืนไปยังอีเมล</span>
                    </button>

                    <div className="text-center pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          sound.tap();
                          setForgotTab('shop');
                        }}
                        className="text-xs text-purple-600 dark:text-purple-400 hover:underline"
                      >
                        เข้าถึงอีเมลไม่ได้? ส่งคำขอให้ทางร้านรีเซ็ตให้
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4" />
                        <span>ระบบได้ส่งรหัส OTP ไปยังอีเมลแล้ว</span>
                      </div>
                      <div className="text-[11px] opacity-80">
                        ส่งไปที่: <strong className="font-mono">{forgotMaskedEmail}</strong>
                      </div>
                      {forgotOtpPreview && (
                        <div className="mt-1 pt-1 border-t border-emerald-500/20 text-[11px] text-amber-500 font-bold flex items-center justify-between">
                          <span>(รหัส OTP สาธิต: {forgotOtpPreview})</span>
                          <span className="text-[10px] font-normal opacity-70">หมดอายุใน 15 นาที</span>
                        </div>
                      )}
                    </div>

                    {/* OTP 6-Digit Input */}
                    <div>
                      <label className="text-xs opacity-75 block mb-1 font-medium">
                        รหัส OTP 6 หลัก จากอีเมล *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={forgotOtpInput}
                        onChange={(e) => setForgotOtpInput(e.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="123456"
                        className="w-full border rounded-xl px-3 py-2 text-center text-base tracking-[0.5em] font-mono font-bold focus:border-amber-500 focus:outline-none"
                        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                      />
                    </div>

                    {/* New PIN & Confirm PIN */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs opacity-75 block mb-1 font-medium">
                          รหัส PIN ใหม่ (4 หลัก) *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={forgotNewPinInput}
                          onChange={(e) => setForgotNewPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="••••"
                          className="w-full border rounded-xl px-3 py-2 text-center text-xs tracking-widest font-mono focus:border-amber-500 focus:outline-none"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                        />
                      </div>
                      <div>
                        <label className="text-xs opacity-75 block mb-1 font-medium">
                          ยืนยัน PIN ใหม่ *
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={forgotConfirmPinInput}
                          onChange={(e) => setForgotConfirmPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="••••"
                          className="w-full border rounded-xl px-3 py-2 text-center text-xs tracking-widest font-mono focus:border-amber-500 focus:outline-none"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                        />
                      </div>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setForgotOtpStep(1)}
                        className="py-2.5 px-3 border rounded-xl text-xs font-semibold hover:border-amber-500/50"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        ย้อนกลับ
                      </button>
                      <button
                        type="button"
                        onClick={handleVerifyForgotPinAndSave}
                        className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                      >
                        <Check className="w-4 h-4" />
                        <span>ยืนยันและตั้ง PIN ใหม่</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 2: REQUEST SHOP TO RESET (EMAIL UNREACHABLE) */}
            {forgotTab === 'shop' && (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
                  <div className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Store className="w-4 h-4" />
                    <span>คำขอรีเซ็ตรหัส PIN สำหรับเจ้าของร้าน</span>
                  </div>
                  <div className="text-[11px] opacity-80">
                    หากลืมอีเมล หรือเข้าถึงอีเมลไม่ได้ คุณสามารถส่งคำขอให้ทางร้านช่วยรีเซ็ตรหัส PIN ใหม่ให้คุณได้
                  </div>
                </div>

                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium">
                    ชื่อของคุณ *
                  </label>
                  <input
                    type="text"
                    value={shopResetName}
                    onChange={(e) => setShopResetName(e.target.value)}
                    placeholder="เช่น คุณกานต์"
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>

                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium">
                    เบอร์โทรศัพท์สมาชิก (10 หลัก) *
                  </label>
                  <input
                    type="tel"
                    value={forgotPhoneInput}
                    onChange={(e) => setForgotPhoneInput(e.target.value)}
                    placeholder="08X-XXX-XXXX"
                    maxLength={10}
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:border-amber-500 focus:outline-none font-mono"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>

                <div>
                  <label className="text-xs opacity-75 block mb-1 font-medium">
                    เหตุผล / รายละเอียดคำขอ
                  </label>
                  <textarea
                    rows={2}
                    value={shopResetReason}
                    onChange={(e) => setShopResetReason(e.target.value)}
                    placeholder="ระบุเหตุผล เช่น ลืมอีเมล, เปลี่ยนโทรศัพท์ใหม่"
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:border-amber-500 focus:outline-none resize-none"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSubmitShopResetRequest}
                  className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs sm:text-sm rounded-xl active-press transition-colors shadow-md flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  <span>ส่งคำขอรีเซ็ตให้เจ้าของร้าน</span>
                </button>
              </div>
            )}

            {/* Error Message */}
            {forgotError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{forgotError}</span>
              </div>
            )}

            {/* Success Message */}
            {forgotSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-500 flex items-center gap-1.5 font-bold animate-in fade-in">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{forgotSuccessMsg}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDER PLACED SUCCESS CONFIRMATION MODAL */}
      {orderPlacedSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className="border rounded-3xl w-full max-w-sm p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-200"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 text-emerald-500 border border-emerald-500/40 mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <CheckCircle className="w-9 h-9" />
            </div>

            <div>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 uppercase tracking-wider font-mono">
                สั่งซื้อสำเร็จแล้ว
              </span>
              <h3 className="text-2xl font-black mt-2 font-['Space_Grotesk'] text-amber-500">
                {orderPlacedSuccess.queueNo || 'Q-01'}
              </h3>
              <p className="text-xs opacity-70 mt-1">
                เลขออเดอร์: {orderPlacedSuccess.orderNo}
              </p>
            </div>

            <div
              className="p-3.5 rounded-2xl border text-xs space-y-1.5 text-left"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex justify-between">
                <span className="opacity-70">ผู้สั่ง:</span>
                <span className="font-bold">{orderPlacedSuccess.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-70">เบอร์โทร:</span>
                <span className="font-mono">{orderPlacedSuccess.customerPhone}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-70">รูปแบบรับ:</span>
                <span className="font-semibold text-amber-500">{orderPlacedSuccess.pickupTimeDisplay}</span>
              </div>
              {orderPlacedSuccess.tableNo && (
                <div className="flex justify-between">
                  <span className="opacity-70">โต๊ะ:</span>
                  <span className="font-bold text-amber-500">#{orderPlacedSuccess.tableNo}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-500/20 font-bold">
                <span>ยอดชำระ:</span>
                <span className="text-emerald-500 tabular-nums">{orderPlacedSuccess.paidAmount || orderPlacedSuccess.totalAmount} ฿</span>
              </div>
              {orderPlacedSuccess.pointsEarned && (
                <div className="flex justify-between text-[11px] text-amber-500 font-bold">
                  <span>แต้มสะสมที่ได้รับ:</span>
                  <span>+{orderPlacedSuccess.pointsEarned} แต้ม</span>
                </div>
              )}
            </div>

            <p className="text-[11px] opacity-70">
              ระบบส่งออเดอร์ให้บาริสต้าแล้ว คุณสามารถติดตามสถานะคิวสดได้ตลอดเวลา
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setReceiptOrder(orderPlacedSuccess);
                  setOrderPlacedSuccess(null);
                }}
                className="py-2.5 rounded-xl border text-xs font-bold hover:border-amber-500/50 flex items-center justify-center gap-1.5 transition-colors"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <Printer className="w-3.5 h-3.5 text-amber-500" />
                <span>ดูใบเสร็จ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setOrderPlacedSuccess(null);
                  setActiveTab('queue');
                }}
                className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md active-press transition-colors"
              >
                ดูสถานะคิวสด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. TWO-WAY CHAT MODAL */}
      {activeChatOrderNo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="border rounded-2xl w-full max-w-md h-[500px] flex flex-col overflow-hidden shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="p-4 border-b flex justify-between items-center"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <h4 className="font-bold text-sm">สนทนากับร้านค้า</h4>
                <p className="text-[11px] opacity-70">ออเดอร์ {activeChatOrderNo}</p>
              </div>
              <button onClick={() => setActiveChatOrderNo(null)} className="opacity-70 hover:opacity-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {chatMessages
                .filter((m) => m.orderNo === activeChatOrderNo)
                .map((m) => {
                  const isMe = m.sender === 'customer';
                  return (
                    <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                          isMe ? 'bg-purple-600 text-white rounded-br-none' : 'rounded-bl-none border'
                        }`}
                        style={
                          !isMe
                            ? { backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }
                            : {}
                        }
                      >
                        {m.text}
                      </div>
                      <span className="text-[10px] opacity-60 mt-0.5">{m.timestamp}</span>
                    </div>
                  );
                })}
              {chatMessages.filter((m) => m.orderNo === activeChatOrderNo).length === 0 && (
                <div className="text-center opacity-60 text-xs py-10">
                  พิมพ์ข้อความเพื่อสอบถามหรือแจ้งรายละเอียดกับบาริสต้า
                </div>
              )}
            </div>

            <div
              className="p-3 border-t flex gap-2"
              style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)' }}
            >
              <input
                type="text"
                value={chatInputText}
                onChange={(e) => setChatInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chatInputText.trim()) {
                    sendChatMessage(activeChatOrderNo, 'customer', chatInputText);
                    setChatInputText('');
                  }
                }}
                placeholder="พิมพ์ข้อความที่นี่..."
                className="flex-1 border rounded-xl px-3 py-2 text-xs focus:border-purple-500 focus:outline-none"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              />
              <button
                onClick={() => {
                  if (chatInputText.trim()) {
                    sendChatMessage(activeChatOrderNo, 'customer', chatInputText);
                    setChatInputText('');
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-purple-600 text-white font-bold text-xs"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. DRINK CUSTOMIZER MODAL */}
      <DrinkCustomizerModal
        drink={customizingDrink}
        isOpen={Boolean(customizingDrink)}
        onClose={() => setCustomizingDrink(null)}
        onAddToCart={handleAddToCart}
      />

      {/* 11. STORE PICKER MODAL */}
      {isStorePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="border rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Store className="w-5 h-5 text-amber-500" />
                  <span>เลือกร้านเครื่องดื่ม</span>
                </h3>
                <p className="text-xs opacity-70">ระบบจะโหลดเมนูและออเดอร์ของร้านที่คุณเลือก</p>
              </div>
              <button
                onClick={() => setIsStorePickerOpen(false)}
                className="opacity-70 hover:opacity-100 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {storesList.map((st) => {
                const isSelected = st.storeId === currentStore?.storeId;
                return (
                  <div
                    key={st.storeId}
                    onClick={() => {
                      sound.tap();
                      setCurrentStore(st);
                      setIsStorePickerOpen(false);
                      if (typeof window !== 'undefined' && window.history.pushState) {
                        const newUrl = `${window.location.pathname}?store=${encodeURIComponent(st.storeSlug || st.storeId)}`;
                        window.history.pushState({}, '', newUrl);
                      }
                    }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-amber-500 ring-1 ring-amber-500 shadow-md'
                        : 'hover:border-amber-500/50'
                    }`}
                    style={{
                      backgroundColor: isSelected ? 'var(--bg-card-hover)' : 'var(--bg-card)',
                      borderColor: !isSelected ? 'var(--border-subtle)' : undefined
                    }}
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="font-bold text-sm">{st.storeName}</div>
                        <div className="text-[11px] opacity-70 font-mono mt-0.5">
                          iampos.web.app/?store={st.storeSlug || st.storeId}
                        </div>
                      </div>
                      {isSelected && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                          ร้านปัจจุบัน
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 12. THEME SELECTOR MODAL */}
      <ThemeSelectorModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        currentTheme={theme}
        onSelectTheme={setTheme}
      />

      {/* 13. PWA INSTALL AS APP MODAL */}
      <InstallAppModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        appName={currentStore?.storeName || 'IAM POS'}
        appIcon="https://i.ibb.co/VWBD229r/Gemini-Scbj-YI7tlp-removebg-preview.png"
        platform={platform}
        onNativeInstall={triggerInstall}
        hasNativePrompt={Boolean(deferredPrompt)}
        isInstalled={isInstalled}
      />

      {/* 14. HAMBURGER MOBILE NAVIGATION DRAWER */}
      {isHamburgerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setIsHamburgerOpen(false)}
        >
          <div
            className="w-[85vw] max-w-sm h-full flex flex-col p-5 space-y-4 shadow-2xl border-l animate-in slide-in-from-right duration-200"
            style={{
              backgroundColor: 'var(--bg-surface, #121622)',
              borderColor: 'var(--border-subtle, #2A344A)',
              color: 'var(--text-primary, #FFFFFF)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
                  <CupSoda className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm leading-tight text-amber-500">{currentStore?.storeName || 'NEON BOBA'}</h3>
                  <p className="text-[11px] opacity-70">เมนูการใช้งาน & การตั้งค่า</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsHamburgerOpen(false);
                }}
                className="p-1.5 rounded-full hover:bg-slate-500/15 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Member Card or Quick Login in Drawer */}
            {currentCustomerMember ? (
              <div className="p-3.5 rounded-2xl bg-purple-500/15 border border-purple-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-xs">{currentCustomerMember.name}</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">
                    PIN:••••
                  </span>
                </div>
                <div className="text-[11px] opacity-80 flex items-center justify-between">
                  <span>เบอร์: {currentCustomerMember.phone}</span>
                  <span className="font-bold text-amber-400">{currentCustomerMember.points || 0} แต้ม</span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsHamburgerOpen(false);
                  setIsMemberModalOpen(true);
                }}
                className="w-full py-3 px-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all"
              >
                <Lock className="w-4 h-4" />
                <span>เข้าสู่ระบบสมาชิก / สมัครสมาชิก (PIN)</span>
              </button>
            )}

            {/* Quick Actions List */}
            <div className="flex-1 overflow-y-auto space-y-2 py-1 text-xs">
              {/* Language Selector */}
              <div
                className="w-full p-3 rounded-2xl border flex items-center justify-between transition-colors"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-amber-500" />
                  <span className="font-semibold">{t('language')} (Language)</span>
                </div>
                <LanguageSelector language={language} onLanguageChange={setLanguage} compact={true} />
              </div>

              {/* Install App */}
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsHamburgerOpen(false);
                  if (deferredPrompt) {
                    triggerInstall();
                  } else {
                    setIsInstallModalOpen(true);
                  }
                }}
                className="w-full p-3 rounded-2xl border flex items-center justify-between hover:border-amber-500/50 transition-colors active:scale-95"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-amber-500" />
                  <span className="font-semibold">ติดตั้งแอปบนหน้าจอมือถือ</span>
                </div>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>

              {/* Fullscreen Mode */}
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  toggleFullscreen();
                  setIsFullscreen(isFullscreenActive());
                  setIsHamburgerOpen(false);
                }}
                className="w-full p-3 rounded-2xl border flex items-center justify-between hover:border-amber-500/50 transition-colors active:scale-95"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Maximize2 className="w-4 h-4 text-amber-500" />
                  <span className="font-semibold">{isFullscreen ? 'ออกจากโหมดเต็มจอ' : 'เปิดแอปเต็มหน้าจอ (ซ่อนแถบเบราว์เซอร์)'}</span>
                </div>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>

              {/* Theme Selector */}
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsHamburgerOpen(false);
                  setIsThemeModalOpen(true);
                }}
                className="w-full p-3 rounded-2xl border flex items-center justify-between hover:border-amber-500/50 transition-colors active:scale-95"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Palette className="w-4 h-4 text-purple-400" />
                  <span className="font-semibold">เปลี่ยนธีมและโทนสีร้าน</span>
                </div>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>

              {/* Switch Store */}
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setIsHamburgerOpen(false);
                  setIsStorePickerOpen(true);
                }}
                className="w-full p-3 rounded-2xl border flex items-center justify-between hover:border-amber-500/50 transition-colors active:scale-95"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <Store className="w-4 h-4 text-amber-400" />
                  <span className="font-semibold">สลับร้านค้า (@{currentStore?.storeSlug || currentStore?.storeId})</span>
                </div>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </button>
            </div>

            {/* Logout button (ONLY if logged in as customer member) */}
            {currentCustomerMember && (
              <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => {
                    sound.tap();
                    setModernDialog({
                      type: 'confirm',
                      title: 'ยืนยันออกจากระบบสมาชิก',
                      message: 'คุณต้องการออกจากระบบสมาชิกนี้ใช่หรือไม่? (คุณยังสามารถสั่งเครื่องดื่มต่อในฐานะลูกค้าทั่วไปได้)',
                      confirmText: 'ออกจากระบบสมาชิก',
                      cancelText: 'ยกเลิก',
                      onConfirm: () => {
                        logoutCustomerMember();
                        setIsGuestBrowsing(false);
                        setIsHamburgerOpen(false);
                        setModernDialog(null);
                        triggerNotification('ออกจากระบบแล้ว', 'ออกจากระบบสมาชิกเรียบร้อยแล้ว', 'info');
                      },
                      onCancel: () => setModernDialog(null)
                    });
                  }}
                  className="w-full py-2.5 px-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  <LogOut className="w-4 h-4" />
                  <span>ออกจากระบบสมาชิก</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 15. AUTH REQUIRED MODAL BEFORE CHECKOUT */}
      <ModernModalDialog
        isOpen={isAuthRequiredOpen}
        type="auth_required"
        title="เข้าสู่ระบบสมาชิกก่อนดำเนินการชำระเงิน"
        message="เพื่อความถูกต้อง ปลอดภัยในการรับเครื่องดื่ม และเพื่อสะสมแต้มทุกแก้ว กรุณาเข้าสู่ระบบด้วยเบอร์โทรศัพท์และรหัส PIN 4 หลักของคุณ"
        confirmText="เข้าสู่ระบบด้วย PIN / สมัครสมาชิก"
        cancelText="กลับไปเลือกเครื่องดื่มต่อ"
        onConfirm={() => {
          setIsAuthRequiredOpen(false);
          setPendingCheckout(true);
          setIsMemberModalOpen(true);
        }}
        onCancel={() => setIsAuthRequiredOpen(false)}
      />

      {/* 16. EXIT APP CONFIRMATION DIALOG (Mobile Hardware/Gesture Back Protection) */}
      <ModernModalDialog
        isOpen={isExitAppConfirmOpen}
        type="exit_app"
        title="ต้องการออกจากแอปพลิเคชันหรือไม่?"
        message="คุณต้องการปิดแอปพลิเคชันหรือออกจากหน้านี้ใช่หรือไม่?"
        confirmText="ออกจากแอป"
        cancelText="ใช้งานต่อ"
        onConfirm={() => {
          setIsExitAppConfirmOpen(false);
          if (typeof window !== 'undefined') {
            window.history.go(-2);
          }
        }}
        onCancel={() => setIsExitAppConfirmOpen(false)}
      />

      {/* 17. GENERIC MODERN DIALOG (Replaces window.alert & window.confirm) */}
      {modernDialog && (
        <ModernModalDialog
          isOpen={true}
          type={modernDialog.type || 'confirm'}
          title={modernDialog.title}
          message={modernDialog.message}
          confirmText={modernDialog.confirmText || 'ตกลง'}
          cancelText={modernDialog.cancelText || 'ยกเลิก'}
          onConfirm={modernDialog.onConfirm}
          onCancel={modernDialog.onCancel || (() => setModernDialog(null))}
        />
      )}
      {/* 18. PROMOTION POPUP MODAL (Requirement 7) */}
      {isPromoModalOpen && selectedPromo && (
        <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div
            className="w-full max-w-sm rounded-3xl p-5 border border-amber-500/40 shadow-2xl relative text-center space-y-4 overflow-hidden"
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-rose-500 to-purple-500" />
            <button
              onClick={() => {
                setIsPromoModalOpen(false);
                try {
                  sessionStorage.setItem(`iampos_promo_dismissed_${selectedPromo.id}`, 'true');
                } catch {}
              }}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-slate-900/60 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            {selectedPromo.imageUrl && (
              <div className="w-full h-40 rounded-2xl overflow-hidden bg-black/20 shadow-inner">
                <img src={selectedPromo.imageUrl} alt={selectedPromo.title} className="w-full h-full object-cover" />
              </div>
            )}

            <div className="space-y-1.5">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-black bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-xs">
                {selectedPromo.badgeText || 'SPECIAL PROMOTION 🔥'}
              </span>
              <h3 className="text-lg font-black">{selectedPromo.title}</h3>
              <p className="text-xs opacity-75">{selectedPromo.description}</p>
            </div>

            {selectedPromo.discountPercent ? (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-center">
                <span className="text-xs opacity-75 block">รับส่วนลดพิเศษ</span>
                <span className="text-2xl font-black text-amber-500">ลด {selectedPromo.discountPercent}%</span>
                {selectedPromo.code && (
                  <div className="mt-1 text-[11px] font-mono font-bold bg-amber-500/20 py-0.5 px-2 rounded-md inline-block">
                    โค้ด: {selectedPromo.code}
                  </div>
                )}
              </div>
            ) : null}

            <div className="pt-2 flex gap-2">
              <button
                onClick={() => {
                  sound.tap();
                  setIsPromoModalOpen(false);
                  setActiveTab('menu');
                  try {
                    sessionStorage.setItem(`iampos_promo_dismissed_${selectedPromo.id}`, 'true');
                  } catch {}
                }}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/30 hover:brightness-110 active:scale-95 transition-all"
              >
                สั่งเครื่องดื่มเลย 🥤
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 19. SLIP ZOOM PREVIEW MODAL (Requirement 10) */}
      {previewSlipImage && (
        <div
          onClick={() => setPreviewSlipImage(null)}
          className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bg-slate-900 border border-slate-700 rounded-3xl p-4 shadow-2xl relative"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                หลักฐานการโอนเงิน (สลิป)
              </h4>
              <button
                onClick={() => setPreviewSlipImage(null)}
                className="p-1 rounded-full bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="my-3 max-h-[70vh] overflow-auto rounded-xl flex items-center justify-center bg-black/40 p-2">
              <img
                src={previewSlipImage}
                alt="Slip Receipt"
                className="max-h-[65vh] w-auto object-contain rounded-lg shadow-md"
              />
            </div>
            <div className="text-center">
              <button
                onClick={() => setPreviewSlipImage(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 20. DEMO SANDBOX 1-CLICK RESET BAR (Requirement 1) */}
      {currentStore?.storeId === 'STORE-DEMO-01' && !isDemoBarDismissed && (
        <div className="fixed bottom-16 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md border border-amber-500/50 text-white px-4 py-2 rounded-full shadow-2xl flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-amber-400">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            โหมดทดลองใช้ (Demo Sandbox)
          </div>
          <span className="text-slate-500">|</span>
          <button
            onClick={() => {
              setModernDialog({
                type: 'confirm',
                title: 'รีเซ็ตข้อมูลตัวอย่างร้าน Demo?',
                message: 'ระบบจะคืนค่าเมนู หมวดหมู่ สต็อก และออเดอร์ทั้งหมดของร้านทดลองกลับสู่ค่าเริ่มต้นสมบูรณ์ 100%',
                confirmText: 'รีเซ็ตข้อมูลทันที',
                cancelText: 'ยกเลิก',
                onConfirm: () => {
                  resetDemoData();
                  dismissDemoBar();
                  sound.success();
                  setModernDialog(null);
                }
              });
            }}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-1 rounded-full transition-all active:scale-95 shadow-sm flex items-center gap-1 cursor-pointer"
          >
            <span>🔄</span> รีเซ็ตข้อมูลตัวอย่าง
          </button>
          <button
            type="button"
            onClick={() => {
              sound.tap();
              dismissDemoBar();
            }}
            className="text-slate-400 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            title="ปิดแถบแจ้งเตือนนี้"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 21. REAL-TIME QUEUE CALL POPUP MODAL (Voice Announcement + Vibration + Order Details) */}
      {calledQueueAlert && (
        <div className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-200">
          <div
            className="w-full max-w-md rounded-3xl p-6 border-2 border-emerald-500/80 shadow-2xl relative text-center space-y-4 overflow-hidden"
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            {/* Ambient glowing top header */}
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-emerald-400 via-amber-400 to-emerald-500 animate-pulse" />

            {/* Glowing Bell Icon */}
            <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping" />
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/40 relative z-10">
                <Bell className="w-9 h-9 animate-bounce" />
              </div>
            </div>

            <div className="space-y-1">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-black bg-emerald-500/20 text-emerald-500 border border-emerald-500/40">
                📢 ประกาศเรียกคิวเครื่องดื่ม
              </span>
              <h2 className="text-2xl font-black text-emerald-500 tracking-tight">
                ถึงคิวของคุณแล้ว!
              </h2>
              <p className="text-xs opacity-75">
                กรุณาติดต่อรับเครื่องดื่มที่เคาน์เตอร์รับสินค้าได้เลยค่ะ
              </p>
            </div>

            {/* Huge Queue Number Box */}
            <div className="py-4 px-6 rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/40 text-center space-y-1">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">หมายเลขคิวของคุณ</div>
              <div className="text-5xl font-black text-emerald-500 font-mono tracking-wider">
                {calledQueueAlert.queueNo || 'Q-??'}
              </div>
              <div className="flex items-center justify-center gap-2 pt-1 text-xs font-bold">
                <span className="opacity-75">{calledQueueAlert.orderNo}</span>
                {calledQueueAlert.tableNo ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30">
                    🍽️ เสิร์ฟโต๊ะ #{calledQueueAlert.tableNo}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-500/20 opacity-80">
                    🛍️ รับที่เคาน์เตอร์
                  </span>
                )}
              </div>
            </div>

            {/* Ordered Items Breakdown (เมนูที่สั่งอะไรบ้าง) */}
            <div className="text-left space-y-2">
              <div className="text-xs font-bold opacity-80 flex items-center justify-between">
                <span>รายการเครื่องดื่ม ({calledQueueAlert.items?.length || 0} แก้ว):</span>
                <span className="text-emerald-500 font-mono font-bold">ยอด {calledQueueAlert.totalAmount || 0} ฿</span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-2 rounded-xl p-3 bg-slate-900/40 border border-slate-700/50 text-xs">
                {(calledQueueAlert.items || []).map((it, idx) => (
                  <div key={idx} className="flex justify-between items-start gap-2 pb-1.5 border-b border-slate-800 last:border-b-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="font-bold flex items-center gap-1.5">
                        <span className="text-amber-400 font-mono">#{idx + 1}</span>
                        <span className="truncate">{it.name}</span>
                        <span className="text-[10px] opacity-75 font-mono">({it.size})</span>
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        หวาน {it.sweetness}% • น้ำแข็ง {it.ice}
                        {it.toppings && it.toppings.length > 0 && (
                          <span> • +{it.toppings.map(t => typeof t === 'string' ? t : t.name).join(', ')}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono font-bold">
                      x{it.quantity || 1}
                      <span className="text-[11px] text-amber-400 ml-1.5">{(it.price || 0) * (it.quantity || 1)}฿</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons: Repeat voice & Dismiss */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  vibrateMobile([200, 100, 200]);
                  speakQueueCallThai(
                    calledQueueAlert.queueNo,
                    calledQueueAlert.items,
                    calledQueueAlert.customerName,
                    calledQueueAlert.tableNo
                  );
                }}
                className="py-3 px-3 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-500 border border-amber-500/40 font-bold text-xs flex items-center justify-center gap-1.5 active-press transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>ฟังเสียงเรียกซ้ำ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.tap();
                  setCalledQueueAlert(null);
                }}
                className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-600/30 active-press transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>รับทราบ / ไปรับเครื่องดื่ม</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Official Social Login API Modal (LINE, Google, Facebook, SMS OTP) */}
      <CustomerAuthModal
        isOpen={isSocialAuthModalOpen}
        onClose={() => setIsSocialAuthModalOpen(false)}
        currentCustomer={currentCustomerMember}
        onLoginSuccess={(cust) => {
          if (cust) {
            const proMember = {
              id: cust.memberId || cust.id,
              name: cust.name,
              phone: cust.phone || '-',
              email: cust.email || `${cust.id}@customer.com`,
              avatar: cust.avatar || '',
              provider: cust.provider || 'line',
              tier: cust.tier || 'Member',
              points: cust.points || 10,
              stamps: cust.stamps || 1,
              freeCupVouchers: cust.freeCupsEarned || 0,
              totalSpent: cust.totalSpent || 0,
              joinDate: cust.memberSince ? cust.memberSince.split('T')[0] : new Date().toISOString().split('T')[0]
            };
            if (typeof setCurrentCustomerMember === 'function') {
              setCurrentCustomerMember(proMember);
            }
            sound.cashRegister();
            triggerNotification('เข้าสู่ระบบสำเร็จ', `สวัสดีคุณ ${cust.name} (สะสม ${cust.stamps || 1}/10 แก้ว)`, 'success');
          } else {
            logoutCustomerMember();
          }
        }}
      />
    </div>
  );
}
